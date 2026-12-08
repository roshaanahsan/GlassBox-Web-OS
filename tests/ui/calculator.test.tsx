import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { DesktopShell } from "../../src/App";
import {
  CalculatorView,
  type CalculatorViewProps,
} from "../../src/apps/calculator/Calculator";
import {
  INITIAL_CALCULATOR_STATE,
  calculatorKeyToAction,
  calculatorReducer,
  formatNumber,
  operatorSymbol,
  type CalculatorAction,
  type CalculatorState,
} from "../../src/apps/calculator/calculator-engine";
import { createMockKernel } from "../../src/mocks/mock-kernel";
import { createMockRuntimeFactory } from "./mock-runtime";

function reduceActions(
  state: CalculatorState,
  actions: readonly CalculatorAction[],
): CalculatorState {
  return actions.reduce(calculatorReducer, state);
}

/**
 * Type a sequence using the same key map the live keyboard uses. Characters:
 * digits, `.`, `+`, `-`, `*`, `/`, `=`, `c` (clear), `b` (backspace).
 */
function typeSequence(
  sequence: string,
  state: CalculatorState = INITIAL_CALCULATOR_STATE,
): CalculatorState {
  return [...sequence].reduce((current, character) => {
    const action =
      character === "b"
        ? ({ type: "backspace" } as const)
        : calculatorKeyToAction(character);

    if (action === null) {
      throw new Error(`Unsupported sequence character: ${character}`);
    }

    return calculatorReducer(current, action);
  }, state);
}

function displayOf(sequence: string): string {
  return typeSequence(sequence).display;
}

const BASE_VIEW_PROPS: CalculatorViewProps = {
  pid: 7,
  state: INITIAL_CALCULATOR_STATE,
  processState: "RUNNING",
  memoryMB: 64,
  cpuTicks: 3,
  onAction: () => {},
};

function renderView(overrides: Partial<CalculatorViewProps> = {}): string {
  return renderToStaticMarkup(
    <CalculatorView {...BASE_VIEW_PROPS} {...overrides} />,
  );
}

describe("calculator engine", () => {
  it("starts at zero and builds a decimal entry with backspace", () => {
    expect(INITIAL_CALCULATOR_STATE.display).toBe("0");
    expect(typeSequence("0005").display).toBe("5");

    const typed = typeSequence("12.5");
    expect(typed.display).toBe("12.5");
    expect(typed.expression).toBe("");

    expect(typeSequence("1..2").display).toBe("1.2");
    expect(typeSequence("12.5b").display).toBe("12.");
    expect(typeSequence("12.5bb").display).toBe("12");
    expect(typeSequence("12.5bbbb").display).toBe("0");
  });

  it("performs all four operations with decimals", () => {
    expect(displayOf("12.5+3=")).toBe("15.5");
    expect(displayOf("9-12=")).toBe("-3");
    expect(displayOf("2.5*4=")).toBe("10");
    expect(displayOf("7/2=")).toBe("3.5");
    expect(typeSequence("12.5+3=").expression).toBe("12.5 + 3 =");
  });

  it("chains left to right and replaces a pending operator", () => {
    expect(displayOf("2+3+4=")).toBe("9");
    expect(typeSequence("2+3+4=").expression).toBe("5 + 4 =");
    expect(displayOf("5+*2=")).toBe("10");
    expect(displayOf("2+3=+4=")).toBe("9");
  });

  it("removes binary floating-point noise from results", () => {
    expect(displayOf("0.1+0.2=")).toBe("0.3");
    expect(displayOf("1/3=")).toBe("0.333333333333");
    expect(formatNumber(0.1 + 0.2)).toBe("0.3");
    expect(formatNumber(-0)).toBe("0");
    expect(formatNumber(Infinity)).toBe("Error");
    expect(formatNumber(1e12)).toBe("1e+12");
    expect(formatNumber(1e-10)).toBe("1e-10");
    expect(operatorSymbol("*")).toBe("×");
    expect(operatorSymbol("/")).toBe("÷");
  });

  it("reports division by zero and recovers on the next entry", () => {
    const divided = typeSequence("5/0=");

    expect(divided.display).toBe("Error");
    expect(divided.display).not.toBe("Infinity");
    expect(divided.error).toBe("Cannot divide by zero.");
    expect(divided.expression).toBe("5 ÷ 0 =");

    const restarted = calculatorReducer(divided, {
      type: "digit",
      digit: "7",
    });
    expect(restarted.display).toBe("7");
    expect(restarted.error).toBeNull();
    expect(restarted.expression).toBe("");

    expect(calculatorReducer(divided, { type: "clear" })).toEqual(
      INITIAL_CALCULATOR_STATE,
    );
  });

  it("caps input length and ignores backspace after a result", () => {
    expect(typeSequence("1234567890123").display).toBe("123456789012");
    expect(typeSequence("2+3=b").display).toBe("5");
    expect(typeSequence(".").display).toBe("0.");
    expect(typeSequence(".5").display).toBe("0.5");
  });

  it("clears every field", () => {
    const calculated = typeSequence("9*9=");
    expect(calculated.display).toBe("81");

    expect(calculatorReducer(calculated, { type: "clear" })).toEqual(
      INITIAL_CALCULATOR_STATE,
    );
  });

  it("works with negative results in later operations", () => {
    expect(displayOf("0-5=")).toBe("-5");
    expect(displayOf("0-5=*2=")).toBe("-10");
    expect(displayOf("5-12=")).toBe("-7");
  });

  it("maps keyboard keys to the same actions as the buttons", () => {
    expect(calculatorKeyToAction("7")).toEqual({ type: "digit", digit: "7" });
    expect(calculatorKeyToAction(".")).toEqual({ type: "decimal" });
    expect(calculatorKeyToAction(",")).toEqual({ type: "decimal" });
    expect(calculatorKeyToAction("+")).toEqual({
      type: "operator",
      operator: "+",
    });
    expect(calculatorKeyToAction("-")).toEqual({
      type: "operator",
      operator: "-",
    });
    expect(calculatorKeyToAction("x")).toEqual({
      type: "operator",
      operator: "*",
    });
    expect(calculatorKeyToAction("X")).toEqual({
      type: "operator",
      operator: "*",
    });
    expect(calculatorKeyToAction("/")).toEqual({
      type: "operator",
      operator: "/",
    });
    expect(calculatorKeyToAction("Enter")).toEqual({ type: "equals" });
    expect(calculatorKeyToAction("=")).toEqual({ type: "equals" });
    expect(calculatorKeyToAction("Backspace")).toEqual({ type: "backspace" });
    expect(calculatorKeyToAction("Escape")).toEqual({ type: "clear" });
    expect(calculatorKeyToAction("Delete")).toEqual({ type: "clear" });
    expect(calculatorKeyToAction("c")).toEqual({ type: "clear" });
    expect(calculatorKeyToAction("C")).toEqual({ type: "clear" });
    expect(calculatorKeyToAction("Tab")).toBeNull();
    expect(calculatorKeyToAction("a")).toBeNull();
    expect(calculatorKeyToAction(" ")).toBeNull();

    const fromButtons = reduceActions(INITIAL_CALCULATOR_STATE, [
      { type: "digit", digit: "1" },
      { type: "digit", digit: "2" },
      { type: "decimal" },
      { type: "digit", digit: "5" },
      { type: "operator", operator: "+" },
      { type: "digit", digit: "3" },
      { type: "equals" },
    ]);
    const fromKeys = typeSequence("12.5+3=");

    expect(fromKeys).toEqual(fromButtons);
    expect(
      calculatorReducer(typeSequence("12.5+3"), { type: "equals" }),
    ).toEqual(fromKeys);
  });
});

describe("calculator view", () => {
  it("renders the display, keypad, hint, and live process footer", () => {
    const markup = renderView();

    expect(markup).toContain('aria-label="Calculator"');
    expect(markup).toContain('aria-label="Display 0"');
    expect(markup).toContain('role="group"');
    expect(markup).toContain('aria-label="Calculator keys"');
    expect(markup).toContain('aria-label="Clear"');
    expect(markup).toContain('aria-label="Backspace"');
    expect(markup).toContain('aria-label="Divide"');
    expect(markup).toContain('aria-label="Multiply"');
    expect(markup).toContain('aria-label="Subtract"');
    expect(markup).toContain('aria-label="Add"');
    expect(markup).toContain('aria-label="Decimal point"');
    expect(markup).toContain('aria-label="Equals"');
    expect(markup).toContain("Keys: 0–9");
    expect(markup).toContain("64 MB · 3 CPU ticks");
    expect(markup).toContain("PID 7");
    expect(markup).toContain('aria-label="Process state RUNNING"');
  });

  it("renders a result and expression", () => {
    const state = typeSequence("12.5+3=");
    const markup = renderView({ state });

    expect(markup).toContain('aria-label="Display 15.5"');
    expect(markup).toContain("12.5 + 3 =");
  });

  it("renders division-by-zero as an alert, not Infinity", () => {
    const state = typeSequence("5/0=");
    const markup = renderView({ state });

    expect(markup).toContain('aria-label="Display Error"');
    expect(markup).not.toContain("Infinity");
    expect(markup).toContain('role="alert"');
    expect(markup).toContain("Cannot divide by zero.");
    expect(markup).toContain("5 ÷ 0 =");
  });

  it("disables every key and shows the ended state after process death", () => {
    const markup = renderView({ processState: "DONE" });
    const disabledButtons = markup.match(/<button[^>]*disabled=""/g) ?? [];

    expect(markup).toContain('data-ended="true"');
    expect(disabledButtons).toHaveLength(18);
    expect(markup).toContain("Process ended");
    expect(markup).toContain('aria-label="Process state DONE"');
  });
});

describe("calculator process and window integration", () => {
  it("spawns a calculator PCB with memory and advancing CPU ticks", () => {
    const kernel = createMockKernel({
      boot: true,
      config: { initialApps: [] },
    });
    const spawned = kernel.spawnApp("calculator");

    if (!spawned.ok) {
      throw new Error(spawned.error.message);
    }

    const findProcess = () =>
      kernel
        .getSnapshot()
        .kernel.processes.find((process) => process.pid === spawned.pid);

    const created = findProcess();

    expect(created).toMatchObject({
      pid: spawned.pid,
      kind: "calculator",
      name: "Calculator",
      memoryRequestedMB: 64,
      cpuTicks: 0,
    });
    expect(created?.residentPages).toBeGreaterThan(0);

    kernel.tick();

    const running = findProcess();
    expect(running?.cpuTicks).toBeGreaterThan(0);
  });

  it("renders the calculator inside a window", () => {
    const markup = renderToStaticMarkup(
      <DesktopShell
        createRuntime={createMockRuntimeFactory()}
        xrayOpen={false}
        onToggleXRay={() => {}}
        onReset={() => {}}
        initialWindows={[{ appKind: "calculator", pid: 1 }]}
      />,
    );

    expect(markup).toContain('aria-label="Calculator"');
    expect(markup).toContain('aria-label="Calculator keys"');
    expect(markup).toContain('aria-label="Clear"');
    expect(markup).toContain("PID 1");
  });
});
