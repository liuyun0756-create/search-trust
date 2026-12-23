import { cloneElement } from "react";
import sharp from "sharp";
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
import { advisorServiceNotes, briefServicePages } from "./brief-services";
import { briefSources, mapCopy, reviewReason } from "./brief-sources";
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
  const sources = briefSources(
    model,
    blocks,
    runs,
    new Set(["emergency plumber", "water heater repair"]),
  );
  expect(sources.find((s) => s.kind === "title")?.text[0]).toContain("emergency plumber");
  const maps = sources.find((s) => s.kind === "maps")!.text;
  expect(maps).toContain("1:0");
  expect(maps).not.toContain("0:0");
  expect(maps).not.toContain("4.7");
  expect(sources.filter((s) => s.kind === "issue")).toHaveLength(1);
  text[12] = "#2";
  text[16] = "#3";
  expect(
    briefSources(model, blocks, runs, new Set(["emergency plumber", "water heater repair"]))[1].text[0],
  ).toContain("top three for every service");
  text[12] = "—";
  expect(
    briefSources(model, blocks, runs, new Set(["emergency plumber", "water heater repair"]))[1].text,
  ).toEqual(base[0].text);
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

function rankingFixture(terms: string[], ranks: string[]) {
  const model = structuredClone(report);
  const kw = model.keyword_visibility!;
  model.input_manifest.target_market!.city = "Omaha";
  model.input_manifest.business.primary_service = "HVAC contractor";
  terms.forEach((query, i) => {
    kw.rows[i] = { ...kw.rows[0], query };
  });
  const search: Source = {
    id: "search",
    kind: "search",
    columns: 4,
    text: [
      "Positions",
      "",
      "Search",
      "Local",
      "Maps",
      "Website",
      ...terms.flatMap((q, i) => [q, "—", ranks[i], "Not in top 9"]),
    ],
  };
  const issue = (family: string, i: number): Source => ({
    kind: "issue",
    id: "issue:" + family,
    text: [
      "For “" + terms[i] + "”",
      "For “" + terms[i] + "”, your business did not appear on page one.",
      "Why",
      "Verify service coverage",
    ],
  });
  const sources = (jobs: Source[], pages: string[] = [], runs: unknown[] = []) =>
    briefSources(model, [base[0], ...jobs, search], runs, new Set(pages));
  const view = (...args: Parameters<typeof sources>) => {
    const list = sources(...args);
    return briefView(publish(list, { brand, edits: list.map(original) }));
  };
  return { model, issue, sources, view };
}

it("Burton: an unverified service and near me cannot headline; a confirmed trade beats an unrelated larger gap", () => {
  const terms = [
    "electrical services Omaha",
    "HVAC contractor near me",
    "HVAC contractor Omaha",
    "duct cleaning Omaha",
  ];
  const { model, issue, view } = rankingFixture(terms, ["Not in top 20", "#6", "#5", "#8"]);
  const jobs = [issue("service_gap", 0), issue("organic_gap", 1), issue("local_edge", 2)];
  const site = [terms[1], terms[3]];
  const result = view(jobs, site);
  expect(result.title).toBe("You were #5 on Google Maps for “HVAC contractor Omaha”.");
  expect(result.lead).not.toMatch(/duct cleaning|electrical services|near me/);
  expect(result.jobs.map((j) => j.name)).toEqual([
    "Update your Google profile for “HVAC contractor Omaha”",
    "Improve your HVAC contractor page",
  ]);
  expect(result.jobs[1].why).toContain("HVAC contractor near me");
  expect(result.jobs[1].why).toContain("#6");
  expect(result.jobs[1].deliver).toBe(
    "Your service page rewritten around what customers ask for, with areas served and a clear way to book.",
  );
  expect(view(jobs.slice(0, 2), site).title).toContain("duct cleaning Omaha");
  const verified = view(jobs, [...site, terms[0]]);
  expect(verified.title).toContain("electrical services Omaha");
  expect(verified.jobs[0].name).toContain("electrical services Omaha");
  expect(JSON.stringify(verified)).not.toMatch(/Verify service coverage|page brief/i);
  model.input_manifest.business.primary_service = "Electrical services";
  expect(view(jobs, site).jobs[0].deliver).toContain("A new service page");
  expect(view(jobs, site).title).toContain("first 20");
});

it("does not count Article-only paths, foreign sites or unchecked pages as proof of another trade", () => {
  const terms = ["electrical services Omaha", "HVAC contractor near me", "furnace repair Omaha"];
  const { model } = rankingFixture(terms, ["Not in top 20", "#6", "#5"]);
  const host = "https://example.test";
  const electric = {
    url: host + "/electrical",
    status_code: 200,
    page_type: "blog_post",
    title: "Electricians in Omaha",
  };
  const hvac = {
    url: host + "/hvac",
    status_code: 200,
    page_type: "blog_post",
    h1: "HVAC Contractor in Omaha",
  };
  const page = { url: host + "/residential-hvac", status_code: 200, page_type: "service_detail" };
  const body = { url0: page.url, copy0: "Furnace repair and replacement." };
  const none = [
    electric,
    { ...electric, url: "https://other.test/electrical", page_type: "service_detail" },
    { ...page, status_code: 404 },
  ];
  expect(briefServicePages(model, none, body).size).toBe(0);
  const hit = briefServicePages(model, [electric, hvac, page], body);
  expect([...hit]).toEqual(terms.slice(1));
  expect(
    briefServicePages(model, [{ ...electric, page_type: "service_detail" }], {}).has(terms[0]),
  ).toBe(true);
  const row = model.customer_narrative!.search_rows[0];
  row.query = terms[0];
  row.organic.status = row.maps.status = row.local_pack.status = "not_detected";
  expect(advisorServiceNotes(model, hit)).toContain(
    "Verify service coverage for “electrical services Omaha” with the business before proposing work.",
  );
  expect(advisorServiceNotes(model, new Set(terms))).not.toContainEqual(
    expect.stringContaining(terms[0]),
  );
});

it("falls through to eligible work, not a verification task or an unsupported review pitch", () => {
  const { issue, view } = rankingFixture(
    ["electrical services Omaha", "HVAC contractor Omaha"],
    ["Not in top 20", "#5"],
  );
  const jobs = [
    issue("service_gap", 0),
    issue("review_market", 0),
    issue("organic_gap", 1),
    issue("differentiate_titles", 1),
  ];
  const r = view(jobs);
  expect(r.jobs).toHaveLength(2);
  expect(r.jobs[0].deliver).toMatch(/A new service page/);
  expect(r.jobs[1].name).toBe("Give each page a distinct title");
});

it("prioritizes the strongest supported 90-day contrast, never ranks overlapping lower bounds", () => {
  const row = report.gbp_comparison!.rows[0];
  const make = (name: string, n: number, bound: boolean, total: number) => ({
    ...row,
    name,
    metrics: {
      reviews_90d: { ...row.metrics.reviews_90d, value: n, lower_bound: bound },
      review_count: { ...row.metrics.review_count, value: total, lower_bound: false },
    },
  });
  const me = make("Patriot", 3, false, 143),
    peer = make("National Furnace & Air Conditioning", 30, true, 501);
  expect(reviewReason([me, make("Action", 24, true, 1229), peer])).toBe(
    "You had 3 new reviews in 90 days; National Furnace & Air Conditioning had at least 30.",
  );
  expect(reviewReason([make("Customer", 3, true, 143), peer])).toContain("143 total Google reviews");
  expect(reviewReason([make("Burton", 30, true, 8080), peer])).toBe("");
  expect(reviewReason([make("Burton", 30, false, 8080), peer])).toBe("");
  peer.metrics.reviews_90d.sampled_at = "2024-01-01T00:00:00Z";
  expect(reviewReason([me, peer])).toContain("143 total");
  const recent = (kind: string, value: string) =>
    briefView({
      format: "client_presentation_v2",
      brand,
      blocks: [{ kind: "reviews", text: ["", "You", value, kind, "Peer", "30", "at least"] }],
    }).recent;
  expect(recent("exact", "3")[0].tone).toBe("behind");
  expect(recent("at least", "30")[0].tone).toBe("positive");
  expect(recent("exact", "30")[0].tone).toBe("positive");
});

it("uses a reliable same-query #1 only if there is no matched peer; never assigns our own CID", () => {
  const q = ["drain cleaning Lincoln", "duct cleaning Omaha", "AC repair Omaha"];
  const { view } = rankingFixture(q, ["#4", "#8", "#1"]);
  const saved = (query: string, name: string, cid: string) => ({
    query,
    results: [{ query, position: 1, provider_cid: cid, display_name: name, result_type: "maps" }],
  });
  const a = saved(q[0], "The Drain Specialist", "441"),
    b = saved(q[1], "Affordable Air Duct Cleaning – Omaha", "442");
  const r = view([], q, [a, b, saved(q[2], "Self", "12345")]);
  expect(r.legend).toContain("Outline = a business ahead of you.");
  expect(r.ranks.map((x) => [x.peer, x.position])).toEqual([
    ["Affordable Air Duct Cleaning – Omaha", "1"],
    ["", ""],
    ["The Drain Specialist", "1"],
  ]);
  for (const invalid of [
    saved(q[0], "Self", "12345"),
    saved(q[0], "Missing key", ""),
    { ...a, results: [...a.results, ...a.results] },
  ]) {
    expect(view([], q, [invalid, b]).ranks.find((x) => x.query === q[0])?.peer).toBe("");
  }
});

it("saves and approves the untouched generated copy with oversized names, queries and URLs without slicing facts", async () => {
  const name = "Mélanie " + "Heating ".repeat(28) + "90123";
  const query = "emergency " + "heating ".repeat(38) + "repair Omaha";
  const url = "https://example.test/" + "a".repeat(1300) + "/123456";
  const search: Source = {
    kind: "search",
    id: "search",
    text: ["", "", "", "", "", "", query, "—", "#15", "Not in top 20"],
  };
  const model = structuredClone(report);
  model.gbp_comparison!.rows[0].name = name;
  model.keyword_visibility!.rows[0].query = query;
  const blocks = briefSources(
    model,
    [
      { ...base[0], text: [name] },
      search,
      {
        kind: "issue",
        id: "issue:organic_gap",
        text: ["For “" + query + "”", name + " " + url, "", "Read " + url],
      },
    ],
    [],
    new Set([query]),
  );
  const sheet = { brand, edits: blocks.map(original) };
  expect(validSheet(blocks, sheet)).toBe(true);
  const json = JSON.stringify(sheet);
  expect(json).toContain(name);
  expect(json).toContain(query);
  expect(json).not.toContain(url.slice(0, 50));
  expect(blocks.find((b) => b.kind === "title")?.text[0]).toContain("#15");
  for (const status of ["draft", "approved"] as const) {
    const { snapshot } = await preparePresentation(report, { ...content, status }, sheet, blocks);
    expect(verifySnapshot(snapshot, content.source_checksum).document).toEqual(publish(blocks, sheet));
  }
});

it("embeds Latin fonts and keeps Western punctuation in the v2 export without changing the global hyphenator", async () => {
  const { Font } = await import("@react-pdf/renderer");
  const originalCallback = Font.getHyphenationCallback();
  const pdf = await renderToBuffer(
    PresentationPDF({
      format: "client_presentation_v2",
      brand,
      blocks: [
        { kind: "title", text: ["Search “furnace repair Lincoln” — Énergie isn’t there."] },
        { kind: "lead", text: ["We’ll review your Air Conditioning profile."] },
        { kind: "issue", text: ["Repair the page", "1 page", "A finished page", "", ""] },
      ],
    }),
  );
  const data = pdf.toString("latin1");
  expect(data).toContain("Lato-Bold");
  expect(data).toContain("Lato-Regular");
  expect(data.match(/\/MediaBox \[0 0 612 792\]/g)).toHaveLength(2);
  expect(Font.getHyphenationCallback()).toBe(originalCallback);
});

it("keeps a bound peer ahead of the fallback even when a different business ranks first", () => {
  const query = "drain cleaning Omaha";
  const { model, view } = rankingFixture(
    [query, "Plumber Omaha", "AC repair Omaha"],
    ["#4", "#2", "#3"],
  );
  const ref =
    model.keyword_visibility!.sample.snapshot_id + ":/payload/query_runs/0/results/1/position";
  model.customer_narrative!.industry!.local_leads.push({
    channel: "maps",
    customer: 4,
    peer_index: 1,
    position: 2,
    query,
    evidence_ref: ref,
  });
  const runs = [
    {
      query,
      results: ["First", "Matched"].map((display_name, i) => ({
        display_name,
        position: i + 1,
        provider_cid: String(888 + i),
        query,
        result_type: "maps",
      })),
    },
  ];
  expect(view([], [query], runs).ranks.find((x) => x.query === query)).toMatchObject({
    peer: "Matched",
    position: "2",
  });
});

it("keeps the first page job when near me and the city describe the same work", () => {
  const terms = ["HVAC contractor near me", "HVAC contractor Omaha"];
  const { issue, view } = rankingFixture(terms, ["#6", "#5"]);
  const jobs = [issue("organic_gap", 0), issue("service_gap", 1)];
  const result = view(jobs, terms);
  expect(result.jobs).toHaveLength(1);
  expect(result.jobs[0].name).toContain("HVAC contractor Omaha");
  const profile = view([issue("local_edge", 0)], terms).jobs[0];
  expect(profile.name).toBe("Update your Google profile for “HVAC contractor”");
  expect(profile.why).toContain("HVAC contractor near me");
  expect(profile.why).toContain("#6");
});

type LayoutNode = {
  box: { left: number; width: number; height: number };
  children: LayoutNode[];
};

it.each([
  [400, 100, 112, 28],
  [100, 100, 28, 28],
  [100, 400, 7, 28],
  [600, 100, 120, 20],
  [0, 0, 0, 0],
])("lays out the Letter header for a %i × %i mark without overlap", async (width, height, w, h) => {
  const logo = width ? "data:image/png;base64," + (await sharp({
    create: { width, height, channels: 3, background: "#204636" },
  }).png().toBuffer()).toString("base64") : "";
  const list = briefSources(report, base, []);
  const doc = publish(list, {
    brand: { ...brand, logo, name: "Atelier Boréal Heating and Cooling Services of Nebraska" },
    edits: list.map(original),
  });
  doc.blocks[0].text[0] = "Plomberie et chauffage de la région métropolitaine de Montréal".repeat(2);
  let layout: LayoutNode;
  await renderToBuffer(cloneElement(PresentationPDF(doc), {
    onRender: (data: { _INTERNAL__LAYOUT__DATA_: LayoutNode }) => {
      layout = data._INTERNAL__LAYOUT__DATA_;
    },
  }));
  const header = layout!.children[0].children[0];
  const [left, right] = header.children;
  expect(header.box.left + left.box.left).toBeCloseTo(40);
  if (logo) {
    const mark = left.children[0].box;
    expect(mark.left).toBe(0);
    expect(mark.width).toBeCloseTo(w);
    expect(mark.height).toBeCloseTo(h);
  }
  const name = left.children[logo ? 1 : 0].box;
  expect(name.left).toBeCloseTo(logo ? w + 7 : 0);
  expect(left.box.left + name.left + name.width).toBeLessThan(right.box.left);
  expect(right.box.left + right.box.width).toBeLessThanOrEqual(532.01);
});
