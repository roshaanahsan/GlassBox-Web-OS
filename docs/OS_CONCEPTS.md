# GlassBox Web OS — OS Concepts and Viva Guide

| Field | Value |
|---|---|
| Document ID | GBW-CONCEPT-001 |
| Version | 1.0 |
| Status | Approved for study |
| Date | 2026-12-05 |
| Owner | Both owners |
| Related | `PRD.md`, `FEATURES.md`, `ARCHITECTURE.md`, `INTERFACES.md` |
| Purpose | Connect every feature to the Operating Systems syllabus, document simplifications, and prepare both team members for the viva. |

---

## 1. How to use this document

Read this before the demo and before the viva. It answers three questions for every topic:

1. **What is the OS concept?**
2. **Where is it implemented in GlassBox Web OS?**
3. **How is our simulation different from a real operating system?**

The chapter numbers follow **Silberschatz, *Operating System Concepts*, 10th edition**, as used in the course proposal.

---

## 2. The project in one paragraph

GlassBox Web OS is a browser-based teaching operating system. It simulates a single CPU, a process manager, three CPU schedulers, a paged memory manager with swapping, a deadlock detector, an in-memory file system, and a system-call layer. Apps such as Terminal, Notepad, Calculator, File Explorer, and Task Manager run as simulated processes. A separate X-Ray panel subscribes to kernel events and visualises every scheduling, memory, and deadlock decision. The kernel is deterministic and tick-driven; the UI only observes it.

---

## 3. Chapter map

| Chapter | Topic | Where it appears in GlassBox Web OS |
|---|---|---|
| Ch. 1 | Introduction: OS roles, kernel/user mode | Kernel/UI separation, syscall layer, mode badge |
| Ch. 2 | OS structures and services | Modular kernel, `src/kernel/**`, `ObserverAPI` |
| Ch. 3 | Processes | PCB, five states, spawn/kill, process table, context switch |
| Ch. 4 | Threads and concurrency | Deliberately not implemented; single-threaded simulation |
| Ch. 5 | CPU scheduling | Round Robin, Priority, SJF, dispatcher, CPU timeline |
| Ch. 6 | Synchronization tools | Not needed in a single-threaded deterministic model |
| Ch. 7 | Synchronization examples | Not needed; resources are logical, not shared memory |
| Ch. 8 | Deadlocks | Resource graph, wait-for graph, cycle detection, recovery |
| Ch. 9 | Main memory | Frames, paging, page tables, fragmentation |
| Ch. 10 | Virtual memory | Page faults, page replacement, page swapping |
| Ch. 11 | Mass storage | Simplified: swap area only, no disk scheduling |
| Ch. 12 | I/O systems | Simulated file-I/O latency, no real devices |
| Ch. 13 | File-system interface | In-memory tree, files, directories, handles |
| Ch. 14 | File-system implementation | Simplified in-memory implementation, no disk blocks |

---

## 4. Introduction and OS structures (Ch. 1–2)

### Concepts

An operating system manages hardware, provides services to programs, and enforces protection between user code and kernel code. Programs request services through **system calls**. The kernel runs in a privileged mode; applications run in user mode.

### In GlassBox Web OS

- The **kernel** is the pure TypeScript layer in `src/kernel/**`. It owns processes, scheduling, memory, resources, the file system, and statistics.
- The **UI** is the browser layer. It never mutates kernel state directly.
- Apps call **syscalls** through `KernelClient`.
- The **X-Ray panel** is an observer, not an app. It subscribes to snapshots and events.
- The **mode badge** shows `USER` or `KERNEL`. During a syscall the kernel emits `syscall:entered`, sets the mode to `KERNEL`, performs the operation, emits `syscall:exited`, and returns to `USER`.

### Simplification

There is no real privilege hardware. User/kernel mode is a simulated flag and event. The isolation is a design boundary, not a security boundary.

---

## 5. Processes (Ch. 3)

### Concepts

A **process** is a program in execution. The OS represents it with a **Process Control Block (PCB)** containing its identifier, state, program counter, registers, scheduling information, memory information, accounting data, and I/O status. Processes move through states such as New, Ready, Running, Waiting, and Terminated. The OS keeps scheduling queues and performs a **context switch** when it changes the running process.

### In GlassBox Web OS

- Every app window is backed by a **real simulated process** with a PCB.
- States: `NEW`, `READY`, `RUNNING`, `WAITING`, `DONE`.
- The PCB includes PID, parent PID, name, kind, state, priority, arrival tick, burst/remaining ticks, quantum used, memory requested, resident/swapped pages, CPU ticks, wait ticks, held resources, wait reason, open-file count, exit reason, and timestamps.
- `spawn` creates a process: `NEW → READY`.
- The scheduler dispatches: `READY → RUNNING`.
- A burst end, sleep, file I/O, or resource wait moves it to `WAITING`.
- Completion or kill moves it to `DONE`.
- Done processes remain visible for 20 ticks for the X-Ray, then leave the active table.

### Context switch in this project

A **logical context switch** is the kernel changing `currentPid`: it saves the old process’s accounting/state, selects a new process, restores its scheduling fields, and emits dispatch/preemption events. There is no real CPU register save/restore, and the switch costs 0 simulated ticks.

### Simplification

The workload is a fixed burst/idle profile, not arbitrary program code. The project does not execute real machine instructions or real app JavaScript inside the kernel.

---

## 6. Threads and concurrency (Ch. 4, 6–7)

### Concepts

A thread is the smallest unit of execution inside a process. Multithreaded systems need synchronization because threads share memory. Without synchronization, race conditions and inconsistent state can occur.

### In GlassBox Web OS

- The simulation is **single-threaded**. JavaScript runs one call stack; only one simulated process is `RUNNING` at a time.
- The browser’s event loop schedules UI work, but it is **not** the simulated CPU scheduler. The kernel’s scheduler decides which simulated process runs on each tick.
- There are no shared-memory threads, no mutexes, no semaphores, and no race conditions in the kernel state.
- Resources (R1/R2/R3) are logical OS resources, not JavaScript locks.

### Why this is acceptable

The project demonstrates CPU scheduling, memory management, and deadlock logic, not multithreaded synchronization. A deterministic single-threaded model is easier to test and explain. If the kernel were moved into a Web Worker or split across threads, synchronization would become necessary; that is a future extension.

---

## 7. CPU scheduling (Ch. 5)

### Concepts

The **short-term scheduler** selects a ready process for the CPU. Scheduling criteria include CPU utilisation, throughput, turnaround time, waiting time, and response time. Common algorithms:

- **First-Come, First-Served (FCFS):** simple, but can cause the convoy effect.
- **Shortest-Job-First (SJF):** choose the shortest burst; optimal average waiting time if bursts are known, but starvation is possible. **SRTF** is the preemptive version.
- **Priority:** choose the highest priority; starvation is possible unless aging is used.
- **Round Robin (RR):** each process gets a time quantum; good response time, but quantum size affects overhead and fairness.

### In GlassBox Web OS

| Algorithm | Selection | Preemption | Teaching point |
|---|---|---|---|
| `ROUND_ROBIN` | FIFO from the ready queue | After 4 ticks | Quantum size and fair sharing |
| `PRIORITY` | Lowest numeric priority (0 highest) | Higher-priority arrival preempts | Starvation and priority |
| `SJF` | Smallest remaining burst | None | Optimal average waiting time with known bursts |

- The scheduler can be switched **live** from the X-Ray controls.
- Switching to Priority re-evaluates immediately and may preempt.
- Switching to RR or SJF takes effect at the next scheduling point.
- The **CPU timeline** records one block per tick: PID colour or Idle.
- The kernel tracks context switches, CPU busy/idle ticks, average wait, and average turnaround.

### Formulas used

- **Waiting time** = time spent in `READY`.
- **Turnaround time** = completion tick − arrival tick.
- **CPU utilisation** = busy ticks ÷ total ticks.
- **Throughput** = completed processes ÷ total ticks (or per demo window).

### Simplifications

- Single CPU, one running process.
- No I/O devices competing for the CPU; idle is simulated by burst/idle profiles.
- SJF uses the known simulated burst, not a predictor.
- Aging is not implemented in the MVP; priority starvation is possible and is a viva discussion point.
- Dispatch latency is zero; context switches cost no ticks.

---

## 8. Deadlocks (Ch. 8)

### Concepts

A deadlock occurs when a set of processes wait indefinitely for resources held by one another. The four necessary conditions are:

1. **Mutual exclusion** — a resource is held exclusively.
2. **Hold and wait** — a process holds one resource while waiting for another.
3. **No preemption** — resources cannot be forcibly taken away.
4. **Circular wait** — a closed chain of waiting processes exists.

The **resource allocation graph (RAG)** has process and resource nodes with request and assignment edges. For single-instance resources, a cycle is necessary and sufficient for deadlock. For multi-instance resources, a cycle is necessary but not sufficient; more general algorithms are needed.

Deadlock handling strategies:

- **Prevention** — break one of the four conditions.
- **Avoidance** — use future knowledge, e.g. Banker’s algorithm.
- **Detection and recovery** — let deadlock happen, detect a cycle, then recover.
- **Ignore** — the Ostrich algorithm.

### In GlassBox Web OS

- Resources: R1 Printer, R2 Scanner, R3 Disk; **capacity 1** each.
- A process can request and release resources through syscalls.
- A waiting process joins the resource’s FIFO wait queue and enters `WAITING`.
- The kernel builds a **wait-for graph** from waiting processes to resource holders.
- DFS with white/grey/black colouring detects a cycle.
- On detection, the kernel sets `deadlock.detected`, records the cycle, and freezes process execution for **3 ticks** so the X-Ray can show the red cycle.
- Recovery chooses a victim (lowest priority, then youngest, then highest PID), kills it, releases its resources, wakes eligible waiters, and resumes.
- The **Force Deadlock** chaos button creates two processes that request R1/R2 in opposite order.

### Simplifications

- Only **detection and recovery** are implemented; prevention and avoidance are not.
- All resources are single-instance, so cycle detection is exact.
- Recovery uses **process termination**, not resource preemption.
- The graph is small; the UI uses a fixed layout for readability.
- Banker’s algorithm is a possible extension, not part of the MVP.

---

## 9. Main memory (Ch. 9)

### Concepts

Main memory is a large array of bytes addressed by the CPU. Memory management tracks which parts are in use and by whom. **Paging** divides logical memory into pages and physical memory into frames. A **page table** maps virtual pages to frames. Paging avoids external fragmentation but can create internal fragmentation because the last page may be partially used.

### In GlassBox Web OS

- Physical memory: **1024 MB**.
- Frame size: **64 MB**; **16 frames**.
- A process requesting `mb` MB uses `ceil(mb / 64)` pages.
- Each frame belongs to at most one resident page.
- The **memory bar** shows frames coloured by PID, plus free frames.
- **Internal fragmentation** = allocated MB − requested MB, summed over processes.
- **External fragmentation** is reported as 0 because paging is used.
- Allocation, free, and fragmentation are visible in the X-Ray memory panel.

### Simplifications

- No MMU, TLB, segmentation, or protection bits.
- No contiguous allocation mode; the project uses paging only.
- Sizes are small and rounded to 64 MB for visual clarity.
- The kernel itself does not occupy simulated frames; this is a teaching simplification.

---

## 10. Virtual memory and page replacement (Ch. 10)

### Concepts

**Virtual memory** lets a process execute even when part of it is not in physical memory. A **page fault** occurs when the CPU accesses a page not resident in memory. The OS loads it from disk/swap. If no frame is free, a **page replacement algorithm** chooses a victim. **FIFO** evicts the oldest loaded page and can suffer **Belady’s anomaly**. **LRU** evicts the least recently used page and is a stack algorithm, so it does not suffer Belady’s anomaly. Excessive paging causes **thrashing**.

### In GlassBox Web OS

- Swap area: **2048 MB**, 32 slots of 64 MB.
- A running process accesses one of its pages every N ticks (per workload profile).
- Resident access updates LRU metadata.
- Swapped access raises a **page fault**; the page is loaded into a free frame or a victim is evicted.
- **FIFO** victim = oldest `loadTick`.
- **LRU** victim = oldest `lastAccessTick`.
- Swapping here is **page swapping**, not whole-process swapping.
- The memory panel shows frames, swap usage, page faults, swaps in/out, and fragmentation.
- If memory and swap cannot satisfy a request, the **OOM killer** selects a victim and frees its memory.

### Simplifications

- No demand-paging of code; the workload model triggers page accesses.
- No working-set model or thrashing detector; repeated faults are visible in the log.
- No disk scheduling; swap access is a simulated tick cost, not a real device.
- Belady’s anomaly is possible with FIFO but is not a scripted demo in the MVP.
- Page replacement is global, not per-process.

---

## 11. File systems (Ch. 13–14)

### Concepts

A file system provides files and directories, naming, access methods, directory structures, and implementation structures such as allocation methods and free-space management. It supports operations such as create, open, read, write, close, and delete.

### In GlassBox Web OS

- An in-memory tree with directories and text files.
- Seed tree: `/home`, `/home/notes`, `/home/readme.txt`, `/home/notes/os-notes.txt`, `/home/notes/scheduling.txt`, `/apps`, `/tmp`.
- Syscalls: `readdir`, `stat`, `mkdir`, `unlink`, `open`, `read`, `write`, `close`.
- Notepad opens/saves files; File Explorer navigates; Terminal uses `ls` and `cat`.
- File read/write moves the process to `WAITING` for **2 ticks** to model I/O latency.
- Open handles are closed when a process dies.
- Maximum file size: 64 KB.
- No persistence across reloads in the MVP; reset restores the seed.

### Simplifications

- No disk blocks, inodes, allocation maps, journaling, permissions, or crash consistency.
- File content is stored as JavaScript strings, not bytes on a device.
- File-system data is not counted against simulated RAM.
- No concurrent file access or locking.

---

## 12. System calls and modes (Ch. 1–2)

### Concepts

A **system call** is the controlled entry point from user code into the kernel. It switches the CPU to kernel mode, validates arguments, performs the service, and returns to user mode. A **mode switch** changes privilege level; a **context switch** changes the running process. They are not the same thing.

### In GlassBox Web OS

- Every app operation goes through `KernelClient.syscall(pid, name, args)`.
- The dispatcher validates the PID, state, and arguments.
- Events: `syscall:entered`, `syscall:exited`, plus `kernel:mode-changed`.
- The mode badge shows `USER` or `KERNEL`; the active syscall is shown while it executes.
- Expected errors return typed error codes; they do not crash the app.
- Blocking syscalls move the process to `WAITING` and return an `outcome: "blocked"` result.
- The host shell uses `spawnApp` to launch apps; apps use syscalls for their own operations.

### Simplifications

- No real trap instruction or hardware privilege level.
- A syscall is a TypeScript function call plus mode/event bookkeeping.
- The mode flip may be brief for immediate syscalls; the kernel log records every entry/exit.
- The PID passed by the UI is trusted in this simulation; it is not a security boundary.

---

## 13. What the X-Ray actually shows

| Panel | Kernel data | OS concept |
|---|---|---|
| CPU timeline | `cpuTimeline` slices | Scheduling, context switches, CPU utilisation |
| Memory bar | `memory.frames`, swap | Paging, allocation, page replacement |
| Process states | `processes[].state`, `waitingFor` | Process lifecycle, scheduling queues |
| Deadlock graph | `resources`, `deadlock.cycle` | RAG, hold-and-wait, circular wait |
| Kernel log | `kernel:log` + events | Decision trace, syscalls, faults, OOM |
| Mode badge | `mode`, `activeSyscall` | User/kernel mode, system calls |
| Stats header | `stats` | Waiting/turnaround/utilisation metrics |

**Why it is not fake:** every value comes from the kernel snapshot or event bus. The UI does not hardcode demo values. Contract tests verify that the mock and real kernels expose the same shapes.

---

## 14. Demo-to-concept mapping

| Demo action | Concept demonstrated |
|---|---|
| Open apps | Process creation, PCB, memory allocation |
| Watch CPU timeline | Scheduling, dispatch, quantum, idle time |
| Switch RR → Priority | Preemption, priority, live policy change |
| Open more apps / Memory Leak | Memory pressure, paging, fragmentation |
| Watch page faults/swaps | Virtual memory, FIFO/LRU, page replacement |
| Fill until OOM | OOM killer, victim selection, resource cleanup |
| Force Deadlock | RAG, circular wait, detection, recovery |
| Terminal `ps` / `kill` | Process table, syscalls, termination |
| Pause / Step / Speed | Simulated clock, deterministic state transitions |
| Reset | Clean boot, reproducibility |

---

## 15. Limitations and “Is this a real OS?”

**No, it is not a real operating system.** It does not boot on hardware, execute binaries, manage real devices, or provide real protection. It is a **working model** of OS logic in the browser.

What is real:

- the scheduling algorithms,
- the paging and replacement logic,
- the deadlock graph and cycle detection,
- the syscall validation and state transitions,
- the event-driven observability.

What is simulated:

- the CPU and clock,
- processes and workloads,
- memory frames and swap,
- I/O latency,
- user/kernel mode,
- the file system.

This distinction should be stated confidently in the viva. The value is in the **logic and visibility**, not hardware fidelity.

---

## 16. Viva question bank

### Processes

**Q1. What is a process?**  
A program in execution with its own state and resources. In our project, every app window is backed by a PCB and a simulated process.

**Q2. What is a PCB?**  
The Process Control Block stores PID, state, priority, scheduling data, memory/page information, resources, open files, and accounting data. Ours is defined by `ProcessSnapshot` and the kernel’s internal PCB.

**Q3. Explain your five process states.**  
`NEW` is being created; `READY` is waiting for the CPU; `RUNNING` has the CPU; `WAITING` is blocked on I/O, sleep, a resource, or a child; `DONE` has finished or been killed.

**Q4. What is a context switch in your project?**  
A logical switch of `currentPid`: save the old process’s accounting/state, select a new ready process, restore its scheduling fields, and emit dispatch/preemption events. It costs zero ticks and does not save real CPU registers.

**Q5. Difference between a mode switch and a context switch?**  
A mode switch changes privilege level for a syscall; the same process continues. A context switch changes which process runs.

**Q6. Why do DONE processes remain visible?**  
For 20 ticks, so the X-Ray and Task Manager can show the termination before the process is reaped. Their memory and resources are freed immediately.

### Scheduling

**Q7. Explain Round Robin.**  
Ready processes run FIFO for a 4-tick quantum. If the burst is unfinished, the process is preempted and re-queued at the tail. It is fair and gives good response time, but a very small quantum increases switching overhead.

**Q8. Explain Priority scheduling.**  
The ready process with the lowest numeric priority runs. A newly ready higher-priority process preempts the current one. Starvation is possible without aging; aging is not in the MVP.

**Q9. Explain SJF. Is yours preemptive?**  
Shortest Job First picks the ready process with the smallest remaining burst. Ours is **non-preemptive**; the running process continues until its burst ends or it blocks. SRTF would be the preemptive variant.

**Q10. Which scheduler gives the optimal average waiting time?**  
SJF, if burst times are known. In a real system they are predicted; in our simulation they are fixed profiles.

**Q11. What happens when the quantum expires?**  
The running process moves to `READY`, is placed at the tail, and the scheduler dispatches the next ready process. The timeline shows the rotation.

**Q12. How does live scheduler switching work?**  
`setScheduler` emits `scheduler:changed`. Priority re-evaluates immediately and may preempt. RR and SJF take effect at the next scheduling point. The log explains the change.

**Q13. Why can priority scheduling starve a process?**  
A low-priority process may never run if higher-priority work keeps arriving. Aging gradually raises its priority; we discuss it but do not implement it in the MVP.

### Memory

**Q14. What is paging?**  
Dividing virtual memory into fixed-size pages and physical memory into frames, with a page table mapping pages to frames. It avoids external fragmentation.

**Q15. Difference between a page and a frame?**  
A page is a virtual-memory unit; a frame is a physical-memory unit. They are the same size (64 MB in our model).

**Q16. Internal vs external fragmentation?**  
Internal fragmentation is unused space inside an allocated unit (the last page). External fragmentation is free space split into non-contiguous holes. Paging has internal fragmentation but no external fragmentation.

**Q17. What is a page fault?**  
An access to a page not currently in a frame. The kernel loads it from swap or allocates a frame, possibly evicting a victim.

**Q18. FIFO vs LRU?**  
FIFO evicts the oldest loaded page; LRU evicts the least recently used page. FIFO can suffer Belady’s anomaly; LRU is a stack algorithm and does not.

**Q19. What is thrashing?**  
Excessive paging where processes spend more time waiting for pages than executing. Our log can show repeated faults and swaps, but we do not implement a working-set detector.

**Q20. Is your “swapping” whole-process swapping?**  
No. It is **page swapping**: individual pages move between frames and the swap area. Whole-process swapping is not modeled.

**Q21. What happens when memory and swap are full?**  
The OOM killer chooses a victim (lowest priority, then largest resident memory, then highest PID), kills it, frees frames/swap/resources, and retries the allocation once.

**Q22. Why is external fragmentation zero?**  
Because paging allocates fixed-size frames; any free frame can hold any page, so there are no variable-sized holes.

### Deadlocks

**Q23. What are the four deadlock conditions?**  
Mutual exclusion, hold and wait, no preemption, and circular wait.

**Q24. How do you detect deadlock?**  
Build a wait-for graph from waiting processes to resource holders and run DFS cycle detection. With single-instance resources, a cycle means deadlock.

**Q25. Why single-instance resources?**  
They make cycle detection exact and the graph easy to explain. Multi-instance resources need a more general algorithm.

**Q26. How do you recover?**  
Kill a victim (lowest priority, then youngest, then highest PID), release its resources, wake eligible waiters, clear the cycle, and resume. The system freezes for 3 ticks so the UI can show the cycle.

**Q27. Prevention vs avoidance vs detection?**  
Prevention breaks one of the four conditions; avoidance uses future knowledge (Banker’s); detection lets deadlock happen and recovers. We implement detection and recovery.

**Q28. What is the resource allocation graph?**  
A graph with process and resource nodes, assignment edges, and request edges. A cycle indicates a potential or actual deadlock depending on resource instances.

### System calls and files

**Q29. What is a system call?**  
A controlled request from user code to the kernel for a service. Ours validates arguments, emits mode/syscall events, performs the operation, and returns a typed result.

**Q30. How is the file system implemented?**  
As an in-memory tree of directories and text files with path normalization and file handles. It is not a real disk file system; there are no blocks, inodes, or journaling.

**Q31. Why does file I/O move a process to WAITING?**  
To model I/O latency and show that a blocked process is not scheduled. We use 2 ticks.

### Architecture and testing

**Q32. Why is the kernel pure TypeScript with no React?**  
So it can be tested deterministically without a browser, and so the UI cannot bypass the syscall/event boundary.

**Q33. How do you know the X-Ray is showing real data?**  
It reads only the kernel snapshot and event bus; no values are hardcoded. Contract tests verify the event and snapshot shapes.

**Q34. How do you test determinism?**  
Fixed config, fixed workload profiles, integer ticks, no `Date.now`/`Math.random` in the kernel, and tests that call `kernel.tick()` directly and assert exact event sequences.

**Q35. What would you improve with more time?**  
Aging, Banker’s algorithm, multi-instance resources, persistence, Web Worker isolation, a working-set/thrashing model, and more apps.

---

## 17. Glossary

| Term | Meaning |
|---|---|
| PCB | Process Control Block: the kernel’s record for a process. |
| PID | Process identifier. |
| Tick | One simulated time unit; the kernel advances only when `tick()` is called. |
| Quantum | CPU time given to a process in Round Robin (4 ticks). |
| Burst | CPU work a process performs before it blocks or yields. |
| Frame | Fixed-size physical-memory block (64 MB). |
| Page | Fixed-size virtual-memory block (64 MB). |
| Page fault | Access to a page not resident in a frame. |
| Swap | Moving pages between frames and the simulated swap area. |
| OOM | Out of memory; the kernel kills a victim to recover. |
| RAG | Resource Allocation Graph. |
| Wait-for graph | Process-to-process graph derived from resource waits. |
| Syscall | Controlled user-to-kernel service request. |
| Mode switch | Change between user and kernel mode. |
| Context switch | Change of the running process. |
| X-Ray | The observability panel driven by kernel events/snapshots. |

---

**Viva preparation rule:** both team members must be able to explain every module, not only their own. Use the demo-to-concept table and rehearse the three-minute script in `PRD.md`.
