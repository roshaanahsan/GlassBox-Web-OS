import {
  createMockKernel,
  type MockKernelOptions,
} from "../../src/mocks/mock-kernel";
import type { ClockTimers } from "../../src/runtime/clock-driver";
import type { RuntimeFactory } from "../../src/runtime/kernel-provider";
import { createAppRuntime } from "../../src/runtime/runtime-controller";

export interface MockRuntimeOptions {
  /**
   * Optional clock surface. Interaction tests pass timers that never fire so
   * the UI advances only through explicit user actions.
   */
  timers?: ClockTimers;
}

/**
 * UI tests render the shell without starting the clock. A fresh factory per
 * call also keeps the provider's module-level runtime cache isolated per test.
 */
export function createMockRuntimeFactory(
  options: MockKernelOptions = { boot: true },
  runtimeOptions: MockRuntimeOptions = {},
): RuntimeFactory {
  return () =>
    createAppRuntime({
      kind: "mock",
      createKernel: () => createMockKernel(options),
      ...(runtimeOptions.timers !== undefined ? { timers: runtimeOptions.timers } : {}),
    });
}
