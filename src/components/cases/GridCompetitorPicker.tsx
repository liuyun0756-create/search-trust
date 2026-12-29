"use client";

import { Check, Droplets, Wind } from "lucide-react";
import { useId } from "react";
import type { GridRivals, ServiceRivals } from "@/lib/local-rank-grid/rivals";

const reasons = (customer: string) => ({
  insufficient_qualified_points: "We need at least 6 usable points to choose a rival.",
  no_rival_ahead_at_three_points: `No eligible business ranked ahead of ${customer} at 3 or more points.`,
  unsupported_business_line: "We couldn't match local business categories to this service.",
  customer_reviews_unavailable: `The review count wasn't available for ${customer}, so we couldn't choose a closer target.`,
  no_eligible_closer_target: "No other rival met both the ranking and review requirements.",
});

function ServiceResult({ line, customer }: { line: ServiceRivals; customer: string }) {
  const messages = reasons(customer);
  const { main_rival: main, closer_target: closer, qualified_points: total } = line;
  const Icon = line.business_line_id === "plumbing" ? Droplets : Wind;
  const title = line.query.charAt(0).toUpperCase() + line.query.slice(1);
  return (
    <article className="min-w-0 rounded-2xl border border-[#cfded1] bg-white p-5 text-sm leading-6 text-[#415448] [overflow-wrap:anywhere]">
      <h3 className="flex items-center gap-2 text-base font-semibold leading-6 tracking-tight text-[#183926]">
        <Icon size={19} aria-hidden="true" className="shrink-0 text-[#467058]" />
        <span>{title}: {total ? "top 10 at " + line.top_10_points + " of " + total + " points" : "no usable points"}</span>
      </h3>
      {total > 0 && <div aria-hidden="true" className="mb-4 mt-3 flex gap-1">
        {Array.from({ length: total }, (_, i) => <span key={i} className={"h-1.5 flex-1 rounded-sm " + (i < line.top_10_points ? "bg-[#518360]" : "bg-[#e0ebe1]")} />)}
      </div>}
      {main ? (
        <p><strong className="text-[#192f20]">Main rival:</strong> {main.name}{/[.!?]$/.test(main.name) ? "" : "."} Ahead of {customer} at {main.ahead_points} of {total} points.</p>
      ) : <p className="mt-3">{messages[line.no_main_reason!]}</p>}
      {closer ? (
        <p className="mt-2"><strong className="text-[#192f20]">Closer target:</strong> {closer.name}{/[.!?]$/.test(closer.name) ? "" : "."} {closer.review_count?.toLocaleString("en-US")} reviews, ahead of {customer} at {closer.ahead_points} of {total} points.</p>
      ) : main && <p className="mt-2">{messages[line.no_closer_reason!]}</p>}
    </article>
  );
}

export function GridCompetitorPicker({ rivals, customer = "the confirmed business", candidates, selected, onChange, disabled = false }: {
  customer?: string;
  rivals: GridRivals;
  candidates: { id: string; name: string; website: string; reason: string }[];
  selected: string[];
  onChange: (ids: string[]) => void;
  disabled?: boolean;
}) {
  const id = useId();
  const recommended = rivals.recommended.length;
  return (
    <section className="space-y-5" aria-label="Local competitors">
      <div className={rivals.businesses.length === 2 ? "grid min-w-0 gap-4 xl:grid-cols-2" : ""}>
        {rivals.businesses.map((line) => <ServiceResult key={line.business_line_id} line={line} customer={customer} />)}
      </div>
      {candidates.length > 0 ? (
        <fieldset disabled={disabled} className="min-w-0 rounded-2xl border border-[#dce5da] bg-white px-4 pb-3 pt-5 sm:px-6">
          <legend className="sr-only">Competitors to research</legend>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-semibold text-[#172a1e]">Competitors to research</h2>
            <span role="status" className="text-sm font-semibold text-[#325c43]">{selected.length} of 3 selected</span>
          </div>
          <p className="mb-4 mt-1 text-sm leading-6 text-[#52685b]">Choose up to three businesses. Uncheck a selection to make room for another.</p>
          {candidates.map((candidate, index) => {
            const checked = selected.includes(candidate.id);
            const full = !checked && selected.length >= 3;
            const origin = index < recommended ? rivals.recommended[index] : rivals.alternates[index - recommended];
            return (
              <div key={candidate.id}>
                {index === recommended && <h3 className="mb-1 mt-5 border-t border-[#dce5da] pt-4 text-sm font-semibold text-[#344e3d]">Alternates</h3>}
                <label className={"my-1.5 grid min-w-0 grid-cols-[22px_minmax(0,1fr)] items-start gap-x-3 gap-y-1 rounded-xl px-3 py-3.5 focus-within:ring-2 focus-within:ring-[#3e7350] md:grid-cols-[22px_minmax(0,1fr)_minmax(0,1fr)] " +
                  (checked ? "cursor-pointer bg-[#edf5eb]" : full ? "cursor-not-allowed" : "cursor-pointer hover:bg-[#f4f8f3]")}>
                  <input type="checkbox" checked={checked} disabled={full} className="sr-only" aria-label={candidate.name}
                    aria-describedby={id + "-why-" + index}
                    onChange={() => onChange(checked ? selected.filter((id) => id !== candidate.id) : [...selected, candidate.id])} />
                  <span aria-hidden="true" className={"mt-0.5 grid size-5 place-items-center rounded-md border " +
                    (checked ? "border-[#285238] bg-[#285238] text-white" : "border-[#99afa2] bg-white")}>
                    {checked && <Check size={14} strokeWidth={3} />}
                  </span>
                  <span className="min-w-0 [overflow-wrap:anywhere]">
                    <span className="block text-sm font-semibold leading-6 text-[#1d3425]">{candidate.name}</span>
                    <span className="text-xs leading-5 text-[#52685b]">{new URL(candidate.website).hostname.replace(/^www\./, "")}</span>
                  </span>
                  <span id={id + "-why-" + index} className="col-start-2 text-[13px] leading-5 text-[#455e4c] [overflow-wrap:anywhere] md:col-start-3">
                    {origin.source === "panel_order" && <strong className="block text-xs font-semibold text-[#765110]">Market panel · not from the grid</strong>}
                    {origin.source === "panel_order"
                      ? candidate.reason.replace(/^From the market panel, not the grid\. /, "")
                      // Older grid drafts retain the original digest-bound reason. Change only its display.
                      : candidate.reason.replace(/^Ahead of you at /, () => `Ahead of ${customer} at `)}
                  </span>
                </label>
              </div>
            );
          })}
        </fieldset>
      ) : <p role="status">No eligible business had a website we could research. Review your service and market.</p>}
    </section>
  );
}
