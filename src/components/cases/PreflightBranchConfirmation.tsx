"use client";

import {useEffect, useRef, useState} from "react";
import {IdentityConfirmationFields, type IdentityFieldValues} from "@/components/report/IdentityConfirmationFields";
import {validPreflightBranchReceipt, type PreflightBranchOption, type PreflightBranchReceipt} from "@/lib/preflight-branch/contracts";

export function PreflightBranchConfirmation({caseId, automatic, branches, lookupReason, receipt, request, onChange, onBusyChange}: {
  caseId: string;
  automatic?: PreflightBranchOption;
  branches: PreflightBranchOption[];
  lookupReason?: "site_map_link_address_only" | null;
  receipt: PreflightBranchReceipt | null;
  request: (path: string, init: RequestInit) => Promise<Response>;
  onChange(receipt: PreflightBranchReceipt | null): void;
  onBusyChange(busy: boolean): void;
}) {
  const [values, setValues] = useState<IdentityFieldValues>({branch: "", mode: "", reason: "", customersCanVisit: false});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState(false);
  const attempt = useRef<string | null>(null);
  const selected = branches.find((item) => item.ref === values.branch);

  const [retry,setRetry]=useState(0);
  const [autoFailure,setAutoFailure]=useState("");
  const token=automatic?.evidence_token, url=automatic?.public_gbp_url;
  useEffect(()=>{
    if(!token) return;
    const controller=new AbortController();
    const timer=setTimeout(async()=>{
      try {
        const response=await request("/api/v2/cases/"+encodeURIComponent(caseId)+"/branch-confirmation",{
          method:"POST",headers:{"Content-Type":"application/json"},signal:controller.signal,
          body:JSON.stringify({automatic:true,evidence_token:token}),
        });
        const value:unknown=await response.json();
        if(controller.signal.aborted)return;
        if(response.status===409){
          setAutoFailure("We couldn’t verify this Google location. Check the location again or continue without customer reviews.");
        } else if(response.ok && validPreflightBranchReceipt(value) && value.source==="automatic" &&
            value.case_id===caseId && value.public_gbp_url===url && Date.parse(value.expires_at)>Date.now()){
          onChange(value);
        } else throw Error();
      } catch {
        if(!controller.signal.aborted)setAutoFailure("The location could not be saved. No credit was used.");
      }
    },0);
    return ()=>{clearTimeout(timer);controller.abort();};
  },[caseId,token,url,request,retry,onChange]);

  const saved = branches.find(b=>b.public_gbp_url===receipt?.public_gbp_url);
  useEffect(()=>{
    if (!receipt) return;
    const remaining=Date.parse(receipt.expires_at)-Date.now();
    if(remaining>2147483647) return;
    const timer=setTimeout(()=>{
      onChange(null);
      setError("The location check expired. Run the free check again to include customer reviews, or start without them.");
    },Math.max(0,remaining));
    return ()=>clearTimeout(timer);
  },[receipt,onChange]);

  async function confirm() {
    if (!selected || busy || !values.reason.trim()) return;
    setBusy(true);
    onBusyChange(true);
    setError("");
    attempt.current ??= crypto.randomUUID();
    try {
      const response = await request("/api/v2/cases/" + encodeURIComponent(caseId) + "/branch-confirmation", {
        method: "POST", headers: {"Content-Type": "application/json"},
        body: JSON.stringify({request_id: attempt.current, evidence_token: selected.evidence_token,
          operating_mode: values.mode || null, customers_can_visit: values.customersCanVisit, reason: values.reason.trim()}),
      });
      const payload: unknown = await response.json();
      if (response.status === 409) {
        setError("The location check expired or the details changed. Run the free check again to include customer reviews, or start without them.");
      } else if (!response.ok || !validPreflightBranchReceipt(payload) || Date.parse(payload.expires_at)<=Date.now() || payload.case_id !== caseId || payload.public_gbp_url !== selected.public_gbp_url) {
        setError("The branch could not be saved. Your choices are still here. Try again or continue without it.");
      } else {
        onChange(payload);
        attempt.current = null;
        setEditing(false);
      }
    } catch {
      setError("The branch could not be saved. Your choices are still here. Try again or continue without it.");
    } finally {
      setBusy(false);
      onBusyChange(false);
    }
  }

  if(automatic)return <section aria-label="Google Business Profile" className="my-4 rounded-xl border p-4">
    {!autoFailure ? <p role="status">Saving the matched Google profile… No credit used.</p> : <>
      <p role="alert">{autoFailure}</p>
      <div className="flex flex-wrap gap-4 text-sm underline">
        <button type="button" onClick={()=>{setAutoFailure("");setRetry(n=>n+1);}}>Retry save</button>
        <button type="button" onClick={()=>{onChange(null);setEditing(true);}}>Check location</button>
        <button type="button" onClick={()=>onChange(null)}>Continue without customer reviews</button>
      </div>
    </>}
  </section>;
  const autoSaved=receipt?.source==="automatic" && !editing;
  const actions = <>
    {!editing && <button type="button" className="mt-3 underline" onClick={() => {
      if(receipt)onChange(null);
      attempt.current=null;
      setEditing(true);
    }}>{receipt ? "Change confirmed branch" : "Choose a branch"}</button>}
    {(receipt || editing) && <button type="button" className="ml-4 mt-3 underline" disabled={busy} onClick={() => {
      onChange(null);
      setEditing(false);
      setError("");
    }}>Continue without customer reviews</button>}
  </>;
  const fallback = lookupReason === "site_map_link_address_only" && <p className="mt-2 text-sm">
    The website’s Maps link pointed to a street address. We searched by business name and website domain for the profile shown here.
  </p>;
  if (autoSaved) return <section aria-label="Google Business Profile" className="mt-3 flex flex-wrap items-baseline gap-x-4 gap-y-1 text-sm">
    <p role="status" className="font-semibold text-[#207046]"><span aria-hidden="true">✓ </span>Matched to this Google profile</p>
    <details className="group open:basis-full">
      <summary className="cursor-pointer list-none underline underline-offset-2">Not this business?</summary>
      <p className="mt-2">{saved?.name}{saved?.address && " · "+saved.address}</p>
      {fallback}
      {actions}
    </details>
  </section>;
  return <section aria-label="Google Business Profile" className="my-4 rounded-2xl border border-[#c8d4ca] bg-[#f4f8f0] p-5 text-[#22382c]">
    {receipt && !editing ? <h2 className="text-lg font-semibold">{saved?.name ?? "Google profile saved"}</h2>
    : <><h2 className="text-lg font-semibold">{branches.length>1?"Choose the right location":"Google Business Profile"}</h2>
    {!error && <p className="mt-2 text-sm">Choose a location to include its Google reviews. You can skip this step.</p>}</>}
    {fallback}
    {receipt && !editing && <p role="status" className="mt-2 text-sm">Branch saved. It will apply only if the report evidence still matches.</p>}
    {editing && selected && !values.mode && <p className="mt-2 text-sm">
      Choose an operating model and confirm that customers can visit before the report can check the address.
    </p>}
    {!!error && <p role="alert" className="mt-3 text-sm">{error}</p>}
    {editing && <>
      <IdentityConfirmationFields branches={branches.map((item) => ({
        ref: item.ref, name: item.name, address: item.address,
        evidence: [item.domain_matched && "Website domain matches", item.phone_matched && "Phone matches"].filter(Boolean).join(" · "),
      }))} values={values} onChange={(next) => {
        attempt.current = null;
        setError("");
        setValues(next);
      }} disabled={busy} optionalMode/>
      <button type="button" className="mt-4 rounded-lg bg-[#294d36] px-4 py-2 font-semibold text-white disabled:opacity-40"
        disabled={busy || !selected || !values.reason.trim()} onClick={() => void confirm()}>{busy ? "Saving…" : "Save branch confirmation"}</button>
    </>}
    {actions}
  </section>;
}
