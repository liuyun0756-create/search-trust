import type { PreflightResponse } from "./contracts";
import { branchEvidence, profileConflict } from "./domain-conflict";

function normalized(text: string) {
  return text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

// A site extraction candidate can be the company name (e.g. a heading).
// GBP categories are ordered, but only belong to their own listing.
export function primaryService(preflight: PreflightResponse, index = 0) {
  const candidate = preflight.identity_candidates[index];
  const listing = candidate?.business.public_gbp_url;
  const names = preflight.identity_candidates.flatMap(c => [
    c.business.business_name,
    ...c.field_comparisons.filter(f => f.field === "business_name").flatMap(f => [f.site_value, f.gbp_value]),
  ]).map(n => normalized(n ?? "")).filter(Boolean);
  const usable = (text: string) => text.trim().length <= 200 && normalized(text) &&
    !names.some(name => (" " + normalized(text) + " ").includes(" " + name + " "));
  const hints = preflight.target_keyword_suggestions?.items ?? [];
  if (listing && !profileConflict(preflight, listing)) {
    const category = hints.find(h => h.source === "matched_gbp_category" && h.profile_url &&
      (listing.replace(/\/$/, "") === h.profile_url.replace(/\/$/, "") ||
        ["CID", "Place ID"].includes(branchEvidence(preflight, index, h.profile_url) ?? "")) && usable(h.text));
    if (category) return category.text.trim();
  }
  // A structured service is more specific than a generic navigation line.
  const structured = preflight.service_candidates.find(c =>
    !/public GBP category/i.test(c.evidence_summary) && usable(c.value) &&
    !/^(?:services offered by|welcome to)\b/i.test(c.value));
  if (structured) return structured.value.trim();
  const site = hints.find(h => h.source === "site_service_link" && usable(h.text)) ??
    hints.find(h => (h.source === "site_h1" || h.source === "site_title") && usable(h.text));
  return site?.text.trim() ?? "";
}
