import type { SupabaseClient } from "@supabase/supabase-js";
import {
  canonicalDigest,
  canonicalJsonText,
} from "../../verified-analysis-v22/digest";
import type { DeliveryRevision } from "../generated/types";
import { blank, type Brand, type Snapshot, validBrand } from "./model";

export async function accountBrand(
  db: SupabaseClient,
  user: string,
): Promise<Brand> {
  const { data, error } = await db
    .from("delivery_brand_profiles")
    .select("brand")
    .eq("user_id", user)
    .maybeSingle();
  if (error || (data && !validBrand(data.brand))) throw Error("BRAND_INVALID");
  return data?.brand ?? blank;
}
export function verifySnapshot(snapshot: Snapshot, source: string) {
  if (
    snapshot.source_checksum !== source ||
    (snapshot.document?.format !== "client_presentation_v1" && snapshot.document?.format !== "client_presentation_v2") ||
    (snapshot.document.format==="client_presentation_v2") !== (snapshot.document.brand?.booking!==undefined) ||
    !validBrand(snapshot.document.brand) ||
    canonicalDigest(snapshot.document) !== snapshot.document_digest
  )
    throw Error("PRESENTATION_INVALID");
  return snapshot;
}
export async function savePresentation(
  db: SupabaseClient,
  content: DeliveryRevision,
  requestId: string,
  snapshot: Snapshot,
  saveDefault: boolean,
) {
  verifySnapshot(snapshot, content.source_checksum);
  const { data, error } = await db.rpc("save_client_presentation", {
    p_user_id: content.user_id,
    p_report_id: content.report_id,
    p_case_id: content.case_id,
    p_content: content,
    p_request_id: requestId,
    p_edits: snapshot.edits,
    p_default: saveDefault,
    p_canonical: canonicalJsonText(snapshot.document),
  });
  if (error?.message === "PRESENTATION_CONFLICT")
    throw Error("PRESENTATION_CONFLICT");
  if (error || !data) throw Error("PRESENTATION_SAVE_FAILED");
  return data;
}
