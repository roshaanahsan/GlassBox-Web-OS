/**
 * Calculator engine — F-022.
 *
 * A pure reducer so button presses and keyboard input produce identical
 * actions. Arithmetic is rounded to a fixed number of significant digits
 * before it reaches the display, which removes binary floating-point noise
 * such as `0.1 + 0.2` without changing the visible precision of normal use.
 */

export type CalculatorOperator = "+" | "-" | "*" | "/";

export type CalculatorAction =
  | { type: "digit"; digit: string }
  | { type: "decimal" }
  | { type: "operator"; operator: CalculatorOperator }
  | { type: "equals" }
  | { type: "clear" }
  | { type: "backspace" };

export interface CalculatorState {
  /** Text currently shown in the main display. */
  display: string;
  /** Left operand and operator, or the last completed expression. */
  expression: string;
  accumulator: number | null;
  operator: CalculatorOperator | null;
  /** The next digit starts a new number instead of appending. */
  overwrite: boolean;
  error: string | null;
}

export const MAX_INPUT_DIGITS = 12;
export const MAX_SIGNIFICANT_DIGITS = 12;

export const INITIAL_CALCULATOR_STATE: CalculatorState = {
  display: "0",
  expression: "",
  accumulator: null,
  operator: null,
  overwrite: false,
  error: null,
};

export function operatorSymbol(operator: CalculatorOperator): string {
  switch (operator) {
    case "+":
      return "+";
    case "-":
      return "−";
    case "*":
      return "×";
    case "/":
      return "÷";
  }
}

function digitCount(text: string): number {
  return text.replace(/\D/g, "").length;
}

function normalize(value: number): number | null {
  if (!Number.isFinite(value)) {
    return null;
  }

  const rounded = Number(value.toPrecision(MAX_SIGNIFICANT_DIGITS));
  return Number.isFinite(rounded) ? rounded : null;
}

/**
 * Treat `-0`, extreme magnitudes, and accumulated binary noise consistently.
 * Values at or beyond 1e12 and below 1e-9 switch to compact exponent form.
 */
export function formatNumber(value: number): string {
  if (!Number.isFinite(value)) {
    return "Error";
  }

  if (value === 0) {
    return "0";
  }

  const rounded = Number(value.toPrecision(MAX_SIGNIFICANT_DIGITS));

  if (!Number.isFinite(rounded) || rounded === 0) {
    return "0";
  }

  const magnitude = Math.abs(rounded);

  if (magnitude >= 1e12 || magnitude < 1e-9) {
    const [mantissa = "", exponent = "0"] = rounded
      .toExponential(9)
      .split("e");
    const trimmed = mantissa.replace(/0+$/, "").replace(/\.$/, "");
    const exponentValue = Number(exponent);

    return `${trimmed}e${exponentValue >= 0 ? "+" : ""}${exponentValue}`;
  }

  return String(rounded);
}

type Calculation =
  | { ok: true; value: number }
  | { ok: false; error: string };

function calculate(
  left: number,
  right: number,
  operator: CalculatorOperator,
): Calculation {
  if (operator === "/" && right === 0) {
    return { ok: false, error: "Cannot divide by zero." };
  }

  const raw =
    operator === "+"
      ? left + right
      : operator === "-"
        ? left - right
        : operator === "*"
          ? left * right
          : left / right;
  const value = normalize(raw);

  if (value === null) {
    return { ok: false, error: "Result is outside the supported range." };
  }

  return { ok: true, value };
}

function withError(
  state: CalculatorState,
  message: string,
  expression: string = state.expression,
): CalculatorState {
  return {
    display: "Error",
    expression,
    accumulator: null,
    operator: null,
    overwrite: true,
    error: message,
  };
}

function reduceDigit(
  state: CalculatorState,
  digit: string,
): CalculatorState {
  if (state.error !== null) {
    return { ...INITIAL_CALCULATOR_STATE, display: digit };
  }

  if (state.overwrite) {
    return {
      ...state,
      display: digit,
      expression: state.operator === null ? "" : state.expression,
      overwrite: false,
    };
  }

  if (state.display === "0") {
    return { ...state, display: digit };
  }

  if (digitCount(state.display) >= MAX_INPUT_DIGITS) {
    return state;
  }

  return { ...state, display: `${state.display}${digit}` };
}

function reduceDecimal(state: CalculatorState): CalculatorState {
  if (state.error !== null) {
    return { ...INITIAL_CALCULATOR_STATE, display: "0." };
  }

  if (state.overwrite) {
    return {
      ...state,
      display: "0.",
      expression: state.operator === null ? "" : state.expression,
      overwrite: false,
    };
  }

  if (state.display.includes(".")) {
    return state;
  }

  if (digitCount(state.display) >= MAX_INPUT_DIGITS) {
    return state;
  }

  return { ...state, display: `${state.display}.` };
}

function reduceOperator(
  state: CalculatorState,
  operator: CalculatorOperator,
): CalculatorState {
  if (state.error !== null) {
    return state;
  }

  const current = Number(state.display);

  if (!Number.isFinite(current)) {
    return withError(state, "Result is outside the supported range.");
  }

  if (state.operator !== null && state.accumulator !== null) {
    if (state.overwrite) {
      return {
        ...state,
        operator,
        expression: `${formatNumber(state.accumulator)} ${operatorSymbol(operator)}`,
      };
    }

    const result = calculate(state.accumulator, current, state.operator);

    if (!result.ok) {
      return withError(state, result.error);
    }

    return {
      ...state,
      display: formatNumber(result.value),
      accumulator: result.value,
      operator,
      expression: `${formatNumber(result.value)} ${operatorSymbol(operator)}`,
      overwrite: true,
    };
  }

  return {
    ...state,
    accumulator: current,
    operator,
    expression: `${formatNumber(current)} ${operatorSymbol(operator)}`,
    overwrite: true,
  };
}

function reduceEquals(state: CalculatorState): CalculatorState {
  if (
    state.error !== null ||
    state.operator === null ||
    state.accumulator === null
  ) {
    return state;
  }

  const current = Number(state.display);
  const expression = `${formatNumber(state.accumulator)} ${operatorSymbol(
    state.operator,
  )} ${formatNumber(current)} =`;
  const result = calculate(state.accumulator, current, state.operator);

  if (!result.ok) {
    return withError(state, result.error, expression);
  }

  return {
    display: formatNumber(result.value),
    expression,
    accumulator: null,
    operator: null,
    overwrite: true,
    error: null,
  };
}

function reduceBackspace(state: CalculatorState): CalculatorState {
  if (state.error !== null) {
    return INITIAL_CALCULATOR_STATE;
  }

  if (state.overwrite) {
    return state;
  }

  const next = state.display.slice(0, -1);

  return {
    ...state,
    display: next === "" || next === "-" ? "0" : next,
  };
}

export function calculatorReducer(
  state: CalculatorState,
  action: CalculatorAction,
): CalculatorState {
  switch (action.type) {
    case "digit":
      return /^[0-9]$/.test(action.digit)
        ? reduceDigit(state, action.digit)
        : state;
    case "decimal":
      return reduceDecimal(state);
    case "operator":
      return reduceOperator(state, action.operator);
    case "equals":
      return reduceEquals(state);
    case "clear":
      return INITIAL_CALCULATOR_STATE;
    case "backspace":
      return reduceBackspace(state);
  }
}

/**
 * Map a `KeyboardEvent.key` value to the same action a button produces.
 * `null` means the key is not part of the calculator surface.
 */
export function calculatorKeyToAction(
  key: string,
): CalculatorAction | null {
  if (/^[0-9]$/.test(key)) {
    return { type: "digit", digit: key };
  }

  switch (key) {
    case ".":
    case ",":
      return { type: "decimal" };
    case "+":
      return { type: "operator", operator: "+" };
    case "-":
      return { type: "operator", operator: "-" };
    case "*":
    case "x":
    case "X":
      return { type: "operator", operator: "*" };
    case "/":
      return { type: "operator", operator: "/" };
    case "Enter":
    case "=":
      return { type: "equals" };
    case "Backspace":
      return { type: "backspace" };
    case "Escape":
    case "Delete":
    case "c":
    case "C":
      return { type: "clear" };
    default:
      return null;
  }
}
