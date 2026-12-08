import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";

import type {
  FileEntry,
  Pid,
  ProcessState,
  Tick,
} from "../../shared/contracts";
import { MAX_FILE_SIZE_BYTES } from "../../shared/constants";
import {
  useEvents,
  useKernelActions,
  useProcess,
} from "../../runtime/use-kernel";
import { Button } from "../../ui/components/Button";
import { cx } from "../../ui/components/cx";
import type { FileOpenRequest } from "../../ui/windows/window-state";
import {
  DEFAULT_NOTEPAD_PATH,
  NOTEPAD_HOME,
  formatBytes,
  isDirty,
  listDirectory,
  parentDirectory,
  readTextFile,
  writeTextFile,
} from "./notepad-files";
import styles from "./notepad.module.css";

export interface NotepadViewProps {
  path: string;
  content: string;
  dirty: boolean;
  processState: ProcessState;
  waitingPath: string | null;
  savedAtTick: Tick | null;
  error: string | null;
  openDialog: boolean;
  browsePath: string;
  browseEntries: readonly FileEntry[];
  browseError: string | null;
  pendingPath: string | null;
  onContentChange: (value: string) => void;
  onSave: () => void;
  onOpenDialog: () => void;
  onCloseDialog: () => void;
  onBrowse: (path: string) => void;
  onChooseFile: (path: string) => void;
  onConfirmOpen: () => void;
  onCancelOpen: () => void;
}

/**
 * Presentational Notepad. State and syscalls live in `Notepad`; this split
 * keeps table, prompt, and disabled-state markup testable in Node.
 */
export function NotepadView({
  path,
  content,
  dirty,
  processState,
  waitingPath,
  savedAtTick,
  error,
  openDialog,
  browsePath,
  browseEntries,
  browseError,
  pendingPath,
  onContentChange,
  onSave,
  onOpenDialog,
  onCloseDialog,
  onBrowse,
  onChooseFile,
  onConfirmOpen,
  onCancelOpen,
}: NotepadViewProps) {
  const ended = processState === "DONE";
  const blocked = waitingPath !== null;
  const canSave = dirty && !ended && !blocked;

  function handleEditorKeyDown(
    event: KeyboardEvent<HTMLTextAreaElement>,
  ): void {
    if (
      (event.ctrlKey || event.metaKey) &&
      event.key.toLowerCase() === "s"
    ) {
      event.preventDefault();
      onSave();
    }
  }

  return (
    <section
      className={styles.notepad}
      aria-label="Notepad session"
      data-ended={ended ? "true" : "false"}
    >
      <header className={styles.header}>
        <div className={styles.fileRow}>
          <span className={styles.path} title={path}>
            {path}
          </span>
          <span
            className={cx(styles.dirty, dirty && styles.dirtyActive)}
            data-dirty={dirty ? "true" : "false"}
            aria-live="polite"
          >
            {dirty ? "Unsaved changes" : "Saved"}
          </span>
          <Button
            size="sm"
            variant="ghost"
            aria-label="Open file"
            disabled={ended || blocked}
            onClick={onOpenDialog}
          >
            Open
          </Button>
          <Button
            size="sm"
            variant="primary"
            aria-label="Save file"
            disabled={!canSave}
            onClick={onSave}
          >
            Save
          </Button>
        </div>
        {error !== null ? (
          <p className={styles.error} role="alert">
            {error}
          </p>
        ) : null}
        {pendingPath !== null ? (
          <div
            className={styles.confirmBar}
            role="alertdialog"
            aria-label="Discard unsaved changes?"
          >
            <p className={styles.confirmCopy}>
              Discard unsaved changes and open{" "}
              <strong>{pendingPath}</strong>?
            </p>
            <div className={styles.confirmActions}>
              <Button size="sm" variant="ghost" onClick={onCancelOpen}>
                Keep editing
              </Button>
              <Button size="sm" variant="danger" onClick={onConfirmOpen}>
                Discard and open
              </Button>
            </div>
          </div>
        ) : null}
      </header>

      <div className={styles.editorWrap}>
        <textarea
          className={styles.editor}
          aria-label="File content"
          value={content}
          disabled={ended}
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          onChange={(event) => {
            onContentChange(event.target.value);
          }}
          onKeyDown={handleEditorKeyDown}
        />
        <span className={styles.editorHint} aria-hidden="true">
          Ctrl+S saves
        </span>
      </div>

      <footer className={styles.footer}>
        <span
          className={styles.processState}
          data-state={processState}
          aria-label={`Process state ${processState}`}
        >
          {processState}
        </span>
        <span className={styles.status} aria-live="polite">
          {ended
            ? "Process ended"
            : blocked
              ? `Waiting on file I/O${waitingPath === null ? "" : ` (${waitingPath})`}`
              : dirty
                ? "Unsaved changes"
                : savedAtTick !== null
                  ? `Saved at tick ${savedAtTick}`
                  : "Ready"}
        </span>
        <span className={styles.size}>
          {formatBytes(content.length)} / {formatBytes(MAX_FILE_SIZE_BYTES)}
        </span>
      </footer>

      {openDialog ? (
        <div className={styles.dialogScrim}>
          <section
            className={styles.dialog}
            role="dialog"
            aria-modal="true"
            aria-label="Open file"
          >
            <header className={styles.dialogHeader}>
              <div className={styles.dialogTitles}>
                <p className={styles.dialogTitle}>Open a text file</p>
                <p className={styles.dialogPath}>{browsePath}</p>
              </div>
              <Button size="sm" variant="ghost" onClick={onCloseDialog}>
                Cancel
              </Button>
            </header>
            <div className={styles.browseRow}>
              <Button
                size="sm"
                variant="ghost"
                disabled={browsePath === "/"}
                onClick={() => onBrowse(parentDirectory(browsePath))}
              >
                Up
              </Button>
              <span className={styles.browseHint}>
                Folders open here; files load into the editor.
              </span>
            </div>
            {browseError !== null ? (
              <p className={styles.error} role="alert">
                {browseError}
              </p>
            ) : browseEntries.length === 0 ? (
              <p className={styles.empty}>No files here.</p>
            ) : (
              <ul className={styles.entryList}>
                {browseEntries.map((entry) => (
                  <li key={entry.path}>
                    <button
                      type="button"
                      className={styles.entry}
                      data-kind={entry.type}
                      onClick={() => {
                        if (entry.type === "directory") {
                          onBrowse(entry.path);
                        } else {
                          onChooseFile(entry.path);
                        }
                      }}
                    >
                      <span className={styles.entryGlyph} aria-hidden="true">
                        {entry.type === "directory" ? "/" : "T"}
                      </span>
                      <span className={styles.entryName}>
                        {entry.name}
                        {entry.type === "directory" ? "/" : ""}
                      </span>
                      <span className={styles.entryMeta}>
                        {entry.type === "directory"
                          ? "Folder"
                          : formatBytes(entry.sizeBytes)}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      ) : null}
    </section>
  );
}

export interface NotepadProps {
  pid: Pid;
  /** File Explorer passes a path here in U-010. */
  initialPath?: string | undefined;
  /** File Explorer updates this when focusing an already-open Notepad window. */
  fileRequest?: FileOpenRequest | undefined;
}

/**
 * Notepad app — F-021.
 *
 * The draft is UI state. Every load and save goes through `client.syscall`;
 * the process snapshot drives the I/O wait state and the terminated label.
 */
export function Notepad({
  pid,
  initialPath = DEFAULT_NOTEPAD_PATH,
  fileRequest,
}: NotepadProps) {
  const actions = useKernelActions();
  const events = useEvents();
  const process = useProcess(pid);
  const [path, setPath] = useState(fileRequest?.path ?? initialPath);
  const [content, setContent] = useState("");
  const [savedContent, setSavedContent] = useState("");
  const [savedAtTick, setSavedAtTick] = useState<Tick | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [openDialog, setOpenDialog] = useState(false);
  const [browsePath, setBrowsePath] = useState(NOTEPAD_HOME);
  const [browseEntries, setBrowseEntries] = useState<FileEntry[]>([]);
  const [browseError, setBrowseError] = useState<string | null>(null);
  const [pendingPath, setPendingPath] = useState<string | null>(null);
  const lastFileTokenRef = useRef<number | null>(fileRequest?.token ?? null);
  const lastFsEventSeqRef = useRef(0);

  const processState = process?.state ?? "DONE";
  const ended = processState === "DONE";
  const waitingFor = process?.waitingFor ?? null;
  const waitingPath = waitingFor?.kind === "io" ? (waitingFor.path ?? path) : null;
  const dirty = isDirty(content, savedContent);

  useEffect(() => {
    const result = readTextFile(actions.syscall, pid, path);

    if (result.ok) {
      setContent(result.data.content);
      setSavedContent(result.data.content);
      setSavedAtTick(null);
      setError(null);
    } else {
      setContent("");
      setSavedContent("");
      setSavedAtTick(null);
      setError(result.error);
    }
  }, [actions, path, pid]);

  const browse = useCallback(
    (nextPath: string) => {
      setBrowsePath(nextPath);
      const result = listDirectory(actions.syscall, pid, nextPath);

      if (result.ok) {
        setBrowseEntries(result.data);
        setBrowseError(null);
      } else {
        setBrowseEntries([]);
        setBrowseError(result.error);
      }
    },
    [actions, pid],
  );

  const openFileDialog = useCallback(() => {
    setOpenDialog(true);
    const start = parentDirectory(path);
    browse(start === "/" ? NOTEPAD_HOME : start);
  }, [browse, path]);

  const requestOpen = useCallback(
    (nextPath: string) => {
      setOpenDialog(false);

      if (dirty) {
        setPendingPath(nextPath);
        return;
      }

      setPath(nextPath);
    },
    [dirty],
  );

  const confirmOpen = useCallback(() => {
    if (pendingPath !== null) {
      setPath(pendingPath);
      setPendingPath(null);
    }
  }, [pendingPath]);

  const cancelOpen = useCallback(() => {
    setPendingPath(null);
  }, []);

  useEffect(() => {
    if (fileRequest === undefined) {
      return;
    }

    if (lastFileTokenRef.current === fileRequest.token) {
      return;
    }

    lastFileTokenRef.current = fileRequest.token;

    if (fileRequest.path !== path) {
      requestOpen(fileRequest.path);
    }
  }, [fileRequest, path, requestOpen]);

  useEffect(() => {
    if (events.length === 0) {
      return;
    }

    const latest = events[events.length - 1];

    if (!latest || latest.seq <= lastFsEventSeqRef.current) {
      return;
    }

    const hasFsEvent = events.some(
      (event) =>
        event.seq > lastFsEventSeqRef.current &&
        (event.type.startsWith("fs:") || event.type === "kernel:reset"),
    );
    lastFsEventSeqRef.current = latest.seq;

    if (hasFsEvent && openDialog) {
      browse(browsePath);
    }
  }, [browse, browsePath, events, openDialog]);

  const save = useCallback(() => {
    if (!dirty || ended || waitingPath !== null) {
      return;
    }

    const result = writeTextFile(actions.syscall, pid, path, content);

    if (result.ok) {
      setSavedContent(content);
      setSavedAtTick(result.data.modifiedAtTick);
      setError(null);
    } else {
      setError(result.error);
    }
  }, [actions, content, dirty, ended, path, pid, waitingPath]);

  return (
    <NotepadView
      path={path}
      content={content}
      dirty={dirty}
      processState={processState}
      waitingPath={waitingPath}
      savedAtTick={savedAtTick}
      error={error}
      openDialog={openDialog}
      browsePath={browsePath}
      browseEntries={browseEntries}
      browseError={browseError}
      pendingPath={pendingPath}
      onContentChange={setContent}
      onSave={save}
      onOpenDialog={openFileDialog}
      onCloseDialog={() => {
        setOpenDialog(false);
      }}
      onBrowse={browse}
      onChooseFile={requestOpen}
      onConfirmOpen={confirmOpen}
      onCancelOpen={cancelOpen}
    />
  );
}
