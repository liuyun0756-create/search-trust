import type {CapabilityReport, DeliveryRevision} from "./generated/types";

/** Legacy reports have no labels: preserve their approved reading behavior. */
export function actionNeedsVerification(report:CapabilityReport, actionId:string): boolean {
  if(!["2.2.5", "2.2.6", "2.2.7", "2.2.8", "2.2.9", "2.2.10", "2.2.11", "2.2.12", "2.2.13", "2.2.15", "2.2.16", "2.2.17", "2.2.18", "2.2.19", "2.2.20"].includes(report.schema_version)) return false;
  const action=(report.action_candidates ?? report.actions).find(a=>a.id===actionId);
  return !!action && action.finding_ids.every(id=>{
    const finding=report.findings.find(f=>f.id===id)!;
    return finding.status !== "confirmed" || finding.confidence === "low";
  });
}
export function clientActionIds(report:CapabilityReport, revision?:DeliveryRevision): string[] {
  if(["2.2.5", "2.2.6", "2.2.7", "2.2.8", "2.2.9", "2.2.10", "2.2.11", "2.2.12", "2.2.13", "2.2.15", "2.2.16", "2.2.17", "2.2.18", "2.2.19", "2.2.20"].includes(report.schema_version) && (revision?.schema_version === "v22_delivery_revision_v2" || revision?.schema_version === "v22_delivery_revision_v3"))
    return [...revision.client_action_ids!];
  return report.actions.filter(a=>!actionNeedsVerification(report,a.id)).map(a=>a.id);
}
export function editableVisibility(report:CapabilityReport, revision:DeliveryRevision): DeliveryRevision {
  if(["2.2.7", "2.2.8", "2.2.9", "2.2.10", "2.2.11", "2.2.12", "2.2.13", "2.2.15", "2.2.16", "2.2.17", "2.2.18", "2.2.19", "2.2.20"].includes(report.schema_version)) return revision.schema_version === "v22_delivery_revision_v3" ? revision : {...revision,schema_version:"v22_delivery_revision_v3",client_action_ids:clientActionIds(report) as DeliveryRevision["client_action_ids"]};
  if(!["2.2.5", "2.2.6", "2.2.7", "2.2.8", "2.2.9", "2.2.10", "2.2.11", "2.2.12", "2.2.13", "2.2.15", "2.2.16", "2.2.17", "2.2.18", "2.2.19", "2.2.20"].includes(report.schema_version) || revision.schema_version === "v22_delivery_revision_v2") return revision;
  return {...revision,schema_version:"v22_delivery_revision_v2",client_action_ids:clientActionIds(report) as DeliveryRevision["client_action_ids"]};
}
export function clientActions<T extends {clientVisible?:boolean}>(actions:T[]):T[] {
  return actions.filter(a=>a.clientVisible !== false);
}
