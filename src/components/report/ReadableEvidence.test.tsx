// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
import { expect, it } from "vitest";
import { CapabilityReportDocument } from "./CapabilityReportDocument";
import { assessmentText } from "./assessmentText";
import { projectCapabilityReport } from "@/lib/report-capability/projection";
import { validateCapabilityReport } from "@/lib/report-capability/validate";
import fixture from "@/lib/report-capability/fixtures/version-matrix/v26.json";

it("keeps a card per finding but prints a shared limitation only once", () => {
  const result = validateCapabilityReport(fixture.report);
  if (!result.ok) throw Error("bad fixture");
  const doc = projectCapabilityReport(result.report, undefined, false);
  const notice = "Only sampled results were reviewed.";
  doc.limitations.push(notice);
  for (const f of doc.findings) f.limitations.push(notice);
  render(<CapabilityReportDocument technicalDetails document={doc} />);
  const findings = within(screen.getByRole("region", { name: "Findings" }));
  expect(findings.getAllByRole("article")).toHaveLength(doc.findings.length);
  expect(findings.getAllByText("Evidence for this finding")).toHaveLength(
    doc.findings.length,
  );
  expect(
    screen.getAllByText(
      "No cause or business effect is established by this observation.",
    ),
  ).toHaveLength(1);
  expect(
    findings.getByText("plumber · Google Maps: you were #2"),
  ).toBeVisible();
  expect(
    findings.getAllByText("Austin, TX · Aug 28, 2026").length,
  ).toBeGreaterThan(0);
  expect(
    screen.getByRole("region", { name: "Findings" }).textContent,
  ).not.toMatch(
    /rank_source|provider_position|30\.2672|97\.7431|mobile|Fact · Confirmed|Coverage for this finding|Search Console|Analytics/,
  );
  expect(
    screen
      .getByRole("region", { name: "Findings" })
      .querySelector('details a[href^="https://"]'),
  ).not.toBeNull();
  expect(screen.getAllByText(notice)).toHaveLength(1);
});
it("uses one advisor label without losing the reason or relabelling actual absences", () => {
  expect(assessmentText("Not checked: no sample.", true)).toBe(
    "Not assessed: no sample.",
  );
  expect(assessmentText("Not checked: no sample.", false)).toBe(
    "Not checked: no sample.",
  );
  expect(assessmentText("Not seen in 7 pages", true)).toBe(
    "Not seen in 7 pages",
  );
});
