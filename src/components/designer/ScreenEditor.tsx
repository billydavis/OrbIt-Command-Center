import { useState } from "react";
import { useLayoutDraftStore } from "../../stores/layoutDraftStore";
import { isCurrentConnection, useDeviceStore } from "../../stores/deviceStore";
import { useToastStore } from "../../stores/toastStore";
import { ControlPicker } from "./ControlPicker";
import { ScreenPreview } from "./ScreenPreview";
import { CONTROL_FORMS } from "../control-forms";
import { CountdownForm } from "../control-forms/CountdownForm";
import { refreshTicker } from "../../lib/tauriCommands";
import { CONTROL_LABELS } from "../../lib/controlLabels";
import { describeOrbitError, type ControlType } from "../../lib/types";

interface ScreenEditorProps {
  screen: number;
}

// Two columns under the screen row: what the selected screen shows (every
// control, pictured), and that control's settings beside it.
export function ScreenEditor({ screen }: ScreenEditorProps) {
  const draft = useLayoutDraftStore((s) => s.draft[screen]);
  const live = useLayoutDraftStore((s) => s.live[screen]);
  const revision = useLayoutDraftStore((s) => s.draftRevision[screen] ?? 0);
  const setDraftSlot = useLayoutDraftStore((s) => s.setDraftSlot);
  const resetDraftSlot = useLayoutDraftStore((s) => s.resetDraftSlot);
  const isDirty = useLayoutDraftStore((s) => s.isDirty(screen));
  const patchLive = useLayoutDraftStore((s) => s.patchLive);
  // Part of the form's remount key below: switching to a different device
  // can land on a screen whose control, params and updatedAt all happen to
  // coincide with the one just disconnected from (e.g. both freshly booted,
  // untouched, and reporting updatedAt: 0) — without this, the key wouldn't
  // change, and the form would keep showing the old device's values.
  const host = useDeviceStore((s) => s.host);
  const [refreshing, setRefreshing] = useState(false);
  // The full list of controls only while choosing one: the rest of the
  // time the panel's room goes to the chosen control's settings.
  const [choosing, setChoosing] = useState(false);
  const showToast = useToastStore((s) => s.show);
  const dismissToast = useToastStore((s) => s.dismiss);

  if (!draft || !live) return null;

  const control = draft.control as ControlType;
  const Form = control === "countdown" ? null : CONTROL_FORMS[control];

  async function handleRefreshTicker() {
    setRefreshing(true);
    dismissToast(`ticker-${screen}`);
    // See useApplyLayout.ts: the user can switch devices while this is in
    // flight, and its answer must not land on whatever's connected by the
    // time it comes back.
    const generation = useDeviceStore.getState().generation;
    try {
      const slot = await refreshTicker(screen);
      if (!isCurrentConnection(generation)) return;
      patchLive(slot);
    } catch (err) {
      if (!isCurrentConnection(generation)) return;
      showToast({
        key: `ticker-${screen}`,
        tone: "alert",
        title: "Couldn't refresh the ticker",
        detail: describeOrbitError(err),
      });
    } finally {
      setRefreshing(false);
    }
  }

  return (
    <div className="screen-editor">
      <section className="screen-editor-column screen-editor-picker" aria-label={`Screen ${screen} shows`}>
        <div className="screen-editor-shows">
          <h3>
            Screen <span className="mono-num">{screen}</span> shows
          </h3>
          {!choosing && (
            <span className="screen-editor-current">
              <span className="screen-editor-current-preview">
                <ScreenPreview control={control} params={draft.params} still />
              </span>
              {CONTROL_LABELS[control] ?? draft.control}
            </span>
          )}
          <button
            type="button"
            className="screen-editor-change"
            aria-expanded={choosing}
            aria-controls={`control-picker-${screen}`}
            onClick={() => setChoosing((c) => !c)}
          >
            {choosing ? "Keep it" : "Change"}
          </button>
        </div>
        {choosing && (
          <div id={`control-picker-${screen}`}>
            <ControlPicker
              value={control}
              onChange={(next) => {
                setDraftSlot(screen, { control: next, params: {} });
                setChoosing(false);
              }}
            />
          </div>
        )}
        {live.savedControl && (
          <p className="field-hint">
            This screen was showing {CONTROL_LABELS[live.savedControl as ControlType] ?? live.savedControl},
            which this orb's firmware was built without. The orb is keeping its settings and
            brings it back under firmware that has it. Applying anything else to this screen
            replaces them.
          </p>
        )}
      </section>

      <section className="screen-editor-column screen-editor-settings">
        <div className="screen-editor-header">
          <h3>{CONTROL_LABELS[control] ?? draft.control} settings</h3>
          {isDirty && control !== "countdown" && (
            <button
              type="button"
              className="screen-editor-discard"
              title={`Put screen ${screen} back the way the orb has it`}
              onClick={() => resetDraftSlot(screen)}
            >
              Undo this screen
            </button>
          )}
        </div>

        {/* countdown doesn't have a "draft params, apply later" form — it
            acts directly against live device state (see CountdownForm.tsx).
            Only shown while the draft selection is actually "countdown" —
            draft starts out matching live (see syncFromDevice/patchLive),
            so a screen that's already a live countdown opens here too, but
            picking a different control must be able to leave this branch
            even though `live.control` stays "countdown" until
            Applied/Stopped. */}
        {control === "countdown" && (
          <CountdownForm screen={screen} liveSlot={live} onApplied={patchLive} />
        )}

        {Form && (
          <Form
            // Keyed on screen too, not just control: forms like AnalogClockForm
            // capture initialParams into local state once at mount (matching
            // useForm's own defaultValues) — keying on control alone means
            // switching from one screen to a different screen that happens to
            // share the same control type wouldn't remount the form, leaving
            // it showing the previous screen's values/state instead of the
            // newly-selected screen's actual params. updatedAt remounts it
            // after an apply too, so a value the device adjusted on the way in
            // (a clamped ticker poll interval or screensaver cycleSeconds)
            // shows as the device has it rather than as it was typed. And
            // the draft revision remounts it when the draft was replaced
            // from outside the form (a work hung from the shelf or the Library, a discard).
            // host is in here too, so switching devices always remounts it
            // even when the new screen's control/updatedAt coincide with
            // the old one's (see the comment on `host` above).
            key={`${host}-${screen}-${control}-${live.updatedAt}-${revision}`}
            screen={screen}
            initialParams={draft.params}
            onChange={(params) => setDraftSlot(screen, { control, params })}
          />
        )}

        {control === "ticker" && live.control === "ticker" && (
          <div className="ticker-refresh">
            <button type="button" disabled={refreshing} onClick={handleRefreshTicker}>
              {refreshing ? "Refreshing…" : "Refresh Now"}
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
