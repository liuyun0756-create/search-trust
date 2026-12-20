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
          setAutoFailure("The saved evidence expired or conflicts with an existing choice. Check the location before starting.");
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
      setError("This branch confirmation expired. Run a new free check or continue without customer reviews.");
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
        setError("Saved preflight evidence has expired or changed. Run a new preflight check to confirm again, or start without branch confirmation.");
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

  if(automatic)return <section aria-label="Confirm GBP branch" className="my-4 rounded-xl border p-4">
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
  return <section aria-label="Confirm GBP branch" className="my-4 rounded-2xl border border-[#c8d4ca] bg-[#f4f8f0] p-5 text-[#22382c]">
    {autoSaved ? <>
      <h2 role="status" className="text-lg font-semibold">Google profile saved automatically · CID + website domain</h2>
      <p className="mt-2 text-sm">{saved?.name} {saved?.address && " · "+saved.address}</p>
      <p className="text-sm">We’ll check the location again before collecting customer reviews. No visit or operating model was confirmed.</p>
    </> : <><h2 className="text-lg font-semibold">{branches.length>1?"Choose the right location":"Confirm GBP branch"} <span className="text-sm font-normal">(optional)</span></h2>
    <p className="mt-2 text-sm">Use saved preflight evidence to confirm the profile for this report. This step uses no credit.</p></>}
    {lookupReason === "site_map_link_address_only" && <p className="mt-2 text-sm">
      The website’s Maps link pointed to a street address. We searched by business name and website domain for the profile shown here.
    </p>}
    {receipt && !editing && !autoSaved && <p role="status" className="mt-2 text-sm">Branch saved. It will apply only if the report evidence still matches.</p>}
    {receipt && !editing && <p className="text-sm">Revision {receipt.revision} · {saved?.name ?? "Saved profile"} · Valid until {new Date(receipt.expires_at).toLocaleString()}</p>}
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
    {!editing && <button type="button" className="mt-3 underline" onClick={() => { if(receipt)onChange(null); attempt.current=null; setEditing(true); }}>
      {receipt ? "Change confirmed branch" : "Choose a branch"}
    </button>}
    {(receipt || editing) && <button type="button" className="ml-4 mt-3 underline" disabled={busy} onClick={() => {
      onChange(null);
      setEditing(false);
      setError("");
    }}>Continue without customer reviews</button>}
  </section>;
}
