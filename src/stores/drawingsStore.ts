import { useEffect } from "react";
import { create } from "zustand";
import { deleteDrawing, listDrawings, saveDrawing, updateDrawing } from "../lib/tauriCommands";
import { drawingParams, readDrawing, type Drawing } from "../lib/drawing";
import type { SavedDrawing } from "../lib/types";

/** A saved drawing with its shapes read into the shape the editor knows. */
export interface LibraryDrawing extends Omit<SavedDrawing, "drawing"> {
  drawing: Drawing;
}

interface DrawingsState {
  drawings: LibraryDrawing[];
  loaded: boolean;
  refresh: () => Promise<void>;
  save: (name: string, drawing: Drawing) => Promise<LibraryDrawing>;
  update: (id: string, name: string, drawing: Drawing) => Promise<LibraryDrawing>;
  rename: (id: string, name: string) => Promise<LibraryDrawing>;
  remove: (id: string) => Promise<void>;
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
