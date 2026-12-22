/** Wording only: an observed absence is not an unavailable assessment. */
export function assessmentText(text: string, advisor: boolean) {
  return advisor
    ? text.replace(/\bnot (?:checked|evaluated)\b/gi, (term) =>
        term.startsWith("N") ? "Not assessed" : "not assessed",
      )
    : text;
}
