import type { CapabilityReport, DeliveryRevision } from "./generated/types";
import { gbpComparisonView, GBP_LABELS } from "./gbp-comparison";
import { LANDING_LABELS } from "./landing-page-comparison";
import { readerTarget } from "./reader-copy";

const issueCopy = {
  restore_site: ["Fix access to important pages", "A checked business page has an access or indexing issue.", "Customers or search engines may be unable to reach the page.", "Confirm and correct the unintended restriction, then check the page again."],
  differentiate_titles: ["Give each page a distinct title", "Several checked pages use the same title.", "A distinct title helps people understand what each page offers.", "Write a different, accurate title for each affected page."],
  align_public_gbp: ["Check your public business details", "Some checked business details differ or are incomplete.", "Inconsistent information can make it harder to contact the right business.", "Confirm the correct details before updating the website or profile."],
  page_type_gap: ["Review what your website covers", "A useful page type appeared on competitor websites but was not found in the pages checked on yours.", "Customers may need that information before deciding to get in touch.", "Check whether an existing page covers that need before planning new content."],
  review_market: ["Recheck how your business appears in search", "The search sample showed a visibility gap.", "The gap shows what to investigate. It does not establish a cause.", "Repeat the comparison before changing the website or business profile."],
} as const;

const priorities = Object.keys(issueCopy);
const coreMetrics = ["rating", "review_count", "reviews_90d", "latest_review"] as const;
const pageMetrics = ["case_study", "portfolio", "credentials", "service_price", "discount", "project_budget"] as const;
const reviewInstruction = "Confirm the business identity to collect reviews.";

export function customerOverview(report: CapabilityReport, visibleActions: ReadonlyArray<DeliveryRevision["actions"][number]>) {
  const ordered = new Map<string, (typeof issueCopy)[keyof typeof issueCopy]>();
  for (const family of priorities) {
    const issue = issueCopy[family as keyof typeof issueCopy];
    if (visibleActions.some(action => action.id.startsWith(`ac_${family}_`))) ordered.set(family, issue);
    if (ordered.size === 3) break;
  }
  const issues = [...ordered.values()].map(([title, problem, importance, remedy]) => ({title, problem, importance, remedy}));
  const gbp = report.gbp_comparison && gbpComparisonView(report.gbp_comparison, true);
  const businesses = gbp?.rows.slice(0, 4) ?? [];
  const table = coreMetrics.map(metric => ({
    label: metric === "latest_review" ? "Most recent review" : GBP_LABELS[metric],
    values: businesses.map((row, index) => {
      if (report.gbp_comparison?.rows[index]?.metrics[metric].reason === "customer_reviews_not_collected") {
        return report.input_manifest.identity_inheritance?.branch === "retained"
          ? "Reviews were not collected for this report." : reviewInstruction;
      }
      return row.metrics.find(item => item.key === metric)?.text ?? "No usable value was available.";
    }),
  }));
  const pages = businesses.map((_, index) => {
    const row = report.landing_page_comparison?.rows[index];
    if (!row || row.eligible_html_count === 0) return "No usable website pages were available to check.";
    const counts = pageMetrics.flatMap(metric => {
      const value = row.metrics[metric];
      return value.status === "observed" ? [`${LANDING_LABELS[metric]}: ${value.count}`] : [];
    });
    return counts.length ? counts.join(" · ") : "The pages checked did not establish any of these elements.";
  });
  const needsIdentity = report.gbp_comparison?.rows[0].metrics.reviews_90d.reason === "customer_reviews_not_collected"
    && report.input_manifest.identity_inheritance?.branch !== "retained";
  const nextSteps = [...issues.map(issue => issue.remedy), ...(needsIdentity ? [reviewInstruction] : [])].slice(0, 3);
  return {
    title: readerTarget(report.title),
    issues,
    comparison: businesses.length ? {
      businesses: businesses.map(row => row.name),
      rows: [...table, {label: "Page evidence", values: pages}],
    } : null,
    nextSteps,
  };
}

export type CustomerOverview = ReturnType<typeof customerOverview>;
