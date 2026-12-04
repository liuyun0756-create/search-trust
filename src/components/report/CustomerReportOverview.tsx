import type { CustomerOverview } from "@/lib/report-capability/customer-overview";

export function CustomerReportOverview({ overview }: { overview: CustomerOverview }) {
  return <article className="mx-auto max-w-5xl space-y-4 rounded-xl border border-[#dce6d9] bg-white p-5 text-[#1d2a22] sm:px-8 sm:py-6">
    <header>
      <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{overview.title}</h1>
    </header>
    {overview.issues.length > 0 && <section aria-labelledby="priority-issues">
      <h2 id="priority-issues" className="mb-2 text-lg font-semibold">Priority issues</h2>
      <div className="space-y-2">
        {overview.issues.map(issue => <div key={issue.title} className="rounded-lg bg-[#edf4ea] p-3 text-sm leading-snug">
          <h3 className="mb-1 font-semibold">{issue.title}</h3>
          <p>{issue.problem}</p>
          <p className="mt-1">{issue.importance}</p>
          <p className="mt-1">{issue.remedy}</p>
        </div>)}
      </div>
    </section>}
    {overview.comparison && <section aria-labelledby="business-comparison">
      <h2 id="business-comparison" className="mb-2 text-lg font-semibold">Business comparison</h2>
      <div className="overflow-x-auto rounded-lg border border-[#dce6d9]">
        <table className="w-full min-w-[35rem] table-fixed text-left text-sm">
          <thead className="bg-[#edf4ea]"><tr>
            <th scope="col" className="px-3 py-2">Measure</th>
            {overview.comparison.businesses.map((name, index) => <th key={index} scope="col" className="px-3 py-2">{name}</th>)}
          </tr></thead>
          <tbody>{overview.comparison.rows.map(row => <tr key={row.label} className="border-t border-[#dce6d9]">
            <th scope="row" className="px-3 py-1.5 align-top">{row.label}</th>
            {row.values.map((value, index) => <td key={index} className="px-3 py-1.5 align-top">{value}</td>)}
          </tr>)}</tbody>
        </table>
      </div>
    </section>}
    {overview.nextSteps.length > 0 && <section aria-labelledby="next-steps">
      <h2 id="next-steps" className="mb-1 text-lg font-semibold">Next steps</h2>
      <ol className="list-inside list-decimal text-sm leading-relaxed">
        {overview.nextSteps.map(step => <li key={step}>{step}</li>)}
      </ol>
    </section>}
  </article>;
}
