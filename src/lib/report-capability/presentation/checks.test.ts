import { it, expect } from "vitest";
import { original, blank, publish, validSheet, type Source } from "./model";
import { warnings } from "./checks";
import {
  displayPage,
  supportsPresentation,
  presentationSources,
} from "./sources";
import { initialCapabilityRevision } from "../revision";
import { validateCapabilityReport } from "../validate";
import fixture from "../fixtures/version-matrix/v24.json";

const sources: Source[] = [
  { kind: "title", id: "title", text: ["Example Inc · Local SEO report"] },
  {
    kind: "lead",
    id: "lead",
    text: [
      "You were #4 in the local results for “best Plumber Fresno” in the sample.",
    ],
  },
  {
    kind: "search",
    id: "search",
    columns: 4,
    text: [
      "Position",
      "",
      "Query",
      "Local",
      "Maps",
      "Organic",
      "best Plumber Fresno",
      "#4",
      "#6",
      "Not seen on the sampled first page",
    ],
    incomplete: true,
  },
  {
    kind: "comparison",
    id: "comparison",
    columns: 3,
    text: [
      "Comparison",
      "",
      "Measure",
      "Example Inc",
      "Other Inc",
      "Total reviews",
      "480",
      "1,887",
    ],
  },
  { kind: "strength", id: "strength", text: ["A 10% offer"] },
];
it("separates reporting from delivery and refuses unknown report formats", () => {
  expect(supportsPresentation("2.2.18")).toBe(false);
  expect(supportsPresentation("2.2.19")).toBe(true);
  expect(supportsPresentation("unknown")).toBe(false);
  expect(displayPage("madera county hvac")).toBe("Madera County HVAC");
  const checked = validateCapabilityReport(fixture.report);
  if (!checked.ok) throw Error("invalid fixture");
  const blocks = presentationSources(
    checked.report,
    initialCapabilityRevision(checked.report),
  );
  expect(
    validSheet(blocks, { edits: blocks.map(original), brand: blank }),
  ).toBe(true);
});
it("uses only the selected channel and query, not another matching digit", () => {
  const lead = original(sources[1]);
  expect(warnings(sources, lead)).toEqual([]);
  expect(
    warnings(sources, {
      ...lead,
      text: [
        "For “best Plumber Fresno”, you appeared fourth in the sampled local results.",
      ],
    }),
  ).toEqual([]);
  expect(
    warnings(sources, {
      ...lead,
      text: ["#4 in Google Maps for best Plumber Fresno"],
    }).join(),
  ).toContain("#6");
  expect(warnings(sources, original(sources[2])).length).toBeGreaterThan(0);
});
it("flags changed figures, companies, units and advisor additions without suppressing text", () => {
  const edits = sources.map(original);
  edits[0].text[0] = "Other Inc";
  edits[1].text[0] = "You have 840 reviews.";
  edits[4].text[0] = "A $10 offer";
  edits.push({
    id: "advisor:issue:" + crypto.randomUUID(),
    text: ["A", "B", "C", "D"],
    hidden: false,
  });
  for (const i of [0, 1, 4, 5])
    expect(warnings(sources, edits[i]).length).toBeGreaterThan(0);
  const sheet = { edits, brand: blank };
  expect(validSheet(sources, sheet)).toBe(true);
  edits[1].hidden = true;
  const text = JSON.stringify(publish(sources, sheet));
  expect(text).not.toMatch(
    /840|advisor:|incomplete|technical|Needs verification/,
  );
  expect(text).toContain("$10");
  expect(validSheet(sources, { ...sheet, edits: [...edits, edits[0]] })).toBe(
    false,
  );
  expect(validSheet(sources, { ...sheet, edits: edits.slice(1) })).toBe(false);
});
it("matches a restated first-page absence and the customer's own offer count", () => {
  const lead = {
    ...sources[1],
    text: [
      "You were #4 in the local results for “best Plumber Fresno” and your website was not seen on the sampled first page.",
    ],
  };
  const comparison = {
    ...sources[3],
    text: [...sources[3].text, "Discount offers", "6", "7"],
  };
  const evidence = [lead, sources[2], comparison];
  const item = original(lead);
  item.text = [
    "For “best Plumber Fresno”, you appeared fourth in the sampled local results. Your website wasn’t on the first page of organic results for that search.",
  ];
  expect(warnings(evidence, item)).toEqual([]);
  item.text = [item.text[0].replace("local results", "Google Maps")];
  expect(warnings(evidence, item).join()).toContain("#6");
  const extra = {
    id: "advisor:issue:" + crypto.randomUUID(),
    hidden: false,
    text: [
      "Check offers",
      "We found six discount offers in the pages checked.",
      "Customers may need help choosing one.",
      "Explain terms.",
    ],
  };
  expect(warnings(evidence, extra)).toEqual([
    "Added by advisor — verify this statement.",
  ]);
  extra.text[1] = "We found seven discount offers in the pages checked.";
  expect(warnings(evidence, extra).join()).toContain("figure");
});
it("checks top-three statements against the named query and channel", () => {
  const lead = original(sources[1]);
  lead.text = ["In the top three in local results for best Plumber Fresno."];
  expect(warnings(sources, lead).join()).toContain("Saved position: #4");
});
