import { listOrbPictures, uploadPicture } from "./tauriCommands";
import {
  describeOrbitError,
  type BulkScreenSlotInput,
  type LibraryPicture,
  type OrbPictures,
  type OrbitError,
  type ScreenSlot,
  type ScreenSlotInput,
} from "./types";
import { loadedPictures } from "../stores/picturesStore";
import { useDeviceStore } from "../stores/deviceStore";
import { useToastStore } from "../stores/toastStore";

// Getting pictures onto the orb. A picture screen lists its pictures by
// hash; the files go separately, to the orb's picture store (PUT
// /pictures/{hash}), shared by every screen. Uploads are slow (the orb
// writes its flash at ~40-50 KB/s and answers nothing else meanwhile), so
// they go one at a time, before the screen write that lists them
// (orbit-station's docs/pictures.md).
//
// The orb is asked which pictures it holds every time (GET /pictures, about
// 40 ms on current firmware): its store can change behind this app's back
// (its page's Clear cache, room made for an upload, a reflash), so nothing
// is assumed from earlier. Re-sending one it already has would cost the
// whole transfer for nothing (~7 s for a big GIF; it answers
// `stored: false`). Firmware from before that list was quick could restart
// doing it, so if asking fails the pictures are just sent.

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

/** "640 KB", "1.9 MB". */
export function formatBytes(bytes: number): string {
  return bytes < 1048576 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1048576).toFixed(1)} MB`;
}

export interface PictureRoom {
  /** What sending the pictures the orb lacks takes. */
  need: number;
  /** What the orb can take. */
  room: number;
  fits: boolean;
}

/**
 * Whether the pictures `wanted` fit on the orb. Its `roomBytes` counts the
 * pictures no screen lists as room it can free, but any of those `wanted`
 * are about to be listed, so they're not. Close, not exact: the orb checks
 * each upload against its flash as it comes.
 */
export function pictureRoom(orb: OrbPictures, wanted: string[], library: LibraryPicture[]): PictureRoom {
  const onOrb = new Map(orb.pictures.map((p) => [p.hash, p]));
  const sizes = new Map(library.map((p) => [p.hash, p.bytes]));
  let need = 0;
  let kept = 0;
  for (const hash of new Set(wanted)) {
    const held = onOrb.get(hash);
    if (!held) need += sizes.get(hash) ?? 0;
    else if (!held.inUse) kept += held.bytes;
  }
  const room = Math.max(0, orb.roomBytes - kept);
  return { need, room, fits: need <= room };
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

  const held = new Set<string>();
  let orb: OrbPictures | null = null;
  try {
    orb = await listOrbPictures();
    for (const p of orb.pictures) held.add(p.hash);
  } catch {
    // Send them all; the orb drops copies it has.
  }
  const library = await loadedPictures();
  // Stop before sending any, rather than part way through.
  const room = orb && pictureRoom(orb, wanted, library);
  if (room && !room.fits) {
    throw `The orb doesn't have room for these pictures: they need about ${formatBytes(room.need)} and it has room for ${formatBytes(room.room)}. Take some pictures off its screens, or use fewer or smaller ones.`;
  }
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

/**
 * The warning for pictures the applied screens report the orb doesn't hold,
 * or null if there are none. Most are ones this app doesn't have; one it
 * does have was lost after it was sent (the store changed meanwhile), and
 * applying again sends it.
 */
export async function unavailableWarning(applied: ScreenSlot[]): Promise<{ title: string; detail: string } | null> {
  const missing = missingAfterApply(applied);
  if (missing.length === 0) return null;
  const library = new Set((await loadedPictures()).map((p) => p.hash));
  const notHere = missing.filter((h) => !library.has(h));
  if (notHere.length === 0) {
    const one = missing.length === 1;
    return {
      title: one ? "A picture didn't reach the orb" : `${missing.length} pictures didn't reach the orb`,
      detail: `The orb doesn't hold ${one ? "it" : "them"} after all. Apply again to send ${one ? "it" : "them"}.`,
    };
  }
  const one = notHere.length === 1;
  return {
    title: one ? "A picture wasn't sent" : `${notHere.length} pictures weren't sent`,
    detail: `${one ? "It isn't" : "They aren't"} in this app's picture library, so the orb skips ${one ? "it" : "them"}. Add ${one ? "it" : "them"} here again to send ${one ? "it" : "them"}.`,
  };
}
