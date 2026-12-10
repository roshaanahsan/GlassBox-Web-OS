interface IconProps {
  className?: string | undefined;
}

const iconProps = {
  "aria-hidden": true,
  fill: "none",
  focusable: false,
  height: "1em",
  stroke: "currentColor",
  strokeLinecap: "round",
  strokeLinejoin: "round",
  strokeWidth: 1.8,
  viewBox: "0 0 24 24",
  width: "1em",
} as const;

export function PanelRightIcon({ className }: IconProps) {
  return (
    <svg {...iconProps} className={className}>
      <rect height="16" rx="2" width="18" x="3" y="4" />
      <path d="M15 4v16" />
    </svg>
  );
}

export function CloseIcon({ className }: IconProps) {
  return (
    <svg {...iconProps} className={className}>
      <path d="m6 6 12 12M18 6 6 18" />
    </svg>
  );
}

export function ChevronDownIcon({ className }: IconProps) {
  return (
    <svg {...iconProps} className={className}>
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}

export function LauncherIcon({ className }: IconProps) {
  return (
    <svg {...iconProps} className={className}>
      <rect height="6" rx="1.5" width="6" x="4" y="4" />
      <rect height="6" rx="1.5" width="6" x="14" y="4" />
      <rect height="6" rx="1.5" width="6" x="4" y="14" />
      <rect height="6" rx="1.5" width="6" x="14" y="14" />
    </svg>
  );
}

export function ResetIcon({ className }: IconProps) {
  return (
    <svg {...iconProps} className={className}>
      <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
      <path d="M3 3v5h5" />
    </svg>
  );
}

export function MinimizeIcon({ className }: IconProps) {
  return (
    <svg {...iconProps} className={className}>
      <path d="M5 12h14" />
    </svg>
  );
}

export function MaximizeIcon({ className }: IconProps) {
  return (
    <svg {...iconProps} className={className}>
      <rect height="14" rx="1.5" width="14" x="5" y="5" />
    </svg>
  );
}

export function RestoreIcon({ className }: IconProps) {
  return (
    <svg {...iconProps} className={className}>
      <rect height="11" rx="1.5" width="11" x="8" y="5" />
      <path d="M5 8v9a2 2 0 0 0 2 2h9" />
    </svg>
  );
}
