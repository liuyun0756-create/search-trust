import sharp from "sharp";
import { canonicalDigest } from "../../verified-analysis-v22/digest";
import type { CapabilityReport, DeliveryRevision } from "../generated/types";
import { presentationSources } from "./sources";
import { publish, validSheet, type Sheet, type Snapshot } from "./model";
import { warnings } from "./checks";
import { validateDeliveryRevision } from "../validate";

async function cleanLogo(logo: string) {
  if (!logo) return "";
  const image = sharp(Buffer.from(logo.split(",")[1], "base64"), {
    limitInputPixels: 12_000_000,
    failOn: "warning",
  });
  const info = await image.metadata();
  if (
    !["png", "jpeg"].includes(info.format) ||
    !logo.startsWith(`data:image/${info.format};`)
  )
    throw Error("INVALID_LOGO");
  const png = await image
    .rotate()
    .resize(512, 192, { fit: "inside", withoutEnlargement: true })
    .png()
    .toBuffer();
  return "data:image/png;base64," + png.toString("base64");
}

export async function preparePresentation(
  report: CapabilityReport,
  content: DeliveryRevision,
  sheet: Sheet,
  ownerSources?: ReturnType<typeof presentationSources>,
) {
  if (!validateDeliveryRevision(content, report))
    throw Error("INVALID_CONTENT");
  const sources = ownerSources ?? presentationSources(report, content);
  if (
    !validSheet(sources, sheet) ||
    Buffer.byteLength(JSON.stringify(sheet.edits)) > 90000
  )
    throw Error("INVALID_SHEET");
  const document = publish(sources, sheet);
  document.brand.logo = await cleanLogo(document.brand.logo);
  const technical = sheet.edits.some(
    (e) => e.hidden && sources.find((s) => s.id === e.id)?.technical,
  );
  const notes = sheet.edits.flatMap((e) =>
    e.hidden
      ? []
      : warnings(sources, e).map(
          (note) =>
            `${e.text[0]?.slice(0,100) || "Advisor note"}: ${note}`,
        ),
  );
  const snapshot: Snapshot = {
    document,
    document_digest: canonicalDigest(document),
    edits: { items: sheet.edits },
    source_checksum: content.source_checksum,
  };
  const digest = canonicalDigest({
    ...snapshot,
    expected: content.expected_revision,
    report: report.id,
  });
  return { snapshot, preview: { document, digest, technical, notes } };
}
export function checkApproval(
  preview: { digest: string; technical: boolean },
  digest: unknown,
  ack: unknown,
) {
  return preview.digest === digest && (!preview.technical || ack === true);
}
