import { advisorServiceNotes } from "./presentation/brief-services";
import { briefSources } from "./presentation/brief-sources";
import { supportsPresentation, ownerSources } from "./presentation/sources";
import { isCustomerReport } from "./customer-report-version";
import { editableVisibility } from "./action-visibility";
import { projectCapabilityReport } from "./projection";
import type { CapabilityRepository } from "./repository";
import { initialCapabilityRevision } from "./revision";
import { deliveryOrderConstraints } from "./order";
import { observationWarnings } from "./reader-copy";
import { identityStatusRows, supportsIdentityReview } from "@/lib/identity-review/view";
import { inheritedIdentityReportVersions } from "./identity-versions";

/** Completed entitlement precedes any report or revision content read. */
export async function loadCapabilityOwnerDocument(
  repository: Pick<CapabilityRepository, "loadCompletedReport" | "loadRevision" | "loadSavedIdentity"> & Partial<Pick<CapabilityRepository,"branchSource" | "serviceEvidence" | "mapsEvidence">>,
  userId: string, caseId: string, reportId: string, requestedClient?: boolean,
) {
  const report = await repository.loadCompletedReport(userId, caseId, reportId);
  if (!report) return null;
  const revision = await repository.loadRevision(userId, caseId, report);
  // Legacy readers without a client projection keep their original landing view.
  const clientView=requestedClient ?? isCustomerReport(report.schema_version);
  const identity = clientView ? undefined : await repository.loadSavedIdentity(report);
  const proof = report.input_manifest.identity_inheritance;
  const branchSource = !clientView && proof?.branch === "retained"
    ? await repository.branchSource?.(userId,caseId,proof.source_identity_version_id) ?? "unknown"
    : undefined;
  const approved = clientView && revision?.status === "approved" ? revision : null;
  const compactCustomer = clientView && isCustomerReport(report.schema_version);
  const editable = revision ? editableVisibility(report,{ ...revision.content, expected_revision: revision.revision }) : initialCapabilityRevision(report);
  const inline = supportsPresentation(report.schema_version) && !!report.customer_narrative;
  const brief=revision ? revision.presentation?.document.format==="client_presentation_v2"
    : process.env.CLIENT_PRESENTATION_V2_ENABLED==="true" && report.schema_version==="2.2.20";
  const site = inline && (brief || (clientView && report.input_manifest.branch_receipt_source && report.customer_narrative?.industry))
    ? await repository.serviceEvidence?.(report, brief) : undefined;
  const blocks=inline && clientView ? ownerSources(report,editable,site,brief?undefined:revision?.presentation):undefined;
  const sources=brief && blocks ? briefSources(report,blocks,await repository.mapsEvidence?.(report),site?.servicePages) : blocks;
  const serviceDefault = report.customer_narrative?.industry?.mode_hint === "service_area";
  return {
    branchSource, serviceDefault, inline, sources,
    presentation: revision?.presentation,
    compactCustomer,
    document: projectCapabilityReport(report, approved?.content, !!approved || compactCustomer, site),
    identityStatus: report.report_type === "prospect" && !clientView
      ? identityStatusRows(identity, report.input_manifest.identity_inheritance ?? undefined, serviceDefault, branchSource) : undefined,
    observationWarnings: compactCustomer ? [] : [...observationWarnings(report), ...(brief ? advisorServiceNotes(report,site?.servicePages) : [])],
    version: report.version,
    identityReviewAvailable: supportsIdentityReview(report.report_type, report.input_manifest.ruleset_version, report.schema_version),
    allowUnconfirmedMode: report.schema_version === inheritedIdentityReportVersions.v22_capability_public_v22[1] || isCustomerReport(report.schema_version),
    identityInheritance: report.input_manifest.identity_inheritance ?? undefined,
    generatedAt: report.generated_at,
    approvedRevision: approved?.revision ?? null,
    hasApproved: revision?.status === "approved",
    implementationRevisionId: report.report_type === "verified_execution" && revision?.status === "approved" ? revision.id : null,
    pendingDraft: revision?.status === "draft",
    deliveryRevision: revision?.revision ?? 0,
    deliveryStatus: revision?.status ?? "original",
    candidateReport: ["2.2.7", "2.2.8", "2.2.9", "2.2.10", "2.2.11", "2.2.12", "2.2.13", "2.2.15", "2.2.16", "2.2.17", "2.2.18", "2.2.19", "2.2.20"].includes(report.schema_version) ? report : undefined,
    orderConstraints: deliveryOrderConstraints(report),
    editable,
  };
}
