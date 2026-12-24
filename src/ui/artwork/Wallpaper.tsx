import { memo, useId } from "react";

import styles from "./Wallpaper.module.css";

/** Ground lines, far to near. Each sheet is closed along the bottom edge. */
const FAR_RIDGE =
  "M-20 574C70 560 130 520 214 524 300 528 348 566 446 566 570 566 640 506 760 512 850 516 900 552 1000 552 1120 552 1190 496 1310 502 1430 508 1500 548 1620 540V1020H-20Z";
const CITY =
  "M-20 640H60V622H128V636H176V606H190A24 24 0 0 1 238 606H252V636H330V616H402V640H470V624H520V640H604V612H652V632H742V640H1400V622H1452V636H1500V612H1560V640H1620V1020H-20Z";
const FIELD =
  "M-20 690C160 652 330 640 520 658 760 680 940 690 1140 664 1330 640 1480 646 1620 668V1020H-20Z";
const GROVE =
  "M-20 748C90 726 210 730 330 756 520 798 700 800 900 772 1130 740 1370 742 1620 790V1020H-20Z";
const BANK =
  "M-20 890C180 850 420 838 640 862 860 886 1060 880 1240 846 1400 816 1520 818 1620 832V1020H-20Z";
const NEAR =
  "M-20 880C60 868 150 884 250 916 420 970 700 976 940 958 1200 938 1420 920 1620 942V1020H-20Z";

/** One palm: a leaning trunk and eight drooping fronds, drawn around its crown. */
const TRUNK = "M-3 0C-5 50-10 104-14 176L6 176C5 104 5 50 4 0Z";
const FROND = "M0 0C14-26 44-34 74-14 50-20 26-14 0 5Z";
const FROND_ANGLES = [-58, -26, 6, 38] as const;

interface PalmProps {
  x: number;
  y: number;
  scale: number;
  flip?: boolean;
  fill: string;
}

function Palm({ x, y, scale, flip = false, fill }: PalmProps) {
  return (
    <g transform={`translate(${x} ${y}) scale(${flip ? -scale : scale} ${scale})`} fill={fill}>
      <path d={TRUNK} />
      {FROND_ANGLES.map((angle) => (
        <g key={angle}>
          <path d={FROND} transform={`rotate(${angle})`} />
          <path d={FROND} transform={`scale(-1 1) rotate(${angle + 9})`} />
        </g>
      ))}
    </g>
  );
}

/** Domed brick monument in the manner of old Multan: tapered corner towers,
 *  two octagonal tiers, a white dome, and bands of blue tile. */
function Monument({ paint }: { paint: (name: string) => string }) {
  return (
    <g>
      <path d="M-104 0V-96H104V0Z" fill={paint("brick")} />
      <path d="M-104 0V-96H-52V0Z" fill="rgba(0,0,0,0.1)" />
      <path d="M52 0V-96H104V0Z" fill="rgba(0,0,0,0.2)" />
      <path d="M-104-84H104V-76H-104Z" fill="var(--tile-blue)" />
      <path d="M-104-60H104V-56H-104Z" fill="var(--tile-blue)" />
      {[-112, -54, 42, 100].map((x) => (
        <g key={x} transform={`translate(${x} 0)`}>
          <path d="M-4 0 0-112H12L16 0Z" fill={paint("tower")} />
          <path d="M-1-112A7 9 0 0 1 13-112Z" fill="var(--dome-a)" />
        </g>
      ))}
      <path d="M-18 0V-38A18 20 0 0 1 18-38V0Z" fill="rgba(20,10,8,0.5)" />
      <path d="M-14 0V-36A14 16 0 0 1 14-36V0Z" fill="rgba(20,10,8,0.4)" />
      <path d="M-68-96V-140H68V-96Z" fill={paint("brick")} />
      <path d="M28-96V-140H68V-96Z" fill="rgba(0,0,0,0.16)" />
      <path d="M-68-134H68V-128H-68Z" fill="var(--tile-blue)" />
      {[-46, -16, 14, 44].map((x) => (
        <path
          key={x}
          d={`M${x - 6}-100V-114A7 8 0 0 1 ${x + 8}-114V-100Z`}
          fill="rgba(20,10,8,0.36)"
        />
      ))}
      <path d="M-60-140C-64-184-34-212 0-220 34-212 64-184 60-140Z" fill={paint("dome")} />
      <path d="M-2-220V-244H2V-220Z" fill="var(--dome-b)" />
      <circle cy="-236" r="5" fill="var(--dome-a)" />
    </g>
  );
}

/**
 * Cut-paper view of Multan: flat shapes, one gradient each, one cast shadow per
 * sheet. It is static, so the browser rasterises it once per size and theme.
 */
export const Wallpaper = memo(function Wallpaper() {
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const paint = (name: string) => `url(#${id}${name})`;
  const cast = paint("cast");

  return (
    <svg
      className={styles.wallpaper}
      viewBox="0 0 1600 1000"
      preserveAspectRatio="xMidYMax slice"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <linearGradient id={`${id}sky`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--sky-a)" />
          <stop offset="0.32" stopColor="var(--sky-b)" />
          <stop offset="0.58" stopColor="var(--sky-c)" />
        </linearGradient>
        <radialGradient id={`${id}halo`}>
          <stop offset="0.2" stopColor="var(--sun-halo)" />
          <stop offset="1" stopColor="var(--sun-halo)" stopOpacity="0" />
        </radialGradient>
        {(
          [
            ["sun", "--sun-a", "--sun-b"],
            ["far", "--hill-1a", "--hill-1b"],
            ["city", "--hill-2a", "--hill-2b"],
            ["brick", "--brick-a", "--brick-b"],
            ["tower", "--brick-a", "--brick-b"],
            ["dome", "--dome-a", "--dome-b"],
            ["field", "--hill-3a", "--hill-3b"],
            ["grove", "--hill-4a", "--hill-4b"],
            ["bank", "--hill-6a", "--hill-6b"],
            ["near", "--hill-7a", "--hill-7b"],
          ] as const
        ).map(([name, from, to]) => (
          <linearGradient key={name} id={`${id}${name}`} x1="0.1" y1="0" x2="0.3" y2="1">
            <stop offset="0" stopColor={`var(${from})`} />
            <stop offset="0.85" stopColor={`var(${to})`} />
          </linearGradient>
        ))}
        <filter id={`${id}cast`} x="-10%" y="-25%" width="120%" height="150%">
          <feDropShadow dx="0" dy="-6" stdDeviation="12" floodColor="var(--hill-shade)" />
        </filter>
      </defs>
      <rect width="1600" height="1000" fill={paint("sky")} />
      <circle cx="1010" cy="378" r="360" fill={paint("halo")} />
      <circle cx="1010" cy="378" r="112" fill={paint("sun")} />
      <path d={FAR_RIDGE} fill={paint("far")} filter={cast} />
      <path d={CITY} fill={paint("city")} filter={cast} />
      <g transform="translate(1010 676)" filter={cast}>
        <Monument paint={paint} />
      </g>
      <path d={FIELD} fill={paint("field")} filter={cast} />
      <g filter={cast}>
        <Palm x={196} y={560} scale={1.18} fill="var(--hill-4b)" />
        <Palm x={282} y={624} scale={0.86} flip fill="var(--hill-4b)" />
        <Palm x={1236} y={640} scale={0.8} fill="var(--hill-4b)" />
        <path d={GROVE} fill={paint("grove")} />
      </g>
      <g filter={cast}>
        <Palm x={1420} y={616} scale={1.4} flip fill="var(--hill-6a)" />
        <path d={BANK} fill={paint("bank")} />
      </g>
      <g filter={cast}>
        <Palm x={74} y={624} scale={1.55} flip fill="var(--hill-7a)" />
        <path d={NEAR} fill={paint("near")} />
      </g>
    </svg>
  );
});
