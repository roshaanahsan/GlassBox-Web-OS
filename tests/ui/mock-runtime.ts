import {
  createMockKernel,
  type MockKernelOptions,
} from "../../src/mocks/mock-kernel";
import type { RuntimeFactory } from "../../src/runtime/kernel-provider";
import { createAppRuntime } from "../../src/runtime/runtime-controller";

/**
 * UI tests render the shell without starting the clock. A fresh factory per
 * call also keeps the provider's module-level runtime cache isolated per test.
 */
export function createMockRuntimeFactory(
  options: MockKernelOptions = { boot: true },
): RuntimeFactory {
  return () =>
    createAppRuntime({
      kind: "mock",
      createKernel: () => createMockKernel(options),
    });
}
