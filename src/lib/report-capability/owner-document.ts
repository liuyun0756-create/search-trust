import { supportsPresentation, presentationSources } from "./presentation/sources";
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
  repository: Pick<CapabilityRepository, "loadCompletedReport" | "loadRevision" | "loadSavedIdentity">,
  userId: string, caseId: string, reportId: string, clientView: boolean,
) {
  const report = await repository.loadCompletedReport(userId, caseId, reportId);
  if (!report) return null;
  const revision = await repository.loadRevision(userId, caseId, report);
  const identity = clientView ? undefined : await repository.loadSavedIdentity(report);
  const approved = clientView && revision?.status === "approved" ? revision : null;
  const compactCustomer = clientView && isCustomerReport(report.schema_version);
  const editable = revision ? editableVisibility(report,{ ...revision.content, expected_revision: revision.revision }) : initialCapabilityRevision(report);
  const inline = supportsPresentation(report.schema_version) && !!report.customer_narrative;
  const serviceDefault = report.customer_narrative?.industry?.mode_hint === "service_area";
  return {
    serviceDefault, inline, sources: inline && clientView ? presentationSources(report, editable) : undefined,
    presentation: revision?.presentation,
    compactCustomer,
    document: projectCapabilityReport(report, approved?.content, !!approved || compactCustomer),
    identityStatus: report.report_type === "prospect" && !clientView
      ? identityStatusRows(identity, report.input_manifest.identity_inheritance ?? undefined, serviceDefault) : undefined,
    observationWarnings: compactCustomer ? [] : observationWarnings(report),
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
