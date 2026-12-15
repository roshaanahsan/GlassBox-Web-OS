// @vitest-environment jsdom
import "./rtl-setup";

import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { createUser, launchApp, renderDesktop, windowOf } from "./rtl";

function terminalInput(): HTMLInputElement {
  return screen.getByLabelText("Terminal command") as HTMLInputElement;
}

function terminalOutput(): HTMLElement {
  return screen.getByLabelText("Terminal output");
}

describe("terminal interactions", () => {
  it("runs a command through the kernel and renders the process table", async () => {
    const user = createUser();

    renderDesktop();
    await launchApp(user, "terminal");

    expect(terminalInput().disabled).toBe(false);
    expect(terminalInput().placeholder).toBe("Type a command");

    await user.type(terminalInput(), "ps{Enter}");

    const output = terminalOutput();
    const table = within(output).getByRole("table");

    expect(table.textContent).toContain("PID");
    expect(table.textContent).toContain("Terminal");
    expect(output.textContent).toContain("$");
    expect(terminalInput().value).toBe("");
  });

  it("reports unknown commands as readable error lines", async () => {
    const user = createUser();

    renderDesktop();
    await launchApp(user, "terminal");

    await user.type(terminalInput(), "frobnicate{Enter}");

    const output = terminalOutput();
    const errorLine = within(output)
      .getByText(/command not found/)
      .closest("li");

    expect(output.textContent).toContain("command not found");
    expect(errorLine?.textContent).toContain("frobnicate");
  });

  it("clears the scrollback and keeps the prompt usable", async () => {
    const user = createUser();

    renderDesktop();
    await launchApp(user, "terminal");

    await user.type(terminalInput(), "help{Enter}");

    expect(within(terminalOutput()).getAllByRole("listitem").length).toBeGreaterThan(0);

    await user.type(terminalInput(), "clear{Enter}");

    expect(within(terminalOutput()).queryAllByRole("listitem")).toHaveLength(0);
    expect(terminalInput().disabled).toBe(false);
  });

  it("moves through command history and restores the draft", async () => {
    const user = createUser();

    renderDesktop();
    await launchApp(user, "terminal");

    await user.type(terminalInput(), "help{Enter}");
    await user.type(terminalInput(), "draft");

    await user.keyboard("{ArrowUp}");
    expect(terminalInput().value).toBe("help");

    await user.keyboard("{ArrowDown}");
    expect(terminalInput().value).toBe("draft");
  });

  it("kills another app by PID and shows the terminated window", async () => {
    const user = createUser();

    renderDesktop();
    await launchApp(user, "terminal");
    await launchApp(user, "notepad");

    await user.type(terminalInput(), "ps{Enter}");

    const table = within(terminalOutput()).getByRole("table");
    const row = within(table).getByText("Notepad").closest("tr");

    if (row === null) {
      throw new Error("Expected a Notepad row in the process table.");
    }

    const pid = within(row).getAllByRole("cell")[0]?.textContent ?? "";

    await user.type(terminalInput(), `kill ${pid}{Enter}`);

    expect(terminalOutput().textContent).toContain(`killed ${pid}`);

    const overlay = within(windowOf("Notepad")).getByRole("alert");

    expect(overlay.textContent).toContain("Process terminated");
    expect(screen.getByLabelText("Show terminated Notepad")).not.toBeNull();

    await user.click(screen.getByLabelText("Close terminated Notepad"));

    expect(screen.queryByLabelText("Notepad window")).toBeNull();
  });
});
