import catalog from "@/lib/target-keywords/edition1.json";
import type { CapabilityReport, GbpMetric } from "../generated/types";
import { validCopy, type Source } from "./model";

// Only report-bound, saved Maps rows may supply listing details. Do not enrich
// a missing rating/name with a profile metric or an entry from another query.
const date = (iso: string) =>
  new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC",
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(new Date(iso));
const count = (n: number) => n.toLocaleString("en-US");
const safe = (s: unknown) => (validCopy(s, 240) ? s.trim() : "");
const metric = (m?: GbpMetric) =>
  m?.status === "observed" && typeof m.value === "number" ? m.value : null;
function group(q: string) {
  const line = catalog.plumbing_hvac.lines.find((x) =>
    x.services.some((t) => q.trim() === t.toLowerCase()),
  );
  if (line) return line.id === "plumbing" ? "Plumbing" : "Heating and cooling";
  if (
    /\b(duct|air condition\w*|heat(?:ing)?|ac|a\/c|hvac|boiler|furnace|cooling|thermostat|mini.split)\b/i.test(
      q,
    ) &&
    !/water heat/i.test(q)
  )
    return "Heating and cooling";
  if (/\b(electric\w*|panel|wiring|lighting|generator|outlet)\b/i.test(q)) return "Electrical";
  if (/plumb|water|sewer|drain|pipe|repiping|backflow|toilet|tap|faucet|leak|sump/i.test(q))
    return "Plumbing";
  return "Other services";
}
function service(q: string, city: string) {
  const word = q.toLowerCase().replace(city.toLowerCase(), "").trim();
  if (catalog.plumbing_hvac.lines.some((x) => x.services.some((t) => t.toLowerCase() === word)))
    return true;
  return (
    !/near me/i.test(q) &&
    !/^(plumber[s]?|plumbing|hvac( contractor)?|electrician[s]?|electrical contractor|air conditioning contractor|heating contractor)$/i.test(
      word,
    ) &&
    /\b(repairs?|install\w*|replacement|cleaning|emergency|maintenance|services?|repiping|backflow|commercial|drains?|ducts?|leaks?|inspection|water heater|tune.up|sewer|wiring)\b/i.test(
      word,
    )
  );
}
type Place = { rank: number; cid: string; name: string; stars: string; reviews: string; ref: string };
function places(runs: unknown, query: string, snapshot: string) {
  const rows: Place[] = [];
  if (!Array.isArray(runs)) return rows;
  const links = runs.flatMap((r, i) => (r?.query === query && Array.isArray(r.results) ? [i] : []));
  if (links.length !== 1) return rows;
  const index = links[0];
  for (const [i, x] of runs[index].results.entries()) {
    if (
      x?.result_type !== "maps" ||
      x.query !== query ||
      !Number.isSafeInteger(x.position) ||
      x.position < 1 ||
      x.position > 1000
    )
      continue;
    const cid = typeof x.provider_cid === "string" && /^\d+$/.test(x.provider_cid) ? x.provider_cid : "";
    rows.push({
      rank: x.position,
      cid,
      name: safe(x.display_name),
      stars: typeof x.rating === "number" && x.rating > 0 && x.rating <= 5 ? x.rating.toFixed(1) : "",
      reviews: Number.isSafeInteger(x.review_count) && x.review_count >= 0 ? count(x.review_count) : "",
      ref: snapshot + ":/payload/query_runs/" + index + "/results/" + i + "/position",
    });
  }
  return rows.sort((a, b) => a.rank - b.rank);
}

export function mapCopy(
  query: string,
  rank: number,
  depth: number,
  rows: Place[],
  customer: string,
  peers: Set<string>,
) {
  const seen = new Set<string>(),
    positions = new Set<number>(),
    unique: Place[] = [];
  let reliable = true;
  for (const row of rows) {
    if (row.rank > (rank || depth)) break;
    if (positions.has(row.rank) || !row.cid || !row.name) reliable = false;
    positions.add(row.rank);
    if (!row.cid || seen.has(row.cid)) continue;
    seen.add(row.cid);
    unique.push(row);
  }
  const yours = unique.find((x) => x.cid === customer);
  const complete = rank > 3 && reliable && positions.size === rank && yours?.rank === rank;
  const title =
    complete && unique.length > 1
      ? "Search “" +
        query +
        "” and " +
        (unique.length - 1) +
        (unique.length === 2 ? " business comes" : " businesses come") +
        " up before yours."
      : rank > 3
        ? "You were #" + rank + " on Google Maps for “" + query + "”."
        : !rank && depth >= 10
          ? "Search “" + query + "” and your business isn’t in the first " + depth + " results."
          : "";
  const lines: string[] = [];
  if ((rank && yours?.rank !== rank) || (!rank && yours)) return { title, lines };
  let gap = 0;
  function collapse() {
    if (gap) lines.push("gap", String(gap), "", "", "");
    gap = 0;
  }
  for (const row of unique) {
    const own = row === yours;
    if (row.rank > 3 && !own && !peers.has(row.ref)) {
      gap++;
      continue;
    }
    collapse();
    lines.push(own ? "you" : "row", String(row.rank), row.name, row.stars, row.reviews);
  }
  collapse();
  if (!rank && depth && lines.length) lines.push("absent", String(depth), "", "", "");
  return { title, lines };
}

function job(
  report: CapabilityReport,
  s: Source,
  query: string | undefined,
  rank: number,
  depth: number,
) {
  const family = s.id.slice(6);
  const term = query ? "“" + query + "”" : "the service";
  let [what, why] = s.text;
  let deliverable = "A written checklist of the changes and a record of the checks performed.";
  if (family === "review_market") {
    what = "Ask for reviews after each job";
    deliverable = "A direct review link, a ready-to-send message and a one-page guide for your crew.";
  } else if (family === "organic_gap" || family === "service_gap") {
    what =
      (family === "service_gap" ? "Verify service coverage for " : "Improve the landing page for ") +
      term;
    deliverable = "A page brief with the service, area covered and a clear way to book.";
    if (why.length > 175) why = why.split(". That page")[0] + ".";
  } else if (family === "local_edge" || family.startsWith("maps_gap")) {
    if (/dedicated page|service page|landing page/i.test(s.text[3])) {
      what = "Build or improve the page for " + term;
      deliverable = "A service page with common problems, areas served and a booking link.";
    } else {
      what = "Update your Google profile for " + term;
      deliverable = "Revised service details and a booking link for your Google profile.";
    }
  } else if (family === "restore_site") {
    what = "Repair the affected page links";
    deliverable = "A list of repaired links, final destinations and verification results.";
  } else if (family === "differentiate_titles") {
    const pages = report.actions
      .find((a) => a.id.startsWith("ac_differentiate_titles_"))
      ?.target.split("\n")
      .filter(Boolean).length;
    if (pages && pages > 1) why = pages + " checked URLs used the same page title.";
    what = "Give each page a distinct title";
    deliverable = "An updated title and target search for each affected page.";
  } else if (family === "phone_review" || family === "align_public_gbp") {
    what = "Reconcile your contact details";
    deliverable = "A side-by-side listing of contact details and corrections for each source.";
  }
  if (!/\d/.test(why)) {
    const related = report.actions.find((a) => a.id.startsWith("ac_" + family + "_"))?.finding_ids
      .length;
    if (rank) why += " You ranked #" + rank + " on Google Maps.";
    else if (depth) why += " We checked " + depth + " Maps results.";
    else if (related)
      why += " Based on " + related + " saved " + (related === 1 ? "finding." : "findings.");
  }
  return { ...s, text: [what, why, deliverable, "", ""] };
}
export function briefSources(report: CapabilityReport, base: Source[], runs: unknown): Source[] {
  const kw = report.keyword_visibility,
    n = report.customer_narrative;
  const market = report.input_manifest.target_market;
  const city = market?.city ?? "",
    snapshot = kw?.sample.snapshot_id ?? "";
  const accounts = report.gbp_comparison?.rows ?? [];
  const owner = safe(accounts[0]?.name) || base[0].text[0].split(" · ")[0];
  const stamp = date(kw?.sample.observed_at ?? report.generated_at);
  const labels = base.find((s) => s.kind === "search")?.text ?? [];
  const queries = (kw?.rows ?? []).map((row) => {
    const q = row.query;
    const start = labels.findIndex((t, i) => i >= 6 && (i - 6) % 4 === 0 && t === q);
    const cell = (i: number) => {
      const label = start === -1 ? "—" : labels[start + i].split(" · ")[0];
      return /^(#|Not in top )[1-9]\d*$|^Not assessed$/.test(label) ? label : "—";
    };
    const rank = Number(cell(2).match(/^#(\d+)$/)?.[1] ?? 0);
    const depth = Number(cell(2).match(/^Not in top (\d+)$/)?.[1] ?? 0);
    const saved = places(runs, q, snapshot);
    const refs = new Set(
      (n?.industry?.local_leads ?? [])
        .filter(
          (l) =>
            l.channel === "maps" &&
            l.query === q &&
            l.customer === rank &&
            accounts[l.peer_index] &&
            saved.some((x) => x.ref === l.evidence_ref && x.rank === l.position && x.cid && x.name),
        )
        .map((l) => l.evidence_ref),
    );
    const peer = saved.find((p) => refs.has(p.ref) && p.rank < rank);
    return {
      q,
      line: group(q.toLowerCase().replace(city.toLowerCase(), "")),
      service: service(q, city),
      rank,
      depth,
      local: cell(1),
      maps: cell(2),
      web: cell(3),
      peer,
      refs,
      saved,
      gap: rank ? rank - (peer?.rank ?? 1) : depth,
    };
  });
  const terms = queries.filter((x) => x.service);
  const candidates = terms.filter((x) => x.rank > 3 || x.depth >= 10);
  const mentions = (s: Source) =>
    queries.find((x) => s.text.slice(0, 2).some((t) => t.includes("“" + x.q + "”")));
  const issues = base
    .filter((s) => s.kind === "issue")
    .map((s) => ({ s, term: mentions(s) }))
    .sort(
      (a, b) =>
        Number(!!b.term && candidates.includes(b.term)) -
        Number(!!a.term && candidates.includes(a.term)),
    )
    .slice(0, 3);
  const first = issues[0]?.term;
  const target =
    first && candidates.includes(first) ? first : candidates.sort((a, b) => b.gap - a.gap)[0];
  const allTop = terms.length > 0 && terms.every((x) => x.rank > 0 && x.rank <= 3);
  const defend = allTop ? [...terms].sort((a, b) => b.rank - a.rank)[0] : undefined;
  const hero = target ?? defend;
  const { title, lines } = hero
    ? mapCopy(hero.q, hero.rank, hero.depth, hero.saved, kw?.sample.selected_branch_ref ?? "", hero.refs)
    : { title: "", lines: [] };
  const groups = Array.from(new Set(queries.map((x) => x.line)), (line) => {
    const rows = queries.filter((x) => x.line === line);
    return {
      line,
      rows,
      gap: Math.max(...rows.map((x) => x.gap)),
      wins: rows.filter((x) => x.rank > 0 && x.rank <= 3).length,
    };
  }).sort((a, b) => b.gap - a.gap);
  const strong = [...groups].sort((a, b) => b.wins - a.wins)[0];
  const sweep = groups.find(
    (g) =>
      g.line !== "Other services" &&
      g.rows.length >= 3 &&
      g.rows.every((x) => x.rank > 1 && x.peer?.rank === 1),
  );
  const totals = accounts.map((a) => metric(a.metrics.review_count));
  const ahead = totals.findIndex((t) => t !== null && totals[0] != null && t > totals[0]);
  const lead = strong?.wins
    ? "You made the Google Maps top three for " +
      strong.wins +
      " of " +
      strong.rows.length +
      " " +
      strong.line.toLowerCase() +
      " searches."
    : base.find((x) => x.kind === "strength")?.text[0];
  const gap = target?.peer ? target : candidates.find((x) => x.peer);
  const pattern = sweep
    ? "In each of the " +
      sweep.rows.length +
      " " +
      sweep.line.toLowerCase() +
      " searches, a competitor ranked first on Google Maps."
    : ahead > 0
      ? accounts[ahead].name +
        " had " +
        count(Number(totals[ahead])) +
        " reviews to your " +
        count(Number(totals[0])) +
        "."
      : gap?.peer
        ? gap.peer.name +
          " ranked #" +
          gap.peer.rank +
          " for “" +
          gap.q +
          "” on Google Maps; you ranked #" +
          gap.rank +
          "."
        : target?.depth
          ? "You didn’t appear in the first " + target.depth + " Maps results for “" + target.q + "”."
          : target?.rank
            ? "You ranked #" + target.rank + " for “" + target.q + "” on Google Maps."
            : "";
  const out: Source[] = [];
  function add(kind: Source["kind"], text: string[], locked = true) {
    out.push({ id: kind, kind, text, locked });
  }
  add("masthead", [owner, [city, market?.region].filter(Boolean).join(", "), stamp]);
  add(
    "title",
    [
      defend
        ? "You’re in the Google Maps top three for every service search. " +
          (defend.rank === 1 ? "Defend" : "Aim for") +
          " #1 for “" +
          defend.q +
          "”."
        : title || base[0].text[0],
    ],
    false,
  );
  const subtitle =
    [lead, pattern].filter(Boolean).join(" ") || base.find((b) => b.kind === "lead")?.text[0];
  if (subtitle) add("lead", [subtitle], false);
  if (hero && lines.length) add("maps", [hero.q, stamp, ...lines]);
  add(
    "contact",
    ["Give us 15 minutes", "We’ll walk you through the work we recommend and what each job involves."],
    false,
  );
  for (const { s, term } of issues) out.push(job(report, s, term?.q, term?.rank ?? 0, term?.depth ?? 0));
  if (queries.length)
    add(
      "ranks",
      groups.flatMap((g) =>
        g.rows
          .sort((a, b) => b.gap - a.gap)
          .flatMap((x) => [
            g.line,
            x.q,
            x.local,
            x.maps,
            x.web,
            x.peer?.name ?? "",
            x.peer ? String(x.peer.rank) : "",
          ]),
      ),
    );
  const recent = accounts.flatMap((a, i) => {
    const m = a.metrics.reviews_90d,
      v = metric(m);
    return v === null ? [] : [i === 0 ? "You" : a.name, String(v), m.lower_bound ? "at least" : "exact"];
  });
  if (recent.length) {
    const summary = totals
      .flatMap((v, i) =>
        v === null
          ? []
          : [
              (i ? accounts[i].name : "you") +
                " " +
                (accounts[i].metrics.review_count.lower_bound ? "at least " : "") +
                count(v),
            ],
      )
      .join("; ");
    add("reviews", [summary ? "Total Google reviews: " + summary + "." : "", ...recent]);
  }
  return out;
}
