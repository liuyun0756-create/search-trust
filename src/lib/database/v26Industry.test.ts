import {readFile} from "node:fs/promises";
import {expect,it} from "vitest";
import {database} from "./test-support/acquisition-binding.mjs";

it("v26 checks both definitions and ACLs and restores all gates in reverse order",async()=>{
 const db=await database(true,"20261216100000_client_presentations.sql");
 const state=async()=> (await db.query<{md5:string; definition:string; proacl:string|null}>("select oid::regprocedure::text, md5(prosrc),md5(pg_get_functiondef(oid)) as definition,proacl::text from pg_proc where pronamespace='public'::regnamespace and prokind='f' order by oid")).rows;
 const file="20261217100000_industry_comparison.sql";
 try{
  const before=await state();
  await db.exec(await readFile("supabase/migrations/"+file,"utf8"));
  const after=await state();
  expect(after.map(r=>r.proacl)).toEqual(before.map(r=>r.proacl));
  expect(after.filter((r,i)=>r.md5!==before[i].md5&&r.definition!==before[i].definition)).toHaveLength(19);
  expect((await db.query("select report_version from v22_capability_versions() where ruleset_version='v22_capability_public_v26'")).rows).toEqual([{report_version:"2.2.20"}]);
  await db.exec(await readFile("supabase/rollbacks/"+file,"utf8"));
  expect(await state()).toEqual(before);
  for(const old of ["20261216100000_client_presentations","20261214100000_add_customer_narrative_v24"])
   await db.exec(await readFile("supabase/rollbacks/"+old+".sql","utf8"));
 }finally{await db.close();}
},30000);
