import { boundFeeds } from "./feedBindings";
import { readDrawing, sameDrawing } from "./drawing";
import type { ControlType } from "./types";

interface Named {
  id: string;
  name: string;
}

interface Library {
  drawings: (Named & { drawing: ReturnType<typeof readDrawing> })[];
  clockFaces: Named[];
}

const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);

/**
 * The second line of a screen's wall label: where what it shows comes from
 * (the drawing, the clock face, the feed, the place), so two screens with
 * the same control read apart. Null when there's nothing more to say than
 * the control's name.
 */
export function wallLabelDetail(control: ControlType, params: Record<string, unknown>, library: Library): string | null {
  const feeds = Object.values(boundFeeds(params));
  if (feeds.length > 0) return `Following ${feeds.join(", ")}`;

  switch (control) {
    case "custom": {
      const drawing = readDrawing(params);
      const match = library.drawings.find((d) => sameDrawing(d.drawing, drawing));
      if (match) return `Drawing “${match.name}”`;
      if (drawing.shapes.length === 0) return "Nothing drawn yet";
      return drawing.shapes.length === 1 ? "1 shape, unsaved" : `${drawing.shapes.length} shapes, unsaved`;
    }
    case "analogClock": {
      const id = str(params.clockFaceId);
      const face = id ? library.clockFaces.find((f) => f.id === id) : undefined;
      if (face) return `Face “${face.name}”`;
      const builtIn = str(params.clockFace);
      return builtIn ? `Built-in face, ${builtIn}` : "Built-in face";
    }
    case "picture": {
      const n = Array.isArray(params.pictures) ? params.pictures.length : 0;
      if (n === 0) return "No pictures picked";
      return n === 1 ? "1 picture" : `${n} pictures, every ${Number(params.seconds) || 30}s`;
    }
    case "weather":
      return str(params.location) ?? "Orb's own location";
    case "ticker":
      return str(params.symbol);
    case "countdown":
      return str(params.label);
    case "gauge":
      return str(params.label);
    case "sysMonitor":
      return "This PC, live";
    case "screensaver":
      return str(params.effect);
    case "makapix": {
      const user = str(params.user);
      const tag = str(params.hashtag);
      return user ? `By ${user}` : tag ? `#${tag}` : str(params.channel) === "all" || !str(params.channel) ? "All channels" : str(params.channel);
    }
    case "giphy": {
      const query = str(params.query);
      if (params.feed === "search" && query) return `Searching “${query}”`;
      if (params.feed === "random") return query ? `Random “${query}”` : "Random";
      if (params.feed === "trendingSearches") return "Trending searches";
      return "Trending";
    }
    case "claudeUsage":
      return "Session and week";
    default:
      return null;
  }
}
