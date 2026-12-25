// @vitest-environment jsdom
import "./rtl-setup";

import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const motion = () => document.documentElement.dataset.motion;

/** A fresh module per test: the choice made in one must not leak into the next. */
async function mountSwitch() {
  const { applyMotion, useMotionSwitch } = await import("../../src/ui/theme/use-reduced-motion");

  function Switch() {
    const { reducedMotion, toggleMotion } = useMotionSwitch();
    return <button onClick={toggleMotion}>{reducedMotion ? "still" : "moving"}</button>;
  }

  applyMotion();
  render(<Switch />);
  return screen.getByRole("button");
}

beforeEach(() => {
  vi.resetModules();
  localStorage.clear();
  // A PC with Windows "animation effects" switched off.
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query.includes("reduce"),
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
});

afterEach(() => {
  vi.unstubAllGlobals();
  delete window.glassboxHost;
  delete document.documentElement.dataset.motion;
});

describe("motion setting", () => {
  it("follows the system setting in a browser tab", async () => {
    expect((await mountSwitch()).textContent).toBe("still");
    expect(motion()).toBe("reduced");
  });

  it("animates in the Windows app even when Windows animations are off", async () => {
    window.glassboxHost = { powerOff: () => {} };

    expect((await mountSwitch()).textContent).toBe("moving");
    expect(motion()).toBe("full");
  });

  it("lets the person choose, and remembers it", async () => {
    window.glassboxHost = { powerOff: () => {} };
    fireEvent.click(await mountSwitch());

    expect(screen.getByRole("button").textContent).toBe("still");
    expect(motion()).toBe("reduced");
    expect(localStorage.getItem("glassbox-motion")).toBe("reduced");
  });
});
