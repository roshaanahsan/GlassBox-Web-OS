import { useCallback, useEffect, useState } from "react";

export type Theme = "day" | "night";

const STORAGE_KEY = "glassbox-appearance";

function storedTheme(): Theme {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === "night" ? "night" : "day";
  } catch {
    // Private windows and Node both land here; day is the designed default.
    return "day";
  }
}

/** Appearance is a UI preference: it survives reset and never reaches the kernel. */
export function useTheme(): { theme: Theme; toggleTheme: () => void } {
  const [theme, setTheme] = useState<Theme>(storedTheme);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;

    try {
      window.localStorage.setItem(STORAGE_KEY, theme);
    } catch {
      // The choice still applies for this session.
    }
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme((current) => (current === "day" ? "night" : "day"));
  }, []);

  return { theme, toggleTheme };
}
