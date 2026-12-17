import type { CapabilityReport } from "./generated/types";

export type DeliveryOrderConstraints = { allowReplacement?:boolean; systemOrder: string[]; actions: {id:string; title:string; dependencies:string[]; layer:number}[] };
export function deliveryOrderConstraints(report: CapabilityReport): DeliveryOrderConstraints | undefined {
  if (!["v22_business_priority_v2","v22_business_priority_v3"].includes(report.prioritization?.rules_version ?? "")) return undefined;
  return {...(["2.2.7", "2.2.8", "2.2.9", "2.2.10", "2.2.11", "2.2.12", "2.2.13", "2.2.15", "2.2.16", "2.2.17", "2.2.18", "2.2.19", "2.2.20"].includes(report.schema_version) ? {allowReplacement:true} : {}), systemOrder:report.actions.map(a=>a.id), actions:(report.action_candidates ?? report.actions).map(a=>{
    const decision=report.prioritization!.candidates.find(e=>e.input.action_id===a.id)!;
    return {id:a.id,title:a.title,dependencies:[...a.dependencies],layer:{access_indexing:0,measurement:1,none:2}[decision.prerequisite]};
  })};
}
export function validDeliveryOrder(ids: string[], constraints: DeliveryOrderConstraints) {
  if (ids.length !== constraints.systemOrder.length || new Set(ids).size !== ids.length
    || ids.some(id=>!(constraints.allowReplacement ? constraints.actions.some(a=>a.id===id) : constraints.systemOrder.includes(id)))) return false;
  const seen=new Set<string>();let layer=-1;
  for(const id of ids){
    const action=constraints.actions.find(a=>a.id===id);
    if(!action || (!constraints.allowReplacement && action.layer<layer) || action.dependencies.some(dep=>!seen.has(dep)))return false;
    seen.add(id);layer=action.layer;
  }
  return true;
}
