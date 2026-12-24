import { useId } from "react";

export interface LogoProps {
  size?: number | string;
  className?: string | undefined;
}

/** The glass box: a lit core you can see through every wall. */
export function Logo({ size = 64, className }: LogoProps) {
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, "");

  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 64 64"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <linearGradient id={`${id}l`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#bdeeed" stopOpacity="0.8" />
          <stop offset="1" stopColor="#1f7f8a" stopOpacity="0.55" />
        </linearGradient>
        <linearGradient id={`${id}r`} x1="1" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#6fc4c9" stopOpacity="0.6" />
          <stop offset="1" stopColor="#0a4a54" stopOpacity="0.72" />
        </linearGradient>
        <linearGradient id={`${id}t`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffffff" stopOpacity="0.95" />
          <stop offset="1" stopColor="#a8e2e2" stopOpacity="0.6" />
        </linearGradient>
        <linearGradient id={`${id}ct`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff0c4" />
          <stop offset="1" stopColor="#fbc766" />
        </linearGradient>
        <linearGradient id={`${id}cl`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#f3a24a" />
          <stop offset="1" stopColor="#dd7440" />
        </linearGradient>
        <linearGradient id={`${id}cr`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#d9663f" />
          <stop offset="1" stopColor="#ae4030" />
        </linearGradient>
      </defs>
      <path d="M32 5 56 18.5V45.5L32 59 8 45.5V18.5Z" fill="#0e5661" fillOpacity="0.5" />
      <path d="M32 24.5 43 30.7 32 37 21 30.7Z" fill={`url(#${id}ct)`} />
      <path d="M21 30.7 32 37V49.5L21 43.3Z" fill={`url(#${id}cl)`} />
      <path d="M43 30.7 32 37V49.5L43 43.3Z" fill={`url(#${id}cr)`} />
      <path d="M8 18.5 32 32V59L8 45.5Z" fill={`url(#${id}l)`} />
      <path d="M56 18.5 32 32V59L56 45.5Z" fill={`url(#${id}r)`} />
      <path d="M32 5 56 18.5 32 32 8 18.5Z" fill={`url(#${id}t)`} />
      <path
        d="M8 18.5 32 32 56 18.5M32 32V59"
        fill="none"
        stroke="#ffffff"
        strokeOpacity="0.9"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
      <path d="M12.5 25v14l5 2.8v-14Z" fill="#ffffff" fillOpacity="0.4" />
    </svg>
  );
}
