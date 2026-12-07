import { describe, expect, it } from "vitest";

import { createConfig } from "../../src/kernel/config";
import { DEFAULT_KERNEL_CONFIG, type KernelConfig } from "../../src/shared/contracts";

describe("createConfig", () => {
  it("returns the documented defaults", () => {
    expect(createConfig()).toEqual(DEFAULT_KERNEL_CONFIG);
  });

  it("applies overrides on top of the defaults", () => {
    const config = createConfig({
      maxProcesses: 8,
      defaultQuantumTicks: 2,
      defaultScheduler: "PRIORITY",
      initialApps: ["terminal", "notepad"],
    });

    expect(config.maxProcesses).toBe(8);
    expect(config.defaultQuantumTicks).toBe(2);
    expect(config.defaultScheduler).toBe("PRIORITY");
    expect(config.initialApps).toEqual(["terminal", "notepad"]);
    // Untouched fields keep their default value.
    expect(config.memoryTotalMB).toBe(DEFAULT_KERNEL_CONFIG.memoryTotalMB);
  });

  it("freezes the returned configuration", () => {
    expect(Object.isFrozen(createConfig())).toBe(true);
  });

  it("rejects memory that is not divisible by the frame size", () => {
    expect(() => createConfig({ memoryTotalMB: 1000 })).toThrow(/memoryTotalMB/);
    expect(() => createConfig({ memoryTotalMB: 1000 })).toThrow(/divisible/);
  });

  it("rejects swap that is not divisible by the frame size", () => {
    expect(() => createConfig({ swapTotalMB: 1000 })).toThrow(/swapTotalMB/);
  });

  it("rejects a non-positive frame size", () => {
    expect(() => createConfig({ frameSizeMB: 0 })).toThrow(/frameSizeMB/);
  });

  it("rejects a non-positive process limit", () => {
    expect(() => createConfig({ maxProcesses: 0 })).toThrow(/maxProcesses/);
  });

  it("rejects a non-positive default quantum", () => {
    expect(() => createConfig({ defaultQuantumTicks: 0 })).toThrow(/defaultQuantumTicks/);
  });

  it("rejects a non-positive event history limit", () => {
    expect(() => createConfig({ eventHistoryLimit: 0 })).toThrow(/eventHistoryLimit/);
  });

  it("rejects unknown schedulers and page policies", () => {
    const withScheduler = { defaultScheduler: "FIFO" } as unknown as Partial<KernelConfig>;
    const withPolicy = { defaultPageReplacement: "ROUND_ROBIN" } as unknown as Partial<KernelConfig>;

    expect(() => createConfig(withScheduler)).toThrow(/defaultScheduler/);
    expect(() => createConfig(withPolicy)).toThrow(/defaultPageReplacement/);
  });

  it("rejects unknown initial apps", () => {
    const withUnknownApp = { initialApps: ["browser"] } as unknown as Partial<KernelConfig>;

    expect(() => createConfig(withUnknownApp)).toThrow(/initialApps/);
  });

  it("rejects a negative seed and a zero tick duration", () => {
    expect(() => createConfig({ seed: -1 })).toThrow(/seed/);
    expect(() => createConfig({ tickMsAt1x: 0 })).toThrow(/tickMsAt1x/);
  });
});
