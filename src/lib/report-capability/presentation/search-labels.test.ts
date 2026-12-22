import { expect, it } from "vitest";
import fixture from "../fixtures/version-matrix/v26.json";
import { validateCapabilityReport } from "../validate";
import { initialCapabilityRevision } from "../revision";
import { presentationSources } from "./sources";
import { searchLabels } from "./search-labels";
import { original } from "./model";
import { warnings } from "./checks";

function setup() {
  const checked = validateCapabilityReport(structuredClone(fixture.report));
  if (!checked.ok) throw Error("bad fixture");
  const report = checked.report;
  const sources = presentationSources(
    report,
    initialCapabilityRevision(report),
  );
  const position = report.keyword_visibility!.rows[1];
  const summary = report.customer_narrative!.search_rows[1];
  const table = () =>
    searchLabels(sources, report).find((s) => s.kind === "search")!;
  const cells = () => table().text.slice(11, 14);
  return { report, position, summary, table, cells };
}

it("binds depth by exact query and channel, not array index or a global 20", () => {
  const { report, position, cells, table } = setup();
  report.keyword_visibility!.rows.reverse();
  position.local_pack.checked_count = 3;
  position.maps.checked_count = 20;
  position.organic.checked_count = 8;
  const [local, maps, organic] = cells();
  expect([local, maps]).toEqual(["Not in top 3", "Not in top 20"]);
  expect(organic).toMatch(/^Not in top 8( · |$)/);
  expect(table().text[7]).toMatch(/^#/);
  const edit = original(table());
  edit.text[12] = "#20";
  expect(warnings([table()], edit).join(" ")).toContain("did not establish");
});

it("does not infer a depth for missing, zero, or incomplete samples", () => {
  const { position, cells, report } = setup();
  position.maps.checked_count = 0;
  position.organic.status = "not_checked";
  expect(cells().slice(1)).toEqual(["—", "—"]);
  report.keyword_visibility!.rows.splice(1, 1);
  expect(cells()).toEqual(["—", "—", "—"]);
});

it.each([
  "source_unavailable",
  "request_failed",
  "section_unavailable",
  "parse_incomplete",
  "rank_basis_mismatch",
  "identity_unresolved",
  "sample_not_local",
] as const)("classifies %s without fabricating ranks", (reason) => {
  const { position, summary, cells, table } = setup();
  Object.assign(position.maps, {
    status: "not_checked",
    reason,
    checked_count: 3,
  });
  Object.assign(summary.maps, { status: "not_checked", reason });
  const block = { ...table(), incomplete: true };
  expect(cells()[1]).toBe(
    ["identity_unresolved", "sample_not_local"].includes(reason)
      ? "Not assessed"
      : "—",
  );
  expect(warnings([block], original(block)).join(" ")).toContain(summary.query);
});
