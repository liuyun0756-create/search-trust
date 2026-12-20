import {randomUUID} from "node:crypto";
import {readFile} from "node:fs/promises";
import {expect,it} from "vitest";
import {database,fixture,rpc,seed} from "./test-support/acquisition-binding.mjs";

it("installs, rolls back and reinstalls the owner-scoped automatic receipt guard without touching old workflows",async()=>{
  const db=await database(true,"20261217100000_industry_comparison.sql");
  try {
    const run=(dir:string)=>readFile("supabase/"+dir+"/20261220100000_automatic_branch.sql","utf8").then(sql=>db.exec(sql));
    await run("migrations");
    await run("rollbacks");
    expect((await db.query("select to_regprocedure('v26_branch_source(uuid,uuid,uuid)') as fn")).rows).toEqual([{fn:null}]);
    await run("migrations");
    const f=await fixture("v22_capability_public_v13");
    const owner=randomUUID(),caseId=randomUUID(),url="https://www.google.com/maps?cid=42";
    const market=f.request.evidence_input.context.target_market;
    await seed(db,{identity:{...f.old,primary_location:market,public_gbp_url:url}, owner,caseId,market,service:f.manifest.business.primary_service});
    const request=randomUUID();
    const evidence={receipt_source:"automatic",auto_policy:"unique_cid_domain_v1",auto_market:market,
      preflight_id:request,domain:f.old.normalized_domain,gbp_website_url:"https://www."+f.old.normalized_domain+"/",
      branch_ref:"42",entity_keys:{cid:"42"},public_gbp_url:url,observed_at:new Date().toISOString(),expires_at:new Date(Date.now()+600000).toISOString()};
    const args={p_user_id:owner,p_case_id:caseId,p_request_id:request,p_evidence:evidence,p_reason:"auto",
      p_operating_mode:null,p_customers_can_visit:false};
    const save=(changes:object={})=>rpc(db,"save_v22_preflight_branch_confirmation",{...args,...changes});
    for(const change of [{auto_policy:null},{entity_keys:{cid:"43"}},{auto_market:{}},{gbp_website_url:"https://another.test/"}]){
      await expect(save({p_evidence:{...evidence,...change}})).rejects.toThrow(/GBP_BRANCH_(INVALID|CONFLICT)/);
    }
    await expect(save({p_operating_mode:"storefront"})).rejects.toThrow("GBP_BRANCH_CONFLICT");
    const row=await save();
    expect(await save()).toEqual(row);
    const source=(id:string,user=owner)=>rpc(db,"v26_branch_source",{p_user_id:user,p_case_id:caseId,p_id:id});
    expect(await source(row.id)).toBe("automatic");
    expect(await source(row.id,randomUUID())).toBeNull();
    const reserve={p_user_id:owner,p_case_id:caseId,p_workflow_id:randomUUID(),p_discovery_job_id:randomUUID(),
      p_workflow_idempotency_key:"test-branch-workflow",p_task_idempotency_key:"test-branch-task",p_confirmation_id:row.id,
      p_public_gbp_url:url,p_planning_revision:null,p_queries_canonical:null,p_keyword_scope:null};
    expect(await rpc(db,"start_v22_prospect_discovery_with_branch",reserve)).toMatchObject({credit_balance:2});
    const manual=await save({p_request_id:randomUUID(),p_evidence:{...evidence,receipt_source:undefined}});
    expect(await source(manual.id)).toBe("manual");
    expect(await rpc(db,"start_v22_prospect_discovery_with_branch",reserve)).toMatchObject({credit_balance:2,idempotent:true});
    const fresh=randomUUID();
    await expect(save({p_request_id:fresh,p_evidence:{...evidence,preflight_id:fresh}})).rejects.toThrow("GBP_BRANCH_CONFLICT");
    await db.exec("set role authenticated");
    await expect(source(row.id)).rejects.toThrow(/permission denied/);
  } finally {await db.close();}
},30000);
