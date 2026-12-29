"use client";
import Link from "next/link";
import { ServicesToMap } from "./ServicesToMap";
import { gridErrors, gridServices, type GridEdits, type GridService } from "@/lib/local-rank-grid/services";
import { industryPlan } from "@/lib/target-keywords/industry";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  parsePlanningView,
  type PlanningSettingsView,
  type PlanningSettingsV2,
} from "@/lib/planning-settings/contracts";
import {
  keywordQueriesDigest,
  keywordSuggestions,
  parseTargetKeywords,
  sameKeywordScope,
  type KeywordDraft,
  type KeywordScope,
  type TargetKeyword,
} from "@/lib/target-keywords/contracts";
import type { PreflightResponse } from "@/lib/preflight-v22";

import { ChevronLeft, ChevronRight, Plus, X } from "lucide-react";
export function TargetKeywordSetup({
  industry = false,
  grid,
  caseId,
  scope,
  preflight,
  value,
  onEdit,
  onConfirm,
  blocked = false,
  balance = null,
  reviews = false,
  onRetryCase,
  caseMessage,
  profileUrl,
}: {
  industry?: boolean;
  grid?: { edits?: GridEdits; onEdit: (edits: GridEdits) => void };
  caseId: string | null;
  scope: KeywordScope;
  preflight: PreflightResponse;
  value: KeywordDraft | null;
  profileUrl: string | null;
  onEdit: (items: TargetKeyword[]) => void;
  onConfirm: (value: KeywordDraft, services?: GridService[]) => void;
  blocked?: boolean;
  balance?: number | null;
  reviews?: boolean;
  onRetryCase: () => void;
  caseMessage: string;
}) {
  const [saved, setSaved] = useState<PlanningSettingsView | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [loaded, setLoaded] = useState(false);
  const callback = useRef(onEdit);
  callback.current = onEdit;
  const sequence = useRef(0);
  const current = useRef(value);
  current.current = value;
  // Service candidates already extracted by the free preflight; no new provider request.
  const evidence = (preflight.target_keyword_suggestions?.items ?? [])
    .filter(
      (p) =>
        p.source !== "matched_gbp_category" ||
        (p.profile_url !== null &&
          p.profile_url.replace(/\/$/, "") === profileUrl?.replace(/\/$/, "")),
    );
  const phrases = evidence
    .filter((p) => industry || p.source !== "site_service_link")
    .map((p) => ({
      text: p.text,
      source: {
        site_service_link: "Service link on the homepage",
        matched_gbp_category: "Matched GBP category",
        site_title: "Saved page title service phrase",
        site_h1: "Saved page H1 service phrase",
      }[p.source],
      ref: p.ref,
    }));
  const savedItems =
    saved?.settings.schema_version === "v22_planning_settings_v2" &&
    sameKeywordScope(saved.settings.keyword_scope, scope)
      ? saved.settings.target_keywords
      : [];
  const limit = industry ? 10 : 5;
  const range = industry ? "3–10" : "3–5";
  const plan = industry
    ? industryPlan(
        scope,
        [
          ...preflight.service_candidates.map((s) => s.value),
          ...phrases.map((p) => p.text),
        ],
        phrases.filter((p) => p.ref.startsWith("site:line:")),
      )
    : [];
  const planJSON = JSON.stringify(plan);
  const suggestions = [
    ...plan,
    ...keywordSuggestions(scope, savedItems, phrases),
  ];
  const items = value?.items ?? [];
  const services = grid ? gridServices(scope.target_market, [
    scope.primary_service,
    ...preflight.service_candidates.map((s) => s.value),
    ...evidence.map((p) => p.text),
    ...items.filter((item) => item.origin === "seo" || item.suggestion_refs.some((r) => r.startsWith("saved:")))
      .map((item) => item.query),
  ], items.map((item) => item.query), grid.edits) : [];
  const gridInvalid = gridErrors(services, scope.target_market).some(Boolean);
  const load = useCallback(
    async (replace = false) => {
      if (!caseId) return;
      const version = ++sequence.current;
      setBusy(true);
      setError("");
      setLoaded(false);
      try {
        const response = await fetch(
          `/api/v2/cases/${caseId}/planning-settings`,
          { cache: "no-store" },
        );
        const view = parsePlanningView(await response.json(), caseId);
        if (!response.ok || !view)
          throw Error(
            "Saved keyword settings could not be loaded. Retry loading before continuing.",
          );
        if (version !== sequence.current) return;
        setSaved(view);
        setLoaded(true);
        const prior =
          view.settings.schema_version === "v22_planning_settings_v2" &&
          sameKeywordScope(view.settings.keyword_scope, scope)
            ? view.settings.target_keywords
            : [];
        if (replace || !current.current?.items.length) {
          const options: ReturnType<typeof industryPlan> = JSON.parse(planJSON);
          const proposed = (
            options.length
              ? options
              : keywordSuggestions(scope, prior).slice(0, prior.length || 3)
          ).map((s) => ({
            query: s.query,
            origin: "system_accepted" as const,
            suggestion_refs: [s.ref],
          }));
          callback.current(proposed);
        }
      } catch (e) {
        if (version === sequence.current)
          setError(
            e instanceof Error
              ? e.message
              : "Saved keyword settings could not be loaded. Retry loading before continuing.",
          );
      } finally {
        if (version === sequence.current) setBusy(false);
      }
    },
    [caseId, scope, planJSON],
  );
  useEffect(() => {
    void load();
    return () => {
      sequence.current++;
    };
  }, [load]);
  function edit(next: TargetKeyword[]) {
    setError("");
    onEdit(next);
  }
  async function save() {
    if (busy || !saved || !loaded || !caseId || gridInvalid) return;
    const keywords = parseTargetKeywords(items, limit);
    if (!keywords || blocked) {
      setError(
        "Confirm " +
          range +
          " distinct, nonblank keywords, each no longer than 300 characters.",
      );
      return;
    }
    const version = sequence.current;
    setBusy(true);
    setError("");
    try {
      const base = saved.settings;
      const settings: PlanningSettingsV2 = {
        schema_version: "v22_planning_settings_v2",
        priority: base.priority,
        target_pages: base.target_pages,
        execution_conditions: base.execution_conditions,
        target_keywords: keywords,
        keyword_scope: scope,
        keyword_confirmation: null,
      };
      const response = await fetch(
        `/api/v2/cases/${caseId}/planning-settings`,
        {
          method: "PUT",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ expectedRevision: saved.revision, settings }),
        },
      );
      const payload = await response.json();
      if (!response.ok)
        throw Error(
          response.status === 409
            ? "Saved settings changed in another page. Reload saved settings, compare your edits and confirm again."
            : payload?.error?.message ||
                "Target keywords could not be saved. Retry confirmation; your edits are kept.",
        );
      const view = parsePlanningView(payload, caseId);
      if (
        !view ||
        view.settings.schema_version !== "v22_planning_settings_v2" ||
        !view.settings.keyword_confirmation ||
        !sameKeywordScope(view.settings.keyword_scope, scope) ||
        JSON.stringify(
          view.settings.target_keywords.map((k) => [
            k.query,
            k.origin,
            k.suggestion_refs,
          ]),
        ) !==
          JSON.stringify(
            keywords.map((k) => [k.query, k.origin, k.suggestion_refs]),
          )
      )
        throw Error(
          "The keyword save could not be confirmed. Retry confirmation; your edits are kept.",
        );
      const queries = keywords.map((k) => k.query),
        digest = await keywordQueriesDigest(queries);
      if (version !== sequence.current) return;
      const confirmed: KeywordDraft = {
        items: keywords,
        case_id: caseId,
        binding: {
          schema_version: "v22_target_keyword_binding_v1",
          queries,
          queries_digest: digest,
          planning_revision: view.revision,
        },
      };
      if (grid) onConfirm(confirmed, services);
      else onConfirm(confirmed);
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Target keywords could not be saved. Retry confirmation; your edits are kept.",
      );
    } finally {
      setBusy(false);
    }
  }

  function move(i: number, by: number) {
    const next = [...items];
    [next[i], next[i + by]] = [next[i + by], next[i]];
    edit(next);
  }
  const extras = suggestions.filter(
    (s, i) =>
      !items.some((k) => k.query.toLowerCase() === s.query.toLowerCase()) &&
      suggestions.findIndex(
        (k) => k.query.toLowerCase() === s.query.toLowerCase(),
      ) === i,
  );
  return (
    <section
      aria-label="Target keyword setup"
      className="space-y-4 rounded-2xl border border-[#dce5da] bg-white p-5"
    >
      <h2 className="text-lg font-semibold">Target keywords ({range})</h2>
      <p className="text-sm text-[#52685b]">
        Edit any phrase or remove services you don’t offer. Starting confirms
        these keywords in this order.
      </p>
      {!caseId ? (
        <div>
          <p role="status">{caseMessage}</p>
          <button
            type="button"
            onClick={onRetryCase}
            className="min-h-11 underline"
          >
            Retry saving Case
          </button>
        </div>
      ) : null}
      {caseId && busy && !saved ? (
        <p role="status">Loading saved keyword settings…</p>
      ) : null}
      <fieldset className={grid ? "min-w-0" : undefined} disabled={!caseId || !loaded || busy}>
        <legend className="sr-only">Ordered target keywords</legend>
        <div className="flex flex-wrap gap-2">
          {items.map((item, index) => (
            <div
              key={index}
              className="flex max-w-full items-center rounded-xl bg-[#eff5ed] px-2 py-1 text-sm focus-within:ring-2 focus-within:ring-[#407258]"
            >
              <input
                aria-label={`Target keyword ${index + 1}`}
                className="min-w-0 bg-transparent px-1 py-2 outline-none"
                style={{
                  width:
                    Math.min(40, Math.max(12, item.query.length + 2)) + "ch",
                }}
                value={item.query}
                onChange={(e) =>
                  edit(
                    items.map((k, i) =>
                      i === index
                        ? {
                            query: e.target.value,
                            origin: "seo",
                            suggestion_refs: [],
                          }
                        : k,
                    ),
                  )
                }
              />
              <button
                type="button"
                aria-label={`Move keyword ${index + 1} up`}
                className="p-1.5 disabled:opacity-25"
                disabled={!index}
                onClick={() => move(index, -1)}
              >
                <ChevronLeft size={15} />
              </button>
              <button
                type="button"
                aria-label={`Move keyword ${index + 1} down`}
                className="p-1.5 disabled:opacity-25"
                disabled={index === items.length - 1}
                onClick={() => move(index, 1)}
              >
                <ChevronRight size={15} />
              </button>
              <button
                type="button"
                aria-label={`Remove keyword ${index + 1}`}
                className="p-1.5"
                onClick={() => edit(items.filter((_, i) => i !== index))}
              >
                <X size={15} />
              </button>
            </div>
          ))}
          {items.length < limit && (
            <button
              type="button"
              className="flex items-center rounded-xl border border-dashed px-3 py-2 text-sm"
              onClick={() =>
                edit([
                  ...items,
                  { query: "", origin: "seo", suggestion_refs: [] },
                ])
              }
            >
              <Plus size={16} />
              Add target keyword
            </button>
          )}
        </div>
        {items.length < limit && extras.length > 0 && (
          <details className="mt-3 text-sm">
            <summary className="cursor-pointer">More suggestions</summary>
            {extras.map((s) => (
              <button
                key={s.ref + ":" + s.query}
                type="button"
                className="mr-3 mt-2 underline"
                onClick={() =>
                  edit([
                    ...items,
                    {
                      query: s.query,
                      origin: "system_accepted",
                      suggestion_refs: [s.ref],
                    },
                  ])
                }
              >
                + {s.query}
              </button>
            ))}
          </details>
        )}
      </fieldset>
      {grid && loaded && <ServicesToMap market={scope.target_market} rows={services}
        edits={grid.edits} onEdit={grid.onEdit} disabled={busy || !caseId} />}
      {!parseTargetKeywords(items, limit) && loaded ? (
        <p role="status" className="text-sm">
          Use {range} distinct, nonblank keywords, each no longer than 300
          characters.
        </p>
      ) : null}
      {error ? (
        <div>
          <p role="alert">{error}</p>
          <button
            type="button"
            disabled={busy}
            onClick={() => void load(false)}
            className="min-h-11 underline"
          >
            Reload saved settings · keep my keyword edits
          </button>
        </div>
      ) : null}
      {!reviews && (
        <p className="text-sm text-[#735517]">
          Without a saved branch, your customer reviews, recent count and latest
          review date won’t be available.
        </p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#dce5da] pt-4">
        <div className="text-sm">
          {balance !== null && <strong>{balance} {balance === 1 ? "credit" : "credits"} available</strong>}
          <p>Charged once. Technical failures return your credit.</p>
        </div>
        {balance === 0 ? <Link href="/pricing" className="btn-primary">Buy 1 credit · $19</Link> : <button
          type="button"
          disabled={
            blocked ||
            !caseId ||
            !loaded ||
            busy ||
            gridInvalid ||
            !parseTargetKeywords(items, limit)
          }
          onClick={() => void save()}
          className="min-h-12 rounded-xl bg-[#234b38] px-6 text-sm font-semibold text-white disabled:opacity-50"
        >
          {busy ? "Preparing…" : "Start analysis · uses 1 credit"}
        </button>}
      </div>
    </section>
  );
}
