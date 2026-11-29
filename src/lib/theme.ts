export type ThemeMode = "light" | "dark" | "system";
export type AccentKey = "oak" | "slate" | "sage" | "plum" | "graphite" | "cyan";

/**
 * The accent is the room's trim: the strip the screens hang above, the
 * flyout's pointer, the active tab's rule, and the ring round whatever is
 * picked. Each has two tones per theme:
 *
 * - `signal` draws rings, focus and the tab rule: thin lines, so it's kept
 *   dark enough (light theme) or light enough (dark theme) to stand out
 *   from the wall.
 * - `trim` fills the strip and pointer: a broad band, so it's a softer
 *   tone of the same colour.
 *
 * None of them is orange: the marker orange only ever means "changed, not
 * applied yet".
 */
interface AccentTones {
  label: string;
  light: { signal: string; active: string; trim: string; edge: string };
  dark: { signal: string; active: string; trim: string; edge: string };
}

export const ACCENTS: Record<AccentKey, AccentTones> = {
  oak: {
    label: "Oak",
    light: { signal: "oklch(50% 0.08 62)", active: "oklch(42% 0.08 60)", trim: "oklch(74% 0.065 72)", edge: "oklch(63% 0.07 65)" },
    dark: { signal: "oklch(76% 0.08 72)", active: "oklch(84% 0.07 74)", trim: "oklch(50% 0.055 68)", edge: "oklch(40% 0.045 64)" },
  },
  slate: {
    label: "Slate",
    light: { signal: "oklch(48% 0.09 252)", active: "oklch(40% 0.09 252)", trim: "oklch(68% 0.07 250)", edge: "oklch(57% 0.08 250)" },
    dark: { signal: "oklch(76% 0.08 250)", active: "oklch(84% 0.07 250)", trim: "oklch(48% 0.07 252)", edge: "oklch(39% 0.06 252)" },
  },
  sage: {
    label: "Sage",
    light: { signal: "oklch(48% 0.07 150)", active: "oklch(40% 0.07 150)", trim: "oklch(72% 0.06 148)", edge: "oklch(60% 0.065 148)" },
    dark: { signal: "oklch(76% 0.07 150)", active: "oklch(84% 0.06 150)", trim: "oklch(48% 0.055 150)", edge: "oklch(39% 0.05 150)" },
  },
  plum: {
    label: "Plum",
    light: { signal: "oklch(46% 0.1 330)", active: "oklch(38% 0.1 330)", trim: "oklch(66% 0.08 330)", edge: "oklch(55% 0.09 330)" },
    dark: { signal: "oklch(76% 0.09 330)", active: "oklch(84% 0.08 330)", trim: "oklch(46% 0.08 330)", edge: "oklch(37% 0.07 330)" },
  },
  graphite: {
    label: "Graphite",
    light: { signal: "oklch(30% 0.006 255)", active: "oklch(20% 0.006 255)", trim: "oklch(42% 0.006 255)", edge: "oklch(32% 0.006 255)" },
    dark: { signal: "oklch(88% 0.006 255)", active: "oklch(96% 0.004 255)", trim: "oklch(58% 0.006 255)", edge: "oklch(46% 0.006 255)" },
  },
  cyan: {
    label: "Cyan",
    light: { signal: "oklch(52% 0.1 210)", active: "oklch(44% 0.1 210)", trim: "oklch(70% 0.09 208)", edge: "oklch(59% 0.1 208)" },
    dark: { signal: "oklch(76% 0.1 208)", active: "oklch(84% 0.09 208)", trim: "oklch(50% 0.08 210)", edge: "oklch(41% 0.07 210)" },
  },
};

export const ACCENT_ORDER: AccentKey[] = ["oak", "slate", "sage", "plum", "graphite", "cyan"];

/** The picker's swatch: the trim as it looks in the light theme. */
export function accentSwatch(accent: AccentKey): string {
  return ACCENTS[accent].light.trim;
}

export function accentTones(accent: AccentKey, dark: boolean) {
  return (ACCENTS[accent] ?? ACCENTS.oak)[dark ? "dark" : "light"];
}

export function prefersDark(): boolean {
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

export function effectiveIsDark(mode: ThemeMode): boolean {
  return mode === "system" ? prefersDark() : mode === "dark";
}
