import { memo } from "react";

import styles from "./Wallpaper.module.css";
import dayBack from "./wallpaper/day-back.webp";
import dayFront from "./wallpaper/day-front.webp";
import dayMiddle from "./wallpaper/day-middle.webp";
import nightBack from "./wallpaper/night-back.webp";
import nightFront from "./wallpaper/night-front.webp";
import nightMiddle from "./wallpaper/night-middle.webp";

const SCENES = {
  day: { back: dayBack, middle: dayMiddle, front: dayFront },
  night: { back: nightBack, middle: nightMiddle, front: nightFront },
} as const;

/**
 * Folded glass sheets, rendered once per theme in three stacked images. The
 * picture is still; changing theme fades between the two scenes.
 */
export const Wallpaper = memo(function Wallpaper() {
  return (
    <div className={styles.wallpaper} aria-hidden="true">
      {(["day", "night"] as const).map((theme) => (
        <div key={theme} className={styles.scene} data-scene={theme}>
          {(["back", "middle", "front"] as const).map((depth) => (
            <img
              key={depth}
              className={styles.sheet}
              data-depth={depth}
              src={SCENES[theme][depth]}
              alt=""
              decoding="sync"
              draggable={false}
            />
          ))}
        </div>
      ))}
    </div>
  );
});
