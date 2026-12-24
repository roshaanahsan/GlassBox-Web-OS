import { describe, expect, it } from "vitest";

import { createKernel } from "../../src/kernel/kernel";
import { cpuOccupant } from "../../src/ui/cpu-occupant";

describe("cpu occupant", () => {
  it("names the process that ran even when its burst ended that tick", () => {
    const kernel = createKernel();
    kernel.boot();
    const spawned = kernel.spawnApp("terminal");

    if (!spawned.ok) {
      throw new Error("Expected the terminal to spawn.");
    }

    let endedOnBurst = false;

    for (let index = 0; index < 20; index += 1) {
      kernel.tick();
      const snapshot = kernel.getSnapshot().kernel;
      const slice = snapshot.cpuTimeline.at(-1);

      if (slice?.pid === spawned.pid && snapshot.scheduler.currentPid === null) {
        endedOnBurst = true;
        expect(cpuOccupant(snapshot)).toBe(spawned.pid);
      }
    }

    expect(endedOnBurst).toBe(true);
  });

  it("is null on an idle tick", () => {
    const kernel = createKernel();
    kernel.boot();
    kernel.tick();

    expect(cpuOccupant(kernel.getSnapshot().kernel)).toBeNull();
  });
});
