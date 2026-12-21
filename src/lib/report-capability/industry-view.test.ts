import {expect,it} from 'vitest';
import fixture from './fixtures/version-matrix/v26.json';
import {validateCapabilityReport} from './validate';
import {pageAction,serviceEvidence} from "./service-page";
import {industryIssues,industryRows} from './industry-view';
import {presentationSources} from './presentation/sources';
import {initialCapabilityRevision} from './revision';
import {blank,original,publish} from './presentation/model';
import {identityStatusRows} from '../identity-review/view';
import {customerOverview} from './customer-overview';
import {hoursDifference} from './industry-hours';

it('keeps organic peers off the local panel; maps alone cannot trigger a Local Pack gap',()=>{
 const check=validateCapabilityReport(fixture.report);
 if(!check.ok)throw Error('Invalid v26 fixture');
 const report=structuredClone(check.report), n=report.customer_narrative!;
 const row=n.search_rows[0];
 n.search_rows=[row];row.query='HVAC repair Austin';row.maps.position=4;
 row.organic.status='not_detected';row.organic.position=null;row.page_one_peers=['Example HVAC (#2)'];
 row.local_pack.status='not_checked';row.local_pack.position=null;
 n.industry!.local_leads=[];
 const issues=industryIssues(report,[]);
 expect(issues.find(i=>i.family==='organic_gap')?.issue.problem).toContain('Example HVAC (#2)');
 expect(issues.some(i=>i.family==='local_edge')).toBe(false);
 expect(JSON.stringify(industryRows(report))).not.toContain('Example HVAC');
 row.local_pack.status='observed';row.local_pack.position=4;
 expect(industryIssues(report,[]).some(i=>i.family==='local_edge')).toBe(true);
});
it('leaves service labels out of the white-label frozen document',()=>{
 const result=validateCapabilityReport(fixture.report);if(!result.ok)throw Error('Invalid fixture');
 const r=result.report, s=presentationSources(r,initialCapabilityRevision(r));
 const published=publish(s,{brand:blank,edits:s.map(original)});
 expect(published.blocks.every(b=>!('service' in b))).toBe(true);
 expect(r.schema_version).toBe('2.2.20');
});
it('names a website-less Maps winner without placing it in the comparison table',()=>{
 const result=validateCapabilityReport(fixture.report);if(!result.ok)throw Error('Invalid fixture');
 const r=structuredClone(result.report), n=r.customer_narrative!, row=n.search_rows[0];
 n.search_rows=[row];row.local_pack.status='not_checked';row.local_pack.position=null;
 row.maps.status='observed';row.maps.position=2;
 n.industry!.local_leads=[];
 n.industry!.map_observations=[{query:row.query,cid:'123',position:1,customer:2,display_name:'Example Plumbing',evidence_ref:'example'}];
 expect( industryIssues(r,[]).find(c=>c.family==='local_edge')?.issue.problem).toContain('Example Plumbing was #1 and you were #2 on Google Maps');
 expect(JSON.stringify(industryRows(r))).not.toContain('Example Plumbing');
});


function sample() {
 const result=validateCapabilityReport(fixture.report);
 if(!result.ok) throw Error('Invalid fixture');
 return structuredClone(result.report);
}

it('labels the default rather than inventing manual confirmation',()=>{
 expect(identityStatusRows(undefined,undefined,true).map(s=>s.value))
  .toEqual(['No saved match','Service area · industry default','Not applicable']);
 expect(identityStatusRows().map(s=>s.value))
  .toEqual(['No saved match','Unknown','Unconfirmed']);
});

it('names a review lead only when backed by a top three Maps result and a comparison',()=>{
 const r=sample(), n=r.customer_narrative!, row=n.search_rows[0];
 n.search_rows=[row];
 row.maps.status='observed';row.maps.position=2;
 n.customer_profile.review_count!.value=470;n.review_lead_over=373;
 const view=customerOverview(r,[]);
 expect(view.title).toContain('You lead the comparison in Google reviews');
 expect(JSON.stringify(view)).toContain('470 versus 373');
 expect(JSON.stringify(view)).toContain('#2 on Google Maps');
 row.maps.position=4;
 expect(customerOverview(r,[]).title).not.toContain('You lead');
 row.maps.position=2;n.review_lead_over=null;
 expect(customerOverview(r,[]).title).not.toContain('You lead');
});

it('uses complete schedules from the same hours check; refuses missing evidence',()=>{
 const r=sample(), days=['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'];
 r.contact_checks=[{...r.contact_checks![0]!,field:'opening_hours',status:'confirmed',result:'mismatch',
  not_checked_reason:null,evidence_ids:['web','google']}];
 r.evidence=[
  {...r.evidence[0],id:'web',source_kind:'site',value:JSON.stringify({'@type':'OpeningHoursSpecification',dayOfWeek:days,opens:'00:00',closes:'23:59'})},
  {...r.evidence[0],id:'google',source_kind:'public_gbp',value:days.map((d,i)=>d+': '+(i<5?'7 AM–7 PM':'Closed')).join('\n')},
 ];
 expect(industryIssues(r,[])[0].issue.problem).toBe('Your website lists 24/7, but your Google profile shows 7 AM–7 PM on weekdays and closed on weekends.');
 r.contact_checks![0]!.evidence_ids=['web'];
 expect(hoursDifference(r)).toBeNull();
});

it('uses a checked service gap, not unrelated competitor categories or unknown positions',()=>{
 const r=sample(),n=r.customer_narrative!,row=n.search_rows[0];
 n.industry!.extra_categories=[[],['Air conditioning contractor'],['Air conditioning contractor'],[]];
 const own=r.gbp_comparison!.rows[0].metrics.categories;
 own.status='observed';own.value=['Plumber'];
 n.search_rows=[row];
 for(const channel of [row.maps,row.local_pack,row.organic]){
  channel.position=null;channel.status='not_detected';
 }
 const families=()=>industryIssues(r,[]).map(i=>i.family);
 expect(families()).not.toContain('category_gap');
 expect(families()).toContain('service_gap');
 row.maps.status='not_checked';
 expect(families()).not.toContain('service_gap');
});

it('presents a confirmed phone difference as a call routing check, not an identity conflict',()=>{
 const r=sample();
 r.contact_checks=[{...r.contact_checks![0]!,field:'phone',status:'confirmed',result:'mismatch',
  not_checked_reason:null,evidence_ids:['tel','gbp']}];
 r.evidence=[
  {...r.evidence[0],id:'tel',source_kind:'site',value:'559-601-0833'},
  {...r.evidence[0],id:'gbp',source_kind:'public_gbp',value:'(559) 292-4919'},
 ];
 const card=industryIssues(r,[]).find(i=>i.family==='phone_review')!.issue;
 expect(card.problem).toContain('559-601-0833');
 expect(card.problem).toContain('(559) 292-4919');
 expect(card.importance).toContain('may be a tracking number');
 expect(card.remedy).toContain('Call both numbers');
});

it('keeps the Allbritten observation scoped to the dial links in the saved sample',()=>{
 const r=sample();
 r.contact_checks=[{...r.contact_checks![0]!,field:'phone',status:'not_checked',result:'none',
  not_checked_reason:'site_content_not_checked',evidence_ids:[]}];
 r.limitations=['Phone check: call links on 43 sampled pages dial +15596010833; Google lists +15592924919. One may be a tracking number. Verify that both reach your business.'];
 const card=()=>industryIssues(r,[]).find(i=>i.family==='phone_review');
 expect(card()?.issue.problem).toContain('43 sampled pages');
 r.input_manifest.branch_receipt_source="none";
 const n=r.customer_narrative!, row=n.search_rows[0];
 n.search_rows=[row];row.query="HVAC contractor Fresno";
 row.maps={...row.maps,status:"observed",position:1};
 expect(card()?.issue.importance).toContain('#1 on Google Maps for “HVAC contractor Fresno”');
 row.maps.status="not_checked";
 expect(card()?.issue.importance).not.toContain('#1');
 r.limitations[0]+=' Extra arbitrary text.';
 expect(card()).toBeUndefined();
 r.limitations=['No applicable observation.'];
 expect(card()).toBeUndefined();
});

it('fills vacant slots with distinct, largest matched Maps gaps and names the work',()=>{
 const r=sample(), n=r.customer_narrative!, industry=n.industry!;
 r.input_manifest.branch_receipt_source="none";
 const names=r.gbp_comparison!.rows;
 const terms=["drain cleaning Fresno","repiping Fresno","water heater repair Fresno","Plumber Fresno"];
 n.search_rows=terms.map((query,i)=>{
   const row=structuredClone(n.search_rows[0]);
   row.query=query;
   row.maps={...row.maps,position:[2,7,10,8][i],status:"observed"};
   row.local_pack={...row.local_pack,position:2,status:"observed"};
   row.organic={...row.organic,position:i===2?null:3,status:i===2?"not_detected":"observed"};
   return row;
 });
 industry.local_leads=[0,1,2,3,1].map((i,j)=>({
   query:terms[i],channel:"maps",peer_index:1,position:[1,1,4,2,5][j],
   customer:n.search_rows[i].maps.position!,evidence_ref:"saved-position",
 }));
 const cards=industryIssues(r,[]);
 expect(cards.map(c=>c.issue.title)).toEqual([
   expect.stringContaining(terms[2]),expect.stringContaining(terms[1]),expect.stringContaining(terms[3]),
 ]);
 expect(new Set(cards.map(c=>c.family)).size).toBe(3);
 for (const c of cards) {
   expect(c.nextStep).not.toMatch(/^Check /);
   expect(c.nextStep).toContain(names[1]!.name);
   expect(c.nextStep).toMatch(/#\d+ on Google Maps; you ranked #\d+\./);
 }
 industry.local_leads=industry.local_leads.slice(1,2);
 expect(industryIssues(r,[]).filter(c=>c.issue.title.includes(terms[1]))).toHaveLength(1);
});

it('explains the two channels and only contrasts a named zero-reply sample, not missing data',()=>{
 const r=sample(), n=r.customer_narrative!;
 r.input_manifest.branch_receipt_source="none";
 n.industry!.replies=["30/30","0/30"];
 const view=()=>customerOverview(r,[]);
 expect(view().localEdge).toContain("Ad slots and unidentified entries are excluded");
 expect(view().localEdge).toContain("Google Maps is a separate search");
 expect(view().strengths?.join(" ")).toContain(r.gbp_comparison!.rows[1]!.name+" had 0/30");
 n.industry!.replies=["30/30",null];
 expect(view().strengths?.join(" ")).not.toContain("in its sample");
 delete r.input_manifest.branch_receipt_source;
 expect(view().localEdge??"").not.toContain("separate search");
});

it('references only a unique saved service title on the bound customer site', () => {
 const r=sample();
 const site=r.input_manifest.snapshots.find(s=>s.source_kind==="site")!;
 const saved = (path:string,quote:string) => ({
   location:"title" as const,path:"/payload/selected_pages/4/deep_snapshot/title",
   url:"https://example.test/"+path, quote, snapshot_id:site.snapshot_id,sampled_at:site.fetched_at,
 });
 const heater=saved("water-heaters-fresno","Water Heater Repair & Replacement Fresno | Plumbing");
 const pipes=saved("repipes-fresno","Whole House Repipe & Slab Leak Repair Fresno");
 r.local_entity_coverage={archive_headings_only:false,complete:false,evidence:[heater,pipes],
   reason:"saved_positive",status:"present",target_city:"Fresno"};
 expect(pageAction(r,"water heater repair Fresno")).toContain(heater.url);
 expect(pageAction(r,"repiping Fresno")).toContain(pipes.url);
 expect(pageAction(r,"drain cleaning Fresno")).toContain("create a dedicated page if missing");
 for (const change of [{snapshot_id:"wrong"},{url:"https://other.test/repipes-fresno"},
   {url:pipes.url+"?author=a"},{url:"https://example.test/blog/repipes-fresno"}]) {
   r.local_entity_coverage.evidence=[{...pipes,...change}];
   expect(pageAction(r,"repiping Fresno")).not.toContain("https:");
 }
});

it("Allbritten: prefers the linked plumbing repair service, never a hiring page or article",()=>{
 const r=sample();
 const site=r.input_manifest.snapshots.find(s=>s.source_kind==="site")!;
 const base="https://allbritten.com/";
 r.input_manifest.business.site_url=base;
 const path="plumbing-repair/";
 const row={location:"title" as const,path:"/payload/selected_pages/1/deep_snapshot/title",quote:"Plumber Fresno | Allbritten",snapshot_id:site.snapshot_id,sampled_at:site.fetched_at};
 for(const slug of ["career/plumber","careers/plumber","jobs/plumber","employment/plumber","blog/plumber","news/plumber","plumber-jobs"]){
   r.local_entity_coverage={archive_headings_only:false,complete:false,evidence:[{...row,url:base+slug}],reason:"saved_positive",status:"present",target_city:"Fresno"};
   expect(pageAction(r,"Plumber Fresno")).not.toContain("https:");
 }
 const home={url:base,page_type:"home",status_code:200,internal_links:[base+"plumbing/",base+path,base+"career/plumber","https://other.test/plumbing-repair/"]};
 expect(pageAction(r,"Plumber Fresno",serviceEvidence([home]))).toContain(base+path);
 const hvac=serviceEvidence([{...home,internal_links:[base+"heating/",base+"air-conditioning/"]}]);
 expect(pageAction(r,"HVAC contractor near me",hvac)).toContain(base+"heating/ and "+base+"air-conditioning/");
 for(const h1 of ["Plumbing Jobs","Careers at Allbritten"]){
   const data=serviceEvidence([home,{url:base+path,h1,status_code:200}]);
   expect(pageAction(r,"plumbing repair Fresno",data)).not.toContain("https:");
 }
});

it("names the largest matched Maps gap and never infers ranks from missing positions",()=>{
 const r=sample(),n=r.customer_narrative!,row=n.search_rows[0];
 r.input_manifest.branch_receipt_source="none";
 row.query="Plumber Fresno";row.maps={...row.maps,status:"observed",position:4};
 n.industry!.local_leads=[{query:row.query,customer:4,position:1,peer_index:1,channel:"maps",evidence_ref:"saved"}];
 expect(customerOverview(r,[]).lead).toContain('“Plumber Fresno”, 3 places behind '+r.gbp_comparison!.rows[1]!.name+' (#1)');
 row.maps.status="not_checked";
 expect(customerOverview(r,[]).lead??"").not.toContain("3 places behind");
});

it("Rod's: pairs a verified local sweep with a named Maps gap, never fills in missing ranks",()=>{
 const r=sample(),n=r.customer_narrative!;
 r.input_manifest.branch_receipt_source="automatic";
 n.review_lead_over=null;
 n.search_rows=["repiping","Plumber","drain cleaning","water heater repair","plumbing repair","emergency plumber"].map((term,i)=>{
   const row=structuredClone(n.search_rows[0]);
   row.query=term+" Fresno";
   row.local_pack={...row.local_pack,status:"observed",position:1};
   row.maps={...row.maps,status:"observed",position:i===0?7:1};
   return row;
 });
 n.industry!.local_leads=[{query:"repiping Fresno",customer:7,position:1,peer_index:1,channel:"maps",evidence_ref:"saved"}];
 const lead=()=>customerOverview(r,[]).lead??"";
 expect(lead()).toBe("You were #1 in the local results for all 6 sampled searches, but you ranked #7 on Google Maps for “repiping Fresno”, 6 places behind "+r.gbp_comparison!.rows[1]!.name+" (#1).");
 n.search_rows[2].local_pack.status="not_checked";
 expect(lead()).not.toContain("all 6");
 n.search_rows[2].local_pack={...n.search_rows[2].local_pack,status:"observed",position:2};
 expect(lead()).not.toContain("all 6");
});

it("keeps three search findings but commissions one HVAC page and one electrical page",()=>{
 const r=sample(), n=r.customer_narrative!, industry=n.industry!;
 const revision=initialCapabilityRevision(r);
 r.input_manifest.branch_receipt_source="automatic";
 const base=new URL(r.input_manifest.business.site_url).origin;
 const site=serviceEvidence([{page_type:"home",url:base+"/",status_code:200,internal_links:[base+"/hvac",base+"/electrical"]},
   ...["/electrical","/hvac"].map(path=>({url:base+path,error_code:"page_timeout"}))]);
 const queries=["HVAC contractor near me","HVAC contractor Omaha","electrical services Omaha"];
 n.search_rows=queries.map((query,i)=>{
  const row=structuredClone(n.search_rows[0]);
  row.query=query;
  for(const channel of [row.organic,row.local_pack,row.maps]){
    channel.status="not_detected";channel.position=null;
  }
  if(i!==2){row.maps.status="observed";row.maps.position=6-i;}
  return row;
 });
 industry.local_leads=queries.slice(0,2).map((query,i)=>({query,channel:"maps",position:1,
   peer_index:1,customer:6-i,evidence_ref:"saved-position"}));
 const view=customerOverview(r,[],undefined,site);
 expect(view.issues).toHaveLength(3);
 expect(view.nextSteps).toHaveLength(2);
 expect(view.stepParents).toEqual([0,2]);
 for(const token of [...queries.slice(0,2),"/hvac","#6","#5"])expect(view.nextSteps[0]).toContain(token);
 for(const token of [queries[2],"/electrical","booking button"])expect(view.nextSteps[1]).toContain(token);
 const sources=presentationSources(r,revision,site);
 const steps=sources.filter(s=>s.kind==="step");
 expect(steps.map(s=>s.parent)).toEqual(sources.filter(s=>s.kind==="issue").filter((_,i)=>i!==1).map(s=>s.id));
});
