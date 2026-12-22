import type { CapabilityReport, KeywordPosition } from "../generated/types";
import type { Source } from "./model";

export const searchLegend =
  "Not in top N = not found in the N results checked. — = no usable data. Not assessed = not checked.";

const channels = ["local_pack", "maps", "organic"] as const;

function absent(position?: KeywordPosition) {
  if (
    position?.status !== "not_detected" ||
    position.reason !== "first_page_absent"
  )
    return "—";
  const depth = position.checked_count;
  return Number.isSafeInteger(depth) && depth > 0 ? "Not in top " + depth : "—";
}

// Only change generated owner defaults. Never rewrite saved sheets, queries,
// competitor names, observed ranks or the underlying report.
export function searchLabels(
  sources: Source[],
  report: CapabilityReport,
): Source[] {
  const rows = report.keyword_visibility?.rows ?? [];
  const narrative = report.customer_narrative?.search_rows ?? [];
  return sources.map((source) => {
    if (source.kind !== "search" || source.columns !== 4) return source;
    const text = [...source.text];
    for (let offset = 6; offset < text.length; offset += 4) {
      const query = text[offset];
      const summary = narrative.find((row) => row.query === query);
      const sample = rows.find((row) => row.query === query);
      channels.forEach((channel, index) => {
        const cell = offset + 1 + index;
        const outcome = summary?.[channel];
        if (outcome?.status === "observed") return;
        if (outcome?.status === "not_detected") {
          const label = absent(sample?.[channel]);
          const suffix = text[cell].indexOf(" · ");
          text[cell] =
            label +
            (suffix < 0 || label === "—" ? "" : text[cell].slice(suffix));
          return;
        }
        // An out-of-market sample or unresolved identity precludes assessment.
        // Missing, failed or unreadable results provide no usable rank.
        text[cell] =
          outcome?.reason === "sample_not_local" ||
          outcome?.reason === "identity_unresolved"
            ? "Not assessed"
            : "—";
      });
    }
    return { ...source, text };
  });
}
