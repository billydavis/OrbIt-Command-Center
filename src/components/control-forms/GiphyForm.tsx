import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import type { z } from "zod";
import {
  GIPHY_FEEDS,
  GIPHY_FITS,
  GIPHY_QUERY_MAX,
  GIPHY_RATINGS,
  giphyParamsSchema,
  type GiphyFeed,
  type GiphyFit,
  type GiphyRating,
} from "../../lib/controlSchemas";
import { builtTransitions } from "../../lib/capabilities";
import { TRANSITION_LABELS } from "../../lib/controlLabels";
import { useDeviceStore } from "../../stores/deviceStore";
import { useLayoutDraftStore } from "../../stores/layoutDraftStore";
import { useEmitOnChange } from "./useEmitOnChange";
import type { ControlFormProps } from "./types";

// See TimeForm.tsx for why this uses the schema's input type.
type FormValues = z.input<typeof giphyParamsSchema>;

const FEED_LABELS: Record<GiphyFeed, string> = {
  trending: "Trending now",
  search: "A search",
  random: "Random",
  trendingSearches: "Today's trending searches",
};

const FEED_HINTS: Partial<Record<GiphyFeed, string>> = {
  random:
    "Any GIF on Giphy, or one tagged with a word. Each takes one of the key's calls (about 100 an hour), so the orb shows each for at least 40 seconds.",
  trendingSearches: "What people are searching Giphy for today, a few GIFs of each term in turn. The term shows below once one is up.",
};

// Each giphy screen draws on the same key's hourly calls.
const RANDOM_MIN_SECONDS = 40;

// Giphy's own content ratings, as its site explains them.
const RATING_LABELS: Record<GiphyRating, string> = {
  g: "G (all ages)",
  pg: "PG",
  "pg-13": "PG-13",
  r: "R",
};

const FIT_LABELS: Record<GiphyFit, string> = {
  fill: "Fill the screen (edges may be trimmed)",
  fit: "Whole GIF (black around it)",
  ambient: "Whole GIF (a soft glow of its colours around it)",
};

const pick = <T extends string>(choices: readonly T[], value: unknown, fallback: T): T =>
  choices.includes(value as T) ? (value as T) : fallback;

// Animated GIFs from Giphy — Orbit Station's own addition to orbit-api (see
// "control" in capabilities.ts), so this form only ever shows for a device
// that reports "giphy" among its built controls.
export function GiphyForm({ screen, initialParams, onChange }: ControlFormProps) {
  const capabilities = useDeviceStore((s) => s.capabilities);
  const showing = useLayoutDraftStore((s) => s.live[screen]?.gif ?? null);
  const liveControl = useLayoutDraftStore((s) => s.live[screen]?.control);
  // The other screens set to giphy, here or on the orb.
  const otherGiphy = useLayoutDraftStore(
    (s) => Object.entries(s.draft).filter(([i, slot]) => Number(i) !== screen && slot.control === "giphy").length,
  );
  const transitions = builtTransitions(capabilities);
  const initialTransition =
    typeof initialParams.transition === "string" && transitions.includes(initialParams.transition)
      ? initialParams.transition
      : transitions[0];

  const {
    register,
    watch,
    formState: { errors },
  } = useForm<FormValues>({
    resolver: zodResolver(giphyParamsSchema),
    defaultValues: {
      feed: pick(GIPHY_FEEDS, initialParams.feed, "trending"),
      query: typeof initialParams.query === "string" ? initialParams.query : "",
      rating: pick(GIPHY_RATINGS, initialParams.rating, "g"),
      changeSeconds: typeof initialParams.changeSeconds === "number" ? initialParams.changeSeconds : 60,
      fit: pick(GIPHY_FITS, initialParams.fit, "fill"),
      transition: initialTransition,
    },
  });

  const values = watch();
  const searching = values.feed === "search";
  const random = values.feed === "random";
  const query = values.query?.trim() ?? "";
  const seconds = Number.isFinite(values.changeSeconds) ? Number(values.changeSeconds) : 60;

  // The device rejects a search without a query, so until there is one the
  // screen stays on trending rather than sending a half-filled search.
  const feed = searching && !query ? "trending" : (values.feed ?? "trending");
  const params: Record<string, unknown> = {
    feed,
    rating: values.rating,
    changeSeconds: seconds,
    fit: values.fit,
    transition: values.transition,
  };
  if ((searching || random) && query) params.query = query;
  useEmitOnChange(params, onChange);

  return (
    <div className="control-form">
      <label className="field">
        GIFs
        <select {...register("feed")}>
          {GIPHY_FEEDS.map((feed) => (
            <option key={feed} value={feed}>
              {FEED_LABELS[feed]}
            </option>
          ))}
        </select>
      </label>
      {FEED_HINTS[values.feed ?? "trending"] && <p className="field-hint">{FEED_HINTS[values.feed ?? "trending"]}</p>}
      {(searching || random) && (
        <>
          <label className="field">
            {searching ? "Search for" : "Tag (optional)"}
            <input
              {...register("query")}
              maxLength={GIPHY_QUERY_MAX}
              placeholder={searching ? "cats, dancing, thumbs up" : "any GIF"}
            />
          </label>
          {errors.query && <p className="field-error">{errors.query.message}</p>}
          {searching && !query && <p className="field-hint">Required for a search.</p>}
        </>
      )}
      <label className="field">
        Rating
        <select {...register("rating")}>
          {GIPHY_RATINGS.map((rating) => (
            <option key={rating} value={rating}>
              {RATING_LABELS[rating]}
            </option>
          ))}
        </select>
      </label>
      <p className="field-hint">The rating is about what's in a GIF, not its subject: news GIFs can still trend.</p>
      <label className="field">
        Seconds per GIF
        <input type="number" {...register("changeSeconds", { valueAsNumber: true })} />
      </label>
      {errors.changeSeconds && <p className="field-error">{errors.changeSeconds.message}</p>}
      {random && seconds < RANDOM_MIN_SECONDS && (
        <p className="field-hint">Random shows each GIF for at least {RANDOM_MIN_SECONDS} seconds.</p>
      )}
      <p className="field-hint">
        The orb keeps this between 10 seconds and 24 hours. The next GIF comes up once it has downloaded, which takes a
        few seconds more.
      </p>
      <label className="field">
        Fit
        <select {...register("fit")}>
          {GIPHY_FITS.map((fit) => (
            <option key={fit} value={fit}>
              {FIT_LABELS[fit]}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        Transition
        <select {...register("transition")}>
          {transitions.map((transition) => (
            <option key={transition} value={transition}>
              {TRANSITION_LABELS[transition] ?? transition}
            </option>
          ))}
        </select>
      </label>
      {liveControl === "giphy" && showing && (
        <p className="field-hint">
          Showing now: {showing.title || showing.id}
          {showing.term ? ` (for “${showing.term}”)` : ""}
        </p>
      )}
      {otherGiphy > 0 && (
        <p className="field-error" role="status">
          {otherGiphy === 1 ? "Another screen is" : `${otherGiphy} other screens are`} on Giphy too. They share the key's
          calls (about 100 an hour) and the orb's memory and download time, so one Giphy screen works best; with
          several, GIFs come up late or the key runs out of calls for a while.
        </p>
      )}
      <p className="field-hint">
        Needs a Giphy API key on the orb (free from developers.giphy.com), set once with its giphyApiKey setting. Until
        then the screen says so.
      </p>
    </div>
  );
}
