import type { CapabilityReport } from "./generated/types";

function words(text: string) {
  return (text.toLowerCase().match(/[a-z0-9]+/g) ?? []).map(word =>
    /^repip(?:e|es|ing)$/.test(word) ? "repiping" : word);
}

// Never synthesize a slug or promote an unbound URL from a competitor or a query result.
function servicePage(report: CapabilityReport, query: string) {
  const coverage = report.local_entity_coverage;
  if (!coverage?.target_city) return;
  const city = new Set(words(coverage.target_city));
  const service = words(query).filter(word => !city.has(word));
  if (!service.length) return;
  const site = report.input_manifest.snapshots.find(s => s.source_kind === "site");
  const host = (url: URL) => url.hostname.replace(/^www\./, "");
  const matches = new Set<string>();
  for (const row of coverage.evidence) {
    if (!site || row.snapshot_id !== site.snapshot_id || row.location !== "title" ||
        !/^\/payload\/selected_pages\/\d+\/deep_snapshot\/title$/.test(row.path)) continue;
    const title = words(row.quote.split(/[|–—]/, 1)[0]);
    if (!service.every(word => title.includes(word))) continue;
    try {
      const page = new URL(row.url);
      if (page.protocol !== "https:" || page.port || page.username || page.password ||
          page.search || page.hash || !/^\/[a-z0-9_/-]+$/i.test(page.pathname) ||
          /\/(blog|news|tag|category|author|_dm)(\/|$)/i.test(page.pathname) ||
          host(page) !== host(new URL(report.input_manifest.business.site_url))) continue;
      const path = words(page.pathname);
      if (service.some(word => path.includes(word))) matches.add(page.href);
    } catch { continue; }
  }
  return matches.size === 1 ? [...matches][0] : undefined;
}

export function pageAction(report: CapabilityReport, query: string) {
  const url = servicePage(report, query);
  if (!url) return 'If you offer “'+query+'”, create a dedicated page if missing, or add a booking link to the existing one.';
  const task = /\brepip(?:e|es|ing)\b/i.test(query)
    ? "explain pipe material options and add a quote request"
    : "describe common repair needs and add a booking link";
  return 'For “'+query+'”, '+task+' on '+url+'.';
}
