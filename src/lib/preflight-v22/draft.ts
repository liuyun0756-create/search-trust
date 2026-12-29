import { matchesGridIntent } from "../local-rank-grid/rivals";
import { validGridEdits, validGridRequest } from "../local-rank-grid/services";
import {validPreflightBranchReceipt} from "@/lib/preflight-branch/contracts";
import {validKeywordBinding,type TargetKeyword} from '../target-keywords/contracts';
import type { WorkGoal } from "./contracts";
import { parseDiscoveryRequest, parseDiscoveryStatusResponse, parsePreflightResponse } from "./validate";
import {
  createNewCaseDraft,
  DRAFT_SCHEMA_VERSION,
  KEYWORD_DRAFT_SCHEMA_VERSION,
  reduceWorkspaceState,
  type BusinessConfirmation,
  type NewCaseDraft,
  type WorkspaceStage,
} from "./state-machine";

export const NEW_CASE_DRAFT_STORAGE_KEY = "searchtrust:v2.2:new-case-draft";

export interface DraftStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

const goals = new Set<WorkGoal>(["win_new_client", "work_existing_client"]);
const stages = new Set<WorkspaceStage>([
  "goal_website", "preflight_running", "preflight_failed", "business_confirmation",
  "prospect_start",
  "competitor_discovery_running", "competitor_confirmation", "competitor_discovery_failed", "coverage", "auth_handoff",
]);
const uuidV4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const topLevelKeys = new Set([
  "schema_version", "created_at", "updated_at", "expires_at", "stage", "goal", "draft_case_id", "site_url", "gbp_url",
  "preflight", "preflight_error", "business_confirmation", "discovery_job_id", "discovery_idempotency_key", "discovery_status",
  "prospect_workflow_id", "branch_confirmation",
  "discovery_error", "supplemental_website_urls", "selected_competitor_ids",
  "analysis_job_id", "analysis_idempotency_key", "previous_analysis_job_id",
]);

function object(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function safeUrlInput(value: unknown): string {
  return typeof value === "string" && value.length <= 2083 && !/[\u0000-\u001f]/.test(value) ? value : "";
}

function safeGoal(value: unknown): WorkGoal {
  return typeof value === "string" && goals.has(value as WorkGoal) ? value as WorkGoal : "win_new_client";
}

function recoverSafe(value: unknown, now: Date,keywordsEnabled=false): NewCaseDraft {
  const record = object(value) ? value : {};
  const gbp = record.gbp_url;
  return createNewCaseDraft(now, crypto.randomUUID(), {
    goal: safeGoal(record.goal),
    target_keywords_enabled:keywordsEnabled,
    site_url: safeUrlInput(record.site_url),
    gbp_url: gbp === null ? null : safeUrlInput(gbp) || null,
  });
}

function validBusinessConfirmation(value: unknown): value is BusinessConfirmation {
  if (!object(value) || Object.keys(value).some((key) => !["business_identity", "primary_service", "target_market"].includes(key))) return false;
  const probe = {
    case_id: "11111111-1111-4111-8111-111111111111",
    business_identity: value.business_identity,
    primary_service: value.primary_service,
    target_market: value.target_market,
    queries: ["one", "two", "three"],
  };
  return parseDiscoveryRequest(probe).ok;
}

export function parseDraft(value: unknown, now = new Date()): NewCaseDraft | null {
  const keyword=object(value)&&value.schema_version===KEYWORD_DRAFT_SCHEMA_VERSION;
  if (!object(value) || Object.keys(value).some((key) => !topLevelKeys.has(key)&&!(keyword&&["target_keywords","discovery_keywords","grid_edits","local_rank_grid"].includes(key)))) return null;
  if (![DRAFT_SCHEMA_VERSION,KEYWORD_DRAFT_SCHEMA_VERSION].includes(value.schema_version as typeof DRAFT_SCHEMA_VERSION) || !goals.has(value.goal as WorkGoal) || !stages.has(value.stage as WorkspaceStage)) return null;
  if (typeof value.created_at !== "string" || typeof value.updated_at !== "string" || typeof value.expires_at !== "string") return null;
  const createdAt = Date.parse(value.created_at);
  const updatedAt = Date.parse(value.updated_at);
  const expiresAt = Date.parse(value.expires_at);
  // A paid workflow is recovered against the server's charge/task state. Its
  // local TTL must not discard the only reference to an in-progress analysis.
  const serverWorkflow = typeof value.prospect_workflow_id === "string" && uuidV4.test(value.prospect_workflow_id);
  if (![createdAt, updatedAt, expiresAt].every(Number.isFinite) || updatedAt < createdAt || expiresAt <= createdAt
    || (!serverWorkflow && (expiresAt <= updatedAt || expiresAt <= now.getTime()))) return null;
  if (typeof value.draft_case_id !== "string" || !uuidV4.test(value.draft_case_id)) return null;
  if (typeof value.site_url !== "string" || !(typeof value.gbp_url === "string" || value.gbp_url === null)) return null;
  if (value.preflight !== null && !parsePreflightResponse(value.preflight).ok) return null;
  if (value.branch_confirmation != null && !validPreflightBranchReceipt(value.branch_confirmation)) return null;
  const discovery = value.discovery_status === null ? null : parseDiscoveryStatusResponse(value.discovery_status);
  if (discovery && !discovery.ok) return null;
  if (!(value.discovery_error === null || (object(value.discovery_error)
    && Object.keys(value.discovery_error).every((key) => ["code", "message", "retryable"].includes(key))
    && typeof value.discovery_error.code === "string" && typeof value.discovery_error.message === "string" && typeof value.discovery_error.retryable === "boolean"))) return null;
  if (value.business_confirmation !== null && !validBusinessConfirmation(value.business_confirmation)) return null;
  if (!(value.prospect_workflow_id === null || (typeof value.prospect_workflow_id === "string" && uuidV4.test(value.prospect_workflow_id)))) return null;
  if (!(value.discovery_job_id === null || (typeof value.discovery_job_id === "string" && uuidV4.test(value.discovery_job_id)))) return null;
  if (!(value.discovery_idempotency_key === null || (typeof value.discovery_idempotency_key === "string" && /^[A-Za-z0-9._:-]{8,200}$/.test(value.discovery_idempotency_key)))) return null;
  if (!(value.analysis_job_id === undefined || value.analysis_job_id === null || (typeof value.analysis_job_id === "string" && uuidV4.test(value.analysis_job_id)))) return null;
  if (!(value.analysis_idempotency_key === undefined || value.analysis_idempotency_key === null || (typeof value.analysis_idempotency_key === "string" && /^[A-Za-z0-9._:-]{8,200}$/.test(value.analysis_idempotency_key)))) return null;
  if (!(value.previous_analysis_job_id === undefined || value.previous_analysis_job_id === null || (typeof value.previous_analysis_job_id === "string" && uuidV4.test(value.previous_analysis_job_id)))) return null;
  if (!Array.isArray(value.supplemental_website_urls) || value.supplemental_website_urls.length > 3 || !value.supplemental_website_urls.every((item) => typeof item === "string" && item.length <= 2083)) return null;
  if (!Array.isArray(value.selected_competitor_ids) || value.selected_competitor_ids.length > 3 || !value.selected_competitor_ids.every((item) => typeof item === "string") || new Set(value.selected_competitor_ids).size !== value.selected_competitor_ids.length) return null;
  if (!(value.preflight_error === null || (object(value.preflight_error) && typeof value.preflight_error.code === "string" && typeof value.preflight_error.message === "string"))) return null;
  if(keyword){
    if (value.grid_edits !== undefined && !validGridEdits(value.grid_edits)) return null;
    if (value.local_rank_grid !== undefined && (!value.business_confirmation
      || !validGridRequest(value.local_rank_grid, value.business_confirmation.target_market))) return null;
    const rivals = discovery?.value.result?.local_rank_grid_rivals;
    if (rivals && !matchesGridIntent(rivals, value.local_rank_grid)) return null;
    const selection=value.target_keywords,binding=value.discovery_keywords;
    if(binding!==null&&!validKeywordBinding(binding))return null;
    if(selection!==null){
      if(!object(selection)||Object.keys(selection).sort().join()!=="binding,case_id,items"||!Array.isArray(selection.items)||selection.items.length>10
       ||!selection.items.every((k:TargetKeyword)=>k&&typeof k.query==="string"&&k.query.length<=10000&&["seo","system_accepted"].includes(k.origin)&&Array.isArray(k.suggestion_refs)&&k.suggestion_refs.length<=10&&k.suggestion_refs.every(r=>typeof r==="string"&&r.length<=300))
       ||(selection.case_id!==null&&(typeof selection.case_id!=="string"||!uuidV4.test(selection.case_id)))
       ||(selection.binding!==null&&!validKeywordBinding(selection.binding)))return null;
      if(selection.binding&&JSON.stringify((selection.items as TargetKeyword[]).map(k=>k.query))!==JSON.stringify((selection.binding as {queries:string[]}).queries))return null;
    }
  }
  return {
    ...value,
    analysis_job_id: value.analysis_job_id ?? null,
    analysis_idempotency_key: value.analysis_idempotency_key ?? null,
    previous_analysis_job_id: value.previous_analysis_job_id ?? null,
  } as unknown as NewCaseDraft;
}

export function loadDraft(storage: DraftStorage, now = new Date(),keywordsEnabled=false): NewCaseDraft {
  const raw = storage.getItem(NEW_CASE_DRAFT_STORAGE_KEY);
  if (!raw) return createNewCaseDraft(now,undefined,{target_keywords_enabled:keywordsEnabled});
  let value: unknown;
  try { value = JSON.parse(raw); } catch {
    storage.removeItem(NEW_CASE_DRAFT_STORAGE_KEY);
    return createNewCaseDraft(now,undefined,{target_keywords_enabled:keywordsEnabled});
  }
  const parsed = parseDraft(value, now);
  if (parsed) {
    const discoveryExpiry = parsed.discovery_status?.result?.expires_at;
    return discoveryExpiry && Date.parse(discoveryExpiry) <= now.getTime()
      ? reduceWorkspaceState(parsed, { type: "DISCOVERY_EXPIRED" }, now)
      : parsed;
  }
  storage.removeItem(NEW_CASE_DRAFT_STORAGE_KEY);
  return recoverSafe(value, now,keywordsEnabled);
}

export function saveDraft(storage: DraftStorage, draft: NewCaseDraft): void {
  const parsed = parseDraft(draft, new Date(Date.parse(draft.updated_at)));
  if (!parsed) {
    const expired = Date.parse(draft.expires_at) <= Date.parse(draft.updated_at);
    throw new Error(expired ? "NEW_CASE_DRAFT_EXPIRED" : "INVALID_NEW_CASE_DRAFT");
  }
  storage.setItem(NEW_CASE_DRAFT_STORAGE_KEY, JSON.stringify(parsed));
}

export function clearDraft(storage: DraftStorage): void {
  storage.removeItem(NEW_CASE_DRAFT_STORAGE_KEY);
}
