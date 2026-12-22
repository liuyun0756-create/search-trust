import type {NewCaseDraft} from "../preflight-v22/state-machine";

// Visibility hint only. The API verifies the signature and the database checks
// scope and expiry again on the first reservation. Never use this to charge.
export function automaticOption(draft:NewCaseDraft) {
  const p=draft.preflight, b=draft.business_confirmation;
  if ((draft.stage!=="prospect_start" && draft.stage!=="business_confirmation") || draft.prospect_workflow_id || draft.branch_confirmation!==undefined ||
      !p || !b || p.branch_options?.length!==1 || p.identity_candidates.length!==1) return;
  const item=p.branch_options[0], match=p.identity_candidates[0];
  if (!item.domain_matched || match.confidence!=="high" || match.requires_confirmation ||
      match.business.public_gbp_url!==item.public_gbp_url || item.public_gbp_url!==b.business_identity.public_gbp_url) return;
  try {
    const encoded=item.evidence_token.split(".")[0].replace(/-/g,"+").replace(/_/g,"/");
    const proof=JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(encoded), c=>c.charCodeAt(0))));
    if (proof.auto_policy!=="unique_cid_domain_v1" || proof.preflight_id!==p.preflight_id ||
        proof.domain!==b.business_identity.normalized_domain || proof.entity_keys?.cid!==item.ref ||
        proof.branch_ref!==item.ref || proof.public_gbp_url!==item.public_gbp_url) return;
    const market=proof.auto_market;
    for(const scope of [b.business_identity.primary_location,b.target_market]){
      if(scope.country_code!==market.country_code || scope.city?.toLowerCase()!==market.city?.toLowerCase() ||
         scope.region?.toLowerCase()!==market.region?.toLowerCase() ||
         (!market.city && scope.display_name.toLowerCase()!==market.display_name.toLowerCase()))return;
    }
    return item;
  } catch {return;}
}
