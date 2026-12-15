import { describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { customerOverview } from "./customer-overview";
import { projectCapabilityReport } from "./projection";
import { buildApprovedCapabilityDelivery } from "./delivery";
import { initialCapabilityRevision } from "./revision";
import { validateCapabilityReport } from "./validate";
import fixture from "./fixtures/version-matrix/v24.json";

function reportFixture() {
  const validation = validateCapabilityReport(structuredClone(fixture.report));
  if (!validation.ok) throw new Error("Synthetic v24 fixture must validate");
  return validation.report;
}

describe("v24 customer report", () => {
  it("uses one customer projection in preview, sharing and approved PDF delivery", () => {
    const report = reportFixture();
    const preview = projectCapabilityReport(report, undefined, true);
    const delivery = buildApprovedCapabilityDelivery(report, {
      id: randomUUID(), report_id: report.id, user_id: report.input_manifest.user_id,
      case_id: report.input_manifest.case_id, revision: 1, status: "approved", approved_at: report.generated_at,
      content: { ...initialCapabilityRevision(report), status: "approved" },
    });
    expect(delivery.document.customerOverview).toEqual(preview.customerOverview);
    expect(preview.customerOverview?.positions).toHaveLength(3);
    expect(projectCapabilityReport(report).narrativeDetails).toBeDefined();
    expect(preview).not.toHaveProperty("narrativeDetails");
    expect(JSON.stringify(preview)).not.toMatch(/evidence_refs|provider_position|pages_checked|snapshot_id|business identity|collected separately|reassessment/i);
  });

  it("preserves separate channel positions and leads with a corroborated first-page gap", () => {
    const report = reportFixture();
    const narrative = report.customer_narrative!;
    for (const row of narrative.search_rows) {
      row.local_pack = { ...row.local_pack, status: "observed", position: 2 };
      row.maps = { ...row.maps, status: "observed", position: 1 };
      row.organic = { ...row.organic, status: "not_detected", position: null };
    }
    const overview = customerOverview(report, report.actions);
    expect(overview.lead).toContain("You were #2 in the local results for all three sampled searches");
    expect(overview.lead).toContain("your website was not seen on the sampled first page");
    expect(overview.positions?.[0]).toMatchObject({ local: "#2", maps: "#1" });
  });

  it("shows page elements only when at least two businesses have observed values", () => {
    const report = reportFixture();
    const landing = report.landing_page_comparison!;
    const narrative = report.customer_narrative!;
    for (const row of landing.rows) {
      row.metrics.service_price = { status: "not_checked", reason: "not_observed_in_saved_sample", evidence: [], count: null, lower_bound: false };
      row.metrics.project_budget = { ...row.metrics.service_price };
    }
    const observed = { status: "observed", reason: "saved_positive", evidence: [], count: 1, lower_bound: true } as const;
    landing.rows[0]!.metrics.service_price = { ...observed, evidence: [] };
    landing.rows[1]!.metrics.service_price = { ...observed, evidence: [] };
    landing.rows[0]!.metrics.project_budget = { ...observed, evidence: [] };
    const unchecked = narrative.content_samples[2]!.metrics.service_price;
    unchecked.status = "not_seen";
    unchecked.coverage.pages_checked = 5;
    narrative.content_samples[2]!.metrics.project_budget.status = "not_seen";

    const table = customerOverview(report, report.actions).comparison!;
    expect(table.rows.map(row => row.label)).not.toContain("Project budget");
    expect(table.rows.find(row => row.label === "Service pricing")?.values.slice(0, 3))
      .toEqual(["1", "1", "Not seen in the 5 pages checked"]);
    expect(projectCapabilityReport(reportFixture()).narrativeDetails?.content_samples[0]?.metrics.project_budget.reason)
      .toBeDefined();
  });

  it("formats GBP cells independently of the page element visibility rule", () => {
    const report = reportFixture();
    report.customer_narrative!.customer_profile.rating = {
      value: 5, value_source: "maps", observed_at: report.generated_at, evidence_ref: "rating",
    };
    const rows = report.gbp_comparison!.rows;
    for (const row of rows) row.metrics.reviews_90d.status = "not_checked";
    const competitor = rows[1]!;
    Object.assign(competitor.metrics.rating, { status: "observed", value: 4 });
    Object.assign(competitor.metrics.reviews_90d, { status: "observed", value: 0, lower_bound: true });
    const table = customerOverview(report, report.actions).comparison!;
    expect(table.rows.find(row => row.label === "Rating")?.values.slice(0, 2)).toEqual(["5.0", "4.0"]);
    const recent = table.rows.find(row => row.values.includes("None in the sample"));
    expect(recent?.values.slice(0, 2)).toEqual(["Not assessed", "None in the sample"]);
  });

  it("turns a corroborated Maps review gap into an issue and matching next step without a legacy action", () => {
    const report = reportFixture();
    const narrative = report.customer_narrative!;
    narrative.review_gap = [569, 201, 29];
    narrative.customer_profile.review_count = {
      value: 10, value_source: "maps", observed_at: report.generated_at, evidence_ref: "maps",
    };
    report.possible_reasons = { schema_version: "possible_reasons_v1", status: "not_assessed", items: [] };
    const overview = customerOverview(report, []);
    expect(overview.issues[0]).toMatchObject({
      title: "You have fewer reviews than comparable businesses",
      problem: "You had 10 reviews, compared with 29–569 for the three sampled businesses.",
      remedy: "Ask recent customers for a Google review and reply to every review.",
    });
    expect(overview.nextSteps).toEqual([overview.issues[0]?.remedy]);
    narrative.review_gap = [];
    expect(customerOverview(report, []).issues).toEqual([]);
  });

  it.each([
    [404, "Restore the page, or redirect it to the closest working service page."],
    [500, "Fix the HTTP error and verify the page opens."],
    [null, "Correct the unintended restriction and check that the page opens."],
  ])("uses the correct remedy and next step for HTTP %s", (http_status, remedy) => {
    const report = reportFixture();
    report.customer_narrative!.page_issues = [{
      http_status, target_path: "/repair", target_label: "Repair", impact_tier: 5,
      role_proof: "service", evidence_refs: ["page"],
    }];
    const overview = customerOverview(report, [{ id: "ac_restore_site_test" }]);
    expect(overview.issues[0]?.remedy).toBe(remedy);
    expect(overview.nextSteps[0]).toBe(remedy);
  });

  it("keeps technical collection errors and redirect targets exclusively in the advisor projection", () => {
    const report = reportFixture();
    report.customer_narrative!.content_samples[1]!.site_failure = {
      exception_type: "SiteInventoryCollectionError", http_status: 503, redirect_target: "example.test/old-page",
    };
    const advisor = projectCapabilityReport(report).narrativeDetails;
    expect(advisor?.content_samples[1]?.site_failure).toMatchObject({ http_status:503 });
    expect(JSON.stringify(projectCapabilityReport(report, undefined, true))).not.toMatch(/SiteInventoryCollectionError|old-page|503/);
  });
});
