import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type WheelEvent } from "react";
import { readPictureOriginal } from "../../lib/tauriCommands";
import type { LibraryPicture, PictureCrop } from "../../lib/types";
import { usePicturesStore } from "../../stores/picturesStore";

// The picture cropper: the original a picture was made from, under a round
// window the shape of the orb's screen. Drag to move it, scroll or use the
// slider to zoom. Zoomed all the way out the whole picture shows, black
// around it, as the orb will show it. Saving makes the picture again from
// the original (src-tauri/src/pictures), so cropping never loses quality.
//
// One cropper for the window, opened through the pictures store: by adding
// a single picture, or from a picture's details. Opened by adding one,
// cancelling takes it back out: it wasn't wanted as it was.

/** The stage, and the round window in the middle of it, in CSS pixels. */
const STAGE = 360;
const WINDOW = 280;
const INSET = (STAGE - WINDOW) / 2;

const MIME: Record<string, string> = {
  jpg: "image/jpeg",
  png: "image/png",
  gif: "image/gif",
  webp: "image/webp",
  bmp: "image/bmp",
};

export function PictureCropper() {
  const hash = usePicturesStore((s) => s.cropping);
  const picture = usePicturesStore((s) => s.pictures.find((p) => p.hash === s.cropping));
  const isNew = usePicturesStore((s) => s.croppingNew);
  const close = usePicturesStore((s) => s.closeCropper);
  if (!hash || !picture?.source) return null;
  return <Cropper key={hash} picture={picture} isNew={isNew} onClose={close} />;
}

/** The sides a crop can have: down to a tenth of the picture, up to all of it. */
function sideLimits(width: number, height: number) {
  const short = Math.min(width, height);
  return { min: Math.min(short, Math.max(4, short / 10)), max: Math.max(width, height) };
}

/**
 * Keeps the picture where it can be: filling the window while it's bigger
 * than the window, and inside the window once it's smaller (no black where
 * picture could be).
 */
function clampCrop(crop: PictureCrop, width: number, height: number): PictureCrop {
  const { min, max } = sideLimits(width, height);
  const side = Math.min(max, Math.max(min, crop.side));
  const clamp = (v: number, size: number) => Math.min(Math.max(v, Math.min(0, size - side)), Math.max(0, size - side));
  return { x: clamp(crop.x, width), y: clamp(crop.y, height), side };
}

/** Zooms to `side`, keeping the point at `fx`, `fy` (0-1 across the window) where it is. */
function zoomTo(crop: PictureCrop, side: number, fx = 0.5, fy = 0.5): PictureCrop {
  return { x: crop.x + (crop.side - side) * fx, y: crop.y + (crop.side - side) * fy, side };
}

function Cropper({ picture, isNew, onClose }: { picture: LibraryPicture; isNew: boolean; onClose: () => void }) {
  const source = picture.source!;
  const { width, height } = source;
  const recrop = usePicturesStore((s) => s.recrop);
  const discardNew = usePicturesStore((s) => s.discardNew);
  const [url, setUrl] = useState<string | null>(null);
  const [crop, setCrop] = useState<PictureCrop>(() => clampCrop(source.crop, width, height));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const drag = useRef<{ id: number; x: number; y: number } | null>(null);
  const stage = useRef<HTMLDivElement>(null);
  const saveButton = useRef<HTMLButtonElement>(null);
  const { min, max } = sideLimits(width, height);

  useEffect(() => {
    let made: string | null = null;
    let gone = false;
    readPictureOriginal(picture.hash)
      .then((bytes) => {
        if (gone) return;
        const ext = source.file.slice(source.file.lastIndexOf(".") + 1);
        made = URL.createObjectURL(new Blob([bytes], { type: MIME[ext] ?? "" }));
        setUrl(made);
      })
      .catch((err) => !gone && setError(String(err)));
    return () => {
      gone = true;
      if (made) URL.revokeObjectURL(made);
    };
  }, [picture.hash, source.file]);

  useEffect(() => saveButton.current?.focus(), []);

  const set = (next: PictureCrop) => setCrop(clampCrop(next, width, height));
  const scale = WINDOW / crop.side; // CSS pixels per picture pixel
  // The slider runs on a log scale, so each step zooms by the same factor.
  const zoom = Math.log(max / crop.side) / Math.log(max / min || 2);
  const middle = { x: (width - Math.min(width, height)) / 2, y: (height - Math.min(width, height)) / 2, side: Math.min(width, height) };
  const whole = { x: (width - max) / 2, y: (height - max) / 2, side: max };
  const same = (a: PictureCrop, b: PictureCrop) =>
    Math.abs(a.x - b.x) < 0.5 && Math.abs(a.y - b.y) < 0.5 && Math.abs(a.side - b.side) < 0.5;
  const changed = !same(crop, source.crop);

  /** Closes without saving; a picture just added goes back out. */
  async function cancel() {
    if (saving) return;
    if (isNew) {
      try {
        await discardNew(picture.hash);
      } catch (err) {
        setError(String(err));
        return;
      }
    }
    onClose();
  }

  async function save() {
    if (!changed) return onClose();
    setSaving(true);
    setError(null);
    try {
      // Whole pixels: the same crop always makes the same file.
      await recrop(picture.hash, { x: Math.round(crop.x), y: Math.round(crop.y), side: Math.max(1, Math.round(crop.side)) });
      onClose();
    } catch (err) {
      setError(String(err));
      setSaving(false);
    }
  }

  function onPointerDown(e: PointerEvent<HTMLDivElement>) {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
  }
  function onPointerMove(e: PointerEvent<HTMLDivElement>) {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    set({ ...crop, x: crop.x - (e.clientX - d.x) / scale, y: crop.y - (e.clientY - d.y) / scale });
    drag.current = { ...d, x: e.clientX, y: e.clientY };
  }
  function onPointerUp(e: PointerEvent<HTMLDivElement>) {
    if (drag.current?.id === e.pointerId) drag.current = null;
  }
  function onWheel(e: WheelEvent<HTMLDivElement>) {
    const box = stage.current?.getBoundingClientRect();
    if (!box) return;
    const fx = (e.clientX - box.left - INSET) / WINDOW;
    const fy = (e.clientY - box.top - INSET) / WINDOW;
    set(zoomTo(crop, crop.side * Math.exp(e.deltaY * 0.0015), fx, fy));
  }
  function onKeyDown(e: KeyboardEvent) {
    if (saving) return;
    const step = (e.shiftKey ? 20 : 4) / scale;
    const moves: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    };
    if (e.key === "Escape") {
      e.preventDefault();
      void cancel();
    } else if (moves[e.key] && e.target === stage.current) {
      e.preventDefault();
      set({ ...crop, x: crop.x + moves[e.key][0], y: crop.y + moves[e.key][1] });
    } else if ((e.key === "+" || e.key === "=" || e.key === "-") && e.target === stage.current) {
      e.preventDefault();
      set(zoomTo(crop, crop.side * (e.key === "-" ? 1.1 : 1 / 1.1)));
    }
  }

  return (
    <>
      <div className="cropper-scrim" onClick={() => void cancel()} aria-hidden="true" />
      <div className="cropper" role="dialog" aria-modal="true" aria-label={`Crop ${picture.name}`} onKeyDown={onKeyDown}>
        <div className="profiles-drawer-header">
          <h2>Crop {picture.name}</h2>
          <button type="button" className="profiles-drawer-close" aria-label="Cancel" disabled={saving} onClick={() => void cancel()}>
            &#10005;
          </button>
        </div>

        <div
          ref={stage}
          className="cropper-stage"
          style={{ width: STAGE, height: STAGE }}
          tabIndex={0}
          aria-label="Picture position. Drag or use the arrow keys to move it; scroll or use + and - to zoom."
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onWheel={onWheel}
        >
          {url && (
            <img
              className="cropper-image"
              src={url}
              alt=""
              draggable={false}
              style={{
                width: width * scale,
                height: height * scale,
                transform: `translate(${INSET - crop.x * scale}px, ${INSET - crop.y * scale}px)`,
              }}
            />
          )}
          <div className="cropper-window" style={{ inset: INSET }} aria-hidden="true" />
          {!url && !error && <p className="cropper-loading">Loading…</p>}
        </div>

        <label className="field cropper-zoom">
          Zoom
          <input
            type="range"
            min={0}
            max={1}
            step={0.001}
            value={zoom}
            disabled={saving}
            onChange={(e) => set(zoomTo(crop, max * Math.pow(min / max, Number(e.target.value))))}
          />
        </label>
        <div className="button-row">
          <button type="button" disabled={saving || same(crop, middle)} onClick={() => set(middle)}>
            Fill
          </button>
          <button type="button" disabled={saving || same(crop, whole) || width === height} onClick={() => set(whole)}>
            Whole picture
          </button>
        </div>
        <p className="field-hint">
          The orb shows what's in the circle. {picture.frames > 1 ? "Every frame of the animation is cropped the same way." : ""}
        </p>
        {error && <p className="field-error">{error}</p>}
        <div className="button-row cropper-actions">
          <button type="button" disabled={saving} onClick={() => void cancel()}>
            {isNew ? "Don't add" : "Cancel"}
          </button>
          <button ref={saveButton} type="button" className="clock-face-save" disabled={saving || !url} onClick={() => void save()}>
            {saving ? "Saving…" : isNew ? "Add picture" : "Save crop"}
          </button>
        </div>
      </div>
    </>
  );
}
