import { expect, it } from "vitest";
import { validateCapabilityReport } from "../validate";
import { initialCapabilityRevision } from "../revision";
import fixture from "../fixtures/version-matrix/v26.json";
import { namedPeers, readableTable, balancedLead } from "./readability";
import { ownerSources, presentationSources } from "./sources";
import { publish, original, blank, validSheet, type Source } from "./model";

const result = validateCapabilityReport(fixture.report);
if (!result.ok) throw Error("Bad fixture");
const report = result.report;
const revision = initialCapabilityRevision(report);

it("hides a competitor at exactly one half or above, not a checked absence or the customer", () => {
  const b: Source = {
    kind: "comparison",
    id: "comparison",
    columns: 5,
    text: [
      "Title",
      "Scope",
      "Measure",
      "You",
      "Half",
      "Absent",
      "Missing",
      "Reviews",
      "Not checked",
      "Not evaluated",
      "None in the sample",
      "Not assessed",
      "Pages",
      "Not assessed",
      "Seen",
      "Not seen in 7 pages",
      "Not checked",
    ],
  };
  expect(readableTable(b)).toMatchObject({
    columns: 3,
    text: [
      "Title",
      "Scope",
      "Measure",
      "You",
      "Absent",
      "Reviews",
      "Not assessed",
      "None in the sample",
      "Pages",
      "Not assessed",
      "Not seen in 7 pages",
    ],
  });
});
it("starts with an observed advantage then a bounded gap and invents neither", () => {
  const copy = structuredClone(report);
  const lead = balancedLead(copy, []);
  expect(lead).toMatch(/#2.*but .*first page/);
  copy.customer_narrative!.search_rows = [];
  expect(balancedLead(copy, [])).toBeUndefined();
});
it("uses the peer bound to a saved Maps position and a full domain for shared or unbound sites", () => {
  const copy = structuredClone(report);
  const n = copy.customer_narrative!,
    row = n.search_rows[0];
  const e = copy.evidence.find((e) => e.source_kind === "serp")!;
  const path = "/payload/query_runs/0/results/1",
    ref = e.snapshot_id + ":" + path;
  copy.evidence = [
    {
      ...e,
      field_path: path + "/url",
      value: "https://www.repairs.example.ca/heating",
    },
  ];
  row.organic.evidence_refs = [ref];
  row.page_one_peers = ["Repairs (#3)"];
  const leads = n.industry!.local_leads;
  leads.length = 0;
  const peer = () =>
    namedPeers(copy).customer_narrative!.search_rows[0].page_one_peers[0];
  expect(peer()).toBe("repairs.example.ca (#3)");
  const lead = {
    channel: "maps" as const,
    query: row.query,
    customer: 4,
    position: 2,
    evidence_ref: ref + "/position",
    peer_index: 1,
  };
  leads.push(lead);
  expect(peer()).toBe(copy.gbp_comparison!.rows[1]!.name + " (#3)");
  leads.push({ ...lead, peer_index: 2 });
  expect(peer()).toBe("repairs.example.ca (#3)");
  expect(row.page_one_peers).toEqual(["Repairs (#3)"]);
});
it("keeps the original approved grid and the edited compact grid readable, including hidden tables", () => {
  const legacy = presentationSources(report, revision),
    modern = ownerSources(report, revision);
  const columns = (sources: Source[]) =>
    sources.find((s) => s.kind === "comparison")!.columns!;
  expect(columns(modern)).toBeLessThan(columns(legacy));
  for (const src of [legacy, modern])
    for (const hidden of [false, true]) {
      const sheet = { brand: blank, edits: src.map(original) };
      sheet.edits.find((x) => x.id === "comparison")!.hidden = hidden;
      const saved = {
        edits: { items: sheet.edits },
        document: publish(src, sheet),
        source_checksum: "test",
        document_digest: "test",
      };
      const reload = ownerSources(report, revision, undefined, saved);
      expect(validSheet(reload, sheet)).toBe(true);
      expect(columns(reload)).toBe(columns(src));
      expect(JSON.stringify(publish(reload, sheet))).toBe(
        JSON.stringify(saved.document),
      );
    }
});
