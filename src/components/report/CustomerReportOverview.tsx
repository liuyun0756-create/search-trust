import type { CustomerOverview } from "@/lib/report-capability/customer-overview";

export function CustomerReportOverview({ overview }: { overview: CustomerOverview }) {
  return <article className="mx-auto max-w-5xl space-y-4 rounded-xl border border-[#dce6d9] bg-white p-5 text-[#1d2a22] sm:px-8 sm:py-6">
    <header>
      <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{overview.title}</h1>
      {overview.lead && <p className="mt-2 max-w-3xl text-sm leading-relaxed">{overview.lead}</p>}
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
    {!!overview.positions?.length && <section aria-labelledby="search-positions">
      <h2 id="search-positions" className="mb-2 text-lg font-semibold">Your position in search</h2>
      {overview.localEdge && <p className="mb-2 text-xs">{overview.localEdge}</p>}
      <div className="overflow-x-auto rounded-lg border border-[#dce6d9]">
        <table className="w-full min-w-[35rem] table-fixed text-left text-sm">
          <thead className="bg-[#edf4ea]"><tr>
            {["Search", "Local results", "Google Maps", "Organic search"].map(label =>
              <th scope="col" key={label} className="px-3 py-2">{label}</th>)}
          </tr></thead>
          <tbody>{overview.positions.map(row => <tr key={row.query} className="border-t border-[#dce6d9]">
            <th scope="row" className="px-3 py-1.5 align-top">{row.query}</th>
            <td className="px-3 py-1.5 align-top">{row.local}{row.edge && <p className="text-xs">Just outside the top three</p>}</td>
            <td className="px-3 py-1.5 align-top">{row.maps}</td>
            <td className="px-3 py-1.5 align-top">{row.organic}{row.pageOne && <p className="text-xs">Also on page one: {row.pageOne}</p>}</td>
          </tr>)}</tbody>
        </table>
      </div>
    </section>}
    {!!overview.strengths?.length && <section aria-labelledby="strengths">
      <h2 id="strengths" className="mb-2 text-lg font-semibold">What’s working</h2>
      <ul className="grid gap-2 text-sm sm:grid-cols-2">{overview.strengths.map(strength =>
        <li key={strength} className="rounded-lg bg-[#edf4ea] px-3 py-2">{strength}</li>)}</ul>
    </section>}
    {overview.comparison && <section aria-labelledby="business-comparison">
      <h2 id="business-comparison" className="mb-2 text-lg font-semibold">Business comparison</h2>
      {overview.profileScope && <p className="mb-2 text-xs">{overview.profileScope}</p>}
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
