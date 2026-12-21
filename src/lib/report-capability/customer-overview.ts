import {industryIssues,industryRows} from "./industry-view";
import type { CapabilityReport, DeliveryRevision } from "./generated/types";
import { gbpComparisonView, GBP_LABELS } from "./gbp-comparison";
import { narrativeCopy, reviewGapFact, reviewLeader } from "./customer-narrative";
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

export function customerOverview(report: CapabilityReport, visibleActions: ReadonlyArray<Pick<DeliveryRevision["actions"][number], "id">>, onFamily?: (family: string) => void, site?: import("./service-page").ServiceEvidence) {
  const narrative = report.customer_narrative;
  const pageFixes = narrative?.page_issues.filter(issue => issue.impact_tier > 0) ?? [];
  const reviewGap = narrative ? reviewGapFact(narrative) : "";
  const ordered = narrative ? [...priorities].sort((a, b) => {
    const impact = (family: typeof a) => {
      if (family === "restore_site") return pageFixes[0]?.impact_tier ?? 0;
      if (family === "review_market") return reviewGap
        || narrative.search_rows.some(row => row.organic.status === "not_detected") ? 3 : 1;
      if (family === "align_public_gbp") return 4;
      return 2;
    };
    return impact(b) - impact(a);
  }) : priorities;
  const candidates = ordered.filter(family => (family === "review_market" && reviewGap)
    || visibleActions.some(action => action.id.startsWith(`ac_${family}_`)))
    .filter(family => !narrative || family !== "restore_site" || pageFixes.length > 0)
    .slice(0, narrative?.industry?priorities.length:3).map(family => {
      const [title, problem, importance, remedy] = issueCopy[family];
      const comparison = family !== "review_market" ? null : reviewGap ? {
        title: "You have fewer reviews than comparable businesses",
        problem: reviewGap.replace(/^you /, "You ") + ".",
        nextStep: "Ask recent customers for a Google review and reply to every review.",
      } : reviewDifference(report);
      const page = family === "restore_site" ? pageFixes[0] : undefined;
      const issueRemedy = page?.http_status === 404
        ? "Restore the page, or redirect it to the closest working service page."
        : page?.http_status
          ? "Fix the HTTP error and verify the page opens."
          : narrative && comparison ? comparison.nextStep : remedy;
      const label = page ? page.target_label.replace(/\s+/g, " ").trim() : "";
      const target = page ? `${label} (${page.target_path})` : "";
      const duplicatePaths = narrative && family === "differentiate_titles" ? report.actions
        .filter(action => action.id.startsWith("ac_differentiate_titles_"))
        .flatMap(action => action.target.split("\n")).flatMap(value => {
          try {
            const url = new URL(value);
            return url.origin === new URL(report.input_manifest.business.site_url).origin ? [url.pathname] : [];
          } catch { return []; }
        }).filter((path, index, paths) => paths.indexOf(path) === index).slice(0, 2) : [];
      return {
        family,issue: {
          title: page ? `Fix access to ${label}` : comparison?.title ?? title,
          problem: page ? `Your ${target} page ${page.http_status ? `returned HTTP ${page.http_status}` : "asked search engines to leave it out"} when checked.` : duplicatePaths.length > 1 ? `${list.format(duplicatePaths)} used the same page title when checked.` : comparison?.problem ?? problem,
          importance: comparison
            ? "The difference may be one reason customers choose a competitor, though the sample cannot establish why businesses rank differently."
            : importance,
          remedy: issueRemedy,
        },
        nextStep: comparison?.nextStep ?? issueRemedy,
      };
    });
  const issueEntries=industryIssues(report,candidates,site);
  issueEntries.forEach(entry=>onFamily?.(entry.family));
  const gbp = report.gbp_comparison && gbpComparisonView(report.gbp_comparison, true);
  const businesses = gbp?.rows.slice(0, 4) ?? [];
  const table = coreMetrics.map(metric => ({
    label: metric === "latest_review" ? "Most recent review" : GBP_LABELS[metric],
    values: businesses.map((row, index) => {
      const profile = index === 0 && (metric === "rating" || metric === "review_count")
        ? narrative?.customer_profile[metric] : undefined;
      if (index === 0 && narrative && (metric === "rating" || metric === "review_count"))
        return profile ? (metric === "rating" ? profile.value.toFixed(1) : number.format(profile.value)) : "Not assessed";
      const value = report.gbp_comparison?.rows[index]?.metrics[metric];
      if (value?.status !== "observed") return "Not assessed";
      if (narrative && metric === "rating" && typeof value.value === "number") return value.value.toFixed(1);
      if (narrative && metric === "reviews_90d" && value.value === 0) return "None in the sample";
      if (metric === "review_count" && typeof value.value === "number") return number.format(value.value);
      return row.metrics.find(item => item.key === metric)?.text ?? "Not assessed";
    }),
  }));
  const pages = pageMetrics.flatMap(([metric, label]) => {
    if(narrative?.industry && !narrative.industry.page_signals.includes(metric))return [];
    const observedCount = businesses.filter((_, index) =>
      report.landing_page_comparison?.rows[index]?.metrics[metric]?.status === "observed").length;
    if (narrative && observedCount < 2) return [];
    return [{
      label,
      values: businesses.map((_, index) => {
        const value = report.landing_page_comparison?.rows[index]?.metrics[metric];
        if (value?.status === "observed" && typeof value.count === "number") return number.format(value.count);
        if (narrative) {
          const measured = narrative.content_samples[index]?.metrics[metric];
          return measured?.status === "not_seen" ? `Not seen in the ${measured.coverage.pages_checked} pages checked` : "Not assessed";
        }
        return value?.reason === "not_observed_in_saved_sample" ? "Not found in sample" : "Not assessed";
      }),
    }];
  });
  return {
    ...(narrative ? narrativeCopy(report, narrative) : {}),
    title: readerTarget(report.title) + (narrative && reviewLeader(narrative) ? " · You lead the comparison in Google reviews" : ""),
    issues: issueEntries.map(entry => entry.issue),
    comparison: businesses.length ? {
      businesses: businesses.map(row => row.name),
      rows: [...table.filter(row => !narrative || row.values.some(value => value !== "Not assessed")), ...industryRows(report), ...pages],
    } : null,
    nextSteps: issueEntries.flatMap(entry => entry.nextStep ? [entry.nextStep] : []),
    ...(issueEntries.some(entry => !entry.nextStep)
      ? { stepParents: issueEntries.flatMap((entry, index) => entry.nextStep ? [index] : []) }
      : {}),
  };
}

export type CustomerOverview = ReturnType<typeof customerOverview>;
