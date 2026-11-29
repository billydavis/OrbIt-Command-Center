import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { AccentKey, ThemeMode } from "../lib/theme";

interface ThemeState {
  mode: ThemeMode;
  accent: AccentKey;
  setMode: (mode: ThemeMode) => void;
  setAccent: (accent: AccentKey) => void;
}

export const useThemeStore = create<ThemeState>()(
  persist(
    (set) => ({
      mode: "system",
      accent: "oak",
      setMode: (mode) => set({ mode }),
      setAccent: (accent) => set({ accent }),
    }),
    {
      name: "orbit-theme",
      // Version 2 makes the accent the room's trim, with a new set of
      // colours (lib/theme.ts). Anything from before moves to its nearest
      // new one; graphite (version 1's default) and the old cyan/amber
      // defaults all start on the new default, oak.
      version: 2,
      migrate: (persisted, version) => {
        const state = persisted as Omit<Partial<ThemeState>, "accent"> & { accent?: string };
        if (version < 2) {
          const moved: Record<string, AccentKey> = { teal: "sage", violet: "plum" };
          state.accent = moved[state.accent ?? ""] ?? "oak";
        }
        return state as ThemeState;
      },
    },
  ),
);
