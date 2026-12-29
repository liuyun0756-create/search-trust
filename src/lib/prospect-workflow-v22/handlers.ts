import {branchConfirmationHeader} from "../preflight-branch/contracts";
import {supportsIndustry} from '../target-keywords/industry';
import { localGridAccount } from "../local-rank-grid/config";
import {industryAccount} from '../target-keywords/config';
import {checkedKeywordQueries} from '../target-keywords/contracts';
import { NextRequest, NextResponse } from "next/server";

import { parseDiscoveryRequest } from "@/lib/preflight-v22/validate";
import type { ProspectWorkflowRepository } from "./repository";
import { ProspectWorkflowPersistenceError } from "./repository";
import { isUuid } from "./contracts";

const IDEMPOTENCY = /^[A-Za-z0-9._:-]{8,200}$/;

interface Dependencies {
  keywordsEnabled?():boolean;
  checkSearchAllowance?(body:unknown): Promise<"available"|"insufficient"|"unavailable">;
  getCurrentUser(): Promise<{ userId: string } | null>;
  createRepository(): ProspectWorkflowRepository;
  submitDiscovery(request: NextRequest, industry?:boolean): Promise<Response>;
  getDiscovery(request: NextRequest, context: { params: Promise<{ id: string }> }): Promise<Response>;
  retryDiscovery(request: NextRequest, context: { params: Promise<{ id: string }> }): Promise<Response>;
}

function error(code: string, message: string, status: number) {
  return NextResponse.json({ error: { code, message } }, { status, headers: { "cache-control": "no-store" } });
}

export function createProspectWorkflowHandlers(dependencies: Dependencies) {
  type CaseContext = { params: Promise<{ id: string }> };
  type DiscoveryContext = { params: Promise<{ id: string }> };

  return {
    async POST(request: NextRequest, context: CaseContext) {
      const user = await dependencies.getCurrentUser();
      if (!user) return error("UNAUTHORIZED", "Sign in to start prospect discovery.", 401);
      const caseId = (await context.params).id;
      const workflowId = request.headers.get("x-searchtrust-workflow-id") ?? "";
      const discoveryJobId = request.headers.get("x-searchtrust-discovery-job-id") ?? "";
      const idempotencyKey = request.headers.get("x-searchtrust-workflow-idempotency-key") ?? "";
      const taskIdempotencyKey = request.headers.get("idempotency-key") ?? "";
      if (!isUuid(caseId) || !isUuid(workflowId) || !isUuid(discoveryJobId) || !IDEMPOTENCY.test(idempotencyKey) || !IDEMPOTENCY.test(taskIdempotencyKey)) {
        return error("INVALID_REQUEST", "The Prospect workflow identifiers are invalid.", 400);
      }
      let body: unknown;
      try { body = await request.clone().json(); } catch {
        return error("INVALID_REQUEST", "The competitor discovery request is invalid.", 400);
      }
      const parsed = parseDiscoveryRequest(body);
      if (!parsed.ok || parsed.value.case_id !== caseId || (parsed.value.local_rank_grid && !localGridAccount(user.userId))) {
        return error("INVALID_REQUEST", "The discovery request does not match this Case.", 400);
      }
      const keywordRevision=request.headers.get("x-searchtrust-keyword-planning-revision");
      let repo:ProspectWorkflowRepository;
      let keywordsOn=dependencies.keywordsEnabled?.()===true;
      try{
        repo=dependencies.createRepository();
        if(keywordsOn&&keywordRevision===null&&await repo.canResumeLegacy?.(user.userId,caseId,workflowId))keywordsOn=false;
      }catch{return error("PROSPECT_WORKFLOW_UNAVAILABLE","The saved workflow could not be checked. Reload before continuing; no credit has been reserved.",503);}

      const industry=keywordsOn&&industryAccount(user.userId)&&supportsIndustry(parsed.value);
      if ((!industry&&parsed.value.queries.length>5)||(industry&&parsed.value.supplemental_website_urls?.length))
        return error("INVALID_REQUEST","Check the keyword list and automatic comparison settings. No credit has been reserved.",409);
      if((keywordsOn&&(keywordRevision===null||!/^[1-9][0-9]{0,9}$/.test(keywordRevision)||Number(keywordRevision)>2147483647
         ||!checkedKeywordQueries(parsed.value.queries,industry?10:5)||parsed.value.queries.some(q=>q!==q.trim())))||(!keywordsOn&&keywordRevision!==null))
        return error("TARGET_KEYWORDS_REQUIRED",industry?"Confirm 3–10 distinct keywords before starting. No credit has been reserved.":"Confirm and save 3–5 target keywords before starting. No credit has been reserved.",409);
      const branchId=request.headers.get(branchConfirmationHeader);
      if (branchId!==null && !isUuid(branchId)) return error("GBP_BRANCH_INVALID", "The saved branch could not be verified.", 400);
      let reserved;
      try {
        reserved = await repo.hasReservation?.(user.userId,caseId,workflowId,discoveryJobId);
        if (!reserved && keywordsOn && repo.matchesMarket && !await repo.matchesMarket(user.userId,caseId,parsed.value.target_market)) {
          return error("CASE_MARKET_MISMATCH","Review the saved Case market and confirm the keywords again. No credit was used.",409);
        }
      } catch {
        return error("PROSPECT_WORKFLOW_UNAVAILABLE","Could not verify the saved Case. No credit was used.",503);
      }
      if (dependencies.checkSearchAllowance) {
        let allowance: Awaited<ReturnType<NonNullable<Dependencies["checkSearchAllowance"]>>>;
        try {
          allowance = reserved
            ? "available" : await dependencies.checkSearchAllowance(industry?{...parsed.value,industry_v26:true}:parsed.value);
        } catch {
          allowance = "unavailable";
        }
        if (allowance === "insufficient") {
          return error("SERPAPI_QUOTA_INSUFFICIENT", "There is not enough search allowance to complete this report. No credit was used.", 409);
        }
        if (allowance === "unavailable") {
          return error("SERPAPI_QUOTA_UNAVAILABLE", "The search allowance could not be checked. No credit was used. Try again later.", 503);
        }
      }
      let reservation;
      try {
        reservation = await repo.reserve({
          userId: user.userId,
          caseId,
          workflowId,
          discoveryJobId,
          idempotencyKey,
          taskIdempotencyKey,
          ...(branchId ? {branch:{confirmationId:branchId,publicGbpUrl:parsed.value.business_identity.public_gbp_url ?? null}} : {}),
          ...(keywordsOn?{keywords:{queries:parsed.value.queries,planningRevision:Number(keywordRevision),scope:{primary_service:parsed.value.primary_service,target_market:parsed.value.target_market}}}:{}),
        });
      } catch (cause) {
        if (cause instanceof ProspectWorkflowPersistenceError && cause.code.startsWith("GBP_BRANCH_")) {
          return error(cause.code, "The branch confirmation could not be used. Confirm again or continue without it.", 409);
        }
        if (cause instanceof ProspectWorkflowPersistenceError && cause.code === "INSUFFICIENT_CREDITS") {
          return error("INSUFFICIENT_CREDITS", "Buy 1 credit to start this Prospect analysis.", 409);
        }
        if(cause instanceof ProspectWorkflowPersistenceError&&["PLANNING_SETTINGS_CONFLICT","TARGET_KEYWORDS_DISCOVERY_CONFLICT"].includes(cause.code))
          return error(cause.code,"Saved target keywords changed. Reload and confirm the list before starting. No credit has been reserved.",409);
        return error("PROSPECT_WORKFLOW_UNAVAILABLE", "The Prospect workflow could not be reserved yet.", 409);
      }
      if (reservation.charge_state === "compensated") {
        return error("PROSPECT_WORKFLOW_COMPENSATED", "This attempt was closed and its credit was returned. Start a new analysis to continue.", 409);
      }
      const response = industry?await dependencies.submitDiscovery(request,true):await dependencies.submitDiscovery(request);
      response.headers.set("x-searchtrust-workflow-id", reservation.workflow_id);
      response.headers.set("x-searchtrust-credit-balance", String(reservation.credit_balance));
      response.headers.set("cache-control", "no-store");
      return response;
    },

    async GET(request: NextRequest, context: DiscoveryContext) {
      const user = await dependencies.getCurrentUser();
      if (!user) return error("UNAUTHORIZED", "Sign in to view prospect discovery.", 401);
      const discoveryJobId = (await context.params).id;
      if (!isUuid(discoveryJobId)) return error("INVALID_REQUEST", "The discovery task ID is invalid.", 400);
      try {
        if (!await dependencies.createRepository().ownsDiscovery(user.userId, discoveryJobId)) {
          return error("DISCOVERY_JOB_NOT_FOUND", "The competitor discovery task was not found.", 404);
        }
      } catch {
        return error("PROSPECT_WORKFLOW_UNAVAILABLE", "The Prospect workflow could not be checked yet.", 503);
      }
      return dependencies.getDiscovery(request, context);
    },

    async RETRY(request: NextRequest, context: DiscoveryContext) {
      const user = await dependencies.getCurrentUser();
      if (!user) return error("UNAUTHORIZED", "Sign in to retry prospect discovery.", 401);
      const discoveryJobId = (await context.params).id;
      if (!isUuid(discoveryJobId)) return error("INVALID_REQUEST", "The discovery task ID is invalid.", 400);
      try {
        if (!await dependencies.createRepository().ownsDiscovery(user.userId, discoveryJobId)) {
          return error("DISCOVERY_JOB_NOT_FOUND", "The competitor discovery task was not found.", 404);
        }
      } catch {
        return error("PROSPECT_WORKFLOW_UNAVAILABLE", "The Prospect workflow could not be checked yet.", 503);
      }
      return dependencies.retryDiscovery(request, context);
    },
  };
}
