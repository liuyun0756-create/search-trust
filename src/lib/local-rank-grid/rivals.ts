import type { GridService } from "./services";

export type Rival = {
  competitor_id: string | null;
  name: string;
  ahead_points: number;
  first_place_points: number;
  review_count: number | null;
};

const noMain = ["insufficient_qualified_points", "no_rival_ahead_at_three_points", "unsupported_business_line"] as const;
const noCloser = [...noMain, "customer_reviews_unavailable", "no_eligible_closer_target"] as const;
export type ServiceRivals = GridService & {
  qualified_points: number;
  top_3_points: number;
  top_10_points: number;
  top_20_points: number;
  main_rival: Rival | null;
  closer_target: Rival | null;
  no_main_reason: (typeof noMain)[number] | null;
  no_closer_reason: (typeof noCloser)[number] | null;
};
type PanelEntry = { competitor_id: string; source: "grid" | "panel_order" };
export type GridRivals = {
  schema_version: "local_rank_grid_selection_v1";
  businesses: ServiceRivals[];
  recommended: PanelEntry[];
  alternates: PanelEntry[];
};

const object = (properties: Record<string, unknown>) => ({
  type: "object", additionalProperties: false, required: Object.keys(properties), properties,
});
const id = { type: "string", pattern: "^cp_[a-z0-9][a-z0-9_-]{2,80}$" };
const points = { type: "integer", minimum: 0, maximum: 9 };
const nullable = (schema: object) => ({ anyOf: [schema, { type: "null" }] });
const rival = nullable(object({
  competitor_id: nullable(id),
  name: { type: "string", minLength: 1, maxLength: 300 },
  ahead_points: { ...points, minimum: 3 },
  first_place_points: points,
  review_count: nullable({ type: "integer", minimum: 0, maximum: 999999999999 }),
}));
const panel = { type: "array", maxItems: 3, items: object({
  competitor_id: id, source: { enum: ["grid", "panel_order"] },
}) };
export const gridRivalsSchema = object({
  schema_version: { const: "local_rank_grid_selection_v1" },
  businesses: { type: "array", minItems: 1, maxItems: 2, items: object({
    business_line_id: { type: "string", minLength: 1, maxLength: 120 },
    query: { type: "string", minLength: 1, maxLength: 200 },
    qualified_points: points, top_3_points: points, top_10_points: points, top_20_points: points,
    main_rival: rival, closer_target: rival, no_main_reason: nullable({ enum: noMain }),
    no_closer_reason: nullable({ enum: noCloser }),
  }) },
  recommended: panel, alternates: panel,
});

export function matchesPanel(rivals: GridRivals, candidates: { competitor_id: string }[]) {
  const ids = [...rivals.recommended, ...rivals.alternates].map((entry) => entry.competitor_id);
  if (rivals.recommended.length !== Math.min(candidates.length, 3)
    || ids.length !== candidates.length || new Set(ids).size !== ids.length
    || ids.some((id, i) => id !== candidates[i].competitor_id)
    || new Set(rivals.businesses.map((row) => row.business_line_id)).size !== rivals.businesses.length) return false;
  const selected = new Set(rivals.recommended.filter((e) => e.source === "grid").map((e) => e.competitor_id));
  return rivals.businesses.every((row) => {
    if (row.top_3_points > row.top_10_points || row.top_10_points > row.top_20_points
      || row.top_20_points > row.qualified_points || !!row.main_rival === !!row.no_main_reason
      || !!row.closer_target === !!row.no_closer_reason) return false;
    if (row.closer_target && (!row.main_rival || row.closer_target.review_count === null
      || (row.closer_target.competitor_id && row.closer_target.competitor_id === row.main_rival.competitor_id))) return false;
    return [row.main_rival, row.closer_target].every((rival) => !rival || (row.qualified_points >= 6
      && rival.ahead_points <= row.qualified_points && rival.first_place_points <= rival.ahead_points
      && (!rival.competitor_id || selected.has(rival.competitor_id))));
  });
}

export function matchesGridIntent(rivals: GridRivals, intent?: GridService[]) {
  return intent?.length === rivals.businesses.length && rivals.businesses.every((line) =>
    intent.some((row) => row.business_line_id === line.business_line_id && row.query === line.query));
}
