import type { ActiveSyscallSnapshot, ExecutionMode } from "../../shared/contracts";
import { Badge } from "../components/Badge";
import styles from "./ModeBadge.module.css";

export interface ModeBadgeProps {
  mode: ExecutionMode;
  activeSyscall: ActiveSyscallSnapshot | null;
}

/**
 * Mode is read straight from the snapshot. A blocking syscall keeps the
 * process waiting, but the kernel still reports exactly what is executing;
 * this badge never guesses KERNEL from local UI state.
 */
export function ModeBadge({ mode, activeSyscall }: ModeBadgeProps) {
  const description = activeSyscall
    ? `Execution mode ${mode}, PID ${activeSyscall.pid} in ${activeSyscall.name}`
    : `Execution mode ${mode}`;

  return (
    <div className={styles.wrapper} role="status" aria-label={description}>
      <Badge tone={mode === "KERNEL" ? "warning" : "neutral"} dot>
        {mode}
      </Badge>
      {activeSyscall ? (
        <span className={styles.syscall} aria-hidden="true">
          <span className={styles.pid}>PID {activeSyscall.pid}</span>
          <span className={styles.name}>{activeSyscall.name}</span>
        </span>
      ) : null}
    </div>
  );
}
