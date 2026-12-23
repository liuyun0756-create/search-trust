import type { CapabilityReport } from "../generated/types";

// Only the presence of the search term on the business's own checked pages
// leaves this module. Neither raw site copy nor the URLs go to the browser.
function normalized(s: string) {
  return s
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}
export function topic(query: string, city: string) {
  const q = normalized(query).replace(/ near me$/, "");
  const suffix = " " + normalized(city);
  return q.endsWith(suffix) ? q.slice(0, -suffix.length) : q;
}

export function confirmedService(report: CapabilityReport, query: string, pages?: ReadonlySet<string>) {
  const { business, target_market } = report.input_manifest;
  return (
    !!pages?.has(query) ||
    (!!business.confirmed_at &&
      topic(business.primary_service, target_market?.city ?? "") ===
        topic(query, target_market?.city ?? ""))
  );
}

export function advisorServiceNotes(report: CapabilityReport, pages?: ReadonlySet<string>) {
  return (report.customer_narrative?.search_rows ?? []).flatMap((r) =>
    [r.organic, r.maps, r.local_pack].every((hit) => hit.status === "not_detected") &&
    !confirmedService(report, r.query, pages)
      ? ["Verify service coverage for “" + r.query + "” with the business before proposing work."]
      : [],
  );
}

export function briefServicePages(
  report: CapabilityReport,
  pages: unknown,
  selected: Record<string, unknown>,
) {
  const matched = new Set<string>();
  if (!Array.isArray(pages)) return matched;
  const manifest = report.input_manifest;
  const host = new URL(manifest.business.site_url).hostname.replace(/^www\./, "");
  const city = manifest.target_market?.city ?? "";
  const clean = (s: string) => s.replace(/\/$/, "");
  const text = new Map<string, string>();
  for (const [key, url] of Object.entries(selected)) {
    if (!/^url\d+$/.test(key) || typeof url !== "string") continue;
    const copy = selected["copy" + key.slice(3)];
    if (typeof copy === "string") text.set(clean(url), normalized(copy));
  }
  for (const page of pages) {
    if (
      page?.status_code !== 200 ||
      page.error_code ||
      page.structural_truncated ||
      typeof page.url !== "string" ||
      /\b(jobs?|careers?|employment)\b/i.test(page.h1 ?? "")
    )
      continue;
    const url = page.final_url || page.url;
    if (typeof url !== "string" || !URL.canParse(url) || !URL.canParse(page.url)) continue;
    const dest = new URL(url);
    if (
      [dest, new URL(page.url)].some(
        (u) =>
          u.hostname.replace(/^www\./, "") !== host ||
          !/^https?:$/.test(u.protocol) ||
          u.search ||
          u.hash ||
          /(?:^|[/_-])(jobs?|careers?|blog|category|tag|news|employment|_dm)(?:[/_-]|$)/i.test(
            u.pathname,
          ),
      )
    )
      continue;
    const path = normalized(dest.pathname);
    const primary = normalized(manifest.business.primary_service);
    for (const row of report.keyword_visibility?.rows ?? []) {
      const term = topic(row.query, city);
      if (!term) continue;
      const phrase = (t: string) => (" " + t + " ").includes(" " + term + " ");
      const title = normalized(String(page.title ?? ""));
      const h1 = normalized(String(page.h1 ?? ""));
      // A verified primary trade may have a hub tagged Article, e.g. /hvac.
      // Do not infer an additional trade from an ambiguous slug or category.
      if (
        term === primary &&
        path === primary.replace(/ contractor$/, "") &&
        (phrase(h1) || phrase(title))
      ) {
        matched.add(row.query);
      }
      if (!["service_detail", "service_index"].includes(page.page_type)) continue;
      const copy = text.get(clean(page.url)) ?? "";
      if (
        phrase(title) ||
        phrase(h1) ||
        phrase(path) ||
        phrase(copy) ||
        (term === "plumber" && /\bplumbing\b/.test(path)) ||
        (term.endsWith(" services") && path === term.slice(0, -9))
      )
        matched.add(row.query);
    }
  }
  return matched;
}

// PostgREST can project individual paths, avoiding the HTML/archives in
// selected_pages. The site inventory has a maximum of 50 deep pages.
// Keep each encoded request well below proxy URL limits.
export function briefPageFields(start: 0 | 25) {
  return Array.from({ length: 25 }, (_, i) => {
    const n = start + i;
    const path = "normalized_payload->selected_pages->" + n;
    return "url" + n + ":" + path + "->>url,copy" + n + ":" + path + "->deep_snapshot->>text";
  }).join(",");
}
