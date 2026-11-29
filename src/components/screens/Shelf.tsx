import { useMemo, useRef } from "react";
import { drawingParams, readDrawing, sameDrawing } from "../../lib/drawing";
import { drawingFor } from "../../lib/clockFaceRenderer";
import { boundFeed } from "../../lib/feedBindings";
import { PICTURE_HASH, PICTURE_MAX_COUNT } from "../../lib/controlSchemas";
import type { ControlType } from "../../lib/types";
import { useClockFacesStore } from "../../stores/clockFacesStore";
import { useDeviceStore } from "../../stores/deviceStore";
import { useFeedsStore } from "../../stores/feedsStore";
import { useDrawingLibrary, useDrawingsStore } from "../../stores/drawingsStore";
import { useLayoutDraftStore } from "../../stores/layoutDraftStore";
import { usePictureLibrary, usePicturesStore } from "../../stores/picturesStore";
import { ClockFaceView, thumbnailTime } from "../clockfaces/ClockFaceLayer";
import { DrawingView } from "../drawings/DrawingView";
import { addPictureFiles, PICTURE_ACCEPT } from "../pictures/addPictureFiles";
import { PictureThumb } from "../pictures/PictureThumb";
import { gaugeFollowing } from "../feeds/gaugeFollowing";
import { feedReading, isTimeFeed } from "../../lib/feedFormat";

interface ShelfProps {
  screen: number;
  /**
   * The tray flyout lists the feeds on their own (FeedsPanel), so it leaves
   * them off a gauge's shelf, and has no room for the empty shelf's note.
   */
  compact?: boolean;
}

const pictureList = (params: Record<string, unknown>): string[] =>
  Array.isArray(params.pictures) ? params.pictures.filter((h): h is string => typeof h === "string" && PICTURE_HASH.test(h)) : [];

// The oak shelf under the wall: what's in the Library that the selected
// screen's control can show, ready to hang on it with one click. A drawing
// or a clock face replaces what's there; a picture is added to (or taken
// off) the screen's slideshow. The last slot makes a new one, in the
// full-window editor, for this screen. Controls that show nothing from the
// Library leave the shelf empty.
export function Shelf({ screen, compact = false }: ShelfProps) {
  const draft = useLayoutDraftStore((s) => s.draft[screen]);
  const control = (draft?.control ?? "blank") as ControlType;
  const clockFacesSupported = useDeviceStore((s) => !!s.capabilities?.clockFaces);

  if (!draft) return null;
  if (control === "custom") return <DrawingShelf screen={screen} params={draft.params} />;
  if (control === "picture") return <PictureShelf screen={screen} params={draft.params} />;
  if (control === "analogClock" && clockFacesSupported)
    return <ClockFaceShelf screen={screen} params={draft.params} />;
  if (control === "gauge" && !compact) return <FeedShelf screen={screen} params={draft.params} />;
  if (compact) return null;
  return (
    <section className="shelf shelf-empty" aria-label="Library for this screen">
      <p className="field-hint">
        Nothing from the Library goes on this screen as it is. Drawings hang on Custom screens, clock faces on Analog
        Clock, pictures on Pictures, and feeds on Gauge.
      </p>
    </section>
  );
}

function ShelfFrame({ title, count, children }: { title: string; count: string; children: React.ReactNode }) {
  return (
    <section className="shelf" aria-label={`${title} for this screen`}>
      <div className="shelf-heading">
        <h3>{title}</h3>
        <span className="shelf-count">{count}</span>
      </div>
      <div className="shelf-rack">{children}</div>
    </section>
  );
}

function NewSlot({ label, onClick, disabled }: { label: string; onClick: () => void; disabled?: boolean }) {
  return (
    <button type="button" className="shelf-item shelf-item-new" onClick={onClick} disabled={disabled}>
      <span className="shelf-thumb" aria-hidden="true">
        <svg viewBox="0 0 24 24">
          <path d="M12 5v14M5 12h14" />
        </svg>
      </span>
      <span className="shelf-name">{label}</span>
    </button>
  );
}

function DrawingShelf({ screen, params }: { screen: number; params: Record<string, unknown> }) {
  useDrawingLibrary();
  const drawings = useDrawingsStore((s) => s.drawings);
  const openEditor = useDrawingsStore((s) => s.openEditor);
  const replaceDraftSlot = useLayoutDraftStore((s) => s.replaceDraftSlot);
  const current = useMemo(() => readDrawing(params), [params]);

  return (
    <ShelfFrame title="Drawings" count={drawings.length === 1 ? "1 in the Library" : `${drawings.length} in the Library`}>
      {drawings.map((d) => {
        const hung = sameDrawing(d.drawing, current);
        return (
          <button
            key={d.id}
            type="button"
            className="shelf-item"
            aria-pressed={hung}
            title={hung ? `${d.name} is on screen ${screen}` : `Put ${d.name} on screen ${screen}`}
            onClick={() => replaceDraftSlot(screen, { control: "custom", params: drawingParams(d.drawing) })}
          >
            <DrawingView className="shelf-thumb" drawing={d.drawing} />
            <span className="shelf-name">{d.name}</span>
          </button>
        );
      })}
      <NewSlot label="New drawing" onClick={() => openEditor(null, { screen })} />
    </ShelfFrame>
  );
}

function ClockFaceShelf({ screen, params }: { screen: number; params: Record<string, unknown> }) {
  const faces = useClockFacesStore((s) => s.faces);
  const hashes = useClockFacesStore((s) => s.hashes);
  const openEditor = useClockFacesStore((s) => s.openEditor);
  const replaceDraftSlot = useLayoutDraftStore((s) => s.replaceDraftSlot);
  const thumbTime = useMemo(thumbnailTime, []);
  const hungId = typeof params.clockFaceId === "string" ? params.clockFaceId : "";

  return (
    <ShelfFrame title="Clock faces" count={faces.length === 1 ? "1 in the Library" : `${faces.length} in the Library`}>
      {faces.map((face) => (
        <button
          key={face.id}
          type="button"
          className="shelf-item"
          aria-pressed={hungId === face.id}
          title={hungId === face.id ? `${face.name} is on screen ${screen}` : `Put ${face.name} on screen ${screen}`}
          onClick={() =>
            replaceDraftSlot(screen, {
              control: "analogClock",
              params: { ...params, clockFaceId: face.id, clockFaceHash: hashes[face.id] ?? "" },
            })
          }
        >
          <ClockFaceView className="shelf-thumb" drawing={drawingFor(face.recipe)} now={thumbTime} />
          <span className="shelf-name">{face.name}</span>
        </button>
      ))}
      <NewSlot label="New clock face" onClick={() => openEditor(null, screen)} />
    </ShelfFrame>
  );
}

function PictureShelf({ screen, params }: { screen: number; params: Record<string, unknown> }) {
  usePictureLibrary();
  const library = usePicturesStore((s) => s.pictures);
  const importing = usePicturesStore((s) => s.importing);
  const replaceDraftSlot = useLayoutDraftStore((s) => s.replaceDraftSlot);
  const fileInput = useRef<HTMLInputElement>(null);
  const listed = pictureList(params);
  const full = listed.length >= PICTURE_MAX_COUNT;

  function setPictures(pictures: string[]) {
    replaceDraftSlot(screen, { control: "picture", params: { ...params, pictures } });
  }

  async function addFiles(files: File[]) {
    const added = await addPictureFiles(files);
    const pictures = [...pictureList(useLayoutDraftStore.getState().draft[screen]?.params ?? params)];
    for (const p of added) if (!pictures.includes(p.hash) && pictures.length < PICTURE_MAX_COUNT) pictures.push(p.hash);
    setPictures(pictures);
  }

  return (
    <ShelfFrame title="Pictures" count={`${listed.length} of ${PICTURE_MAX_COUNT} on this screen`}>
      {library.map((picture) => {
        const on = listed.includes(picture.hash);
        return (
          <button
            key={picture.hash}
            type="button"
            className="shelf-item"
            aria-pressed={on}
            disabled={!on && full}
            title={on ? `Take ${picture.name} off screen ${screen}` : `Add ${picture.name} to screen ${screen}`}
            onClick={() => setPictures(on ? listed.filter((h) => h !== picture.hash) : [...listed, picture.hash])}
          >
            <PictureThumb className="shelf-thumb" hash={picture.hash} />
            <span className="shelf-name">{picture.name}</span>
          </button>
        );
      })}
      <NewSlot
        label={importing > 0 ? "Adding…" : "Add files"}
        disabled={importing > 0}
        onClick={() => fileInput.current?.click()}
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
          if (files.length) void addFiles(files);
        }}
      />
    </ShelfFrame>
  );
}


// A gauge's shelf: the live feeds, each a disc with its reading, to make
// the gauge follow one. The one it follows now is ringed.
function FeedShelf({ screen, params }: { screen: number; params: Record<string, unknown> }) {
  // A gauge shows amounts; a feed holding a time (a reset moment) isn't one.
  const feeds = useFeedsStore((s) => s.feeds).filter((f) => !isTimeFeed(f));
  const draft = useLayoutDraftStore((s) => s.draft[screen]);
  const replaceDraftSlot = useLayoutDraftStore((s) => s.replaceDraftSlot);
  const following = boundFeed(params, "value");

  return (
    <ShelfFrame title="Feeds" count={feeds.length === 1 ? "1 live" : `${feeds.length} live`}>
      {feeds.map((feed) => (
        <button
          key={feed.id}
          type="button"
          className="shelf-item"
          aria-pressed={following === feed.id}
          title={following === feed.id ? `Screen ${screen} follows ${feed.id}` : `Make screen ${screen} follow ${feed.id}`}
          onClick={() => replaceDraftSlot(screen, gaugeFollowing(feed, draft))}
        >
          <span className="shelf-thumb shelf-thumb-reading mono-num">{feedReading(feed)}</span>
          <span className="shelf-name mono-num">{feed.id}</span>
        </button>
      ))}
    </ShelfFrame>
  );
}
