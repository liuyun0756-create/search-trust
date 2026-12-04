import {readFile} from "node:fs/promises";
import {basename} from "node:path";

/** @param {string} filename */
export async function readFixtureMigration(filename) {
  const migration = await readFile(filename, "utf8");
  if (basename(filename) !== "20261123100000_pin_preflight_gbp_branch.sql") return migration;

  // Supabase grants EXECUTE to service_role by default in public. PGlite
  // starts without those grants. Load the production ACL after the older
  // v20 fixture audits and before the full-chain release/rollback tests.
  const acl = await readFile(new URL("./acquisition-binding-production-acl.sql", import.meta.url), "utf8");
  return migration + "\n" + acl;
}
