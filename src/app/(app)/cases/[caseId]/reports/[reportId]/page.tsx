import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import { ReportV22Shell } from "@/components/report/v22/report-v22-shell";
import { getCurrentUser } from "@/lib/auth";
import { type ReportV22Mode } from "@/lib/report-v22/view-model";
import { buildDeliveryViewModel } from "@/lib/report-delivery/projection";
import { initialDeliveryPlan } from "@/lib/report-delivery/plan";
import { latestDeliveryPlanVersion } from "@/lib/report-delivery/repository";
import { loadUserReportV22 } from "@/lib/report-v22/server-report";
import { createServerClient } from "@/lib/supabase";
import { isLocalE2ETestMode } from "@/lib/e2e-v22/config";
import { prospectReportFixture, verifiedReportFixture } from "../../../../../../../e2e/fixtures/report";
import Link from "next/link";
import { CapabilityRepository } from "@/lib/report-capability/repository";
import { loadCapabilityOwnerDocument } from "@/lib/report-capability/owner-document";
import { CapabilityReportDocument } from "@/components/report/CapabilityReportDocument";
import { IdentityConfirmation } from "@/components/report/IdentityConfirmation";
import { SavedIdentityCard } from "@/components/report/SavedIdentityCard";
import { CapabilityOwnerEditor } from "@/components/report/CapabilityOwnerEditor";
import { CapabilityDeliveryActions } from "@/components/report/CapabilityDeliveryActions";
import { ImplementationRecords } from "@/components/report/ImplementationRecords";
import { isImplementationRecordsEnabled } from "@/lib/implementation-records/config";
import { isReviewWorkspaceEnabled } from "@/lib/review-workspace/config";
import { isComparisonChecksEnabled } from "@/lib/comparison-checks/config";
import { isComparisonCollectionsEnabled } from "@/lib/comparison-collections/config";
import { isGa4CollectionsEnabled } from "@/lib/ga4-comparison-collections/config";
import { isGa4SessionReadingEnabled } from "@/lib/ga4-session-readings/config";
import { isPageChecksEnabled } from "@/lib/page-checks/config";
import { isImplementationAttachmentsEnabled } from "@/lib/implementation-attachments/config";
import { ImplementationRepository } from "@/lib/implementation-records/repository";
import { uuid } from "@/lib/implementation-records/contracts";
import {isReviewDeliveryEnabled} from "@/lib/review-reports/config";
import {ReviewDeliveryRepository} from "@/lib/review-reports/repository";

import { InlineEditor } from "@/components/report/presentation/InlineEditor";
import { original } from "@/lib/report-capability/presentation/model";
import { accountBrand } from "@/lib/report-capability/presentation/store";

export async function generateMetadata({searchParams}:{searchParams:Promise<{view?:string}>}):Promise<Metadata>{
 if ((await searchParams).view!=="advisor") return {title:{absolute:"Local SEO report"}, description:"Private local SEO report", icons:{icon:[]},alternates:null,keywords:[],robots:{index:false,follow:false}, openGraph:null,twitter:null};
 return {
  title: "Local SEO Intelligence Report | SearchTrust",
  description: "A private SearchTrust v2.2 evidence-backed local search report.",
  robots: { index: false, follow: false },
};
}

export default async function ReportV22Page({
  params,
  searchParams,
}: {
  params: Promise<{ caseId: string; reportId: string }>;
  searchParams: Promise<{ view?: string | string[]; correct?:string; implementationRevision?: string | string[] }>;
}) {
  const user = await getCurrentUser();
  if (!user) redirect("/sign-in");

  const [{ caseId, reportId }, query] = await Promise.all([params, searchParams]);
  if (isLocalE2ETestMode()) {
    const fixture = structuredClone(reportId === "e2000000-0000-4000-8000-000000000016" ? verifiedReportFixture : prospectReportFixture);
    fixture.identity.case_id = caseId;
    fixture.report_version.report_id = reportId;
    const localMode: ReportV22Mode = query.view === "client" ? "client" : "advisor";
    const localReport = localMode === "client"
      ? buildDeliveryViewModel(fixture, "client")
      : buildDeliveryViewModel(fixture, "advisor");
    return <ReportV22Shell report={localReport} caseId={caseId} reportId={reportId} deliveryPlan={{ plan: initialDeliveryPlan(fixture), originalPlan: initialDeliveryPlan(fixture), revision: 0, status: "original", editingAvailable: false }} />;
  }
  const client = createServerClient();
  const loaded = await loadUserReportV22(client, user.userId, caseId, reportId);
  if (!loaded.ok) {
    if (process.env.V22_CAPABILITY_DISPATCH_ENABLED !== "true") notFound();
    if (![caseId, reportId].every((id) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id))) notFound();
    if(isReviewDeliveryEnabled()&&await new ReviewDeliveryRepository(client).report(user.userId,caseId,reportId))redirect(`/cases/${caseId}/reports/${reportId}/review`);
    const capability = await loadCapabilityOwnerDocument(new CapabilityRepository(client),
      user.userId, caseId, reportId, query.view === undefined ? undefined : query.view === "client");
    if (!capability) notFound();
    const base = `/cases/${encodeURIComponent(caseId)}/reports/${encodeURIComponent(reportId)}`;
    const implementationVersions = isImplementationRecordsEnabled()
      ? await new ImplementationRepository(client).approvedVersions(user.userId, caseId, reportId) : [];
    const implementationRevision = uuid(query.implementationRevision) ? query.implementationRevision : implementationVersions[0]?.id;
    if (capability.sources) {
      const defaults=await accountBrand(client,user.userId), snapshot=capability.presentation;
      return <main className="mx-auto max-w-6xl px-4 py-6 sm:px-8">
        <InlineEditor evidenceHref={base+"?view=advisor"} key={reportId} sources={capability.sources} defaults={defaults}
          endpoint={`/api/v2${base}/presentation`} approved={capability.hasApproved} revision={capability.deliveryRevision}
          initial={{brand:snapshot?.document.brand ?? defaults, edits:snapshot?.edits.items ?? capability.sources.map(original)}}
          frozen={snapshot?.document}
          legacy={!snapshot && capability.hasApproved ? <CapabilityReportDocument document={capability.document}/> : undefined}
          delivery={<CapabilityDeliveryActions toolbar whiteLabel={!!snapshot} caseId={caseId} reportId={reportId} revision={capability.deliveryRevision} approved={capability.hasApproved}/>}/>
      </main>;
    }
    if (capability.compactCustomer) return <main className="mx-auto max-w-6xl px-4 py-6 sm:px-8">
      <nav aria-label="Report reading view" className="sticky top-0 z-10 flex gap-5 bg-white p-4 print:hidden">
        <Link href="/reports">← Cases</Link><strong aria-current="page">Client report</strong>
        <Link href={base+"?view=advisor"}>Evidence</Link>
        <Link href={base+"?view=advisor#delivery"}>Edit &amp; deliver</Link>
      </nav>
      <CapabilityReportDocument document={capability.document}/>
    </main>;
    return <main className="mx-auto max-w-6xl px-4 py-8 sm:px-8">
      <nav aria-label="Report reading view" className="sticky top-0 z-10 mx-auto mb-5 flex max-w-4xl gap-5 border-b bg-white p-4 text-sm print:hidden">
        <Link href="/reports">← Cases</Link>
        {capability.inline || capability.hasApproved || capability.document.customerOverview ? <Link href={base+"?view=client"} aria-current={capability.approvedRevision?"page":undefined}>Client report</Link>:null}
        <Link href={base+"?view=advisor"} aria-current={!capability.approvedRevision?"page":undefined}>Evidence</Link>
      </nav>
      <div className="mx-auto mb-6 max-w-4xl space-y-4">
        <Link href={`/cases/${encodeURIComponent(caseId)}/connections`} className="text-sm font-medium underline underline-offset-4">Evidence &amp; connections</Link>
        <p className="text-sm text-[#52695b]">
          {capability.approvedRevision ? `Approved client report · Revision ${capability.approvedRevision}` : `Evidence · Version ${capability.version}`}
        </p>
        {capability.pendingDraft ? <p className="text-sm">A delivery draft is awaiting approval. The system report below retains the original findings and recommendations.</p> : null}
        {capability.observationWarnings.map((warning, index) => <p key={index} role="note" className="rounded-xl border border-[#e0c786] bg-[#fff8e6] p-4 text-sm leading-6 text-[#70541f]">{warning}</p>)}
      </div>
      {capability.identityStatus ? <div className="mx-auto mb-6 max-w-4xl">
        <SavedIdentityCard rows={capability.identityStatus}/>
      </div> : null}
      {query.view !== "client" && capability.identityReviewAvailable
        ? <details open={query.correct==="1"} className="mx-auto mb-6 max-w-4xl scroll-mt-24 print:hidden">
          <summary className="cursor-pointer py-3 font-semibold text-[#245345]">Review or correct the Google profile</summary>
          <IdentityConfirmation branchSource={capability.branchSource} serviceDefault={capability.serviceDefault} caseId={caseId} reportId={reportId} inheritance={capability.identityInheritance} allowUnconfirmedMode={capability.allowUnconfirmedMode} /></details> : null}
      <CapabilityReportDocument document={capability.document} technicalDetails={!capability.approvedRevision} />
      <div id="delivery" className="scroll-mt-24"><CapabilityDeliveryActions whiteLabel={!!capability.presentation} caseId={caseId} reportId={reportId} revision={capability.deliveryRevision} approved={capability.hasApproved}/></div>
      {capability.inline ? <Link className="block mx-auto max-w-4xl underline" href={`${base}?view=client`}>Edit client preview</Link> : <CapabilityOwnerEditor key={reportId} initial={capability.editable} orderConstraints={capability.orderConstraints} candidateReport={capability.candidateReport} />}
      {implementationVersions.length ? <>
        <nav aria-label="Implementation record source version" className="mx-auto mt-8 flex max-w-4xl flex-wrap gap-3 text-sm">
          <span>Implementation records for approved delivery:</span>
          {implementationVersions.map(version => <Link key={version.id} href={`${base}?implementationRevision=${encodeURIComponent(version.id)}#implementation-records`} aria-current={version.id === implementationRevision ? "page" : undefined} className="underline underline-offset-4 aria-[current=page]:font-bold">Revision {version.revision}</Link>)}
        </nav>
        <ImplementationRecords key={`${user.userId}:${reportId}:${implementationRevision}`} ownerId={user.userId} attachmentsEnabled={isImplementationAttachmentsEnabled()} pageChecksEnabled={isPageChecksEnabled()} caseId={caseId} reportId={reportId} deliveryRevisionId={implementationRevision!} comparisonsEnabled={isComparisonChecksEnabled()} collectionsEnabled={isComparisonCollectionsEnabled()} ga4CollectionsEnabled={isGa4CollectionsEnabled()} ga4SessionReadingEnabled={isGa4SessionReadingEnabled()} reviewWorkspaceEnabled={isReviewWorkspaceEnabled()}/>
      </> : null}
    </main>;
  }
  const latest = await latestDeliveryPlanVersion(client, loaded.databaseId);

  const mode: ReportV22Mode = query.view === "client" ? "client" : "advisor";
  const report = mode === "client"
    ? buildDeliveryViewModel(loaded.report, "client", latest?.plan)
    : buildDeliveryViewModel(loaded.report, "advisor", latest?.plan);

  return <ReportV22Shell report={report} caseId={caseId} reportId={reportId} deliveryPlan={{ plan: latest?.plan ?? initialDeliveryPlan(loaded.report), originalPlan: initialDeliveryPlan(loaded.report), revision: latest?.revision ?? 0, status: latest?.status ?? "original", editingAvailable: true }} />;
}
