// @vitest-environment jsdom
import "./rtl-setup";

import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import {
  TaskManagerView,
  type TaskManagerViewProps,
} from "../../src/apps/task-manager/TaskManager";
import { DEFAULT_SORT_STATE } from "../../src/apps/task-manager/task-manager-model";
import { createMockScenarios } from "../../src/mocks/scenarios";
import { createUser, launchApp, renderDesktop, windowOf } from "./rtl";

async function openTaskManagerWithTargets() {
  const user = createUser();

  renderDesktop();
  await launchApp(user, "calculator");
  await launchApp(user, "notepad");
  await launchApp(user, "task-manager");

  return user;
}

function processTable(): HTMLElement {
  return screen.getByRole("table", { name: "Process table" });
}

describe("task manager interactions", () => {
  it("lists live processes and sorts or filters from the toolbar", async () => {
    const user = await openTaskManagerWithTargets();

    const table = processTable();
    const rows = within(table).getAllByRole("row");

    expect(rows).toHaveLength(4);
    expect(rows[1]?.textContent).toContain("Calculator");
    expect(rows[2]?.textContent).toContain("Notepad");
    expect(rows[3]?.textContent).toContain("Task Manager");

    const active = screen.getByRole("button", { name: "Active" });
    const all = screen.getByRole("button", { name: "All (3)" });

    expect(active.getAttribute("aria-pressed")).toBe("true");

    await user.click(all);

    expect(all.getAttribute("aria-pressed")).toBe("true");
    expect(active.getAttribute("aria-pressed")).toBe("false");

    await user.click(screen.getByRole("button", { name: "Name" }));

    expect(screen.getByRole("columnheader", { name: "Name" }).getAttribute("aria-sort")).toBe(
      "ascending",
    );
    expect(within(processTable()).getAllByRole("row")[1]?.textContent).toContain("Calculator");

    await user.click(screen.getByRole("button", { name: "Name" }));

    expect(screen.getByRole("columnheader", { name: "Name" }).getAttribute("aria-sort")).toBe(
      "descending",
    );
    expect(within(processTable()).getAllByRole("row")[1]?.textContent).toContain("Task Manager");

    await user.click(screen.getByRole("button", { name: "PID" }));

    expect(screen.getByRole("columnheader", { name: "PID" }).getAttribute("aria-sort")).toBe(
      "ascending",
    );
  });

  it("confirms a kill, terminates the target, and keeps its window reachable", async () => {
    const user = await openTaskManagerWithTargets();

    const selfKill = screen.getByRole("button", {
      name: "Kill PID 3 (Task Manager)",
    });
    const protectedKill = screen.getByRole("button", {
      name: "Kill PID 1 (Calculator)",
    });

    expect((selfKill as HTMLButtonElement).disabled).toBe(true);
    expect((protectedKill as HTMLButtonElement).disabled).toBe(true);

    await user.click(screen.getByRole("button", { name: "Kill PID 2 (Notepad)" }));

    const confirm = screen.getByRole("alertdialog", { name: "Kill PID 2?" });

    expect(confirm.textContent).toContain("Notepad");
    expect(confirm.textContent).toContain("memory and held resources");

    await user.click(within(confirm).getByRole("button", { name: "Cancel" }));

    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(within(windowOf("Notepad")).queryByRole("alert")).toBeNull();

    await user.click(screen.getByRole("button", { name: "Kill PID 2 (Notepad)" }));
    await user.click(
      within(screen.getByRole("alertdialog")).getByRole("button", {
        name: "Terminate process",
      }),
    );

    expect(screen.getByText("Showing 2 of 3 processes")).not.toBeNull();
    expect(within(processTable()).queryByText("Notepad")).toBeNull();

    await screen.findByLabelText("Close terminated Notepad");

    expect(within(windowOf("Notepad")).getByRole("alert").textContent).toContain(
      "Process terminated",
    );
    expect(screen.getByLabelText("Show terminated Notepad")).not.toBeNull();

    await user.click(screen.getByRole("button", { name: "All (3)" }));

    expect(within(processTable()).getByText("DONE")).not.toBeNull();

    await user.click(screen.getByLabelText("Close terminated Notepad"));

    expect(screen.queryByLabelText("Notepad window")).toBeNull();
  });
});

const scenarios = createMockScenarios();
const kernel = scenarios.apps.snapshot;

function viewProps(overrides: Partial<TaskManagerViewProps> = {}): TaskManagerViewProps {
  return {
    selfPid: 3,
    processState: "RUNNING",
    processes: kernel.processes,
    totalCount: kernel.processes.length,
    activeCount: kernel.processes.filter((process) => process.state !== "DONE").length,
    currentPid: kernel.scheduler.currentPid,
    scheduler: kernel.scheduler.algorithm,
    tick: kernel.tick,
    sort: DEFAULT_SORT_STATE,
    filter: "active",
    pendingKill: null,
    error: null,
    onSort: () => {},
    onFilterChange: () => {},
    onRequestKill: () => {},
    onConfirmKill: () => {},
    onCancelKill: () => {},
    onDismissError: () => {},
    ...overrides,
  };
}

describe("task manager view states", () => {
  it("renders the empty table state with a path back to the process list", () => {
    render(<TaskManagerView {...viewProps({ processes: [] })} />);

    expect(screen.getByText("No processes to show.")).not.toBeNull();
    expect(screen.getByText(/switch to All/)).not.toBeNull();
  });

  it("renders and dismisses a syscall error", async () => {
    const user = createUser();
    const onDismissError = vi.fn();

    render(
      <TaskManagerView
        {...viewProps({
          error: "PID 2 has already terminated.",
          onDismissError,
        })}
      />,
    );

    expect(screen.getByRole("alert").textContent).toContain("PID 2 has already terminated.");

    await user.click(screen.getByRole("button", { name: "Dismiss error" }));

    expect(onDismissError).toHaveBeenCalledTimes(1);
  });
});
