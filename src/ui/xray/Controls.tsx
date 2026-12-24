import { useId, useState, type CSSProperties } from "react";

import { SPEED_MAX, SPEED_MIN } from "../../shared/constants";
import type { ChaosKind, RuntimeSnapshot } from "../../shared/contracts";
import { Button } from "../components/Button";
import { IconButton } from "../components/IconButton";
import { Select } from "../components/Select";
import { CloseIcon } from "../components/icons";
import {
  PAGE_REPLACEMENT_OPTIONS,
  SCHEDULER_OPTIONS,
  SPEED_STEP,
  applyPageReplacement,
  applyScheduler,
  applySpeed,
  chaosControls,
  feedbackForChaos,
  formatSpeedLabel,
  type ChaosFeedback,
  type ControlActions,
} from "./control-model";
import styles from "./Controls.module.css";

export interface ControlsProps {
  snapshot: RuntimeSnapshot;
  actions: ControlActions;
}

export interface ControlsViewProps extends ControlsProps {
  feedback: ChaosFeedback | null;
  onChaos: (kind: ChaosKind) => void;
  onDismissFeedback: () => void;
}

/**
 * Pure view for the demo control surface - F-077, F-078, F-079.
 *
 * Every value is read from the snapshot; only the transient chaos message is
 * local state. Tests render this view directly with a prepared feedback value.
 */
export function ControlsView({
  snapshot,
  actions,
  feedback,
  onChaos,
  onDismissFeedback,
}: ControlsViewProps) {
  const speedId = useId();
  const speedFill = ((snapshot.speed - SPEED_MIN) / (SPEED_MAX - SPEED_MIN)) * 100;
  const { kernel } = snapshot;
  const chaos = chaosControls(kernel);
  const blocked = chaos.filter((control) => control.disabled);

  return (
    <div className={styles.controls}>
      <div className={styles.transport}>
        <div className={styles.transportButtons} role="group" aria-label="Simulation time controls">
          <Button
            variant={snapshot.paused ? "primary" : "secondary"}
            size="sm"
            className={styles.play}
            onClick={() => {
              if (snapshot.paused) {
                actions.resume();
              } else {
                actions.pause();
              }
            }}
          >
            {snapshot.paused ? "Resume" : "Pause"}
          </Button>
          <Button
            size="sm"
            disabled={!snapshot.paused}
            title={
              snapshot.paused ? "Advance one tick" : "Pause first, then step one tick at a time"
            }
            onClick={() => {
              actions.step();
            }}
          >
            Step
          </Button>
        </div>
        <div className={styles.speed}>
          <div className={styles.speedTop}>
            <label htmlFor={speedId}>Speed</label>
            <output htmlFor={speedId}>{formatSpeedLabel(snapshot.speed)}</output>
          </div>
          <input
            id={speedId}
            className={styles.slider}
            style={{ "--fill": `${speedFill}%` } as CSSProperties}
            type="range"
            min={SPEED_MIN}
            max={SPEED_MAX}
            step={SPEED_STEP}
            value={snapshot.speed}
            aria-valuetext={formatSpeedLabel(snapshot.speed)}
            onChange={(event) => {
              applySpeed(actions, event.currentTarget.value);
            }}
          />
        </div>
      </div>

      <div className={styles.selectors}>
        <Select
          label="Scheduler"
          value={kernel.scheduler.algorithm}
          options={SCHEDULER_OPTIONS}
          title="Priority preempts immediately; RR and SJF switch at the next scheduling point."
          onChange={(event) => {
            applyScheduler(actions, event.currentTarget.value);
          }}
        />
        <Select
          label="Page replacement"
          value={kernel.memory.policy}
          options={PAGE_REPLACEMENT_OPTIONS}
          title="The selected policy is used at the next eviction."
          onChange={(event) => {
            applyPageReplacement(actions, event.currentTarget.value);
          }}
        />
      </div>

      <div className={styles.chaos} role="group" aria-label="Chaos scenarios">
        {chaos.map((control) => (
          <button
            key={control.kind}
            type="button"
            className={styles.chaosButton}
            disabled={control.disabled}
            title={control.reason ?? `Inject ${control.label}.`}
            aria-label={
              control.disabled && control.reason
                ? `${control.label} - unavailable: ${control.reason}`
                : undefined
            }
            onClick={() => {
              onChaos(control.kind);
            }}
          >
            {control.label}
          </button>
        ))}
      </div>

      {feedback ? (
        <div
          className={styles.note}
          data-tone={feedback.tone}
          role={feedback.tone === "error" ? "alert" : "status"}
        >
          <p>{feedback.message}</p>
          <IconButton
            label="Dismiss chaos message"
            variant="ghost"
            size="sm"
            className={styles.dismiss}
            onClick={onDismissFeedback}
          >
            <CloseIcon />
          </IconButton>
        </div>
      ) : (
        <div className={styles.note}>
          <p>
            {blocked.length > 0
              ? blocked
                  .map((control) => `${control.label}: ${control.reason ?? "Already active."}`)
                  .join(" ")
              : snapshot.paused
                ? "Paused. Step advances exactly one tick."
                : "Break something on purpose, then watch the kernel recover."}
          </p>
        </div>
      )}
    </div>
  );
}

/** Stateful wrapper: only the last chaos result is held locally. */
export function Controls({
  snapshot,
  actions,
  onInjected,
}: ControlsProps & { onInjected?: (kind: ChaosKind) => void }) {
  const [feedback, setFeedback] = useState<ChaosFeedback | null>(null);

  return (
    <ControlsView
      snapshot={snapshot}
      actions={actions}
      feedback={feedback}
      onChaos={(kind) => {
        const result = feedbackForChaos(actions, kind);
        setFeedback(result);

        if (result.tone === "success") {
          onInjected?.(kind);
        }
      }}
      onDismissFeedback={() => {
        setFeedback(null);
      }}
    />
  );
}
