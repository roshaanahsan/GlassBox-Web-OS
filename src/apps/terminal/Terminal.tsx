import {
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type RefObject,
  type UIEvent,
} from "react";

import type { Pid, ProcessState } from "../../shared/contracts";
import { useKernelActions, useProcess } from "../../runtime/use-kernel";
import { ProcessStatusBar } from "../../ui/components/ProcessStatusBar";
import { cx } from "../../ui/components/cx";
import { WindowActionsContext } from "../../ui/windows/window-context";
import { runTerminalCommand } from "./terminal-commands";
import {
  COMMAND_HISTORY_LIMIT,
  capScrollback,
  expandBlocks,
  historyStep,
  type TerminalBlock,
  type TerminalLine,
} from "./terminal-model";
import styles from "./terminal.module.css";

const WELCOME: readonly TerminalBlock[] = [
  { kind: "info", text: "Talk to the kernel through system calls." },
  { kind: "output", text: "Type help for the list." },
];

export interface TerminalViewProps {
  lines: readonly TerminalLine[];
  input: string;
  processState: ProcessState;
  onInputChange: (value: string) => void;
  onSubmit: () => void;
  onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => void;
  showJump?: boolean;
  onJumpToLatest?: (() => void) | undefined;
  scrollerRef?: RefObject<HTMLDivElement> | undefined;
  inputRef?: RefObject<HTMLInputElement> | undefined;
  onScroll?: ((event: UIEvent<HTMLDivElement>) => void) | undefined;
}

/**
 * Presentational terminal. Kept separate from the syscall wiring so static
 * markup tests can cover the table, prompt, and ended state without a DOM.
 */
export function TerminalView({
  lines,
  input,
  processState,
  onInputChange,
  onSubmit,
  onKeyDown,
  showJump = false,
  onJumpToLatest,
  scrollerRef,
  inputRef,
  onScroll,
}: TerminalViewProps) {
  const inputId = useId();
  const ended = processState === "DONE";

  return (
    <section
      className={styles.terminal}
      aria-label="Terminal session"
      data-ended={ended ? "true" : "false"}
    >
      <div
        className={styles.scroller}
        ref={scrollerRef}
        onScroll={onScroll}
        data-terminal-scroller="true"
      >
        <ol className={styles.log} aria-label="Terminal output">
          {lines.map((line) => (
            <li
              key={line.id}
              className={cx(
                styles.line,
                line.kind === "command" && styles.command,
                line.kind === "output" && styles.output,
                line.kind === "info" && styles.info,
                line.kind === "error" && styles.error,
                line.kind === "table" && styles.tableLine,
              )}
              data-kind={line.kind}
            >
              {line.kind === "table" ? (
                <table className={styles.table}>
                  <thead>
                    <tr>
                      {line.columns.map((column) => (
                        <th key={column} scope="col">
                          {column}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {line.rows.map((row, rowIndex) => (
                      <tr key={rowIndex}>
                        {row.map((cell, cellIndex) => (
                          <td key={cellIndex}>{cell}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : line.kind === "command" ? (
                <>
                  <span className={styles.promptMark} aria-hidden="true">
                    $
                  </span>{" "}
                  <span className={styles.lineText}>{line.text === "" ? "\u00a0" : line.text}</span>
                </>
              ) : (
                <span className={styles.lineText}>{line.text === "" ? "\u00a0" : line.text}</span>
              )}
            </li>
          ))}
        </ol>
      </div>

      <form
        className={styles.inputRow}
        aria-label="Terminal command input"
        onSubmit={(event) => {
          event.preventDefault();
          onSubmit();
        }}
      >
        <label className={styles.prompt} htmlFor={inputId}>
          guest@glassbox:~$
        </label>
        <input
          id={inputId}
          ref={inputRef}
          className={styles.input}
          type="text"
          value={input}
          aria-label="Terminal command"
          autoComplete="off"
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          disabled={ended}
          autoFocus
          placeholder={ended ? "Process ended" : "Type a command"}
          onChange={(event) => {
            onInputChange(event.target.value);
          }}
          onKeyDown={onKeyDown}
        />
        {showJump && !ended ? (
          <button type="button" className={styles.jump} onClick={onJumpToLatest}>
            Jump to latest
          </button>
        ) : null}
      </form>
      <ProcessStatusBar
        state={processState}
        status={ended ? "Process ended" : "Up and Down recall earlier commands"}
      />
    </section>
  );
}

export interface TerminalProps {
  pid: Pid;
}

/**
 * Terminal app — F-020.
 *
 * Every command runs through `client.syscall(pid, ...)`; the app never reads
 * kernel internals. The process snapshot only drives the prompt state and
 * status label.
 */
export function Terminal({ pid }: TerminalProps) {
  const actions = useKernelActions();
  const windowActions = useContext(WindowActionsContext);
  const process = useProcess(pid);
  const nextIdRef = useRef(1);
  const [lines, setLines] = useState<TerminalLine[]>(() => {
    const initial = expandBlocks(WELCOME, 1);
    nextIdRef.current = initial.length + 1;
    return initial;
  });
  const [input, setInput] = useState("");
  const [history, setHistory] = useState<readonly string[]>([]);
  const [historyIndex, setHistoryIndex] = useState(0);
  const [showJump, setShowJump] = useState(false);
  const [scrollSignal, setScrollSignal] = useState(0);
  const draftRef = useRef("");
  const stickRef = useRef(true);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const scroller = scrollerRef.current;

    if (stickRef.current && scroller !== null) {
      scroller.scrollTop = scroller.scrollHeight;
    }
  }, [lines, scrollSignal]);

  const jumpToLatest = useCallback(() => {
    stickRef.current = true;
    setShowJump(false);
    setScrollSignal((value) => value + 1);
  }, []);

  const submit = useCallback(() => {
    const command = input.trim();

    if (command === "") {
      setInput("");
      return;
    }

    const result = runTerminalCommand(command, {
      pid,
      syscall: actions.syscall,
    });

    if (result.spawned !== undefined) {
      windowActions?.openWindow({
        appKind: result.spawned.kind,
        pid: result.spawned.pid,
      });
    }

    if (result.clear === true) {
      setLines([]);
    } else {
      const appended = expandBlocks(result.blocks, nextIdRef.current);
      nextIdRef.current += appended.length;
      setLines((current) => capScrollback([...current, ...appended]));
    }

    const nextHistory =
      history[history.length - 1] === command
        ? history
        : [...history, command].slice(-COMMAND_HISTORY_LIMIT);

    setHistory(nextHistory);
    setHistoryIndex(nextHistory.length);
    draftRef.current = "";
    setInput("");
    stickRef.current = true;
    setShowJump(false);
    setScrollSignal((value) => value + 1);
  }, [actions, history, input, pid, windowActions]);

  const handleKeyDown = useCallback(
    (event: KeyboardEvent<HTMLInputElement>) => {
      if (event.key !== "ArrowUp" && event.key !== "ArrowDown") {
        return;
      }

      event.preventDefault();

      if (historyIndex >= history.length) {
        draftRef.current = input;
      }

      const step = historyStep(
        history,
        historyIndex,
        event.key === "ArrowUp" ? "up" : "down",
        draftRef.current,
      );

      setHistoryIndex(step.index);
      setInput(step.value);
    },
    [history, historyIndex, input],
  );

  const handleInputChange = useCallback(
    (value: string) => {
      setInput(value);
      setHistoryIndex(history.length);
      draftRef.current = value;
    },
    [history.length],
  );

  const handleScroll = useCallback((event: UIEvent<HTMLDivElement>) => {
    const scroller = event.currentTarget;
    const atBottom = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight <= 24;

    stickRef.current = atBottom;
    setShowJump(!atBottom);
  }, []);

  return (
    <TerminalView
      lines={lines}
      input={input}
      processState={process?.state ?? "DONE"}
      onInputChange={handleInputChange}
      onSubmit={submit}
      onKeyDown={handleKeyDown}
      showJump={showJump}
      onJumpToLatest={jumpToLatest}
      scrollerRef={scrollerRef}
      inputRef={inputRef}
      onScroll={handleScroll}
    />
  );
}
