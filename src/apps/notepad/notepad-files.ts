/**
 * Notepad file operations — F-021.
 *
 * Pure request/response helpers over the syscall surface. The app never reads
 * kernel objects; it opens, reads, writes, and closes through `syscall(pid)`.
 */

import { MAX_FILE_SIZE_BYTES } from "../../shared/constants";
import type {
  FileEntry,
  Pid,
  SyscallArgs,
  SyscallName,
  SyscallResult,
  Tick,
} from "../../shared/contracts";

export type NotepadSyscall = <K extends SyscallName>(
  pid: Pid,
  name: K,
  args: SyscallArgs<K>,
) => SyscallResult<K>;

export type NotepadResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string };

export const DEFAULT_NOTEPAD_PATH = "/home/readme.txt";
export const NOTEPAD_HOME = "/home";

export interface LoadedTextFile {
  content: string;
  sizeBytes: number;
}

export interface SavedTextFile {
  bytesWritten: number;
  modifiedAtTick: Tick | null;
}

export function isDirty(content: string, savedContent: string): boolean {
  return content !== savedContent;
}

/** Parent of an absolute path; the root is its own parent. */
export function parentDirectory(path: string): string {
  const trimmed =
    path.length > 1 && path.endsWith("/") ? path.slice(0, -1) : path;
  const lastSlash = trimmed.lastIndexOf("/");

  return lastSlash <= 0 ? "/" : trimmed.slice(0, lastSlash);
}

/**
 * Directory entries for the open dialog: folders first, then files, each
 * group sorted alphabetically so the list is deterministic.
 */
export function sortDirectoryEntries(
  entries: readonly FileEntry[],
): FileEntry[] {
  return [...entries].sort((left, right) => {
    if (left.type !== right.type) {
      return left.type === "directory" ? -1 : 1;
    }

    return left.name.localeCompare(right.name);
  });
}

/** Compact, deterministic size label for the status line. */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`;
  }

  const kilobytes = bytes / 1024;
  return `${kilobytes >= 10 ? kilobytes.toFixed(0) : kilobytes.toFixed(1)} KB`;
}

export function readTextFile(
  syscall: NotepadSyscall,
  pid: Pid,
  path: string,
): NotepadResult<LoadedTextFile> {
  const opened = syscall(pid, "open", { path, mode: "r" });

  if (!opened.ok) {
    return { ok: false, error: opened.error.message };
  }

  const read = syscall(pid, "read", { handle: opened.data.handle });
  syscall(pid, "close", { handle: opened.data.handle });

  if (!read.ok) {
    return { ok: false, error: read.error.message };
  }

  return {
    ok: true,
    data: { content: read.data.data, sizeBytes: read.data.bytes },
  };
}

/**
 * Replace a file body through open/write/close. The size check happens before
 * `open` so an oversized draft never truncates the existing file.
 */
export function writeTextFile(
  syscall: NotepadSyscall,
  pid: Pid,
  path: string,
  content: string,
): NotepadResult<SavedTextFile> {
  if (content.length > MAX_FILE_SIZE_BYTES) {
    return {
      ok: false,
      error: `Content is ${content.length} bytes; the file limit is ${MAX_FILE_SIZE_BYTES} bytes.`,
    };
  }

  const opened = syscall(pid, "open", { path, mode: "w" });

  if (!opened.ok) {
    return { ok: false, error: opened.error.message };
  }

  const written = syscall(pid, "write", {
    handle: opened.data.handle,
    data: content,
  });
  const closed = syscall(pid, "close", { handle: opened.data.handle });
  void closed;

  if (!written.ok) {
    return { ok: false, error: written.error.message };
  }

  const stat = syscall(pid, "stat", { path });

  return {
    ok: true,
    data: {
      bytesWritten: written.data.bytesWritten,
      modifiedAtTick: stat.ok ? stat.data.entry.modifiedAtTick : null,
    },
  };
}

export function listDirectory(
  syscall: NotepadSyscall,
  pid: Pid,
  path: string,
): NotepadResult<FileEntry[]> {
  const result = syscall(pid, "readdir", { path });

  if (!result.ok) {
    return { ok: false, error: result.error.message };
  }

  return { ok: true, data: sortDirectoryEntries(result.data.entries) };
}
