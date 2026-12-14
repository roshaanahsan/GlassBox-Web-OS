/**
 * In-memory file system — FEATURES.md F-060/F-065, ARCHITECTURE.md §6.8,
 * INTERFACES.md §9.
 *
 * The tree, contents, and open handles live only in this module; nothing here
 * touches a real disk. Mutations emit the `fs:*` contract events so the X-Ray
 * log can show who changed what, while reads are silent. Data is not counted
 * against simulated RAM (documented simplification).
 *
 * Handles are owned by the process that opened them. The module never imports
 * the process manager: a small port reports open-handle changes back to the PCB,
 * and the facade calls `closeAll(pid)` from the process free hook.
 */

import { MAX_FILE_SIZE_BYTES } from "../../shared/constants";
import type {
  FileEntry,
  FileEntryType,
  FileHandle,
  FileNodeSnapshot,
  Pid,
  SyscallArgs,
  SyscallData,
  SyscallErrorCode,
  SyscallName,
  SyscallResult,
  Tick,
} from "../../shared/contracts";
import type { EventBus } from "../events/event-bus";
import { baseName, normalizePath, parentPath } from "./path";
import { SEED_DIRECTORIES, SEED_FILES } from "./seed";

export type OpenMode = SyscallArgs<"open">["mode"];

/** Keeps `ProcessSnapshot.openFileCount` in step with the handle table. */
export interface FileProcessPort {
  adjustOpenFileCount(pid: Pid, delta: number): void;
}

export interface FileSystemDeps {
  bus: EventBus;
  now: () => Tick;
  process: FileProcessPort;
}

export interface FileSystem {
  open(pid: Pid, path: string, mode: OpenMode): SyscallResult<"open">;
  read(pid: Pid, handle: FileHandle, bytes?: number): SyscallResult<"read">;
  write(pid: Pid, handle: FileHandle, data: string): SyscallResult<"write">;
  close(pid: Pid, handle: FileHandle): SyscallResult<"close">;
  readdir(path: string): SyscallResult<"readdir">;
  stat(path: string): SyscallResult<"stat">;
  mkdir(pid: Pid, path: string): SyscallResult<"mkdir">;
  unlink(pid: Pid, path: string): SyscallResult<"unlink">;
  /** Drop every handle a terminating process still owns. */
  closeAll(pid: Pid): void;
  /** Tree metadata and contents for the kernel snapshot. */
  snapshot(): FileNodeSnapshot;
  reset(): void;
  invariants(): string[];
}

interface StoredEntry {
  path: string;
  type: FileEntryType;
  content: string;
  modifiedAtTick: Tick;
}

interface OpenHandle {
  handle: FileHandle;
  pid: Pid;
  path: string;
  mode: OpenMode;
}

function ok<K extends SyscallName>(data: SyscallData<K>): SyscallResult<K> {
  return { ok: true, data, outcome: "completed" };
}

function fail<K extends SyscallName>(code: SyscallErrorCode, message: string): SyscallResult<K> {
  return { ok: false, error: { code, message } };
}

export function createFileSystem(deps: FileSystemDeps): FileSystem {
  const { bus, now, process } = deps;

  let entries = new Map<string, StoredEntry>();
  let handles = new Map<FileHandle, OpenHandle>();
  let nextHandle = 1;

  function seed(): void {
    entries = new Map();
    entries.set("/", {
      path: "/",
      type: "directory",
      content: "",
      modifiedAtTick: 0,
    });

    for (const path of SEED_DIRECTORIES) {
      entries.set(path, { path, type: "directory", content: "", modifiedAtTick: 0 });
    }

    for (const file of SEED_FILES) {
      entries.set(file.path, {
        path: file.path,
        type: "file",
        content: file.content,
        modifiedAtTick: 0,
      });
    }
  }

  seed();

  function toFileEntry(entry: StoredEntry): FileEntry {
    return {
      name: baseName(entry.path),
      path: entry.path,
      type: entry.type,
      sizeBytes: entry.type === "file" ? entry.content.length : 0,
      modifiedAtTick: entry.modifiedAtTick,
    };
  }

  function childrenOf(path: string): StoredEntry[] {
    return [...entries.values()]
      .filter((entry) => entry.path !== "/" && parentPath(entry.path) === path)
      .sort((left, right) => left.path.localeCompare(right.path));
  }

  function handlesOf(pid: Pid): OpenHandle[] {
    return [...handles.values()].filter((handle) => handle.pid === pid);
  }

  function open(pid: Pid, inputPath: string, mode: OpenMode): SyscallResult<"open"> {
    const path = normalizePath(inputPath);

    if (path === null || (mode !== "r" && mode !== "w" && mode !== "rw")) {
      return fail(
        "INVALID_ARGUMENT",
        "open needs a normalized absolute path and mode r, w, or rw.",
      );
    }

    let entry = entries.get(path);

    if (entry === undefined) {
      if (mode === "r") {
        return fail("NOT_FOUND", `File ${path} does not exist.`);
      }

      const parent = parentPath(path);
      const parentEntry = parent === null ? undefined : entries.get(parent);

      if (parentEntry === undefined || parentEntry.type !== "directory") {
        return fail("NOT_FOUND", `Parent directory for ${path} does not exist.`);
      }

      entry = { path, type: "file", content: "", modifiedAtTick: now() };
      entries.set(path, entry);
      bus.emit(now(), "fs:file-created", { pid, path });
    }

    if (entry.type !== "file") {
      return fail("INVALID_ARGUMENT", `${path} is a directory.`);
    }

    // Match fopen(path, "w"): opening for write replaces the body.
    if (mode === "w") {
      entry.content = "";
      entry.modifiedAtTick = now();
    }

    const handle = nextHandle;
    nextHandle += 1;
    handles.set(handle, { handle, pid, path, mode });
    process.adjustOpenFileCount(pid, 1);

    return ok<"open">({ handle });
  }

  function read(pid: Pid, handle: FileHandle, bytes?: number): SyscallResult<"read"> {
    const opened = handles.get(handle);

    if (opened === undefined || opened.pid !== pid || !opened.mode.includes("r")) {
      return fail("NOT_FOUND", `Handle ${handle} is not open for reading by this process.`);
    }

    const entry = entries.get(opened.path);

    if (entry === undefined || entry.type !== "file") {
      return fail("IO_ERROR", `File ${opened.path} is no longer readable.`);
    }

    const maxBytes = bytes === undefined ? entry.content.length : Math.max(0, Math.floor(bytes));
    const data = entry.content.slice(0, maxBytes);

    return ok<"read">({ data, bytes: data.length });
  }

  function write(pid: Pid, handle: FileHandle, data: string): SyscallResult<"write"> {
    const opened = handles.get(handle);

    if (opened === undefined || opened.pid !== pid || opened.mode === "r") {
      return fail("NOT_FOUND", `Handle ${handle} is not open for writing by this process.`);
    }

    const entry = entries.get(opened.path);

    if (entry === undefined || entry.type !== "file") {
      return fail("IO_ERROR", `File ${opened.path} is no longer writable.`);
    }

    if (entry.content.length + data.length > MAX_FILE_SIZE_BYTES) {
      return fail("IO_ERROR", `Write would exceed the ${MAX_FILE_SIZE_BYTES}-byte file limit.`);
    }

    entry.content += data;
    entry.modifiedAtTick = now();
    bus.emit(now(), "fs:file-written", { pid, path: opened.path, bytes: data.length });

    return ok<"write">({ bytesWritten: data.length });
  }

  function close(pid: Pid, handle: FileHandle): SyscallResult<"close"> {
    const opened = handles.get(handle);

    if (opened === undefined || opened.pid !== pid) {
      return fail("NOT_FOUND", `Handle ${handle} is not open by this process.`);
    }

    handles.delete(handle);
    process.adjustOpenFileCount(pid, -1);

    return ok<"close">(null);
  }

  function readdir(path: string): SyscallResult<"readdir"> {
    const normalized = normalizePath(path);
    const entry = normalized === null ? undefined : entries.get(normalized);

    if (normalized === null || entry === undefined || entry.type !== "directory") {
      return fail("NOT_FOUND", `${path} is not a directory.`);
    }

    return ok<"readdir">({ entries: childrenOf(normalized).map(toFileEntry) });
  }

  function stat(path: string): SyscallResult<"stat"> {
    const normalized = normalizePath(path);
    const entry = normalized === null ? undefined : entries.get(normalized);

    if (entry === undefined) {
      return fail("NOT_FOUND", `${path} does not exist.`);
    }

    return ok<"stat">({ entry: toFileEntry(entry) });
  }

  function mkdir(pid: Pid, path: string): SyscallResult<"mkdir"> {
    const normalized = normalizePath(path);

    if (normalized === null || normalized === "/") {
      return fail("INVALID_ARGUMENT", "mkdir needs a valid path below the root.");
    }

    if (entries.has(normalized)) {
      return fail("IO_ERROR", `${normalized} already exists.`);
    }

    const parent = parentPath(normalized);
    const parentEntry = parent === null ? undefined : entries.get(parent);

    if (parentEntry === undefined || parentEntry.type !== "directory") {
      return fail("NOT_FOUND", `Parent directory for ${normalized} does not exist.`);
    }

    entries.set(normalized, {
      path: normalized,
      type: "directory",
      content: "",
      modifiedAtTick: now(),
    });
    bus.emit(now(), "fs:directory-created", { pid, path: normalized });

    return ok<"mkdir">({ path: normalized });
  }

  function unlink(pid: Pid, path: string): SyscallResult<"unlink"> {
    const normalized = normalizePath(path);

    if (normalized === null || normalized === "/") {
      return fail("INVALID_ARGUMENT", "unlink needs a valid path below the root.");
    }

    const entry = entries.get(normalized);

    if (entry === undefined) {
      return fail("NOT_FOUND", `${normalized} does not exist.`);
    }

    if (entry.type === "directory" && childrenOf(normalized).length > 0) {
      return fail("IO_ERROR", `Directory ${normalized} is not empty.`);
    }

    entries.delete(normalized);
    bus.emit(now(), "fs:file-deleted", { pid, path: normalized });

    return ok<"unlink">({ path: normalized });
  }

  function closeAll(pid: Pid): void {
    const owned = handlesOf(pid);

    if (owned.length === 0) {
      return;
    }

    for (const opened of owned) {
      handles.delete(opened.handle);
    }

    process.adjustOpenFileCount(pid, -owned.length);
  }

  function snapshot(): FileNodeSnapshot {
    const root: FileNodeSnapshot = {
      name: "/",
      path: "/",
      type: "directory",
      sizeBytes: 0,
      modifiedAtTick: 0,
      children: [],
    };
    const nodes = new Map<string, FileNodeSnapshot>([["/", root]]);
    const ordered = [...entries.values()]
      .filter((entry) => entry.path !== "/")
      .sort((left, right) => left.path.localeCompare(right.path));

    for (const entry of ordered) {
      const parent = parentPath(entry.path);
      const parentNode = parent === null ? undefined : nodes.get(parent);

      if (parentNode === undefined) {
        continue;
      }

      const node: FileNodeSnapshot = {
        ...toFileEntry(entry),
      };

      if (entry.type === "directory") {
        node.children = [];
        nodes.set(entry.path, node);
      }

      (parentNode.children ??= []).push(node);
    }

    return root;
  }

  function reset(): void {
    // Drop handles through the port first so PCB counts return to zero even if
    // the caller resets the file system without clearing its processes.
    for (const pid of new Set([...handles.values()].map((opened) => opened.pid))) {
      closeAll(pid);
    }

    seed();
    handles = new Map();
    nextHandle = 1;
  }

  function invariants(): string[] {
    const violations: string[] = [];
    const root = entries.get("/");

    if (root === undefined || root.type !== "directory") {
      violations.push("Missing root directory.");
    }

    for (const entry of entries.values()) {
      if (entry.path === "/") {
        continue;
      }

      const parent = parentPath(entry.path);
      const parentEntry = parent === null ? undefined : entries.get(parent);

      if (parentEntry === undefined || parentEntry.type !== "directory") {
        violations.push(`${entry.path} has no parent directory.`);
      }

      if (entry.type === "file" && entry.content.length > MAX_FILE_SIZE_BYTES) {
        violations.push(`${entry.path} exceeds the file-size limit.`);
      }
    }

    for (const opened of handles.values()) {
      const entry = entries.get(opened.path);

      if (entry === undefined || entry.type !== "file") {
        violations.push(`Handle ${opened.handle} points at a missing file ${opened.path}.`);
      }
    }

    return violations;
  }

  return {
    open,
    read,
    write,
    close,
    readdir,
    stat,
    mkdir,
    unlink,
    closeAll,
    snapshot,
    reset,
    invariants,
  };
}
