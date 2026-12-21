import type { CapabilityReport, CustomerNarrative, SearchPosition } from "./generated/types";

import { mapsGaps } from "./industry-view";

const number = new Intl.NumberFormat("en-US");
const list = new Intl.ListFormat("en-US");
const quote = (value: string) => `“${value}”`;
const notAssessed = "Not assessed";

function position(value: SearchPosition, label: string) {
  if (value.status === "observed") return `#${value.position}`;
  if (value.status === "not_detected") return label === "Organic search" ? "Not seen on the sampled first page" : "Not seen in the sample";
  return notAssessed;
}

function positionFact(rows: CustomerNarrative["search_rows"]) {
  for (const [key, label] of [["local_pack", "the local results"], ["maps", "Google Maps"], ["organic", "organic search"]] as const) {
    const observed = rows.filter(row => row[key].status === "observed");
    if (!observed.length) continue;
    const index = observed[0][key].position;
    if (observed.length === rows.length && observed.every(row => row[key].position === index)) {
      return `You were #${index} in ${label} for all ${({2: "two", 3: "three", 4: "four", 5: "five"} as Record<number, string>)[rows.length] ?? rows.length} sampled searches`;
    }
    const best = observed.reduce((a, b) => (b[key].position ?? Infinity) < (a[key].position ?? Infinity) ? b : a);
    return `You were #${best[key].position} in ${label} for ${quote(best.query)} in the sample`;
  }
  return "";
}

export function reviewGapFact(narrative: CustomerNarrative) {
  const observed = narrative.customer_profile.review_count;
  if (!observed || narrative.review_gap.length < 2) return "";
  const rivals = narrative.review_gap;
  const comparison = rivals.length === 3
    ? `${number.format(Math.min(...rivals))}–${number.format(Math.max(...rivals))} for the three sampled businesses`
    : `${list.format(rivals.map(value => number.format(value)))} for two sampled businesses`;
  return `you had ${number.format(observed.value)} reviews, compared with ${comparison}`;
}

function topMaps(n: CustomerNarrative) {
  return n.search_rows.filter(r => r.maps.status === "observed" && r.maps.position && r.maps.position <= 3)
    .sort((a,b) => Number(a.maps.position)-Number(b.maps.position));
}

export function reviewLeader(n: CustomerNarrative) {
  return !!n.industry && !!n.customer_profile.review_count && n.review_lead_over != null
    && n.customer_profile.review_count.value > n.review_lead_over && topMaps(n).length > 0;
}

function strengths(report: CapabilityReport, narrative: CustomerNarrative) {
  const values: string[] = [];
  if (narrative.industry) {
    const top = topMaps(narrative);
    if (top.length) {
      const best = top[0];
      values.push(`Google Maps showed you at #${best.maps.position} for ${quote(best.query)} and in the top three for ${top.length} of ${narrative.search_rows.length} sampled searches.`);
    }
  }
  const responses=narrative.industry?.replies[0]?.split("/").map(Number);
  if(responses && responses[0]===responses[1] && responses[1]>=5) {
    const peerIndex = narrative.industry?.replies.findIndex((value, i) =>
      i > 0 && /^0\/[1-9]\d*$/.test(value ?? "") && Number(value?.split("/")[1]) >= 5) ?? -1;
    const peer = report.gbp_comparison?.rows[peerIndex];
    const advantage = "All "+responses[1]+" reviews in your sample had a visible owner reply.";
    values.push(report.input_manifest.branch_receipt_source && peer && narrative.industry
      ? advantage+" "+peer.name+" had "+narrative.industry.replies[peerIndex]+" visible replies in its sample. Keep responding to show prospective customers they can expect a reply."
      : "All "+responses[1]+" reviews in the sample had a visible owner reply.");
  }
  const rating = narrative.customer_profile.rating;
  const counts = narrative.customer_profile.review_count;
  if (counts && narrative.review_lead_over != null) {
    values.push(`You had ${number.format(counts.value)} reviews, more than any comparable business in the sample.`);
  }
  if (rating && narrative.rating_lead_over != null) {
    values.push(`Your ${rating.value.toFixed(1)}-star rating led the comparable sample.`);
  }
  const local = narrative.search_rows.flatMap(row => row.local_pack.status === "observed" && row.local_pack.position && row.local_pack.position <= 3
    ? [`#${row.local_pack.position} in the local results for ${quote(row.query)} in the sample.`] : []);
  const maps = narrative.search_rows.flatMap(row => row.maps.status === "observed" && row.maps.position && row.maps.position <= 3
    ? [`#${row.maps.position} in Google Maps for ${quote(row.query)} in the sample.`] : []);
  const discount = report.landing_page_comparison?.rows[0]?.metrics.discount;
  if (discount?.status === "observed" && discount.count) {
    const percentage = discount.evidence.map(item => item.quote.match(/\b(\d{1,2}(?:\.\d+)?%)\s+(?:off|discount|savings)\b/i)?.[1]).find(Boolean);
    values.push(discount.count === 1
      ? `We found ${percentage ? `a ${percentage}` : "a"} discount offer in the pages checked.`
      : `We found ${discount.count} discount offers in the pages checked${percentage ? `, including a ${percentage} offer` : ""}.`);
  }
  if (!(narrative.industry && topMaps(narrative).length) && (local[0] ?? maps[0])) values.push(local[0] ?? maps[0]);
  const credentials = report.landing_page_comparison?.rows[0]?.metrics.credentials;
  if (credentials?.status === "observed") values.push("Your sampled pages include a credential claim.");
  if (narrative.same_day_service) values.push("Your sampled pages mention same-day service.");
  if (rating?.value === 5) values.push("Your matched listing had a 5.0-star rating in the sample.");
  return values.slice(0, 2);
}

export function narrativeCopy(report: CapabilityReport, narrative: CustomerNarrative) {
  const rows = narrative.search_rows.map(row => {
    const lead=narrative.industry?.local_leads.find(l=>l.query===row.query&&l.channel==="maps");
    const peer=lead&&report.gbp_comparison?.rows[lead.peer_index];
    const listing=narrative.industry?.map_observations.find(l=>l.query===row.query);
    const others = [...row.page_one_peers, ...row.page_one_directories];
    return { query: row.query, local: position(row.local_pack, "Local results"), maps: position(row.maps, "Google Maps")+(peer?" · "+peer.name+" #"+lead.position:listing?" · "+listing.display_name+" #"+listing.position:""),
      organic: position(row.organic, "Organic search"),
      pageOne: others.length ? list.format(others) : null,
      edge: row.local_pack.position === 4 || row.local_pack.position === 5,
    };
  });
  const absent = narrative.search_rows.filter(row => row.organic.status === "not_detected");
  const edge = narrative.search_rows.filter(row => row.local_pack.position === 4 || row.local_pack.position === 5);
  const explanation = report.input_manifest.branch_receipt_source && narrative.industry
    ? "Local results show organic positions on Google Search. Ad slots and unidentified entries are excluded. Google Maps is a separate search and can show a different order." : "";
  const mapWins=narrative.industry?absent.filter(r=>r.maps.status==="observed"&&r.maps.position===1):[];
  const first = mapWins.length>=2?"You were #1 on Google Maps for "+list.format(mapWins.map(r=>quote(r.query))):positionFact(narrative.search_rows);
  const positive = strengths(report, narrative);
  if (narrative.industry && !positive.length && narrative.customer_profile.rating) {
    positive.push(`Your Google profile shows a ${narrative.customer_profile.rating.value.toFixed(1)}-star rating.`);
  }
  const organicGap = absent.length ? `your website was not seen on the sampled first page for ${list.format(absent.map(row => quote(row.query)))}` : "";
  const reviewGap = reviewGapFact(narrative);
  const localGap = edge.length ? `you were outside the top three local results for ${list.format(edge.map(row => quote(row.query)))}` : "";
  // Prefer a broader deficit over the absence of one sampled keyword.
  const gap = absent.length >= 2 ? organicGap : reviewGap || organicGap || localGap;
  const count = narrative.customer_profile.review_count;
  const advantage = count && narrative.review_lead_over !== null
    ? `your ${number.format(count.value)} reviews led the comparable sample` : "";
  const second = gap || advantage;
  const best = topMaps(narrative)[0];
  const behind = mapsGaps(report).values().next().value;
  const peer = behind && report.gbp_comparison?.rows[behind.peer_index];
  const difference = behind ? behind.customer - behind.position : 0;
  const sweptLocal = narrative.search_rows.length > 1 && narrative.search_rows.every(
    row => row.local_pack.status === "observed" && row.local_pack.position === 1,
  );
  const lead = behind && peer
    ? (reviewLeader(narrative) && count
      ? `You lead in Google reviews (${number.format(count.value)} vs. ${number.format(Number(narrative.review_lead_over))} for the closest competitor), but you`
      : sweptLocal ? `${positionFact(narrative.search_rows)}, but you` : "You") + ` ranked #${behind.customer} on Google Maps for ${quote(behind.query)}, ${difference} ${difference===1?"place":"places"} behind ${peer.name} (#${behind.position}).`
    : reviewLeader(narrative) && count
    ? `You lead the comparison in Google reviews: ${number.format(count.value)} versus ${number.format(Number(narrative.review_lead_over))} for the closest competitor. You reached #${best.maps.position} on Google Maps for ${quote(best.query)}.`
    : first && second
    ? (mapWins.length===absent.length && mapWins.length===2?first+", yet your site did not appear on the first page of organic results for either search.":`${first}, and ${second}.`) : first ? `${first}.`
      : second ? `${second[0].toUpperCase()}${second.slice(1)}.` : positive[0];

  return {
    ...(lead ? { lead } : {}),
    ...(positive.length ? { strengths: positive } : {}),
    ...(rows.length ? { positions: rows } : {}),
    ...(edge.length || explanation ? { localEdge: [explanation, edge.length
      ? `You were just outside the top three in the sampled local results for ${list.format(edge.map(row => quote(row.query)))}.` : ""].filter(Boolean).join(" ") } : {}),
    profileScope: narrative.customer_profile.rating?.value_source === "maps" || count?.value_source === "maps"
      ? "Google Maps sample · matched business listing"
      : count || narrative.customer_profile.rating ? "Matched Google business profile · saved sample" : null,
  };
}
