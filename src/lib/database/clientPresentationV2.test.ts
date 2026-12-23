import { readFile } from "node:fs/promises";
import { it, expect } from "vitest";
import { database } from "./test-support/acquisition-binding.mjs";
import {
  original,
  briefBrand,
  blank,
  publish,
  type Source,
} from "../report-capability/presentation/model";

it("supports both formats without touching the v1 rows and restores the exact function & ACL", async () => {
  const db = await database(true, "20261222100000_branch_reservation_window.sql");
  const run = async (dir: string) =>
    db.exec(await readFile("supabase/" + dir + "/20261222110000_client_presentation_v2.sql", "utf8"));
  const state = async () =>
    (
      await db.query(
        "select md5(prosrc),md5(pg_get_functiondef(oid)) as def,proacl::text from pg_proc where proname='save_client_presentation'",
      )
    ).rows;
  try {
    const before = await state();
    await run("migrations");
    const next = await state();
    expect(next).not.toEqual(before);
    const blocks: Source[] = [
      { id: "masthead", kind: "masthead", text: ["Énergie", "City", "Jan 1, 2026"] },
      { id: "title", kind: "title", text: ["Headline"] },
      {
        id: "maps",
        kind: "maps",
        text: ["Repair", "Jan 1, 2026", "you", "2", "Énergie", "4.6", "1,020"],
      },
      { id: "contact", kind: "contact", text: ["Talk", "Schedule a call"] },
      { id: "issue:local_edge", kind: "issue", text: ["Update", "Position 4", "Profile copy", "", ""] },
      { id: "ranks", kind: "ranks", text: ["Plumbing", "Repair", "—", "#2", "Not in top 8", "A", "1"] },
      { id: "reviews", kind: "reviews", text: ["Total reviews: 10", "You", "3", "at least"] },
    ];
    const items = blocks.map(original);
    const doc = publish(blocks, {
      edits: items,
      brand: briefBrand({ ...blank, booking: "https://example.org/meet" }, true),
    });
    const check = (value: unknown, edits: unknown = { items }) =>
      db.query("select public.check_client_presentation_v2($1::jsonb,$2::jsonb)", [
        JSON.stringify(value),
        JSON.stringify(edits),
      ]);
    await check(doc);
    for (const bad of [
      { ...doc, extra: 1 },
      { ...doc, blocks: [] },
      { ...doc, brand: { ...doc.brand, booking: "http://example.org" } },
      { ...doc, brand: blank },
    ]) {
      await expect(check(bad)).rejects.toThrow("PRESENTATION_INVALID");
    }
    for (const [i, j, value] of [
      [2, 3, "0"],
      [2, 5, "9.5"],
      [5, 3, "#0"],
      [6, 3, "estimate"],
    ] as const) {
      const tampered = structuredClone(items);
      tampered[i].text[j] = value;
      await expect(
        check(publish(blocks, { brand: doc.brand, edits: tampered }), { items: tampered }),
      ).rejects.toThrow("PRESENTATION_INVALID");
    }
    await run("rollbacks");
    expect(await state()).toEqual(before);
    await run("migrations");
    expect(await state()).toEqual(next);
  } finally {
    await db.close();
  }
}, 30000);
