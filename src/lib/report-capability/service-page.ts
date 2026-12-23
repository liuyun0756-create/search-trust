import type { CapabilityReport } from "./generated/types";

function words(text: string) {
  return (text.toLowerCase().match(/[a-z0-9]+/g) ?? []).map(word =>
    /^repip(?:e|es|ing)$/.test(word) ? "repiping" : word === "plumber" ? "plumbing" : word);
}

const recruitment = /\b(?:jobs?|careers?|employment)\b/i;
const excluded = /(?:^|[/_-])(?:careers?|jobs?|employment|blog|news|tag|category|author|_dm)(?:[/_-]|$)/i;
const key = (url: string) => url.replace(/\/$/, "").replace("://www.", "://").toLowerCase();
export type ServiceEvidence = { navigation: string[]; rejected: Set<string>; checked: Set<string>; timedOut?: Set<string>; servicePages?: Set<string> };

// Keep the full inventory on the server. Only the selected, validated URL can enter copy.
export function serviceEvidence(pages: unknown): ServiceEvidence {
  const result: ServiceEvidence = { navigation: [], rejected: new Set(), checked: new Set(), timedOut: new Set() };
  if (!Array.isArray(pages)) return result;
  for (const row of pages) {
    if (!row || typeof row.url !== "string") continue;
    const urls = [row.url, row.final_url].filter((v): v is string => typeof v === "string");
    if (row.error_code === "page_timeout" && !row.status_code)
      result.timedOut?.add(key(row.url));
    const invalid = row.status_code !== 200 || recruitment.test(String(row.h1 ?? "")) ||
      urls.some(u => excluded.test(u));
    for (const url of urls) (invalid ? result.rejected : result.checked).add(key(url));
    if (!invalid && row.page_type === "home" && Array.isArray(row.internal_links)) {
      result.navigation.push(...row.internal_links.filter((v: unknown): v is string => typeof v === "string"));
    }
  }
  return result;
}

function servicePage(report: CapabilityReport, query: string, evidence?: ServiceEvidence) {
  const site = report.input_manifest.snapshots.find(s => s.source_kind === "site");
  const coverage = report.local_entity_coverage;
  const target = coverage?.target_city;
  if (!site || !target) return;
  const city = new Set([...words(target), "near", "me", "contractor"]);
  const service = words(query).filter(word => !city.has(word));
  if (!service.length) return;
  const host = (url: URL) => url.hostname.replace(/^www\./, "");
  const rejected = new Set(evidence?.rejected);
  for (const row of coverage?.evidence ?? []) {
    if (row.snapshot_id === site.snapshot_id && row.location === "h1" && recruitment.test(row.quote))
      rejected.add(key(row.url));
  }
  function safe(value: string) {
    try {
      const page = new URL(value);
      if (page.protocol !== "https:" || page.port || page.username || page.password ||
          page.search || page.hash || !/^\/[a-z0-9_/-]+$/i.test(page.pathname) ||
          excluded.test(page.pathname) || rejected.has(key(page.href)) ||
          host(page) !== host(new URL(report.input_manifest.business.site_url))) return;
      return page;
    } catch { return; }
  }

  // Use only an actual homepage link. Ambiguous or tangential slug matches aren't evidence.
  const linked = new Map<string, URL | null>();
  for (const value of evidence?.navigation ?? []) {
    const url = safe(value);
    if (!url) continue;
    const path = words(url.pathname).filter(w => !city.has(w) && w !== "services").join(" ");
    const other = linked.get(path);
    linked.set(path, other === undefined || (other && key(other.href) === key(url.href)) ? url : null);
  }
  const term = service.join(" ");
  const paths = term === "plumbing" ? ["plumbing repair", "plumbing"]
    : term === "water heater repair" ? [term, "water heater repair and replacement"]
    : [term];
  for (const path of paths) {
    const selected = linked.get(path);
    if (selected) return selected.href;
  }
  // Heating and cooling pages together cover the trade; neither alone is an HVAC hub.
  if (term === "hvac") {
    const heating = linked.get("heating"), cooling = linked.get("air conditioning");
    if (heating && cooling) return heating.href + " and " + cooling.href;
  }
  const matches = new Set<string>();
  for (const row of coverage?.evidence ?? []) {
    if (row.snapshot_id !== site.snapshot_id || row.location !== "title" ||
        !/^\/payload\/selected_pages\/\d+\/deep_snapshot\/title$/.test(row.path)) continue;
    const title = words(row.quote.split(/[|–—]/, 1)[0]);
    if (!service.every(word => title.includes(word))) continue;
    const page = safe(row.url);
    if (!page || (evidence && !evidence.checked.has(key(page.href)))) continue;
    const path = words(page.pathname);
    if (service.some(word => path.includes(word))) matches.add(page.href);
  }
  return matches.size === 1 ? [...matches][0] : undefined;
}

export function pageAction(report: CapabilityReport, query: string, evidence?: ServiceEvidence) {
  const url = servicePage(report, query, evidence);
  if (!url) return 'If you offer “'+query+'”, create a dedicated page if missing, or add a booking link to the existing one.';
  const task = /\brepip(?:e|es|ing)\b/i.test(query)
    ? "explain pipe material options and add a quote request"
    : "describe common repair needs and add a booking link";
  return 'For “'+query+'”, '+task+' on '+url+'.';
}

// Only name a timed-out target as a link to verify, never as a checked page.
export function navigationTarget(report: CapabilityReport, topic: "electrical" | "hvac", site?: ServiceEvidence) {
  const domain = new URL(report.input_manifest.business.site_url).hostname.replace(/^www\./, "");
  for (const link of site?.navigation ?? []) {
    try {
      const url = new URL(link);
      if (url.protocol !== "https:" || url.hostname.replace(/^www\./, "") !== domain ||
          url.port || url.username || url.password || url.hash || url.search ||
          url.pathname.replace(/\/$/, "") !== "/" + topic) continue;
      if (site?.timedOut?.has(key(link)) || site?.checked.has(key(link))) return url.pathname;
    } catch { continue; }
  }
}
