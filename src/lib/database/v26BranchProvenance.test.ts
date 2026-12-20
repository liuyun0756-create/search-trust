import {randomUUID} from "node:crypto";
import {readFile} from "node:fs/promises";
import {expect,it} from "vitest";
import {database,fixture,rpc,seed} from "./test-support/acquisition-binding.mjs";

it("binds receipt labels to their actual owner and source, and restores both definitions and ACLs",async()=>{
  const db=await database(true,"20261220100000_automatic_branch.sql");
  const run=async (dir:string)=>db.exec(await readFile("supabase/"+dir+"/20261221100000_branch_receipt_source.sql","utf8"));
  const defs=async()=> (await db.query(`select md5(prosrc), md5(pg_get_functiondef(oid)) as definition, proacl::text
    from pg_proc where proname in ('v22_a3_manifest_shape','validate_v24_customer_narrative') order by oid`)).rows;
  try {
    const old=await defs();
    await run("migrations");
    const after=await defs();
    await run("rollbacks");
    expect(await defs()).toEqual(old);
    await run("migrations");
    expect(await defs()).toEqual(after);
    const f=await fixture("v22_capability_public_v13");
    const owner=randomUUID(),caseId=randomUUID(),url="https://www.google.com/maps?cid=42";
    const market=f.request.evidence_input.context.target_market;
    await seed(db,{identity:{...f.old,primary_location:market,public_gbp_url:url},owner,caseId,market,service:f.manifest.business.primary_service});
    const request=randomUUID();
    const evidence={receipt_source:"automatic",auto_policy:"unique_cid_domain_v1",auto_market:market,
      preflight_id:request,domain:f.old.normalized_domain,gbp_website_url:"https://www."+f.old.normalized_domain+"/",
      branch_ref:"42",entity_keys:{cid:"42"},public_gbp_url:url,observed_at:new Date().toISOString(),expires_at:new Date(Date.now()+600000).toISOString()};
    const receipt=await rpc(db,"save_v22_preflight_branch_confirmation",{p_user_id:owner,p_case_id:caseId,p_request_id:request,
      p_evidence:evidence,p_reason:"auto",p_operating_mode:null,p_customers_can_visit:false});
    const manifest={user_id:owner,case_id:caseId,ruleset_version:"v22_capability_public_v26",schema_version:"v22_analysis_input_v15",
      identity_inheritance:{source_identity_version_id:receipt.id,branch:"retained"},branch_receipt_source:"automatic"};
    const check=(kind:string,overrides:object={})=>db.query("select public.validate_v24_customer_narrative($1::jsonb,false)",
      [JSON.stringify({schema_version:"2.2.20",input_manifest:{...manifest,...overrides},customer_narrative:{customer_profile:{match_kind:kind}}})]);
    await expect(check("human_confirmed")).rejects.toThrow("CAPABILITY_RECEIPT_SOURCE_INVALID");
    await expect(check("human_confirmed",{branch_receipt_source:"manual"})).rejects.toThrow("CAPABILITY_RECEIPT_SOURCE_INVALID");
    await expect(check("automatic",{user_id:randomUUID()})).rejects.toThrow("CAPABILITY_RECEIPT_SOURCE_INVALID");
    // Legitimate receipt passes provenance, but this intentionally incomplete report still fails its next guard.
    await expect(check("automatic")).rejects.toThrow("CAPABILITY_INDUSTRY_INVALID");
  }finally{await db.close();}
},30000);
