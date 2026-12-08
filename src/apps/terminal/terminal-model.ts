/**
 * Terminal scrollback model — F-020.
 *
 * Blocks are produced by the command engine without IDs. The component
 * materialises them into one line per text row so the scrollback cap is a line
 * cap, not a command cap.
 */

export type TerminalBlock =
  | { kind: "command"; text: string }
  | { kind: "output"; text: string }
  | { kind: "info"; text: string }
  | { kind: "error"; text: string }
  | {
      kind: "table";
      columns: readonly string[];
      rows: readonly (readonly string[])[];
    };

export type TerminalLine = TerminalBlock & { id: number };

/** Enough history for a demo without unbounded DOM growth. */
export const SCROLLBACK_LIMIT = 500;
export const COMMAND_HISTORY_LIMIT = 100;

/**
 * Expand multi-line text into one line per row. A single trailing newline is
 * dropped so `cat` output does not leave a phantom blank line.
 */
export function expandBlocks(
  blocks: readonly TerminalBlock[],
  startId: number,
): TerminalLine[] {
  const lines: TerminalLine[] = [];
  let id = startId;

  for (const block of blocks) {
    if (block.kind === "table") {
      lines.push({ ...block, id });
      id += 1;
      continue;
    }

    const text = block.text.endsWith("\n")
      ? block.text.slice(0, -1)
      : block.text;

    for (const row of text.split("\n")) {
      lines.push({ kind: block.kind, text: row, id });
      id += 1;
    }
  }

  return lines;
}

export function capScrollback(
  lines: readonly TerminalLine[],
  limit = SCROLLBACK_LIMIT,
): TerminalLine[] {
  if (limit <= 0) {
    return [];
  }

  return lines.length > limit ? lines.slice(lines.length - limit) : [...lines];
}

export interface HistoryStep {
  index: number;
  value: string;
}

/**
 * Move through command history. `index === history.length` means the draft
 * line; moving down from the newest command returns that draft.
 */
export function historyStep(
  history: readonly string[],
  index: number,
  direction: "up" | "down",
  draft: string,
): HistoryStep {
  if (history.length === 0) {
    return { index: 0, value: draft };
  }

  const clamped = Math.max(0, Math.min(index, history.length));

  if (direction === "up") {
    const next = Math.max(0, clamped - 1);
    return { index: next, value: history[next] ?? draft };
  }

  if (clamped >= history.length) {
    return { index: history.length, value: draft };
  }

  const next = clamped + 1;
  return {
    index: next,
    value: next === history.length ? draft : (history[next] ?? draft),
  };
}
