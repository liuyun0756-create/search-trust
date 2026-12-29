"use client";

import { GridCompetitorPicker } from "./GridCompetitorPicker";
import { gridIntent } from "@/lib/local-rank-grid/services";
import {profileConflict} from "@/lib/preflight-v22/domain-conflict";
import {supportsIndustry} from "@/lib/target-keywords/industry";
import {sameTargetMarket} from "@/lib/report-v22/normalization";

import { ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { useAuditModal } from "@/components/common/AuditModalProvider";
import { useAuthenticatedFetch } from "@/lib/use-authenticated-fetch";
import { completedReportId, parseVersionedTaskStatus, type VersionedTaskStatus } from "@/lib/analysis-v22/versioned-status";
import { useAppUser } from "@/lib/client-auth";
import { isUuid, parseProspectWorkflowRecovery } from "@/lib/prospect-workflow-v22/contracts";
import {
  clearDraft,
  createNewCaseDraft,
  getCompetitorDiscovery,
  isMissingDiscoveryTaskError,
  loadDraft,
  PreflightApiError,
  reduceWorkspaceState,
  retryCompetitorDiscovery,
  runPreflight,
  saveDraft,
  type BusinessConfirmation,
  type NewCaseDraft,
} from "@/lib/preflight-v22";

import { workflowCreditCopy, type WorkflowCreditState } from "./workflow-credit-copy";
import { BusinessMatchStep, suggestedScope } from "./business-match-step";
import { CasePaymentHandoff, type PaymentHandoffStatus } from "./case-payment-handoff";
import { CompetitorConfirmationStep } from "./competitor-confirmation-step";
import { CoverageStep } from "./coverage-step";
import { GoalWebsiteStep } from "./goal-website-step";
import { NewCaseStepper } from "./new-case-stepper";
import { PreflightStatus } from "./preflight-status";
import {branchConfirmationHeader} from "@/lib/preflight-branch/contracts";
import {automaticOption} from "@/lib/preflight-branch/automatic";
import {PreflightBranchConfirmation} from "./PreflightBranchConfirmation";
import { ProspectStartStep } from "./prospect-start-step";
import {TargetKeywordSetup} from './TargetKeywordSetup';
import {checkedKeywordQueries,type KeywordScope} from '@/lib/target-keywords/contracts';
import {KEYWORD_DRAFT_SCHEMA_VERSION} from '@/lib/preflight-v22/state-machine';
import {PlanningSettings,type PlanningStatus} from "./PlanningSettings";

function normalizeWebInput(value: string) {
  const withProtocol = /^[a-z][a-z0-9+.-]*:\/\//i.test(value) ? value : `https://${value}`;
  const url = new URL(withProtocol);
  if (!/^https?:$/.test(url.protocol) || !url.hostname) throw new Error("INVALID_URL");
  return url.toString();
}

function discoveryQueries(confirmation: BusinessConfirmation) {
  const service = confirmation.primary_service.trim();
  const market = confirmation.target_market.city?.trim() || confirmation.target_market.display_name.trim();
  return [`${service} ${market}`, `best ${service} ${market}`, `${service} near me`];
}

function apiError(error: unknown) {
  return error instanceof PreflightApiError
    ? { code: error.code, message: error.message }
    : { code: "UNEXPECTED_ERROR", message: "Something interrupted the request. Your draft is still safe." };
}

function planningBlockedMessage(status: PlanningStatus) {
  switch (status.blockedReason) {
    case "load_error": return "Saved planning settings could not be loaded. Use Reload saved settings to retry before generating the report.";
    case "unsaved": return "Save or reload your planning settings before generating the report.";
    case "saving": return "Saving planning settings. Please wait before generating the report.";
    case "save_error": return "Planning settings could not be saved. Retry Save planning settings or reload before generating the report.";
    default: return "Loading saved planning settings. Please wait before generating the report.";
  }
}

export function NewCaseWorkspace({gridEnabled=false,showService=false,planningEnabled=false,keywordsEnabled=false,industryEnabled:industryAccountEnabled=false}:{gridEnabled?:boolean;showService?:boolean;industryEnabled?:boolean;planningEnabled?:boolean;keywordsEnabled?:boolean}={}) {
  const [draft, setDraft] = useState<NewCaseDraft>(() => createNewCaseDraft(undefined,undefined,{target_keywords_enabled:keywordsEnabled}));
  const [editingKeywordScope,setEditingKeywordScope]=useState(false);
  const [hydrated, setHydrated] = useState(false);
  const [draftProblem, setDraftProblem] = useState<string | null>(null);
  const [workflowClosed, setWorkflowClosed] = useState(false);
  const persistenceBlocked = useRef(false);
  const updateBranch=useCallback((branch_confirmation:NewCaseDraft["branch_confirmation"])=>{
    setDraft(current=>current.prospect_workflow_id ? current : {...current,branch_confirmation});
  },[]);
  const [branchSaving, setBranchSaving] = useState(false);
  const [discoverySubmitting, setDiscoverySubmitting] = useState(false);
  const [planning,setPlanning]=useState<PlanningStatus>({ready:false,revision:null});
  const [handoffMessage, setHandoffMessage] = useState<string | null>(null);
  const [paymentHandoff, setPaymentHandoff] = useState<{
    status: PaymentHandoffStatus;
    caseId: string | null;
    message: string;
  }>({ status: "saving_case", caseId: null, message: "Saving the verified Case before checkout…" });
  const savingCase = useRef(false);
  const submittingAnalysis = useRef(false);
  const skipNextSave = useRef(false);
  const { isLoaded, isSignedIn } = useAppUser();
  const { openLogin } = useAuditModal();
  const authenticatedFetch = useAuthenticatedFetch();
  const [analysisStatus, setAnalysisStatus] = useState<VersionedTaskStatus | null>(null);
  const [creditBalance, setCreditBalance] = useState<number | null>(null);
  const keywordMode=keywordsEnabled&&draft.schema_version===KEYWORD_DRAFT_SCHEMA_VERSION&&draft.goal==="win_new_client";
  const planningActive=planningEnabled||keywordMode;
  const keywordScope=useMemo<KeywordScope|null>(()=>draft.business_confirmation?{primary_service:draft.business_confirmation.primary_service,target_market:draft.business_confirmation.target_market}:null,[draft.business_confirmation]);
  const industryEnabled = industryAccountEnabled && !!keywordScope && supportsIndustry(keywordScope);
  const [existing, setExisting] = useState<{id:string;market:KeywordScope["target_market"]}|null>(null);
  const keywordProblem=keywordMode&&(!draft.target_keywords?.binding||!checkedKeywordQueries(draft.target_keywords.items.map(k=>k.query),industryEnabled?10:5))
    ?"Confirm and save the target keywords before continuing. Return to step 2."
    :keywordMode&&draft.discovery_keywords&&(JSON.stringify(draft.target_keywords?.items.map(k=>k.query))!==JSON.stringify(draft.discovery_keywords.queries)||(planning.ready&&JSON.stringify(planning.keywordQueries)!==JSON.stringify(draft.discovery_keywords.queries)))
      ?"Target keywords no longer match the confirmed discovery. Start a new Case check; this workflow will not collect again.":null;
  const reviewing = keywordMode && draft.stage==="business_confirmation" && !!draft.business_confirmation && !editingKeywordScope && !existing;
  const autoBranch = paymentHandoff.caseId && (reviewing || !keywordProblem) && isSignedIn ? automaticOption(draft) : undefined;
  const planningBlocked = planningActive && !planning.ready;
  const planningMessage = planningBlockedMessage(planning);
  const needsGbpRepair = analysisStatus?.status === "failed"
    && analysisStatus.error?.error_code.startsWith("V22_CUSTOMER_PUBLIC_GBP_");

  useEffect(() => {
    setDraft(loadDraft(sessionStorage,new Date(),keywordsEnabled));
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    if (skipNextSave.current) {
      skipNextSave.current = false;
      return;
    }
    if (persistenceBlocked.current) return;
    try {
      saveDraft(sessionStorage, draft);
    } catch (error) {
      persistenceBlocked.current = true;
      const expired = error instanceof Error && error.message === "NEW_CASE_DRAFT_EXPIRED";
      console.error(expired ? "NEW_CASE_DRAFT_EXPIRED" : "NEW_CASE_DRAFT_SAVE_FAILED");
      if (expired) {
        try { clearDraft(sessionStorage); } catch { console.error("NEW_CASE_DRAFT_CLEAR_FAILED"); }
      }
      setDraftProblem(expired ? "This session draft expired. Start a new Case check."
        : "This session draft could not be saved. Start a new Case check.");
    }
  }, [draft, hydrated]);

  useEffect(() => {
    if (!hydrated || !isLoaded || !isSignedIn || !draft.prospect_workflow_id || paymentHandoff.caseId) return;
    const controller = new AbortController();
    const workflowId = draft.prospect_workflow_id;
    void (async () => {
      try {
        const response = await authenticatedFetch(`/api/v2/prospect-workflows/${encodeURIComponent(workflowId)}`, { signal: controller.signal });
        const payload = await response.json().catch(() => null);
        const restored = response.ok ? parseProspectWorkflowRecovery(payload) : null;
        if (controller.signal.aborted) return;
        if (!restored || restored.workflow_id !== workflowId) {
          setPaymentHandoff({ status: "error", caseId: null,
            message: "The saved workflow could not be checked. Refresh to reconnect or open Cases & reports. No new analysis has been started." });
          return;
        }
        if (restored.state === "compensated") {
          setWorkflowClosed(true);
          setPaymentHandoff({ status: "error", caseId: null,
            message: "This workflow is closed. Start a new Case check." });
        } else if (restored.analysis_job_id) {
          setDraft((current) => reduceWorkspaceState(current, { type: "RESUME_ANALYSIS", job_id: restored.analysis_job_id! }));
          setPaymentHandoff({ status: "analyzing", caseId: restored.case_id,
            message: "Reconnecting to your existing report task. No new analysis or charge is needed." });
        } else if (restored.state !== "reserved") {
          setWorkflowClosed(true);
          setPaymentHandoff({ status: "error", caseId: null,
            message: "This workflow is closed. Open Cases & reports to review its result before starting another analysis." });
        } else {
          setPaymentHandoff({ status: "unlocked", caseId: restored.case_id,
            message: "This Prospect Case is already covered. Refreshing or resuming will not use another credit." });
        }
      } catch {
        if (!controller.signal.aborted) setPaymentHandoff({ status: "error", caseId: null,
          message: "The saved workflow could not be checked. Refresh to reconnect; no new analysis has been started." });
      }
    })();
    return () => controller.abort();
  }, [authenticatedFetch, hydrated, isLoaded, isSignedIn, draft.prospect_workflow_id, paymentHandoff.caseId]);

  useEffect(() => {
    if (!hydrated || discoverySubmitting || draft.stage !== "competitor_discovery_running" || !draft.discovery_job_id) return;
    const controller = new AbortController();
    const delay = draft.discovery_status ? (document.hidden ? 5_000 : 1_500) : 0;
    const timer = window.setTimeout(async () => {
      try {
        const status = await getCompetitorDiscovery(draft.discovery_job_id!, controller.signal);
        setDraft((current) => reduceWorkspaceState(current, { type: "DISCOVERY_UPDATED", status }));
      } catch (error) {
        if (controller.signal.aborted) return;
        const safe = apiError(error);
        setDraft((current) => reduceWorkspaceState(current, { type: "DISCOVERY_REQUEST_FAILED", ...safe }));
      }
    }, delay);
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, [draft.discovery_job_id, draft.discovery_status, draft.stage, hydrated, discoverySubmitting]);

  useEffect(() => {
    const expiry = draft.discovery_status?.result?.expires_at;
    if (expiry && Date.parse(expiry) <= Date.now()) {
      setDraft((current) => reduceWorkspaceState(current, { type: "DISCOVERY_EXPIRED" }));
    }
  }, [draft.discovery_status]);

  const saveCase = useCallback(async (): Promise<string | null> => {
    if (savingCase.current || !draft.business_confirmation) return null;
    savingCase.current = true;
    setExisting(null);
    setPaymentHandoff({ status: "saving_case", caseId: null, message: "Saving this confirmed Case before analysis…" });
    try {
      const scope = draft.business_confirmation;
      const response = await authenticatedFetch("/api/v2/cases", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          draft_case_id: draft.draft_case_id,
          site_url: scope.business_identity.site_url,
          business_name: scope.business_identity.business_name,
          operating_model: scope.business_identity.operating_model,
          primary_service: scope.primary_service,
          primary_location: scope.business_identity.primary_location,
          target_market: scope.target_market,
          public_gbp_url: scope.business_identity.public_gbp_url ?? null,
        }),
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok) {
        if (payload?.error?.code === "CASE_ALREADY_EXISTS" && payload?.error?.case_id === draft.draft_case_id) {
          const updateResponse = await authenticatedFetch(`/api/v2/cases/${encodeURIComponent(draft.draft_case_id)}`, {
            method: "PATCH",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              business_name: scope.business_identity.business_name,
              operating_model: scope.business_identity.operating_model,
              primary_service: scope.primary_service,
              primary_location: scope.business_identity.primary_location,
              target_market: scope.target_market,
              public_gbp_url: scope.business_identity.public_gbp_url ?? null,
            }),
          });
          const updatePayload = await updateResponse.json().catch(() => null);
          if (!updateResponse.ok) {
            setPaymentHandoff({ status: "error", caseId: null, message: updatePayload?.error?.message || "The confirmed Case could not be updated yet." });
            return null;
          }
          setPaymentHandoff({
            status: "ready",
            caseId: draft.draft_case_id,
            message: "This Case is saved. Starting provider-backed discovery uses 1 credit.",
          });
          return draft.draft_case_id;
        }
        if (payload?.error?.code === "CASE_ALREADY_EXISTS" && payload.error.status === "active" && isUuid(payload.error.case_id)) {
          if (keywordMode) {
            const savedResponse = await authenticatedFetch("/api/v2/cases/" + encodeURIComponent(payload.error.case_id));
            const saved = savedResponse.ok ? await savedResponse.json() : null;
            if (!saved?.target_market || saved.id !== payload.error.case_id || saved.status !== "active") {
              setPaymentHandoff({status:"error", caseId:null, message:"Could not verify the saved Case market. Retry before starting."});
              return null;
            }
            if (!sameTargetMarket(scope.target_market, saved.target_market)) {
              setExisting({id:saved.id, market:saved.target_market});
              setPaymentHandoff({status:"ready",caseId:null,message:"Confirm this Case’s saved market before choosing keywords."});
              return null;
            }
          }
          setPaymentHandoff({ status: "ready", caseId: payload.error.case_id,
            message: "Existing Case found for this business. Starting a new Prospect workflow uses 1 credit." });
          return payload.error.case_id;
        }
        const message = payload?.error?.code === "CASE_ALREADY_EXISTS"
          ? "This client already has a Case. Open the existing Case instead of creating a duplicate."
          : payload?.error?.message || "The Case could not be saved yet.";
        setPaymentHandoff({ status: "error", caseId: null, message });
        return null;
      }
      setPaymentHandoff({
        status: "ready",
        caseId: payload.id,
        message: "This Case is saved. Starting provider-backed discovery uses 1 credit.",
      });
      return payload.id as string;
    } catch {
      const message = "The Case could not be saved yet. Your session draft is still safe.";
      setPaymentHandoff({ status: "error", caseId: null, message });
      return null;
    } finally {
      savingCase.current = false;
    }
  }, [authenticatedFetch, draft.business_confirmation, draft.draft_case_id, draft.goal, keywordMode]);

  useEffect(() => {
    if (!isLoaded || !isSignedIn || !(draft.stage === "prospect_start"||(keywordMode&&draft.stage==="business_confirmation"&&draft.business_confirmation)) || draft.prospect_workflow_id) return;
    if (!paymentHandoff.caseId && paymentHandoff.status === "saving_case") void saveCase();
  }, [draft.stage, isLoaded, isSignedIn, paymentHandoff.caseId, paymentHandoff.status, draft.prospect_workflow_id, saveCase,keywordMode]);

  useEffect(() => {
    if (!isLoaded || !isSignedIn || (draft.stage !== "prospect_start" && !reviewing)) return;
    const controller = new AbortController();
    void authenticatedFetch("/api/v2/credits", { signal: controller.signal })
      .then(async (response) => ({ response, payload: await response.json().catch(() => null) }))
      .then(({ response, payload }) => {
        if (!controller.signal.aborted && response.ok && Number.isSafeInteger(payload?.credit_balance)) {
          setCreditBalance(payload.credit_balance);
        }
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, [authenticatedFetch, draft.stage, isLoaded, isSignedIn, reviewing]);

  const submitAnalysis = useCallback(async () => {
    const discovery = draft.discovery_status?.result;
    const confirmation = draft.business_confirmation;
    const jobId = draft.analysis_job_id;
    const idempotencyKey = draft.analysis_idempotency_key;
    if(keywordProblem||(keywordMode&&!draft.discovery_keywords)){
      setHandoffMessage(keywordProblem??"The frozen target keywords are unavailable. Start a new Case check; no new collection has been started.");return;
    }
    if (planningBlocked) {
      setPaymentHandoff(current => ({ ...current, message: planningMessage }));
      return;
    }
    if (persistenceBlocked.current || workflowClosed || submittingAnalysis.current || !paymentHandoff.caseId || !draft.prospect_workflow_id || !discovery || !confirmation || !jobId || !idempotencyKey) return;
    const selected = new Set(draft.selected_competitor_ids);
    const competitors = discovery.candidates
      .filter((candidate) => selected.has(candidate.competitor_id))
      .map((candidate) => ({
        competitor_id: candidate.competitor_id,
        business_name: candidate.business_name,
        website_url: candidate.website_url,
        public_gbp_url: candidate.public_gbp_url,
        confirmation_source: "user" as const,
      }));
    submittingAnalysis.current = true;
    setHandoffMessage(null);
    setPaymentHandoff((current) => ({ ...current, status: "starting_analysis", message: "Securing the report task and its exact confirmed competitor scope…" }));
    try {
      const response = await authenticatedFetch("/api/v2/analyze", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-searchtrust-job-id": jobId,
          "x-searchtrust-discovery-id": discovery.discovery_id,
          "x-searchtrust-workflow-id": draft.prospect_workflow_id,
          "idempotency-key": idempotencyKey,
          ...(planningActive&&planning.revision!==null?{"x-searchtrust-planning-revision":String(planning.revision)}:{}),
          ...(keywordMode&&draft.discovery_keywords?{"x-searchtrust-keyword-planning-revision":String(draft.discovery_keywords.planning_revision),"x-searchtrust-keyword-digest":draft.discovery_keywords.queries_digest}:{}),
          ...(draft.previous_analysis_job_id
            ? { "x-searchtrust-previous-job-id": draft.previous_analysis_job_id }
            : {}),
        },
        body: JSON.stringify({
          case_id: paymentHandoff.caseId,
          report_type: "prospect",
          business_identity: draft.branch_confirmation?.case_id === paymentHandoff.caseId
            ? {...confirmation.business_identity, public_gbp_url: draft.branch_confirmation.public_gbp_url}
            : confirmation.business_identity,
          primary_service: confirmation.primary_service,
          target_market: confirmation.target_market,
          queries: keywordMode?draft.discovery_keywords!.queries:discoveryQueries(confirmation),
          ...(gridEnabled && keywordMode ? gridIntent(draft.local_rank_grid) : {}),
          ...(gridEnabled && keywordMode && draft.local_rank_grid && competitors.length !== 3
            ? { generation_limits: { competitor_count: competitors.length } } : {}),
          competitors,
          first_party_snapshots: [],
          parent_report: null,
        }),
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok && ["PROSPECT_WORKFLOW_NOT_RESERVED", "PROSPECT_WORKFLOW_UNAVAILABLE"].includes(payload?.error?.code)) {
        setWorkflowClosed(true);
        setPaymentHandoff(current => ({...current,status:"error",message:"This workflow is closed. Start a new Case check."}));
        return;
      }
      if (response.status === 409) {
        // The frontend proxy can collapse different intake failures into one code.
        // Verify the reserved workflow before describing a conflict as planning drift.
        let restored: ReturnType<typeof parseProspectWorkflowRecovery> = null;
        try {
          const check = await authenticatedFetch(`/api/v2/prospect-workflows/${encodeURIComponent(draft.prospect_workflow_id)}`);
          restored = check.ok ? parseProspectWorkflowRecovery(await check.json()) : null;
        } catch { /* The visible recovery message below handles an unreadable status. */ }
        if (!restored || restored.workflow_id !== draft.prospect_workflow_id || restored.case_id !== paymentHandoff.caseId) {
          const message = "The workflow status could not be checked. Open Cases & reports to check its result before trying again.";
          setPaymentHandoff(current => ({ ...current, status: "error", message }));
          setHandoffMessage(message);
          return;
        }
        if (restored.state !== "reserved") {
          setWorkflowClosed(true);
          setPaymentHandoff(current => ({ ...current, status: "error", message: "This workflow is closed. Start a new Case check." }));
          return;
        }
        if (restored.analysis_job_id) {
          setDraft(current => reduceWorkspaceState(current, { type: "RESUME_ANALYSIS", job_id: restored.analysis_job_id! }));
          setPaymentHandoff(current => ({ ...current, status: "analyzing", message: "This workflow already has a report task. Reconnecting to that task without starting another analysis." }));
          return;
        }
        if (planningActive) {
          const message = "Scope or planning settings changed. Review the saved settings and confirm again. The same report task and reserved credit are retained.";
          setDraft(current => reduceWorkspaceState(current, { type: "RETURN_TO_COVERAGE" }));
          setPaymentHandoff(current => ({ ...current, status: "unlocked", message }));
          setHandoffMessage(message);
          return;
        }
        const message = "The analysis scope could not be confirmed. Open Cases & reports to check this workflow before trying again.";
        setPaymentHandoff(current => ({ ...current, status: "error", message }));
        setHandoffMessage(message);
        return;
      }
      if (!response.ok) throw new Error(payload?.error?.message || "The report task could not be started yet.");
      setPaymentHandoff((current) => ({ ...current, status: "analyzing", message: "The task is queued. We’ll open the report automatically when its evidence has been validated." }));
    } catch (error) {
      setPaymentHandoff((current) => ({
        ...current,
        status: "starting_analysis",
        message: error instanceof Error ? `${error.message} Retrying the same reserved task…` : "Reconnecting to the same reserved report task…",
      }));
      window.setTimeout(() => {
        setPaymentHandoff((current) => current.status === "starting_analysis"
          ? { ...current, status: "unlocked", message: "Retrying the same reserved report task…" }
          : current);
      }, 10_000);
    } finally {
      submittingAnalysis.current = false;
    }
  }, [authenticatedFetch, draft.analysis_idempotency_key, draft.analysis_job_id, draft.business_confirmation, draft.discovery_status, draft.previous_analysis_job_id, draft.prospect_workflow_id, draft.selected_competitor_ids, paymentHandoff.caseId,planningActive,planningBlocked,planningMessage,planning.revision,workflowClosed,keywordMode,keywordProblem,draft.discovery_keywords,draft.target_keywords,gridEnabled,draft.local_rank_grid]);

  useEffect(() => {
    if (persistenceBlocked.current || workflowClosed || draft.stage !== "auth_handoff" || paymentHandoff.status !== "unlocked" || draft.goal !== "win_new_client") return;
    if (!draft.analysis_job_id) {
      const jobId = crypto.randomUUID();
      setDraft((current) => reduceWorkspaceState(current, { type: "START_ANALYSIS", job_id: jobId, idempotency_key: `analyze:${current.draft_case_id}:${jobId}` }));
      return;
    }
    void submitAnalysis();
  }, [draft.analysis_job_id, draft.goal, draft.stage, paymentHandoff.status, submitAnalysis, workflowClosed]);

  useEffect(() => {
    const jobId = draft.analysis_job_id;
    const caseId = paymentHandoff.caseId;
    if (!jobId || !caseId || !["starting_analysis", "analyzing"].includes(paymentHandoff.status)) return;
    const controller = new AbortController();
    let stopped = false;
    let pollTimer: number | undefined;
    let lastRevision = analysisStatus?.revision ?? 0;
    let events: EventSource | null = null;

    const applyStatus = (raw: unknown) => {
      const parsed = parseVersionedTaskStatus(raw, jobId, caseId);
      if (!parsed.ok) throw new Error("Reconnecting to the report task…");
      const payload = parsed.value;
      if (payload.revision < lastRevision) return false;
      lastRevision = payload.revision;
      setAnalysisStatus(payload);
      const reportId = completedReportId(payload);
      if (reportId) {
        clearDraft(sessionStorage);
        window.location.assign(`/cases/${encodeURIComponent(caseId)}/reports/${encodeURIComponent(reportId)}`);
        stopped = true;
        return false;
      }
      if (payload.status === "failed") {
        setPaymentHandoff((current) => ({
          ...current,
          status: "analysis_failed",
          message: `${payload.error?.user_message ?? "The analysis stopped safely."} One credit has been returned. Generating again will use one credit.`,
        }));
        stopped = true;
        return false;
      }
      setPaymentHandoff((current) => ({ ...current, status: "analyzing", message: payload.message }));
      return true;
    };

    const poll = async () => {
      if (stopped || controller.signal.aborted) return;
      try {
        const response = await authenticatedFetch(`/api/v2/tasks/${jobId}`, { signal: controller.signal });
        const payload: unknown = await response.json().catch(() => null);
        if (!response.ok || !payload) throw new Error("Reconnecting to the report task…");
        applyStatus(payload);
      } catch (error) {
        if (controller.signal.aborted) return;
        setPaymentHandoff((current) => ({
          ...current,
          status: current.status === "starting_analysis" ? "starting_analysis" : "analyzing",
          message: error instanceof Error ? error.message : "Reconnecting to the report task…",
        }));
      } finally {
        if (!stopped && !controller.signal.aborted) pollTimer = window.setTimeout(poll, 10_000);
      }
    };

    events = new EventSource(`/api/v2/tasks/${encodeURIComponent(jobId)}/stream`);
    events.addEventListener("state", (event) => {
      try {
        const payload = JSON.parse((event as MessageEvent<string>).data);
        if (!applyStatus(payload)) events?.close();
        if (payload.status === "succeeded") void poll();
      } catch {
        events?.close();
      }
    });
    events.onerror = () => {
      events?.close();
      void poll();
    };
    void poll();
    return () => {
      stopped = true;
      events?.close();
      controller.abort();
      if (pollTimer !== undefined) window.clearTimeout(pollTimer);
    };
  }, [authenticatedFetch, draft.analysis_job_id, paymentHandoff.caseId, paymentHandoff.status]);

  function retryAnalysis() {
    if (needsGbpRepair) {
      setAnalysisStatus(null);
      setPaymentHandoff({ status: "saving_case", caseId: null, message: "Add and confirm the client’s public Google Business Profile before restarting analysis." });
      setDraft((current) => reduceWorkspaceState(current, { type: "REPAIR_BUSINESS" }));
      return;
    }
    if (analysisStatus?.status === "failed") {
      setAnalysisStatus(null);
      setDraft((current) => reduceWorkspaceState(current, { type: "RESTART_PROSPECT" }));
    }
    setPaymentHandoff((current) => ({ ...current, status: "ready", message: "1 credit was returned. Start a new Prospect analysis when you are ready; it will use 1 credit." }));
  }

  async function startPreflight(input: { goal: NewCaseDraft["goal"]; site_url: string; gbp_url: string | null }) {
    let siteUrl: string;
    let gbpUrl: string | null;
    try {
      siteUrl = normalizeWebInput(input.site_url);
      gbpUrl = input.gbp_url ? normalizeWebInput(input.gbp_url) : null;
    } catch {
      setDraft((current) => reduceWorkspaceState(reduceWorkspaceState(current, { type: "CHANGE_SOURCE", ...input }), { type: "PREFLIGHT_FAILED", code: "INVALID_URL", message: "Enter a valid public website address." }));
      return;
    }
    setDraft((current) => reduceWorkspaceState(reduceWorkspaceState(current, { type: "CHANGE_SOURCE", goal: input.goal, site_url: siteUrl, gbp_url: gbpUrl }), { type: "START_PREFLIGHT" }));
    try {
      const response = await runPreflight({ site_url: siteUrl, gbp_url: gbpUrl });
      setDraft((current) => reduceWorkspaceState(current, { type: "PREFLIGHT_SUCCEEDED", response }));
      const scope = keywordMode && input.goal==="win_new_client" && isSignedIn && suggestedScope(response,gbpUrl);
      if(scope) confirmBusiness(scope);
    } catch (error) {
      const safe = apiError(error);
      setDraft((current) => reduceWorkspaceState(current, { type: "PREFLIGHT_FAILED", ...safe }));
    }
  }

  async function startDiscovery(confirmation: BusinessConfirmation, supplements: string[] = []) {
    if (branchSaving || autoBranch) return;
    const conflict = profileConflict(draft.preflight, draft.branch_confirmation?.public_gbp_url ?? confirmation.business_identity.public_gbp_url);
    if (!draft.prospect_workflow_id && conflict) {
      setHandoffMessage(conflict);
      return;
    }
    if (!draft.prospect_workflow_id && draft.branch_confirmation &&
        (draft.branch_confirmation.case_id !== paymentHandoff.caseId || Date.parse(draft.branch_confirmation.expires_at)<=Date.now())) {
      setDraft(current=>({...current,branch_confirmation:null}));
      setHandoffMessage("The branch confirmation expired or changed. Run a free check again or continue without customer reviews. No credit was used.");
      return;
    }
    if (!isSignedIn) {
      openLogin();
      return;
    }
    if (!paymentHandoff.caseId) {
      await saveCase();
      return;
    }
    if(keywordMode&&(keywordProblem||!draft.target_keywords?.binding)){
      setHandoffMessage(keywordProblem??"Confirm and save target keywords before starting. No credit has been reserved.");return;
    }
    const normalizedSupplements: string[] = [];
    try {
      for (const value of supplements) normalizedSupplements.push(normalizeWebInput(value));
    } catch {
      setDraft((current) => reduceWorkspaceState(current, { type: "DISCOVERY_REQUEST_FAILED", code: "INVALID_COMPETITOR_URL", message: "Enter valid public competitor website addresses." }));
      return;
    }
    const workflowId = draft.prospect_workflow_id ?? crypto.randomUUID();
    const jobId = crypto.randomUUID();
    const idempotencyKey = `discover:${draft.draft_case_id}:${jobId}`;
    const workflowIdempotencyKey = `prospect:${draft.draft_case_id}:${workflowId}`;
    // The ownership/task rows do not exist until the start request is accepted.
    setDiscoverySubmitting(true);
    setDraft((current) => reduceWorkspaceState(current, { type: "START_DISCOVERY", workflow_id: workflowId, job_id: jobId, idempotency_key: idempotencyKey, supplemental_website_urls: normalizedSupplements,...(keywordMode?{keyword_binding:draft.target_keywords!.binding!}:{}) }));
    setPaymentHandoff((current) => ({ ...current, status: "starting_analysis", message: "Reserving 1 credit and starting provider-backed discovery…" }));
    try {
      const response = await authenticatedFetch(`/api/v2/cases/${encodeURIComponent(paymentHandoff.caseId)}/prospect-workflow`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-searchtrust-workflow-id": workflowId,
          "x-searchtrust-workflow-idempotency-key": workflowIdempotencyKey,
          "x-searchtrust-discovery-job-id": jobId,
          ...(draft.branch_confirmation?.case_id === paymentHandoff.caseId
            ? {[branchConfirmationHeader]: draft.branch_confirmation.id} : {}),
          "idempotency-key": idempotencyKey,
          ...(keywordMode?{"x-searchtrust-keyword-planning-revision":String(draft.target_keywords!.binding!.planning_revision)}:{}),
        },
        body: JSON.stringify({
          case_id: paymentHandoff.caseId,
          business_identity: draft.branch_confirmation?.case_id === paymentHandoff.caseId
            ? {...confirmation.business_identity, public_gbp_url: draft.branch_confirmation.public_gbp_url}
            : confirmation.business_identity,
          primary_service: confirmation.primary_service,
          target_market: confirmation.target_market,
          queries: keywordMode?draft.target_keywords!.binding!.queries:discoveryQueries(confirmation),
          ...(gridEnabled && keywordMode ? gridIntent(draft.local_rank_grid) : {}),
          search_language: "en",
          search_device: "mobile",
          supplemental_website_urls: normalizedSupplements,
        }),
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok) throw new PreflightApiError(payload?.error?.code ?? "PROSPECT_WORKFLOW_UNAVAILABLE", payload?.error?.message ?? "The Prospect workflow could not be started.", response.status);
      const balance = Number(response.headers.get("x-searchtrust-credit-balance"));
      if (Number.isSafeInteger(balance) && balance >= 0) setCreditBalance(balance);
      setPaymentHandoff((current) => ({ ...current, status: "unlocked", message: "This Prospect Case is already covered. Refreshing or resuming will not use another credit." }));
    } catch (error) {
      const safe = apiError(error);
      if (safe.code.startsWith("GBP_BRANCH_")) {
        setDraft((current) => ({...reduceWorkspaceState(current, {type:"PROSPECT_START_REJECTED"}), branch_confirmation:null}));
      } else if (safe.code === "INSUFFICIENT_CREDITS") {
        setCreditBalance(0);
        setDraft((current) => reduceWorkspaceState(current, { type: "PROSPECT_START_REJECTED" }));
      } else if (safe.code === "SERPAPI_QUOTA_INSUFFICIENT" || safe.code === "SERPAPI_QUOTA_UNAVAILABLE") {
        setDraft((current) => reduceWorkspaceState(current, { type: "PROSPECT_START_REJECTED" }));
      } else {
        setDraft((current) => reduceWorkspaceState(current, { type: "DISCOVERY_REQUEST_FAILED", ...safe }));
      }
      setPaymentHandoff((current) => ({ ...current, status: "error", message: safe.message }));
    } finally {
      setDiscoverySubmitting(false);
    }
  }

  // Only the explicit paid button can arm a start. Never persist the intent:
  // a reload, recovery, or a failed settings write must not start a workflow.
  const requestedBinding=useRef<NewCaseDraft["target_keywords"]>(null);
  useEffect(()=>{
    const intent=requestedBinding.current;
    requestedBinding.current=null;
    if(intent && creditBalance!==null && creditBalance>0 && !draftProblem && intent===draft.target_keywords && draft.stage==="prospect_start" && draft.business_confirmation && !draft.prospect_workflow_id){
      void startDiscovery(draft.business_confirmation);
    }
  },[draft.stage,draft.target_keywords]);

  function confirmBusiness(confirmation: BusinessConfirmation) {
    setExisting(null);
    setEditingKeywordScope(false);
    if(keywordMode)setPaymentHandoff({status:"saving_case",caseId:null,message:"Saving this confirmed Case. Target keywords are confirmed next, before any credit is used."});
    setDraft((current) => reduceWorkspaceState(current, { type: keywordMode?"CONFIRM_SCOPE_FOR_KEYWORDS":"CONFIRM_BUSINESS", confirmation }));
    if (!isSignedIn) openLogin();
  }

  async function retryDiscovery() {
    if (!draft.business_confirmation) return;
    if (!draft.discovery_job_id) {
      await startDiscovery(draft.business_confirmation, draft.supplemental_website_urls);
      return;
    }
    try {
      const latest = await getCompetitorDiscovery(draft.discovery_job_id);
      if (latest.status !== "failed") {
        setDraft((current) => reduceWorkspaceState(current, { type: "DISCOVERY_UPDATED", status: latest }));
        return;
      }
      if (latest.error?.retryable) {
        await retryCompetitorDiscovery(draft.discovery_job_id);
        setDraft((current) => reduceWorkspaceState(current, { type: "START_DISCOVERY", workflow_id: draft.prospect_workflow_id!, job_id: draft.discovery_job_id!, idempotency_key: draft.discovery_idempotency_key ?? `retry:${draft.discovery_job_id}`,...(keywordMode&&draft.discovery_keywords?{keyword_binding:draft.discovery_keywords}:{}) }));
        return;
      }
      setDraft((current) => reduceWorkspaceState(current, { type: "DISCOVERY_UPDATED", status: latest }));
    } catch (error) {
      if (isMissingDiscoveryTaskError(error)) {
        await startDiscovery(draft.business_confirmation, draft.supplemental_website_urls);
        return;
      }
      const safe = apiError(error);
      setDraft((current) => reduceWorkspaceState(current, { type: "DISCOVERY_REQUEST_FAILED", ...safe }));
    }
  }

  function continueAfterCoverage() {
    if (persistenceBlocked.current || workflowClosed) return;
    if(keywordProblem){setHandoffMessage(keywordProblem);return;}
    if (planningBlocked) {
      setPaymentHandoff(current => ({ ...current, message: planningMessage }));
      return;
    }
    setHandoffMessage(null);
    setPaymentHandoff((current) => ({
      ...current,
      status: "unlocked",
      message: "Your Prospect workflow is covered. Generating its report will not use another credit.",
    }));
    setDraft((current) => reduceWorkspaceState(current, { type: "BEGIN_AUTH_HANDOFF" }));
    if (!isSignedIn) openLogin();
  }

  function editBusinessScope(){
    if(keywordMode&&draft.prospect_workflow_id){setHandoffMessage("This workflow's keywords and business scope are locked. Start a new Case check to change them; this page will not collect again.");return;}
    setDraft(current=>reduceWorkspaceState(current,{type:"EDIT_BUSINESS"}));
  }

  function reset() {
    try { clearDraft(sessionStorage); } catch { console.error("NEW_CASE_DRAFT_CLEAR_FAILED"); }
    persistenceBlocked.current = false;
    setDraftProblem(null);
    setWorkflowClosed(false);
    setPlanning({ ready: false, revision: null, blockedReason: "loading" });
    skipNextSave.current = true;
    setEditingKeywordScope(false);
    setDraft(createNewCaseDraft(undefined,undefined,{target_keywords_enabled:keywordsEnabled}));
    setAnalysisStatus(null);
    setHandoffMessage(null);
    setCreditBalance(null);
    setPaymentHandoff({ status: "saving_case", caseId: null, message: "Saving this confirmed Case before analysis…" });
  }

  const creditState: WorkflowCreditState = !draft.prospect_workflow_id ? "free"
    : discoverySubmitting ? "reserving"
    : paymentHandoff.status === "analysis_failed" ? "returned"
    : paymentHandoff.status === "error" || draft.stage === "competitor_discovery_failed" ? "attention"
    : paymentHandoff.caseId ? "covered" : "checking";
  const creditCopy = workflowCreditCopy[creditState];

  if (!hydrated) return <div className="min-h-screen bg-[#f7faf7]" />;
  if (draftProblem || workflowClosed || (!keywordsEnabled&&draft.schema_version===KEYWORD_DRAFT_SCHEMA_VERSION)) return (
    <main className="min-h-screen bg-[#f7faf7] p-8">
      <p role="alert">{draftProblem ?? (!keywordsEnabled&&draft.schema_version===KEYWORD_DRAFT_SCHEMA_VERSION?"Target keyword setup is unavailable. Start a new Case check.":"This workflow is closed. Start a new Case check.")}</p>
      <button type="button" onClick={reset}>Start a new Case check</button>
      <Link href="/reports">Cases &amp; reports</Link>
    </main>
  );

  const branchPanel = (reviewing || draft.stage === "prospect_start") && paymentHandoff.caseId && !draft.prospect_workflow_id && Boolean(draft.preflight?.branch_options?.length) &&
              <PreflightBranchConfirmation automatic={autoBranch} key={paymentHandoff.caseId+":"+draft.preflight?.preflight_id} caseId={paymentHandoff.caseId}
                branches={draft.preflight?.branch_options ?? []} request={authenticatedFetch}
                lookupReason={draft.preflight?.gbp_lookup_reason}
                receipt={draft.branch_confirmation?.case_id === paymentHandoff.caseId ? draft.branch_confirmation : null}
                onChange={updateBranch} onBusyChange={setBranchSaving}/>;

  return (
    <div className="min-h-screen bg-[#f7faf7] text-[#1d2a22]">
      <header className="border-b border-[#e3eae2] bg-white">
        <div className="mx-auto flex h-[68px] max-w-[1500px] items-center justify-between px-5 sm:px-8">
          <Link href="/" className="flex items-center gap-3 text-[#26432e] outline-none focus-visible:rounded-lg"><img src="/images/small-logo.png" alt="" className="h-8 w-8 rounded-lg" /><span className="text-sm font-bold tracking-[-0.03em]">Search<span className="text-[#68a44d]">Trust</span></span><span className="hidden text-[#c9d7ca] sm:inline">/</span><span className="hidden text-xs font-semibold text-[#7e9081] sm:inline">New Case</span></Link>
          <div className="flex items-center gap-4"><span className="hidden items-center gap-1.5 rounded-lg bg-[#f2f7f1] px-3 py-1.5 text-[11px] font-semibold text-[#527557] sm:flex"><ShieldCheck size={13} />{creditCopy.badge}</span><button type="button" onClick={reset} className="rounded-lg px-2 py-1.5 text-xs font-semibold text-[#718073] outline-none transition hover:bg-[#f2f7f1] hover:text-[#26432e]">Clear draft</button></div>
        </div>
      </header>
      <p role="status" className="border-b border-[#e3eae2] bg-[#f2f7f1] px-5 py-3 text-xs font-semibold text-[#527557] sm:hidden">{creditCopy.badge}</p>

      <div className="mx-auto grid min-h-[calc(100vh-68px)] max-w-[1500px] lg:grid-cols-[264px_1fr]">
        <aside className="border-[#e3eae2] bg-white lg:flex lg:flex-col lg:border-r lg:px-6 lg:py-9">
          <NewCaseStepper compact={keywordMode} stage={draft.stage} />
        </aside>
        <main className="relative overflow-hidden bg-[#f7faf7] px-5 py-8 sm:px-8 sm:py-12 lg:px-12 xl:px-[72px] xl:py-16">
          <div className="relative mx-auto max-w-[980px]">
            {keywordsEnabled&&draft.schema_version!==KEYWORD_DRAFT_SCHEMA_VERSION&&!draft.prospect_workflow_id?<div role="status" className="mb-5 rounded-xl bg-white p-4 text-sm"><p>This saved draft keeps its original setup. To confirm target keywords, start a new Case check before using a credit.</p><button type="button" onClick={reset} className="mt-2 min-h-11 underline">Start a new Case check with target keywords</button></div>:null}
            {handoffMessage && <div role="status" className="mb-5 rounded-xl border border-[#cbd8a5] bg-white p-4 text-sm">
              <p>{handoffMessage}</p>
              {paymentHandoff.status === "error" && <Link href="/reports" className="mt-2 inline-block underline">Cases &amp; reports</Link>}
            </div>}
            {planningActive&&paymentHandoff.caseId&&(draft.stage==="coverage"||draft.stage==="auth_handoff") ? <PlanningSettings key={`${paymentHandoff.caseId}:${draft.stage}`} caseId={paymentHandoff.caseId} onStatus={setPlanning} locked={draft.stage==="auth_handoff"}/> : null}
            {draft.stage === "goal_website" && <GoalWebsiteStep compact={keywordMode} showService={showService} key={draft.draft_case_id} initialGoal={draft.goal} initialSiteUrl={draft.site_url} initialGbpUrl={draft.gbp_url} onSubmit={startPreflight} />}
            {draft.stage === "preflight_running" && <PreflightStatus kind="loading" title="Checking the public evidence surface" message="We’re resolving the business website, public profile, service, market, and available analysis modules." />}
            {draft.stage === "preflight_failed" && <PreflightStatus kind="error" title="Preflight needs attention" message={draft.preflight_error?.message ?? "The public data check could not be completed."} onRetry={() => void startPreflight({ goal: draft.goal, site_url: draft.site_url, gbp_url: draft.gbp_url })} />}
            {draft.stage === "business_confirmation" && draft.preflight && (!keywordMode||!draft.business_confirmation||editingKeywordScope) && <BusinessMatchStep key={draft.preflight.preflight_id} preflight={draft.preflight} submittedGbpUrl={draft.gbp_url} initialConfirmation={draft.business_confirmation} onConfirm={confirmBusiness} onEditSource={() => setDraft((current) => reduceWorkspaceState(current, { type: "CHANGE_SOURCE", goal: current.goal, site_url: current.site_url, gbp_url: current.gbp_url }))} />}
            {reviewing && draft.business_confirmation && draft.preflight && <section className="mb-5 space-y-4">
              <h1 className="text-3xl font-semibold tracking-tight">Confirm and start</h1>
              <div className="rounded-2xl border border-[#dce5da] bg-white p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-xl font-semibold">{draft.business_confirmation.business_identity.business_name}</h2>
                  <button type="button" disabled={branchSaving||!!autoBranch} className="text-sm underline" onClick={()=>setEditingKeywordScope(true)}>Edit details</button>
                </div>
                <p className="text-sm text-[#50695d]">{draft.business_confirmation.business_identity.normalized_domain}</p>
                {branchPanel}
                <details className="mt-3 text-sm">
                  <summary className="cursor-pointer font-semibold text-[#295943]">View match details</summary>
                  <p className="my-2 break-all">Google profile: {draft.business_confirmation.business_identity.public_gbp_url}</p>
                  <p>Operating model: {draft.business_confirmation.business_identity.operating_model.replaceAll("_"," ")}</p>
                  {draft.preflight.identity_candidates.find(c=>c.business.public_gbp_url===draft.business_confirmation?.business_identity.public_gbp_url)?.field_comparisons.filter(c=>c.field!=="service_area").map(c=>
                    <div className="mt-2 grid gap-1 border-t py-2 sm:grid-cols-3" key={c.field}><strong>{c.field.replaceAll("_"," ")}</strong><span>Site: {c.site_value||"—"}</span><span>Google: {c.gbp_value||"—"}</span></div>)}
                </details>
              </div>
            </section>}
            {!reviewing && branchPanel}
            {reviewing && draft.business_confirmation && <dl className="mb-5 grid grid-cols-2 gap-4 text-sm">
              <div><dt className="text-[#597063]">Primary service</dt><dd className="font-semibold">{draft.business_confirmation.primary_service}</dd></div>
              <div><dt className="text-[#597063]">Target city</dt><dd className="font-semibold">{draft.business_confirmation.target_market.display_name}</dd></div>
            </dl>}
            {keywordMode&&draft.stage==="business_confirmation"&&draft.preflight&&keywordScope&&draft.business_confirmation&&!editingKeywordScope?existing?<section className="space-y-4">
              <h2>Check the saved Case market</h2>
              <p>This Case uses {existing.market.display_name}. Your new check used {keywordScope.target_market.display_name}. No credit has been used.</p>
              <button type="button" className="btn-primary" onClick={()=>{
                const confirmation = {...draft.business_confirmation!,target_market:existing.market};
                setDraft(current=>reduceWorkspaceState(current,{type:"CONFIRM_SCOPE_FOR_KEYWORDS",confirmation}));
                setPaymentHandoff({status:"ready",caseId:existing.id,message:"Existing Case selected. Confirm your keywords for the saved market."});
                setExisting(null);
              }}>Use saved market: {existing.market.display_name}</button>
              <button type="button" onClick={()=>setEditingKeywordScope(true)}>Edit scope</button>
            </section>:<TargetKeywordSetup industry={industryEnabled}
              grid={gridEnabled ? { edits: draft.grid_edits, onEdit: edits => setDraft(current =>
                reduceWorkspaceState(current, {type: "EDIT_GRID_SERVICES", edits})) } : undefined}
              caseId={paymentHandoff.caseId} profileUrl={draft.business_confirmation.business_identity.public_gbp_url??null} scope={keywordScope} preflight={draft.preflight} value={draft.target_keywords??null}
              onEdit={items=>setDraft(current=>reduceWorkspaceState(current,{type:"EDIT_TARGET_KEYWORDS",items}))}
              blocked={branchSaving || !!autoBranch || !isSignedIn || !!draftProblem || creditBalance===null}
              balance={creditBalance} reviews={!!draft.branch_confirmation}
              onConfirm={(value,services)=>{requestedBinding.current=value; setDraft(current=>reduceWorkspaceState(current,{type:"CONFIRM_TARGET_KEYWORDS",value,services}));}}
              onRetryCase={()=>void saveCase()} caseMessage={paymentHandoff.message}/>:null}
            {draft.stage === "prospect_start" && draft.business_confirmation && (
              <ProspectStartStep
                reviewScope={draft.prospect_workflow_id ? undefined : paymentHandoff.caseId && draft.branch_confirmation?.case_id === paymentHandoff.caseId ? "saved" : draft.preflight?.branch_options?.length ? "missing" : "unavailable"}
                business={draft.business_confirmation}
                status={paymentHandoff.status}
                message={paymentHandoff.message}
                caseReady={Boolean(paymentHandoff.caseId)&&!keywordProblem&&!branchSaving&&!autoBranch}
                covered={creditState === "covered"}
                creditBalance={creditBalance}
                signedIn={Boolean(isSignedIn)}
                onStart={() => void startDiscovery(draft.business_confirmation!)}
                onSignIn={openLogin}
              />
            )}
            {draft.stage === "competitor_discovery_running" && <PreflightStatus kind="loading" title="Finding qualified local competitors" message={draft.discovery_status?.message ?? "The durable discovery task is checking market results and validating candidate websites."} progress={draft.discovery_status?.progress} />}
            {draft.stage === "competitor_discovery_failed" && <PreflightStatus kind="error" title="Competitor discovery needs attention" message={draft.discovery_error?.message ?? "The competitor search could not be completed."} onRetry={draft.discovery_error?.retryable === false ? undefined : () => void retryDiscovery()} onEdit={editBusinessScope} editLabel="Edit business scope" />}
            {draft.stage === "competitor_confirmation" && draft.discovery_status?.result && (gridEnabled && draft.discovery_status.result.local_rank_grid_rivals ? (
              <section className="space-y-5">
                <h1 className="text-3xl font-semibold tracking-tight">Confirm competitors</h1>
                <GridCompetitorPicker customer={draft.business_confirmation?.business_identity.business_name}
                  rivals={draft.discovery_status.result.local_rank_grid_rivals}
                  candidates={draft.discovery_status.result.candidates.map(c => ({
                    id: c.competitor_id, name: c.business_name, website: c.website_url, reason: c.relevance_reason,
                  }))}
                  selected={draft.selected_competitor_ids}
                  onChange={competitor_ids => setDraft(current => reduceWorkspaceState(current, { type: "SELECT_COMPETITORS", competitor_ids }))} />
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <button type="button" className="min-h-11 text-sm font-semibold underline underline-offset-4" onClick={editBusinessScope}>Edit business scope</button>
                  <button type="button" className="min-h-12 rounded-xl bg-[#234b38] px-6 text-sm font-semibold text-white disabled:opacity-50"
                    disabled={!draft.discovery_status.result.ready_for_confirmation || !draft.selected_competitor_ids.length}
                    onClick={() => setDraft(current => reduceWorkspaceState(current, {type: "CONFIRM_COMPETITORS"}))}>
                    Confirm {draft.selected_competitor_ids.length} {draft.selected_competitor_ids.length === 1 ? "competitor" : "competitors"}
                  </button>
                </div>
              </section>
            ) : industryEnabled&&keywordMode?<section className="space-y-5">
              <h2 className="text-xl font-semibold">Your local comparison</h2>
              {draft.discovery_status.result.candidates.map(c=><div key={c.competitor_id}><strong>{c.business_name}</strong><p>{c.relevance_reason}</p></div>)}
              {draft.discovery_status.result.ready_for_confirmation?<button className="rounded-lg bg-[#26432e] p-3 text-white" onClick={()=>setDraft(current=>reduceWorkspaceState(reduceWorkspaceState(current,{type:"SELECT_COMPETITORS",competitor_ids:current.discovery_status?.result?.candidates.map(c=>c.competitor_id)??[]}),{type:"CONFIRM_COMPETITORS"}))}>Continue with these local peers</button>:<p role="alert">Not enough local businesses with a matching Google profile. Review your service and market.</p>}
              <button className="ml-3 underline" onClick={editBusinessScope}>Edit business scope</button>
            </section>:<CompetitorConfirmationStep status={draft.discovery_status} selectedIds={draft.selected_competitor_ids} onSelectionChange={(competitor_ids) => setDraft((current) => reduceWorkspaceState(current, { type: "SELECT_COMPETITORS", competitor_ids }))} onConfirm={() => setDraft((current) => reduceWorkspaceState(current, { type: "CONFIRM_COMPETITORS" }))} onRerun={(urls) => draft.business_confirmation && void startDiscovery(draft.business_confirmation, urls)} onEditScope={editBusinessScope} />)}
            {draft.stage === "coverage" && <CoverageStep draft={draft} continueDisabled={planningBlocked||!!keywordProblem} continueDisabledReason={keywordProblem??(planningBlocked ? planningMessage : undefined)} onContinue={continueAfterCoverage} onBack={() => setDraft((current) => reduceWorkspaceState(current, { type: "EDIT_COMPETITORS" }))} />}
            {draft.stage === "auth_handoff" && (
              isSignedIn ? (
                <CasePaymentHandoff
                  status={paymentHandoff.status}
                  message={planningBlocked && paymentHandoff.status === "unlocked" ? planningMessage : paymentHandoff.message}
                  caseId={paymentHandoff.caseId}
                  businessName={draft.business_confirmation?.business_identity.business_name}
                  scopeLine={draft.business_confirmation ? `${draft.business_confirmation.primary_service} · ${draft.business_confirmation.target_market.display_name} · ${draft.selected_competitor_ids.length} confirmed ${draft.selected_competitor_ids.length === 1 ? "competitor" : "competitors"}` : undefined}
                  analysisStage={analysisStatus?.stage}
                  progress={analysisStatus?.progress}
                  onCheckout={() => undefined}
                  onRetryAnalysis={retryAnalysis}
                  retryLabel={needsGbpRepair ? "Add confirmed GBP" : undefined}
                  onBack={() => setDraft((current) => reduceWorkspaceState(current, { type: "RETURN_TO_COVERAGE" }))}
                />
              ) : (
                <section className="rounded-2xl border border-[#cbd8a5] bg-white p-8 text-center shadow-[0_18px_55px_rgba(31,39,27,0.07)]">
                  <h1 className="text-2xl font-bold tracking-tight text-[#1d271d]">Your verified setup is preserved.</h1>
                  <p aria-live="polite" className="mx-auto mt-3 max-w-xl text-sm leading-6 text-[#667266]">{handoffMessage ?? (isSignedIn ? "Preparing the next step…" : "Sign in to continue from this exact business and competitor scope.")}</p>
                  {!isSignedIn && <button type="button" onClick={openLogin} className="mt-6 rounded-xl bg-[#234b38] px-6 py-3 text-sm font-bold text-white transition-colors hover:bg-[#2c6348]">Sign in & continue</button>}
                  <button type="button" onClick={() => setDraft((current) => reduceWorkspaceState(current, { type: "RETURN_TO_COVERAGE" }))} className="mx-auto mt-5 flex items-center gap-2 text-xs font-bold text-[#697569] underline underline-offset-4">Return to coverage</button>
                </section>
              )
            )}
          </div>
        </main>
      </div>
    </div>
  );
}
