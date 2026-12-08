import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import {
  FileExplorerView,
  type FileExplorerViewProps,
} from "../../src/apps/files/FileExplorer";
import {
  DEFAULT_EXPLORER_PATH,
  ROOT_PATH,
  buildBreadcrumbs,
  createFolder,
  createTextFile,
  deleteEntry,
  flattenFolderTree,
  formatBytes,
  isFsRefreshEvent,
  listDirectory,
  parentDirectory,
  sortDirectoryEntries,
  validateEntryName,
} from "../../src/apps/files/files-model";
import {
  listDirectory as listNotepadDirectory,
  readTextFile,
  writeTextFile,
} from "../../src/apps/notepad/notepad-files";
import { runTerminalCommand } from "../../src/apps/terminal/terminal-commands";
import { createMockKernel, type MockKernel } from "../../src/mocks/mock-kernel";
import { KernelProvider } from "../../src/runtime/kernel-provider";
import type { FileEntry, KernelEvent, Pid } from "../../src/shared/contracts";
import { Window } from "../../src/ui/windows/Window";
import {
  createWindowManagerState,
  windowManagerReducer,
  type WindowBounds,
} from "../../src/ui/windows/window-state";
import { createMockRuntimeFactory } from "./mock-runtime";

interface FilesFixture {
  kernel: MockKernel;
  pid: Pid;
}

function bootFiles(): FilesFixture {
  const kernel = createMockKernel({ boot: true });
  const spawned = kernel.spawnApp("files");

  if (!spawned.ok) {
    throw new Error(spawned.error.message);
  }

  return { kernel, pid: spawned.pid };
}

const FOLDER_ENTRY: FileEntry = {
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
  sizeBytes: 182,
  modifiedAtTick: 0,
};

const BASE_VIEW_PROPS: FileExplorerViewProps = {
  currentPath: DEFAULT_EXPLORER_PATH,
  entries: [FOLDER_ENTRY, FILE_ENTRY],
  folderTree: [
    { name: "/", path: "/", depth: 0, childFolderCount: 2 },
    { name: "home", path: "/home", depth: 1, childFolderCount: 1 },
    { name: "notes", path: "/home/notes", depth: 2, childFolderCount: 0 },
    { name: "tmp", path: "/tmp", depth: 1, childFolderCount: 0 },
  ],
  processState: "RUNNING",
  waitingPath: null,
  error: null,
  createMode: null,
  createName: "",
  pendingDelete: null,
  onNavigate: () => {},
  onOpenFile: () => {},
  onRefresh: () => {},
  onStartCreate: () => {},
  onCancelCreate: () => {},
  onCreateNameChange: () => {},
  onSubmitCreate: () => {},
  onRequestDelete: () => {},
  onConfirmDelete: () => {},
  onCancelDelete: () => {},
  onDismissError: () => {},
};

function renderView(overrides: Partial<FileExplorerViewProps> = {}): string {
  return renderToStaticMarkup(
    <FileExplorerView {...BASE_VIEW_PROPS} {...overrides} />,
  );
}

describe("file explorer model and syscalls", () => {
  it("builds the seed folder tree and directory listings accurately", () => {
    const fixture = bootFiles();
    const tree = flattenFolderTree(
      fixture.kernel.getSnapshot().kernel.filesystem,
    );

    expect(tree.map((item) => [item.path, item.depth])).toEqual([
      ["/", 0],
      ["/home", 1],
      ["/home/notes", 2],
      ["/tmp", 1],
    ]);

    const home = listDirectory(fixture.kernel.syscall, fixture.pid, "/home");
    expect(home.ok).toBe(true);

    if (home.ok) {
      expect(home.data.map((entry) => entry.name)).toEqual([
        "notes",
        "readme.txt",
      ]);
    }

    const notes = listDirectory(
      fixture.kernel.syscall,
      fixture.pid,
      "/home/notes",
    );
    expect(notes.ok).toBe(true);

    if (notes.ok) {
      expect(notes.data.map((entry) => entry.name)).toEqual([
        "os-notes.txt",
        "scheduling.txt",
      ]);
    }
  });

  it("builds breadcrumbs and parent paths cleanly", () => {
    expect(buildBreadcrumbs("/")).toEqual([{ label: "/", path: "/" }]);
    expect(buildBreadcrumbs("/home/notes")).toEqual([
      { label: "/", path: "/" },
      { label: "home", path: "/home" },
      { label: "notes", path: "/home/notes" },
    ]);
    expect(parentDirectory("/home/notes")).toBe("/home");
    expect(parentDirectory("/home")).toBe(ROOT_PATH);
    expect(parentDirectory("/")).toBe(ROOT_PATH);
  });

  it("validates entry names and sorts folders before files", () => {
    expect(validateEntryName("  draft.txt  ")).toEqual({
      ok: true,
      data: "draft.txt",
    });
    expect(validateEntryName("   ").ok).toBe(false);
    expect(validateEntryName("..").ok).toBe(false);
    expect(validateEntryName(".").ok).toBe(false);
    expect(validateEntryName("a/b").ok).toBe(false);
    expect(validateEntryName("a\\b").ok).toBe(false);

    const sorted = sortDirectoryEntries([
      FILE_ENTRY,
      { ...FILE_ENTRY, name: "alpha.txt", path: "/home/alpha.txt" },
      FOLDER_ENTRY,
    ]);
    expect(sorted.map((entry) => entry.name)).toEqual([
      "notes",
      "alpha.txt",
      "readme.txt",
    ]);
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(2048)).toBe("2.0 KB");
  });

  it("creates folders and files, prevents truncating existing files, and updates Notepad and Terminal", () => {
    const fixture = bootFiles();
    const notepad = fixture.kernel.spawnApp("notepad");
    const terminal = fixture.kernel.spawnApp("terminal");

    if (!notepad.ok || !terminal.ok) {
      throw new Error("Expected notepad and terminal to spawn.");
    }

    const folderCreated = createFolder(
      fixture.kernel.syscall,
      fixture.pid,
      "/home",
      "projects",
    );
    expect(folderCreated).toEqual({
      ok: true,
      data: { path: "/home/projects" },
    });

    const fileCreated = createTextFile(
      fixture.kernel.syscall,
      fixture.pid,
      "/home/projects",
      "plan.txt",
    );
    expect(fileCreated).toEqual({
      ok: true,
      data: { path: "/home/projects/plan.txt" },
    });

    // Write content via Notepad, then verify creating the same filename fails without truncating.
    const written = writeTextFile(
      fixture.kernel.syscall,
      notepad.pid,
      "/home/projects/plan.txt",
      "Keep this content.\n",
    );
    expect(written.ok).toBe(true);

    const duplicate = createTextFile(
      fixture.kernel.syscall,
      fixture.pid,
      "/home/projects",
      "plan.txt",
    );
    expect(duplicate.ok).toBe(false);

    const reread = readTextFile(
      fixture.kernel.syscall,
      notepad.pid,
      "/home/projects/plan.txt",
    );
    expect(reread.ok).toBe(true);
    if (reread.ok) {
      expect(reread.data.content).toBe("Keep this content.\n");
    }

    const notepadListing = listNotepadDirectory(
      fixture.kernel.syscall,
      notepad.pid,
      "/home/projects",
    );
    expect(notepadListing.ok).toBe(true);
    if (notepadListing.ok) {
      expect(notepadListing.data.map((entry) => entry.name)).toEqual([
        "plan.txt",
      ]);
    }

    const lsResult = runTerminalCommand("ls /home/projects", {
      pid: terminal.pid,
      syscall: fixture.kernel.syscall,
    });
    expect(
      lsResult.blocks
        .flatMap((block) => (block.kind === "output" ? [block.text] : []))
        .join("\n"),
    ).toContain("plan.txt");

    const catResult = runTerminalCommand("cat /home/projects/plan.txt", {
      pid: terminal.pid,
      syscall: fixture.kernel.syscall,
    });
    expect(
      catResult.blocks
        .flatMap((block) => (block.kind === "output" ? [block.text] : []))
        .join("\n"),
    ).toContain("Keep this content.");
  });

  it("blocks deleting non-empty folders and removes deleted items from Notepad and Terminal", () => {
    const fixture = bootFiles();
    const notepad = fixture.kernel.spawnApp("notepad");
    const terminal = fixture.kernel.spawnApp("terminal");

    if (!notepad.ok || !terminal.ok) {
      throw new Error("Expected notepad and terminal to spawn.");
    }

    const blockedFolder = deleteEntry(
      fixture.kernel.syscall,
      fixture.pid,
      "/home/notes",
    );
    expect(blockedFolder.ok).toBe(false);
    if (!blockedFolder.ok) {
      expect(blockedFolder.error).toContain("not empty");
    }

    const rootDelete = deleteEntry(fixture.kernel.syscall, fixture.pid, "/");
    expect(rootDelete.ok).toBe(false);

    const deletedReadme = deleteEntry(
      fixture.kernel.syscall,
      fixture.pid,
      "/home/readme.txt",
    );
    expect(deletedReadme.ok).toBe(true);

    const notepadHome = listNotepadDirectory(
      fixture.kernel.syscall,
      notepad.pid,
      "/home",
    );
    expect(notepadHome.ok).toBe(true);
    if (notepadHome.ok) {
      expect(notepadHome.data.map((entry) => entry.name)).toEqual(["notes"]);
    }

    const catDeleted = runTerminalCommand("cat /home/readme.txt", {
      pid: terminal.pid,
      syscall: fixture.kernel.syscall,
    });
    expect(catDeleted.blocks.some((block) => block.kind === "error")).toBe(
      true,
    );
    expect(
      catDeleted.blocks
        .filter((block) => block.kind === "error")
        .map((block) => block.text)
        .join("\n"),
    ).toContain("does not exist");
  });

  it("identifies filesystem refresh events cleanly", () => {
    const created: KernelEvent = {
      seq: 1,
      tick: 1,
      type: "fs:file-created",
      payload: { pid: 1, path: "/home/a.txt" },
    };
    const tickEvent: KernelEvent = {
      seq: 2,
      tick: 2,
      type: "kernel:tick",
      payload: { tick: 2, runningPid: null, eventCount: 0 },
    };

    expect(isFsRefreshEvent(created)).toBe(true);
    expect(isFsRefreshEvent(tickEvent)).toBe(false);
  });
});

describe("file explorer view markup and window wiring", () => {
  it("renders breadcrumbs, folder tree, entries, and summary footer", () => {
    const markup = renderView();

    expect(markup).toContain('aria-label="File Explorer"');
    expect(markup).toContain('aria-label="Breadcrumb"');
    expect(markup).toContain('aria-label="Folder tree"');
    expect(markup).toContain('aria-label="Folder contents"');
    expect(markup).toContain("notes/");
    expect(markup).toContain("readme.txt");
    expect(markup).toContain("2 items (1 folder, 1 file)");
    expect(markup).toContain('aria-label="Delete notes"');
    expect(markup).toContain('aria-label="Delete readme.txt"');
  });

  it("renders empty state, create form, delete confirmation, errors, and DONE state", () => {
    const emptyMarkup = renderView({ currentPath: "/tmp", entries: [] });
    expect(emptyMarkup).toContain("This folder is empty.");

    const formMarkup = renderView({ createMode: "folder", createName: "docs" });
    expect(formMarkup).toContain("Folder name");
    expect(formMarkup).toContain('value="docs"');

    const confirmMarkup = renderView({ pendingDelete: FOLDER_ENTRY });
    expect(confirmMarkup).toContain('role="alertdialog"');
    expect(confirmMarkup).toContain("/home/notes");

    const errorMarkup = renderView({ error: "Directory /home/notes is not empty." });
    expect(errorMarkup).toContain('role="alert"');
    expect(errorMarkup).toContain("Directory /home/notes is not empty.");

    const doneMarkup = renderView({ processState: "DONE" });
    expect(doneMarkup).toContain('data-ended="true"');
    expect(doneMarkup).toContain("Process ended");
  });

  it("mounts File Explorer inside Window and passes fileRequest to Notepad", () => {
    const bounds: WindowBounds = { x: 0, y: 0, width: 1200, height: 800 };
    const initial = windowManagerReducer(createWindowManagerState(bounds), {
      type: "open",
      window: { appKind: "files", pid: 4 },
    });
    const filesWindow = initial.windows[0];

    if (!filesWindow) {
      throw new Error("Expected File Explorer window.");
    }

    const filesMarkup = renderToStaticMarkup(
      <KernelProvider createRuntime={createMockRuntimeFactory()}>
        <Window
          window={filesWindow}
          bounds={bounds}
          focused
          closeConfirm={false}
          onFocus={() => {}}
          onMove={() => {}}
          onResize={() => {}}
          onMinimize={() => {}}
          onToggleMaximize={() => {}}
          onRequestClose={() => {}}
          onCancelClose={() => {}}
          onConfirmClose={() => {}}
          onCloseWindow={() => {}}
        />
      </KernelProvider>,
    );

    expect(filesMarkup).toContain('aria-label="File Explorer"');
    expect(filesMarkup).not.toContain("Browse the kernel file system.");

    const withNotepad = windowManagerReducer(initial, {
      type: "open",
      window: {
        appKind: "notepad",
        pid: 5,
        fileRequest: { path: "/home/notes/os-notes.txt", token: 1 },
      },
    });
    const updatedNotepad = windowManagerReducer(withNotepad, {
      type: "set-file-request",
      id: withNotepad.windows[1]?.id ?? "",
      fileRequest: { path: "/home/notes/scheduling.txt", token: 2 },
    });
    const notepadWindow = updatedNotepad.windows[1];

    if (!notepadWindow) {
      throw new Error("Expected Notepad window.");
    }

    expect(notepadWindow.fileRequest).toEqual({
      path: "/home/notes/scheduling.txt",
      token: 2,
    });

    const notepadMarkup = renderToStaticMarkup(
      <KernelProvider createRuntime={createMockRuntimeFactory()}>
        <Window
          window={notepadWindow}
          bounds={bounds}
          focused
          closeConfirm={false}
          onFocus={() => {}}
          onMove={() => {}}
          onResize={() => {}}
          onMinimize={() => {}}
          onToggleMaximize={() => {}}
          onRequestClose={() => {}}
          onCancelClose={() => {}}
          onConfirmClose={() => {}}
          onCloseWindow={() => {}}
        />
      </KernelProvider>,
    );

    expect(notepadMarkup).toContain("/home/notes/scheduling.txt");
  });
});
