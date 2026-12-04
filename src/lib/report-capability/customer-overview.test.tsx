// @vitest-environment jsdom
import React, {createElement} from "react";
import {readFileSync} from "node:fs";
import {renderToStaticMarkup} from "react-dom/server";
import {renderToBuffer} from "@react-pdf/renderer";
import {expect, it} from "vitest";
import {CapabilityReportDocument} from "@/components/report/CapabilityReportDocument";
import {CapabilitySharedReport} from "@/components/report/CapabilitySharedReport";
import {CapabilityReportPDFDocument} from "@/components/report/pdf/CapabilityReportPDFDocument";
import {buildApprovedCapabilityDelivery} from "./delivery";
import {initialCapabilityRevision} from "./revision";
import {projectCapabilityReport} from "./projection";
import {validateCapabilityReport} from "./validate";

import withReviews from "./fixtures/version-matrix/v23.json";
import withoutReviews from "./fixtures/version-matrix/v23-without-reviews.json";

const internal = /\/payload\/|source_refs|provider_position|req_[a-f0-9]+|latitude|longitude|snapshot_id|Inspect source references|https?:\/\//i;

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

  const owner = renderToStaticMarkup(<CapabilityReportDocument document={ownerClient}/>);
  const share = renderToStaticMarkup(<CapabilitySharedReport token="synthetic-preview" delivery={delivery}/>);
  const article = share.match(/<article\b[\s\S]*?<\/article>/)?.[0];
  expect(article).toBe(owner);
  const advisorHtml = renderToStaticMarkup(<CapabilityReportDocument document={advisor} technicalDetails/>);
  expect(advisorHtml.match(/Inspect source references/g)).toHaveLength(1);

  let text = "";
  const pdf = await renderToBuffer(React.cloneElement(CapabilityReportPDFDocument({delivery}),{
    onRender:(state:unknown)=>{text=pdfText((state as {_INTERNAL__LAYOUT__DATA_:unknown})._INTERNAL__LAYOUT__DATA_);},
  }));
  expect(pdf.subarray(0,4).toString()).toBe("%PDF");
  expect(text).not.toMatch(internal);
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
  expect(ownerClient.customerOverview?.comparison?.rows.at(-1)?.values[0]).toContain("Discount offers: 6");
});
