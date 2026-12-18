import type { CapabilityReport } from "./generated/types";

// A scoped observation from a partial crawl is not a verified site-wide
// mismatch. Only surface the producer's bounded number pair.
const sampled = /^Phone check: call links on ([1-9]\d*) sampled pages dial (\+[1-9]\d{6,14}); Google lists (\+[1-9]\d{6,14})\. One may be a tracking number\. Verify that both reach your business\.$/;

export function phoneReview(report: CapabilityReport) {
  const check = report.contact_checks?.find(c => c.field === "phone");
  if (!check) return null;
  if (check.status === "confirmed" && check.result === "mismatch") {
    const bound = report.evidence.filter(e => check.evidence_ids.includes(e.id));
    const phone = (kind: string) => {
      const values = new Set(bound.filter(e => e.source_kind === kind && typeof e.value === "string"
        && /^\+?[\d .()-]{7,24}$/.test(e.value)).map(e => String(e.value)));
      return values.size === 1 ? [...values][0] : null;
    };
    const site = phone("site"), google = phone("public_gbp");
    return site && google
      ? "Your website lists " + site + ", while your Google profile lists " + google + "."
      : "The phone numbers checked on your website and Google profile differ.";
  }
  if (check.status !== "not_checked" || !["site_content_not_checked", "identity_unresolved"].includes(check.not_checked_reason ?? "")) return null;
  for (const line of report.limitations.flatMap(text => text.split("\n"))) {
    const match = sampled.exec(line);
    if (match && Number(match[1]) >= 2 && match[2] !== match[3])
      return "Call links on " + match[1] + " sampled pages dial " + match[2] + ", while Google lists " + match[3] + ".";
  }
  return null;
}
