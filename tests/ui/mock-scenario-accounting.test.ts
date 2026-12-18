import { describe, expect, it } from "vitest";

import {
  MOCK_SCENARIO_NAMES,
  createMockScenarios,
} from "../../src/mocks/scenarios";

describe("mock scenario page accounting", () => {
  const scenarios = createMockScenarios();

  for (const name of MOCK_SCENARIO_NAMES) {
    it(`keeps pages, frames, and swap consistent for "${name}"`, () => {
      const snapshot = scenarios[name].snapshot;
      const frameSizeMB = snapshot.memory.frameSizeMB;
      const framesPerPid = new Map<number, number>();

      for (const frame of snapshot.memory.frames) {
        if (frame.ownerPid === null) {
          continue;
        }

        framesPerPid.set(
          frame.ownerPid,
          (framesPerPid.get(frame.ownerPid) ?? 0) + 1,
        );
      }

      let swappedPages = 0;

      for (const process of snapshot.processes) {
        const ownedFrames = framesPerPid.get(process.pid) ?? 0;

        if (process.state === "DONE") {
          expect(process.residentPages, `PID ${process.pid}`).toBe(0);
          expect(process.swappedPages, `PID ${process.pid}`).toBe(0);
          expect(ownedFrames, `PID ${process.pid}`).toBe(0);
          continue;
        }

        const requestedPages = Math.ceil(process.memoryRequestedMB / frameSizeMB);
        expect(process.residentPages, `PID ${process.pid}`).toBe(ownedFrames);
        expect(
          process.residentPages + process.swappedPages,
          `PID ${process.pid}`,
        ).toBe(requestedPages);
        swappedPages += process.swappedPages;
      }

      expect(swappedPages).toBe(snapshot.memory.swapUsedMB / frameSizeMB);
    });
  }
});
