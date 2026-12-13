import { create } from "zustand";
import { SCREEN_COUNT, type MakapixArt, type ScreenSlot, type ScreenSlotInput } from "../lib/types";

// A device can echo back `sysMonitor.params.center: ""` via GET (e.g. a
// legacy/default value from before this app ever set one explicitly), but
// "" isn't one of the documented center values and the device rejects it
// with a 400 if POSTed back verbatim. Every device response is sanitized
// through here on the way into `live`, so `live` and freshly-derived
// `draft` entries always agree — the alternative (stripping it only where
// it's about to be re-sent) would desync live vs. draft and reintroduce
// the false-"dirty" bug this same live/draft split was built to avoid.
//
// "asteroids" used to be a control of its own before it became one of the
// screensaver's effects. Firmware that predates that still reports it, and
// the device still accepts it on write as an alias — folding it in here
// gives the editor a form to show for it.
//
// claudeUsage reports its live readings (and whether they're `changing`)
// alongside its settings, but its form only holds the settings: the
// readings come from feeds, filled in on the Rust side. Left in, every
// claudeUsage screen would read as dirty the moment it was opened.
const CLAUDE_USAGE_LIVE = ["session", "week", "sessionResetsAt", "weekResetsAt", "changing"];

//
// analogClock reports `clockFaceHeld` (the clock face file the orb holds
// for the screen) among its params. It isn't a setting, so it moves out
// of them onto the slot, where clockFaceSync.ts reads it.
function sanitizeSlot(slot: ScreenSlot): ScreenSlot {
  if (slot.control === "analogClock" && "clockFaceHeld" in slot.params) {
    const { clockFaceHeld, ...params } = slot.params;
    return { ...slot, params, clockFaceHeld: typeof clockFaceHeld === "string" ? clockFaceHeld : null };
  }
  // picture reports `picturesMissing` the same way: not a setting either.
  if (slot.control === "picture" && "picturesMissing" in slot.params) {
    const { picturesMissing, ...params } = slot.params;
    const missing = Array.isArray(picturesMissing) ? picturesMissing.filter((h) => typeof h === "string") : [];
    return { ...slot, params, picturesMissing: missing };
  }
  // giphy reports the GIF it's showing (`gif`) the same way.
  if (slot.control === "giphy" && "gif" in slot.params) {
    const { gif, ...params } = slot.params;
    const g = gif as { id?: unknown; title?: unknown; term?: unknown } | null;
    const showing =
      g && typeof g.id === "string"
        ? {
            id: g.id,
            title: typeof g.title === "string" ? g.title : "",
            ...(typeof g.term === "string" ? { term: g.term } : {}),
          }
        : null;
    return { ...slot, params, gif: showing };
  }
  // makapix reports the artwork it's showing (`art`) the same way.
  if (slot.control === "makapix" && "art" in slot.params) {
    const { art, ...params } = slot.params;
    const a = art as Partial<Record<keyof MakapixArt, unknown>> | null;
    const showing: MakapixArt | null =
      a && typeof a.postId === "number" && typeof a.width === "number" && typeof a.height === "number"
        ? {
            postId: a.postId,
            width: a.width,
            height: a.height,
            ...(typeof a.owner === "string" ? { owner: a.owner } : {}),
            ...(typeof a.url === "string" ? { url: a.url } : {}),
          }
        : null;
    return { ...slot, params, art: showing };
  }
  if (slot.control === "asteroids") {
    return { ...slot, control: "screensaver", params: { effect: "asteroids" } };
  }
  if (slot.control === "claudeUsage") {
    const params = { ...slot.params };
    for (const key of CLAUDE_USAGE_LIVE) delete params[key];
    return { ...slot, params };
  }
  if (slot.control !== "sysMonitor" || slot.params.center !== "") {
    return slot;
  }
  const params = { ...slot.params };
  delete params.center;
  return { ...slot, params };
}

function toInput(slot: ScreenSlot): ScreenSlotInput {
  return { control: slot.control, params: slot.params };
}

// Rust's serde_json::Value::Object is a BTreeMap by default, so params
// round-tripped through a Tauri command come back with keys in alphabetical
// order regardless of the order the device (or a form) originally used.
// Plain JSON.stringify is key-order-sensitive, which made a screen with
// several params keys read as "dirty" immediately after connect even with
// no edits — compare by recursively sorting object keys instead.
export function stableStringify(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map(stableStringify).join(",")}]`;
  }
  if (value !== null && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) =>
      a.localeCompare(b),
    );
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableStringify(v)}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

function blankInput(): ScreenSlotInput {
  return { control: "blank", params: {} };
}

interface LayoutDraftState {
  /** Last known device state, per screen index — the source of truth. */
  live: Record<number, ScreenSlot>;
  /** In-progress, unsaved edits, per screen index. */
  draft: Record<number, ScreenSlotInput>;

  /**
   * Replaces `live` from a fresh GET/connect/apply response and resets
   * `draft` to match it. This is an explicit, user-triggered sync (connect,
   * refresh, a successful apply) — matching the device-is-source-of-truth
   * model rather than trying to merge in background.
   */
  syncFromDevice: (screens: ScreenSlot[]) => void;

  setDraftSlot: (screen: number, input: ScreenSlotInput) => void;

  /**
   * Like setDraftSlot, but for a draft changed from outside that screen's
   * own form (picking a feed in the rail, say). A form holds its fields in
   * local state from the moment it mounts, so it has to be told to start
   * over from the new draft — `draftRevision` is what ScreenEditor keys it
   * on to do that.
   */
  replaceDraftSlot: (screen: number, input: ScreenSlotInput) => void;
  draftRevision: Record<number, number>;

  /** Discards unsaved edits for one screen, reverting to live state. */
  resetDraftSlot: (screen: number) => void;

  /** Discards unsaved edits for every screen at once, reverting all drafts to live state. */
  discardAllDrafts: () => void;

  /**
   * Updates one screen's live (and draft) state from a single-screen
   * response — refresh_ticker and countdown_action both return just that
   * screen's slot, not the full 5-slot array syncFromDevice expects.
   * `keepDraft` leaves the draft as it is: edits made while the write that
   * answered was in flight (an Apply sending pictures can take a while).
   */
  patchLive: (slot: ScreenSlot, keepDraft?: boolean) => void;

  /**
   * Takes only what giphy and makapix screens are showing (`gif`, `art`)
   * from a fresh GET, for previews that follow the orb as it moves on. A
   * background read, not a sync: settings, drafts and every other screen
   * are left alone, and a screen whose control or settings no longer match
   * the read (changed since, here or on the orb) is skipped.
   */
  refreshShowing: (screens: ScreenSlot[]) => void;

  isDirty: (screen: number) => boolean;

  /**
   * Back to nothing known — for disconnecting (or losing) a device.
   * Without this, whatever the previous device's screens were stays sitting
   * here until a fresh `syncFromDevice` replaces it; a connect that never
   * gets that far (or one whose result this app intentionally discards, see
   * deviceStore.ts's `generation` guard) leaves it showing the old device's
   * screens as if they belonged to whatever's connected now.
   */
  clear: () => void;
}

export const useLayoutDraftStore = create<LayoutDraftState>((set, get) => ({
  live: {},
  draft: {},
  draftRevision: {},

  syncFromDevice: (screens) => {
    const live: Record<number, ScreenSlot> = {};
    const draft: Record<number, ScreenSlotInput> = {};
    for (let i = 0; i < SCREEN_COUNT; i++) {
      const found = screens.find((s) => s.screen === i);
      if (found) {
        const clean = sanitizeSlot(found);
        live[i] = clean;
        draft[i] = toInput(clean);
      } else {
        // Per the spec, an unconfigured screen reads back as control:
        // "blank" — GET /screens should always return all 5, but fall back
        // defensively if a screen index is ever missing from the response.
        const fallback = { screen: i, control: "blank", params: {}, updatedAt: 0 };
        live[i] = fallback;
        draft[i] = blankInput();
      }
    }
    set({ live, draft });
  },

  setDraftSlot: (screen, input) => {
    set((state) => ({ draft: { ...state.draft, [screen]: input } }));
  },

  replaceDraftSlot: (screen, input) => {
    set((state) => ({
      draft: { ...state.draft, [screen]: input },
      draftRevision: { ...state.draftRevision, [screen]: (state.draftRevision[screen] ?? 0) + 1 },
    }));
  },

  resetDraftSlot: (screen) => {
    const live = get().live[screen];
    if (!live) return;
    get().replaceDraftSlot(screen, toInput(live));
  },

  discardAllDrafts: () => {
    const { live } = get();
    const draft: Record<number, ScreenSlotInput> = {};
    const draftRevision = { ...get().draftRevision };
    for (const [screenStr, slot] of Object.entries(live)) {
      draft[Number(screenStr)] = toInput(slot);
      draftRevision[Number(screenStr)] = (draftRevision[Number(screenStr)] ?? 0) + 1;
    }
    set((state) => ({ draft: { ...state.draft, ...draft }, draftRevision }));
  },

  patchLive: (rawSlot, keepDraft = false) => {
    const slot = sanitizeSlot(rawSlot);
    set((state) => ({
      live: { ...state.live, [slot.screen]: slot },
      draft: keepDraft && state.draft[slot.screen] ? state.draft : { ...state.draft, [slot.screen]: toInput(slot) },
    }));
  },

  refreshShowing: (screens) => {
    set((state) => {
      let live: Record<number, ScreenSlot> | null = null;
      for (const raw of screens) {
        if (raw.control !== "giphy" && raw.control !== "makapix") continue;
        const fresh = sanitizeSlot(raw);
        const known = state.live[fresh.screen];
        if (!known || known.control !== fresh.control) continue;
        if (stableStringify(known.params) !== stableStringify(fresh.params)) continue;
        const key = fresh.control === "giphy" ? "gif" : "art";
        if (stableStringify(known[key] ?? null) === stableStringify(fresh[key] ?? null)) continue;
        live ??= { ...state.live };
        live[fresh.screen] = { ...known, [key]: fresh[key] ?? null };
      }
      return live ? { live } : {};
    });
  },

  isDirty: (screen) => {
    const { live, draft } = get();
    const l = live[screen];
    const d = draft[screen];
    if (!l || !d) return false;
    return l.control !== d.control || stableStringify(l.params) !== stableStringify(d.params);
  },

  clear: () => set({ live: {}, draft: {}, draftRevision: {} }),
}));
