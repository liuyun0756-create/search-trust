import type {CapabilityReport} from './generated/types';

type Card={family:string;issue:{title:string;problem:string;importance:string;remedy:string};nextStep:string};

export function industryIssues(report:CapabilityReport,entries:Card[]){
 const n=report.customer_narrative, profile=n?.industry;
 if(!n||!profile)return entries;
 const peers=report.gbp_comparison?.rows??[];
 const number=new Intl.NumberFormat('en-US');
 const ranked:{impact:number;card:Card}[]=[];
 function add(impact:number,family:string,title:string,problem:string,importance:string,remedy:string){
   ranked.push({impact,card:{family,issue:{title,problem,importance,remedy},nextStep:remedy}});
 }
 for(const card of entries){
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
    ranked.push({impact:family==='restore_site'?tier>=4?100:15:family==='align_public_gbp'?45:10,card});
   }
 }
 const absent=n.search_rows.filter(r=>r.organic.status==='not_detected');
 const first=absent.find(r=>r.page_one_peers.length)||absent[0];
 if(first){
   const others=first.page_one_peers.slice(0,2);
   add(90,'organic_gap','Customers searching for “'+first.query+'” may miss you',
    'Your website was not on the first page of organic results for “'+first.query+'”.'+(others.length?' That page included '+others.join(' and ')+'.':''),
    'Searchers can compare the businesses they see before they ever reach your website.',
    'Check that the most relevant service page explains what you offer, where you work and how to book.');
 }
 const edge=n.search_rows.find(r=>r.local_pack.status==='observed' && [4,5].includes(r.local_pack.position??0));
 if(edge){
   add(80,'local_edge','Just outside the first three local results',
    'For “'+edge.query+'”, your listing was #'+edge.local_pack.position+' in the local results.',
    'Customers who compare only the first three listings may not see you.',
    'Review your Google categories against the services you actually provide.');
 }
 const gaps=new Map<string,string[]>();
 profile.extra_categories.forEach((cats,i)=>{
   if(!i||!peers[i])return;
   for(const cat of cats)gaps.set(cat,[...(gaps.get(cat)??[]),peers[i].name]);
 });
 const gap=[...gaps].sort((a,b)=>b[1].length-a[1].length).find(([,names])=>names.length>=2);
 if(gap)add(55,'category_gap','Check the category “'+gap[0]+'”',
  gap[1].slice(0,2).join(' and ')+' listed this category. It was not seen on your sampled profile.',
  'A specific category can help customers recognize a service they need.',
  'Only add this category if it accurately describes your business.');
 return ranked.sort((a,b)=>b.impact-a.impact).slice(0,3).map(v=>v.card);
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
