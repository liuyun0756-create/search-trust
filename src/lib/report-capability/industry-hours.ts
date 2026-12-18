import type { CapabilityReport } from "./generated/types";

const days = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"];

// Render only the two bound schedules. Do not print arbitrary HTML or extrapolate
// missing days and do not mistake an emergency phone line for opening hours.
function schedule(raw: string): string | null {
  const week = new Map<string, string>();
  if (raw.trimStart().startsWith("{")) {
    try {
      const spec = JSON.parse(raw);
      if (spec?.["@type"] !== "OpeningHoursSpecification" || !Array.isArray(spec.dayOfWeek)
        || ![spec.opens,spec.closes].every(time => typeof time === "string" && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time))) return null;
      for (const day of spec.dayOfWeek) {
        week.set(day.toLowerCase(), spec.opens === "00:00" && spec.closes === "23:59"
          ? "24 hours" : spec.opens + "–" + spec.closes);
      }
    } catch { return null; }
  } else {
    for (const line of raw.trim().split("\n")) {
      const pair = /^([a-z]+):\s*(Closed|Open 24 hours|\d{1,2}(:\d{2})?\s*[AP]M\s*[–-]\s*\d{1,2}(:\d{2})?\s*[AP]M)$/i.exec(line);
      if (!pair || week.has(pair[1].toLowerCase())) return null;
      week.set(pair[1].toLowerCase(), pair[2].toLowerCase().replace(/am|pm/g, v=>v.toUpperCase()));
    }
  }
  if (week.size !== 7 || !days.every(d => week.has(d))) return null;
  const weekday = week.get(days[0]);
  if (!days.slice(0,5).every(day => week.get(day) === weekday) || week.get(days[5]) !== week.get(days[6])) return null;
  const weekend = week.get(days[5]);
  if (weekday === weekend) return weekday === "24 hours" || weekday === "open 24 hours" ? "24/7" : weekday + " daily";
  return weekday + " on weekdays and " + (weekend === "closed" ? "closed" : weekend) + " on weekends";
}

export function hoursDifference(report: CapabilityReport) {
  const check = report.contact_checks?.find(c => c.field === "opening_hours" && c.status === "confirmed" && c.result === "mismatch");
  if (!check) return null;
  const bound = report.evidence.filter(item => check.evidence_ids.includes(item.id));
  const described = (source: string) => {
    const schedules = new Set(bound.filter(e => e.source_kind === source)
      .map(e => typeof e.value === "string" ? schedule(e.value) : null));
    return schedules.size === 1 ? [...schedules][0] : null;
  };
  const web = described("site"), google = described("public_gbp");
  return web && google && web !== google
    ? "Your website lists " + web + ", but your Google profile shows " + google + "."
    : null;
}
