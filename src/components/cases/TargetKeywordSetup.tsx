'use client';
import {ArrowDown, ArrowUp, X} from 'lucide-react';
import {industryPlan} from '@/lib/target-keywords/industry';
import {useCallback,useEffect,useRef,useState} from 'react';
import {parsePlanningView,type PlanningSettingsView,type PlanningSettingsV2} from '@/lib/planning-settings/contracts';
import {keywordQueriesDigest,keywordSuggestions,parseTargetKeywords,sameKeywordScope,type KeywordDraft,type KeywordScope,type TargetKeyword} from '@/lib/target-keywords/contracts';
import type {PreflightResponse} from '@/lib/preflight-v22';

const iconButton='grid size-9 shrink-0 place-items-center rounded-md text-[#31563e] hover:bg-[#edf4ea] focus-visible:outline-2 disabled:text-[#c8d2c8]';
export function TargetKeywordSetup({industry=false,caseId,scope,preflight,value,onEdit,onConfirm,onBack,onRetryCase,caseMessage,profileUrl}:{
 industry?:boolean;caseId:string|null;scope:KeywordScope;preflight:PreflightResponse;value:KeywordDraft|null;profileUrl:string|null;
 onEdit:(items:TargetKeyword[])=>void;onConfirm:(value:KeywordDraft)=>void;onBack:()=>void;onRetryCase:()=>void;caseMessage:string;
}){
 const [saved,setSaved]=useState<PlanningSettingsView|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const [confirmed,setConfirmed]=useState(false),[loaded,setLoaded]=useState(false);
 const callback=useRef(onEdit);callback.current=onEdit;
 const sequence=useRef(0);
 const current=useRef(value);current.current=value;
 // Service candidates already extracted by the free preflight; no new provider request.
 const phrases=(preflight.target_keyword_suggestions?.items??[])
  .filter(p=>industry||p.source!=='site_service_link')
  .filter(p=>p.source!=='matched_gbp_category'||(p.profile_url!==null&&p.profile_url.replace(/\/$/,'')===profileUrl?.replace(/\/$/,'')))
  .map(p=>({text:p.text,source:{site_service_link:'Service link on the homepage',matched_gbp_category:'Matched GBP category',site_title:'Saved page title service phrase',site_h1:'Saved page H1 service phrase'}[p.source],ref:p.ref}));
 const savedItems=saved?.settings.schema_version==='v22_planning_settings_v2'&&sameKeywordScope(saved.settings.keyword_scope,scope)?saved.settings.target_keywords:[];
 const limit=industry?10:5;
 const range=industry?"3–10":"3–5";
 const plan=industry?industryPlan(scope,[...preflight.service_candidates.map(s=>s.value),...phrases.map(p=>p.text)],
   phrases.filter(p=>p.ref.startsWith('site:line:'))):[];
 const planJSON=JSON.stringify(plan);
 const suggestions=[...plan,...keywordSuggestions(scope,savedItems,phrases)];
 const items=value?.items??[];
 const load=useCallback(async(replace=false)=>{
  if(!caseId)return;const version=++sequence.current;setBusy(true);setError('');setLoaded(false);
  try{
   const response=await fetch(`/api/v2/cases/${caseId}/planning-settings`,{cache:'no-store'});
   const view=parsePlanningView(await response.json(),caseId);if(!response.ok||!view)throw Error('Saved keyword settings could not be loaded. Retry loading before continuing.');
   if(version!==sequence.current)return;setSaved(view);setLoaded(true);
   const prior=view.settings.schema_version==='v22_planning_settings_v2'&&sameKeywordScope(view.settings.keyword_scope,scope)?view.settings.target_keywords:[];
   if(replace||!current.current?.items.length){
    const options:ReturnType<typeof industryPlan>=JSON.parse(planJSON);
    const proposed=(options.length?options:keywordSuggestions(scope,prior).slice(0,prior.length||3)).map(s=>({query:s.query,origin:'system_accepted' as const,suggestion_refs:[s.ref]}));
    callback.current(proposed);
   }
  }catch(e){if(version===sequence.current)setError(e instanceof Error?e.message:'Saved keyword settings could not be loaded. Retry loading before continuing.');}
  finally{if(version===sequence.current)setBusy(false);}
 },[caseId,scope,planJSON]);
 useEffect(()=>{void load();return()=>{sequence.current++;};},[load]);
 function move(index:number, direction:-1|1){
  const next=[...items], target=index+direction;
  [next[index],next[target]]=[next[target],next[index]];
  edit(next);
 }
 function edit(next:TargetKeyword[]){setConfirmed(false);setError('');onEdit(next);}
 async function save(){
  if(busy||!saved||!loaded||!caseId)return;
  const keywords=parseTargetKeywords(items,limit);
  if(!keywords||!confirmed){setError('Confirm '+range+' distinct, nonblank keywords, each no longer than 300 characters.');return;}
  const version=sequence.current;setBusy(true);setError('');
  try{
   const base=saved.settings;
   const settings:PlanningSettingsV2={schema_version:'v22_planning_settings_v2',priority:base.priority,target_pages:base.target_pages,execution_conditions:base.execution_conditions,
    target_keywords:keywords,keyword_scope:scope,keyword_confirmation:null};
   const response=await fetch(`/api/v2/cases/${caseId}/planning-settings`,{method:'PUT',headers:{'content-type':'application/json'},body:JSON.stringify({expectedRevision:saved.revision,settings})});
   const payload=await response.json();
   if(!response.ok)throw Error(response.status===409?'Saved settings changed in another page. Reload saved settings, compare your edits and confirm again.':payload?.error?.message||'Target keywords could not be saved. Retry confirmation; your edits are kept.');
   const view=parsePlanningView(payload,caseId);
   if(!view||view.settings.schema_version!=='v22_planning_settings_v2'||!view.settings.keyword_confirmation||!sameKeywordScope(view.settings.keyword_scope,scope)
    ||JSON.stringify(view.settings.target_keywords.map(k=>[k.query,k.origin,k.suggestion_refs]))!==JSON.stringify(keywords.map(k=>[k.query,k.origin,k.suggestion_refs])))throw Error('The keyword save could not be confirmed. Retry confirmation; your edits are kept.');
   const queries=keywords.map(k=>k.query),digest=await keywordQueriesDigest(queries);
   if(version!==sequence.current)return;
   onConfirm({items:keywords,case_id:caseId,binding:{schema_version:'v22_target_keyword_binding_v1',queries,queries_digest:digest,planning_revision:view.revision}});
  }catch(e){setError(e instanceof Error?e.message:'Target keywords could not be saved. Retry confirmation; your edits are kept.');}
  finally{setBusy(false);}
 }
 return <section aria-label="Target keyword setup" className="space-y-6">
  <div><p className="text-xs font-bold text-[#718218]">02 / Confirm the business and target keywords</p><h1 className="mt-3 text-3xl font-semibold">Target keywords ({range})</h1>
   <p className="mt-3 text-sm">{scope.primary_service} · {scope.target_market.display_name}</p>
   <p className="mt-2 text-sm text-[#52685b]">Edit each search term and use the arrows to set the order. Suggestions are not rankings or search volumes. Saving is free.</p></div>
  {!caseId?<div><p role="status">{caseMessage}</p><button type="button" onClick={onRetryCase} className="min-h-11 underline">Retry saving Case</button></div>:null}
  {caseId&&busy&&!saved?<p role="status">Loading saved keyword settings…</p>:null}
  <fieldset disabled={!caseId||!loaded||busy} className="space-y-3">
   <legend className="sr-only">Ordered target keywords</legend>
   {items.some(i=>i.suggestion_refs.some(ref=>ref.startsWith('saved:'))) &&
    <p className="text-sm text-[#536458]">Saved SEO keyword list · confirm the order again for this report.</p>}
   {industry && !plan.length && <p>General profile · check the market and replace broad terms with your services.</p>}
   <div className="divide-y divide-[#e2e9e2] overflow-hidden rounded-xl border border-[#d7e4d2] bg-white">
    {items.map((item,index)=>{
      const planned=plan.find(s=>s.query===item.query);
      const verify=planned?.source.includes('verify you offer this');
      return <div key={index} className="flex items-center gap-1 px-2 py-1 sm:gap-2 sm:px-3">
       {planned && <input type="checkbox" className="size-4 shrink-0 accent-[#26432e]" checked
         aria-label={item.query} onChange={()=>edit(items.filter((_,i)=>i!==index))}/>}
       <div className="flex min-w-0 flex-1 flex-col sm:flex-row sm:items-center">
        <input aria-label={`Target keyword ${index+1}`} className="min-h-9 min-w-0 flex-1 rounded-md border border-transparent px-2 text-sm hover:border-[#ccd9ce] focus:border-[#477154] focus:outline-none"
          value={item.query} onChange={e=>edit(items.map((k,i)=>i===index?{query:e.target.value,origin:'seo',suggestion_refs:[]}:k))}/>
        {verify && <span className="shrink-0 px-2 text-xs text-[#855904]">Verify you offer this</span>}
       </div>
       <button type="button" className={iconButton} disabled={index===0} aria-label={`Move keyword ${index+1} up`} onClick={()=>move(index,-1)}><ArrowUp size={16}/></button>
       <button type="button" className={iconButton} disabled={index===items.length-1} aria-label={`Move keyword ${index+1} down`} onClick={()=>move(index,1)}><ArrowDown size={16}/></button>
       {!planned && <button type="button" className={iconButton} aria-label={`Remove keyword ${index+1}`} onClick={()=>edit(items.filter((_,i)=>i!==index))}><X size={16}/></button>}
      </div>;
    })}
    {plan.filter(s=>!items.some(i=>i.query===s.query)).map(s=>
      <label key={s.ref} className="flex min-h-11 items-center gap-3 bg-[#f7faf7] px-3 text-sm text-[#536458]">
       <input type="checkbox" className="size-4 accent-[#26432e]" checked={false} disabled={items.length>=limit}
         onChange={()=>edit([...items,{query:s.query,origin:'system_accepted',suggestion_refs:[s.ref]}])}/>{s.query}
      </label>)}
   </div>
   <button type="button" disabled={items.length>=limit} onClick={()=>edit([...items,{query:'',origin:'seo',suggestion_refs:[]}])} className="min-h-11 underline">Add target keyword</button>
   <details className="rounded-xl bg-[#edf3e8] p-4"><summary>More suggestions</summary><ul className="mt-3 space-y-3">{suggestions.filter(s=>!plan.includes(s)&&!items.some(i=>i.query===s.query)).map(s=><li key={s.ref} className="text-sm"><span>{s.query} · {s.source}</span> <button type="button" disabled={items.length>=limit} className="underline" onClick={()=>edit([...items,{query:s.query,origin:'system_accepted',suggestion_refs:[s.ref]}])}>Add suggestion</button></li>)}</ul></details>
   <label className="flex gap-3 text-sm"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>I confirm these exact target keywords and their order.</label>
   <button type="button" disabled={!confirmed||!parseTargetKeywords(items,limit)} onClick={()=>void save()} className="min-h-11 rounded-lg bg-[#26432e] px-5 text-sm font-semibold text-white disabled:opacity-50">{busy?'Saving target keywords…':'Confirm target keywords & continue'}</button>
  </fieldset>
  {(!parseTargetKeywords(items,limit)&&loaded)?<p role="status" className="text-sm">Use {range} distinct, nonblank keywords, each no longer than 300 characters.</p>:null}
  {error?<div><p role="alert">{error}</p><button type="button" disabled={busy} onClick={()=>void load(false)} className="min-h-11 underline">Reload saved settings · keep my keyword edits</button>{loaded&&confirmed?<button type="button" disabled={busy} onClick={()=>void save()} className="ml-4 min-h-11 underline">Retry keyword confirmation</button>:null}</div>:null}
  <button type="button" disabled={busy} onClick={onBack} className="min-h-11 underline">Edit business scope</button>
 </section>;
}
