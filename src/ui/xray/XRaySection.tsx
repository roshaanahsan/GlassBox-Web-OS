import type { ReactNode } from "react";

import { Panel } from "../components/Panel";
import type { XRaySectionId } from "./SectionNav";
import styles from "./XRaySection.module.css";

export interface XRaySectionProps {
  title: string;
  /** Anchor for the section switcher. */
  id?: XRaySectionId;
  empty?: string;
  children?: ReactNode;
}

/** Stable container for one observation panel. */
export function XRaySection({ title, id, empty, children }: XRaySectionProps) {
  const hasContent = children !== undefined && children !== null;

  return (
    <Panel title={title} section={id}>
      {hasContent ? children : <p className={styles.empty}>{empty ?? "No data yet."}</p>}
    </Panel>
  );
}
