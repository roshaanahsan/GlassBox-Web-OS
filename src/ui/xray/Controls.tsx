import { useId, useState } from "react";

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
  const speedHintId = `${speedId}-hint`;
  const { kernel } = snapshot;
  const chaos = chaosControls(kernel);
  const blocked = chaos.filter((control) => control.disabled);

  return (
    <div className={styles.controls}>
      <div className={styles.transport}>
        <div className={styles.transportButtons} role="group" aria-label="Simulation time controls">
          <Button
            variant={snapshot.paused ? "primary" : "secondary"}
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
            variant="secondary"
            disabled={!snapshot.paused}
            title={
              snapshot.paused
                ? "Advance exactly one tick."
                : "Pause the simulation to step one tick."
            }
            onClick={() => {
              actions.step();
            }}
          >
            Step
          </Button>
        </div>
        <span className={styles.tick} aria-label={`Kernel tick ${kernel.tick}`}>
          t={kernel.tick}
        </span>
      </div>
      <p className={styles.hint}>
        {snapshot.paused
          ? "Paused: Step advances exactly one tick."
          : "Pause to enable single-step."}
      </p>

      <div className={styles.field}>
        <div className={styles.fieldTop}>
          <label className={styles.label} htmlFor={speedId}>
            Speed
          </label>
          <output className={styles.readout} htmlFor={speedId}>
            {formatSpeedLabel(snapshot.speed)}
          </output>
        </div>
        <input
          id={speedId}
          className={styles.slider}
          type="range"
          min={SPEED_MIN}
          max={SPEED_MAX}
          step={SPEED_STEP}
          value={snapshot.speed}
          aria-valuetext={formatSpeedLabel(snapshot.speed)}
          aria-describedby={speedHintId}
          onChange={(event) => {
            applySpeed(actions, event.currentTarget.value);
          }}
        />
        <div className={styles.scale} aria-hidden="true">
          <span>{SPEED_MIN}&times;</span>
          <span>1&times;</span>
          <span>{SPEED_MAX}&times;</span>
        </div>
        <p className={styles.hint} id={speedHintId}>
          Actual delay at the current speed. Changes take effect immediately.
        </p>
      </div>

      <div className={styles.selectors}>
        <Select
          label="Scheduler"
          value={kernel.scheduler.algorithm}
          options={SCHEDULER_OPTIONS}
          hint="Priority preempts immediately; RR and SJF switch at the next scheduling point."
          onChange={(event) => {
            applyScheduler(actions, event.currentTarget.value);
          }}
        />
        <Select
          label="Page replacement"
          value={kernel.memory.policy}
          options={PAGE_REPLACEMENT_OPTIONS}
          hint="The selected policy is used at the next eviction."
          onChange={(event) => {
            applyPageReplacement(actions, event.currentTarget.value);
          }}
        />
      </div>

      <fieldset className={styles.chaos}>
        <legend className={styles.legend}>Chaos scenarios</legend>
        <div className={styles.chaosButtons}>
          {chaos.map((control) => (
            <Button
              key={control.kind}
              variant="danger"
              size="sm"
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
            </Button>
          ))}
        </div>
        <p className={styles.hint}>
          Deterministic failures you can watch and recover from. Reset from the taskbar clears them.
        </p>
        {blocked.length > 0 ? (
          <p className={styles.blocked}>
            {blocked
              .map((control) => `${control.label}: ${control.reason ?? "Already active."}`)
              .join(" \u00b7 ")}
          </p>
        ) : null}
        {feedback ? (
          <div
            className={styles.feedback}
            data-tone={feedback.tone}
            role={feedback.tone === "error" ? "alert" : "status"}
          >
            <p className={styles.feedbackText}>{feedback.message}</p>
            <IconButton
              label="Dismiss chaos message"
              variant="ghost"
              size="sm"
              onClick={onDismissFeedback}
            >
              <CloseIcon />
            </IconButton>
          </div>
        ) : null}
      </fieldset>
    </div>
  );
}

/** Stateful wrapper: only the last chaos result is held locally. */
export function Controls({ snapshot, actions }: ControlsProps) {
  const [feedback, setFeedback] = useState<ChaosFeedback | null>(null);

  return (
    <ControlsView
      snapshot={snapshot}
      actions={actions}
      feedback={feedback}
      onChaos={(kind) => {
        setFeedback(feedbackForChaos(actions, kind));
      }}
      onDismissFeedback={() => {
        setFeedback(null);
      }}
    />
  );
}
