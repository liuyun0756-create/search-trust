// @vitest-environment jsdom
import React from "react";
import {readFileSync} from "node:fs";
import {renderToStaticMarkup} from "react-dom/server";
import {renderToBuffer} from "@react-pdf/renderer";
import {expect, it} from "vitest";
import {CapabilityReportDocument} from "@/components/report/CapabilityReportDocument";
import {CapabilitySharedReport} from "@/components/report/CapabilitySharedReport";
import {CapabilityReportPDFDocument} from "@/components/report/pdf/CapabilityReportPDFDocument";
import {customerOverview} from "./customer-overview";
import {buildApprovedCapabilityDelivery} from "./delivery";
import {initialCapabilityRevision} from "./revision";
import {projectCapabilityReport} from "./projection";
import {validateCapabilityReport} from "./validate";

import withReviews from "./fixtures/version-matrix/v23.json";
import withoutReviews from "./fixtures/version-matrix/v23-without-reviews.json";

const internal = /\/payload\/|source_refs|provider_position|req_[a-f0-9]+|latitude|longitude|snapshot_id|Inspect source references|https?:\/\//i;
const internalOperations = /\bbusiness\s+identity\b|\bconfirm\s+(?:the\s+)?identity\b|\bcollected\s+separately\b|\breassessment\b/i;
const pageEvidenceLabels = ["Credential claims", "Discount offers", "Project narratives", "Work showcase sections", "Service pricing", "Project budget"];


function pdfText(node:unknown):string {
  if (!node || typeof node !== "object") return "";
  const elem = node as {type?:string;value?:string;children?:unknown[]};
  return elem.type === "TEXT_INSTANCE" ? elem.value ?? "" : elem.children?.map(pdfText).join(" ") ?? "";
}

async function verifyDelivery(payload:unknown) {
  const checked = validateCapabilityReport(payload);
  if (!checked.ok) throw new Error(checked.code);
  const {report} = checked;
  const content = initialCapabilityRevision(report);
  content.status = "approved";
  const delivery = buildApprovedCapabilityDelivery(report, {
    id:"00000000-0000-4000-8000-000000009999",
    report_id:report.id, user_id:report.input_manifest.user_id, case_id:report.input_manifest.case_id,
    revision:1, status:"approved", approved_at:report.generated_at, content,
  });
  const advisor = projectCapabilityReport(report);
  const ownerClient = projectCapabilityReport(report,content,true);
  expect(JSON.stringify(ownerClient)).toBe(JSON.stringify(delivery.document));
  const sharedOverview = ownerClient.customerOverview;
  expect(sharedOverview?.comparison?.businesses).toHaveLength(4);
  expect(sharedOverview?.issues.length).toBeLessThanOrEqual(3);
  expect(sharedOverview?.nextSteps.length).toBeLessThanOrEqual(3);
  expect(JSON.stringify(ownerClient)).not.toMatch(internal);
  expect(JSON.stringify(ownerClient)).not.toMatch(internalOperations);
  const pageRows = sharedOverview!.comparison!.rows.slice(-pageEvidenceLabels.length);
  expect(pageRows.map(row => row.label)).toEqual(pageEvidenceLabels);
  for (const row of pageRows) expect(row.values).toHaveLength(4);

  const owner = renderToStaticMarkup(<CapabilityReportDocument document={ownerClient}/>);
  const share = renderToStaticMarkup(<CapabilitySharedReport token="synthetic-preview" delivery={delivery}/>);
  const article = share.match(/<article\b[\s\S]*?<\/article>/)?.[0];
  expect(article).toBe(owner);
  expect(owner).not.toMatch(internalOperations);
  const advisorHtml = renderToStaticMarkup(<CapabilityReportDocument document={advisor} technicalDetails/>);
  expect(advisorHtml.match(/Inspect source references/g)).toHaveLength(1);

  let text = "";
  const pdf = await renderToBuffer(React.cloneElement(CapabilityReportPDFDocument({delivery}),{
    onRender:(state:unknown)=>{text=pdfText((state as {_INTERNAL__LAYOUT__DATA_:unknown})._INTERNAL__LAYOUT__DATA_);},
  }));
  expect(pdf.subarray(0,4).toString()).toBe("%PDF");
  expect(text).not.toMatch(internal);
  expect(text).not.toMatch(internalOperations);
  const displayedCopy = [
    sharedOverview!.title, ...sharedOverview!.comparison!.businesses,
    ...sharedOverview!.comparison!.rows.flatMap(row => [row.label,...row.values]),
    ...sharedOverview!.issues.flatMap(issue => [issue.title,issue.problem,issue.importance,issue.remedy]),
    ...sharedOverview!.nextSteps,
  ];
  for (const part of displayedCopy) expect(text.replace(/\s+/g," ")).toContain(part);
  return {ownerClient, advisorHtml, owner};
}

it.each([
  ["with frozen customer reviews",withReviews.report],
  ["without frozen customer reviews",withoutReviews.report],
] as const)("renders the same v23 customer report in owner HTML, share HTML and PDF %s", async (_case, report) => {
  await verifyDelivery(report);
});

it.runIf(Boolean(process.env.SEARCHTRUST_V23_ART_REPORT))("renders the Art Douglas frozen replay on all three surfaces", async () => {
  const payload:unknown = JSON.parse(readFileSync(process.env.SEARCHTRUST_V23_ART_REPORT!,"utf8"));
  const {ownerClient} = await verifyDelivery(payload);
  expect(ownerClient.title).toBe("Art Douglas Plumbing Inc · Local SEO report");
  const overview = ownerClient.customerOverview!;
  expect(overview.issues).toHaveLength(1);
  expect(overview.issues[0].title).toBe("You have fewer reviews than comparable businesses");
  expect(overview.issues[0].problem).toContain("480 total reviews versus 1,883 and 828");
  expect(overview.nextSteps[0]).toBe("Check when your latest reviews were posted and how often you reply.");
  expect(overview.nextSteps[0]).not.toBe(overview.issues[0].remedy);
  expect(overview.issues[0].importance).toContain("may be one reason");
  expect(overview.comparison?.rows.find(row => row.label === "Discount offers")?.values)
    .toEqual(["6", "Not found in sample", "Not found in sample", "Not found in sample"]);
  expect(overview.comparison?.rows.find(row => row.label === "Reviews in the last 90 days")?.values[0])
    .toBe("Not assessed");
});


it("keeps the same page categories for positive, missing and unavailable evidence", () => {
  const checked = validateCapabilityReport(withoutReviews.report);
  if (!checked.ok) throw new Error(checked.code);
  const rows = customerOverview(checked.report, []).comparison!.rows;
  expect(rows.slice(-pageEvidenceLabels.length)).toEqual(pageEvidenceLabels.map(label => ({
    label,
    values: ["Not found in sample", "Not assessed", "Not assessed", "Not assessed"],
  })));
  expect(rows.find(row => row.label === "Reviews in the last 90 days")?.values[0]).toBe("Not assessed");
});

it("uses the approved issues in technical order without padding the list", () => {
  const checked = validateCapabilityReport(withoutReviews.report);
  if (!checked.ok) throw new Error(checked.code);
  const {report} = checked;
  expect(customerOverview(report, []).issues).toEqual([]);
  const issues = customerOverview(report, [{id: "ac_review_market_sample"}, {id: "ac_restore_site_sample"}]).issues;
  expect(issues.map(issue => issue.title)).toEqual([
    "Fix access to important pages", "You have fewer reviews than comparable businesses",
  ]);
  expect(issues[1].problem).toContain("total reviews versus");
  for (const issue of issues) {
    expect(Object.keys(issue)).toEqual(["title", "problem", "importance", "remedy"]);
    expect(issue.importance.match(/[.!?](?=\s|$)/g)).toHaveLength(1);
  }
});


it.each([
  ["review_count", withoutReviews.report, "You have fewer reviews than comparable businesses", "total reviews versus"],
  ["rating", withReviews.report, "Your rating is lower than comparable businesses", "stars versus"],
  ["recent_review_activity", withReviews.report, "Comparable businesses received more reviews recently", "reviews in the last 90 days versus"],
] as const)("ties the priority title and evidence to %s", (metric, payload, title, problem) => {
  const checked = validateCapabilityReport(payload);
  if (!checked.ok) throw new Error(checked.code);
  const {report} = checked;
  const reasons = report.possible_reasons!;
  const item = reasons.items.find(reason => reason.metric === metric);
  if (!item) throw new Error(`Fixture has no ${metric} comparison`);
  const overview = customerOverview({...report, possible_reasons:{...reasons, items:[item]}},
    [{id: "ac_review_market_sample"}]);
  expect(overview.issues).toHaveLength(1);
  expect(overview.issues[0]).toMatchObject({title, problem: expect.stringContaining(problem)});
  expect(overview.nextSteps[0]).not.toBe(overview.issues[0].remedy);
  expect(JSON.stringify(overview)).not.toMatch(internalOperations);
});
