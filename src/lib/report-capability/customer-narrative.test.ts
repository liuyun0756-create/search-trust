import { describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { customerOverview } from "./customer-overview";
import { projectCapabilityReport } from "./projection";
import { buildApprovedCapabilityDelivery } from "./delivery";
import { initialCapabilityRevision } from "./revision";
import { validateCapabilityReport } from "./validate";
import fixture from "./fixtures/version-matrix/v24.json";

function reportFixture() {
  const validation = validateCapabilityReport(fixture.report);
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

  it("drops all-unassessed rows and keeps a bounded non-observation", () => {
    const report = reportFixture();
    for (const row of report.landing_page_comparison!.rows) {
      row.metrics.service_price = { status:"not_checked", reason:"not_observed_in_saved_sample", evidence:[], count:null, lower_bound:false };
      row.metrics.project_budget = { ...row.metrics.service_price };
    }
    for (const sample of report.customer_narrative!.content_samples) {
      sample.metrics.service_price.status = "not_assessed";
      sample.metrics.project_budget.status = "not_assessed";
    }
    const metric = report.customer_narrative!.content_samples[0]!.metrics.project_budget;
    metric.status = "not_seen";
    metric.coverage.pages_checked = 5;
    const table = customerOverview(report, report.actions).comparison!;
    expect(table.rows.map(row => row.label)).not.toContain("Service pricing");
    expect(table.rows.find(row => row.label === "Project budget")?.values[0]).toBe("Not seen in the 5 pages checked");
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
