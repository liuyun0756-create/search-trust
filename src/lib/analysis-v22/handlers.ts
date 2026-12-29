import { NextRequest, NextResponse } from "next/server";

import { localGridAccount } from "../local-rank-grid/config";
import type { AnalysisRepository } from "./repository";
import { parseAnalyzeRequest, parseTaskCreateResponse } from "./validate";
import { parseVersionedTaskStatus, completedReportId } from "./versioned-status";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const IDEMPOTENCY_PATTERN = /^[A-Za-z0-9._:-]{8,200}$/;
const MAX_BODY_BYTES = 128 * 1024;

type CurrentUser = { userId: string } | null;
interface UpstreamConfig { baseUrl: string; token: string }
interface Dependencies {
  getCurrentUser(): Promise<CurrentUser>;
  createRepository(): AnalysisRepository;
  getConfig(): UpstreamConfig | null;
  fetcher: typeof fetch;
  timeoutMs: number;
  isCapabilityIntakeEnabled?(): boolean;
  isCapabilityReadEnabled?(): boolean;
  isPlanningEnabled?():boolean;
  isTargetKeywordsEnabled?():boolean;
}

function jsonError(code: string, message: string, status: number) {
  return NextResponse.json({ error: { code, message } }, { status });
}

async function upstream(deps: Dependencies, path: string, init: RequestInit) {
  const config = deps.getConfig();
  if (!config) return { response: null, error: jsonError("V22_ANALYSIS_NOT_CONFIGURED", "The v2.2 analysis service is not configured.", 503) };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), deps.timeoutMs);
  try {
    const response = await deps.fetcher(`${config.baseUrl}${path}`, {
      ...init,
      cache: "no-store",
      redirect: "error",
      signal: controller.signal,
      headers: { "content-type": "application/json", authorization: `Bearer ${config.token}`, ...(init.headers ?? {}) },
    });
    const payload: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      const status = response.status === 404 ? 404 : response.status === 409 || response.status === 422 ? 409 : response.status === 503 ? 503 : 502;
      return { response: null, error: jsonError("V22_ANALYSIS_UNAVAILABLE", "The analysis task could not be started or checked yet.", status) };
    }
    return { response: { status: response.status, payload }, error: null };
  } catch (error) {
    const timedOut = error instanceof Error && error.name === "AbortError";
    return { response: null, error: jsonError(timedOut ? "V22_ANALYSIS_TIMEOUT" : "V22_ANALYSIS_UNAVAILABLE", timedOut ? "The analysis service took too long to respond." : "The analysis service is temporarily unavailable.", timedOut ? 504 : 503) };
  } finally {
    clearTimeout(timer);
  }
}

export function createAnalysisSubmitHandler(deps: Dependencies) {
  return async function POST(request: NextRequest) {
    const user = await deps.getCurrentUser();
    if (!user) return jsonError("UNAUTHORIZED", "Sign in to start this analysis.", 401);
    const jobId = request.headers.get("x-searchtrust-job-id") ?? "";
    const discoveryId = request.headers.get("x-searchtrust-discovery-id") ?? "";
    const workflowId = request.headers.get("x-searchtrust-workflow-id") ?? "";
    const idempotencyKey = request.headers.get("idempotency-key") ?? "";
    const previousJobId = request.headers.get("x-searchtrust-previous-job-id");
    if (!UUID_PATTERN.test(jobId) || !UUID_PATTERN.test(discoveryId) || !UUID_PATTERN.test(workflowId) || !IDEMPOTENCY_PATTERN.test(idempotencyKey)
      || (previousJobId !== null && !UUID_PATTERN.test(previousJobId))) {
      return jsonError("INVALID_REQUEST", "The analysis identifiers are invalid.", 400);
    }
    let body: unknown;
    try {
      const text = await request.text();
      if (new TextEncoder().encode(text).byteLength > MAX_BODY_BYTES) throw new Error();
      body = JSON.parse(text);
    } catch {
      return jsonError("INVALID_REQUEST", "The analysis request is invalid.", 400);
    }
    const parsed = parseAnalyzeRequest(body);
    if (!parsed.ok || (parsed.value.local_rank_grid && !localGridAccount(user.userId)))
      return jsonError("INVALID_REQUEST", "The analysis request is invalid.", 400);
    if (deps.isCapabilityIntakeEnabled?.()) {
      const planningRevision=request.headers.get("x-searchtrust-planning-revision");
      if(deps.isPlanningEnabled?.() && (planningRevision===null||!/^(0|[1-9][0-9]{0,9})$/.test(planningRevision)||Number(planningRevision)>2147483647))
        return jsonError("PLANNING_SETTINGS_REQUIRED","Reload and confirm the saved planning settings before starting this diagnosis.",409);
      if (parsed.value.report_type !== "prospect") return jsonError("INVALID_REQUEST", "Only a confirmed Prospect analysis can start here.", 400);
      // The backend verifies discovery, then atomically binds the original
      // reserved workflow + business version + preparation. No legacy bind first.
      const result = await upstream(deps, "/api/v2/capability-acquisition", {
        method: "POST", body: JSON.stringify(parsed.value),
        headers: { "X-SearchTrust-User-ID": user.userId, "X-SearchTrust-Job-ID": jobId,
          "X-SearchTrust-Discovery-ID": discoveryId, "X-SearchTrust-Workflow-ID": workflowId,
          "Idempotency-Key": idempotencyKey, ...(previousJobId ? { "X-SearchTrust-Previous-Job-ID": previousJobId } : {}),
          ...(deps.isPlanningEnabled?.()?{"X-SearchTrust-Planning-Revision":planningRevision!}:{}),
          ...(deps.isTargetKeywordsEnabled?.()&&request.headers.has("x-searchtrust-keyword-planning-revision")?{
            "X-SearchTrust-Keyword-Planning-Revision":request.headers.get("x-searchtrust-keyword-planning-revision")!,
            "X-SearchTrust-Keyword-Digest":request.headers.get("x-searchtrust-keyword-digest")??""}:{}),
        },
      });
      if (result.error) return result.error;
      const checked = parseVersionedTaskStatus(result.response!.payload, jobId, parsed.value.case_id);
      if (!checked.ok || ("report" in checked.value && checked.value.report !== null)) {
        return jsonError("V22_UPSTREAM_CONTRACT_INVALID", "The analysis service returned an invalid response.", 502);
      }
      return NextResponse.json(checked.value, { status: 202 });
    }
    try {
      await deps.createRepository().start(user.userId, parsed.value.case_id, workflowId, jobId, idempotencyKey, previousJobId);
    } catch {
      return jsonError("ANALYSIS_ENTITLEMENT_UNAVAILABLE", "This Case does not have an available prospect report entitlement.", 409);
    }
    const result = await upstream(deps, "/api/v2/analyze", {
      method: "POST",
      body: JSON.stringify(parsed.value),
      headers: { "X-SearchTrust-Job-ID": jobId, "X-SearchTrust-Discovery-ID": discoveryId, "X-SearchTrust-Workflow-ID": workflowId, "Idempotency-Key": idempotencyKey },
    });
    if (result.error) return result.error;
    const validated = parseTaskCreateResponse(result.response!.payload);
    if (!validated.ok || validated.value.job_id !== jobId) return jsonError("V22_UPSTREAM_CONTRACT_INVALID", "The analysis service returned an invalid response.", 502);
    return NextResponse.json(validated.value, { status: 202 });
  };
}

export function createLatestAnalysisHandler(deps: Dependencies) {
  return async function GET(_request: NextRequest, context: { params: Promise<{ id: string }> }) {
    const user = await deps.getCurrentUser();
    if (!user) return jsonError("UNAUTHORIZED", "Sign in to view this analysis.", 401);
    const { id: caseId } = await context.params;
    if (!UUID_PATTERN.test(caseId)) return jsonError("INVALID_REQUEST", "The Case ID is invalid.", 400);
    const repository = deps.createRepository();
    if (!repository.getLatestOwnedForCase) return jsonError("ANALYSIS_LOOKUP_FAILED", "The analysis task could not be checked yet.", 500);
    let job;
    try { job = await repository.getLatestOwnedForCase(user.userId, caseId); } catch {
      return jsonError("ANALYSIS_LOOKUP_FAILED", "The analysis task could not be checked yet.", 500);
    }
    if (!job) return new NextResponse(null, { status: 204 });
    return NextResponse.json(job);
  };
}

export function createAnalysisStreamHandler(deps: Dependencies) {
  return async function GET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
    const user = await deps.getCurrentUser();
    if (!user) return jsonError("UNAUTHORIZED", "Sign in to view this analysis.", 401);
    const { id } = await context.params;
    if (!UUID_PATTERN.test(id)) return jsonError("INVALID_REQUEST", "The analysis task ID is invalid.", 400);
    const repository = deps.createRepository();
    const owned = await repository.getOwned(user.userId, id).catch(() => null);
    if (!owned) return jsonError("ANALYSIS_NOT_FOUND", "The analysis task was not found.", 404);
    if (deps.isCapabilityReadEnabled?.() && repository.getAcquisitionStatus) {
      try {
        const saved = await repository.getAcquisitionStatus(user.userId, id);
        if (saved !== null) {
          const checked = parseVersionedTaskStatus(saved,id,owned.caseId);
          if (!checked.ok) throw new Error();
          return new Response(`retry: 10000\nid: ${checked.value.revision}\nevent: state\ndata: ${JSON.stringify(checked.value)}\n\n`, {
            headers: { "content-type":"text/event-stream", "cache-control":"no-cache, no-transform" },
          });
        }
      } catch { return jsonError("ANALYSIS_LOOKUP_FAILED", "The analysis task could not be checked yet.",503); }
    }
    const config = deps.getConfig();
    if (!config) return jsonError("V22_ANALYSIS_NOT_CONFIGURED", "The v2.2 analysis service is not configured.", 503);
    const headers: Record<string, string> = {
      authorization: `Bearer ${config.token}`,
      accept: "text/event-stream",
    };
    const lastEventId = request.headers.get("last-event-id");
    if (lastEventId) headers["last-event-id"] = lastEventId;
    try {
      const response = await deps.fetcher(`${config.baseUrl}/api/v2/tasks/${id}/stream`, {
        headers,
        cache: "no-store",
        signal: request.signal,
      });
      if (!response.ok || !response.body) return jsonError("V22_ANALYSIS_UNAVAILABLE", "Reconnecting to the report task.", 503);
      return new Response(response.body, {
        status: 200,
        headers: {
          "content-type": "text/event-stream",
          "cache-control": "no-cache, no-transform",
          connection: "keep-alive",
        },
      });
    } catch {
      return jsonError("V22_ANALYSIS_UNAVAILABLE", "Reconnecting to the report task.", 503);
    }
  };
}

export function createAnalysisStatusHandler(deps: Dependencies) {
  return async function GET(_request: NextRequest, context: { params: Promise<{ id: string }> }) {
    const user = await deps.getCurrentUser();
    if (!user) return jsonError("UNAUTHORIZED", "Sign in to view this analysis.", 401);
    const { id } = await context.params;
    if (!UUID_PATTERN.test(id)) return jsonError("INVALID_REQUEST", "The analysis task ID is invalid.", 400);
    const repository = deps.createRepository();
    let job;
    try { job = await repository.getOwned(user.userId, id); } catch {
      return jsonError("ANALYSIS_LOOKUP_FAILED", "The analysis task could not be checked yet.", 500);
    }
    if (!job) return jsonError("ANALYSIS_NOT_FOUND", "The analysis task was not found.", 404);
    if (deps.isCapabilityReadEnabled?.() && repository.getAcquisitionStatus) {
      try {
        const saved=await repository.getAcquisitionStatus(user.userId,id);
        if (saved!==null) {
          const checked=parseVersionedTaskStatus(saved,id,job.caseId);
          if (!checked.ok) throw new Error();
          return NextResponse.json({...checked.value,database_report_id:completedReportId(checked.value)});
        }
      } catch { return jsonError("ANALYSIS_LOOKUP_FAILED", "The analysis task could not be checked yet.",503); }
    }
    const result = await upstream(deps, `/api/v2/tasks/${id}`, { method: "GET" });
    if (result.error) return result.error;
    const validated = parseVersionedTaskStatus(result.response!.payload, id, job.caseId);
    if (!validated.ok || validated.value.job_id !== id) return jsonError("V22_UPSTREAM_CONTRACT_INVALID", "The analysis service returned an invalid response.", 502);
    return NextResponse.json({ ...validated.value, database_report_id: completedReportId(validated.value) ?? job.reportId });
  };
}
