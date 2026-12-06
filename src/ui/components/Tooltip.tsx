import { cloneElement, useId, useState } from "react";
import type { ReactElement } from "react";

import styles from "./Tooltip.module.css";

export type TooltipPlacement = "top" | "bottom" | "left" | "right";

export interface TooltipProps {
  label: string;
  children: ReactElement<{ "aria-describedby"?: string }>;
  placement?: TooltipPlacement;
}

export function Tooltip({ label, children, placement = "top" }: TooltipProps) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const childDescription = children.props["aria-describedby"];
  const describedBy = open
    ? childDescription
      ? `${childDescription} ${id}`
      : id
    : childDescription;

  const trigger = cloneElement(children, describedBy ? { "aria-describedby": describedBy } : {});

  return (
    <span
      className={styles.wrapper}
      data-placement={placement}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      onFocus={() => setOpen(true)}
      onBlur={() => setOpen(false)}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          setOpen(false);
        }
      }}
    >
      {trigger}
      {open ? (
        <span className={styles.bubble} role="tooltip" id={id}>
          {label}
        </span>
      ) : null}
    </span>
  );
}
