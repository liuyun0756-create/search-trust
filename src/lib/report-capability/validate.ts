import { customerReportVersion, isCustomerReport, INDUSTRY_REPORT_SCHEMA, INDUSTRY_REPORT_MANIFEST, NARRATIVE_REPORT_MANIFEST, CUSTOMER_REPORT_MANIFEST } from "./customer-report-version";
import {actionAdviceValid} from "./action-advice";
import {localEntityCoverageValid} from "./local-entity-coverage";
import {possibleReasonsValid} from "./possible-reasons";
import {landingComparisonValid} from "./landing-page-comparison";
import {gbpComparisonValid} from "./gbp-comparison";
import {keywordVisibilityValid} from "./keyword-visibility";
import {candidateSelectionValid} from "./candidate-selection";
import Ajv2020, { type ValidateFunction } from "ajv/dist/2020";
import addFormats from "ajv-formats";
import schema from "./contracts/capability.schema.json";
import type { AnalysisInputManifest, BusinessIdentityV2, BusinessScope, CapabilityReport, DeliveryRevision } from "./generated/types";
import { canonicalDigest } from "../verified-analysis-v22/digest";
import { priorityMatches } from "./priority";
import { deliveryOrderConstraints, validDeliveryOrder } from "./order";
import { identityReportVersions as inheritanceVariants, inheritedIdentityReportVersions } from "./identity-versions";

const ajv = new Ajv2020({ allErrors: true, strict: true, coerceTypes: false, useDefaults: false });
addFormats(ajv);
ajv.addSchema(schema, "capability");
const structure: ValidateFunction<CapabilityReport> = ajv.getSchema<CapabilityReport>("capability#/$defs/CapabilityReport")!;
const revisionStructure: ValidateFunction<DeliveryRevision> = ajv.getSchema<DeliveryRevision>("capability#/$defs/DeliveryRevision")!;
const manifestStructure: ValidateFunction<AnalysisInputManifest> = ajv.getSchema<AnalysisInputManifest>("capability#/$defs/AnalysisInputManifest")!;
const businessStructure: ValidateFunction<BusinessScope> = ajv.getSchema<BusinessScope>("capability#/$defs/BusinessScope")!;
export const validateSavedIdentity: ValidateFunction<BusinessIdentityV2> =
  ajv.getSchema<BusinessIdentityV2>("capability#/$defs/BusinessIdentityV2")!;
const order = ["site", "serp", "competitor", "public_gbp", "gsc", "ga4", "official_gbp", "rendered"];
const sourceSchemas = ["site_inventory_snapshot_v1", "serp_market_snapshot_v1", "competitor_collection_snapshot_v1", "customer_public_gbp_snapshot_v1", "gsc_sync_v1", "ga4_sync_v1", "gbp_sync_v1", "site_rendered_snapshot_v1"];
const unique = (values: unknown[]) => new Set(values).size === values.length;
const instant = (value: string) => BigInt(Date.parse(`${value.slice(0, 19)}Z`)) * BigInt(1000)
  + BigInt((value.match(/\.(\d+)Z$/)?.[1] ?? "").padEnd(6, "0") || "0");

export function validateBusinessScope(value: unknown): value is BusinessScope {
  if (!businessStructure(value)) return false;
  if (Object.hasOwn(value, "execution_conditions") && value.execution_conditions == null) return false;
  try {
  const domains = [value.site_url, ...value.competitor_sites].map((site) => {
    const parsed = new URL(site);
    if (!["http:", "https:"].includes(parsed.protocol) || parsed.username || parsed.password) throw new Error("Invalid site");
    return parsed.hostname.toLowerCase().replace(/^www\./, "");
  });
  return unique(domains);
  } catch { return false; }
}

function manifestLayout(m: AnalysisInputManifest): AnalysisInputManifest {
  const base = m.customer_report_base_ruleset ?? m.identity_inheritance?.base_ruleset;
  return base ? {...m, ruleset_version: base, schema_version: inheritanceVariants[base][0]} : m;
}

function manifestValid(bound: AnalysisInputManifest) {
  const inheritance = bound.identity_inheritance;
  if (Object.hasOwn(bound, "branch_receipt_source") && (
    bound.schema_version !== INDUSTRY_REPORT_MANIFEST || !bound.branch_receipt_source ||
    (bound.branch_receipt_source === "none") === Boolean(inheritance)
  )) return false;
  const customerVersion = customerReportVersion(bound.ruleset_version);
  const v23 = !!customerVersion;
  const reviewsSource = bound.snapshots.some(s=>s.source_kind === "public_gbp" && s.schema_version === "customer_public_gbp_snapshot_v3");
  const reviews = bound.ruleset_version === "v22_capability_public_v22" || (v23 && reviewsSource);
  const base = bound.customer_report_base_ruleset;
  if (v23 !== [CUSTOMER_REPORT_MANIFEST, NARRATIVE_REPORT_MANIFEST, INDUSTRY_REPORT_MANIFEST].some(version => version === bound.schema_version)
    || customerVersion && customerVersion[0] !== bound.schema_version
    || v23 !== Object.hasOwn(bound, "customer_report_base_ruleset")
    || (v23 && (!base || base === "v22_capability_public_v13" || base === "v22_capability_public_v14"
       || (inheritance && inheritance.base_ruleset !== base)))) return false;
  const variant = Object.entries(inheritedIdentityReportVersions).find(([ruleset]) => ruleset === bound.ruleset_version)?.[1];
  if (!v23 && (Boolean(inheritance) !== Boolean(variant)
    || Boolean(inheritance) !== Object.values(inheritedIdentityReportVersions).some(([schema]) => schema === bound.schema_version)
    || variant && variant[0] !== bound.schema_version)) return false;
  if (reviews && (inheritance?.branch !== "retained"
    || !inheritance || ["v22_capability_public_v13", "v22_capability_public_v14"].includes(inheritance.base_ruleset))) return false;
  if (reviewsSource !== reviews) return false;
  if (inheritance) {
    if (bound.mode !== "acquisition"
      || (Object.hasOwn(bound, "execution_type") && ((!reviews && !v23) || bound.execution_type !== "public_reassessment"))
      || instant(inheritance.confirmed_at) > instant(bound.evaluated_at)
      || (inheritance.branch === "needs_confirmation"
        && (inheritance.operating_model === "retained" || inheritance.visits === "retained"))) return false;
  } else if (Object.hasOwn(bound, "identity_inheritance")) return false;
  const m = manifestLayout(bound);
  if (!validateBusinessScope(m.business) || m.business.user_id !== m.user_id || m.business.case_id !== m.case_id || instant(m.business.confirmed_at) > instant(m.evaluated_at)) return false;
  const kinds = m.snapshots.map((s) => s.source_kind);
  if (!unique(kinds) || !unique(m.snapshots.map((s) => s.snapshot_id))) return false;
  if (kinds.join() !== [...kinds].sort((a, b) => order.indexOf(a) - order.indexOf(b)).join()) return false;
  if (!order.slice(0, m.mode === "acquisition" ? 4 : 6).every((kind) => kinds.includes(kind as typeof kinds[number]))) return false;
  const v3 = ["v22_analysis_input_v3", "v22_analysis_input_v4", "v22_analysis_input_v5", "v22_analysis_input_v6", "v22_analysis_input_v7", "v22_analysis_input_v8", "v22_analysis_input_v10"].includes(m.schema_version);
  const v4 = ["v22_analysis_input_v4", "v22_analysis_input_v5", "v22_analysis_input_v6", "v22_analysis_input_v7", "v22_analysis_input_v8", "v22_analysis_input_v10"].includes(m.schema_version);
  if ((m.schema_version === "v22_analysis_input_v10") !== (m.ruleset_version === "v22_capability_public_v20")) return false;
  if ((m.schema_version === "v22_analysis_input_v8") !== (m.ruleset_version === "v22_capability_public_v18")) return false;
  if ((m.schema_version === "v22_analysis_input_v7") !== (m.ruleset_version === "v22_capability_public_v17")) return false;
  if ((m.schema_version === "v22_analysis_input_v6") !== (m.ruleset_version === "v22_capability_public_v16")) return false;
  if((m.schema_version === "v22_analysis_input_v5") !== (m.ruleset_version === "v22_capability_public_v15"))return false;
  if(v4 !== (["v22_capability_public_v14", "v22_capability_public_v15", "v22_capability_public_v16", "v22_capability_public_v17", "v22_capability_public_v18", "v22_capability_public_v20"].includes(m.ruleset_version)))return false;
  if(v4 ? !m.keyword_queries || !unique(m.keyword_queries.map(q=>q.toLowerCase())) : Object.hasOwn(m,"keyword_queries"))return false;
  if(v3 !== (["v22_capability_public_v13", "v22_capability_public_v14", "v22_capability_public_v15", "v22_capability_public_v16", "v22_capability_public_v17", "v22_capability_public_v18", "v22_capability_public_v20"].includes(m.ruleset_version))) return false;
  if(v3) {
    if(m.mode !== "acquisition" || !m.identity_version_id || !m.identity_checksum || !m.target_market
      || m.target_market.display_name !== m.business.target_market || !m.evidence_as_of
      || (!m.execution_type && m.evidence_as_of !== m.evaluated_at)) return false;
  } else if(["identity_version_id","identity_checksum","target_market","evidence_as_of"].some(k=>Object.hasOwn(m,k))) return false;
  if (m.execution_type === "public_reassessment") {
    if (!v3 || !m.base_report_ref || m.base_report_ref.case_id !== m.case_id
      || m.base_report_ref.report_type !== "prospect" || m.base_report_ref.report_id === m.job_id
      || !m.evidence_as_of || instant(m.evidence_as_of) > instant(m.evaluated_at)) return false;
  } else if (Object.hasOwn(m,"execution_type") || Object.hasOwn(m,"base_report_ref")) return false;
  const rendered = m.schema_version === "v22_analysis_input_v2" || (v3 && kinds.includes("rendered"));
  if (rendered !== kinds.includes("rendered") || (rendered && !["v22_capability_public_v7", "v22_capability_public_v8", "v22_capability_public_v9", "v22_capability_public_v10", "v22_capability_public_v11", "v22_capability_public_v12", "v22_capability_public_v13", "v22_capability_public_v14", "v22_capability_public_v15", "v22_capability_public_v16", "v22_capability_public_v17", "v22_capability_public_v18", "v22_capability_public_v20"].includes(m.ruleset_version)) || (!rendered && m.ruleset_version === "v22_capability_public_v7")) return false;
  if (rendered && m.mode !== "acquisition") return false;
  if (m.mode === "acquisition" && kinds.length !== (rendered ? 5 : 4)) return false;
  for (const s of m.snapshots) {
    if (s.case_id !== m.case_id || (s.schema_version !== sourceSchemas[order.indexOf(s.source_kind)]
      && !(s.source_kind === "site" && s.schema_version === "site_inventory_snapshot_v3" && ["v22_capability_public_v11", "v22_capability_public_v12", "v22_capability_public_v13", "v22_capability_public_v14", "v22_capability_public_v15", "v22_capability_public_v16", "v22_capability_public_v17", "v22_capability_public_v18", "v22_capability_public_v20"].includes(m.ruleset_version))
      && !(s.source_kind === "site" && s.schema_version === "site_inventory_snapshot_v2" && ["v22_capability_public_v9", "v22_capability_public_v10", "v22_capability_public_v11", "v22_capability_public_v12", "v22_capability_public_v13", "v22_capability_public_v14", "v22_capability_public_v15", "v22_capability_public_v16", "v22_capability_public_v17", "v22_capability_public_v18", "v22_capability_public_v20"].includes(m.ruleset_version))
      && !(s.source_kind === "public_gbp" && (s.schema_version === "customer_public_gbp_snapshot_v2"
          || (reviews && s.schema_version === "customer_public_gbp_snapshot_v3"))))
      || instant(s.fetched_at) > instant(m.evidence_as_of ?? m.evaluated_at) || instant(s.expires_at) <= instant(m.evidence_as_of ?? m.evaluated_at)
      || ["gsc", "ga4", "official_gbp"].includes(s.source_kind) !== (s.binding_id !== null)) return false;
  }
  if (["acquisition", "first_service"].includes(m.mode)) {
    if (m.previous_report !== null) return false;
  } else if (!m.previous_report || m.previous_report.case_id !== m.case_id
    || m.previous_report.report_type !== (m.mode === "after_acquisition" ? "prospect" : "verified_execution")) return false;
  if (m.previous_report?.report_id === m.job_id) return false;
  if ((m.mode === "review") !== (m.implementation !== null)) return false;
  const { input_checksum, ...content } = bound;
  return canonicalDigest(content) === input_checksum;
}

export function validateAnalysisManifest(value: unknown): value is AnalysisInputManifest {
  try { return manifestStructure(value) && manifestValid(value); } catch { return false; }
}

export type CapabilityValidation = { ok: true; report: CapabilityReport } | { ok: false; code: "CAPABILITY_REPORT_INVALID" };

export function validateCapabilityReport(value: unknown): CapabilityValidation {
  const invalid = { ok: false, code: "CAPABILITY_REPORT_INVALID" } as const;
  try {
    if (!structure(value)) return invalid;
    if (!manifestValid(value.input_manifest)) return invalid;
    const inheritance = value.input_manifest.identity_inheritance;
    const customerVersion = customerReportVersion(value.input_manifest.ruleset_version);
    const v23 = !!customerVersion;
    const reviews = value.input_manifest.ruleset_version === "v22_capability_public_v22"
      || (v23 && value.input_manifest.snapshots.some(s=>s.source_kind === "public_gbp" && s.schema_version === "customer_public_gbp_snapshot_v3"));
    const industry = value.customer_narrative?.industry;
    const source = value.input_manifest.branch_receipt_source;
    const kind = value.customer_narrative?.customer_profile.match_kind;
    if (kind === "automatic" && source !== "automatic") return invalid;
    if (source && kind !== "unresolved") {
      const expected = value.input_manifest.execution_type === "public_reassessment" ? "human_confirmed"
        : inheritance?.branch !== "retained" ? "machine_matched"
        : source === "automatic" ? "automatic" : "human_confirmed";
      if (kind !== expected) return invalid;
    }
    if ((value.schema_version === INDUSTRY_REPORT_SCHEMA) !== Boolean(industry) ||
        (!industry && (value.input_manifest.keyword_queries?.length ?? 0)>5))return invalid;
    if(industry?.map_observations.some(lead=>{
      const maps=value.customer_narrative?.search_rows.find(r=>r.query===lead.query)?.maps;
      return maps?.status!=="observed" || maps.position!==lead.customer || lead.position!==1 ||
        lead.customer<=1 || !/^[0-9]+$/.test(lead.cid) || !lead.display_name.trim();
    }))return invalid;
    if(industry && (industry.local_leads.some(lead=>{
      const row=value.customer_narrative?.search_rows.find(r=>r.query===lead.query);
      return !row || row[lead.channel].position !== lead.customer || lead.position>=lead.customer || lead.position<1 ||
        lead.peer_index<1 || !value.gbp_comparison?.rows[lead.peer_index];
    }) || industry.signals.length!==(value.gbp_comparison?.rows.length??0)))return invalid;
    if (isCustomerReport(value.schema_version) !== v23
      || customerVersion && customerVersion[1] !== value.schema_version
      || (!v23 && (Boolean(inheritance) !== ["2.2.16", "2.2.17"].includes(value.schema_version)
       || (value.schema_version === "2.2.17") !== reviews))) return invalid;
    if (value.contact_checks?.some(check =>
      Object.hasOwn(check, "not_checked_reason") !== (v23 && check.status === "not_checked")
      || (Object.hasOwn(check, "not_checked_reason") && !check.not_checked_reason))) return invalid;
    if (value.keyword_visibility?.rows.some(row =>
      (["maps","organic","local_pack"] as const).some(channel => {
        const position = row[channel];
        return Object.hasOwn(position, "unread_results_at_least") && (
          !v23 || channel === "maps" || !position.unread_results_at_least);
      }))) return invalid;
    if (value.gbp_comparison && (value.gbp_comparison.schema_version === "gbp_comparison_v2") !== reviews) return invalid;
    const m = manifestLayout(value.input_manifest);
    const base = value.input_manifest.customer_report_base_ruleset ?? inheritance?.base_ruleset;
    const r: CapabilityReport = base
      ? {...value, input_manifest: m, schema_version: inheritanceVariants[base][1]} : value;
    const v20 = m.ruleset_version === "v22_capability_public_v20";
    if (v20 !== (r.schema_version === "2.2.15") || (v20 ? !actionAdviceValid(r) : Object.hasOwn(r,"action_advice"))) return invalid;
    const localEntity = v20 || m.ruleset_version === "v22_capability_public_v18";
    if (localEntity !== (r.schema_version === "2.2.13" || r.schema_version === "2.2.15")
      || (localEntity ? !r.local_entity_coverage || !localEntityCoverageValid(r.local_entity_coverage, m) : Object.hasOwn(r, "local_entity_coverage"))) return invalid;
    const reasons=["v22_capability_public_v17", "v22_capability_public_v18", "v22_capability_public_v20"].includes(m.ruleset_version);
    if(reasons !== (["2.2.12", "2.2.13", "2.2.15"].includes(r.schema_version)) || (reasons ? !r.possible_reasons || !possibleReasonsValid(r) : Object.hasOwn(r,"possible_reasons"))) return invalid;
    const landing=["v22_capability_public_v16","v22_capability_public_v17", "v22_capability_public_v18", "v22_capability_public_v20"].includes(m.ruleset_version);
    if(landing !== (["2.2.11","2.2.12", "2.2.13", "2.2.15"].includes(r.schema_version)) || (landing ? !r.landing_page_comparison || !landingComparisonValid(r.landing_page_comparison,m) : Object.hasOwn(r,"landing_page_comparison")))return invalid;
    const comparison=["v22_capability_public_v15", "v22_capability_public_v16", "v22_capability_public_v17", "v22_capability_public_v18", "v22_capability_public_v20"].includes(m.ruleset_version);
    if(comparison !== (["2.2.10", "2.2.11", "2.2.12", "2.2.13", "2.2.15"].includes(r.schema_version)) || (comparison ? !r.gbp_comparison || !gbpComparisonValid(r.gbp_comparison,m) : Object.hasOwn(r,"gbp_comparison")))return invalid;
    const keyword = ["v22_capability_public_v14", "v22_capability_public_v15", "v22_capability_public_v16", "v22_capability_public_v17", "v22_capability_public_v18", "v22_capability_public_v20"].includes(m.ruleset_version);
    if(keyword !== (["2.2.9", "2.2.10", "2.2.11", "2.2.12", "2.2.13", "2.2.15"].includes(r.schema_version)) || (keyword ? !r.keyword_visibility || !keywordVisibilityValid(r.keyword_visibility,m) : Object.hasOwn(r,"keyword_visibility")))return invalid;
    if ((r.schema_version === "2.2.6") !== (m.ruleset_version === "v22_capability_public_v11")) return invalid;
    const v12 = ["2.2.7", "2.2.8", "2.2.9", "2.2.10", "2.2.11", "2.2.12", "2.2.13", "2.2.15"].includes(r.schema_version);
    if(v12 !== (["v22_capability_public_v12", "v22_capability_public_v13", "v22_capability_public_v14", "v22_capability_public_v15", "v22_capability_public_v16", "v22_capability_public_v17", "v22_capability_public_v18", "v22_capability_public_v20"].includes(m.ruleset_version)) || v12 !== Array.isArray(r.action_candidates)) return invalid;
    if((r.schema_version === "2.2.8") !== (m.ruleset_version === "v22_capability_public_v13")) return invalid;
    const labelled = ["2.2.5", "2.2.6", "2.2.7", "2.2.8", "2.2.9", "2.2.10", "2.2.11", "2.2.12", "2.2.13", "2.2.15"].includes(r.schema_version);
    if (labelled !== ["v22_capability_public_v8", "v22_capability_public_v9", "v22_capability_public_v10", "v22_capability_public_v11", "v22_capability_public_v12", "v22_capability_public_v13", "v22_capability_public_v14", "v22_capability_public_v15", "v22_capability_public_v16", "v22_capability_public_v17", "v22_capability_public_v18", "v22_capability_public_v20", "v22_capability_service_v5"].includes(m.ruleset_version)) return invalid;
    if (!labelled && (r.schema_version === "2.2.4") !== (m.schema_version === "v22_analysis_input_v2")) return invalid;
    if (r.id !== m.job_id || instant(r.generated_at) < instant(m.evaluated_at)
      || r.report_type !== (m.mode === "acquisition" ? "prospect" : "verified_execution")
      || r.version !== ((m.base_report_ref ?? m.previous_report)?.version ?? 0) + 1
      || r.settlement_policy !== (m.execution_type === "public_reassessment" ? "no_charge_public_reassessment" : "one_credit_per_completed_analysis")
      || Boolean(r.actions.length) !== (r.action_state === "actions_supported")) return invalid;
    if (![r.evidence, r.findings, r.actions].every((items) => unique(items.map((item) => item.id)))) return invalid;
    const snapshots = new Map(m.snapshots.map((s) => [s.snapshot_id, s]));
    const evidence = new Map(r.evidence.map((e) => [e.id, e]));
    if (["v22_capability_public_v8", "v22_capability_public_v9", "v22_capability_public_v10", "v22_capability_public_v11", "v22_capability_public_v12", "v22_capability_public_v13", "v22_capability_public_v14", "v22_capability_public_v15", "v22_capability_public_v16", "v22_capability_public_v17", "v22_capability_public_v18", "v22_capability_public_v20"].includes(m.ruleset_version)) {
      if (!r.contact_checks || !unique(r.contact_checks.map(c=>c.field))) return invalid;
      if (!["v22_capability_public_v11", "v22_capability_public_v12", "v22_capability_public_v13", "v22_capability_public_v14", "v22_capability_public_v15", "v22_capability_public_v16", "v22_capability_public_v17", "v22_capability_public_v18", "v22_capability_public_v20"].includes(m.ruleset_version) && (r.contact_checks.length > 4 || r.contact_checks.some(c=>c.field === "opening_hours"))) return invalid;
      for (const check of r.contact_checks) {
        if (![check.compared_components,check.omitted_components,check.evidence_ids].every(unique)
          || !check.evidence_ids.every(id=>r.evidence.some(e=>e.id===id))) return invalid;
      }
    } else if (Object.hasOwn(r,"contact_checks")) return invalid;
    const findings = new Map(r.findings.map((f) => [f.id, f]));
    for (const e of r.evidence) {
      const s = snapshots.get(e.snapshot_id);
      if (!s || s.source_kind !== e.source_kind || e.observed_at !== s.fetched_at) return invalid;
    }
    for (const f of r.findings) {
      if (labelled) {
        if (!f.kind || !f.status || !f.coverage || !unique(f.coverage.map(c=>c.source))
          || (f.kind !== "fact" && f.status !== "not_assessed")) return invalid;
      } else if (["kind", "status", "coverage"].some(key=>Object.hasOwn(f,key))) return invalid;
      if (!unique(f.evidence_ids) || !f.evidence_ids.every((id) => evidence.has(id))) return invalid;
      const latest = f.evidence_ids.map((id) => instant(evidence.get(id)!.observed_at)).reduce((a, b) => a > b ? a : b);
      if (instant(f.observed_at) !== latest) return invalid;
    }
    const prior = new Set<string>();
    for (const a of (r.action_candidates ?? r.actions)) {
      if (!unique(a.finding_ids) || !a.finding_ids.every((id) => findings.has(id))
        || !unique(a.dependencies) || !a.dependencies.every((id) => prior.has(id))) return invalid;
      const allowedEvidence = new Set(a.finding_ids.flatMap((id) => findings.get(id)!.evidence_ids));
      if (!unique(a.materials.map((m) => m.id)) || !a.materials.every((m) => materialValid(m)
        && m.evidence_ids.every((id) => allowedEvidence.has(id)))) return invalid;
      prior.add(a.id);
    }
    if(v12) {
      const pool=r.action_candidates!;
      if(!unique(pool.map(a=>a.id)) || JSON.stringify(pool.map(a=>a.id))!==JSON.stringify(r.prioritization?.candidate_order)
        || r.actions.some(a=>!pool.some(c=>c.id===a.id && canonicalDigest(c)===canonicalDigest(a))))return invalid;
      const selected=new Set<string>();
      for(const a of r.actions){if(a.dependencies.some(id=>!selected.has(id)))return invalid;selected.add(a.id);}
    }
    if (!unique(r.changes.map((c) => c.finding_id))) return invalid;
    for (const c of r.changes) {
      if (!m.previous_report || !findings.has(c.finding_id) || c.previous_fingerprint === c.current_fingerprint
        || c.current_fingerprint !== canonicalDigest(findings.get(c.finding_id))) return invalid;
    }
    const ranked = ["v22_capability_public_v2", "v22_capability_service_v2", "v22_capability_public_v3", "v22_capability_service_v3", "v22_capability_public_v4", "v22_capability_service_v4", "v22_capability_public_v5", "v22_capability_public_v6", "v22_capability_public_v7", "v22_capability_public_v8", "v22_capability_public_v9", "v22_capability_public_v10", "v22_capability_public_v11", "v22_capability_public_v12", "v22_capability_public_v13", "v22_capability_public_v14", "v22_capability_public_v15", "v22_capability_public_v16", "v22_capability_public_v17", "v22_capability_public_v18", "v22_capability_public_v20", "v22_capability_service_v5"].includes(m.ruleset_version);
    if (Object.hasOwn(r, "prioritization") && r.prioritization == null) return invalid;
    if (ranked !== Boolean(r.prioritization) || (r.prioritization && !priorityMatches(r.prioritization, r))) return invalid;
    if (r.prioritization && r.prioritization.rules_version !== (v12 ? "v22_business_priority_v3" : /_v(?:[3456789]|10|11)$/.test(m.ruleset_version) ? "v22_business_priority_v2" : "v22_business_priority_v1")) return invalid;
    return { ok: true, report: value };
  } catch { return invalid; }
}

export function validatePreviousReport(current: CapabilityReport, previous: CapabilityReport): boolean {
  if (!validateCapabilityReport(current).ok || !validateCapabilityReport(previous).ok) return false;
  const ref = current.input_manifest.previous_report;
  if (!ref || ref.report_id !== previous.id || ref.case_id !== previous.input_manifest.case_id
    || current.input_manifest.user_id !== previous.input_manifest.user_id || ref.version !== previous.version
    || ref.report_type !== previous.report_type || ref.payload_checksum !== canonicalDigest(previous)) return false;
  const prior = new Map(previous.findings.map((f) => [f.id, canonicalDigest(f)]));
  return current.changes.every((c) => prior.get(c.finding_id) === c.previous_fingerprint);
}

export function validateDeliveryRevision(value: unknown, report: CapabilityReport): value is DeliveryRevision {
  try {
    if (!validateCapabilityReport(report).ok || !revisionStructure(value)) return false;
    const v3=value.schema_version === "v22_delivery_revision_v3";
    if(v3 !== (["2.2.7", "2.2.8", "2.2.9", "2.2.10", "2.2.11", "2.2.12", "2.2.13", "2.2.15", "2.2.16", "2.2.17", "2.2.18", "2.2.19", "2.2.20"].includes(report.schema_version)))return false;
    if(v3 && !candidateSelectionValid(report,value))return false;
    if (!v3 && Object.hasOwn(value,"technical_omission_confirmation"))return false;
    if (v3 || value.schema_version === "v22_delivery_revision_v2") {
      if(!["2.2.5", "2.2.6", "2.2.7", "2.2.8", "2.2.9", "2.2.10", "2.2.11", "2.2.12", "2.2.13", "2.2.15", "2.2.16", "2.2.17", "2.2.18", "2.2.19", "2.2.20"].includes(report.schema_version) || !value.client_action_ids || !unique(value.client_action_ids)
        || !value.client_action_ids.every(id=>value.actions.some(a=>a.id===id))) return false;
    } else if(Object.hasOwn(value,"client_action_ids")) return false;
    const constraints = deliveryOrderConstraints(report);
    if (constraints && !validDeliveryOrder(value.actions.map(a => a.id), constraints)) return false;
    const m = report.input_manifest;
    return value.report_id === report.id && value.user_id === m.user_id && value.case_id === m.case_id
      && value.source_checksum === canonicalDigest(report) && unique(value.actions.map((a) => a.id))
      && value.actions.length === report.actions.length && value.actions.every((a) => {
        const original = (v3 ? report.action_candidates! : report.actions).find((item) => item.id === a.id);
        return original && a.materials.length === original.materials.length && unique(a.materials.map((m) => m.id))
          && a.materials.every((m) => {
            const source = original.materials.find((item) => item.id === m.id);
            if (!source || !materialValid(m)) return false;
            const { title: _title, body: _body, ...metadata } = m;
            const { title: _sourceTitle, body: _sourceBody, ...sourceMetadata } = source;
            return canonicalDigest(metadata) === canonicalDigest(sourceMetadata);
          });
      });
  } catch { return false; }
}

function materialValid(m: CapabilityReport["actions"][number]["materials"][number]) {
  return unique(m.evidence_ids) && !(m.readiness === "ready_to_use" && m.confirmation_items.length)
    && !(m.readiness === "requires_confirmation" && !m.confirmation_items.length);
}
