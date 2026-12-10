import { useReducer, type KeyboardEvent } from "react";

import type { Pid, ProcessState } from "../../shared/contracts";
import { useProcess } from "../../runtime/use-kernel";
import { cx } from "../../ui/components/cx";
import {
  INITIAL_CALCULATOR_STATE,
  calculatorKeyToAction,
  calculatorReducer,
  type CalculatorAction,
  type CalculatorState,
} from "./calculator-engine";
import styles from "./calculator.module.css";

type KeyTone = "digit" | "operator" | "clear" | "backspace" | "equals";

interface CalculatorKeyProps {
  label: string;
  ariaLabel: string;
  tone: KeyTone;
  disabled: boolean;
  wide?: boolean;
  onPress: () => void;
}

function CalculatorKey({
  label,
  ariaLabel,
  tone,
  disabled,
  wide = false,
  onPress,
}: CalculatorKeyProps) {
  return (
    <button
      type="button"
      className={cx(styles.key, styles[tone], wide && styles.wide)}
      aria-label={ariaLabel}
      disabled={disabled}
      onClick={onPress}
    >
      {label}
    </button>
  );
}

export interface CalculatorViewProps {
  pid: Pid;
  state: CalculatorState;
  processState: ProcessState;
  memoryMB: number;
  cpuTicks: number;
  onAction: (action: CalculatorAction) => void;
}

/**
 * Presentational calculator. The reducer and key map are pure, so static
 * markup tests can assert every control without a browser environment.
 */
export function CalculatorView({
  pid,
  state,
  processState,
  memoryMB,
  cpuTicks,
  onAction,
}: CalculatorViewProps) {
  const ended = processState === "DONE";

  function handleKeyDown(event: KeyboardEvent<HTMLElement>): void {
    if (ended) {
      return;
    }

    const action = calculatorKeyToAction(event.key);

    if (action === null) {
      return;
    }

    // Let a focused key button handle Enter as its own activation instead of
    // also treating it as "equals".
    const target = event.target;
    if (
      event.key === "Enter" &&
      target instanceof HTMLElement &&
      target.closest("button") !== null
    ) {
      return;
    }

    event.preventDefault();
    onAction(action);
  }

  return (
    <section
      className={styles.calculator}
      aria-label="Calculator"
      data-ended={ended ? "true" : "false"}
      tabIndex={0}
      onKeyDown={handleKeyDown}
    >
      <header className={styles.displayPanel}>
        <span className={styles.badge} aria-hidden="true">
          CALC
        </span>
        <p
          className={styles.expression}
          aria-hidden={state.expression === "" ? true : undefined}
        >
          {state.expression === "" ? "\u00a0" : state.expression}
        </p>
        <output
          className={styles.display}
          aria-label={`Display ${state.display}`}
          aria-live="polite"
        >
          {state.display}
        </output>
        {state.error !== null ? (
          <p className={styles.error} role="alert">
            {state.error}
          </p>
        ) : null}
      </header>

      <div className={styles.keypad} role="group" aria-label="Calculator keys">
        <CalculatorKey
          label="C"
          ariaLabel="Clear"
          tone="clear"
          wide
          disabled={ended}
          onPress={() => onAction({ type: "clear" })}
        />
        <CalculatorKey
          label="⌫"
          ariaLabel="Backspace"
          tone="backspace"
          disabled={ended}
          onPress={() => onAction({ type: "backspace" })}
        />
        <CalculatorKey
          label="÷"
          ariaLabel="Divide"
          tone="operator"
          disabled={ended}
          onPress={() => onAction({ type: "operator", operator: "/" })}
        />

        <CalculatorKey
          label="7"
          ariaLabel="7"
          tone="digit"
          disabled={ended}
          onPress={() => onAction({ type: "digit", digit: "7" })}
        />
        <CalculatorKey
          label="8"
          ariaLabel="8"
          tone="digit"
          disabled={ended}
          onPress={() => onAction({ type: "digit", digit: "8" })}
        />
        <CalculatorKey
          label="9"
          ariaLabel="9"
          tone="digit"
          disabled={ended}
          onPress={() => onAction({ type: "digit", digit: "9" })}
        />
        <CalculatorKey
          label="×"
          ariaLabel="Multiply"
          tone="operator"
          disabled={ended}
          onPress={() => onAction({ type: "operator", operator: "*" })}
        />

        <CalculatorKey
          label="4"
          ariaLabel="4"
          tone="digit"
          disabled={ended}
          onPress={() => onAction({ type: "digit", digit: "4" })}
        />
        <CalculatorKey
          label="5"
          ariaLabel="5"
          tone="digit"
          disabled={ended}
          onPress={() => onAction({ type: "digit", digit: "5" })}
        />
        <CalculatorKey
          label="6"
          ariaLabel="6"
          tone="digit"
          disabled={ended}
          onPress={() => onAction({ type: "digit", digit: "6" })}
        />
        <CalculatorKey
          label="−"
          ariaLabel="Subtract"
          tone="operator"
          disabled={ended}
          onPress={() => onAction({ type: "operator", operator: "-" })}
        />

        <CalculatorKey
          label="1"
          ariaLabel="1"
          tone="digit"
          disabled={ended}
          onPress={() => onAction({ type: "digit", digit: "1" })}
        />
        <CalculatorKey
          label="2"
          ariaLabel="2"
          tone="digit"
          disabled={ended}
          onPress={() => onAction({ type: "digit", digit: "2" })}
        />
        <CalculatorKey
          label="3"
          ariaLabel="3"
          tone="digit"
          disabled={ended}
          onPress={() => onAction({ type: "digit", digit: "3" })}
        />
        <CalculatorKey
          label="+"
          ariaLabel="Add"
          tone="operator"
          disabled={ended}
          onPress={() => onAction({ type: "operator", operator: "+" })}
        />

        <CalculatorKey
          label="0"
          ariaLabel="0"
          tone="digit"
          wide
          disabled={ended}
          onPress={() => onAction({ type: "digit", digit: "0" })}
        />
        <CalculatorKey
          label="."
          ariaLabel="Decimal point"
          tone="digit"
          disabled={ended}
          onPress={() => onAction({ type: "decimal" })}
        />
        <CalculatorKey
          label="="
          ariaLabel="Equals"
          tone="equals"
          disabled={ended}
          onPress={() => onAction({ type: "equals" })}
        />
      </div>

      <p className={styles.hint}>
        Keys: 0–9 · . + − × ÷ · Enter = · Backspace · Esc clear
      </p>

      <footer className={styles.footer}>
        <span
          className={styles.processState}
          data-state={processState}
          aria-label={`Process state ${processState}`}
        >
          {processState}
        </span>
        <span className={styles.processMeta}>
          {ended
            ? "Process ended"
            : `${memoryMB} MB · ${cpuTicks} CPU ticks`}
        </span>
        <span className={styles.pid}>PID {pid}</span>
      </footer>
    </section>
  );
}

export interface CalculatorProps {
  pid: Pid;
}

/**
 * Calculator app — F-022.
 *
 * Arithmetic is local UI state. The process snapshot is read-only and feeds
 * the footer, which makes the app's live PCB visible without importing any
 * kernel internals.
 */
export function Calculator({ pid }: CalculatorProps) {
  const [state, dispatch] = useReducer(
    calculatorReducer,
    INITIAL_CALCULATOR_STATE,
  );
  const process = useProcess(pid);
  const processState = process?.state ?? "DONE";

  return (
    <CalculatorView
      pid={pid}
      state={state}
      processState={processState}
      memoryMB={process?.memoryRequestedMB ?? 0}
      cpuTicks={process?.cpuTicks ?? 0}
      onAction={dispatch}
    />
  );
}
