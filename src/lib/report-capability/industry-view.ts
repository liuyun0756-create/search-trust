import { navigationTarget, pageAction, type ServiceEvidence } from './service-page';
import type {CapabilityReport,LocalLead} from './generated/types';

import { phoneReview } from './phone-review';
import { hoursDifference } from './industry-hours';

type Card={family:string;issue:{title:string;problem:string;importance:string;remedy:string};nextStep:string};

export function mapsGaps(report:CapabilityReport){
 const n=report.customer_narrative, profile=n?.industry;
 const peers=report.gbp_comparison?.rows??[];
 const gapsByQuery = new Map<string,LocalLead>();
 if (n && profile && report.input_manifest.branch_receipt_source) {
   const sorted = profile.local_leads.filter(l => l.channel === "maps" && l.peer_index > 0 &&
     peers[l.peer_index] && l.customer > l.position && n.search_rows.some(r =>
       r.query === l.query && r.maps.status === "observed" && r.maps.position === l.customer))
     .sort((a,b) => (b.customer-b.position)-(a.customer-a.position) || a.position-b.position);
   for (const lead of sorted) if (!gapsByQuery.has(lead.query)) gapsByQuery.set(lead.query, lead);
 }
 return gapsByQuery;
}

export function industryIssues(report:CapabilityReport,entries:Card[],site?:ServiceEvidence){
 const n=report.customer_narrative, profile=n?.industry;
 if(!n||!profile)return entries;
 const peers=report.gbp_comparison?.rows??[];
 // This immutable field distinguishes new inputs from pre-change delivery sources.
 const detailed = Boolean(report.input_manifest.branch_receipt_source);
 const gapsByQuery = mapsGaps(report);
 function benchmark(query:string) {
   const lead = gapsByQuery.get(query);
   return lead ? peers[lead.peer_index].name+" ranked #"+lead.position+" on Google Maps; you ranked #"+lead.customer+"." : "";
 }
 const number=new Intl.NumberFormat('en-US');
 const ranked:{impact:number;card:Card}[]=[];
 function add(impact:number,family:string,title:string,problem:string,importance:string,remedy:string,nextStep=remedy){
   ranked.push({impact,card:{family,issue:{title,problem,importance,remedy},nextStep}});
 }
 const phone = phoneReview(report);
 if(phone){
   const top=detailed && n.search_rows.find(row=>row.maps.status==="observed" && row.maps.position===1);
   add(96,'phone_review','Check where both phone numbers ring',phone,
     top ? 'At #1 on Google Maps for “'+top.query+'”, you could lose bookings if a tracking number routes calls to the wrong desk.'
       : 'One may be a tracking number, but a misdirected call could cost you a booking.',
     top ? 'Test calls from the website and Google listing, document where each rings and fix any misrouting.'
       : 'Call both numbers and confirm they reach your business before changing either listing.');
 }
 const hours = hoursDifference(report);
 if(hours)add(97,'align_public_gbp','Your opening hours disagree',hours,
   'Customers may call when no one is available or skip a call you could take.',
   'Match your regular hours on Google and your website. List emergency service separately.');
 for(const card of entries){
   if((hours || phone) && card.family==='align_public_gbp')continue;
   const family=card.family;
   if(family==='review_market'){
    const own=n.customer_profile.review_count;
    const higher=peers.slice(1).flatMap(p=>{
      const m=p.metrics.review_count;
      return m.status==='observed' && typeof m.value==='number' && n.review_gap.some(v=>v===m.value)
        ? [p.name+' ('+number.format(m.value)+')'] : [];
    });
    if(!own||higher.length<2)continue;
    add(70,family,'Other local profiles have more reviews',
      'You had '+number.format(own.value)+' reviews, compared with '+higher.slice(0,2).join(' and ')+'.',
      'A larger review history may help customers choose whom to call. It does not establish why a listing ranks higher.',
      'Ask recent customers for honest reviews and respond to the feedback you receive.');
   }else{
    const tier=n.page_issues.find(p=>p.impact_tier>0)?.impact_tier??0;
    if(family==='restore_site'){
      const broken=n.page_issues.filter(p=>p.impact_tier>=5&&p.http_status===404);
      if(broken.length>1){
       const labels=broken.slice(0,2).map(p=>p.target_label.replace(/\b[a-z]/g,s=>s.toUpperCase())+" ("+p.target_path+")");
       card.issue.title="Repair broken links to your services";
       card.issue.problem=labels.join(" and ")+" returned 404 when checked.";
       card.issue.remedy=card.nextStep="Point those links to working service pages, or restore the missing pages.";
      }
    }
    ranked.push({impact:family==='restore_site' ?tier>=4?100:15:family==='align_public_gbp'?45:10,card});
   }
 }
 const absent=n.search_rows.filter(r=>r.organic.status==='not_detected');
 const missed=absent.find(r=>r.maps.status==='not_detected' && r.local_pack.status==='not_detected');
 const electrical = detailed && missed && /^electrical services\b/i.test(missed.query)
   ? navigationTarget(report, "electrical", site) : undefined;
 if(missed)add(72,'service_gap','Check coverage for “'+missed.query+'”',
  'You were not seen in Google Maps, local results or the first organic page for “'+missed.query+'” in this sample.',
  'Customers searching for this specific service may see only other providers.',
  electrical ? 'Verify the '+electrical+' link, then publish a service list and a booking button on that page for “'+missed.query+'”.'
   : 'If you offer this service, make the service name and booking options easy to find on your site and Google profile.');
 const first=absent.find(r=>r!==missed&&/near me/i.test(r.query)&&r.page_one_peers.length)||absent.find(r=>r!==missed&&r.page_one_peers.length)||absent.find(r=>r!==missed);
 if(first){
   const others=first.page_one_peers.slice(0,3);
   add(90,'organic_gap','Customers searching for “'+first.query+'” may miss you',
    'Your website was not on the first page of organic results for “'+first.query+'”.'+(others.length?' That page included '+new Intl.ListFormat('en-US').format(others)+'.':''),
    'Searchers can compare the businesses they see before they ever reach your website.',
    detailed ? pageAction(report, first.query, site)+' '+
      (benchmark(first.query) || (first.page_one_peers.length ? 'Compare it with '+first.page_one_peers[0]+' on the first organic page.' : 'Track whether it reaches the first organic page.'))
      : 'Check that the most relevant service page explains what you offer, where you work and how to book.');
 }
 const edge=n.search_rows.find(r=>r.local_pack.status==='observed' && [4,5].includes(r.local_pack.position??0));
 if(edge){
   const ahead=profile.local_leads.find(l=>l.query===edge.query && l.channel==='local_pack');
   const leader=ahead&&peers[ahead.peer_index];
   add(80,'local_edge','Just outside the first three local results',
    'For “'+edge.query+'”, your listing was #'+edge.local_pack.position+' in the local results.'+(leader?' '+leader.name+' appeared at #'+ahead.position+'.':''),
    'Customers who compare only the first three listings may not see you.',
    'Review your Google categories against the services you actually provide.');
 }
 const lead=profile.local_leads.find(l=>l.channel==="maps");
 let sharedHvacQuery: string | undefined;
 if (detailed) {
   let count = 0;
   for (const [query] of gapsByQuery) {
     if (query === first?.query || query === edge?.query) continue;
     // Keep higher-priority evidence, and only fill vacant slots with additional terms.
     if (count && ranked.length >= 3) break;
     const family = !edge && !count ? "local_edge" : "maps_gap_"+count;
     if (!count && first && /^hvac contractor near me$/i.test(first.query) &&
         /^hvac contractor /i.test(query) && benchmark(first.query)) sharedHvacQuery = query;
     const action = count === 0
       ? pageAction(report, query, site)
       : 'Update the services and booking link on your Google Business Profile for “'+query+'”.';
     add(count ? 11 : 75, family, 'A competitor appears higher for “'+query+'”',
       'For “'+query+'”, '+benchmark(query),
       'Customers comparing nearby providers may call a higher listing first.',
       action, action+" "+benchmark(query));
     count++;
   }
 }
 if(!detailed&&lead&&peers[lead.peer_index]&&!edge){
  add(75,'local_edge','Compare your Google Maps listing',
   'For “'+lead.query+'”, '+peers[lead.peer_index].name+' was #'+lead.position+' and you were #'+lead.customer+' on Google Maps.',
   'Customers might call an earlier listing first.',
   'Check whether your profile describes the service customers searched for.');
 }
 const observed=profile.map_observations[0];
 if(!edge&&!lead&&observed){
   add(75,'local_edge','Protect your visibility on Google Maps',
    'For “'+observed.query+'”, '+observed.display_name+' was #1 and you were #'+observed.customer+' on Google Maps.',
    'A customer looking for immediate help may call the first listing before checking the next one.',
    detailed ? 'Update your Google Business Profile services for “'+observed.query+'”. '+observed.display_name+' ranked #1 on Google Maps; you ranked #'+observed.customer+'.'
      : 'Check that your Google profile lists the services available to callers in this area.');
 }
 // A competitor category alone says nothing about the services the client offers.
 const own = peers[0]?.metrics.categories;
 const offered = new Set(own?.status === 'observed' && Array.isArray(own.value)
   ? own.value.flatMap(s=>String(s).toLowerCase().match(/[a-z]{3,}/g)??[])
     .filter(s=>!['service','services','repair','contractor','supplier','company','installation','general'].includes(s)) : []);
 const gaps=new Map<string,string[]>();
 profile.extra_categories.forEach((cats,i)=>{
   if(!i||!peers[i])return;
   for(const cat of cats)if(cat.toLowerCase().split(/\s+/).some(t=>offered.has(t)))gaps.set(cat,[...(gaps.get(cat)??[]),peers[i].name]);
 });
 const gap=[...gaps].sort((a,b)=>b[1].length-a[1].length).find(([,names])=>names.length>=2);
 if(gap)add(55,'category_gap','Check the category “'+gap[0]+'”',
  gap[1].slice(0,2).join(' and ')+' listed this category. It was not seen on your sampled profile.',
  'A specific category can help customers recognize a service they need.',
  'Only add this category if it accurately describes your business.');
 // The v2 draft filters out unverified services and non-gaps before applying
 // the three-job limit. Keep the original projection for other callers.
 const cards = ranked.sort((a,b)=>b.impact-a.impact).slice(0,site?.servicePages ? ranked.length : 3).map(v=>v.card);
 const organic = cards.find(c=>c.family==="organic_gap");
 const maps = cards.find(c=>c.family===(edge ? "maps_gap_0" : "local_edge"));
 if (organic && maps && first && sharedHvacQuery) {
   const path = navigationTarget(report, "hvac", site);
   const destination = path ? "Verify the "+path+" link and add" : "Add";
   organic.issue.remedy = destination+" a local HVAC service summary and a booking button to the HVAC page.";
   maps.issue.remedy = "Link to the same HVAC page from your Google Business Profile.";
   organic.nextStep = organic.issue.remedy+" "+maps.issue.remedy+
     " Track “"+first.query+"”: "+benchmark(first.query)+" Track “"+sharedHvacQuery+"”: "+benchmark(sharedHvacQuery);
   maps.nextStep = "";
 }
 return cards;
}

export function industryRows(report:CapabilityReport){
 const profile=report.customer_narrative?.industry;
 if(!profile)return [];
 const labels:Record<string,string>={insurance:'Insurance or warranty claims',emergency:'Emergency or same-day service',financing:'Financing',service_area:'Service area information'};
 const rows=[
  {label:'Additional Google categories vs. yours',values:profile.extra_categories.map((items,i)=>{
    const own=report.gbp_comparison?.rows[0]?.metrics.categories;
    const peer=report.gbp_comparison?.rows[i]?.metrics.categories;
    if(own?.status!=='observed'||peer?.status!=='observed')return 'Not assessed';
    return i===0?'Reference':items.slice(0,3).join(', ')||'No additional categories';
  })},
  {label:'Visible replies / reviews checked',values:profile.replies.map(v=>v??'Not assessed')},
 ];
 for(const key of profile.page_signals){
  if(!labels[key])continue;
  const signals=profile.signals.map(row=>row[key]);
  if(signals.filter(s=>s?.status==='observed').length<2)continue;
  rows.push({label:labels[key],values:signals.map(s=>s?.status==='observed'?'Seen':s?.status==='not_seen'?'Not seen in '+s.checked+' pages':'Not assessed')});
 }
 return rows.filter(row=>row.values.some(v=>v!=='Not assessed'));
}
