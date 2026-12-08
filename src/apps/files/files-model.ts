/**
 * File Explorer model and syscall operations — F-023.
 *
 * Pure helpers over `client.syscall` and `FileNodeSnapshot`. File Explorer
 * never imports kernel internals or mutates snapshot objects.
 */

import type {
  FileEntry,
  FileNodeSnapshot,
  KernelEvent,
  Pid,
  SyscallArgs,
  SyscallName,
  SyscallResult,
} from "../../shared/contracts";

export type FilesSyscall = <K extends SyscallName>(
  pid: Pid,
  name: K,
  args: SyscallArgs<K>,
) => SyscallResult<K>;

export type FilesResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string };

export interface BreadcrumbSegment {
  label: string;
  path: string;
}

export interface FolderTreeItem {
  name: string;
  path: string;
  depth: number;
  childFolderCount: number;
}

export const ROOT_PATH = "/";
export const DEFAULT_EXPLORER_PATH = "/home";

/** Parent directory of an absolute path; `/` is its own parent. */
export function parentDirectory(path: string): string {
  const trimmed =
    path.length > 1 && path.endsWith("/") ? path.slice(0, -1) : path;
  const lastSlash = trimmed.lastIndexOf("/");

  return lastSlash <= 0 ? ROOT_PATH : trimmed.slice(0, lastSlash);
}

/** Build ordered breadcrumb segments from `/` down to `path`. */
export function buildBreadcrumbs(path: string): BreadcrumbSegment[] {
  const normalized =
    path.length > 1 && path.endsWith("/") ? path.slice(0, -1) : path;

  if (normalized === "" || normalized === ROOT_PATH) {
    return [{ label: "/", path: ROOT_PATH }];
  }

  const segments: BreadcrumbSegment[] = [{ label: "/", path: ROOT_PATH }];
  const parts = normalized.split("/").filter((part) => part.length > 0);
  let current = "";

  for (const part of parts) {
    current = `${current}/${part}`;
    segments.push({ label: part, path: current });
  }

  return segments;
}

/** Join a directory path and a validated child entry name. */
export function joinChildPath(parentPath: string, name: string): string {
  return parentPath === ROOT_PATH ? `/${name}` : `${parentPath}/${name}`;
}

/** Validate a single file or folder name before sending a syscall. */
export function validateEntryName(rawName: string): FilesResult<string> {
  const name = rawName.trim();

  if (name.length === 0) {
    return { ok: false, error: "Enter a file or folder name." };
  }

  if (name === "." || name === "..") {
    return { ok: false, error: `"${name}" is not a valid entry name.` };
  }

  if (name.includes("/") || name.includes("\\")) {
    return {
      ok: false,
      error: "Entry names cannot contain path separators (/ or \\).",
    };
  }

  if (name.includes("\0")) {
    return { ok: false, error: "Entry name contains an invalid character." };
  }

  return { ok: true, data: name };
}

/** Sort directories before files, then alphabetically by name. */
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

/** Flatten the directory skeleton of a `FileNodeSnapshot` tree for the sidebar. */
export function flattenFolderTree(root: FileNodeSnapshot): FolderTreeItem[] {
  const items: FolderTreeItem[] = [];

  function visit(node: FileNodeSnapshot, depth: number): void {
    if (node.type !== "directory") {
      return;
    }

    const childFolders = (node.children ?? [])
      .filter((child) => child.type === "directory")
      .sort((left, right) => left.name.localeCompare(right.name));

    items.push({
      name: node.path === ROOT_PATH ? "/" : node.name,
      path: node.path,
      depth,
      childFolderCount: childFolders.length,
    });

    for (const child of childFolders) {
      visit(child, depth + 1);
    }
  }

  visit(root, 0);
  return items;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`;
  }

  const kilobytes = bytes / 1024;
  return `${kilobytes >= 10 ? kilobytes.toFixed(0) : kilobytes.toFixed(1)} KB`;
}

export function isFsRefreshEvent(event: KernelEvent): boolean {
  return (
    event.type === "fs:file-created" ||
    event.type === "fs:file-written" ||
    event.type === "fs:file-deleted" ||
    event.type === "fs:directory-created" ||
    event.type === "kernel:reset"
  );
}

export function listDirectory(
  syscall: FilesSyscall,
  pid: Pid,
  path: string,
): FilesResult<FileEntry[]> {
  const result = syscall(pid, "readdir", { path });

  if (!result.ok) {
    return { ok: false, error: result.error.message };
  }

  return { ok: true, data: sortDirectoryEntries(result.data.entries) };
}

export function createFolder(
  syscall: FilesSyscall,
  pid: Pid,
  parentPath: string,
  rawName: string,
): FilesResult<{ path: string }> {
  const validated = validateEntryName(rawName);

  if (!validated.ok) {
    return validated;
  }

  const path = joinChildPath(parentPath, validated.data);
  const created = syscall(pid, "mkdir", { path });

  if (!created.ok) {
    return { ok: false, error: created.error.message };
  }

  return { ok: true, data: { path: created.data.path } };
}

/**
 * Create an empty text file through `open(..., "w")` + `close`.
 * Checks `stat` first so an existing file is never truncated.
 */
export function createTextFile(
  syscall: FilesSyscall,
  pid: Pid,
  parentPath: string,
  rawName: string,
): FilesResult<{ path: string }> {
  const validated = validateEntryName(rawName);

  if (!validated.ok) {
    return validated;
  }

  const path = joinChildPath(parentPath, validated.data);
  const existing = syscall(pid, "stat", { path });

  if (existing.ok) {
    return { ok: false, error: `${path} already exists.` };
  }

  const opened = syscall(pid, "open", { path, mode: "w" });

  if (!opened.ok) {
    return { ok: false, error: opened.error.message };
  }

  const closed = syscall(pid, "close", { handle: opened.data.handle });
  void closed;

  return { ok: true, data: { path } };
}

export function deleteEntry(
  syscall: FilesSyscall,
  pid: Pid,
  path: string,
): FilesResult<{ path: string }> {
  if (path === ROOT_PATH) {
    return { ok: false, error: "The root directory cannot be deleted." };
  }

  const result = syscall(pid, "unlink", { path });

  if (!result.ok) {
    return { ok: false, error: result.error.message };
  }

  return { ok: true, data: { path } };
}
