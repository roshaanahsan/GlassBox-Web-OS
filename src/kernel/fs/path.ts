/**
 * Path normalization for the simulated file system — INTERFACES.md §9.
 *
 * Paths are absolute. Empty segments and `.` are dropped, trailing slashes are
 * ignored, and any `..` segment is rejected so an operation can never climb
 * above the simulated root. The function returns `null` for input the file
 * system cannot represent; callers turn that into `INVALID_ARGUMENT`.
 */

/** Normalize an absolute path, or return `null` when it is invalid. */
export function normalizePath(input: string): string | null {
  if (input === "") {
    return "/";
  }

  if (!input.startsWith("/")) {
    return null;
  }

  const parts = input.split("/").filter((part) => part !== "" && part !== ".");

  if (parts.some((part) => part === "..")) {
    return null;
  }

  return parts.length === 0 ? "/" : `/${parts.join("/")}`;
}

/** The parent directory of a normalized path, or `null` for the root. */
export function parentPath(path: string): string | null {
  if (path === "/" || path === "") {
    return null;
  }

  const slash = path.lastIndexOf("/");
  return slash <= 0 ? "/" : path.slice(0, slash);
}

/** The last segment of a normalized path; the root names itself. */
export function baseName(path: string): string {
  if (path === "/" || path === "") {
    return "/";
  }

  const slash = path.lastIndexOf("/");
  return slash < 0 ? path : path.slice(slash + 1);
}
