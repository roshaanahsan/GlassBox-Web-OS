import type { ReactNode } from "react";

import { Panel } from "../components/Panel";
import styles from "./XRaySection.module.css";

export interface XRaySectionProps {
  title: string;
  eyebrow?: string;
  empty?: string;
  children?: ReactNode;
}

/**
 * Stable container for one observation panel. Later X-Ray tasks replace the
 * empty state with live content without changing the shell chrome.
 */
export function XRaySection({ title, eyebrow, empty, children }: XRaySectionProps) {
  const hasContent = children !== undefined && children !== null;

  return (
    <Panel title={title} {...(eyebrow ? { eyebrow } : {})}>
      {hasContent ? (
        children
      ) : (
        <p className={styles.empty}>{empty ?? "No data yet."}</p>
      )}
    </Panel>
  );
}
