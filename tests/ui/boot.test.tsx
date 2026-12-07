import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { CONTRACT_VERSION, KERNEL_VERSION } from "../../src/shared/constants";
import { BootScreen } from "../../src/ui/desktop/BootScreen";
import {
  BOOT_DURATION_MS,
  REDUCED_MOTION_BOOT_DURATION_MS,
  getBootDurationMs,
} from "../../src/ui/desktop/boot-timing";

describe("boot screen", () => {
  it("shows shared build metadata in the boot log", () => {
    const markup = renderToStaticMarkup(<BootScreen onComplete={() => {}} />);

    expect(markup).toContain(`GlassBox ${KERNEL_VERSION}`);
    expect(markup).toContain(`v${CONTRACT_VERSION}`);
    expect(markup).toContain("Starting desktop");
  });

  it("uses a static variant for reduced motion", () => {
    const markup = renderToStaticMarkup(
      <BootScreen onComplete={() => {}} reducedMotion />,
    );

    expect(markup).toContain('data-reduced-motion="true"');
    expect(markup).toContain('aria-valuetext="Complete"');
  });

  it("keeps the full boot between one and two seconds", () => {
    expect(BOOT_DURATION_MS).toBeGreaterThanOrEqual(1000);
    expect(BOOT_DURATION_MS).toBeLessThanOrEqual(2000);
    expect(getBootDurationMs(false)).toBe(BOOT_DURATION_MS);
  });

  it("clears a reduced-motion boot quickly", () => {
    expect(REDUCED_MOTION_BOOT_DURATION_MS).toBeLessThan(500);
    expect(getBootDurationMs(true)).toBe(REDUCED_MOTION_BOOT_DURATION_MS);
  });
});
