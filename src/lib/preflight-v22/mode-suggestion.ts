import type {BusinessIdentity, TargetMarket} from "../report-v22/generated/types";
import {supportsIndustry} from "../target-keywords/industry";
import catalog from "../target-keywords/edition1.json";
import type {BusinessIdentityCandidate} from "./contracts";

type Mode=BusinessIdentity["operating_model"];
function mode(value:unknown):Mode|undefined {
  return value==="service_area" || value==="storefront" || value==="hybrid" ? value : undefined;
}

// GBP's storefront fallback only means an address was listed. Neither a
// suggestion nor selecting an operating model confirms in-person visits.
export function suggestedMode(candidate:BusinessIdentityCandidate|undefined, service:string, market:TargetMarket|undefined){
  const entry=candidate?.field_comparisons.find(item=>item.field==="service_area");
  const website=mode(entry?.site_value);
  const profile=mode(entry?.gbp_value);
  const mobile=profile==="service_area" || profile==="hybrid";
  if (website==="storefront" && mobile) return {value:undefined,source:"conflict"};
  if (website) return {value:website,source:"website"};
  if (mobile) return {value:"service_area" as const,source:"profile"};
  if (market && supportsIndustry({primary_service:service,target_market:market}))
    return {value:mode(catalog.plumbing_hvac.defaultMode),source:"industry"};
  return {value:undefined,source:"unknown"};
}
