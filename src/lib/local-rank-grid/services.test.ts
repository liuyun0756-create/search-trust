import { afterEach, describe, expect, it, vi } from "vitest";
import { E2E_IDS } from "../../../e2e/fixtures/ids";
import { E2E_BUSINESS, E2E_MARKET, discoveryStatusFixture } from "../../../e2e/fixtures/preflight";
import { gridRef, gridStatus, services } from "../../../e2e/fixtures/local-grid";
import { parseAnalyzeRequest } from "../analysis-v22/validate";
import { parseDiscoveryRequest, parseDiscoveryStatusResponse } from "../preflight-v22/validate";
import { createNewCaseDraft, reduceWorkspaceState } from "../preflight-v22/state-machine";
import { parseDraft } from "../preflight-v22/draft";
import { localGridAccount } from "./config";
import { gridErrors, gridIntent, gridServices } from "./services";

afterEach(() => vi.unstubAllEnvs());

const business = { business_identity: E2E_BUSINESS, primary_service: "Plumber", target_market: E2E_MARKET };
const scope = { ...business, case_id: E2E_IDS.caseId, queries: ["plumber Austin", "HVAC Austin", "near me"] };

describe("authorized local grid defaults", () => {
  it.each([
    ["true", "", false], ["false", "all", false], ["1", "all", false], ["true", "other,all", false],
    ["true", " user, other ", true], ["true", " all ", true], ["true", "user2", false],
  ] as const)("flag=%s list=%s", (flag, list, allowed) => {
    vi.stubEnv("V22_LOCAL_GRID_ENABLED", flag);
    vi.stubEnv("LOCAL_GRID_ACCOUNT_IDS", list);
    expect(localGridAccount("user")).toBe(allowed);
    expect(localGridAccount("")).toBe(false);
  });

  it("only infers evidenced lines, in edition order; no city, state or near-me modifiers", () => {
    const words = ["water heater repair Austin", "Austin TX furnace repair near me", "AC repair in Austin"];
    expect(gridServices(E2E_MARKET, ["HVAC", "plumbing"], words)).toEqual(services);
    expect(gridServices(E2E_MARKET, ["Plumbing"], words)).toEqual(services.slice(0, 1));
    expect(gridServices(E2E_MARKET, ["Plumbery", "Cooling-off period"], words)).toEqual([]);
    expect(gridServices(E2E_MARKET, ["Emergency heating"], ["HVAC maintenance Austin, TX"])[0].query).toBe("HVAC contractor");
    expect(gridServices(E2E_MARKET, ["AC repair"], ["air conditioning repair Austin TX"])[0].query).toBe("air conditioning repair");
    expect(gridServices({ ...E2E_MARKET, country_code: "GB" }, ["plumber"], words)).toEqual([]);
  });

  it("remembers overrides and removals and never sends an empty array", () => {
    const edits = { plumbing: null, hvac: "  boiler repair  " };
    const lines = gridServices(E2E_MARKET, ["Plumbing/HVAC"], ["heat pump repair Austin"], edits);
    expect(gridIntent(lines)).toEqual({ local_rank_grid: [{ business_line_id: "hvac", query: "boiler repair" }] });
    expect(gridIntent(gridServices(E2E_MARKET, ["plumber"], [], edits))).toEqual({});
    expect(gridIntent()).toEqual({});
  });

  it("rejects exact city words, not substrings, with the same display-name fallback as discovery", () => {
    const city = { ...E2E_MARKET, display_name: "St. Paul, MN", city: null };
    const check = (query: string) => gridErrors([{ ...services[0], query }], city)[0];
    expect(check("Plumber — ST.   PAUL")).toBe("Leave out the city. We check the area by location.");
    expect(check("Stx Paul plumber")).toBeNull();
    expect(check("St. Pauline plumbing")).toBeNull();
  });
});

describe("strict grid boundaries", () => {
  const discovery = { ...scope, local_rank_grid: services };
  const confirmed = { ...discovery, report_type: "prospect", generation_limits: { competitor_count: 1 }, competitors: [
    { competitor_id: "cp_example", business_name: "Example", website_url: "https://example.invalid/",
      public_gbp_url: null, confirmation_source: "user" },
  ] };
  it("allows the same intent through both requests, never an account switch or browser reference", () => {
    expect(parseDiscoveryRequest(discovery)).toEqual({ ok: true, value: discovery });
    expect(parseAnalyzeRequest(confirmed)).toEqual({ ok: true, value: confirmed });
    for (const extra of [{ gridEnabled: true }, { industry_v26: true }, { local_rank_grid_snapshot: gridRef }]) {
      expect(parseDiscoveryRequest({ ...discovery, ...extra }).ok).toBe(false);
      expect(parseAnalyzeRequest({ ...confirmed, ...extra }).ok).toBe(false);
    }
  });

  it.each([
    { local_rank_grid: [] }, { local_rank_grid: [...services, services[0]] },
    { local_rank_grid: [{ ...services[0], latitude: 30 }] },
    { local_rank_grid: [{ ...services[0], query: "in AUstin, TX" }] },
    { local_rank_grid: [{ ...services[0], query: "   " }] },
    { local_rank_grid: [services[0], { ...services[1], query: " PLUMBER  " }] },
    { local_rank_grid: [services[0], { ...services[1], business_line_id: "PLUMBING" }] },
  ])("rejects malformed requests at both boundaries: %j", (extra) => {
    expect(parseDiscoveryRequest({ ...scope, ...extra }).ok).toBe(false);
    expect(parseAnalyzeRequest({ ...confirmed, ...extra }).ok).toBe(false);
  });

  it("reads the legacy, snapshot-only, skipped and ranked variants without altering them", () => {
    const legacy = discoveryStatusFixture("succeeded");
    for (const extra of [{}, { local_rank_grid_snapshot: gridRef },
      ...["missing_customer_id", "insufficient_quota", "unsupported_country", "unavailable"].map(local_rank_grid_skip_reason => ({ local_rank_grid_skip_reason }))]) {
      const response = { ...legacy, result: { ...legacy.result, ...extra } };
      expect(parseDiscoveryStatusResponse(response)).toEqual({ ok: true, value: response });
    }
    expect(parseDiscoveryStatusResponse(gridStatus())).toEqual({ ok: true, value: gridStatus() });
  });

  it("does not accept hidden fields, unbound projections, impossible coverage, or swapped panel IDs", () => {
    const status = gridStatus(), result = status.result, rivals = result.local_rank_grid_rivals;
    const [line] = rivals.businesses;
    const rejects = (patch: object) => expect(parseDiscoveryStatusResponse({ ...status, result: { ...result, ...patch } }).ok).toBe(false);
    for (const bad of [
      { raw_points: [] }, { local_rank_grid_skip_reason: "unknown" }, { local_rank_grid_skip_reason: "unavailable" },
      { local_rank_grid_snapshot: null }, { local_rank_grid_snapshot: { ...gridRef, payload: {} } },
      { local_rank_grid_snapshot: { ...gridRef, snapshot_checksum: "not-a-digest" } },
      { candidates: [...result.candidates].reverse() },
    ]) rejects(bad);
    for (const bad of [
      { coordinates: [] }, { schema_version: "v0" }, { recommended: [] }, { businesses: [{ ...line, raw_rank: 1 }] },
      { businesses: [{ ...line, main_rival: { ...line.main_rival, latitude: 1 } }] },
      { businesses: [{ ...line, no_main_reason: "insufficient_qualified_points" }] },
      { businesses: [{ ...line, top_3_points: 9 }] },
    ]) rejects({ local_rank_grid_rivals: { ...rivals, ...bad } });
  });
});

describe("keyword draft recovery", () => {
  const now = new Date("2026-12-02T01:00:00Z");
  it("keeps older drafts readable and disallows injecting new intent into v2", () => {
    const legacy = createNewCaseDraft(now, E2E_IDS.caseId);
    expect(parseDraft(legacy, now)).toEqual(legacy);
    expect(parseDraft({ ...legacy, local_rank_grid: services }, now)).toBeNull();
    const oldKeywords = createNewCaseDraft(now, E2E_IDS.caseId, { target_keywords_enabled: true });
    expect(parseDraft(oldKeywords, now)).toEqual(oldKeywords);
  });

  it("persists manual edits, then restores the exact confirmed intent and the server's top three", () => {
    const draft = createNewCaseDraft(now, E2E_IDS.caseId, { target_keywords_enabled: true });
    const initial = reduceWorkspaceState(draft, { type: "CONFIRM_SCOPE_FOR_KEYWORDS", confirmation: business }, now);
    const edits = { hvac: "furnace repair", plumbing: null };
    const edited = reduceWorkspaceState(initial, { type: "EDIT_GRID_SERVICES", edits }, now);
    expect(parseDraft(JSON.parse(JSON.stringify(edited)), now)?.grid_edits).toEqual(edits);
    expect(parseDraft({ ...edited, grid_edits: { ...edits, other: true } }, now)).toBeNull();
    const status = gridStatus();
    const saved = reduceWorkspaceState({ ...initial, discovery_job_id: status.discovery_job_id, local_rank_grid: services },
      { type: "DISCOVERY_UPDATED", status }, now);
    const ids = status.result.candidates.map(c => c.competitor_id);
    expect(saved.selected_competitor_ids).toEqual(ids.slice(0, 3));
    expect(reduceWorkspaceState(saved, { type: "SELECT_COMPETITORS", competitor_ids: ids }, now)).toBe(saved);
    const replaced = reduceWorkspaceState(saved, { type: "SELECT_COMPETITORS", competitor_ids: ids.slice(1, 4) }, now);
    expect(parseDraft(JSON.parse(JSON.stringify(replaced)), now)).toEqual(replaced);
    expect(parseDraft({ ...replaced, local_rank_grid: services.slice(0, 1) }, now)).toBeNull();
  });
});
