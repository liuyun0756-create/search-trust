import { readFile } from "node:fs/promises";
import { expect, it } from "vitest";
import { database } from "./test-support/acquisition-binding.mjs";
it("restores all v24 functions and permissions on unused presentation rollback", async () => {
  const file = "20261216100000_client_presentations.sql";
  const db = await database(
    true,
    "20261214100000_add_customer_narrative_v24.sql",
  );
  const state = async () =>
    (
      await db.query(
        "select oid::regprocedure::text,md5(prosrc) as body, md5(pg_get_functiondef(oid)) as definition,proacl::text from pg_proc where pronamespace='public'::regnamespace and prokind='f' order by 1",
      )
    ).rows;
  try {
    const before = await state();
    await db.exec(await readFile("supabase/migrations/" + file, "utf8"));
    expect((await state()).length).toBe(before.length + 2);
    expect(
      (
        await db.query(
          "select has_function_privilege('anon',oid,'execute') as anon,has_function_privilege('authenticated',oid,'execute') as customer,has_function_privilege('service_role',oid,'execute') as server from pg_proc where proname='save_client_presentation'",
        )
      ).rows,
    ).toEqual([{ anon: false, customer: false, server: true }]);
    await db.exec(await readFile("supabase/rollbacks/" + file, "utf8"));
    expect(await state()).toEqual(before);
    await db.exec(
      await readFile(
        "supabase/rollbacks/20261214100000_add_customer_narrative_v24.sql",
        "utf8",
      ),
    );
    expect(
      (
        await db.query(
          "select * from v22_capability_versions() where report_version='2.2.19'",
        )
      ).rows,
    ).toHaveLength(0);
  } finally {
    await db.close();
  }
}, 30000);
