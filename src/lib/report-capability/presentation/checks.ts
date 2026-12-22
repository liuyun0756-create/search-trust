import type { Edit, Source } from "./model";
import { customKind } from "./model";

const norm = (s: string) =>
  s
    .normalize("NFKC")
    .toLowerCase()
    .replace(/(\d),(?=\d{3}\b)/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
const names = (s: string) =>
  norm(s)
    .replace(/[^\p{L}\d]+/gu, " ")
    .trim();
const ordinals = [
  "",
  "first",
  "second",
  "third",
  "fourth",
  "fifth",
  "sixth",
  "seventh",
  "eighth",
  "ninth",
  "tenth",
];
function numbers(s: string): string[] {
  return (
    norm(s)
      .replace(
        /\b(choose|choosing|select|selecting|pick|picking) one(?=[.!?,;]|$)/g,
        "$1",
      )
      .replace(/\bzero\b/g, "0")
      .replace(
        /\b(first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth)\b(?! page)/g,
        (x) => "#" + ordinals.indexOf(x),
      )
      .replace(/\b(one|two|three|four|five|six|seven|eight|nine|ten)\b/g, (x) =>
        String(
          "zero one two three four five six seven eight nine ten"
            .split(" ")
            .indexOf(x),
        ),
      )
      .match(/(?:at least |[$#])?\d+(?:\.\d+)?(?:%|st|nd|rd|th)?/g) ?? []
  );
}
function table(s?: Source) {
  if (!s?.columns) return [];
  const cells = s.text.slice(2),
    width = s.columns;
  return Array.from({ length: cells.length / width }, (_, i) =>
    cells.slice(i * width, (i + 1) * width),
  );
}
export function warnings(sources: Source[], edit: Edit): string[] {
  const src = sources.find((s) => s.id === edit.id),
    notes = new Set<string>();
  if (customKind(edit.id))
    notes.add("Added by advisor — verify this statement.");
  if (src?.incomplete) {
    const missing=src.columns?table(src).slice(1).filter(row=>row.slice(1).some(v=>v==="—"||/not assessed|not checked/i.test(v))).map(row=>row[0]).slice(0,4):[];
    notes.add(missing.length?"Missing observations: "+missing.join(", ")+".":src.kind==="search"?
      "At least one position lacks a checked result or source reference.":src.kind==="lead"?
      "No linked position or review count supports this summary.":"Check the supporting action and its source references.");
  }
  const [headers = [], ...metrics] = table(
    sources.find((s) => s.kind === "comparison"),
  );
  const [, ...search] = table(sources.find((s) => s.kind === "search"));
  const businesses = headers.slice(1);
  if(sources[0]?.kind==="masthead"){
    businesses.push(sources[0].text[0]);
    const rows=sources.find(x=>x.kind==="ranks")?.text??[];
    for(let i=0;i<rows.length;i+=7){
      search.push(rows.slice(i+1,i+5));
      if(rows[i+5])businesses.push(rows[i+5]);
    }
    const places=sources.find(x=>x.kind==="maps")?.text??[];
    for(let i=4;i<places.length;i+=5)if(places[i])businesses.push(places[i]);
  }
  edit.text.forEach((line, i) => {
    const original = src?.text[i] ?? "";
    if (line === original) return;
    if(sources[0]?.kind==="masthead" && src?.kind==="issue" && i>=3)return;
    const value = norm(line),
      before = norm(original);
    const warn = (message: string) =>
      notes.add(
        message +
          " Your text: " +
          line +
          (original ? " Saved: " + original : ""),
      );
    const referenced = businesses.filter((name) =>
      names(value).includes(names(name)),
    );
    const known = businesses.map(names);
    if (
      src?.kind === "title" && sources[0]?.kind!=="masthead" &&
      businesses.length &&
      !names(line).includes(known[0])
    )
      warn("Check the business name.");
    if (
      src?.kind === "comparison" &&
      i > 2 &&
      i < 2 + (src.columns ?? 0) &&
      names(line) !== names(original)
    )
      warn("Business column changed.");
    if (
      src?.kind === "search" &&
      i >= 6 &&
      (i - 2) % 4 === 0 &&
      value !== before
    )
      warn("The search term changed.");
    if (
      businesses.some(
        (name) =>
          names(value).includes(names(name)) !==
          names(before).includes(names(name)),
      )
    )
      warn("Verify the business and its figures.");
    for (const term of line.match(
      /\b[A-Z][\w&'-]*(?:\s+[A-Z][\w&'-]*){1,5}/g,
    ) ?? []) {
      if (
        !known.some((n) => n.includes(names(term))) &&
        !names(original).includes(names(term)) &&
        !search.some((row) => names(row[0]).includes(names(term))) &&
        term !== "Google Maps"
      )
        warn(`Unmatched name: ${term}.`);
    }
    // Do not read digits inside a query, page path or a licence as a rank.
    const rankText = search
      .map((r) => norm(r[0]))
      .sort((a, b) => b.length - a.length)
      .reduce((v, q) => v.replaceAll(q, " "), value)
      .replace(/(?:https?:\/\/|\/)\S+|\blicen[cs]e\s*#\d+/g, "");
    const rank = rankText.match(
      /(?:#|position\s+|rank(?:ed)?\s+)(\d+)|(\d+)(?:st|nd|rd|th)\b|\b(first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth)\b(?! page)/,
    );
    const channel = /\bmaps\b/.test(value)
      ? 2
      : /local results|local pack|map pack/.test(value)
        ? 1
        : /organic/.test(value)
          ? 3
          : 0;
    const top = rankText.match(/\btop (three|3|five|5|ten|10)\b/);
    if (top && !channel) warn("Check the ranking channel.");
    if ((rank || top) && channel) {
      const queries = search.filter((row) => value.includes(norm(row[0])));
      const longest = Math.max(...queries.map((row) => row[0].length));
      const rows = queries.filter((row) => row[0].length === longest);
      const expected = rows[0]?.[channel]?.match(/^#(\d+)/)?.[1];
      if (
        rows.length !== 1 ||
        !expected ||
        (rank &&
          Number(expected) !==
            Number(rank[1] ?? rank[2] ?? ordinals.indexOf(rank[3]))) ||
        (top &&
          Number(expected) <= Number(numbers(top[1])[0]) ===
            /\b(?:outside|not in|below) (?:the )?top /.test(rankText))
      )
        warn(
          expected
            ? `Saved position: #${expected}.`
            : "No matching sampled position.",
        );
    }
    if (rank && src?.kind === "lead" && !channel)
      warn("Check the ranking channel.");
    const saved = numbers(original);
    // Only use the customer's exact metric, never a coincidentally equal
    // number in another row or competitor column.
    if (
      customKind(edit.id) &&
      !referenced.length &&
      /\b(?:we found|your website has)\b.*\bdiscount offers?\b/.test(value)
    ) {
      const count = metrics.find((row) => row[0] === "Discount offers")?.[1];
      if (count && /^\d+$/.test(count)) saved.push(count);
    }
    const changed = numbers(line).some((n) => {
      const j = saved.indexOf(n);
      if (j < 0) return true;
      saved.splice(j, 1);
      return false;
    });
    if (
      changed ||
      (/at least/.test(before) && !value.includes("at least")) ||
      (numbers(line).length &&
        /reviews?|stars?|rating|days?|%|\$/.test(before) &&
        [...before.matchAll(/\b(reviews?|stars?|rating|days?)\b/g)].some(
          (m) => !value.includes(m[1].replace(/s$/, "")),
        ))
    )
      warn("A figure, unit or lower bound differs from the evidence.");
    const absenceRephrased =
      src?.kind === "lead" &&
      /\bwas(?:n[’']t| not) on the first page of organic results\b/.test(
        value,
      ) &&
      search.some(
        (row) =>
          value.includes(norm("“" + row[0] + "”")) &&
          /^(?:Not seen on the sampled first page|Not in top \d+)\b/i.test(row[3]),
      );
    if (
      (/not assessed|not seen|^not in top \d+\b/i.test(before) || (src?.kind === "search" && before === "—")) &&
      !/not assessed|not seen|^not in top \d+\b/i.test(line) &&
      !absenceRephrased
    )
      warn("The sample did not establish this result.");
    if (
      src?.kind === "comparison" &&
      i >= 2 + (src.columns ?? 0) &&
      (i - 2) % (src.columns ?? 1) === 0 &&
      names(line) !== names(original)
    )
      warn("The comparison measure changed.");
    if (/reviews?/.test(value)) {
      const count = metrics.find((m) => m[0] === "Total reviews");
      const subject = referenced[0] ?? businesses[0];
      const claim = value.match(/(\d+)\s+(?:google )?reviews?\b/);
      const observed = count?.[headers.indexOf(subject)];
      if (observed && claim && norm(observed) !== claim[1])
        warn(`Check review count for ${subject}: ${observed}.`);
    }
  });
  return [...notes];
}
