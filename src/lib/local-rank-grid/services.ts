import { casefold } from "../report-v22/normalization";
import catalog from "../target-keywords/edition1.json";

export type GridService = { business_line_id: string; query: string };
export type GridMarket = { display_name: string; country_code: string; city?: string | null; region?: string | null };
// A missing property follows the confirmed words. A null is an explicit removal.
export type GridEdits = Partial<Record<"plumbing" | "hvac", string | null>>;
export const serviceNames = { plumbing: "Plumbing", hvac: "Heating & cooling" };

export const gridRequestSchema = {
  type: "array", minItems: 1, maxItems: 2,
  items: {
    type: "object", additionalProperties: false,
    required: ["business_line_id", "query"],
    properties: {
      business_line_id: { type: "string", minLength: 1, maxLength: 120 },
      query: { type: "string", minLength: 1, maxLength: 200 },
    },
  },
};

export function validGridEdits(value: unknown): value is GridEdits {
  return !!value && typeof value === "object" && !Array.isArray(value)
    && Object.entries(value).every(([key, v]) => Object.hasOwn(serviceNames, key)
      && (v === null || (typeof v === "string" && v.length <= 200 && !/[\u0000-\u001f]/.test(v))));
}

function normalized(value: string) {
  return casefold(value.normalize("NFKC")).trim().replace(/\s+/gu, " ");
}

function mentions(text: string, phrase: string) {
  const escaped = normalized(phrase).replace(/[.*+?^$()|[\]{}\\]/g, "\\$&");
  return !!escaped && new RegExp("(?:^|[^\\p{L}\\p{N}_])" + escaped + "(?![\\p{L}\\p{N}_])", "u").test(normalized(text));
}

export function gridErrors(rows: GridService[], market?: GridMarket): (string | null)[] {
  const city = market?.city?.trim() || market?.display_name.split(",")[0] || "";
  const words = rows.map((row) => normalized(row.query));
  return rows.map((row, i) => {
    if (!words[i] || Array.from(row.query).length > 200 || /[\u0000-\u001f]/.test(row.query))
      return "Enter a search term of up to 200 characters or remove the service.";
    if (mentions(words[i], city)) return "Leave out the city. We check the area by location.";
    if (words.indexOf(words[i]) !== i) return "Use a different search term for each service.";
    return null;
  });
}

export function validGridRequest(value: unknown, market?: GridMarket): value is GridService[] {
  if (!Array.isArray(value) || value.length < 1 || value.length > 2) return false;
  const lines = new Set<string>();
  for (const row of value) {
    if (!row || typeof row !== "object" || Object.keys(row).sort().join() !== "business_line_id,query"
      || typeof row.business_line_id !== "string" || !row.business_line_id.trim()
      || Array.from(row.business_line_id).length > 120 || typeof row.query !== "string") return false;
    lines.add(normalized(row.business_line_id));
  }
  return lines.size === value.length && !gridErrors(value, market).some(Boolean);
}

/** Only a concrete repair phrase from the confirmed words, not the surrounding location. */
function hvacRepair(queries: string[]) {
  for (const query of queries) {
    const repair = query.match(/\b(?:furnace|heat pump|air condition(?:ing|er)|a\.?c\.?|hvac|heating|boiler|central air|ductless (?:ac|mini[- ]split)|mini[- ]split)\s+repair\b/i);
    if (repair) return repair[0];
  }
  return "HVAC contractor";
}

export function gridServices(market: GridMarket, evidence: string[], queries: string[], edits: GridEdits = {}): GridService[] {
  const profile = catalog.plumbing_hvac;
  if (!profile.countries.includes(market.country_code)) return [];
  const signals = evidence.map((s) => s.replace(/[-_/]+/g, " "));
  return profile.lines.flatMap((line) => {
    if (line.id !== "plumbing" && line.id !== "hvac") return [];
    if (![...line.signals, ...line.services].some((term) => signals.some((s) => mentions(s, term)))) return [];
    const edit = edits[line.id];
    if (edit === null) return [];
    return [{ business_line_id: line.id, query: edit ?? (line.id === "plumbing" ? "plumber" : hvacRepair(queries)) }];
  });
}

export function gridIntent(rows?: GridService[]) {
  return rows?.length ? { local_rank_grid: rows.map((row) => ({ ...row, query: row.query.trim() })) } : {};
}
