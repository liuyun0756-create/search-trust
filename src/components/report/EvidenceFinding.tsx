import type { CapabilityReadingDocument } from "@/lib/report-capability/reading-document";

type Finding = CapabilityReadingDocument["findings"][number];
type Evidence = CapabilityReadingDocument["evidence"];
const dateFormat = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
});
const channels = {
  maps: "Google Maps",
  local_pack: "Local results",
  organic: "Organic search",
};

function conclusion(f: Finding) {
  const fact = f.observed_fact;
  const search = f.target.match(/^(.+) · (maps|local_pack|organic) · /);
  if (search) {
    const label =
      search[1] + " · " + channels[search[2] as keyof typeof channels] + ": ";
    const hit = fact.match(/was observed at position (\d+)\b/);
    if (hit) return label + "you were #" + hit[1];
    const ahead = fact.match(
      /(\d+) confirmed competitor domains? had positions? ahead .*position (\d+)/,
    );
    if (ahead)
      return (
        label +
        ahead[1] +
        (ahead[1] === "1" ? " competitor ranked" : " competitors ranked") +
        " ahead of you (#" +
        ahead[2] +
        ")"
      );
    if (fact.includes("did not contain the client site domain"))
      return label + "your website wasn't listed in the results checked";
  }
  const error = fact.match(
    /^The saved response for (https?:\/\/\S+) had HTTP status (\d+)\./,
  );
  if (error) {
    let path = "This page";
    try {
      path = new URL(error[1]).pathname;
    } catch {
      /* Keep the HTTP observation. */
    }
    return (
      path +
      " returned " +
      (error[2] === "404" ? "a 404 (page not found)" : "HTTP " + error[2])
    );
  }
  const duplicate = fact.match(
    /contains (\d+) distinct final URLs with the same/,
  );
  if (duplicate) return duplicate[1] + " pages used the same page title";
  if (fact.includes("contains an explicit noindex token"))
    return "This page asks search engines not to list it";
  if (fact.includes("publish different opening hours"))
    return "Your website and Google profile list different opening hours";
  return fact
    .replace(/\s*\(rank_source=[^)]+\)/g, "")
    .replace(/\b(local_pack|service_detail|service_index)\b/g, (s) =>
      s.replaceAll("_", " "),
    )
    .split(/(?<=\.)\s+/)[0];
}

function evidenceLinks(f: Finding, evidence: Evidence) {
  const ids = new Set(f.evidence_ids);
  const urls = new Set<string>();
  for (const entry of evidence) {
    if (!ids.has(entry.id)) continue;
    for (const value of [
      entry.object,
      entry.field_path.endsWith("/url") ? entry.value : null,
    ]) {
      if (typeof value !== "string" || !/^https?:\/\//i.test(value)) continue;
      try {
        const url = new URL(value);
        if (!url.username && !url.password) urls.add(url.origin + url.pathname);
      } catch {
        /* Non-URL observations are not links. */
      }
    }
  }
  return [...urls];
}

export function EvidenceFinding({
  finding,
  evidence,
}: {
  finding: Finding;
  evidence: Evidence;
}) {
  const links = evidenceLinks(finding, evidence);
  const date = new Date(finding.observed_at);
  const location = finding.comparison_scope.split(" · ")[0];
  const place = /^-?\d+\.\d+\s*,\s*-?\d+\.\d+/.test(location) ? "" : location;
  return (
    <article className="rounded-xl border border-[#dce6d9] bg-white p-5 shadow-sm">
      <h2 className="break-words text-lg font-semibold">
        {conclusion(finding)}
      </h2>
      <p className="mt-1 text-sm text-[#50695d]">
        {[
          place,
          Number.isFinite(date.getTime()) ? dateFormat.format(date) : null,
        ]
          .filter(Boolean)
          .join(" · ")}
      </p>
      <details className="mt-3 text-sm">
        <summary className="cursor-pointer font-semibold text-[#295943]">
          Evidence for this finding
        </summary>
        {links.length ? (
          <ul className="mt-2 space-y-1">
            {links.map((url) => (
              <li key={url}>
                <a
                  className="break-all underline"
                  target="_blank"
                  rel="noopener noreferrer"
                  href={url}
                >
                  {url}
                </a>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2">
            No source link or screenshot was saved for this observation.
          </p>
        )}
      </details>
    </article>
  );
}
