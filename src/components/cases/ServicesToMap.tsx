"use client";

import { MapPin, X } from "lucide-react";
import { useId, useRef } from "react";
import { gridErrors, serviceNames, type GridEdits, type GridMarket, type GridService } from "@/lib/local-rank-grid/services";

type Props = {
  market: GridMarket;
  rows: GridService[];
  edits?: GridEdits;
  onEdit: (edits: GridEdits) => void;
  disabled?: boolean;
};

export function ServicesToMap({ market, rows, edits = {}, onEdit, disabled }: Props) {
  const id = useId();
  const errors = gridErrors(rows, market);
  const root = useRef<HTMLFieldSetElement>(null);
  const removed = Object.values(edits).some((value) => value === null);
  if (!rows.length && !removed) return null;

  function remove(line: string, index: number) {
    onEdit({ ...edits, [line]: null });
    requestAnimationFrame(() => {
      const inputs = root.current?.querySelectorAll("input");
      (inputs?.[index] ?? inputs?.[0] ?? root.current?.querySelector("button"))?.focus();
    });
  }

  return (
    <fieldset ref={root} disabled={disabled} className="mt-5 min-w-0 border-t border-[#dce5da] pt-4" aria-labelledby={id}>
      <div className="flex flex-wrap items-center justify-between gap-x-3">
        <h3 id={id} className="flex items-center gap-2 text-base font-semibold text-[#1d382a]">
          <MapPin aria-hidden="true" size={18} className="text-[#477758]" />Services to map
        </h3>
        {removed && <button type="button" className="min-h-11 text-xs font-semibold text-[#315d43] underline underline-offset-4"
          onClick={() => onEdit(Object.fromEntries(Object.entries(edits).filter(([, value]) => value !== null)))}>
          Restore removed services
        </button>}
      </div>
      <p className="mt-1 text-sm leading-6 text-[#52685b]">We'll check where this business ranks across its area for up to two services.</p>
      <div className="mt-3 space-y-3">
        {rows.map((row, i) => {
          const line = row.business_line_id;
          const label = serviceNames[line as keyof GridEdits];
          const field = id + "-" + line;
          return (
            <div key={line} className="grid min-w-0 grid-cols-[minmax(0,1fr)_44px] items-center gap-x-2 gap-y-1 sm:grid-cols-[9.5rem_minmax(0,1fr)_44px]">
              <label htmlFor={field} className="col-span-2 text-sm font-medium text-[#263d2f] sm:col-span-1">{label}</label>
              <input id={field} maxLength={200} value={row.query} autoComplete="off" aria-invalid={!!errors[i]}
                aria-describedby={errors[i] ? field + "-error" : undefined}
                onChange={(e) => onEdit({ ...edits, [line]: e.target.value })}
                className="min-h-11 min-w-0 rounded-xl border border-[#c7d7c8] bg-[#fbfcfa] px-3 text-[16px] text-[#17291d] outline-none focus:border-[#407258] focus:ring-2 focus:ring-[#407258]/30 aria-invalid:border-[#aa412b] sm:text-sm" />
              <button type="button" aria-label={"Remove " + label + " from the map"} onClick={() => remove(line, i)}
                className="grid size-11 place-items-center rounded-xl text-[#486152] hover:bg-[#edf4e9] focus-visible:outline-2 focus-visible:outline-[#407258]">
                <X size={18} aria-hidden="true" />
              </button>
              {errors[i] && <p role="alert" id={field + "-error"} className="col-span-2 text-xs leading-5 text-[#952f1c] sm:col-start-2">{errors[i]}</p>}
            </div>
          );
        })}
        {!rows.length && <p role="status" className="text-sm text-[#52685b]">No services selected. You can continue without the map check.</p>}
      </div>
    </fieldset>
  );
}
