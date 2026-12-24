import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
  type KeyboardEvent,
} from "react";

import { useEvents, useKernelActions, useProcess, useSnapshot } from "../../runtime/use-kernel";
import type { FileEntry, Pid, ProcessState } from "../../shared/contracts";
import { FileIcon } from "../../ui/artwork/FileIcon";
import { Button } from "../../ui/components/Button";
import { IconButton } from "../../ui/components/IconButton";
import { ProcessStatusBar } from "../../ui/components/ProcessStatusBar";
import { Tooltip } from "../../ui/components/Tooltip";
import {
  ChevronUpIcon,
  CloseIcon,
  FileAddIcon,
  FolderAddIcon,
  ResetIcon,
} from "../../ui/components/icons";
import { useOpenFile, type OpenFileHandler } from "../../ui/windows/open-file-context";
import {
  DEFAULT_EXPLORER_PATH,
  ROOT_PATH,
  buildBreadcrumbs,
  createFolder,
  createTextFile,
  deleteEntry,
  flattenFolderTree,
  formatBytes,
  isFsRefreshEvent,
  listDirectory,
  parentDirectory,
  type FolderTreeItem,
} from "./files-model";
import styles from "./files.module.css";

export type CreateMode = "file" | "folder" | null;

export interface FileExplorerViewProps {
  currentPath: string;
  entries: readonly FileEntry[];
  folderTree: readonly FolderTreeItem[];
  processState: ProcessState;
  waitingPath: string | null;
  error: string | null;
  createMode: CreateMode;
  createName: string;
  pendingDelete: FileEntry | null;
  onNavigate: (path: string) => void;
  onOpenFile: (path: string) => void;
  onRefresh: () => void;
  onStartCreate: (mode: "file" | "folder") => void;
  onCancelCreate: () => void;
  onCreateNameChange: (name: string) => void;
  onSubmitCreate: () => void;
  onRequestDelete: (entry: FileEntry) => void;
  onConfirmDelete: () => void;
  onCancelDelete: () => void;
  onDismissError: () => void;
}

function summarizeEntries(entries: readonly FileEntry[]): string {
  const folders = entries.filter((entry) => entry.type === "directory").length;
  const files = entries.length - folders;
  const folderLabel = folders === 1 ? "1 folder" : `${folders} folders`;
  const fileLabel = files === 1 ? "1 file" : `${files} files`;

  return `${entries.length} ${entries.length === 1 ? "item" : "items"} (${folderLabel}, ${fileLabel})`;
}

/**
 * Presentational File Explorer. State and syscalls live in `FileExplorer`
 * so markup, empty states, and confirmation bars stay testable in Node.
 */
export function FileExplorerView({
  currentPath,
  entries,
  folderTree,
  processState,
  waitingPath,
  error,
  createMode,
  createName,
  pendingDelete,
  onNavigate,
  onOpenFile,
  onRefresh,
  onStartCreate,
  onCancelCreate,
  onCreateNameChange,
  onSubmitCreate,
  onRequestDelete,
  onConfirmDelete,
  onCancelDelete,
  onDismissError,
}: FileExplorerViewProps) {
  const ended = processState === "DONE";
  const blocked = waitingPath !== null;
  const breadcrumbs = buildBreadcrumbs(currentPath);
  const entryButtonRefs = useRef<(HTMLButtonElement | null)[]>([]);

  function handleFormSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    onSubmitCreate();
  }

  function handleCreateKeyDown(event: KeyboardEvent<HTMLInputElement>): void {
    if (event.key === "Escape") {
      event.preventDefault();
      onCancelCreate();
    }
  }

  function handleEntryKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number): void {
    if (event.key === "ArrowDown" || event.key === "ArrowRight") {
      event.preventDefault();
      const next = entryButtonRefs.current[index + 1];
      next?.focus();
      return;
    }

    if (event.key === "ArrowUp" || event.key === "ArrowLeft") {
      event.preventDefault();
      const previous = entryButtonRefs.current[index - 1];
      previous?.focus();
      return;
    }

    if (event.key === "Backspace" && currentPath !== ROOT_PATH && !ended) {
      event.preventDefault();
      onNavigate(parentDirectory(currentPath));
    }
  }

  return (
    <section
      className={styles.explorer}
      aria-label="File Explorer"
      data-ended={ended ? "true" : "false"}
    >
      <header className={styles.header}>
        <div className={styles.toolbar}>
          <IconButton
            label="Up one folder"
            size="sm"
            disabled={ended || currentPath === ROOT_PATH}
            onClick={() => onNavigate(parentDirectory(currentPath))}
          >
            <ChevronUpIcon />
          </IconButton>
          <nav className={styles.breadcrumbs} aria-label="Breadcrumb">
            {breadcrumbs.map((segment, index) => {
              const isCurrent = segment.path === currentPath;
              return (
                <span key={segment.path}>
                  {index > 0 ? (
                    <span className={styles.crumbSep} aria-hidden="true">
                      /
                    </span>
                  ) : null}
                  <button
                    type="button"
                    className={styles.crumbButton}
                    aria-current={isCurrent ? "location" : undefined}
                    disabled={ended}
                    onClick={() => onNavigate(segment.path)}
                  >
                    {segment.path === ROOT_PATH ? "GlassBox" : segment.label}
                  </button>
                </span>
              );
            })}
          </nav>
          <div className={styles.actions}>
            <Tooltip label="New file" placement="bottom">
              <IconButton
                label="New file"
                size="sm"
                disabled={ended}
                onClick={() => onStartCreate("file")}
              >
                <FileAddIcon />
              </IconButton>
            </Tooltip>
            <Tooltip label="New folder" placement="bottom">
              <IconButton
                label="New folder"
                size="sm"
                disabled={ended}
                onClick={() => onStartCreate("folder")}
              >
                <FolderAddIcon />
              </IconButton>
            </Tooltip>
            <Tooltip label="Refresh folder" placement="bottom">
              <IconButton label="Refresh folder" size="sm" disabled={ended} onClick={onRefresh}>
                <ResetIcon />
              </IconButton>
            </Tooltip>
          </div>
        </div>

        {createMode !== null ? (
          <form
            className={styles.createForm}
            onSubmit={handleFormSubmit}
            aria-label={createMode === "folder" ? "Create new folder" : "Create new file"}
          >
            <label className={styles.createLabel} htmlFor="files-create-name">
              {createMode === "folder" ? "Folder name" : "File name"}
            </label>
            <input
              id="files-create-name"
              className={styles.createInput}
              type="text"
              value={createName}
              placeholder={createMode === "folder" ? "archive" : "notes.txt"}
              disabled={ended}
              autoFocus
              onChange={(event) => onCreateNameChange(event.target.value)}
              onKeyDown={handleCreateKeyDown}
            />
            <Button size="sm" variant="primary" type="submit" disabled={ended}>
              Create
            </Button>
            <Button size="sm" variant="ghost" onClick={onCancelCreate}>
              Cancel
            </Button>
          </form>
        ) : null}

        {error !== null ? (
          <div className={styles.errorBar} role="alert">
            <p className={styles.errorText}>{error}</p>
            <Button size="sm" variant="ghost" aria-label="Dismiss error" onClick={onDismissError}>
              Dismiss
            </Button>
          </div>
        ) : null}

        {pendingDelete !== null ? (
          <div
            className={styles.confirmBar}
            role="alertdialog"
            aria-label={`Delete ${pendingDelete.name}?`}
          >
            <p className={styles.confirmCopy}>
              Delete {pendingDelete.type === "directory" ? "folder" : "file"}{" "}
              <strong>{pendingDelete.path}</strong>?
            </p>
            <div className={styles.confirmActions}>
              <Button size="sm" variant="ghost" onClick={onCancelDelete}>
                Cancel
              </Button>
              <Button size="sm" variant="danger" disabled={ended} onClick={onConfirmDelete}>
                Delete
              </Button>
            </div>
          </div>
        ) : null}
      </header>

      <div className={styles.workspace}>
        <aside className={styles.sidebar} aria-label="Folder tree">
          {folderTree.length === 0 ? (
            <p className={styles.emptyCopy}>No folders</p>
          ) : (
            <ul className={styles.treeList}>
              {folderTree.map((item) => {
                const active = item.path === currentPath;
                const depthStyle = { "--depth": item.depth } as CSSProperties;
                return (
                  <li key={item.path}>
                    <button
                      type="button"
                      className={styles.treeButton}
                      style={depthStyle}
                      data-active={active ? "true" : "false"}
                      aria-current={active ? "location" : undefined}
                      disabled={ended}
                      onClick={() => onNavigate(item.path)}
                    >
                      <FileIcon kind="directory" size="1.125rem" />
                      <span className={styles.treeName}>
                        {item.path === ROOT_PATH ? "GlassBox" : item.name}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </aside>

        <div className={styles.main} aria-label="Folder contents">
          {entries.length === 0 ? (
            <div className={styles.empty}>
              <p className={styles.emptyTitle}>This folder is empty.</p>
              <p className={styles.emptyCopy}>
                Create a text file or subfolder using the toolbar above.
              </p>
            </div>
          ) : (
            <ul className={styles.entryList}>
              {entries.map((entry, index) => (
                <li key={entry.path} className={styles.entryRow} data-kind={entry.type}>
                  <button
                    ref={(element) => {
                      entryButtonRefs.current[index] = element;
                    }}
                    type="button"
                    className={styles.entryButton}
                    data-kind={entry.type}
                    title={`${entry.path}, changed at tick ${entry.modifiedAtTick}`}
                    disabled={ended}
                    onClick={() => {
                      if (entry.type === "directory") {
                        onNavigate(entry.path);
                      } else {
                        onOpenFile(entry.path);
                      }
                    }}
                    onKeyDown={(event) => handleEntryKeyDown(event, index)}
                  >
                    <FileIcon kind={entry.type} size="3.75rem" />
                    <span className={styles.entryName}>{entry.name}</span>
                    <span className={styles.entryMeta}>
                      {entry.type === "directory" ? "Folder" : formatBytes(entry.sizeBytes)}
                    </span>
                  </button>
                  <button
                    type="button"
                    className={styles.deleteButton}
                    aria-label={`Delete ${entry.name}`}
                    disabled={ended}
                    onClick={() => onRequestDelete(entry)}
                  >
                    <CloseIcon />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <ProcessStatusBar
        state={processState}
        status={
          ended
            ? "Process ended"
            : blocked
              ? `Waiting on file I/O${waitingPath === null ? "" : ` (${waitingPath})`}`
              : summarizeEntries(entries)
        }
        detail={currentPath}
      />
    </section>
  );
}

export interface FileExplorerProps {
  pid: Pid;
  initialPath?: string;
  onOpenFile?: OpenFileHandler;
}

/**
 * File Explorer app — F-023.
 *
 * Reads and mutates the simulated filesystem through `client.syscall`, listens
 * for `fs:*` events to stay synchronized with Notepad and Terminal, and opens
 * text files in Notepad.
 */
export function FileExplorer({
  pid,
  initialPath = DEFAULT_EXPLORER_PATH,
  onOpenFile: propOpenFile,
}: FileExplorerProps) {
  const actions = useKernelActions();
  const snapshot = useSnapshot();
  const events = useEvents();
  const process = useProcess(pid);
  const contextOpenFile = useOpenFile();
  const openFileHandler = propOpenFile ?? contextOpenFile;

  const [currentPath, setCurrentPath] = useState(initialPath);
  const [entries, setEntries] = useState<FileEntry[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [createMode, setCreateMode] = useState<CreateMode>(null);
  const [createName, setCreateName] = useState("");
  const [pendingDelete, setPendingDelete] = useState<FileEntry | null>(null);
  const lastHandledSeqRef = useRef(0);

  const processState = process?.state ?? "DONE";
  const ended = processState === "DONE";
  const waitingFor = process?.waitingFor ?? null;
  const waitingPath =
    waitingFor?.kind === "io" && waitingFor.operation !== "sleep"
      ? (waitingFor.path ?? currentPath)
      : null;

  const folderTree = useMemo(
    () => flattenFolderTree(snapshot.kernel.filesystem),
    [snapshot.kernel.filesystem],
  );

  const loadDirectory = useCallback(
    (targetPath: string, fallBackToParent: boolean) => {
      const result = listDirectory(actions.syscall, pid, targetPath);

      if (result.ok) {
        setEntries(result.data);
        setError(null);
        return;
      }

      if (fallBackToParent && targetPath !== ROOT_PATH) {
        const parent = parentDirectory(targetPath);
        const fallback = listDirectory(actions.syscall, pid, parent);

        if (fallback.ok) {
          setCurrentPath(parent);
          setEntries(fallback.data);
          setError(null);
          return;
        }
      }

      setEntries([]);
      setError(result.error);
    },
    [actions, pid],
  );

  useEffect(() => {
    if (ended) {
      return;
    }

    loadDirectory(currentPath, true);
  }, [currentPath, ended, loadDirectory]);

  useEffect(() => {
    if (events.length === 0) {
      return;
    }

    const latest = events[events.length - 1];

    if (!latest || latest.seq <= lastHandledSeqRef.current) {
      return;
    }

    const hasRelevantEvent = events.some(
      (event) => event.seq > lastHandledSeqRef.current && isFsRefreshEvent(event),
    );
    lastHandledSeqRef.current = latest.seq;

    if (hasRelevantEvent && !ended) {
      loadDirectory(currentPath, true);
    }
  }, [currentPath, ended, events, loadDirectory]);

  const navigate = useCallback((nextPath: string) => {
    setCreateMode(null);
    setCreateName("");
    setPendingDelete(null);
    setError(null);
    setCurrentPath(nextPath);
  }, []);

  const openTextFile = useCallback(
    (filePath: string) => {
      if (ended) {
        return;
      }

      if (openFileHandler !== null) {
        openFileHandler(filePath);
      }
    },
    [ended, openFileHandler],
  );

  const startCreate = useCallback((mode: "file" | "folder") => {
    setPendingDelete(null);
    setError(null);
    setCreateMode(mode);
    setCreateName("");
  }, []);

  const cancelCreate = useCallback(() => {
    setCreateMode(null);
    setCreateName("");
  }, []);

  const submitCreate = useCallback(() => {
    if (ended || createMode === null) {
      return;
    }

    const result =
      createMode === "folder"
        ? createFolder(actions.syscall, pid, currentPath, createName)
        : createTextFile(actions.syscall, pid, currentPath, createName);

    if (!result.ok) {
      setError(result.error);
      return;
    }

    setCreateMode(null);
    setCreateName("");
    loadDirectory(currentPath, false);
  }, [actions, createMode, createName, currentPath, ended, loadDirectory, pid]);

  const confirmDelete = useCallback(() => {
    if (ended || pendingDelete === null) {
      return;
    }

    const result = deleteEntry(actions.syscall, pid, pendingDelete.path);
    setPendingDelete(null);

    if (!result.ok) {
      setError(result.error);
      return;
    }

    loadDirectory(currentPath, false);
  }, [actions, currentPath, ended, loadDirectory, pendingDelete, pid]);

  return (
    <FileExplorerView
      currentPath={currentPath}
      entries={entries}
      folderTree={folderTree}
      processState={processState}
      waitingPath={waitingPath}
      error={error}
      createMode={createMode}
      createName={createName}
      pendingDelete={pendingDelete}
      onNavigate={navigate}
      onOpenFile={openTextFile}
      onRefresh={() => loadDirectory(currentPath, true)}
      onStartCreate={startCreate}
      onCancelCreate={cancelCreate}
      onCreateNameChange={setCreateName}
      onSubmitCreate={submitCreate}
      onRequestDelete={(entry) => {
        setCreateMode(null);
        setError(null);
        setPendingDelete(entry);
      }}
      onConfirmDelete={confirmDelete}
      onCancelDelete={() => setPendingDelete(null)}
      onDismissError={() => setError(null)}
    />
  );
}
