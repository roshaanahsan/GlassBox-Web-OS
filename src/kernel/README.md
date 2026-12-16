# Kernel — algorithm map and test coverage

This file is the viva/review map for the pure TypeScript simulation kernel in
`src/kernel/**`. No file here imports React, DOM APIs, or UI code, and none
reads a wall clock (`Date.now()`, `performance.now()`, or `Math.random()`); time
is the integer tick owned by `clock.ts`.

## Critical algorithms and where they are tested

| Concept | Implementation | Tests |
|---|---|---|
| Round Robin quantum slicing | `scheduler/round-robin.ts` | `tests/kernel/scheduler.test.ts` |
| Priority preemption and live switch | `scheduler/priority.ts`, `scheduler/index.ts` | `tests/kernel/scheduler-priority.test.ts`, `tests/kernel/kernel.test.ts` |
| Shortest Job First (non-preemptive) | `scheduler/sjf.ts` | `tests/kernel/scheduler-sjf.test.ts` |
| Frame allocation and page tables | `memory/memory-manager.ts` | `tests/kernel/memory.test.ts` |
| FIFO page replacement | `memory/fifo.ts`, `memory/page-replacement.ts` | `tests/kernel/page-fault.test.ts` |
| LRU page replacement and live policy switch | `memory/lru.ts`, `memory/memory-manager.ts` | `tests/kernel/lru.test.ts` |
| Swapping and swap-slot recovery | `memory/memory-manager.ts` | `tests/kernel/swap.test.ts` |
| OOM victim selection | `memory/oom.ts`, `kernel.ts` | `tests/kernel/oom.test.ts` |
| Resource grants, FIFO wait queues, release/wake | `resources/resource-manager.ts` | `tests/kernel/resources.test.ts` |
| Wait-for graph construction | `resources/wait-for-graph.ts` | `tests/kernel/deadlock.test.ts` |
| Deadlock detection (white/grey/black DFS) and freeze | `resources/deadlock.ts`, `kernel.ts` | `tests/kernel/deadlock.test.ts` |
| Deadlock victim choice and recovery | `resources/deadlock.ts`, `kernel.ts` | `tests/kernel/deadlock-recovery.test.ts` |
| Process lifecycle, PID allocation, workload | `process/process-manager.ts`, `process/pcb.ts`, `process/workload.ts` | `tests/kernel/process-manager.test.ts`, `tests/kernel/workload.test.ts` |
| Tick phase order, boot/reset | `kernel.ts`, `clock.ts`, `config.ts` | `tests/kernel/tick.test.ts`, `tests/kernel/kernel.test.ts`, `tests/kernel/config.test.ts` |
| Bounded event history (ring buffer) | `events/event-bus.ts` | `tests/kernel/event-bus.test.ts`, `tests/integration/performance.test.ts` |
| Stats counters and capped CPU timeline | `stats/stats.ts` | `tests/kernel/stats.test.ts`, `tests/integration/performance.test.ts` |
| In-memory file system and path normalization | `fs/file-system.ts`, `fs/path.ts`, `fs/seed.ts` | `tests/kernel/fs.test.ts` |
| Syscall dispatch, validation, blocking I/O | `syscall/dispatch.ts`, `syscall/handlers.ts`, `syscall/errors.ts` | `tests/kernel/syscall.test.ts` |
| Chaos scenarios (memory leak, fork bomb, forced deadlock) | `kernel.ts` | `tests/integration/chaos.test.ts` |
| Cross-scenario invariants, determinism, event coverage | all modules | `tests/contract/invariants.ts`, `tests/contract/observer-suite.ts`, `tests/integration/invariants.test.ts`, `tests/integration/scenarios.test.ts`, `tests/integration/determinism.test.ts`, `tests/integration/event-coverage.test.ts` |
| Performance and bounded growth | all modules | `tests/integration/performance.test.ts` |

## Bounded structures (F-094)

| Structure | Bound | Constant / config |
|---|---|---|
| Event history | 1000 events (ring buffer) | `EVENT_HISTORY_LIMIT` / `eventHistoryLimit` |
| CPU timeline | 120 slices | `CPU_TIMELINE_LIMIT` / `cpuTimelineLimit` |
| Live processes | 64 (spawns beyond return `PROCESS_LIMIT`) | `MAX_PROCESSES` / `maxProcesses` |
| DONE retention | 20 ticks before reaping | `DONE_RETENTION_TICKS` / `doneRetentionTicks` |
| Physical frames / swap slots | 16 frames / 32 slots | `FRAME_COUNT`, `SWAP_SLOT_COUNT` |
| File size | 64 KiB per file | `MAX_FILE_SIZE_BYTES` |
| Deadlock freeze | 3 frozen ticks | `DEADLOCK_FREEZE_TICKS` |

## Performance contract

`tests/integration/performance.test.ts` runs a 1000-tick fork-bomb scenario and
asserts that the average and p95 tick time stay under the 16 ms frame budget
from PRD NFR-02 / FEATURE F-094, while checking process, CPU timeline, and event
history caps at 100-tick checkpoints. The budget is deliberately generous for
CI-class hardware; the kernel normally completes a tick in well under 1 ms.

Hot paths avoid full snapshots: chaos scenario scanning uses
`processManager.livePidsOfKind()`/`hasLiveKind()`, OOM uses
`memory.freeCounts()`, deadlock detection short-circuits on
`resources.hasWaiters()`, and process snapshots preserve ascending PID order
without re-sorting.
