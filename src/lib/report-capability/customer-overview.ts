import type { CapabilityReport, DeliveryRevision } from "./generated/types";
import { gbpComparisonView, GBP_LABELS } from "./gbp-comparison";
import { readerTarget } from "./reader-copy";

const issueCopy = {
  restore_site: ["Fix access to important pages", "A checked business page has an access or indexing issue.", "Customers may be unable to reach the page when they need your services.", "Correct the unintended restriction and check that the page opens."],
  differentiate_titles: ["Give each page a distinct title", "Several checked pages use the same title.", "Customers may struggle to tell which page offers the service they need.", "Write a different, accurate title for each affected page."],
  align_public_gbp: ["Check your public business details", "Some checked business details differ or are incomplete.", "Customers may call the wrong number or go to the wrong location.", "Verify the details before updating the website or business profile."],
  page_type_gap: ["Review what your website covers", "A useful page type appeared on competitor websites but was not found in the pages checked on yours.", "Customers may need that information before deciding to get in touch.", "Check whether an existing page covers that need before planning new content."],
  review_market: ["Recheck how your business appears in search", "Your business appeared less visibly in the searches checked.", "Customers who miss your listing may contact a competitor first.", "Repeat the comparison before changing the website or business profile."],
} as const;

const priorities = Object.keys(issueCopy) as (keyof typeof issueCopy)[];
const coreMetrics = ["rating", "review_count", "reviews_90d", "latest_review"] as const;
const pageMetrics = [
  ["credentials", "Credential claims"],
  ["discount", "Discount offers"],
  ["case_study", "Project narratives"],
  ["portfolio", "Work showcase sections"],
  ["service_price", "Service pricing"],
  ["project_budget", "Project budget"],
] as const;
const number = new Intl.NumberFormat("en-US");
const list = new Intl.ListFormat("en-US");

function reviewDifference(report: CapabilityReport) {
  const comparison = report.gbp_comparison;
  if (!comparison) return null;
  for (const [reasonMetric, observedMetric, label, title, nextStep] of [
    ["review_count", "review_count", "total reviews", "You have fewer reviews than comparable businesses",
      "Check when your latest reviews were posted and how often you reply."],
    ["rating", "rating", "stars", "Your rating is lower than comparable businesses",
      "Read recent reviews to identify feedback that comes up repeatedly."],
    ["recent_review_activity", "reviews_90d", "reviews in the last 90 days", "Comparable businesses received more reviews recently",
      "Check how often new reviews arrive and how consistently you reply."],
  ] as const) {
    const reason = report.possible_reasons?.items.find(item => item.metric === reasonMetric);
    if (!reason || reason.competitor_indices.length < 2) continue;
    const values = [0, ...reason.competitor_indices].map(index => comparison.rows[index]?.metrics[observedMetric]);
    if (values.some(value => value?.status !== "observed" || typeof value.value !== "number")) continue;
    const [customer, ...competitors] = values.map(value =>
      `${value.lower_bound ? "at least " : ""}${number.format(Number(value.value))}`);
    return {
      title,
      problem: `In the comparison, your profile had ${customer} ${label} versus ${list.format(competitors)} for the sampled competitors.`,
      nextStep,
    };
  }
  return null;
}

export function customerOverview(report: CapabilityReport, visibleActions: ReadonlyArray<Pick<DeliveryRevision["actions"][number], "id">>) {
  const issueEntries = priorities.filter(family => visibleActions.some(action => action.id.startsWith(`ac_${family}_`)))
    .slice(0, 3).map(family => {
      const [title, problem, importance, remedy] = issueCopy[family];
      const comparison = family === "review_market" ? reviewDifference(report) : null;
      return {
        issue: {
          title: comparison?.title ?? title,
          problem: comparison?.problem ?? problem,
          importance: comparison
            ? "The difference may be one reason customers choose a competitor, though the sample cannot establish why businesses rank differently."
            : importance,
          remedy,
        },
        nextStep: comparison?.nextStep ?? remedy,
      };
    });
  const gbp = report.gbp_comparison && gbpComparisonView(report.gbp_comparison, true);
  const businesses = gbp?.rows.slice(0, 4) ?? [];
  const table = coreMetrics.map(metric => ({
    label: metric === "latest_review" ? "Most recent review" : GBP_LABELS[metric],
    values: businesses.map((row, index) => {
      const value = report.gbp_comparison?.rows[index]?.metrics[metric];
      if (value?.status !== "observed") return "Not assessed";
      if (metric === "review_count" && typeof value.value === "number") return number.format(value.value);
      return row.metrics.find(item => item.key === metric)?.text ?? "Not assessed";
    }),
  }));
  const pages = pageMetrics.map(([metric, label]) => ({
    label,
    values: businesses.map((_, index) => {
      const value = report.landing_page_comparison?.rows[index]?.metrics[metric];
      if (value?.status === "observed" && typeof value.count === "number") return number.format(value.count);
      return value?.reason === "not_observed_in_saved_sample" ? "Not found in sample" : "Not assessed";
    }),
  }));
  return {
    title: readerTarget(report.title),
    issues: issueEntries.map(entry => entry.issue),
    comparison: businesses.length ? {
      businesses: businesses.map(row => row.name),
      rows: [...table, ...pages],
    } : null,
    nextSteps: issueEntries.map(entry => entry.nextStep),
  };
}

export type CustomerOverview = ReturnType<typeof customerOverview>;
