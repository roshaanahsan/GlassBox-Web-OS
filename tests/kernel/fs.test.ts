import { describe, expect, it } from "vitest";

import { createEventBus } from "../../src/kernel/events/event-bus";
import { createFileSystem } from "../../src/kernel/fs/file-system";
import { baseName, normalizePath, parentPath } from "../../src/kernel/fs/path";
import { createKernel } from "../../src/kernel/kernel";
import { MAX_FILE_SIZE_BYTES } from "../../src/shared/constants";
import type {
  FileNodeSnapshot,
  KernelEventOf,
  KernelEventType,
  Pid,
} from "../../src/shared/contracts";

function createHarness() {
  const bus = createEventBus(500);
  const counts = new Map<Pid, number>();
  let tick = 0;

  const filesystem = createFileSystem({
    bus,
    now: () => tick,
    process: {
      adjustOpenFileCount: (pid, delta) => {
        counts.set(pid, Math.max(0, (counts.get(pid) ?? 0) + delta));
      },
    },
  });

  return {
    bus,
    filesystem,
    counts,
    setTick: (value: number) => {
      tick = value;
    },
  };
}

function eventsOfType<T extends KernelEventType>(
  bus: ReturnType<typeof createEventBus>,
  type: T,
): KernelEventOf<T>[] {
  return bus.getEvents().filter((event): event is KernelEventOf<T> => event.type === type);
}

function flatten(node: FileNodeSnapshot): FileNodeSnapshot[] {
  const rows: FileNodeSnapshot[] = [node];

  for (const child of node.children ?? []) {
    rows.push(...flatten(child));
  }

  return rows;
}

const SEED_PATHS = [
  "/",
  "/apps",
  "/home",
  "/home/notes",
  "/home/notes/os-notes.txt",
  "/home/notes/scheduling.txt",
  "/home/readme.txt",
  "/tmp",
];

describe("path normalization", () => {
  it("normalizes absolute paths and trailing slashes", () => {
    expect(normalizePath("/")).toBe("/");
    expect(normalizePath("")).toBe("/");
    expect(normalizePath("//")).toBe("/");
    expect(normalizePath("/home/")).toBe("/home");
    expect(normalizePath("/./home//notes/")).toBe("/home/notes");
  });

  it("rejects relative paths and parent traversal", () => {
    expect(normalizePath("home")).toBeNull();
    expect(normalizePath("home/notes")).toBeNull();
    expect(normalizePath("/home/../etc")).toBeNull();
    expect(normalizePath("/..")).toBeNull();
    expect(normalizePath("../home")).toBeNull();
  });

  it("splits parents and names", () => {
    expect(parentPath("/home/notes")).toBe("/home");
    expect(parentPath("/home")).toBe("/");
    expect(parentPath("/")).toBeNull();
    expect(baseName("/home/readme.txt")).toBe("readme.txt");
    expect(baseName("/")).toBe("/");
  });
});

describe("file system seed", () => {
  it("matches the documented tree", () => {
    const { filesystem } = createHarness();

    expect(
      flatten(filesystem.snapshot())
        .map((node) => node.path)
        .sort(),
    ).toEqual(SEED_PATHS);
    expect(filesystem.readdir("/")).toMatchObject({
      ok: true,
      data: {
        entries: [
          { name: "apps", path: "/apps", type: "directory" },
          { name: "home", path: "/home", type: "directory" },
          { name: "tmp", path: "/tmp", type: "directory" },
        ],
      },
    });

    const notes = filesystem.readdir("/home/notes");
    expect(notes.ok).toBe(true);

    if (notes.ok) {
      expect(notes.data.entries.map((entry) => entry.name)).toEqual([
        "os-notes.txt",
        "scheduling.txt",
      ]);
    }

    const readme = filesystem.stat("/home/readme.txt");
    expect(readme.ok && readme.data.entry.sizeBytes > 0).toBe(true);
    expect(filesystem.invariants()).toEqual([]);
  });
});

describe("file system operations", () => {
  it("creates directories and files, then reads and writes them", () => {
    const { filesystem, counts, bus } = createHarness();

    expect(filesystem.mkdir(1, "/home/work")).toEqual({
      ok: true,
      data: { path: "/home/work" },
      outcome: "completed",
    });
    expect(filesystem.mkdir(1, "/home/work/")).toMatchObject({
      ok: false,
      error: { code: "IO_ERROR" },
    });

    const opened = filesystem.open(1, "/home/work/plan.txt", "w");
    expect(opened.ok).toBe(true);

    if (!opened.ok) {
      throw new Error("open failed");
    }

    expect(counts.get(1)).toBe(1);
    expect(filesystem.write(1, opened.data.handle, "hello world")).toMatchObject({
      ok: true,
      data: { bytesWritten: 11 },
    });
    expect(filesystem.stat("/home/work/plan.txt")).toMatchObject({
      ok: true,
      data: { entry: { type: "file", sizeBytes: 11 } },
    });

    expect(filesystem.close(1, opened.data.handle)).toMatchObject({ ok: true, data: null });
    expect(counts.get(1)).toBe(0);

    const reading = filesystem.open(1, "/home/work/plan.txt", "r");

    if (!reading.ok) {
      throw new Error("open for read failed");
    }

    expect(filesystem.read(1, reading.data.handle, 5)).toMatchObject({
      ok: true,
      data: { data: "hello", bytes: 5 },
    });
    expect(filesystem.read(1, reading.data.handle, 0)).toMatchObject({
      ok: true,
      data: { data: "", bytes: 0 },
    });
    filesystem.close(1, reading.data.handle);

    expect(eventsOfType(bus, "fs:directory-created")).toHaveLength(1);
    expect(eventsOfType(bus, "fs:file-created")).toHaveLength(1);
    expect(eventsOfType(bus, "fs:file-written")[0]?.payload).toEqual({
      pid: 1,
      path: "/home/work/plan.txt",
      bytes: 11,
    });
    expect(filesystem.invariants()).toEqual([]);
  });

  it("truncates on mode w and preserves content on rw", () => {
    const { filesystem } = createHarness();
    const handle = filesystem.open(1, "/tmp/a.txt", "rw");

    if (!handle.ok) {
      throw new Error("open failed");
    }

    filesystem.write(1, handle.data.handle, "alpha");
    filesystem.close(1, handle.data.handle);

    const truncate = filesystem.open(1, "/tmp/a.txt", "w");

    if (!truncate.ok) {
      throw new Error("open w failed");
    }

    filesystem.close(1, truncate.data.handle);

    const empty = filesystem.open(1, "/tmp/a.txt", "r");

    if (!empty.ok) {
      throw new Error("open r failed");
    }

    expect(filesystem.read(1, empty.data.handle)).toMatchObject({
      ok: true,
      data: { data: "", bytes: 0 },
    });
    filesystem.close(1, empty.data.handle);

    const append = filesystem.open(1, "/tmp/a.txt", "rw");

    if (!append.ok) {
      throw new Error("open rw failed");
    }

    filesystem.write(1, append.data.handle, "beta");
    expect(filesystem.read(1, append.data.handle)).toMatchObject({
      ok: true,
      data: { data: "beta", bytes: 4 },
    });
  });

  it("enforces the 64 KB file-size limit", () => {
    const { filesystem } = createHarness();
    const handle = filesystem.open(1, "/tmp/big.txt", "w");

    if (!handle.ok) {
      throw new Error("open failed");
    }

    expect(filesystem.write(1, handle.data.handle, "a".repeat(MAX_FILE_SIZE_BYTES))).toMatchObject({
      ok: true,
      data: { bytesWritten: MAX_FILE_SIZE_BYTES },
    });
    expect(filesystem.write(1, handle.data.handle, "b")).toMatchObject({
      ok: false,
      error: { code: "IO_ERROR" },
    });
    expect(filesystem.stat("/tmp/big.txt")).toMatchObject({
      ok: true,
      data: { entry: { sizeBytes: MAX_FILE_SIZE_BYTES } },
    });
  });

  it("rejects invalid paths, directories, and missing files", () => {
    const { filesystem } = createHarness();

    expect(filesystem.open(1, "home/x.txt", "w")).toMatchObject({
      ok: false,
      error: { code: "INVALID_ARGUMENT" },
    });
    expect(filesystem.open(1, "/home/../x.txt", "w")).toMatchObject({
      ok: false,
      error: { code: "INVALID_ARGUMENT" },
    });
    expect(filesystem.open(1, "/home/missing.txt", "r")).toMatchObject({
      ok: false,
      error: { code: "NOT_FOUND" },
    });
    expect(filesystem.open(1, "/home", "r")).toMatchObject({
      ok: false,
      error: { code: "INVALID_ARGUMENT" },
    });
    expect(filesystem.mkdir(1, "/")).toMatchObject({
      ok: false,
      error: { code: "INVALID_ARGUMENT" },
    });
    expect(filesystem.unlink(1, "/")).toMatchObject({
      ok: false,
      error: { code: "INVALID_ARGUMENT" },
    });
    expect(filesystem.readdir("/nope")).toMatchObject({
      ok: false,
      error: { code: "NOT_FOUND" },
    });
    expect(filesystem.stat("/nope")).toMatchObject({
      ok: false,
      error: { code: "NOT_FOUND" },
    });
  });

  it("refuses to delete a non-empty directory", () => {
    const { filesystem } = createHarness();

    expect(filesystem.unlink(1, "/home")).toMatchObject({
      ok: false,
      error: { code: "IO_ERROR" },
    });
    expect(filesystem.stat("/home")).toMatchObject({ ok: true });

    expect(filesystem.mkdir(1, "/tmp/empty")).toMatchObject({ ok: true });
    expect(filesystem.unlink(1, "/tmp/empty")).toMatchObject({
      ok: true,
      data: { path: "/tmp/empty" },
    });
    expect(filesystem.stat("/tmp/empty")).toMatchObject({
      ok: false,
      error: { code: "NOT_FOUND" },
    });
  });

  it("keeps handles private to their process", () => {
    const { filesystem, counts } = createHarness();
    const opened = filesystem.open(1, "/home/readme.txt", "r");

    if (!opened.ok) {
      throw new Error("open failed");
    }

    expect(filesystem.read(2, opened.data.handle)).toMatchObject({
      ok: false,
      error: { code: "NOT_FOUND" },
    });
    expect(filesystem.write(2, opened.data.handle, "x")).toMatchObject({
      ok: false,
      error: { code: "NOT_FOUND" },
    });
    expect(filesystem.close(2, opened.data.handle)).toMatchObject({
      ok: false,
      error: { code: "NOT_FOUND" },
    });
    expect(filesystem.read(1, opened.data.handle)).toMatchObject({ ok: true });
    expect(counts.get(1)).toBe(1);
  });

  it("closes every handle when a process dies", () => {
    const { filesystem, counts } = createHarness();
    const first = filesystem.open(1, "/home/readme.txt", "r");
    const second = filesystem.open(1, "/home/notes/scheduling.txt", "r");
    const other = filesystem.open(2, "/home/readme.txt", "r");

    if (!first.ok || !second.ok || !other.ok) {
      throw new Error("open failed");
    }

    expect(counts.get(1)).toBe(2);

    filesystem.closeAll(1);

    expect(counts.get(1)).toBe(0);
    expect(counts.get(2)).toBe(1);
    expect(filesystem.read(1, first.data.handle)).toMatchObject({ ok: false });
    expect(filesystem.read(1, second.data.handle)).toMatchObject({ ok: false });
    expect(filesystem.read(2, other.data.handle)).toMatchObject({ ok: true });
    expect(filesystem.invariants()).toEqual([]);
  });

  it("restores the seed and drops handles on reset", () => {
    const { filesystem, counts } = createHarness();
    filesystem.mkdir(1, "/tmp/work");
    const opened = filesystem.open(1, "/tmp/work/a.txt", "w");

    if (!opened.ok) {
      throw new Error("open failed");
    }

    filesystem.write(1, opened.data.handle, "data");

    filesystem.reset();

    expect(counts.get(1)).toBe(0);
    expect(filesystem.stat("/tmp/work/a.txt")).toMatchObject({ ok: false });
    expect(filesystem.read(1, opened.data.handle)).toMatchObject({ ok: false });
    expect(
      flatten(filesystem.snapshot())
        .map((node) => node.path)
        .sort(),
    ).toEqual(SEED_PATHS);
    expect(filesystem.invariants()).toEqual([]);
  });
});

describe("kernel file-system wiring", () => {
  it("publishes the seeded tree and restores it on reset", () => {
    const kernel = createKernel();
    kernel.boot();

    const tree = kernel.getSnapshot().kernel.filesystem;
    expect(
      flatten(tree)
        .map((node) => node.path)
        .sort(),
    ).toEqual(SEED_PATHS);
    expect(tree.children?.map((child) => child.path)).toEqual(["/apps", "/home", "/tmp"]);

    kernel.reset();

    expect(
      flatten(kernel.getSnapshot().kernel.filesystem)
        .map((node) => node.path)
        .sort(),
    ).toEqual(SEED_PATHS);
  });
});
