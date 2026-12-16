import { expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { PublicPaper } from "@/components/report/presentation/Paper";
import fixture from "../fixtures/version-matrix/v24.json";
import { validateCapabilityReport } from "../validate";
import { initialCapabilityRevision } from "../revision";
import { presentationSources } from "./sources";
import { original, blank } from "./model";
import { preparePresentation, checkApproval } from "./prepare";
import { verifySnapshot } from "./store";
import { buildApprovedCapabilityDelivery } from "../delivery";

function setup() {
  const parsed = validateCapabilityReport(fixture.report);
  if (!parsed.ok) throw Error("bad fixture");
  const report = parsed.report;
  const content = initialCapabilityRevision(report);
  const sheet = {
    brand: { ...blank, name: "Example studio" },
    edits: presentationSources(report, content).map(original),
  };
  return { report, content, sheet };
}
it("requires the preview to match, warns without vetoing copy and pins only visible content", async () => {
  const { report, content, sheet } = setup();
  const hide = sheet.edits[1];
  hide.hidden = true;
  hide.text[0] = "Hidden item";
  sheet.edits[0].text[0] = "Changed Inc · Local SEO report";
  const { preview } = await preparePresentation(report, content, sheet);
  expect(preview.notes.length).toBeGreaterThan(0);
  content.status = "approved";
  const { snapshot, preview: approved } = await preparePresentation(
    report,
    content,
    sheet,
  );
  expect(checkApproval(approved, preview.digest, true)).toBe(true);
  expect(
    checkApproval({ ...approved, technical: true }, preview.digest, false),
  ).toBe(false);
  const saved = {
    revision: 1,
    id: crypto.randomUUID(),
    report_id: report.id,
    case_id: content.case_id,
    user_id: content.user_id,
    status: "approved" as const,
    approved_at: new Date().toISOString(),
    content,
  };
  expect(buildApprovedCapabilityDelivery(report, saved)).not.toHaveProperty(
    "presentation",
  );
  const pinned = buildApprovedCapabilityDelivery(report, {
    ...saved,
    presentation: snapshot,
  });
  expect(pinned.presentation).toEqual(preview.document);
  const html = renderToStaticMarkup(
    <PublicPaper document={pinned.presentation!} />,
  );
  expect(html).toContain("Example studio");
  expect(html).not.toMatch(
    /SearchTrust|Hidden item|Advisor added|Needs verification|source_checksum|snapshot_id/i,
  );
  sheet.brand.name = "A different brand";
  const changed = await preparePresentation(report, content, sheet);
  expect(checkApproval(changed.preview, preview.digest, true)).toBe(false);
  expect(() =>
    verifySnapshot(
      { ...snapshot, document: changed.snapshot.document },
      content.source_checksum,
    ),
  ).toThrow();
  expect(() => verifySnapshot(snapshot, "wrong source")).toThrow();
});
it("does not accept new system keys, invalid image bytes or platform branding", async () => {
  const { report, content, sheet } = setup();
  sheet.brand.logo = "data:image/png;base64,Zm9v";
  await expect(preparePresentation(report, content, sheet)).rejects.toThrow();
  sheet.brand.logo = "";
  sheet.brand.name = "SearchTrust";
  await expect(preparePresentation(report, content, sheet)).rejects.toThrow();
  sheet.brand.name = "Studio";
  sheet.edits[0].id = "issue:forged";
  await expect(preparePresentation(report, content, sheet)).rejects.toThrow();
});
