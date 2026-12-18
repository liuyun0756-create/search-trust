import type { PreflightResponse } from "./contracts";

// Never turn a CID into a JavaScript Number: these IDs exceed MAX_SAFE_INTEGER.
function profileKeys(value: string) {
  const keys = new Set<string>([value]);
  try {
    const params = new URL(value).searchParams;
    for (const name of ["cid", "ludocid", "destination_place_id", "query_place_id", "place_id", "placeid"]) {
      const id = params.get(name)?.trim();
      if (id) keys.add((name.endsWith("cid") ? "cid:" : "place:") + id);
    }
    const hex = decodeURIComponent(value).match(/0x[0-9a-f]+:(0x[0-9a-f]+)/i)?.[1];
    if (hex) keys.add("cid:" + BigInt(hex).toString());
  } catch { /* Invalid URLs are handled by the existing URL validator. */ }
  return keys;
}

export function profileConflict(preflight?: PreflightResponse | null, url?: string | null) {
  if (!preflight || !url) return null;
  const selected = profileKeys(url);
  for (const candidate of preflight.identity_candidates) {
    const profile = candidate.business.public_gbp_url;
    const listed = candidate.gbp_website_domain;
    if (!listed || !profile || !Array.from(profileKeys(profile)).some(key => selected.has(key))) continue;
    const entered = new URL(preflight.normalized_site_url).hostname.replace(/^www\./, "").replace(/\.$/, "");
    if (listed !== entered) {
      return "This Google profile lists " + listed + ", not " + entered +
        ". Edit the website and run the free check again, or choose the correct profile. No credit was used.";
    }
  }
  return null;
}
