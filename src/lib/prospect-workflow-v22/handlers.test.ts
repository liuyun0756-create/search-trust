import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { createProspectWorkflowHandlers } from "./handlers";
import { ProspectWorkflowPersistenceError, type ProspectWorkflowRepository } from "./repository";

const userId = "11111111-1111-4111-8111-111111111111";
const caseId = "22222222-2222-4222-8222-222222222222";
const workflowId = "33333333-3333-4333-8333-333333333333";
const discoveryJobId = "44444444-4444-4444-8444-444444444444";
const market = { display_name: "Austin, TX", country_code: "US", region: "TX", city: "Austin", postal_code: null, latitude: null, longitude: null };
const requestBody = {
  case_id: caseId,
  business_identity: { business_name: "Acme", site_url: "https://example.com/", normalized_domain: "example.com", operating_model: "storefront", primary_location: market, public_gbp_url: null },
  primary_service: "Plumbing",
  target_market: market,
  queries: ["plumber Austin", "best plumber Austin", "plumber near me"],
  search_language: "en",
  search_device: "mobile",
  supplemental_website_urls: [],
};

function request(overrides = {}) {
  return new NextRequest(`http://localhost/api/v2/cases/${caseId}/prospect-workflow`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-searchtrust-workflow-id": workflowId,
      "x-searchtrust-workflow-idempotency-key": `prospect:${caseId}:${workflowId}`,
      "x-searchtrust-discovery-job-id": discoveryJobId,
      "idempotency-key": `discover:${caseId}:${discoveryJobId}`,
    },
    body: JSON.stringify({ ...requestBody, ...overrides }),
  });
}

function dependencies(repository: ProspectWorkflowRepository, submitDiscovery = vi.fn(async () => Response.json({ status: "queued" }, { status: 202 }))) {
  return {
    getCurrentUser: async () => ({ userId }),
    createRepository: () => repository,
    submitDiscovery,
    getDiscovery: vi.fn(async () => Response.json({})),
    retryDiscovery: vi.fn(async () => Response.json({})),
  };
}

describe("charged Prospect workflow boundary", () => {
  it("reserves before forwarding discovery and returns the resulting balance", async () => {
    const reserve = vi.fn(async () => ({
      workflow_id: workflowId,
      discovery_job_id: discoveryJobId,
      charge_state: "reserved" as const,
      created: true,
      idempotent: false,
      credit_balance: 4,
    }));
    const submitDiscovery = vi.fn(async () => Response.json({ status: "queued" }, { status: 202 }));
    const response = await createProspectWorkflowHandlers(dependencies({ reserve, ownsDiscovery: vi.fn() }, submitDiscovery)).POST(
      request(), { params: Promise.resolve({ id: caseId }) },
    );

    expect(response.status).toBe(202);
    expect(reserve.mock.invocationCallOrder[0]).toBeLessThan(submitDiscovery.mock.invocationCallOrder[0]);
    expect(response.headers.get("x-searchtrust-credit-balance")).toBe("4");
  });

  it("never calls a provider when the account has no credit", async () => {
    const reserve = vi.fn(async () => { throw new ProspectWorkflowPersistenceError("INSUFFICIENT_CREDITS"); });
    const submitDiscovery = vi.fn();
    const response = await createProspectWorkflowHandlers(dependencies({ reserve, ownsDiscovery: vi.fn() }, submitDiscovery)).POST(
      request(), { params: Promise.resolve({ id: caseId }) },
    );

    expect(response.status).toBe(409);
    expect(submitDiscovery).not.toHaveBeenCalled();
    await expect(response.json()).resolves.toMatchObject({ error: { code: "INSUFFICIENT_CREDITS" } });
  });

  it("hides a discovery task that is not owned by the signed-in user", async () => {
    const repository = { reserve: vi.fn(), ownsDiscovery: vi.fn(async () => false) };
    const handlers = createProspectWorkflowHandlers(dependencies(repository));
    const response = await handlers.GET(new NextRequest(`http://localhost/tasks/${discoveryJobId}`), {
      params: Promise.resolve({ id: discoveryJobId }),
    });
    expect(response.status).toBe(404);
  });
});

describe('confirmed target keyword reservation gate',()=>{
 const reservation={workflow_id:workflowId,discovery_job_id:discoveryJobId,charge_state:'reserved' as const,created:true,idempotent:false,credit_balance:4};
 it('requires confirmed planning revision before any new reservation or provider submission',async()=>{
  const repo={reserve:vi.fn(async(..._input:Parameters<ProspectWorkflowRepository["reserve"]>)=>reservation),ownsDiscovery:vi.fn()},submit=vi.fn(async(..._requests:NextRequest[])=>Response.json({}, {status:202}));
  const handler=createProspectWorkflowHandlers({...dependencies(repo,submit),keywordsEnabled:()=>true});
  const response=await handler.POST(request(),{params:Promise.resolve({id:caseId})});
  expect(response.status).toBe(409);expect(repo.reserve).not.toHaveBeenCalled();expect(submit).not.toHaveBeenCalled();
 });
 it('passes the original query spelling/order and confirmed scope to the atomic keyword reservation',async()=>{
  const repo={reserve:vi.fn(async(..._input:Parameters<ProspectWorkflowRepository["reserve"]>)=>reservation),ownsDiscovery:vi.fn()},handler=createProspectWorkflowHandlers({...dependencies(repo),keywordsEnabled:()=>true});
  const req=request();req.headers.set('x-searchtrust-keyword-planning-revision','2');
  expect((await handler.POST(req,{params:Promise.resolve({id:caseId})})).status).toBe(202);
  expect(repo.reserve.mock.calls[0][0]).toMatchObject({keywords:{queries:requestBody.queries,planningRevision:2,scope:{primary_service:requestBody.primary_service,target_market:market}}});
 });
 it('keeps a pre-existing reserved legacy workflow on its original path while the new flag is on',async()=>{
  const repo={reserve:vi.fn(async(..._input:Parameters<ProspectWorkflowRepository["reserve"]>)=>reservation),ownsDiscovery:vi.fn(),canResumeLegacy:vi.fn(async()=>true)};
  const handler=createProspectWorkflowHandlers({...dependencies(repo),keywordsEnabled:()=>true});
  expect((await handler.POST(request(),{params:Promise.resolve({id:caseId})})).status).toBe(202);
  expect(repo.canResumeLegacy).toHaveBeenCalledWith(userId,caseId,workflowId);
  expect(repo.reserve.mock.calls[0][0]).not.toHaveProperty('keywords');
 });
 it('forwards the exact original request without new fields or headers when the flag is off',async()=>{
  const repo={reserve:vi.fn(async(..._input:Parameters<ProspectWorkflowRepository["reserve"]>)=>reservation),ownsDiscovery:vi.fn()},submit=vi.fn(async(..._requests:NextRequest[])=>Response.json({}, {status:202}));
  const req=request(),beforeBody=await req.clone().text(),beforeHeaders=Object.fromEntries(req.headers);
  expect((await createProspectWorkflowHandlers({...dependencies(repo,submit),keywordsEnabled:()=>false}).POST(req,{params:Promise.resolve({id:caseId})})).status).toBe(202);
  const forwarded=submit.mock.calls[0][0];expect(await forwarded.clone().text()).toBe(beforeBody);expect(Object.fromEntries(forwarded.headers)).toEqual(beforeHeaders);
  expect(repo.reserve.mock.calls[0][0]).not.toHaveProperty('keywords');
 });
});


describe("search allowance before any Prospect charge", () => {
  it.each(["insufficient", "unavailable"] as const)("does not reserve or launch when quota is %s", async allowance => {
    const repository = {reserve:vi.fn(),ownsDiscovery:vi.fn(),hasReservation:vi.fn(async()=>false)};
    const submit = vi.fn();
    const checkSearchAllowance = vi.fn(async()=>allowance);
    const response = await createProspectWorkflowHandlers({
      ...dependencies(repository,submit),checkSearchAllowance,
    }).POST(request(),{params:Promise.resolve({id:caseId})});
    expect(response.status).toBe(allowance === "insufficient" ? 409 : 503);
    expect(await response.json()).toMatchObject({
      error:{code:allowance === "insufficient" ? "SERPAPI_QUOTA_INSUFFICIENT" : "SERPAPI_QUOTA_UNAVAILABLE"},
    });
    expect(checkSearchAllowance).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({queries:requestBody.queries}));
    expect(repository.reserve).not.toHaveBeenCalled();
    expect(submit).not.toHaveBeenCalled();
  });

  it("checks a new reservation before it charges and preserves the existing idempotent workflow", async () => {
    const reserve = vi.fn(async () => ({
      workflow_id:workflowId,discovery_job_id:discoveryJobId,charge_state:"reserved" as const,
      created:true,idempotent:false,credit_balance:4,
    }));
    const checkSearchAllowance = vi.fn(async()=>"available" as const);
    const hasReservation = vi.fn(async()=>false);
    const handlers = createProspectWorkflowHandlers({
      ...dependencies({reserve,ownsDiscovery:vi.fn(),hasReservation}),checkSearchAllowance,
    });
    expect((await handlers.POST(request(),{params:Promise.resolve({id:caseId})})).status).toBe(202);
    expect(checkSearchAllowance.mock.invocationCallOrder[0]).toBeLessThan(reserve.mock.invocationCallOrder[0]);
    hasReservation.mockResolvedValue(true);
    expect((await handlers.POST(request(),{params:Promise.resolve({id:caseId})})).status).toBe(202);
    expect(checkSearchAllowance).toHaveBeenCalledTimes(1);
  });
});

it("rejects a stale Case market before allowance, debit or discovery", async()=>{
 const repo={reserve:vi.fn(),ownsDiscovery:vi.fn(),matchesMarket:vi.fn(async()=>false)};
 const checkSearchAllowance=vi.fn(),submit=vi.fn();
 const handler=createProspectWorkflowHandlers({...dependencies(repo,submit),keywordsEnabled:()=>true,checkSearchAllowance});
 const req=request();req.headers.set("x-searchtrust-keyword-planning-revision","2");
 const res=await handler.POST(req,{params:Promise.resolve({id:caseId})});
 expect(res.status).toBe(409);
 expect(await res.text()).toContain("CASE_MARKET_MISMATCH");
 expect(repo.matchesMarket).toHaveBeenCalledWith(expect.any(String),caseId,market);
 expect(checkSearchAllowance).not.toHaveBeenCalled();
 expect(repo.reserve).not.toHaveBeenCalled();
 expect(submit).not.toHaveBeenCalled();
});

it("routes a second account's nine-keyword plan only in global mode and only for supported trades", async () => {
  const pilotId = "55555555-5555-4555-8555-555555555555";
  const reserve = vi.fn();
  const deps = dependencies({ reserve, ownsDiscovery: vi.fn() });
  // Stop at the allowance check, before any reservation or provider.
  const checkSearchAllowance = vi.fn(async () => "insufficient" as const);
  const handlers = createProspectWorkflowHandlers({
    ...deps, keywordsEnabled: () => true, checkSearchAllowance,
  });
  const post = (primary_service: string) => {
    const { url, headers } = request();
    headers.set("x-searchtrust-keyword-planning-revision", "1");
    return handlers.POST(new NextRequest(url, {
      method: "POST", headers,
      body: JSON.stringify({
        ...requestBody, primary_service,
        queries: Array.from({ length: 9 }, (_, i) => "repair Austin " + i),
      }),
    }), { params: Promise.resolve({ id: caseId }) });
  };
  try {
    vi.stubEnv("V26_ACCOUNT_IDS", pilotId);
    expect((await post("Plumber")).status).toBe(409);
    expect(checkSearchAllowance).not.toHaveBeenCalled();
    vi.stubEnv("V26_ACCOUNT_IDS", "all");
    expect((await post("Garage door supplier")).status).toBe(409);
    expect(checkSearchAllowance).not.toHaveBeenCalled();
    const response = await post("Plumber");
    expect(checkSearchAllowance).toHaveBeenCalledWith(expect.objectContaining({ industry_v26: true }));
    expect(await response.json()).toMatchObject({ error: { code: "SERPAPI_QUOTA_INSUFFICIENT" } });
    expect(reserve).not.toHaveBeenCalled();
    expect(deps.submitDiscovery).not.toHaveBeenCalled();
  } finally {
    vi.unstubAllEnvs();
  }
});

describe("server-owned grid entitlement", () => {
  it("rejects browser flags, disabled and unlisted grids before checking allowance or reserving", async () => {
    const repo = { reserve: vi.fn(), ownsDiscovery: vi.fn() }, checkSearchAllowance = vi.fn(), submit = vi.fn();
    const api = createProspectWorkflowHandlers({ ...dependencies(repo, submit), checkSearchAllowance });
    const ctx = { params: Promise.resolve({ id: caseId }) };
    const grid = { local_rank_grid: [{ business_line_id: "plumbing", query: "plumber" }] };
    try {
      vi.stubEnv("V22_LOCAL_GRID_ENABLED", "false").stubEnv("LOCAL_GRID_ACCOUNT_IDS", userId);
      expect((await api.POST(request(grid), ctx)).status).toBe(400);
      vi.stubEnv("V22_LOCAL_GRID_ENABLED", "true").stubEnv("LOCAL_GRID_ACCOUNT_IDS", "another");
      expect((await api.POST(request(grid), ctx)).status).toBe(400);
      vi.stubEnv("LOCAL_GRID_ACCOUNT_IDS", userId);
      expect((await api.POST(request({ ...grid, gridEnabled: true }), ctx)).status).toBe(400);
      expect(checkSearchAllowance).not.toHaveBeenCalled();
      expect(repo.reserve).not.toHaveBeenCalled();
      expect(submit).not.toHaveBeenCalled();
      checkSearchAllowance.mockResolvedValue("available");
      repo.reserve.mockResolvedValue({ credit_balance: 5 });
      submit.mockResolvedValue(Response.json({ status: "queued" }, { status: 202 }));
      expect((await api.POST(request(grid), ctx)).status).toBe(202);
      expect(checkSearchAllowance).toHaveBeenCalledWith({ ...requestBody, ...grid });
      expect(await submit.mock.calls[0][0].json()).toEqual({ ...requestBody, ...grid });
    } finally { vi.unstubAllEnvs(); }
  });
});
