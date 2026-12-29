import {randomUUID} from "node:crypto";
import type {SupabaseClient} from "@supabase/supabase-js";
import {describe,it,expect,vi} from "vitest";
import {FirstServiceEntryRepository} from "./entry-server";
import {parseEntryCommand, type EntryCommand} from "./entry-contract";
import {gridRef, gridStatus, services} from "../../../e2e/fixtures/local-grid";
import {FirstServiceDiscoveryRepository} from "../report-capability/first-service-discovery";
import {canonicalDigest} from "../verified-analysis-v22/digest";
import {E2E_BUSINESS,E2E_MARKET,discoveryStatusFixture} from "../../../e2e/fixtures/preflight";
vi.mock("server-only",()=>({}));

function fixture(active=false){
  const user=randomUUID(),caseId=randomUUID(),workflow=randomUUID(),discovery=randomUUID();
  const business={business_identity:E2E_BUSINESS,primary_service:"Plumbing",target_market:E2E_MARKET};
  const request={case_id:caseId,...business,queries:["plumber Austin","plumber near me","local plumber"]};
  const result={...discoveryStatusFixture("succeeded").result!,case_id:caseId,discovery_id:discovery};
  const raw={user_id:user,case_id:caseId,business,sources:{gsc:{id:randomUUID(),ready:true},ga4:{id:randomUUID(),ready:true}},credit_balance:5,other_work:false,
    workflow:active?{user_id:user,case_id:caseId,workflow_id:workflow,current_discovery_job_id:discovery,phase:"awaiting_confirmation",remaining_attempts:2}:null,
    request:active?request:null,result:active?result:null,collection:null};
  const rpc=vi.fn(async()=>({data:raw,error:null}));const repo=new FirstServiceEntryRepository({rpc} as unknown as SupabaseClient);
  const command:EntryCommand={action:active?"confirm":"start",workflowId:workflow,discoveryId:discovery,operationId:randomUUID(),
    scopeHash:canonicalDigest(business),gscSnapshotId:raw.sources.gsc.id,ga4SnapshotId:raw.sources.ga4.id,
    acceptedCredit:true,queries:request.queries,websites:active?[result.candidates[0].website_url]:[]};
  return {user,caseId,workflow,discovery,raw,command,rpc,repo};
}
describe("first-service entry trusted projections",()=>{
  it("uses the planning-aware atomic confirmation only after an explicit saved version",async()=>{
    const f=fixture(true),repo=new FirstServiceEntryRepository({rpc:f.rpc} as unknown as SupabaseClient,true);
    await expect(repo.execute(f.user,f.caseId,f.command)).rejects.toThrow("CONFLICT");
    await repo.execute(f.user,f.caseId,{...f.command,planningRevision:2});
    const calls=f.rpc.mock.calls as unknown as [string,Record<string,unknown>][];
    expect(calls.find(c=>c[0]==="confirm_v22_first_service_entry_with_planning")?.[1].p_planning_revision).toBe(2);
    expect(calls.some(c=>c[0]==="confirm_v22_first_service_entry")).toBe(false);
  });
  it("projects safe metadata without raw evidence or client-controlled costs",async()=>{
    const f=fixture();Object.assign(f.raw,{private_token:"do not expose"});
    const view=await f.repo.read(f.user,f.caseId);expect(view).toMatchObject({workflow:null,sourcesReady:true,creditBalance:5});
    expect(JSON.stringify(view)).not.toMatch(/private_token|business_identity|normalized_payload/);
  });
  it("derives confirmation from trusted candidates and sends complete backend defaults",async()=>{
    const f=fixture(true);await f.repo.execute(f.user,f.caseId,f.command);
    const call=f.rpc.mock.calls as unknown as [string,Record<string,unknown>][];
    const payload=JSON.parse(call.find(c=>c[0]==="confirm_v22_first_service_entry")![1].p_request_canonical as string);
    expect(payload.collection_request.competitors).toEqual([{competitor_id:f.raw.result!.candidates[0].competitor_id,
      business_name:f.raw.result!.candidates[0].business_name,website_url:f.command.websites[0],public_gbp_url:f.raw.result!.candidates[0].public_gbp_url,confirmation_source:"user"}]);
    expect(payload.collection_request.generation_limits).toEqual({max_site_urls:500,max_deep_pages:50,max_competitor_pages_each:10,competitor_count:1,max_pagespeed_pages:5,max_review_samples_each:30});
    expect(payload).not.toHaveProperty("report_type");
  });
  it("does not reserve again on a recovered start",async()=>{const f=fixture(true);await f.repo.execute(f.user,f.caseId,{...f.command,action:"start",websites:[]});expect(f.rpc).toHaveBeenCalledOnce();});
  it.each(["scope","other","source","active"])("does not charge when %s changed",async(mode)=>{
    const f=fixture(mode==="active");f.command.action="start";f.command.websites=[];
    if(mode==="active")f.command.workflowId=randomUUID();if(mode==="scope")f.command.scopeHash="sha256:"+"0".repeat(64);
    if(mode==="other")f.raw.other_work=true;if(mode==="source")f.raw.sources.gsc.ready=false;
    await expect(f.repo.execute(f.user,f.caseId,f.command)).rejects.toThrow();expect(f.rpc).toHaveBeenCalledOnce();
  });
  it.each(["candidate","discovery","workflow"])("rejects forged %s confirmation",async(mode)=>{
    const f=fixture(true);if(mode==="candidate")f.command.websites=["https://forged.example/"];
    if(mode==="discovery")f.command.discoveryId=randomUUID();if(mode==="workflow")f.command.workflowId=randomUUID();
    await expect(f.repo.execute(f.user,f.caseId,f.command)).rejects.toThrow("CONFLICT");expect(f.rpc).toHaveBeenCalledOnce();
  });
  it("rejects cross-owner storage responses",async()=>{const f=fixture();f.raw.user_id=randomUUID();await expect(f.repo.read(f.user,f.caseId)).rejects.toThrow("UNAVAILABLE");});
  it.each([["08006","UNAVAILABLE"],["40001","CONFLICT"],["P0001","NOT_READY"]])("preserves ambiguous confirmation %s for recovery",async(code,expected)=>{
    const f=fixture(true);f.rpc.mockResolvedValueOnce({data:f.raw,error:null}).mockResolvedValueOnce({data:null,error:{code,message:"private"}} as never);
    await expect(f.repo.execute(f.user,f.caseId,f.command)).rejects.toThrow(expected);
  });
});

describe("first service map hand-off", () => {
  it("accepts only service intent on start, never a browser flag, ref or confirmation override", () => {
    const { command } = fixture();
    const input = { ...command, local_rank_grid: services };
    expect(parseEntryCommand(input)).toEqual(input);
    for (const extra of [{ gridEnabled: true }, { local_rank_grid_snapshot: gridRef }, { local_rank_grid: [] },
      { action: "confirm", websites: ["https://example.invalid"] }]) {
      expect(parseEntryCommand({ ...input, ...extra })).toBeNull();
    }
  });

  it("reserves exactly the checked services and rejects unauthorized/city-bearing intent before the RPC", async () => {
    const f = fixture();
    const start = { ...f.command, local_rank_grid: services };
    try {
      vi.stubEnv("V22_LOCAL_GRID_ENABLED", "true").stubEnv("LOCAL_GRID_ACCOUNT_IDS", "other");
      expect(await f.repo.read(f.user, f.caseId)).not.toHaveProperty("gridMarket");
      await expect(f.repo.execute(f.user, f.caseId, start)).rejects.toThrow("CONFLICT");
      vi.stubEnv("LOCAL_GRID_ACCOUNT_IDS", f.user);
      await expect(f.repo.execute(f.user, f.caseId, { ...start,
        local_rank_grid: [{ ...services[0], query: "Austin plumber" }] })).rejects.toThrow("CONFLICT");
      const calls = f.rpc.mock.calls as unknown as [string, Record<string, unknown>][];
      expect(calls.every(([name]) => name === "get_v22_first_service_workspace")).toBe(true);
      f.rpc.mockResolvedValueOnce({ data: f.raw, error: null }).mockResolvedValueOnce({ data: {
        schema_version: "v22_first_service_discovery_v1", user_id: f.user, case_id: f.caseId,
        workflow_id: f.workflow, discovery_job_id: f.discovery, idempotency_key: f.workflow,
        charge_state: "reserved", analysis_job_id: null, phase: "discovering", awaiting_confirmation: false,
        idempotent: false, credit_balance: 4, created_at: "2026-09-10T08:00:00Z", deadline_at: "2026-09-10T08:20:00Z",
      }, error: null } as never);
      await f.repo.execute(f.user, f.caseId, start);
      expect(calls.find(([name]) => name === "reserve_v22_first_service_discovery")![1].p_request)
        .toEqual({ case_id: f.caseId, ...f.raw.business, queries: start.queries, local_rank_grid: services });
    } finally { vi.unstubAllEnvs(); }
  });

  it("records the backend result, restores recommendations and confirms a replacement by saved website", async () => {
    const f = fixture(true), status = gridStatus();
    const result = { ...status.result, case_id: f.caseId, discovery_id: f.discovery };
    const repository = new FirstServiceDiscoveryRepository({ rpc: f.rpc } as unknown as SupabaseClient);
    const calls = f.rpc.mock.calls as unknown as [string, Record<string, unknown>][];
    try {
      vi.stubEnv("V22_LOCAL_GRID_ENABLED", "true").stubEnv("LOCAL_GRID_ACCOUNT_IDS", f.user);
      await expect(repository.recordBackendOutcome({ userId: f.user, caseId: f.caseId, workflowId: f.workflow,
        discoveryJobId: f.discovery }, { ...status, discovery_job_id: f.discovery, result })).resolves.toBe("recorded");
      expect(calls[0][1].p_result).toEqual(result);
      Object.assign(f.raw.request!, { local_rank_grid: services });
      Object.assign(f.raw.result!, result);
      const view = await f.repo.read(f.user, f.caseId);
      expect(view.gridRivals).toEqual(result.local_rank_grid_rivals);
      expect(view.gridCustomerName).toBe(f.raw.request!.business_identity.business_name);
      expect(view.gridMarket).not.toHaveProperty("latitude");
      const alternate = result.candidates[3];
      await f.repo.execute(f.user, f.caseId, { ...f.command, websites: [alternate.website_url] });
      const call = calls.find(([name]) => name === "confirm_v22_first_service_entry")!;
      const body = JSON.parse(call[1].p_request_canonical as string);
      expect(body.collection_request.local_rank_grid).toEqual(services);
      expect(body.collection_request.competitors[0].competitor_id).toBe(alternate.competitor_id);
      expect(body.competitor_discovery.local_rank_grid_snapshot).toEqual(gridRef);
      expect(body.competitor_discovery.candidate_digest).toEqual(result.candidate_digest);
      Object.assign(f.raw.request!, { local_rank_grid: services.slice(1) });
      await expect(f.repo.read(f.user, f.caseId)).rejects.toThrow("UNAVAILABLE");
    } finally { vi.unstubAllEnvs(); }
  });
});
