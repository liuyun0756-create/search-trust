import {readFile} from "node:fs/promises";
import {expect,it} from "vitest";
import {database} from "./test-support/acquisition-binding.mjs";

it("pins at reservation time, rolls back to the exact original validator and reinstalls",async()=>{
  const db=await database(true,"20261221100000_branch_receipt_source.sql");
  const run=async (dir:string)=>db.exec(await readFile("supabase/"+dir+"/20261222100000_branch_reservation_window.sql","utf8"));
  const definition=async()=> (await db.query(`select md5(prosrc) as body, md5(pg_get_functiondef(oid)) as definition,
    proacl::text as acl from pg_proc where oid='public.validate_v22_preflight_branch_pin(jsonb,jsonb,jsonb)'::regprocedure`)).rows;
  try {
    const original=await definition();
    await run("migrations");
    const changed=await definition();
    expect(changed).toEqual([{body:"007c60442e27b1ec8f8b0c534f4dc5e3",definition:"0102d876d7fb2fb46a5152a38da9631c",
      acl:"{postgres=X/postgres,service_role=X/postgres}"}]);
    await run("rollbacks");
    expect(await definition()).toEqual(original);
    await run("migrations");
    expect(await definition()).toEqual(changed);
  } finally {await db.close();}
},30000);
