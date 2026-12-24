import { useId } from "react";
import type { ReactNode } from "react";

import { cx } from "./cx";
import styles from "./Panel.module.css";

export interface PanelProps {
  title: string;
  description?: string;
  actions?: ReactNode;
  className?: string | undefined;
  /** Anchor used by the X-Ray section switcher. */
  section?: string | undefined;
  children: ReactNode;
}

export function Panel({ title, description, actions, className, section, children }: PanelProps) {
  const titleId = useId();

  return (
    <section
      className={cx(styles.panel, className)}
      aria-labelledby={titleId}
      data-section={section}
    >
      <header className={styles.header}>
        <div className={styles.headerCopy}>
          <h2 className={styles.title} id={titleId}>
            {title}
          </h2>
          {description ? <p className={styles.description}>{description}</p> : null}
        </div>
        {actions ? <div className={styles.actions}>{actions}</div> : null}
      </header>
      <div className={styles.body}>{children}</div>
    </section>
  );
}
