import type { GridRivals } from "../../src/lib/local-rank-grid/rivals";
import { E2E_IDS } from "./ids";
import { discoveryStatusFixture, E2E_DIGEST } from "./preflight";

export const services = [
  { business_line_id: "plumbing", query: "plumber" },
  { business_line_id: "hvac", query: "furnace repair" },
];

export const gridRef = { snapshot_id: E2E_IDS.ga4SnapshotId, snapshot_checksum: E2E_DIGEST };

export function gridStatus() {
  const status = discoveryStatusFixture("succeeded");
  const result = status.result!;
  const candidates = [...result.candidates, ...result.candidates.map((c, i) => ({
    ...c, competitor_id: c.competitor_id + "_alt", business_name: "Alternate " + (i + 1),
    website_url: "https://alternate-" + (i + 1) + ".example.invalid/", query_appearance_count: 10,
  }))];
  const entries = candidates.map((c, i) => ({
    competitor_id: c.competitor_id, source: i < 4 ? "grid" as const : "panel_order" as const,
  }));
  const rival = (index: number, ahead_points: number) => ({
    name: candidates[index].business_name, competitor_id: index < 3 ? candidates[index].competitor_id : null,
    ahead_points, first_place_points: 1, review_count: 98,
  });
  const rivals: GridRivals = {
    schema_version: "local_rank_grid_selection_v1",
    businesses: services.map((line, i) => ({
      ...line, qualified_points: 9, top_3_points: 0, top_10_points: i ? 3 : 6, top_20_points: 8,
      main_rival: rival(i, i ? 9 : 5), closer_target: rival(i ? 2 : 3, i ? 7 : 5),
      no_main_reason: null, no_closer_reason: null,
    })),
    recommended: entries.slice(0, 3),
    alternates: entries.slice(3),
  };
  return { ...status, result: { ...result, candidates, discovery_id: status.discovery_job_id,
    local_rank_grid_snapshot: gridRef, local_rank_grid_rivals: rivals } };
}
