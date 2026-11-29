import { withBoundFeed } from "../../lib/feedBindings";
import type { Feed, ScreenSlotInput } from "../../lib/types";

/**
 * A screen's next draft when it's set to show `feed`: a gauge whose value
 * follows it, labelled and ranged the way the publisher suggests. A screen
 * that's already a gauge keeps its style and colours and only changes what
 * it follows.
 */
export function gaugeFollowing(feed: Feed, current: ScreenSlotInput | undefined): ScreenSlotInput {
  const base = current?.control === "gauge" ? current.params : { value: feed.value, min: 0, max: 100, style: "ring" };
  const params = withBoundFeed(
    {
      ...base,
      label: feed.label ?? feed.id,
      ...(feed.min !== undefined ? { min: feed.min } : {}),
      ...(feed.max !== undefined ? { max: feed.max } : {}),
    },
    "value",
    feed.id,
  );
  return { control: "gauge", params };
}
