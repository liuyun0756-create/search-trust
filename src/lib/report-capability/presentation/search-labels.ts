import type { Source } from "./model";

// Owner defaults only. Never rewrite a stored sheet, an advisor's prose,
// a search term, or the separate organic first-page observation.
export function searchLabels(sources: Source[]): Source[] {
  return sources.map((source) => {
    if (source.kind !== "search" || source.columns !== 4) return source;
    return {
      ...source,
      text: source.text.map((text, i) => {
        if (i < 6 || (i - 6) % 4 === 0) return text;
        return text.replace(/^Not seen in the sample(?=$| · )/, "Not assessed");
      }),
    };
  });
}
