import { IconButton } from "./IconButton";
import { CloseIcon } from "./icons";
import styles from "./Toast.module.css";

export type ToastTone = "error" | "info" | "success";

export interface ToastProps {
  message: string;
  tone?: ToastTone;
  onDismiss?: (() => void) | undefined;
  dismissLabel?: string | undefined;
}

const TONE_MARK: Readonly<Record<ToastTone, string>> = {
  error: "!",
  info: "i",
  success: "\u2713",
};

/**
 * One transient notification. Errors use `alert` so a failed launch or kill is
 * announced immediately; informational tones stay polite.
 *
 * The toast is intentionally not self-dismissing: a demo viewer may be looking
 * at the X-Ray panel when a syscall fails, and the message must stay until it
 * is read or explicitly cleared.
 */
export function Toast({
  message,
  tone = "error",
  onDismiss,
  dismissLabel = "Dismiss notification",
}: ToastProps) {
  return (
    <div
      className={styles.toast}
      data-tone={tone}
      role={tone === "error" ? "alert" : "status"}
      aria-live={tone === "error" ? "assertive" : "polite"}
      aria-atomic="true"
    >
      <span className={styles.mark} aria-hidden="true">
        {TONE_MARK[tone]}
      </span>
      <p className={styles.message}>{message}</p>
      {onDismiss ? (
        <IconButton
          label={dismissLabel}
          variant="ghost"
          size="sm"
          className={styles.dismiss}
          onClick={onDismiss}
        >
          <CloseIcon />
        </IconButton>
      ) : null}
    </div>
  );
}
