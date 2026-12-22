import type { CapabilityReport } from "../generated/types";
import { mapsGaps } from "../industry-view";
import { reviewGapFact, reviewLeader } from "../customer-narrative";
import type { Source } from "./model";

const number = new Intl.NumberFormat("en-US");
function host(value: unknown) {
  if (typeof value !== "string") return "";
  try {
    const url = new URL(value);
    return /^https?:$/.test(url.protocol)
      ? url.hostname.replace(/^www\./, "")
      : "";
  } catch {
    return "";
  }
}

// Use only positions explicitly attached to this report. A domain is a display
// hint, never an identity key. Shared sites cannot identify a particular branch.
export function namedPeers(report: CapabilityReport): CapabilityReport {
  const n = report.customer_narrative;
  if (!n?.industry) return report;
  const urls = new Map<string, string>();
  for (const e of report.evidence) {
    if (e.source_kind !== "serp" || !e.field_path.endsWith("/url")) continue;
    const domain = host(e.value);
    if (domain)
      urls.set(e.snapshot_id + ":" + e.field_path.slice(0, -4), domain);
  }
  const bindings = new Map<string, Map<number, string>>();
  for (const lead of n.industry.local_leads) {
    const peer = report.gbp_comparison?.rows[lead.peer_index];
    const domain = urls.get(lead.evidence_ref.replace(/\/position$/, ""));
    if (!domain || !peer || peer.subject !== "competitor") continue;
    const matches = bindings.get(domain) ?? new Map<number, string>();
    matches.set(lead.peer_index, peer.name.trim());
    bindings.set(domain, matches);
  }
  const search_rows = n.search_rows.map((row) => {
    // Ordered organic result refs are frozen alongside the ordered peer list.
    const refs = row.organic.evidence_refs.filter((ref) =>
      /\/results\/\d+$/.test(ref),
    );
    if (refs.length !== row.page_one_peers.length) return row;
    const page_one_peers = row.page_one_peers.map((name, index) => {
      const rank = name.match(/ \(#\d+\)$/)?.[0];
      const domain = urls.get(refs[index]);
      if (!domain || !rank) return name;
      const matches = bindings.get(domain);
      const label = matches?.size === 1 ? [...matches.values()][0] : undefined;
      return (label || domain) + rank;
    });
    return { ...row, page_one_peers };
  });
  return { ...report, customer_narrative: { ...n, search_rows } };
}

export function balancedLead(report: CapabilityReport, sources: Source[]) {
  const n = report.customer_narrative;
  if (!n) return;
  const rows = n.search_rows;
  const reviews = n.customer_profile.review_count;
  let win = "";
  if (reviewLeader(n) && reviews) {
    win =
      "You lead in Google reviews (" +
      number.format(reviews.value) +
      " vs. " +
      number.format(Number(n.review_lead_over)) +
      " for the closest competitor)";
  } else if (
    rows.length > 1 &&
    rows.every(
      (r) => r.local_pack.status === "observed" && r.local_pack.position === 1,
    )
  ) {
    win =
      "You ranked #1 in local results for all " +
      rows.length +
      " sampled searches";
  } else {
    const placements = rows
      .flatMap((row) =>
        (
          [
            ["maps", "Google Maps"],
            ["local_pack", "local results"],
            ["organic", "organic search"],
          ] as const
        ).flatMap(([key, channel]) => {
          const hit = row[key];
          return hit.status === "observed" && hit.position && hit.position <= 10
            ? [{ query: row.query, position: hit.position, channel }]
            : [];
        }),
      )
      .sort((a, b) => a.position - b.position);
    const best = placements[0];
    const positive = sources.find((s) => s.kind === "strength")?.text[0];
    if (best && (best.position <= 3 || !positive))
      win =
        "You ranked #" +
        best.position +
        (best.channel === "Google Maps" ? " on " : " in ") +
        best.channel +
        " for “" +
        best.query +
        "”";
    else if (positive)
      win = positive
        .split(/\. (?=[A-Z])/)[0]
        .replace(/\.$/, "")
        .replace(/^#/, "You ranked #");
  }
  const behind = mapsGaps(report).values().next().value;
  const peer = behind && report.gbp_comparison?.rows[behind.peer_index];
  const absent = rows.find((r) => r.organic.status === "not_detected");
  const edge = rows.find(
    (r) =>
      r.local_pack.status === "observed" &&
      [4, 5].includes(r.local_pack.position ?? 0),
  );
  let gap = "";
  if (behind && peer) {
    const diff = behind.customer - behind.position;
    gap =
      "you ranked #" +
      behind.customer +
      " on Google Maps for “" +
      behind.query +
      "”, " +
      diff +
      " " +
      (diff === 1 ? "place" : "places") +
      " behind " +
      peer.name +
      " (#" +
      behind.position +
      ")";
  } else if (absent)
    gap =
      "your website was not on the sampled first page of organic results for “" +
      absent.query +
      "”";
  else
    gap =
      reviewGapFact(n) ||
      (edge
        ? "you ranked #" +
          edge.local_pack.position +
          " in local results for “" +
          edge.query +
          "”, outside the top three"
        : "");
  // Never invent an advantage or a shortfall just to complete the sentence.
  if (win && gap) return win + ", but " + gap + ".";
}

const missing = "Not assessed";
function label(value: string) {
  return value.replace(
    /^Not (?:checked|evaluated|assessed)(?: in this sample)?\.?(?=$| · )/i,
    missing,
  );
}
export function readableTable(block: Source): Source {
  if (!block.columns || block.kind !== "comparison") return block;
  const width = block.columns,
    data = block.text.slice(2);
  const rows = data.length / width - 1;
  if (!Number.isInteger(rows) || rows <= 0) return block;
  const keep = data.slice(0, width).map((_, col) => {
    if (col < 2) return true; // row label and customer are never removed
    let count = 0;
    for (let r = 1; r <= rows; r++)
      if (label(data[r * width + col]) === missing) count++;
    return count * 2 < rows;
  });
  const text = data.flatMap((value, i) =>
    keep[i % width] ? [i >= width && i % width ? label(value) : value] : [],
  );
  return {
    ...block,
    columns: keep.filter(Boolean).length,
    text: [...block.text.slice(0, 2), ...text],
    incomplete: text.includes(missing),
  };
}
export function readableBlocks(report: CapabilityReport, sources: Source[]) {
  const lead = balancedLead(report, sources);
  return sources.map((block) => {
    if (block.kind === "lead" && lead) return { ...block, text: [lead] };
    if (block.kind === "search")
      return {
        ...block,
        text: block.text.map((x, i) =>
          i >= 6 && (i - 6) % 4 !== 0 ? label(x) : x,
        ),
      };
    return readableTable(block);
  });
}
