import { expect } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import {
  canonicalDigest,
  canonicalJsonText,
} from "../../verified-analysis-v22/digest";
import { validateCapabilityReport } from "../../report-capability/validate";
import { initialCapabilityRevision } from "../../report-capability/revision";
import { blank } from "../../report-capability/presentation/model";
import { rpc } from "./acquisition-binding.mjs";

export async function verifyPresentation(
  db: PGlite,
  raw: unknown,
  source: unknown,
) {
  const check = validateCapabilityReport(source);
  if (!check.ok) throw Error("Missing v24 report");
  const report = check.report;
  // Matrix retimes the SQL input. Keep its exact persisted checksum, not the original fixture digest.
  const draft = {
    ...initialCapabilityRevision(report),
    source_checksum: canonicalDigest(raw),
  };
  const doc = {
    format: "client_presentation_v1",
    brand: blank,
    blocks: [{ kind: "title", text: ["Initial"] }],
  };
  const params = {
    p_user_id: draft.user_id,
    p_case_id: draft.case_id,
    p_report_id: report.id,
    p_content: draft,
    p_request_id: crypto.randomUUID(),
    p_default: true,
    p_canonical: canonicalJsonText(doc),
    p_edits: { items: [] },
  };
  await db.exec("savepoint independent_delivery");
  const save = (args: typeof params) =>
    rpc(db, "save_client_presentation", args);
  const id = await save(params);
  expect(await save(params)).toBe(id);
  expect(
    (
      await db.query(
        "select document from delivery_presentations where revision_id=$1",
        [id],
      )
    ).rows,
  ).toEqual([{ document: doc }]);
  async function reject(extra: Partial<typeof params>, reason: string) {
    await db.exec("savepoint invalid_delivery");
    await expect(save({ ...params, ...extra })).rejects.toThrow(reason);
    await db.exec("rollback to savepoint invalid_delivery");
  }
  await reject(
    { p_user_id: crypto.randomUUID() },
    "CAPABILITY_REPORT_NOT_FOUND",
  );
  await reject(
    { p_case_id: crypto.randomUUID() },
    "CAPABILITY_REPORT_NOT_FOUND",
  );
  await reject({ p_request_id: crypto.randomUUID() }, "PRESENTATION_CONFLICT");
  await reject({ p_canonical: "{}" }, "PRESENTATION_INVALID");
  const approved = await save({
    ...params,
    p_request_id: crypto.randomUUID(),
    p_content: { ...draft, status: "approved", expected_revision: 1 },
  });
  const token = "a".repeat(64);
  await rpc(db, "create_v22_capability_share", {
    p_user_id: draft.user_id,
    p_case_id: draft.case_id,
    p_report_id: report.id,
    p_revision_id: approved,
    p_token_hash: token,
  });
  await save({
    ...params,
    p_request_id: crypto.randomUUID(),
    p_content: { ...draft, expected_revision: 2 },
  });
  expect(
    await rpc(db, "resolve_v22_capability_share", { p_token_hash: token }),
  ).toMatchObject({ revision_id: approved });
  await db.exec(
    "set constraints require_delivery_successor immediate; set constraints require_delivery_successor deferred",
  );
  await db.exec(
    "rollback to savepoint independent_delivery; release savepoint independent_delivery",
  );
}
