import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { builtTransitions, controlBuilt } from "../../lib/capabilities";
import { drawingFor } from "../../lib/clockFaceRenderer";
import { PICTURE_MAX_COUNT } from "../../lib/controlSchemas";
import { drawingParams, readDrawing, sameDrawing } from "../../lib/drawing";
import { describeProfileError, type LibraryPicture } from "../../lib/types";
import { HangOn, onAny, placement, Where, type Placement } from "../spaces/placement";
import { useClockFacesStore, type ClockFace } from "../../stores/clockFacesStore";
import { useDeviceStore } from "../../stores/deviceStore";
import { useDrawingLibrary, useDrawingsStore, type LibraryDrawing } from "../../stores/drawingsStore";
import { useLayoutDraftStore } from "../../stores/layoutDraftStore";
import { usePictureLibrary, usePicturesStore } from "../../stores/picturesStore";
import { ClockFaceView, thumbnailTime } from "../clockfaces/ClockFaceLayer";
import { DrawingView } from "../drawings/DrawingView";
import { addPictureFiles, PICTURE_ACCEPT, useFileDrop } from "../pictures/addPictureFiles";
import { PictureThumb } from "../pictures/PictureThumb";

type Collection = "pictures" | "drawings" | "faces";

interface LibrarySpaceProps {
  /** Shows one screen on the wall: where a work goes after it's hung. */
  onShowScreen: (screen: number) => void;
}

// The Library: everything made in the app for the screens to show, one
// collection at a time (pictures, drawings, clock faces; each only on
// firmware that can show it). The works stand in a grid, each labelled with
// the screens it's on; the one picked has its details in the panel beside
// them, where it's renamed, edited, deleted, or hung on a screen.
export function LibrarySpace({ onShowScreen }: LibrarySpaceProps) {
  usePictureLibrary();
  useDrawingLibrary();
  const picturesSupported = useDeviceStore((s) => controlBuilt(s.capabilities, "picture"));
  const drawingsSupported = useDeviceStore((s) => controlBuilt(s.capabilities, "custom"));
  const facesSupported = useDeviceStore((s) => !!s.capabilities?.clockFaces);
  const pictures = usePicturesStore((s) => s.pictures);
  const drawings = useDrawingsStore((s) => s.drawings);
  const faces = useClockFacesStore((s) => s.faces);

  const collections = (
    [
      { id: "pictures", label: "Pictures", count: pictures.length, on: picturesSupported },
      { id: "drawings", label: "Drawings", count: drawings.length, on: drawingsSupported },
      { id: "faces", label: "Clock faces", count: faces.length, on: facesSupported },
    ] as const
  ).filter((c) => c.on);

  const [chosen, setChosen] = useState<Collection>("pictures");
  const collection = collections.some((c) => c.id === chosen) ? chosen : collections[0]?.id;

  if (!collection) {
    return (
      <div className="space-page library-space">
        <h2 className="space-heading">Library</h2>
        <p className="field-hint">
          This orb's firmware can't show pictures, drawings or clock faces, so there's nothing to keep here.
        </p>
      </div>
    );
  }

  return (
    <div className="library-space">
      <div className="library-bar">
        <h2 className="space-heading">Library</h2>
        <div className="library-tabs" role="tablist" aria-label="Collections">
          {collections.map((c) => (
            <button
              key={c.id}
              type="button"
              role="tab"
              id={`library-tab-${c.id}`}
              aria-selected={c.id === collection}
              aria-controls="library-collection"
              className="library-tab"
              onClick={() => setChosen(c.id)}
            >
              {c.label}
              <span className="library-tab-count mono-num">{c.count}</span>
            </button>
          ))}
        </div>
      </div>
      <div id="library-collection" role="tabpanel" aria-labelledby={`library-tab-${collection}`} className="library-body">
        {collection === "pictures" && <PictureCollection onShowScreen={onShowScreen} />}
        {collection === "drawings" && <DrawingCollection onShowScreen={onShowScreen} />}
        {collection === "faces" && <FaceCollection onShowScreen={onShowScreen} />}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------- shared -- */

interface Work {
  id: string;
  name: string;
  thumb: ReactNode;
  placed: Placement;
}

/** The grid of works in a collection, with the slot that adds a new one last. */
function Rack({
  label,
  works,
  selected,
  onSelect,
  newSlot,
  empty,
}: {
  label: string;
  works: Work[];
  selected: string | null;
  onSelect: (id: string) => void;
  newSlot: ReactNode;
  empty: string;
}) {
  return (
    <div className="library-rack-wrap">
      {works.length === 0 && <p className="field-hint library-empty">{empty}</p>}
      <div className="library-rack" role="listbox" aria-label={label}>
        {works.map((w) => (
          <button
            key={w.id}
            type="button"
            role="option"
            aria-selected={selected === w.id}
            className="library-work"
            onClick={() => {
              onSelect(w.id);
              // Stacked (a narrow window), the details are under the grid:
              // bring them into view so picking a work visibly does something.
              requestAnimationFrame(() => {
                const detail = document.querySelector<HTMLElement>(".library-detail");
                if (detail && detail.getBoundingClientRect().top > window.innerHeight - 120) {
                  detail.scrollIntoView({ block: "start", behavior: "smooth" });
                }
              });
            }}
          >
            <span className="library-work-disc">{w.thumb}</span>
            <span className="library-work-label">
              <span className="library-work-name">{w.name}</span>
              <Where placed={w.placed} />
            </span>
          </button>
        ))}
        {newSlot}
      </div>
    </div>
  );
}

function NewWork({ label, onClick, disabled }: { label: string; onClick: () => void; disabled?: boolean }) {
  return (
    <button type="button" className="library-work library-work-new" onClick={onClick} disabled={disabled}>
      <span className="library-work-disc" aria-hidden="true">
        <svg viewBox="0 0 24 24">
          <path d="M12 5v14M5 12h14" />
        </svg>
      </span>
      <span className="library-work-label">
        <span className="library-work-name">{label}</span>
      </span>
    </button>
  );
}

/** Keeps the selection on a work that exists, falling back to the first. */
function useSelection(ids: string[]) {
  const [selected, setSelected] = useState<string | null>(ids[0] ?? null);
  const current = selected && ids.includes(selected) ? selected : (ids[0] ?? null);
  return [current, setSelected] as const;
}

/** A name field that saves on Enter or leaving it, and puts the old name back on Escape. */
function NameField({ name, onRename }: { name: string; onRename: (name: string) => Promise<void> }) {
  const [value, setValue] = useState(name);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => setValue(name), [name]);

  async function save() {
    const trimmed = value.trim();
    if (!trimmed || trimmed === name) {
      setValue(name);
      return;
    }
    try {
      await onRename(trimmed);
      setError(null);
    } catch (err) {
      setError(describeProfileError(err));
      setValue(name);
    }
  }

  return (
    <>
      <label className="field">
        Name
        <input
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onBlur={() => void save()}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.currentTarget.blur();
            if (e.key === "Escape") setValue(name);
          }}
        />
      </label>
      {error && <p className="field-error">{error}</p>}
    </>
  );
}

/** Delete, with a second step that waits a beat so a double click isn't a decision. */
function DeleteButton({ warning, onDelete }: { warning: string; onDelete: () => Promise<void> }) {
  const [confirming, setConfirming] = useState(false);
  const [armed, setArmed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const confirmRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!confirming) return;
    confirmRef.current?.scrollIntoView({ block: "nearest" });
    setArmed(false);
    const timer = setTimeout(() => setArmed(true), 400);
    return () => clearTimeout(timer);
  }, [confirming]);

  if (!confirming) {
    return (
      <button type="button" className="library-delete" onClick={() => setConfirming(true)}>
        Delete…
      </button>
    );
  }
  return (
    <div className="library-confirm" ref={confirmRef}>
      <p className="field-hint">{warning}</p>
      <div className="button-row">
        <button
          type="button"
          className="destructive"
          disabled={!armed}
          onClick={() =>
            void onDelete().catch((err) => {
              setError(describeProfileError(err));
              setConfirming(false);
            })
          }
        >
          Delete from the app
        </button>
        <button type="button" onClick={() => setConfirming(false)}>
          Keep it
        </button>
      </div>
      {error && <p className="field-error">{error}</p>}
    </div>
  );
}

function Detail({ preview, children }: { preview: ReactNode; children: ReactNode }) {
  return (
    <aside className="library-detail" aria-label="Details">
      <div className="library-detail-preview">{preview}</div>
      {children}
    </aside>
  );
}

/* ----------------------------------------------------------- pictures -- */

const FORMAT_LABELS: Record<LibraryPicture["format"], string> = { jpeg: "JPEG", png: "PNG", gif: "GIF" };

function describePicture(picture: LibraryPicture): string {
  const size =
    picture.bytes < 1024 * 1024
      ? `${Math.max(1, Math.round(picture.bytes / 1024))} KB`
      : `${(picture.bytes / 1048576).toFixed(1)} MB`;
  const frames = picture.frames > 1 ? `, ${picture.frames} frames` : "";
  return `${FORMAT_LABELS[picture.format]}, ${size}${frames}`;
}

function PictureCollection({ onShowScreen }: { onShowScreen: (screen: number) => void }) {
  const pictures = usePicturesStore((s) => s.pictures);
  const importing = usePicturesStore((s) => s.importing);
  const rename = usePicturesStore((s) => s.rename);
  const remove = usePicturesStore((s) => s.remove);
  const openCropper = usePicturesStore((s) => s.openCropper);
  const draft = useLayoutDraftStore((s) => s.draft);
  const live = useLayoutDraftStore((s) => s.live);
  const replaceDraftSlot = useLayoutDraftStore((s) => s.replaceDraftSlot);
  const capabilities = useDeviceStore((s) => s.capabilities);
  const fileInput = useRef<HTMLInputElement>(null);
  const [selected, setSelected] = useSelection(pictures.map((p) => p.hash));
  const { dragging, dropProps } = useFileDrop((files) => void addPictureFiles(files));

  const placed = (hash: string) =>
    placement(draft, live, (slot) => slot.control === "picture" && Array.isArray(slot.params.pictures) && slot.params.pictures.includes(hash));

  function hang(hash: string, screen: number) {
    const slot = draft[screen];
    const listed = slot?.control === "picture" && Array.isArray(slot.params.pictures) ? (slot.params.pictures as string[]) : null;
    if (listed) {
      if (!listed.includes(hash) && listed.length < PICTURE_MAX_COUNT) {
        replaceDraftSlot(screen, { control: "picture", params: { ...slot.params, pictures: [...listed, hash] } });
      }
    } else {
      // Every param, as the picture form sends them: the orb reports all of
      // them back, and one left out would leave the screen looking unapplied.
      replaceDraftSlot(screen, {
        control: "picture",
        params: { pictures: [hash], seconds: 30, order: "list", transition: builtTransitions(capabilities)[0] },
      });
    }
    onShowScreen(screen);
  }

  const picture = pictures.find((p) => p.hash === selected) ?? null;
  const works: Work[] = pictures.map((p) => ({
    id: p.hash,
    name: p.name,
    thumb: <PictureThumb hash={p.hash} />,
    placed: placed(p.hash),
  }));

  return (
    <div className={`library-collection${dragging ? " picture-drop-active" : ""}`} {...dropProps}>
      <Rack
        label="Pictures"
        works={works}
        selected={selected}
        onSelect={setSelected}
        empty="No pictures yet. Drop photos or GIFs anywhere here, or add files (JPEG, PNG, GIF, WebP or BMP): each is made into the round picture the orb shows, and animated GIFs play."
        newSlot={
          <NewWork
            label={importing > 0 ? `Adding ${importing}…` : "Add pictures"}
            disabled={importing > 0}
            onClick={() => fileInput.current?.click()}
          />
        }
      />
      <input
        ref={fileInput}
        type="file"
        accept={PICTURE_ACCEPT}
        multiple
        hidden
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = "";
          if (files.length) void addPictureFiles(files);
        }}
      />
      {picture && (
        <Detail key={picture.hash} preview={<PictureThumb hash={picture.hash} />}>
          <NameField name={picture.name} onRename={(name) => rename(picture.hash, name)} />
          <p className="library-facts">
            <span>{describePicture(picture)}</span>
            <Where placed={placed(picture.hash)} />
          </p>
          <HangOn placed={placed(picture.hash)} what={picture.name} control="picture" onHang={(n) => hang(picture.hash, n)} />
          <div className="library-crop">
            <button
              type="button"
              disabled={!picture.source}
              title={picture.source ? undefined : "Added before the app kept the files pictures are made from"}
              onClick={() => openCropper(picture.hash)}
            >
              Crop…
            </button>
            {!picture.source && (
              <p className="field-hint">To crop it, add the file again: it keeps its name and place.</p>
            )}
          </div>
          <DeleteButton
            warning={
              onAny(placed(picture.hash)).length > 0
                ? "Screens showing it keep it while the orb has the file, but this app can't send it again."
                : "The orb keeps its copy until it needs the room."
            }
            onDelete={() => remove(picture.hash)}
          />
        </Detail>
      )}
    </div>
  );
}

/* ----------------------------------------------------------- drawings -- */

function DrawingCollection({ onShowScreen }: { onShowScreen: (screen: number) => void }) {
  const drawings = useDrawingsStore((s) => s.drawings);
  const openEditor = useDrawingsStore((s) => s.openEditor);
  const rename = useDrawingsStore((s) => s.rename);
  const remove = useDrawingsStore((s) => s.remove);
  const draft = useLayoutDraftStore((s) => s.draft);
  const live = useLayoutDraftStore((s) => s.live);
  const replaceDraftSlot = useLayoutDraftStore((s) => s.replaceDraftSlot);
  const [selected, setSelected] = useSelection(drawings.map((d) => d.id));

  const placed = (d: LibraryDrawing) =>
    placement(draft, live, (slot) => slot.control === "custom" && sameDrawing(readDrawing(slot.params), d.drawing));

  const drawing = drawings.find((d) => d.id === selected) ?? null;
  const works: Work[] = drawings.map((d) => ({
    id: d.id,
    name: d.name,
    thumb: <DrawingView drawing={d.drawing} />,
    placed: placed(d),
  }));

  return (
    <div className="library-collection">
      <Rack
        label="Drawings"
        works={works}
        selected={selected}
        onSelect={setSelected}
        empty="No drawings yet. Draw text and shapes the orb draws itself, for any Custom screen."
        newSlot={<NewWork label="New drawing" onClick={() => openEditor(null)} />}
      />
      {drawing && (
        <Detail key={drawing.id} preview={<DrawingView drawing={drawing.drawing} />}>
          <NameField name={drawing.name} onRename={async (name) => void (await rename(drawing.id, name))} />
          <p className="library-facts">
            <span>{drawing.drawing.shapes.length === 1 ? "1 shape" : `${drawing.drawing.shapes.length} shapes`}</span>
            <Where placed={placed(drawing)} />
          </p>
          <HangOn
            placed={placed(drawing)}
            what={drawing.name}
            control="custom"
            onHang={(n) => {
              if (!onAny(placed(drawing)).includes(n)) {
                replaceDraftSlot(n, { control: "custom", params: drawingParams(drawing.drawing) });
              }
              onShowScreen(n);
            }}
          />
          <p className="field-hint">A screen gets its own copy: changing the drawing here doesn't change a screen.</p>
          <div className="library-actions">
            <button type="button" onClick={() => openEditor(drawing.id)}>
              Edit drawing
            </button>
            <DeleteButton
              warning={`Delete '${drawing.name}'? Screens showing it keep their own copy. Can't be undone.`}
              onDelete={() => remove(drawing.id)}
            />
          </div>
        </Detail>
      )}
    </div>
  );
}

/* --------------------------------------------------------- clock faces -- */

function FaceCollection({ onShowScreen }: { onShowScreen: (screen: number) => void }) {
  const faces = useClockFacesStore((s) => s.faces);
  const hashes = useClockFacesStore((s) => s.hashes);
  const openEditor = useClockFacesStore((s) => s.openEditor);
  const update = useClockFacesStore((s) => s.update);
  const remove = useClockFacesStore((s) => s.remove);
  const builtIn = useDeviceStore((s) => s.capabilities?.clockFaces?.builtIn ?? []);
  const draft = useLayoutDraftStore((s) => s.draft);
  const live = useLayoutDraftStore((s) => s.live);
  const replaceDraftSlot = useLayoutDraftStore((s) => s.replaceDraftSlot);
  const time = useMemo(thumbnailTime, []);
  const [selected, setSelected] = useSelection(faces.map((f) => f.id));

  const placed = (f: ClockFace) =>
    placement(draft, live, (slot) => slot.control === "analogClock" && slot.params.clockFaceId === f.id);

  function hang(face: ClockFace, screen: number) {
    const slot = draft[screen];
    // A clock keeps its own settings (second hand, time zones); anything
    // else becomes a clock with this face, and the clock's form fills in
    // the rest when the screen opens.
    const base = slot?.control === "analogClock" ? slot.params : { clockFace: builtIn[0] ?? "classic" };
    replaceDraftSlot(screen, {
      control: "analogClock",
      params: { ...base, clockFaceId: face.id, clockFaceHash: hashes[face.id] ?? "" },
    });
    onShowScreen(screen);
  }

  const face = faces.find((f) => f.id === selected) ?? null;
  const works: Work[] = faces.map((f) => ({
    id: f.id,
    name: f.name,
    thumb: <ClockFaceView drawing={drawingFor(f.recipe)} now={time} />,
    placed: placed(f),
  }));

  return (
    <div className="library-collection">
      <Rack
        label="Clock faces"
        works={works}
        selected={selected}
        onSelect={setSelected}
        empty="No clock faces yet. Design a dial and hands, with a photo behind if you like, for any Analog Clock screen."
        newSlot={<NewWork label="New clock face" onClick={() => openEditor(null)} />}
      />
      {face && (
        <Detail key={face.id} preview={<ClockFaceView drawing={drawingFor(face.recipe)} now={time} />}>
          <NameField
            name={face.name}
            onRename={async (name) => void (await update(face.id, name, face.recipe))}
          />
          <p className="library-facts">
            <Where placed={placed(face)} />
          </p>
          <HangOn placed={placed(face)} what={face.name} control="analogClock" onHang={(n) => hang(face, n)} />
          <p className="field-hint">Screens show it as it was last saved here; Apply layout sends the new file.</p>
          <div className="library-actions">
            <button type="button" onClick={() => openEditor(face.id)}>
              Edit clock face
            </button>
            <DeleteButton
              warning={`Delete '${face.name}'? Screens showing it keep it until you pick another. Can't be undone.`}
              onDelete={() => remove(face.id)}
            />
          </div>
        </Detail>
      )}
    </div>
  );
}
