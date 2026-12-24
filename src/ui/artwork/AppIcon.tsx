import { memo, useId, type ReactNode } from "react";

import type { AppKind } from "../../shared/contracts";
import styles from "./AppIcon.module.css";

/**
 * Illustrated icons. Everything is a flat 2D shape; volume comes from one
 * gradient per face, a pale upper rim, and an offset shadow. Pigments are part
 * of the drawing, so they stay literal here instead of using theme tokens.
 */

export type IconName = AppKind | "launcher" | "xray" | "reset";

export interface AppIconProps {
  name: IconName;
  size?: number | string;
}

/** Continuous-curvature tile, softer than a rounded rectangle. */
const TILE =
  "M32 2.5C52 2.5 56.4 3.6 58.4 5.6 60.4 7.6 61.5 12 61.5 32S60.4 56.4 58.4 58.4 52 61.5 32 61.5 7.6 60.4 5.6 58.4 2.5 52 2.5 32 3.6 7.6 5.6 5.6 12 2.5 32 2.5Z";

type Paint = (name: string) => string;

interface Drawing {
  base: readonly [string, string];
  defs?: (id: (name: string) => string) => ReactNode;
  art: (paint: Paint) => ReactNode;
}

function Ramp({
  id,
  from,
  to,
  diagonal = false,
}: {
  id: string;
  from: string;
  to: string;
  diagonal?: boolean;
}) {
  return (
    <linearGradient id={id} x1="0" y1="0" x2={diagonal ? "1" : "0"} y2="1">
      <stop offset="0" stopColor={from} />
      <stop offset="1" stopColor={to} />
    </linearGradient>
  );
}

const SHADOW = "rgba(4, 24, 30, 0.3)";

const LAUNCHER_BEADS = [
  ["#f7a08d", "#d9533f"],
  ["#ffd489", "#e29a26"],
  ["#a9d77c", "#6c9f2f"],
  ["#86d3e6", "#2d95b2"],
  ["#c3b0f2", "#7d62c6"],
  ["#f3aed1", "#cb5f98"],
  ["#8adcb9", "#2f9b73"],
  ["#9cc4f2", "#4481c6"],
  ["#f6bd8c", "#cf7434"],
] as const;

const DRAWINGS: Readonly<Record<IconName, Drawing>> = {
  terminal: {
    base: ["#5d6f74", "#1f2c30"],
    defs: (id) => (
      <>
        <Ramp id={id("screen")} from="#123a3b" to="#071a1d" />
        <Ramp id={id("glare")} from="rgba(255,255,255,.3)" to="rgba(255,255,255,0)" />
      </>
    ),
    art: (paint) => (
      <>
        <rect x="9" y="11" width="46" height="42" rx="7" fill="rgba(255,255,255,.22)" />
        <rect x="9" y="10" width="46" height="42" rx="7" fill="rgba(0,0,0,.5)" />
        <rect x="10" y="11.5" width="44" height="40" rx="6" fill={paint("screen")} />
        <path
          d="M18 23.5l7.5 7L18 37.5"
          fill="none"
          stroke="#86eab4"
          strokeWidth="4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path d="M30 39h12" stroke="#eef9f3" strokeWidth="4" strokeLinecap="round" />
        <path
          d="M16 11.5h32a6 6 0 0 1 6 6V21C40 21 24 26 10 35V17.5a6 6 0 0 1 6-6Z"
          fill={paint("glare")}
        />
      </>
    ),
  },
  notepad: {
    base: ["#ffd97e", "#e69a2b"],
    defs: (id) => (
      <>
        <Ramp id={id("page")} from="#ffffff" to="#e4e9e8" />
        <Ramp id={id("fold")} from="#c4cfcf" to="#f3f6f6" diagonal />
        <Ramp id={id("pencil")} from="#4fa7ad" to="#11646d" diagonal />
      </>
    ),
    art: (paint) => (
      <>
        <path d="M15 12h26l9 9v32a3 3 0 0 1-3 3H15a3 3 0 0 1-3-3V15a3 3 0 0 1 3-3Z" fill={SHADOW} />
        <path
          d="M15 9h26l9 9v32a3 3 0 0 1-3 3H15a3 3 0 0 1-3-3V12a3 3 0 0 1 3-3Z"
          fill={paint("page")}
        />
        <path d="M41 9v6a3 3 0 0 0 3 3h6Z" fill={paint("fold")} />
        <path
          d="M18.5 20h15M18.5 27h24M18.5 34h18M18.5 41h11"
          stroke="#9db0b2"
          strokeWidth="2.4"
          strokeLinecap="round"
        />
        <path d="M30 51.5l3-9L51.5 24l6 6L39 48.5Z" fill={SHADOW} />
        <path
          d="M34 40.5 51 23.5a2.8 2.8 0 0 1 4 0l2 2a2.8 2.8 0 0 1 0 4L40 46.5Z"
          fill={paint("pencil")}
        />
        <path d="M34 40.5 51 23.5l1.6 1.6-17 17Z" fill="rgba(255,255,255,.4)" />
        <path d="M34 40.5l6 6-9 3Z" fill="#f6dcb4" />
        <path d="M32.2 45.9l2.4 2.4-3.6 1.2Z" fill="#26363a" />
        <path d="M51 23.5a2.8 2.8 0 0 1 4 0l2 2a2.8 2.8 0 0 1 0 4l-2 2-6-6Z" fill="#ec7f69" />
      </>
    ),
  },
  calculator: {
    base: ["#f7fafa", "#b9c8ca"],
    defs: (id) => (
      <>
        <Ramp id={id("lcd")} from="#b7ccab" to="#dbe8cd" />
        <Ramp id={id("key")} from="#667a80" to="#334348" />
        <Ramp id={id("op")} from="#f9a17f" to="#d8553c" />
      </>
    ),
    art: (paint) => (
      <>
        <rect x="11" y="9.5" width="42" height="14" rx="4" fill="rgba(10,40,46,.42)" />
        <rect x="11.8" y="10.7" width="40.4" height="12.3" rx="3.3" fill={paint("lcd")} />
        <path
          d="M39 14h6.5v2.6L42.5 20M33 14v2.8h3.5M36.5 14v6"
          fill="none"
          stroke="#2b3f36"
          strokeWidth="1.7"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {[30, 40.5, 51].map((y) =>
          [16, 26.7, 37.4, 48].map((x) => (
            <g key={`${x}-${y}`}>
              <circle cx={x} cy={y + 1.3} r="4.2" fill={SHADOW} />
              <circle cx={x} cy={y} r="4.2" fill={paint(x === 48 ? "op" : "key")} />
              <path
                d={`M${x - 2.9} ${y - 1.6}a3.3 3.3 0 0 1 5.8 0`}
                fill="none"
                stroke="rgba(255,255,255,.5)"
                strokeWidth="1"
                strokeLinecap="round"
              />
            </g>
          )),
        )}
      </>
    ),
  },
  files: {
    base: ["#8fd8de", "#25808f"],
    defs: (id) => (
      <>
        <Ramp id={id("back")} from="#f0b45a" to="#c97c22" />
        <Ramp id={id("sheet")} from="#ffffff" to="#dbe5e6" />
        <Ramp id={id("front")} from="#ffe3a4" to="#f0ab3f" />
      </>
    ),
    art: (paint) => (
      <>
        <path
          d="M10 22a4 4 0 0 1 4-4h10l5 5h21a4 4 0 0 1 4 4v24a4 4 0 0 1-4 4H14a4 4 0 0 1-4-4Z"
          fill={SHADOW}
        />
        <path
          d="M10 18.5a4 4 0 0 1 4-4h9.5a4 4 0 0 1 2.9 1.2L30 19.5h20a4 4 0 0 1 4 4V46H10Z"
          fill={paint("back")}
        />
        <rect x="15" y="21.5" width="34" height="20" rx="2" fill={paint("sheet")} />
        <path d="M20 26.5h17" stroke="#a9babc" strokeWidth="2" strokeLinecap="round" />
        <path
          d="M8.5 32.5a3.5 3.5 0 0 1 3.5-3.9h40a3.5 3.5 0 0 1 3.5 3.9l-1.6 16a4 4 0 0 1-4 3.5H14.1a4 4 0 0 1-4-3.5Z"
          fill={paint("front")}
        />
        <path
          d="M9.8 30.7a2.9 2.9 0 0 1 2.3-1.2h39.8a2.9 2.9 0 0 1 2.3 1.2"
          fill="none"
          stroke="#fff5d8"
          strokeWidth="1.4"
          strokeLinecap="round"
        />
      </>
    ),
  },
  "task-manager": {
    base: ["#ffffff", "#c3d0d1"],
    defs: (id) => (
      <>
        <Ramp id={id("bezel")} from="#4b5f65" to="#16272c" />
        <Ramp id={id("face")} from="#17393d" to="#0a2023" />
        <Ramp id={id("glare")} from="rgba(255,255,255,.34)" to="rgba(255,255,255,0)" />
      </>
    ),
    art: (paint) => (
      <>
        <circle cx="32" cy="33.5" r="22" fill={SHADOW} />
        <circle cx="32" cy="32" r="22" fill={paint("bezel")} />
        <circle cx="32" cy="32" r="18.8" fill={paint("face")} />
        <path
          d="M13.2 38h37.6M13.2 26h37.6M26 14.2v35.6M38 14.2v35.6"
          stroke="rgba(160,225,215,.15)"
          strokeWidth="1"
        />
        <path
          d="M15.5 35h7l3.2-8.5 5.3 17 4.8-22.5 4 14h8.7"
          fill="none"
          stroke="#f2a04d"
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path d="M13.2 32a18.8 18.8 0 0 1 37.6 0c-10-6-27.6-6-37.6 0Z" fill={paint("glare")} />
      </>
    ),
  },
  launcher: {
    base: ["#fbfdfd", "#c9d6d8"],
    defs: (id) => (
      <>
        {LAUNCHER_BEADS.map(([from, to], index) => (
          <Ramp key={index} id={id(`bead${index}`)} from={from} to={to} />
        ))}
      </>
    ),
    art: (paint) =>
      LAUNCHER_BEADS.map((_, index) => {
        const x = 11.5 + (index % 3) * 14.5;
        const y = 11 + Math.floor(index / 3) * 14.5;

        return (
          <g key={index}>
            <rect x={x} y={y + 1.6} width="12" height="12" rx="3.8" fill={SHADOW} />
            <rect x={x} y={y} width="12" height="12" rx="3.8" fill={paint(`bead${index}`)} />
            <path
              d={`M${x + 3.3} ${y + 1.3}h5.4`}
              stroke="rgba(255,255,255,.65)"
              strokeWidth="1.2"
              strokeLinecap="round"
            />
          </g>
        );
      }),
  },
  xray: {
    base: ["#ef9279", "#b94632"],
    defs: (id) => (
      <>
        <Ramp id={id("ring")} from="#ffffff" to="#b4c4c6" />
        <Ramp id={id("glass")} from="#d9f3f3" to="#5fb2b8" diagonal />
        <Ramp id={id("handle")} from="#5b6f75" to="#1b2b30" diagonal />
        <Ramp id={id("top")} from="#ffffff" to="#f8e3b8" />
      </>
    ),
    art: (paint) => (
      <>
        <path d="M40 43.5l10 10" stroke={SHADOW} strokeWidth="8.5" strokeLinecap="round" />
        <path
          d="M40.5 40.5l9.5 9.5"
          stroke={paint("handle")}
          strokeWidth="8"
          strokeLinecap="round"
        />
        <circle cx="28" cy="29.8" r="18" fill={SHADOW} />
        <circle cx="28" cy="28" r="18" fill={paint("ring")} />
        <circle cx="28" cy="28" r="14.3" fill={paint("glass")} />
        <path d="M28 18.5l8 4.5-8 4.5-8-4.5Z" fill={paint("top")} />
        <path d="M20 23l8 4.5v9.5l-8-4.5Z" fill="#e39a3a" />
        <path d="M36 23l-8 4.5v9.5l8-4.5Z" fill="#c46a2c" />
        <path
          d="M16.5 24.5a12 12 0 0 1 9-8"
          fill="none"
          stroke="rgba(255,255,255,.9)"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
      </>
    ),
  },
  reset: {
    base: ["#a7b6b9", "#5b6d72"],
    defs: (id) => (
      <>
        <Ramp id={id("knob")} from="#ffffff" to="#c5d1d3" />
        <Ramp id={id("mark")} from="#d9604c" to="#a93625" />
      </>
    ),
    art: (paint) => (
      <>
        <circle cx="32" cy="32" r="21.5" fill="rgba(6,30,36,.36)" />
        <circle cx="32" cy="33" r="18.5" fill={SHADOW} />
        <circle cx="32" cy="31" r="18.5" fill={paint("knob")} />
        <path
          d="M23.2 26.2A10.2 10.2 0 1 1 21.8 32"
          fill="none"
          stroke={paint("mark")}
          strokeWidth="3.8"
          strokeLinecap="round"
        />
        <path
          d="M22 19.5v7.8h7.8"
          fill="none"
          stroke={paint("mark")}
          strokeWidth="3.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </>
    ),
  },
};

export const AppIcon = memo(function AppIcon({ name, size = "100%" }: AppIconProps) {
  const prefix = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const id = (part: string) => `${prefix}-${part}`;
  const paint: Paint = (part) => `url(#${id(part)})`;
  const drawing = DRAWINGS[name];

  return (
    <svg
      className={styles.icon}
      width={size}
      height={size}
      viewBox="0 0 64 64"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <Ramp id={id("base")} from={drawing.base[0]} to={drawing.base[1]} />
        <linearGradient id={id("rim")} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="rgba(255,255,255,.95)" />
          <stop offset="0.3" stopColor="rgba(255,255,255,.15)" />
          <stop offset="1" stopColor="rgba(0,20,26,.3)" />
        </linearGradient>
        {drawing.defs?.(id)}
      </defs>
      <path d={TILE} fill={paint("base")} />
      <path d={TILE} fill="none" stroke={paint("rim")} strokeWidth="1.2" />
      {drawing.art(paint)}
    </svg>
  );
});
