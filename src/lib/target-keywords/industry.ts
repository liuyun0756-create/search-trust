import catalog from './edition1.json';
import type {KeywordScope, KeywordSuggestion} from './contracts';

export function supportsIndustry(scope: KeywordScope): boolean {
 const config = catalog.plumbing_hvac;
 const service = scope.primary_service.replace(/[-_/]+/g, " ");
 return config.countries.includes(scope.target_market.country_code) &&
   config.lines.some(line => line.signals.some(term => new RegExp("\\b" + term + "\\b", "i").test(service)));
}

export function industryPlan(scope: KeywordScope, evidence: string[]): KeywordSuggestion[] {
 const city = scope.target_market.city?.trim();
 const config = catalog.plumbing_hvac;
 if(!city || !config.countries.includes(scope.target_market.country_code)) return [];
 const text = [scope.primary_service,...evidence].join(" ").toLowerCase().replace(/[-_/]+/g," ");
 const lines = config.lines.filter(line=>line.signals.some(s=>new RegExp("\\b"+s+"\\b","i").test(text)));
 if(!lines.length) return [];
 const items:KeywordSuggestion[]=[];
 for(const line of lines){
  const count=lines.length===1?4:3;
  const ranked = line.services.map((s,i)=>({s,i,seen:text.includes(s.toLowerCase())}))
    .sort((a,b)=>Number(b.seen)-Number(a.seen)||a.i-b.i);
  items.push({query:line.head+" "+city,source:"Industry · "+line.head,ref:"industry:1:"+line.id});
  for (const {s,i,seen} of ranked.slice(0,count))
   items.push({query:s+" "+city,source:seen?"Service signal · check wording":"Industry suggestion · verify you offer this",ref:"industry:1:"+line.id+":"+i});
 }
 const primary=lines.find(l=>l.signals.some(s=>scope.primary_service.toLowerCase().includes(s)))||lines[0];
 items.push({query:primary.head+" near me",source:"Local intent",ref:"industry:1:near"});
 return items;
}
