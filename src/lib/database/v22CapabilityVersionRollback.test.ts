import {readFile} from "node:fs/promises";
import {expect, it} from "vitest";
import {database} from "./test-support/acquisition-binding.mjs";

const v24Release = "20261214100000_add_customer_narrative_v24.sql";
const releases = [
  "20261204100000_add_customer_capability_report_v23.sql",
  "20261125100000_enable_v22_identity_reassessment.sql",
  "20261124100000_bind_customer_gbp_reviews_v22.sql",
  "20261123100000_pin_preflight_gbp_branch.sql",
];

type Database = Awaited<ReturnType<typeof database>>;

async function functionState(db: Database) {
  return (await db.query<{signature: string; body_md5: string; definition_md5: string; acl: string | null}>(`
    select oid::regprocedure::text as signature, md5(prosrc) as body_md5,
      md5(pg_get_functiondef(oid)) as definition_md5, proacl::text as acl
    from pg_proc where pronamespace='public'::regnamespace and prokind='f'
    order by signature
  `)).rows;
}

async function rejectRollback(db: Database, rollback: string, error: string) {
  const before = await functionState(db);
  await expect(db.exec(rollback)).rejects.toThrow(error);
  await db.exec("rollback");
  expect(await functionState(db)).toEqual(before);
}

it("requires rollback in descending version order and restores each function and ACL", async () => {
  const db = await database(true, releases[0]);
  try {
    const [v23, v22, p102] = await Promise.all(releases.slice(0, 3)
      .map(file => readFile(`supabase/rollbacks/${file}`, "utf8")));
    await rejectRollback(db, v22, "V22_REASSESSMENT_BASELINE_MISMATCH");
    await rejectRollback(db, p102, "P102_BASELINE_MISMATCH");
    for (const [index, rollback] of [v23, v22, p102].entries()) {
      await db.exec(rollback);
      const comparison = await database(true, releases[index + 1]);
      try {
        expect(await functionState(db)).toEqual(await functionState(comparison));
      } finally {
        await comparison.close();
      }
      if (index === 0) await rejectRollback(db, p102, "P102_BASELINE_MISMATCH");
    }
  } finally {
    await db.close();
  }
}, 30_000);

it("requires the exact production trigger ACL for migration and rollback", async () => {
  const target = "public.check_v22_acquisition_preparation_binding()";
  const [migration, rollback] = await Promise.all([
    readFile(`supabase/migrations/${releases[0]}`, "utf8"),
    readFile(`supabase/rollbacks/${releases[0]}`, "utf8"),
  ]);
  const db = await database(true, releases[1]);
  try {
    const baseline = (await functionState(db)).find(row => row.signature === "check_v22_acquisition_preparation_binding()");
    expect(baseline?.acl).toBe("{postgres=X/postgres,service_role=X/postgres}");
    for (const sql of [migration, rollback]) {
      for (const [change, restore] of [
        [`revoke execute on function ${target} from service_role`, `grant execute on function ${target} to service_role`],
        [`revoke execute on function ${target} from postgres`, `grant execute on function ${target} to postgres`],
        [`grant execute on function ${target} to authenticated`, `revoke execute on function ${target} from authenticated`],
      ]) {
        await db.exec(`begin; ${change}; commit`);
        await rejectRollback(db, sql, `V23_BASELINE_MISMATCH: ${target}`);
        // Restore the original ACL ordering by rebuilding this exact grant pair.
        await db.exec(`${restore}; revoke execute on function ${target} from service_role;
          grant execute on function ${target} to service_role`);
      }
      await db.exec(sql);
      const current = (await functionState(db)).find(row => row.signature === baseline?.signature);
      expect(current?.acl).toBe(baseline?.acl);
    }
    expect((await functionState(db)).find(row => row.signature === baseline?.signature)).toEqual(baseline);
  } finally {
    await db.close();
  }
}, 30_000);

it("guards v24 constraints and functions and restores v23 before earlier rollbacks", async () => {
  const db = await database(true, releases[0]);
  try {
    const readRelease = (file: string) => readFile(`supabase/rollbacks/${file}`, "utf8");
    const before = await functionState(db);
    const constraints = () => db.query(`
      select conname, md5(pg_get_constraintdef(oid)) from pg_constraint
      where conrelid='public.capability_report_versions'::regclass order by conname
    `);
    const priorConstraints = await constraints();
    await db.exec(await readFile(`supabase/migrations/${v24Release}`, "utf8"));
    expect((await db.query("select report_version from public.v22_capability_versions() where ruleset_version='v22_capability_public_v24'")).rows)
      .toEqual([{report_version:"2.2.19"}]);
    await rejectRollback(db, await readRelease(releases[0]), "V23_BASELINE_MISMATCH");
    await db.exec(await readRelease(v24Release));
    expect(await functionState(db)).toEqual(before);
    expect((await constraints()).rows).toEqual(priorConstraints.rows);
    for (const file of releases.slice(0, 3)) await db.exec(await readRelease(file));
  } finally {
    await db.close();
  }
}, 30_000);
