import { listOrbPictures, uploadPicture } from "./tauriCommands";
import { describeOrbitError, type BulkScreenSlotInput, type OrbitError, type ScreenSlot, type ScreenSlotInput } from "./types";
import { loadedPictures } from "../stores/picturesStore";
import { useDeviceStore } from "../stores/deviceStore";
import { useLayoutDraftStore } from "../stores/layoutDraftStore";
import { useToastStore } from "../stores/toastStore";

// Getting pictures onto the orb. A picture screen lists its pictures by
// hash; the files go separately, to the orb's picture store (PUT
// /pictures/{hash}), shared by every screen. Uploads are slow (the orb
// writes its flash at ~40-50 KB/s and answers nothing else meanwhile), so
// they go one at a time, before the screen write that lists them
// (orbit-station's docs/pictures.md).
//
// A picture is known to be held if a screen lists it and doesn't report it
// missing, or if this app sent it (or saw it in GET /pictures) since
// connecting. For anything else the orb is asked (GET /pictures, under a
// second); re-sending one it already has would cost the whole transfer for
// nothing (~7 s for a big GIF; it answers `stored: false`). Firmware from
// before that list was quick could restart doing it, so if asking fails
// the pictures are just sent.

const PROGRESS_TOAST = "pictures-send";

/** The pictures a screen's settings list. */
export function listedPictures(params: Record<string, unknown>): string[] {
  return Array.isArray(params.pictures) ? params.pictures.filter((h): h is string => typeof h === "string") : [];
}

/**
 * Whether a picture screen lists pictures the orb doesn't hold (a reflashed
 * or wiped board, or one that cleared them for room): Apply has to send
 * them, even with no settings changed.
 */
export function picturesMissing(live: ScreenSlot | undefined, draft: ScreenSlotInput | undefined): boolean {
  if (!live?.picturesMissing?.length || !draft || draft.control !== "picture") return false;
  const missing = live.picturesMissing;
  return listedPictures(draft.params).some((h) => missing.includes(h));
}

// Pictures sent to (or found on) the orb since connecting, by host. The orb
// can later drop one no screen lists to make room; a screen reporting it
// missing takes it back out (see heldNow).
const sentTo = new Map<string, Set<string>>();

function sentSet(): Set<string> {
  const host = useDeviceStore.getState().host ?? "";
  let set = sentTo.get(host);
  if (!set) sentTo.set(host, (set = new Set()));
  return set;
}

/** The pictures the orb is known to hold, from its screens and what was sent. */
function heldNow(live: Record<number, ScreenSlot>): Set<string> {
  const held = new Set<string>();
  const missing = new Set<string>();
  for (const slot of Object.values(live)) {
    if (slot.control !== "picture") continue;
    const slotMissing = slot.picturesMissing ?? [];
    slotMissing.forEach((h) => missing.add(h));
    for (const h of listedPictures(slot.params)) if (!slotMissing.includes(h)) held.add(h);
  }
  const sent = sentSet();
  for (const h of missing) sent.delete(h);
  for (const h of sent) if (!missing.has(h)) held.add(h);
  return held;
}

/**
 * Sends the pictures `slots` list that the orb may not hold, before those
 * slots are written. Shows its progress in a toast, since a big GIF takes
 * ~20 s. Pictures this app doesn't have are left for the orb to report
 * missing (see missingAfterApply). Throws a plain message naming the picture.
 */
export async function sendPictures(slots: BulkScreenSlotInput[]): Promise<number> {
  const wanted = [...new Set(slots.filter((s) => s.control === "picture").flatMap((s) => listedPictures(s.params)))];
  // Firmware without a picture store has nowhere to put one.
  if (wanted.length === 0 || !useDeviceStore.getState().capabilities?.pictures) return 0;

  const held = heldNow(useLayoutDraftStore.getState().live);
  const sent = sentSet();
  if (wanted.some((h) => !held.has(h))) {
    try {
      for (const p of (await listOrbPictures()).pictures) {
        held.add(p.hash);
        sent.add(p.hash);
      }
    } catch {
      // Send them all; the orb drops copies it has.
    }
  }
  const library = await loadedPictures();
  const toSend = wanted.filter((h) => !held.has(h)).flatMap((h) => library.filter((p) => p.hash === h));
  if (toSend.length === 0) return 0;

  const toasts = useToastStore.getState();
  try {
    for (const [i, picture] of toSend.entries()) {
      toasts.show({
        key: PROGRESS_TOAST,
        tone: "ok",
        title: toSend.length === 1 ? "Sending a picture to the orb" : `Sending pictures to the orb: ${i + 1} of ${toSend.length}`,
        detail: `${picture.name}. The orb pauses everything else until it's stored.`,
      });
      try {
        await uploadPicture(picture.hash);
        sent.add(picture.hash);
      } catch (err) {
        const e = err as OrbitError;
        const why =
          e?.kind === "DeviceRejected" && e.message.status === 507
            ? "the orb is out of room. Take some pictures off its screens and apply that first, or use fewer or smaller ones."
            : describeOrbitError(err);
        throw `Couldn't send the picture '${picture.name}': ${why}`;
      }
    }
  } finally {
    toasts.dismiss(PROGRESS_TOAST);
  }
  return toSend.length;
}

/**
 * The pictures the applied screens report the orb doesn't hold: ones this
 * app couldn't send (added on another computer, or deleted here), which the
 * orb skips.
 */
export function missingAfterApply(applied: ScreenSlot[]): string[] {
  const missing = new Set<string>();
  for (const slot of applied) {
    if (slot.control !== "picture") continue;
    const reported = slot.params.picturesMissing;
    if (Array.isArray(reported)) reported.forEach((h) => typeof h === "string" && missing.add(h));
  }
  return [...missing];
}

/** The warning for pictures the orb skips, or null if there are none. */
export function unavailableWarning(unavailable: string[]): { title: string; detail: string } | null {
  if (unavailable.length === 0) return null;
  const one = unavailable.length === 1;
  return {
    title: one ? "A picture wasn't sent" : `${unavailable.length} pictures weren't sent`,
    detail: `${one ? "It isn't" : "They aren't"} in this app's picture library, so the orb skips ${one ? "it" : "them"}. Add ${one ? "it" : "them"} here again to send ${one ? "it" : "them"}.`,
  };
}
