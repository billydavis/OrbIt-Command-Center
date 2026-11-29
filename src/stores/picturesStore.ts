import { useEffect } from "react";
import { create } from "zustand";
import {
  deletePicture,
  importPicture,
  listPictures,
  readPicture,
  recropPicture,
  renamePicture,
} from "../lib/tauriCommands";
import type { LibraryPicture, PictureCrop } from "../lib/types";
import { useLayoutDraftStore } from "./layoutDraftStore";

// The app's picture library (src-tauri/src/pictures): every picture someone
// has added, as the 240x240 file the orb takes. Screens name pictures by
// hash; this is where the app finds the file to show or send for one.

const MIME: Record<LibraryPicture["format"], string> = {
  jpeg: "image/jpeg",
  png: "image/png",
  gif: "image/gif",
};

export interface ImportResult {
  added: LibraryPicture[];
  /** The hashes of those that weren't in the library before. */
  created: string[];
  /** Files that couldn't be made into pictures, with why, to show as is. */
  failed: { name: string; message: string }[];
}

interface PicturesState {
  pictures: LibraryPicture[];
  loaded: boolean;
  /** How many dropped or chosen files are still being made into pictures. */
  importing: number;
  /** Object URLs of the files loaded so far, by hash; see `loadUrl`. */
  urls: Record<string, string>;
  refresh: () => Promise<void>;
  /**
   * Adds files to the library, one at a time (a big GIF takes a few
   * seconds). One that's already there comes back as it is.
   */
  importFiles: (files: File[]) => Promise<ImportResult>;
  rename: (hash: string, name: string) => Promise<void>;
  remove: (hash: string) => Promise<void>;
  /** Loads a picture's file for showing; its URL then appears in `urls`. */
  loadUrl: (hash: string) => Promise<string | undefined>;
  /**
   * Makes a picture again with another crop. The new one (a new hash) takes
   * the old one's place here, in saved profiles (done on the Rust side) and
   * in the screens being edited, so the next Apply sends it.
   */
  recrop: (hash: string, crop: PictureCrop) => Promise<LibraryPicture>;
  /** The picture the cropper has open, if any (one cropper for the window). */
  cropping: string | null;
  /**
   * Whether it was just added and opened the cropper itself: then cancelling
   * takes it back out (`discardNew`) rather than keeping the middle square.
   */
  croppingNew: boolean;
  openCropper: (hash: string, justAdded?: boolean) => void;
  closeCropper: () => void;
  /** Takes a just-added picture back out: from the library and the screens being edited. */
  discardNew: (hash: string) => Promise<void>;
}

/** "beach.jpeg" -> "beach". */
export function nameFromFile(fileName: string): string {
  const dot = fileName.lastIndexOf(".");
  return dot > 0 ? fileName.slice(0, dot) : fileName;
}

export const usePicturesStore = create<PicturesState>((set, get) => {
  // One read per picture, however many tiles ask for it at once.
  const loading = new Map<string, Promise<string | undefined>>();

  return {
    pictures: [],
    loaded: false,
    importing: 0,
    urls: {},
    cropping: null,
    croppingNew: false,

    openCropper: (hash, justAdded = false) => set({ cropping: hash, croppingNew: justAdded }),
    closeCropper: () => set({ cropping: null, croppingNew: false }),

    discardNew: async (hash) => {
      await get().remove(hash);
      replaceInDrafts(hash, null);
    },

    recrop: async (hash, crop) => {
      const picture = await recropPicture(hash, crop);
      if (picture.hash === hash) {
        set({ pictures: get().pictures.map((p) => (p.hash === hash ? picture : p)) });
        return picture;
      }
      // In the old one's place, or gone if the library already had the new one.
      const already = get().pictures.some((p) => p.hash === picture.hash);
      const pictures = already
        ? get().pictures.filter((p) => p.hash !== hash)
        : get().pictures.map((p) => (p.hash === hash ? picture : p));
      const { [hash]: oldUrl, ...urls } = get().urls;
      if (oldUrl) URL.revokeObjectURL(oldUrl);
      loading.delete(hash);
      set({ pictures, urls });
      replaceInDrafts(hash, picture.hash);
      return picture;
    },

    refresh: async () => {
      set({ pictures: await listPictures(), loaded: true });
    },

    importFiles: async (files) => {
      const result: ImportResult = { added: [], created: [], failed: [] };
      set({ importing: get().importing + files.length });
      for (const file of files) {
        try {
          const picture = await importPicture(nameFromFile(file.name), await file.arrayBuffer());
          result.added.push(picture);
          if (!get().pictures.some((p) => p.hash === picture.hash)) {
            result.created.push(picture.hash);
            set({ pictures: [...get().pictures, picture] });
          }
        } catch (err) {
          result.failed.push({ name: file.name, message: String(err) });
        } finally {
          set({ importing: get().importing - 1 });
        }
      }
      return result;
    },

    rename: async (hash, name) => {
      const renamed = await renamePicture(hash, name);
      set({ pictures: get().pictures.map((p) => (p.hash === hash ? renamed : p)) });
    },

    remove: async (hash) => {
      await deletePicture(hash);
      const { [hash]: url, ...urls } = get().urls;
      if (url) URL.revokeObjectURL(url);
      loading.delete(hash);
      set({ pictures: get().pictures.filter((p) => p.hash !== hash), urls });
    },

    loadUrl: (hash) => {
      const known = get().urls[hash];
      if (known) return Promise.resolve(known);
      let pending = loading.get(hash);
      if (!pending) {
        pending = (async () => {
          const picture = (await loadedPictures()).find((p) => p.hash === hash);
          if (!picture) {
            loading.delete(hash); // it may be added later
            return undefined;
          }
          try {
            const blob = new Blob([await readPicture(hash)], { type: MIME[picture.format] });
            const url = URL.createObjectURL(blob);
            set({ urls: { ...get().urls, [hash]: url } });
            return url;
          } catch {
            loading.delete(hash); // let a later ask try again
            return undefined;
          }
        })();
        loading.set(hash, pending);
      }
      return pending;
    },
  };
});

/**
 * Puts picture `next` wherever a screen being edited lists `old`, once
 * each, so a re-cropped picture is the one the next Apply sends; with
 * `next` null, takes `old` out.
 */
function replaceInDrafts(old: string, next: string | null) {
  const drafts = useLayoutDraftStore.getState();
  for (const [screen, slot] of Object.entries(drafts.draft)) {
    const list = slot.params.pictures;
    if (slot.control !== "picture" || !Array.isArray(list) || !list.includes(old)) continue;
    const pictures = [...new Set(list.flatMap((h) => (h !== old ? [h] : next ? [next] : [])))];
    drafts.replaceDraftSlot(Number(screen), { ...slot, params: { ...slot.params, pictures } });
  }
}

/** The library's pictures, loading them first if this window hasn't yet. */
export async function loadedPictures(): Promise<LibraryPicture[]> {
  const store = usePicturesStore.getState();
  if (!store.loaded) await store.refresh();
  return usePicturesStore.getState().pictures;
}

/** Loads the library for the window it runs in, once. */
export function usePictureLibrary() {
  const loaded = usePicturesStore((s) => s.loaded);
  const refresh = usePicturesStore((s) => s.refresh);
  useEffect(() => {
    if (!loaded) void refresh().catch(() => {});
  }, [loaded, refresh]);
}
