import Link from "next/link";
import { ArrowUpRight } from "lucide-react";

export type ReportWorkspaceItem = {
  caseId: string;
  reportId: string;
  businessName: string;
  siteUrl: string;
  market: string;
  service: string;
  type: "prospect" | "verified_execution";
  version: number;
  generatedAt: string;
  deliveryRevision?: number;
  deliveryStatus?: "original" | "draft" | "approved";
  identityReviewAvailable?: boolean;
};

export type ReportCaseGroup = {
  caseId: string;
  businessName: string;
  siteUrl: string;
  market: string;
  service: string;
  reports: ReportWorkspaceItem[];
  latestReport: ReportWorkspaceItem;
  latestProspect?: ReportWorkspaceItem;
  latestVerified?: ReportWorkspaceItem;
};

function timestamp(value: string) {
  const parsed = new Date(value).getTime();
  return Number.isNaN(parsed) ? 0 : parsed;
}

export function displayReportDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat("en-US", { year: "numeric", month: "short", day: "numeric" }).format(date);
}

export function groupReportsByCase(reports: ReportWorkspaceItem[]): ReportCaseGroup[] {
  const grouped = new Map<string, ReportWorkspaceItem[]>();

  for (const report of reports) {
    const caseReports = grouped.get(report.caseId) ?? [];
    caseReports.push(report);
    grouped.set(report.caseId, caseReports);
  }

  return [...grouped.entries()]
    .map(([caseId, caseReports]) => {
      const ordered = [...caseReports].sort((a, b) => timestamp(b.generatedAt) - timestamp(a.generatedAt));
      const latestReport = ordered[0];
      return {
        caseId,
        businessName: latestReport.businessName,
        siteUrl: latestReport.siteUrl,
        market: latestReport.market,
        service: latestReport.service,
        reports: ordered,
        latestReport,
        latestProspect: ordered.find((report) => report.type === "prospect"),
        latestVerified: ordered.find((report) => report.type === "verified_execution"),
      };
    })
    .sort((a, b) => timestamp(b.latestReport.generatedAt) - timestamp(a.latestReport.generatedAt));
}

function reportHref(report: ReportWorkspaceItem) {
  return `/cases/${encodeURIComponent(report.caseId)}/reports/${encodeURIComponent(report.reportId)}`;
}

export interface OwnedCaseSummary {
  id: string;
  business_name: string;
  primary_service: string;
  target_market: { display_name?: string };
  updated_at: string;
  status: string;
  analysis_jobs: { status: string; created_at: string }[];
  workflow_charges: { state: string; created_at: string }[];
}

type WorkspaceRow = Pick<ReportCaseGroup, "caseId" | "businessName" | "market" | "service" | "reports" | "latestVerified"> & {
  latestReport?: ReportWorkspaceItem;
  date: string;
  activity?: string;
};

function activityFor(client: OwnedCaseSummary, latest?: ReportWorkspaceItem) {
  if (client.status === "archived") return "Archived";
  const lastReport = latest ? timestamp(latest.generatedAt) : 0;
  const job = client.analysis_jobs[0];
  const workflow = client.workflow_charges[0];
  // Never let an old failed job mask a later successful report or a new reservation.
  if (workflow && timestamp(workflow.created_at) > lastReport &&
      (!job || timestamp(workflow.created_at) > timestamp(job.created_at))) {
    if (workflow.state === "reserved") return "In progress";
    if (workflow.state === "compensated") return "Refunded";
  }
  if (job && timestamp(job.created_at) > lastReport) {
    if (job.status === "failed") return "Failed";
    if (job.status === "running" || job.status === "queued") return "In progress";
  }
  return latest ? undefined : "No report yet";
}

export function workspaceRows(groups: ReportCaseGroup[], owned: OwnedCaseSummary[]): WorkspaceRow[] {
  const rows = new Map<string, WorkspaceRow>();
  for (const group of groups) {
    rows.set(group.caseId, { ...group, date: group.latestReport.generatedAt });
  }
  for (const client of owned) {
    const group = rows.get(client.id);
    const jobDate = client.analysis_jobs[0]?.created_at;
    const workflowDate = client.workflow_charges[0]?.created_at;
    const date = [client.updated_at, group?.date, jobDate, workflowDate].reduce<string>(
      (latest, value) => value && timestamp(value) > timestamp(latest) ? value : latest, client.updated_at);
    rows.set(client.id, {
      ...group, caseId: client.id, businessName: client.business_name, service: client.primary_service,
      market: client.target_market?.display_name || group?.market || "—", date,
      reports: group?.reports ?? [], activity: activityFor(client, group?.latestReport),
    });
  }
  return [...rows.values()].sort((a,b) => timestamp(b.date) - timestamp(a.date));
}

function ReportStatus({ row }: { row: WorkspaceRow }) {
  const latest = row.latestReport;
  const status = row.activity ?? (latest?.deliveryStatus === "draft" ? "Draft" :
    latest?.deliveryStatus === "approved" ? "Approved" : "Ready");
  const color = status === "Failed" || status === "Refunded" ? "bg-orange-50 text-orange-800" :
    status === "In progress" ? "bg-sky-50 text-sky-800" :
    status === "Ready" || status === "Approved" ? "bg-[#e6f4df] text-[#305827]" : "bg-[#eef1ed] text-[#526354]";
  return <span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ${color}`}>
    {status}
    {!row.activity && (status === "Approved" || status === "Draft") && latest?.deliveryRevision != null && <span className="sr-only">
      {status === "Draft" ? `Delivery draft · revision ${latest.deliveryRevision} · approval needed` :
        `Approved delivery · revision ${latest.deliveryRevision}`}
    </span>}
  </span>;
}

function reportLabel(report: ReportWorkspaceItem, showService: boolean) {
  return report.type === "prospect" ? "Prospect Analysis" : showService ? "Verified Action Plan" : "Service report";
}

export function ReportCaseWorkspace({ cases, owned = [], showService = false }: {
  cases: ReportCaseGroup[]; owned?: OwnedCaseSummary[]; showService?: boolean;
}) {
  const rows = workspaceRows(cases, owned);
  const count = rows.reduce((sum, row) => sum + row.reports.length, 0);
  return (
    <>
      <h2 className="mb-4 text-sm font-semibold text-[#536658]">
        {rows.length} {rows.length === 1 ? "Case" : "Cases"} · {count} {count === 1 ? "report" : "reports"}
      </h2>
      <div className="overflow-hidden rounded-2xl border border-[#dfe8df] bg-white">
        <table className="block w-full text-left text-sm md:table md:table-fixed">
          <caption className="sr-only">Client Case activity and report history</caption>
          <thead className="sr-only bg-[#edf3ec] text-xs font-bold text-[#526553] md:not-sr-only md:table-header-group">
            <tr>{["Business", "Industry & city", "Status", "Latest report", "Updated"].map((label,i) =>
              <th key={label} scope="col" className={`px-4 py-3 ${i === 0 ? "w-[26%]" : i === 1 ? "w-[22%]" : i === 3 ? "w-[21%]" : ""}`}>{label}</th>)}</tr>
          </thead>
          <tbody className="block divide-y divide-[#e6ede5] md:table-row-group">
            {rows.map(row => {
              const latest = row.latestReport;
              return <tr key={row.caseId} className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-2 gap-y-2 p-4 hover:bg-[#f9fbf8] md:table-row">
                <th scope="row" className="break-words font-bold md:px-4 md:py-4">{row.businessName}</th>
                <td className="col-start-1 row-start-2 break-words text-[#4f6554] md:px-4 md:py-4">
                  {row.service}<span className="block text-xs text-[#66766a]">{row.market}</span>
                </td>
                <td className="col-start-2 row-start-1 text-right md:px-2 md:py-4 md:text-left"><ReportStatus row={row} /></td>
                <td className="col-span-2 row-start-3 md:px-4 md:py-4">
                  {latest ? <>
                    <Link className="inline-flex items-center gap-1 font-semibold text-[#2c653e] underline underline-offset-4" href={reportHref(latest)}>
                      Open report <ArrowUpRight size={15} aria-hidden="true" /><span className="sr-only"> for {row.businessName}</span>
                    </Link>
                    {showService && <div className="mt-2 text-xs">
                      {reportLabel(latest, true)} · {row.latestVerified ? "Client evidence has been applied" :
                        <Link className="underline" href={`/cases/${encodeURIComponent(row.caseId)}/connections`}>Connect client evidence</Link>}
                    </div>}
                    {row.reports.length > 1 && <details className="mt-2 text-xs text-[#4f6554]">
                      <summary className="cursor-pointer">History ({row.reports.length})</summary>
                      {row.reports.map(report => <Link key={report.reportId} className="block py-2 underline" href={reportHref(report)}>
                        {reportLabel(report, showService)} · v{report.version} · {displayReportDate(report.generatedAt)}
                      </Link>)}
                    </details>}
                  </> : <span className="text-[#69776d]">—</span>}
                </td>
                <td className="col-start-2 row-start-2 text-right text-xs text-[#55675a] md:px-2 md:py-4 md:text-left">
                  <time dateTime={row.date}>{displayReportDate(row.date)}</time>
                </td>
              </tr>;
            })}
          </tbody>
        </table>
      </div>
      <p className="mt-4 text-xs text-[#637264]">Client sharing and PDF export always act on the version you open.</p>
    </>
  );
}
