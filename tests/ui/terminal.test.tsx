import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import {
  resolveTerminalPath,
  runTerminalCommand,
  tokenize,
  type TerminalCommandResult,
} from "../../src/apps/terminal/terminal-commands";
import {
  COMMAND_HISTORY_LIMIT,
  SCROLLBACK_LIMIT,
  capScrollback,
  expandBlocks,
  historyStep,
} from "../../src/apps/terminal/terminal-model";
import { TerminalView } from "../../src/apps/terminal/Terminal";
import {
  createMockKernel,
  type MockKernel,
  type MockKernelOptions,
} from "../../src/mocks/mock-kernel";
import type { AppKind, Pid } from "../../src/shared/contracts";

interface TerminalFixture {
  kernel: MockKernel;
  pid: Pid;
}

function bootTerminal(config?: { initialApps?: AppKind[] }): TerminalFixture {
  const options: MockKernelOptions = {};

  if (config?.initialApps !== undefined) {
    options.config = { initialApps: config.initialApps };
  }

  const kernel = createMockKernel(options);
  kernel.boot();

  const spawned = kernel.spawnApp("terminal");

  if (!spawned.ok) {
    throw new Error(spawned.error.message);
  }

  return { kernel, pid: spawned.pid };
}

function run(fixture: TerminalFixture, command: string): TerminalCommandResult {
  return runTerminalCommand(command, {
    pid: fixture.pid,
    syscall: fixture.kernel.syscall,
  });
}

function textOf(result: TerminalCommandResult): string {
  return result.blocks.flatMap((block) => (block.kind === "table" ? [] : [block.text])).join("\n");
}

function lastOutput(result: TerminalCommandResult): string {
  const texts = result.blocks
    .filter((block) => block.kind === "output" || block.kind === "info")
    .map((block) => block.text);

  return texts[texts.length - 1] ?? "";
}

describe("terminal parsing", () => {
  it("splits commands and keeps quoted arguments together", () => {
    expect(tokenize("  ps  ")).toEqual(["ps"]);
    expect(tokenize("cat /home/a.txt")).toEqual(["cat", "/home/a.txt"]);
    expect(tokenize('cat "/home/with space.txt"')).toEqual(["cat", "/home/with space.txt"]);
    expect(tokenize("cat '/home/single.txt'")).toEqual(["cat", "/home/single.txt"]);
  });

  it("resolves relative paths against /home and collapses dot segments", () => {
    expect(resolveTerminalPath("readme.txt")).toBe("/home/readme.txt");
    expect(resolveTerminalPath("notes/../readme.txt")).toBe("/home/readme.txt");
    expect(resolveTerminalPath("~/notes/scheduling.txt")).toBe("/home/notes/scheduling.txt");
    expect(resolveTerminalPath("/tmp/./logs/../x")).toBe("/tmp/x");
    expect(resolveTerminalPath("/")).toBe("/");
  });
});

describe("terminal commands", () => {
  it("lists processes with PID, name, state, priority, and memory columns", () => {
    const fixture = bootTerminal();
    fixture.kernel.spawnApp("notepad");

    const result = run(fixture, "ps");
    const table = result.blocks.find((block) => block.kind === "table");

    expect(table).toBeDefined();

    if (table === undefined || table.kind !== "table") {
      return;
    }

    expect(table.columns).toEqual(["PID", "NAME", "STATE", "PRI", "MEM"]);
    expect(table.rows.length).toBeGreaterThanOrEqual(2);

    const terminalRow = table.rows.find((row) => row[0] === String(fixture.pid));
    expect(terminalRow).toBeDefined();
    expect(terminalRow?.[1]).toBeTruthy();
    expect(terminalRow?.[2]).toBeTruthy();
    expect(terminalRow?.[3]).toMatch(/^\d+$/);
    expect(terminalRow?.[4]).toMatch(/MB$/);
  });

  it("kills a valid PID and reports the process that ended", () => {
    const fixture = bootTerminal();
    const notepad = fixture.kernel.spawnApp("notepad");

    if (!notepad.ok) {
      throw new Error(notepad.error.message);
    }

    const result = run(fixture, `kill ${notepad.pid}`);
    expect(lastOutput(result)).toContain(`killed ${notepad.pid}`);

    const process = fixture.kernel
      .getSnapshot()
      .kernel.processes.find((candidate) => candidate.pid === notepad.pid);

    expect(process?.state).toBe("DONE");
  });

  it("rejects missing, invalid, unknown, and self PIDs", () => {
    const fixture = bootTerminal({ initialApps: ["notepad"] });

    expect(textOf(run(fixture, "kill"))).toContain("usage: kill <pid>");
    expect(textOf(run(fixture, "kill nope"))).toContain("not a valid PID");
    expect(textOf(run(fixture, "kill 999"))).toContain("was not found or has exited");
    expect(textOf(run(fixture, `kill ${fixture.pid}`))).toContain("is this terminal");
  });

  it("treats PID 1 as the ordinary first process it is", () => {
    const fixture = bootTerminal({ initialApps: ["notepad"] });

    expect(textOf(run(fixture, "kill 1"))).not.toContain("protected");
    expect(
      fixture.kernel.getSnapshot().kernel.processes.find((process) => process.pid === 1)?.state,
    ).toBe("DONE");
  });

  it("spawns a process, echoes text, and reads the kernel clock", () => {
    const fixture = bootTerminal({ initialApps: ["notepad"] });

    expect(textOf(run(fixture, "spawn calculator"))).toMatch(/spawned calculator as pid \d+/);
    expect(textOf(run(fixture, "spawn paint"))).toContain("usage: spawn");
    expect(textOf(run(fixture, "echo hello kernel"))).toContain("hello kernel");
    expect(textOf(run(fixture, "date"))).toMatch(/kernel tick \d+/);
  });

  it("lists /home by default with directories marked", () => {
    const fixture = bootTerminal();
    const output = lastOutput(run(fixture, "ls"));

    expect(output).toContain("notes/");
    expect(output).toContain("readme.txt");
    expect(output).not.toContain("readme.txt/");
  });

  it("lists an explicit or relative directory", () => {
    const fixture = bootTerminal();

    expect(lastOutput(run(fixture, "ls /home/notes"))).toContain("scheduling.txt");
    expect(lastOutput(run(fixture, "ls notes"))).toContain("os-notes.txt");
    expect(textOf(run(fixture, "ls /missing"))).toContain("not a directory");
  });

  it("cats absolute and relative files through open/read/close", () => {
    const fixture = bootTerminal();

    expect(lastOutput(run(fixture, "cat readme.txt"))).toContain("Welcome to GlassBox Web OS");
    expect(lastOutput(run(fixture, "cat /home/notes/os-notes.txt"))).toContain("Process states");
  });

  it("reports missing paths and directories as readable errors", () => {
    const fixture = bootTerminal();

    const missing = textOf(run(fixture, "cat /home/missing.txt"));
    expect(missing).toContain("does not exist");

    const directory = textOf(run(fixture, "cat /home/notes"));
    expect(directory).toContain("is a directory");

    expect(textOf(run(fixture, "cat"))).toContain("usage: cat <path>");
    expect(textOf(run(fixture, "ls /home extra"))).toContain("usage: ls [path]");
  });

  it("lists commands, clears the scrollback, and rejects unknown commands", () => {
    const fixture = bootTerminal();
    const help = textOf(run(fixture, "help"));

    for (const command of ["help", "ps", "kill", "ls", "cat", "clear"]) {
      expect(help).toContain(command);
    }

    expect(run(fixture, "clear")).toEqual({ blocks: [], clear: true });

    const unknown = textOf(run(fixture, "frobnicate"));
    expect(unknown).toContain("command not found");
    expect(unknown).toContain("help");
  });

  it("echoes the command line before its output", () => {
    const fixture = bootTerminal();
    const result = run(fixture, "ps");

    expect(result.blocks[0]).toEqual({ kind: "command", text: "ps" });
    expect(run(fixture, "   ")).toEqual({ blocks: [] });
  });
});

describe("terminal scrollback", () => {
  it("expands text into one line per row and drops one trailing newline", () => {
    const lines = expandBlocks([{ kind: "output", text: "a\nb\n" }], 10);

    expect(lines.map((line) => (line.kind === "table" ? "" : line.text))).toEqual(["a", "b"]);
    expect(lines.map((line) => line.id)).toEqual([10, 11]);
  });

  it("keeps tables as one block and caps the scrollback", () => {
    const tableRows = Array.from({ length: 505 }, (_, index) => [String(index), `proc-${index}`]);
    const tableOnly = expandBlocks(
      [{ kind: "table", columns: ["PID", "NAME"], rows: tableRows }],
      1,
    );
    expect(tableOnly).toHaveLength(1);

    const filler = Array.from({ length: 505 }, (_, index) => `line ${index}`).join("\n");
    const expanded = expandBlocks(
      [
        { kind: "output", text: filler },
        { kind: "table", columns: ["PID", "NAME"], rows: tableRows },
        { kind: "info", text: "last" },
      ],
      1,
    );

    expect(expanded).toHaveLength(507);

    const capped = capScrollback(expanded);
    expect(capped).toHaveLength(SCROLLBACK_LIMIT);
    expect(capped.some((line) => line.kind === "table")).toBe(true);
    expect(capped[capped.length - 1]?.kind).toBe("info");
  });

  it("moves up and down through history and restores the draft", () => {
    const history = ["ps", "ls /home"];

    expect(historyStep(history, history.length, "up", "draft")).toEqual({
      index: 1,
      value: "ls /home",
    });
    expect(historyStep(history, 1, "up", "draft")).toEqual({
      index: 0,
      value: "ps",
    });
    expect(historyStep(history, 0, "down", "draft")).toEqual({
      index: 1,
      value: "ls /home",
    });
    expect(historyStep(history, 1, "down", "draft")).toEqual({
      index: 2,
      value: "draft",
    });
    expect(historyStep([], 0, "up", "draft")).toEqual({
      index: 0,
      value: "draft",
    });
    expect(COMMAND_HISTORY_LIMIT).toBeGreaterThan(0);
  });
});

describe("terminal view", () => {
  const lines = expandBlocks(
    [
      { kind: "command", text: "ps" },
      { kind: "output", text: "ready" },
      {
        kind: "table",
        columns: ["PID", "NAME", "STATE", "PRI", "MEM"],
        rows: [["3", "Terminal", "RUNNING", "2", "96 MB"]],
      },
      { kind: "error", text: "kill: PID 99 was not found." },
    ],
    1,
  );

  it("renders the prompt, scrollback, table, and process state", () => {
    const markup = renderToStaticMarkup(
      <TerminalView
        lines={lines}
        input=""
        processState="RUNNING"
        onInputChange={() => {}}
        onSubmit={() => {}}
        onKeyDown={() => {}}
      />,
    );

    expect(markup).toContain('aria-label="Terminal session"');
    expect(markup).toContain('aria-label="Terminal output"');
    expect(markup).toContain('aria-label="Terminal command"');
    expect(markup).toContain('aria-label="Process state RUNNING"');
    expect(markup).toContain("<table");
    expect(markup).toContain('<th scope="col">PID</th>');
    expect(markup).toContain("Terminal");
    expect(markup).toContain("kill: PID 99 was not found.");
    expect(markup).not.toContain("disabled");
    expect(markup).not.toContain("Jump to latest");
  });

  it("disables input and shows DONE when the process has ended", () => {
    const markup = renderToStaticMarkup(
      <TerminalView
        lines={lines}
        input=""
        processState="DONE"
        onInputChange={() => {}}
        onSubmit={() => {}}
        onKeyDown={() => {}}
      />,
    );

    expect(markup).toContain('data-ended="true"');
    expect(markup).toContain('aria-label="Process state DONE"');
    expect(markup).toContain("disabled");
    expect(markup).toContain("Process ended");
  });

  it("offers a jump control only when the user has scrolled up", () => {
    const markup = renderToStaticMarkup(
      <TerminalView
        lines={lines}
        input="p"
        processState="RUNNING"
        onInputChange={() => {}}
        onSubmit={() => {}}
        onKeyDown={() => {}}
        showJump
        onJumpToLatest={() => {}}
      />,
    );

    expect(markup).toContain("Jump to latest");
  });
});
