import { identityStatusRows, modeLabels } from "@/lib/identity-review/view";
import type { BusinessIdentityV2, ContactCheck, IdentityInheritance } from "@/lib/report-capability/generated/types";

function branchEvidence(identity: BusinessIdentityV2) {
  const ref = identity.selected_branch_ref;
  if (identity.public_gbp_url) {
    const url = new URL(identity.public_gbp_url);
    const cid = url.searchParams.get("cid") ?? url.searchParams.get("ludocid");
    const placeId = url.searchParams.get("place_id") ?? url.searchParams.get("query_place_id");
    if (cid && (!ref || ref === cid)) return `CID ${cid}`;
    if (placeId && (!ref || ref === placeId)) return `Place ID ${placeId}`;
  }
  return ref ? `Saved branch ID ${ref}` : "No branch ID saved";
}

export function IdentityStatus({branchSource, identity, checks = [], inheritance, serviceDefault }: {
  branchSource?:"manual"|"automatic"|"unknown";serviceDefault?: boolean;
  identity?: BusinessIdentityV2;
  checks?: ContactCheck[];
  inheritance?: IdentityInheritance;
}) {
  const mode = identity?.operating_model;
  const branch = identity?.selected_branch_ref;
  const rows = identityStatusRows(identity, inheritance, serviceDefault, branchSource);
  const matchedOn: readonly string[] = identity?.identity_match.matched_on ?? [];
  const phone = checks.find(check => check.field === "phone" && check.status === "confirmed");
  const phoneEvidence = matchedOn.includes("phone") || phone?.result === "match" ? "Recorded match"
    : phone?.result === "mismatch" ? "Recorded difference"
      : phone?.result === "partial_match" ? "Recorded partial match" : "Match detail not saved";
  return <dl className="mt-4 grid gap-3 sm:grid-cols-3" data-testid="current-address">
    <div className="rounded-lg bg-white p-3">
      <dt className="text-sm font-medium">GBP branch match</dt>
      <dd className="mt-1 font-semibold">{rows[0].value}</dd>
      {identity ? <dd className="mt-2 space-y-1 text-sm break-words">
        <p>{branchEvidence(identity)}</p>
        <p>Website domain · {identity.normalized_domain} · {matchedOn.includes("domain") ? "Recorded match" : "Match detail not saved"}</p>
        <p>Phone · {phoneEvidence}</p>
      </dd> : null}
    </div>
    <div className="rounded-lg bg-white p-3">
      <dt className="text-sm font-medium">Operating model</dt>
      <dd className="mt-1 font-semibold">{rows[1].value}</dd>
      {mode?.value ? <dd className="mt-2 text-sm">{modeLabels[mode.value]}</dd> : null}
    </div>
    <div className="rounded-lg bg-white p-3">
      <dt className="text-sm font-medium">Customer visits at this address</dt>
      <dd className="mt-1 font-semibold">{rows[2].value}</dd>
    </div>
  </dl>;
}
