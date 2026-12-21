import { renderToBuffer } from "@react-pdf/renderer";
import { PresentationPDF } from "@/components/report/pdf/PresentationPDF";
import { getCurrentUser } from "@/lib/auth";
import { createServerClient } from "@/lib/supabase";
import { isLocalE2ETestMode } from "@/lib/e2e-v22/config";
import {
  readBody,
  DELIVERY_HEADERS,
} from "@/lib/report-capability/delivery-handler";
import { CapabilityRepository } from "@/lib/report-capability/repository";
import { loadCapabilityOwnerDocument } from "@/lib/report-capability/owner-document";
import {
  preparePresentation,
  checkApproval,
} from "@/lib/report-capability/presentation/prepare";
import type { Sheet } from "@/lib/report-capability/presentation/model";
import { savePresentation } from "@/lib/report-capability/presentation/store";
const respond = (value: unknown, status = 200) =>
  Response.json(value, { status, headers: DELIVERY_HEADERS });
const fail = (status: number) =>
  respond({ error: "Unable to save this version." }, status);
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string; reportId: string }> },
) {
  const origin = request.headers.get("origin");
  if (
    (origin && origin !== new URL(request.url).origin) ||
    request.headers.get("sec-fetch-site") === "cross-site"
  )
    return fail(403);
  if (
    process.env.V22_CAPABILITY_DISPATCH_ENABLED !== "true" ||
    isLocalE2ETestMode()
  )
    return fail(404);
  const user = await getCurrentUser();
  if (!user) return fail(401);
  const { id, reportId } = await params;
  if (!uuid.test(id) || !uuid.test(reportId)) return fail(404);
  const body = await readBody(request).catch(() => null);
  if (
    !body ||
    typeof body.requestId !== "string" ||
    !uuid.test(body.requestId) ||
    !Number.isSafeInteger(body.expected) ||
    typeof body.asDefault !== "boolean"
  )
    return fail(400);
  const op = body.operation;
  if (op !== "proof" && op !== "preview" && op !== "draft" && op !== "approve")
    return fail(400);
  try {
    const db = createServerClient();
    const owner = await loadCapabilityOwnerDocument(
      new CapabilityRepository(db),
      user.userId,
      id,
      reportId,
      true,
    );
    if (!owner?.inline || !owner.candidateReport) return fail(404);
    if (owner.deliveryRevision !== body.expected) return fail(409);
    const content = {
      ...owner.editable,
      status: op === "approve" ? ("approved" as const) : ("draft" as const),
    };
    const prepared = await preparePresentation(
      owner.candidateReport,
      content,
      body.sheet as Sheet,
      owner.sources,
    ).catch(() => null);
    if (!prepared) return fail(422);
    const { snapshot, preview } = prepared;
    if (op === "preview") return respond(preview);
    if (op === "proof") {
      if (body.digest !== preview.digest) return fail(409);
      const buffer = await renderToBuffer(PresentationPDF(snapshot.document));
      return new Response(new Uint8Array(buffer), {
        headers: {
          ...DELIVERY_HEADERS,
          "Content-Type": "application/pdf",
          "Content-Disposition":
            'attachment; filename="Client-Report-proof.pdf"',
        },
      });
    }
    if (op === "approve" && !checkApproval(preview, body.digest, body.ack))
      return fail(409);
    if (op === "approve" && preview.technical)
      snapshot.edits.technicalReviewed = true;
    const revisionId = await savePresentation(
      db,
      content,
      body.requestId,
      snapshot,
      body.asDefault,
    );
    return respond({ revisionId }, 201);
  } catch (e) {
    return fail(
      e instanceof Error && e.message === "PRESENTATION_CONFLICT" ? 409 : 503,
    );
  }
}
