/** Server-only authorization. Neither the list nor a request flag is sent to the client. */
export function localGridAccount(userId: string): boolean {
  if (process.env.V22_LOCAL_GRID_ENABLED !== "true" || !userId.trim()) return false;
  const list = (process.env.LOCAL_GRID_ACCOUNT_IDS ?? "").trim();
  return list === "all" || list.split(",").some((id) => id.trim() === userId);
}
