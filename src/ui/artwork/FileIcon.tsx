import { useId } from "react";

import type { FileEntry } from "../../shared/contracts";
import styles from "./AppIcon.module.css";

export interface FileIconProps {
  kind: FileEntry["type"];
  size?: number | string;
}

/** Folder and document drawings shared by File Explorer and Notepad. */
export function FileIcon({ kind, size = "1.25rem" }: FileIconProps) {
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, "");

  if (kind === "directory") {
    return (
      <svg
        className={styles.icon}
        width={size}
        height={size}
        viewBox="0 0 48 48"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={`${id}b`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#4fa9b4" />
            <stop offset="1" stopColor="#1d6a77" />
          </linearGradient>
          <linearGradient id={`${id}f`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#a4e0e4" />
            <stop offset="1" stopColor="#47a3b0" />
          </linearGradient>
        </defs>
        <path
          d="M4 14a4 4 0 0 1 4-4h9.5l4.5 5H40a4 4 0 0 1 4 4v18a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4Z"
          fill="rgba(4,34,42,.24)"
        />
        <path d="M4 12a4 4 0 0 1 4-4h9.5l4.5 5H40a4 4 0 0 1 4 4v14H4Z" fill={`url(#${id}b)`} />
        <path
          d="M4 20.5A3.5 3.5 0 0 1 7.5 17h33a3.5 3.5 0 0 1 3.5 3.5V35a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4Z"
          fill={`url(#${id}f)`}
        />
        <path
          d="M5.5 18.7a3 3 0 0 1 2-.9h33a3 3 0 0 1 2 .9"
          fill="none"
          stroke="#e6fbfb"
          strokeWidth="1.3"
          strokeLinecap="round"
        />
      </svg>
    );
  }

  return (
    <svg className={styles.icon} width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
      <defs>
        <linearGradient id={`${id}p`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="1" stopColor="#dde6e7" />
        </linearGradient>
      </defs>
      <path
        d="M12 6h17l9 9v26a3 3 0 0 1-3 3H12a3 3 0 0 1-3-3V9a3 3 0 0 1 3-3Z"
        fill="rgba(4,34,42,.26)"
      />
      <path
        d="M12 4h17l9 9v26a3 3 0 0 1-3 3H12a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3Z"
        fill={`url(#${id}p)`}
        stroke="rgba(10,50,58,.26)"
        strokeWidth="0.8"
      />
      <path d="M29 4v6a3 3 0 0 0 3 3h6Z" fill="#b9c8ca" />
      <path
        d="M15 20h17M15 25.5h17M15 31h11"
        stroke="#8aa1a5"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}
