import { hasContact, safeBooking, type PublicDocument } from "./model";

function rows(text: string[], width: number) {
  return Array.from({ length: Math.floor(text.length / width) }, (_, i) =>
    text.slice(i * width, (i + 1) * width),
  );
}
export const noContact =
  "Add a booking link, email or phone under Brand to include a contact section. You can still send without one.";
// The approved block stream is the only input, including for exports from old links.
export function briefView({ brand, blocks }: PublicDocument) {
  const get = (kind: string) => blocks.find((b) => b.kind === kind)?.text ?? [];
  const [client, market, date] = get("masthead");
  const [term, observed, ...entries] = get("maps");
  const [summary, ...counts] = get("reviews");
  const [heading, intro] = get("contact");
  const jobs = blocks
    .filter((b) => b.kind === "issue")
    .map(({ text: [name, why, deliver, time, price] }) => ({
      name,
      why,
      deliver,
      extras: [time, price].filter(Boolean).join("  /  "),
    }));
  const ranks = rows(get("ranks"), 7);
  const scale = Math.max(10, ...ranks.map((r) => Number(r[3].replace("#", "")) || 0));
  const reviews = rows(counts, 3);
  const peak = Math.max(1, ...reviews.map((r) => Number(r[1])));
  const links = [
    ...(brand.booking && safeBooking(brand.booking)
      ? [{ label: "Pick a time", text: brand.booking, url: brand.booking }]
      : []),
    ...(brand.email ? [{ label: "Email", text: brand.email, url: "mailto:" + brand.email }] : []),
    ...(brand.phone
      ? [{ label: "Call", text: brand.phone, url: "tel:" + brand.phone.replace(/[^\d+]/g, "") }]
      : []),
  ];
  return {
    brand,
    byline: client ? ["Prepared for " + client, market, date].filter(Boolean).join(" · ") : "",
    title: get("title")[0],
    lead: get("lead")[0],
    term,
    saved: "Redrawn from the results we saved on " + observed + ". Not a screenshot.",
    places: rows(entries, 5).map(([type, no, name, rating, reviews]) => ({
      type,
      no,
      name:
        type === "absent"
          ? "Not in the first " + no + " results"
          : type === "gap"
            ? no + " more " + (no === "1" ? "business" : "businesses")
            : name,
      info: [
        rating && rating + " stars",
        reviews && reviews + (reviews === "1" ? " review" : " reviews"),
      ]
        .filter(Boolean)
        .join(" · "),
    })),
    contact: heading && hasContact(brand) ? { heading, intro, links } : null,
    jobs,
    workTitle: [
      "",
      "One job we would start with",
      "Two jobs we would start with",
      "Three jobs we would start with",
    ][jobs.length],
    rankTitle: "Where you show up in " + (ranks.length === 10 ? "ten" : ranks.length) + " searches",
    legend: "Google Maps, left is higher. Filled = you. Outline = a business ahead of you.",
    key: "Not in top N = not found in the N results checked. — = no usable data. Not assessed = not checked. Local is the map pack in search. Website is the first page of organic results.",
    ranks: ranks.map(([line, query, local, maps, web, peer, position], i) => {
      const rank = maps.startsWith("#") ? Number(maps.slice(1)) : 0;
      const dot = (n: number) => ((n - 1) / (scale - 1)) * 100;
      return {
        group: ranks[i - 1]?.[0] === line ? "" : line,
        query,
        local,
        maps,
        web,
        peer,
        position,
        rank,
        at: dot(rank),
        from: dot(Number(position)),
      };
    }),
    summary,
    recent: reviews.map(([name, v, kind], i) => ({
      tone:
        i || name !== "You"
          ? "peer"
          : kind === "exact" && reviews.some((r) => Number(r[1]) > Number(v))
            ? "behind"
            : "positive",
      name,
      label: (kind === "at least" ? "at least " : "") + Number(v).toLocaleString("en-US"),
      width: (100 * Number(v)) / peak,
    })),
    footer: "One local sample. Positions can change by day and by the searcher’s location.",
  };
}
