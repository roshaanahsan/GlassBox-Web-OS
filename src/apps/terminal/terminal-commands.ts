/**
 * Terminal command engine — F-066.
 *
 * Pure request/response logic over the `KernelClient` syscall surface. The
 * component owns rendering and history; this module owns parsing, validation,
 * path resolution, and readable errors. No filesystem access happens here.
 */

import type { AppKind, Pid, SyscallArgs, SyscallName, SyscallResult } from "../../shared/contracts";
import type { TerminalBlock } from "./terminal-model";

export type TerminalSyscall = <K extends SyscallName>(
  pid: Pid,
  name: K,
  args: SyscallArgs<K>,
) => SyscallResult<K>;

export interface TerminalCommandContext {
  pid: Pid;
  syscall: TerminalSyscall;
}

export interface TerminalCommandResult {
  blocks: TerminalBlock[];
  clear?: boolean;
  /** Set after `spawn`, so the desktop can open a window for the new process. */
  spawned?: { kind: AppKind; pid: Pid };
}

const SPAWNABLE: readonly AppKind[] = [
  "terminal",
  "notepad",
  "calculator",
  "files",
  "task-manager",
];

const HELP_TEXT = [
  "Commands:",
  "  help          Show this command list",
  "  ps            List active processes",
  "  kill <pid>    Terminate a process",
  "  ls [path]     List a directory (default /home)",
  "  cat <path>    Print a text file",
  "  spawn <app>   Start an app as a new process",
  "  echo <text>   Print text",
  "  date          Show the kernel clock",
  "  clear         Clear the terminal",
].join("\n");

function textBlock(kind: "output" | "info" | "error", text: string): TerminalBlock {
  return { kind, text };
}

function errorBlock(text: string): TerminalBlock {
  return textBlock("error", text);
}

/**
 * Split a command line into tokens. Single and double quotes group arguments;
 * backslashes escape the next character outside single quotes.
 */
export function tokenize(input: string): string[] {
  const tokens: string[] = [];
  let current = "";
  let quote: '"' | "'" | null = null;
  let escaped = false;

  for (const character of input.trim()) {
    if (escaped) {
      current += character;
      escaped = false;
      continue;
    }

    if (character === "\\" && quote !== "'") {
      escaped = true;
      continue;
    }

    if (quote !== null) {
      if (character === quote) {
        quote = null;
      } else {
        current += character;
      }
      continue;
    }

    if (character === '"' || character === "'") {
      quote = character;
      continue;
    }

    if (/\s/.test(character)) {
      if (current !== "") {
        tokens.push(current);
        current = "";
      }
      continue;
    }

    current += character;
  }

  if (current !== "") {
    tokens.push(current);
  }

  return tokens;
}

/**
 * Resolve a terminal argument to an absolute path. Bare names are relative to
 * `/home`; `~` is an alias for `/home`; `.` and `..` are collapsed.
 */
export function resolveTerminalPath(input: string): string {
  const trimmed = input.trim();
  const home =
    trimmed === "~" ? "/home" : trimmed.startsWith("~/") ? `/home/${trimmed.slice(2)}` : trimmed;
  const absolute = home.startsWith("/") ? home : `/home/${home}`;
  const parts: string[] = [];

  for (const part of absolute.split("/")) {
    if (part === "" || part === ".") {
      continue;
    }

    if (part === "..") {
      parts.pop();
      continue;
    }

    parts.push(part);
  }

  return parts.length === 0 ? "/" : `/${parts.join("/")}`;
}

function processTable(
  processes: readonly {
    pid: Pid;
    name: string;
    state: string;
    priority: number;
    memoryRequestedMB: number;
  }[],
): TerminalBlock {
  return {
    kind: "table",
    columns: ["PID", "NAME", "STATE", "PRI", "MEM"],
    rows: processes.map((process) => [
      String(process.pid),
      process.name,
      process.state,
      String(process.priority),
      `${process.memoryRequestedMB} MB`,
    ]),
  };
}

export function runTerminalCommand(
  input: string,
  context: TerminalCommandContext,
): TerminalCommandResult {
  const commandLine = input.trim();
  const tokens = tokenize(commandLine);
  const name = tokens[0];

  if (name === undefined) {
    return { blocks: [] };
  }

  const args = tokens.slice(1);
  const echo: TerminalBlock = { kind: "command", text: commandLine };
  const done = (blocks: TerminalBlock[]): TerminalCommandResult => ({
    blocks: [echo, ...blocks],
  });

  switch (name) {
    case "help":
      return done([textBlock("output", HELP_TEXT)]);

    case "clear":
      return { blocks: [], clear: true };

    case "ps": {
      const result = context.syscall(context.pid, "listProcesses", {});

      if (!result.ok) {
        return done([errorBlock(`ps: ${result.error.message}`)]);
      }

      return done([processTable(result.data.processes)]);
    }

    case "kill": {
      if (args.length !== 1) {
        return done([errorBlock("kill: usage: kill <pid>")]);
      }

      const targetPid = Number(args[0]);

      if (!Number.isInteger(targetPid) || targetPid <= 0) {
        return done([errorBlock(`kill: "${args[0] ?? ""}" is not a valid PID.`)]);
      }

      const list = context.syscall(context.pid, "listProcesses", {});

      if (!list.ok) {
        return done([errorBlock(`kill: ${list.error.message}`)]);
      }

      const target = list.data.processes.find((process) => process.pid === targetPid);

      if (target === undefined) {
        return done([errorBlock(`kill: PID ${targetPid} was not found or has exited.`)]);
      }

      if (targetPid === context.pid) {
        return done([
          errorBlock(`kill: PID ${targetPid} is this terminal; close its window instead.`),
        ]);
      }

      const result = context.syscall(context.pid, "kill", { pid: targetPid });

      if (!result.ok) {
        return done([errorBlock(`kill: ${result.error.message}`)]);
      }

      return done([textBlock("output", `killed ${target.pid} (${target.name})`)]);
    }

    case "spawn": {
      const kind = SPAWNABLE.find((candidate) => candidate === args[0]);

      if (kind === undefined || args.length !== 1) {
        return done([errorBlock(`spawn: usage: spawn <${SPAWNABLE.join("|")}>`)]);
      }

      const result = context.syscall(context.pid, "spawn", { kind });

      if (!result.ok) {
        return done([errorBlock(`spawn: ${result.error.message}`)]);
      }

      const { pid } = result.data;

      return {
        ...done([textBlock("output", `spawned ${kind} as pid ${pid}`)]),
        spawned: { kind, pid },
      };
    }

    case "echo":
      return done([textBlock("output", args.join(" "))]);

    case "date": {
      const result = context.syscall(context.pid, "gettime", {});

      return done([
        result.ok
          ? textBlock("output", `kernel tick ${result.data.tick}`)
          : errorBlock(`date: ${result.error.message}`),
      ]);
    }

    case "ls": {
      if (args.length > 1) {
        return done([errorBlock("ls: usage: ls [path]")]);
      }

      const path = resolveTerminalPath(args[0] ?? "/home");
      const result = context.syscall(context.pid, "readdir", { path });

      if (!result.ok) {
        return done([errorBlock(`ls: ${result.error.message}`)]);
      }

      if (result.data.entries.length === 0) {
        return done([textBlock("info", "(empty directory)")]);
      }

      const names = [...result.data.entries]
        .sort((left, right) => left.name.localeCompare(right.name))
        .map((entry) => (entry.type === "directory" ? `${entry.name}/` : entry.name));

      return done([textBlock("output", names.join("  "))]);
    }

    case "cat": {
      if (args.length !== 1) {
        return done([errorBlock("cat: usage: cat <path>")]);
      }

      const path = resolveTerminalPath(args[0] ?? "");
      const opened = context.syscall(context.pid, "open", { path, mode: "r" });

      if (!opened.ok) {
        return done([errorBlock(`cat: ${opened.error.message}`)]);
      }

      const read = context.syscall(context.pid, "read", {
        handle: opened.data.handle,
      });
      const closed = context.syscall(context.pid, "close", {
        handle: opened.data.handle,
      });

      if (!read.ok) {
        return done([errorBlock(`cat: ${read.error.message}`)]);
      }

      void closed;

      if (read.data.data === "") {
        return done([textBlock("info", "(empty file)")]);
      }

      return done([textBlock("output", read.data.data)]);
    }

    default:
      return done([errorBlock(`${name}: command not found. Type "help" for the command list.`)]);
  }
}
