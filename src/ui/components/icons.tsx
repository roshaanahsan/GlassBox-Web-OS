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
  strokeWidth: 1.9,
  viewBox: "0 0 24 24",
  width: "1em",
} as const;

function icon(paths: string) {
  return function Icon({ className }: IconProps) {
    return (
      <svg {...iconProps} className={className}>
        <path d={paths} />
      </svg>
    );
  };
}

export const CloseIcon = icon("m7 7 10 10M17 7 7 17");
export const MinimizeIcon = icon("M6 12h12");
export const MaximizeIcon = icon("M8.5 8.5 5 5m0 5V5h5M15.5 15.5 19 19m0-5v5h-5");
export const RestoreIcon = icon("M10 5v5H5M14 19v-5h5M10 10 5 5M14 14l5 5");
export const ChevronDownIcon = icon("m7 10 5 5 5-5");
export const ChevronUpIcon = icon("m7 14 5-5 5 5");
export const PanelRightIcon = icon(
  "M6 5h12a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2ZM14.5 5v14M17 9h.5M17 12h.5",
);
export const ResetIcon = icon("M5 8.5A8 8 0 1 1 4 12M5 4v4.5h4.5");
export const PowerIcon = icon("M12 3.5v8M7.3 6.7a7.5 7.5 0 1 0 9.4 0");
export const SunIcon = icon(
  "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM12 3v1.5M12 19.5V21M3 12h1.5M19.5 12H21M5.6 5.6l1.1 1.1M17.3 17.3l1.1 1.1M18.4 5.6l-1.1 1.1M6.7 17.3l-1.1 1.1",
);
export const MoonIcon = icon("M19.5 14.5A8 8 0 0 1 9.5 4.5a8 8 0 1 0 10 10Z");
export const HelpIcon = icon(
  "M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17ZM9.7 9.6a2.4 2.4 0 1 1 3.6 2.1c-.9.5-1.3 1-1.3 1.9M12 16.7v.1",
);
export const FileAddIcon = icon(
  "M13 4H7a1.5 1.5 0 0 0-1.5 1.5v13A1.5 1.5 0 0 0 7 20h10a1.5 1.5 0 0 0 1.5-1.5v-9ZM13 4v5.5h5.5M12 12.5v4M10 14.5h4",
);
export const FolderAddIcon = icon(
  "M4 7.5A1.5 1.5 0 0 1 5.5 6h4L12 8.5h6.5A1.5 1.5 0 0 1 20 10v7.5a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 17.5ZM12 11.5v4M10 13.5h4",
);
