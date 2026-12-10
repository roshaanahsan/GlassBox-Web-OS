import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import {
  NotepadView,
  type NotepadViewProps,
} from "../../src/apps/notepad/Notepad";
import {
  DEFAULT_NOTEPAD_PATH,
  formatBytes,
  isDirty,
  listDirectory,
  parentDirectory,
  readTextFile,
  sortDirectoryEntries,
  writeTextFile,
} from "../../src/apps/notepad/notepad-files";
import { runTerminalCommand } from "../../src/apps/terminal/terminal-commands";
import { createMockKernel, type MockKernel } from "../../src/mocks/mock-kernel";
import { MAX_FILE_SIZE_BYTES } from "../../src/shared/constants";
import type { FileEntry, Pid } from "../../src/shared/contracts";

interface NotepadFixture {
  kernel: MockKernel;
  pid: Pid;
}

function bootNotepad(): NotepadFixture {
  const kernel = createMockKernel({ boot: true });
  const spawned = kernel.spawnApp("notepad");

  if (!spawned.ok) {
    throw new Error(spawned.error.message);
  }

  return { kernel, pid: spawned.pid };
}

function readFile(fixture: NotepadFixture, path: string) {
  return readTextFile(fixture.kernel.syscall, fixture.pid, path);
}

function writeFile(fixture: NotepadFixture, path: string, content: string) {
  return writeTextFile(fixture.kernel.syscall, fixture.pid, path, content);
}

function listFiles(fixture: NotepadFixture, path: string) {
  return listDirectory(fixture.kernel.syscall, fixture.pid, path);
}

const DIRECTORY_ENTRY: FileEntry = {
  name: "notes",
  path: "/home/notes",
  type: "directory",
  sizeBytes: 0,
  modifiedAtTick: 0,
};

const FILE_ENTRY: FileEntry = {
  name: "readme.txt",
  path: "/home/readme.txt",
  type: "file",
  sizeBytes: 512,
  modifiedAtTick: 4,
};

const BASE_VIEW_PROPS: NotepadViewProps = {
  path: DEFAULT_NOTEPAD_PATH,
  content: "Welcome to GlassBox Web OS.\n",
  dirty: false,
  processState: "RUNNING",
  waitingPath: null,
  savedAtTick: null,
  error: null,
  openDialog: false,
  browsePath: "/home",
  browseEntries: [DIRECTORY_ENTRY, FILE_ENTRY],
  browseError: null,
  pendingPath: null,
  onContentChange: () => {},
  onSave: () => {},
  onOpenDialog: () => {},
  onCloseDialog: () => {},
  onBrowse: () => {},
  onChooseFile: () => {},
  onConfirmOpen: () => {},
  onCancelOpen: () => {},
};

function renderView(overrides: Partial<NotepadViewProps> = {}): string {
  return renderToStaticMarkup(
    <NotepadView {...BASE_VIEW_PROPS} {...overrides} />,
  );
}

describe("notepad file access", () => {
  it("reads the default readme and nested notes through open/read/close", () => {
    const fixture = bootNotepad();
    const readme = readFile(fixture, DEFAULT_NOTEPAD_PATH);

    expect(DEFAULT_NOTEPAD_PATH).toBe("/home/readme.txt");
    expect(readme.ok).toBe(true);

    if (!readme.ok) {
      throw new Error(readme.error);
    }

    expect(readme.data.content).toContain("Welcome to GlassBox Web OS");
    expect(readme.data.sizeBytes).toBeGreaterThan(0);

    const notes = readFile(fixture, "/home/notes/scheduling.txt");
    expect(notes.ok).toBe(true);

    if (notes.ok) {
      expect(notes.data.content).toContain("Round Robin");
    }
  });

  it("reports missing files and directories as readable errors", () => {
    const fixture = bootNotepad();
    const missing = readFile(fixture, "/home/missing.txt");
    const directory = readFile(fixture, "/home/notes");

    expect(missing.ok).toBe(false);
    if (!missing.ok) {
      expect(missing.error).toContain("does not exist");
    }

    expect(directory.ok).toBe(false);
    if (!directory.ok) {
      expect(directory.error).toContain("is a directory");
    }
  });

  it("replaces the file body and updates modifiedAtTick on save", () => {
    const fixture = bootNotepad();
    fixture.kernel.tick();
    fixture.kernel.tick();

    const saved = writeFile(fixture, DEFAULT_NOTEPAD_PATH, "Edited in Notepad.\n");
    expect(saved.ok).toBe(true);

    if (!saved.ok) {
      throw new Error(saved.error);
    }

    expect(saved.data.bytesWritten).toBe("Edited in Notepad.\n".length);
    expect(saved.data.modifiedAtTick).toBe(2);

    const reread = readFile(fixture, DEFAULT_NOTEPAD_PATH);

    if (!reread.ok) {
      throw new Error(reread.error);
    }

    expect(reread.data.content).toBe("Edited in Notepad.\n");

    const stat = fixture.kernel.syscall(fixture.pid, "stat", {
      path: DEFAULT_NOTEPAD_PATH,
    });

    expect(stat.ok).toBe(true);
    if (stat.ok) {
      expect(stat.data.entry.sizeBytes).toBe("Edited in Notepad.\n".length);
      expect(stat.data.entry.modifiedAtTick).toBe(2);
    }
  });

  it("makes a saved draft visible to Terminal cat", () => {
    const fixture = bootNotepad();
    const saved = writeFile(fixture, DEFAULT_NOTEPAD_PATH, "Shared file.\n");
    expect(saved.ok).toBe(true);

    const terminal = fixture.kernel.spawnApp("terminal");

    if (!terminal.ok) {
      throw new Error(terminal.error.message);
    }

    const result = runTerminalCommand("cat readme.txt", {
      pid: terminal.pid,
      syscall: fixture.kernel.syscall,
    });
    const output = result.blocks
      .flatMap((block) => (block.kind === "output" ? [block.text] : []))
      .join("\n");

    expect(output).toContain("Shared file.\n");
  });

  it("wakes from the simulated file I/O wait", () => {
    const fixture = bootNotepad();
    const readme = readFile(fixture, DEFAULT_NOTEPAD_PATH);
    expect(readme.ok).toBe(true);

    const waiting = fixture.kernel
      .getSnapshot()
      .kernel.processes.find((process) => process.pid === fixture.pid);

    expect(waiting?.waitingFor?.kind).toBe("io");

    fixture.kernel.tick();
    fixture.kernel.tick();

    const woken = fixture.kernel
      .getSnapshot()
      .kernel.processes.find((process) => process.pid === fixture.pid);

    expect(woken?.waitingFor).toBeNull();
    expect(woken?.state).not.toBe("WAITING");
  });

  it("rejects oversized content before truncating the file", () => {
    const fixture = bootNotepad();
    const original = readFile(fixture, DEFAULT_NOTEPAD_PATH);

    if (!original.ok) {
      throw new Error(original.error);
    }

    const oversized = writeFile(
      fixture,
      DEFAULT_NOTEPAD_PATH,
      "x".repeat(MAX_FILE_SIZE_BYTES + 1),
    );

    expect(oversized.ok).toBe(false);
    if (!oversized.ok) {
      expect(oversized.error).toContain(`${MAX_FILE_SIZE_BYTES}`);
      expect(oversized.error).toContain("file limit");
    }

    const after = readFile(fixture, DEFAULT_NOTEPAD_PATH);

    if (!after.ok) {
      throw new Error(after.error);
    }

    expect(after.data.content).toBe(original.data.content);
  });

  it("lists directories first and reports readdir errors", () => {
    const fixture = bootNotepad();
    const listing = listFiles(fixture, "/home");

    expect(listing.ok).toBe(true);

    if (!listing.ok) {
      throw new Error(listing.error);
    }

    expect(listing.data[0]?.type).toBe("directory");
    expect(listing.data.map((entry) => entry.name)).toContain("readme.txt");
    expect(listing.data.map((entry) => entry.path)).toContain("/home/notes");

    const missing = listFiles(fixture, "/missing");
    expect(missing.ok).toBe(false);
    if (!missing.ok) {
      expect(missing.error).toContain("is not a directory");
    }
  });
});

describe("notepad helpers", () => {
  it("derives dirtiness and parent directories", () => {
    expect(isDirty("same", "same")).toBe(false);
    expect(isDirty("draft", "saved")).toBe(true);
    expect(parentDirectory("/home/notes/a.txt")).toBe("/home/notes");
    expect(parentDirectory("/home")).toBe("/");
    expect(parentDirectory("/")).toBe("/");
  });

  it("formats byte counts deterministically", () => {
    expect(formatBytes(0)).toBe("0 B");
    expect(formatBytes(1023)).toBe("1023 B");
    expect(formatBytes(1024)).toBe("1.0 KB");
    expect(formatBytes(20480)).toBe("20 KB");
  });

  it("sorts folders before files", () => {
    const sorted = sortDirectoryEntries([
      FILE_ENTRY,
      DIRECTORY_ENTRY,
      { ...FILE_ENTRY, name: "alpha.txt", path: "/home/alpha.txt" },
    ]);

    expect(sorted.map((entry) => entry.name)).toEqual([
      "notes",
      "alpha.txt",
      "readme.txt",
    ]);
  });
});

describe("notepad view", () => {
  it("renders the path, editor, saved state, and enabled open control", () => {
    const markup = renderView();

    expect(markup).toContain('aria-label="Notepad session"');
    expect(markup).toContain('aria-label="File content"');
    expect(markup).toContain('aria-label="Process state RUNNING"');
    expect(markup).toContain("/home/readme.txt");
    expect(markup).toContain("Welcome to GlassBox Web OS.");
    expect(markup).toContain("data-dirty=\"false\"");
    expect(markup).toContain("Ready");
    expect(markup).toMatch(/aria-label="Open file"(?![^>]*disabled)/);
    expect(markup).toMatch(/aria-label="Save file"[^>]*disabled/);
  });

  it("marks an edited draft dirty and enables save", () => {
    const markup = renderView({ dirty: true });

    expect(markup).toContain('data-dirty="true"');
    expect(markup).toContain("Unsaved changes");
    expect(markup).toMatch(/aria-label="Save file"(?![^>]*disabled)/);
  });

  it("disables editing and saving when the process has ended", () => {
    const markup = renderView({ processState: "DONE" });

    expect(markup).toContain('data-ended="true"');
    expect(markup).toMatch(/<textarea[^>]*disabled=""/);
    expect(markup).toMatch(/aria-label="Save file"[^>]*disabled/);
    expect(markup).toMatch(/aria-label="Open file"[^>]*disabled/);
    expect(markup).toContain("Process ended");
    expect(markup).toContain('aria-label="Process state DONE"');
  });

  it("reflects blocked file I/O in the status line", () => {
    const markup = renderView({ waitingPath: "/home/readme.txt" });

    expect(markup).toContain("Waiting on file I/O (/home/readme.txt)");
    expect(markup).toMatch(/aria-label="Save file"[^>]*disabled/);
  });

  it("lists folders and files in the open dialog", () => {
    const markup = renderView({ openDialog: true });

    expect(markup).toContain('role="dialog"');
    expect(markup).toContain('aria-modal="true"');
    expect(markup).toContain('aria-label="Open file"');
    expect(markup).toContain('data-kind="directory"');
    expect(markup).toContain('data-kind="file"');
    expect(markup).toContain("notes/");
    expect(markup).toContain("readme.txt");
    expect(markup).toContain("Folder");
    expect(markup).toContain("512 B");
  });

  it("shows browse errors and the unsaved-changes confirmation", () => {
    const markup = renderView({
      openDialog: true,
      browseEntries: [],
      browseError: "Directory /missing does not exist.",
      pendingPath: "/home/notes/os-notes.txt",
    });

    expect(markup).toContain("Directory /missing does not exist.");
    expect(markup).toContain('role="alert"');
    expect(markup).toContain('role="alertdialog"');
    expect(markup).toContain("Discard and open");
    expect(markup).toContain("Keep editing");
    expect(markup).toContain("/home/notes/os-notes.txt");
  });

  it("renders save errors in an alert", () => {
    const markup = renderView({
      error: "Content is 65537 bytes; the file limit is 65536 bytes.",
    });

    expect(markup).toContain('role="alert"');
    expect(markup).toContain("file limit is 65536 bytes");
  });
});
