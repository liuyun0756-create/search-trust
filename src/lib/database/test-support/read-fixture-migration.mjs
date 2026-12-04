import {readFile} from "node:fs/promises";
import {basename, dirname, resolve} from "node:path";

/** @param {string} filename */
export async function readFixtureMigration(filename) {
  const migration = await readFile(filename, "utf8");
  if (basename(filename) !== "20261123100000_pin_preflight_gbp_branch.sql") return migration;

  // Supabase grants EXECUTE to service_role by default in public. PGlite
  // starts without those grants. Load the production ACL after the older
  // v20 fixture audits and before the full-chain release/rollback tests.
  // Browser-test bundles run from an output directory. Resolve from the SQL input.
  const acl = await readFile(resolve(dirname(filename), "../../src/lib/database/test-support/acquisition-binding-production-acl.sql"), "utf8");
  return migration + "\n" + acl;
}
