import { useEffect } from "react";
import { create } from "zustand";
import { deleteDrawing, listDrawings, saveDrawing, updateDrawing } from "../lib/tauriCommands";
import { EMPTY_DRAWING, drawingParams, readDrawing, type Drawing } from "../lib/drawing";
import type { SavedDrawing } from "../lib/types";

/** A saved drawing with its shapes read into the shape the editor knows. */
export interface LibraryDrawing extends Omit<SavedDrawing, "drawing"> {
  drawing: Drawing;
}

/** What the editor is working on, while it's open. */
export interface DrawingEditor {
  /** The saved drawing being changed, or null for a new one. */
  id: string | null;
  name: string;
  drawing: Drawing;
  /** The screen the editor was opened from, which gets the drawing once it's saved. */
  forScreen: number | null;
}

interface DrawingsState {
  drawings: LibraryDrawing[];
  loaded: boolean;
  refresh: () => Promise<void>;
  save: (name: string, drawing: Drawing) => Promise<LibraryDrawing>;
  update: (id: string, name: string, drawing: Drawing) => Promise<LibraryDrawing>;
  rename: (id: string, name: string) => Promise<LibraryDrawing>;
  remove: (id: string) => Promise<void>;

  editor: DrawingEditor | null;
  /**
   * Opens the editor on a saved drawing, or on a blank one. Opened from a
   * screen's settings, it starts from that screen's own drawing (if it has
   * one) and saving puts the result on the screen.
   */
  openEditor: (id: string | null, from?: { screen: number; drawing?: Drawing }) => void;
  editEditor: (change: Partial<Omit<DrawingEditor, "id" | "forScreen">>) => void;
  closeEditor: () => void;
}

const toLibrary = (saved: SavedDrawing): LibraryDrawing => ({ ...saved, drawing: readDrawing(saved.drawing) });

export const useDrawingsStore = create<DrawingsState>((set, get) => ({
  drawings: [],
  loaded: false,

  refresh: async () => {
    const drawings = (await listDrawings()).map(toLibrary);
    set({ drawings, loaded: true });
  },

  save: async (name, drawing) => {
    const saved = toLibrary(await saveDrawing(name, drawingParams(drawing)));
    set({ drawings: [...get().drawings, saved] });
    return saved;
  },

  update: async (id, name, drawing) => {
    const saved = toLibrary(await updateDrawing(id, name, drawingParams(drawing)));
    set({ drawings: get().drawings.map((d) => (d.id === id ? saved : d)) });
    return saved;
  },

  rename: async (id, name) => {
    const current = get().drawings.find((d) => d.id === id);
    if (!current) throw new Error(`No drawing ${id}`);
    return get().update(id, name, current.drawing);
  },

  remove: async (id) => {
    await deleteDrawing(id);
    set({ drawings: get().drawings.filter((d) => d.id !== id) });
  },

  editor: null,

  openEditor: (id, from) => {
    const saved = id ? get().drawings.find((d) => d.id === id) : undefined;
    const forScreen = from?.screen ?? null;
    set({
      editor: saved
        ? { id: saved.id, name: saved.name, drawing: from?.drawing ?? saved.drawing, forScreen }
        : { id: null, name: "", drawing: from?.drawing ?? { ...EMPTY_DRAWING, shapes: [] }, forScreen },
    });
  },

  editEditor: (change) => {
    const editor = get().editor;
    if (editor) set({ editor: { ...editor, ...change } });
  },

  closeEditor: () => set({ editor: null }),
}));

/** The saved drawings, loading them first if this window hasn't yet. */
export async function loadedDrawings(): Promise<LibraryDrawing[]> {
  const store = useDrawingsStore.getState();
  if (!store.loaded) await store.refresh();
  return useDrawingsStore.getState().drawings;
}

/** Loads the saved drawings once, for a component that shows them. */
export function useDrawingLibrary() {
  const loaded = useDrawingsStore((s) => s.loaded);
  const refresh = useDrawingsStore((s) => s.refresh);
  useEffect(() => {
    if (!loaded) void refresh().catch(() => {});
  }, [loaded, refresh]);
}
