import { it, expect, vi, afterEach } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { renderToBuffer } from "@react-pdf/renderer";
import { PublicPaper } from "@/components/report/presentation/Paper";
import { BrandedShare } from "@/components/report/presentation/BrandedShare";
import { PresentationPDF } from "@/components/report/pdf/PresentationPDF";
import { validateCapabilityReport } from "../validate";
import fixture from "../fixtures/version-matrix/v26.json";
import { initialCapabilityRevision } from "../revision";
import { loadCapabilityOwnerDocument } from "../owner-document";
import { ownerSources } from "./sources";
import { briefSources, mapCopy } from "./brief-sources";
import { briefView } from "./brief-view";
import { warnings } from "./checks";
import {
  forPublicLink,
  blank,
  briefBrand,
  original,
  publish,
  validSheet,
  validBrand,
  type Source,
} from "./model";
import { preparePresentation } from "./prepare";
import { verifySnapshot } from "./store";

const checked = validateCapabilityReport(fixture.report);
if (!checked.ok) throw Error("invalid fixture");
const report = checked.report;
const content = initialCapabilityRevision(report);
const base = ownerSources(report, content);
const row = (rank: number, cid = String(rank)) => ({
  rank,
  cid,
  name: "Business " + cid,
  stars: "",
  reviews: "",
  ref: "ref" + rank,
});
const brand = briefBrand({ ...blank, name: "Studio", contact: "Legacy contact" }, true);
afterEach(() => vi.unstubAllEnvs());

it("counts actual distinct CIDs, keeps the top three, a matched rival and you; never infers a gap from a rank", () => {
  const draw = (places: ReturnType<typeof row>[]) =>
    mapCopy("repair", 8, 0, places, "8", new Set(["ref5"]));
  const rows = [row(1), row(2), row(3), row(4, "3"), row(5), row(6), row(7), row(8)];
  const { title, lines } = draw(rows);
  expect(title).toBe("Search “repair” and 6 businesses come up before yours.");
  expect(lines.filter((x) => x.startsWith("Business"))).toEqual([
    "Business 1",
    "Business 2",
    "Business 3",
    "Business 5",
    "Business 8",
  ]);
  expect(lines.slice(-10)).toEqual(["gap", "2", "", "", "", "you", "8", "Business 8", "", ""]);
  for (const bad of [
    rows.slice(1),
    rows.concat(row(1)),
    rows.map((x) => (x.rank === 2 ? row(2, "") : x)),
  ]) {
    expect(draw(bad).title).toBe("You were #8 on Google Maps for “repair”.");
  }
  expect(mapCopy("repair", 0, 9, [], "a", new Set()).title).toBe("");
  const missed = mapCopy("repair", 0, 12, [row(1)], "a", new Set());
  expect(missed.title).toContain("first 12 results");
  expect(missed.lines.slice(-5)).toEqual(["absent", "12", "", "", ""]);
});
it("never borrows stars or names from another query and uses the matching action first", () => {
  const model = structuredClone(report);
  const text = ["Headline", "", "Search", "Local", "Maps", "Organic"];
  const runs = model.keyword_visibility!.rows.map((r, i) => {
    const position = [18, 4, 12][i];
    text.push(r.query, "—", "#" + position, "Not in top 7");
    return {
      query: r.query,
      results: Array.from({ length: position }, (_, j) => ({
        query: r.query,
        result_type: "maps",
        position: j + 1,
        provider_cid: j + 1 === position ? "12345" : String(j + 1),
        rating: i === 1 ? null : 4.7,
        display_name: i + ":" + j,
      })),
    };
  });
  const blocks: Source[] = [
    base[0],
    {
      kind: "issue",
      id: "issue:local_edge",
      text: ["Work", "For “emergency plumber”, #4", "Reason", "Review the profile"],
    },
    { id: "search", kind: "search", text, columns: 4 },
  ];
  const sources = briefSources(model, blocks, runs);
  expect(sources.find((s) => s.kind === "title")?.text[0]).toContain("emergency plumber");
  const maps = sources.find((s) => s.kind === "maps")!.text;
  expect(maps).toContain("1:0");
  expect(maps).not.toContain("0:0");
  expect(maps).not.toContain("4.7");
  expect(sources.filter((s) => s.kind === "issue")).toHaveLength(1);
  text[12] = "#2";
  text[16] = "#3";
  expect(briefSources(model, blocks, runs)[1].text[0]).toContain("top three for every service");
  text[12] = "—";
  expect(briefSources(model, blocks, runs)[1].text).toEqual(base[0].text);
});
it("protects observations, offers contact only if reachable, checks copy, keeps prices optional", () => {
  const blocks = briefSources(report, base, []);
  const sheet = () => ({ brand, edits: blocks.map(original) });
  expect(validSheet(blocks, sheet())).toBe(true);
  expect(briefView(publish(blocks, sheet())).contact).toBeNull();
  for (const booking of [
    "http://example.com",
    "javascript:alert(1)",
    "https://alex@example.org",
    "https://not a url",
  ]) {
    expect(validBrand({ ...brand, booking })).toBe(false);
  }
  for (const item of blocks.filter((x) => x.locked)) {
    const bad = sheet();
    bad.edits.find((e) => e.id === item.id)!.text[0] = "Other";
    expect(validSheet(blocks, bad)).toBe(false);
  }
  for (const item of blocks.filter((x) => !x.locked)) {
    const edit = original(item);
    edit.text[0] += " #777 near Boston";
    expect(warnings(blocks, edit).length).toBeGreaterThan(0);
  }
  const visible = sheet();
  visible.brand = {
    ...brand,
    email: "test@example.org",
    booking: "https://example.org/meet",
    phone: "+1 402 555 0110",
  };
  const doc = publish(blocks, visible);
  expect(briefView(doc).contact?.links.map((l) => l.label)).toEqual(["Pick a time", "Email", "Call"]);
  expect(briefView(doc).jobs.every((j) => !j.extras)).toBe(true);
  visible.edits.find((e) => e.id === "contact")!.hidden = true;
  const hidden = publish(blocks, visible);
  expect(briefView(hidden).contact).toBeNull();
  expect(JSON.stringify(forPublicLink(hidden))).not.toContain("example.org");
  expect(hidden.brand.email).toBe("test@example.org");
});
it.each(["false", "true"])(
  "preserves approved v1 bytes, share markup and v1 save path with flag %s",
  async (flag) => {
    vi.stubEnv("CLIENT_PRESENTATION_V2_ENABLED", flag);
    const sheet = { brand: blank, edits: base.map(original) };
    const approved = { ...content, status: "approved" as const };
    const { snapshot } = await preparePresentation(report, approved, sheet, base);
    const saved = {
      presentation: snapshot,
      id: crypto.randomUUID(),
      report_id: report.id,
      user_id: content.user_id,
      case_id: content.case_id,
      revision: 1,
      status: approved.status,
      approved_at: report.generated_at,
      content: approved,
    };
    const db = {
      loadCompletedReport: async () => report,
      loadRevision: async () => saved,
      loadSavedIdentity: vi.fn(),
      mapsEvidence: vi.fn(),
    };
    const loaded = await loadCapabilityOwnerDocument(
      db,
      content.user_id,
      content.case_id,
      report.id,
      true,
    );
    expect(db.mapsEvidence).not.toHaveBeenCalled();
    const copy = publish(loaded!.sources!, sheet);
    expect(copy.format).toBe("client_presentation_v1");
    expect(JSON.stringify(copy)).toBe(JSON.stringify(snapshot.document));
    const share = (document: typeof copy) =>
      renderToStaticMarkup(<BrandedShare document={document} token="test" />);
    expect(share(copy)).toBe(share(snapshot.document));
  },
);
it("new presentations opt in, save a single verified document and share it without raw sources", async () => {
  const db = {
    loadCompletedReport: async () => report,
    loadRevision: async () => null,
    loadSavedIdentity: vi.fn(),
    mapsEvidence: vi.fn(async () => []),
  };
  const load = () => loadCapabilityOwnerDocument(db, content.user_id, content.case_id, report.id);
  vi.stubEnv("CLIENT_PRESENTATION_V2_ENABLED", undefined);
  expect((await load())?.sources).toEqual(base);
  expect(db.mapsEvidence).not.toHaveBeenCalled();
  vi.stubEnv("CLIENT_PRESENTATION_V2_ENABLED", "true");
  const blocks = (await load())!.sources!;
  const { preview, snapshot } = await preparePresentation(
    report,
    { ...content, status: "approved" },
    { brand, edits: blocks.map(original) },
    blocks,
  );
  expect(verifySnapshot(snapshot, content.source_checksum).document).toEqual(preview.document);
  expect(snapshot.document.format).toBe("client_presentation_v2");
  const html = renderToStaticMarkup(<PublicPaper document={preview.document} />);
  expect(renderToStaticMarkup(<BrandedShare document={snapshot.document} token="test" />)).toContain(
    html,
  );
  expect(html).not.toMatch(/SearchTrust|payload_checksum|source_refs|snapshot_id|Pick a time/i);
  expect(html).toContain("Legacy contact");
  const pdf = await renderToBuffer(PresentationPDF(snapshot.document));
  expect(pdf.toString("latin1")).toContain("/MediaBox [0 0 612 792]");
});
