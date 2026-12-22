import {searchLabels} from "./search-labels";
import { customerOverview } from "../customer-overview";
import type { CapabilityReport, DeliveryRevision } from "../generated/types";
import { clientActionIds } from "../action-visibility";
import {
  NARRATIVE_REPORT_SCHEMA,
  customerReportVersions,
} from "../customer-report-version";
import {namedPeers, readableBlocks} from "./readability";
import { type Source, type Snapshot, validSheet, blank, original } from "./model";

export function supportsPresentation(schema: string) {
  const versions = Object.values(customerReportVersions).map(([, s]) =>
    String(s),
  );
  return (
    versions.includes(schema) &&
    versions.indexOf(schema) >= versions.indexOf(NARRATIVE_REPORT_SCHEMA)
  );
}
export function displayPage(label: string) {
  return label
    .split(/(\s+|-)/)
    .map((w) =>
      /^(hvac|ac|ca|usa|faq)$/i.test(w)
        ? w.toUpperCase()
        : w.replace(/^\p{L}/u, (c) => c.toUpperCase()),
    )
    .join("");
}
function credential(report: CapabilityReport) {
  const quotes =
    report.landing_page_comparison?.rows[0]?.metrics.credentials.evidence.map(
      (e) => e.quote.trim(),
    ) ?? [];
  const clause = quotes.filter(
    (q) =>
      !/\b(no|not|unlicensed|without|require|must)\b|https?:|[<>]/i.test(q),
  );
  const number = clause
    .map(
      (q) =>
        q.match(
          /\b(?:contractor['’]?s? |state |CSLB )?licen[cs]e\s*(?:(?:number|no\.?)\s*|#\s*|:\s*)[A-Z0-9-]*\d{3,}[A-Z0-9-]*\b/i,
        )?.[0],
    )
    .find(Boolean);
  const quote =
    number ??
    clause.find(
      (q) =>
        q.length < 145 &&
        /^(we (?:are|have)|our team|licensed\b|fully licensed)/i.test(q) &&
        /\b(licensed|certified|insured|accredited)\b/i.test(q),
    );
  return quote ? `Your website states: “${quote}”` : null;
}
export function presentationSources(
  report: CapabilityReport,
  revision: DeliveryRevision,
  site?: import("../service-page").ServiceEvidence,
) {
  const n = report.customer_narrative;
  if (!supportsPresentation(report.schema_version) || !n)
    throw Error("Unsupported report");
  const families: string[] = [];
  const view = customerOverview(
    report,
    clientActionIds(report, revision).map((id) => ({ id })),
    (id) => families.push(id),
    site,
  );
  const sources: Source[] = [
    { id: "title", kind: "title", text: [view.title] },
  ];
  if (view.lead)
    sources.push({
      id: "lead",
      kind: "lead",
      text: [view.lead],
      incomplete:
        !n.search_rows.some((r) =>
          [r.local_pack, r.maps, r.organic].some((p) => p.evidence_refs.length),
        ) && !n.customer_profile.review_count?.evidence_ref,
    });
  const page = n.page_issues.find((p) => p.impact_tier > 0);
  const issues = view.issues.map((issue, i): Source => {
    const family = families[i],
      mapsGap = family.startsWith("maps_gap_"),
      target = family === "restore_site" ? page : null;
    const fix = (s: string) =>
      target
        ? s.replace(target.target_label, () => displayPage(target.target_label))
        : s;
    const action = revision.actions.find((a) =>
      a.id.startsWith(`ac_${family}_`),
    );
    const technical =
      !!action &&
      report.prioritization?.candidates.some(
        (c) =>
          c.input.action_id === action.id && c.technical_finding_ids?.length,
      );
    return {
      id: "issue:" + family,
      kind: "issue",
      technical,
      ...(n.industry?{service:n.industry.services[mapsGap ? "local_edge" : family === "phone_review" ? "align_public_gbp" : family]??"Service pages"}:{}),
      incomplete: target
        ? !target.evidence_refs.length
        : family === "review_market" && n.review_gap.length >= 2
          ? !n.customer_profile.review_count?.evidence_ref
          : mapsGap || ["local_edge","organic_gap","category_gap","service_gap"].includes(family) ? false : !action,
      text: [
        fix(issue.title),
        fix(issue.problem),
        issue.importance,
        issue.remedy,
      ],
    };
  });
  sources.push(...issues);
  if (view.positions?.length)
    sources.push({
      id: "search",
      kind: "search",
      columns: 4,
      incomplete: n.search_rows.some((r) =>
        [r.local_pack, r.maps, r.organic].some(
          (p) => p.status === "not_checked" || !p.evidence_refs.length,
        ),
      ),
      text: [
        "Your position in search",
        view.localEdge ?? "",
        "Search",
        "Local results",
        "Google Maps",
        "Organic search",
        ...view.positions.flatMap((r) => [
          r.query,
          r.local + (r.edge ? " · Just outside the top three" : ""),
          r.maps,
          r.organic + (r.pageOne ? " · Also on page one: " + r.pageOne : ""),
        ]),
      ],
    });
  for (const strength of view.strengths ?? []) {
    const cred = strength === "Your sampled pages include a credential claim.";
    const text = cred ? credential(report) : strength;
    if (!text) continue;
    const key = n.industry && /visible owner reply/.test(text) ? "replies" : cred
      ? "credential"
      : /discount offer/.test(text)
        ? "discount"
        : /rating/.test(text)
          ? "rating"
          : /reviews/.test(text)
            ? "reviews"
            : /same-day/.test(text)
              ? "same-day"
              : "position";
    sources.push({ kind: "strength", id: "strength:" + key, text: [text] });
  }
  const table = view.comparison;
  if (table)
    sources.push({
      id: "comparison",
      kind: "comparison",
      columns: table.businesses.length + 1,
      incomplete: table.rows.some((r) => r.values.includes("Not assessed")),
      text: [
        "Business comparison",
        view.profileScope ?? "",
        "Measure",
        ...table.businesses,
        ...table.rows.flatMap((r) => [r.label, ...r.values]),
      ],
    });
  view.nextSteps.forEach((step, index) => {
    const i = view.stepParents?.[index] ?? index;
    sources.push({
      kind: "step",
      id: "step:" + families[i],
      parent: issues[i].id,
      text: [step],
      incomplete: issues[i].incomplete,
    });
  });
  return sources;
}

// This is the owner editor only. Public links and exports read the immutable
// approved document, never this presentation-default builder.
export function ownerSources(
  report: CapabilityReport,
  revision: DeliveryRevision,
  site?: import("../service-page").ServiceEvidence,
  stored?: Snapshot | null,
) {
  const next=searchLabels(readableBlocks(report,presentationSources(namedPeers(report),revision,site)),report);
  const sheet=stored && {brand:stored.document.brand,edits:stored.edits.items};
  // Older edits may have the wider comparison grid. Never reinterpret its cells
  // using a shorter stride, even if the owner hid the table.
  if (!validSheet(next,sheet ?? {brand:blank, edits:next.map(original)})) {
    return searchLabels(presentationSources(report,revision,site),report);
  }
  return next;
}
