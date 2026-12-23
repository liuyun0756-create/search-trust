import catalog from "@/lib/target-keywords/edition1.json";
import type { CapabilityReport, GbpComparisonRow, GbpMetric } from "../generated/types";
import { confirmedService, topic } from "./brief-services";
import { copyLimits, validCopy, type Source } from "./model";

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
  if (/\bnear me\b/i.test(q)) return false;
  const word = topic(q, city);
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
    const cid =
      typeof x.provider_cid === "string" && /^\d+$/.test(x.provider_cid) ? x.provider_cid : "";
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

// Prefer whole, shorter alternatives to clipping a name, a number or a URL.
function fit(max: number, ...options: (string | undefined)[]) {
  return options.find((t) => validCopy(t, max) && !!t.trim()) ?? "";
}

export function reviewReason(accounts: GbpComparisonRow[]) {
  for (const field of ["reviews_90d", "review_count"]) {
    const own = accounts[0]?.metrics[field];
    const value = metric(own);
    if (value === null || own.lower_bound || !own.sampled_at) continue;
    const peers = accounts
      .slice(1)
      .flatMap((a) => {
        const m = a.metrics[field],
          x = metric(m);
        if (
          x === null ||
          x <= value ||
          !m.sampled_at ||
          !(Math.abs(Date.parse(m.sampled_at) - Date.parse(own.sampled_at!)) <= 86400000)
        )
          return [];
        return [{ name: safe(a.name), x, bound: m.lower_bound }];
      })
      .sort((a, b) => b.x - a.x);
    if (!peers.length) continue;
    const peer = peers[0];
    const start =
      "You had " +
      count(value) +
      (field === "reviews_90d" ? " new reviews in 90 days; " : " total Google reviews; ");
    const end = " had " + (peer.bound ? "at least " : "") + count(peer.x) + ".";
    return fit(
      copyLimits.issue![1],
      peer.name ? start + peer.name + end : "",
      start + "one competitor" + end,
    );
  }
  return "";
}

function job(
  report: CapabilityReport,
  s: Source,
  query: string | undefined,
  rank: number,
  depth: number,
  existing: boolean,
  review: string,
) {
  const family = s.id.slice(6);
  const cleanQuery = query?.replace(/\bnear\s+me\b/gi, "").trim();
  const term = cleanQuery ? "“" + cleanQuery + "”" : "the service";
  let [what, why] = s.text;
  let deliverable = "A written checklist of the changes and a record of the checks performed.";
  if (family === "review_market") {
    why = review;
    what = "Ask for reviews after each job";
    deliverable = "A direct review link, a ready-to-send message and a one-page guide for your crew.";
  } else if (family === "organic_gap" || family === "service_gap") {
    what = (existing ? "Improve the landing page for " : "Create a service page for ") + term;
    deliverable = existing
      ? "Your service page rewritten around what customers ask for, with areas served and a clear way to book."
      : "A new service page built around what customers ask for, with areas served and a clear way to book.";
    if (family === "organic_gap") why = why.split(". That page")[0].replace(/\.?$/, ".");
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
  if (query && cleanQuery !== query && /^(Improve|Build|Create).*?\bpage\b/i.test(what)) {
    what = "Improve your " + (cleanQuery || "service") + " page";
  }
  what = what.replace(/\s*\bnear\s+me\b/gi, "").trim();
  const [nameLimit, whyLimit, deliverLimit] = copyLimits.issue!;
  const page = family === "organic_gap" || family === "service_gap";
  what = fit(
    nameLimit,
    what,
    page
      ? existing
        ? "Improve your service page"
        : "Create a service page"
      : family === "local_edge" || family.startsWith("maps_gap")
        ? "Improve your Google profile"
        : "Update the affected pages",
  );
  const fallback = rank
    ? "You ranked #" + rank + " on Google Maps."
    : depth
      ? "You did not appear in the first " + depth + " Maps results."
      : family === "restore_site"
        ? "A checked page had an access or indexing issue."
        : "The saved results show a discrepancy worth checking.";
  why = fit(whyLimit, why, fallback);
  if (!/\d/.test(why)) {
    const related = report.actions.find((a) => a.id.startsWith("ac_" + family + "_"))?.finding_ids
      .length;
    if (rank) why += " You ranked #" + rank + " on Google Maps.";
    else if (depth) why += " We checked " + depth + " Maps results.";
    else if (related)
      why += " Based on " + related + " saved " + (related === 1 ? "finding." : "findings.");
  }
  return {
    ...s,
    text: [
      what,
      fit(whyLimit, why, fallback),
      fit(deliverLimit, deliverable, "An itemized record of the completed changes."),
      "",
      "",
    ],
  };
}
export function briefSources(
  report: CapabilityReport,
  base: Source[],
  runs: unknown,
  servicePages: ReadonlySet<string> = new Set(),
): Source[] {
  const kw = report.keyword_visibility,
    n = report.customer_narrative;
  const market = report.input_manifest.target_market;
  const city = market?.city ?? "",
    snapshot = kw?.sample.snapshot_id ?? "";
  const accounts = report.gbp_comparison?.rows ?? [];
  const owner = fit(240, safe(accounts[0]?.name), base[0].text[0].split(" · ")[0], "Your business");
  const primary = topic(report.input_manifest.business.primary_service, city);
  const stamp = date(kw?.sample.observed_at ?? report.generated_at);
  const labels = base.find((s) => s.kind === "search")?.text ?? [];
  const queries = (kw?.rows ?? [])
    .filter((row) => validCopy(row.query) && !!row.query.trim())
    .map((row) => {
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
      const matched = saved.find((p) => refs.has(p.ref) && p.rank < rank);
      const winners = saved.filter((p) => p.rank === 1);
      const first = winners.length === 1 ? winners[0] : undefined;
      const customer = kw?.sample.selected_branch_ref;
      const peer =
        matched ??
        (rank > 1 &&
        first?.name &&
        first.cid &&
        customer &&
        first.cid !== customer &&
        !saved.some((p) => p.rank > 1 && p.cid === first.cid)
          ? first
          : undefined);
      const word = topic(q, city);
      const confirmed = confirmedService(report, q, servicePages);
      const trade =
        !!city &&
        q.toLowerCase().endsWith(" " + city.toLowerCase()) &&
        (word === primary ||
          catalog.plumbing_hvac.lines.some((l) => l.head.toLowerCase() === word) ||
          /^(electrician|electrical contractor)$/.test(word));
      return {
        q,
        line: group(q.toLowerCase().replace(city.toLowerCase(), "")),
        service: service(q, city),
        confirmed,
        trade,
        matched,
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
  const usable = (x: (typeof queries)[number]) =>
    !/\bnear me\b/i.test(x.q) && (x.rank > 3 || x.depth >= 10);
  const review = reviewReason(accounts);
  const issues = base
    .filter((s) => s.kind === "issue")
    .map((s) => ({
      s,
      term: queries.find((x) => s.text.slice(0, 2).some((t) => t.includes("“" + x.q + "”"))),
    }))
    .filter(({ s, term }) => {
      if (s.id === "issue:review_market") return !!review;
      if (s.id === "issue:service_gap") return !!term?.confirmed;
      return !term?.service || term.confirmed;
    });
  const actionable = issues.flatMap(({ term }) => (term && usable(term) ? [term] : []));
  const candidates = terms.filter((x) => x.confirmed && usable(x));
  const target =
    actionable.find((x) => x.service && x.confirmed) ??
    actionable.find((x) => x.trade) ??
    candidates.sort((a, b) => b.gap - a.gap)[0];
  const allTop = terms.length > 0 && terms.every((x) => x.rank > 0 && x.rank <= 3);
  const defend =
    allTop && !target ? terms.filter((x) => x.confirmed).sort((a, b) => b.rank - a.rank)[0] : undefined;
  const hero = target ?? defend;
  if (hero) issues.sort((a, b) => Number(b.term === hero) - Number(a.term === hero));
  const { title, lines } = hero
    ? mapCopy(
        hero.q,
        hero.rank,
        hero.depth,
        hero.saved,
        kw?.sample.selected_branch_ref ?? "",
        hero.refs,
      )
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
      g.rows.every((x) => x.rank > 1 && x.matched?.rank === 1),
  );
  const totals = accounts.map((a) => metric(a.metrics.review_count));
  const ahead = totals.findIndex(
    (t) =>
      t !== null &&
      totals[0] != null &&
      !accounts[0]?.metrics.review_count?.lower_bound &&
      t > totals[0],
  );
  const lead = strong?.wins
    ? "You made the Google Maps top three for " +
      strong.wins +
      " of " +
      strong.rows.length +
      " " +
      strong.line.toLowerCase() +
      " searches."
    : base.find(
        (x) => x.kind === "strength" && !queries.some((y) => y !== hero && x.text[0].includes(y.q)),
      )?.text[0];
  const gap = target;
  const pattern = sweep
    ? "In each of the " +
      sweep.rows.length +
      " " +
      sweep.line.toLowerCase() +
      " searches, a competitor ranked first on Google Maps."
    : ahead > 0
      ? accounts[ahead].name +
        (accounts[ahead].metrics.review_count.lower_bound ? " had at least " : " had ") +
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
  add("masthead", [owner, fit(240, [city, market?.region].filter(Boolean).join(", "), city), stamp]);
  const winTitle = "You’re in the Google Maps top three for every service search.";
  const mainTitle = defend
    ? winTitle + " " + (defend.rank === 1 ? "Defend" : "Aim for") + " #1 for “" + defend.q + "”."
    : title;
  const compactTitle = defend
    ? winTitle
    : target?.rank
      ? "You were #" + target.rank + " on Google Maps."
      : target
        ? "Your business wasn’t in the first " + target.depth + " Google Maps results."
        : "";
  add(
    "title",
    [
      fit(
        copyLimits.title![0],
        mainTitle,
        compactTitle,
        /\bnear me\b/i.test(base[0].text[0]) ? undefined : base[0].text[0],
        "Your local search results",
      ),
    ],
    false,
  );
  const subtitle = fit(
    copyLimits.lead![0],
    [lead, pattern].filter(Boolean).join(" "),
    lead,
    pattern,
    hero ? undefined : base.find((b) => b.kind === "lead")?.text[0],
  );
  if (subtitle) add("lead", [subtitle], false);
  if (hero && lines.length && lines.length <= 75) add("maps", [hero.q, stamp, ...lines]);
  add(
    "contact",
    ["Give us 15 minutes", "We’ll walk you through the work we recommend and what each job involves."],
    false,
  );
  // Compare work, not just searches: a profile and a page are different
  // deliverables even for the same term. Keep the headline job first.
  const seen = new Map<string, boolean>();
  let jobCount = 0;
  for (const { s, term } of issues) {
    const item = job(
      report,
      s,
      term?.q,
      term?.rank ?? 0,
      term?.depth ?? 0,
      !!term && servicePages.has(term.q),
      review,
    );
    const near = !!term && /\bnear\s+me\b/i.test(term.q);
    const action = /\bpage\b/i.test(item.text[0]) ? "page" : "profile";
    const key = term ? action + ":" + topic(term.q, city) : item.id;
    if (seen.has(key) && (near || seen.get(key))) continue;
    seen.set(key, near);
    out.push(item);
    if (++jobCount === 3) break;
  }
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
    return v === null || (i && !fit(1200, a.name))
      ? []
      : [i === 0 ? "You" : a.name, String(v), m.lower_bound ? "at least" : "exact"];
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
    add("reviews", [summary ? fit(1200, "Total Google reviews: " + summary + ".") : "", ...recent]);
  }
  return out;
}
