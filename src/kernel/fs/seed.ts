/**
 * Seed tree for the in-memory file system — FEATURES.md §4.6, F-065.
 *
 * The tree is fixed so boot, reset, tests, and the demo all agree:
 *
 *   /
 *   ├── home/
 *   │   ├── readme.txt
 *   │   └── notes/
 *   │       ├── os-notes.txt
 *   │       └── scheduling.txt
 *   ├── apps/
 *   └── tmp/
 */

export interface SeedFile {
  path: string;
  content: string;
}

export const SEED_DIRECTORIES: readonly string[] = ["/home", "/home/notes", "/apps", "/tmp"];

export const SEED_FILES: readonly SeedFile[] = [
  {
    path: "/home/readme.txt",
    content:
      "Welcome to GlassBox Web OS.\n\nThe X-Ray panel shows the simulated kernel: processes, frames, swaps, resources, and scheduler decisions. Open an app from the desktop to add work.\n",
  },
  {
    path: "/home/notes/os-notes.txt",
    content:
      "Process states\n\nNEW -> READY -> RUNNING -> WAITING -> READY, or DONE. Only one process runs at a time. The scheduler picks the next READY process and the kernel accounts for every simulated tick.\n",
  },
  {
    path: "/home/notes/scheduling.txt",
    content:
      "Round Robin uses a four-tick quantum. Priority runs the lowest numeric priority first. SJF runs the shortest remaining burst first. Switching policy is a live kernel decision and appears in the event log.\n",
  },
];
