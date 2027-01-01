"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { limitRequest } from "@/lib/rate-limit";
import { audit } from "@/lib/audit";
import { getStorage, newStorageKey } from "@/lib/providers/storage";
import { documentSha256 } from "@/lib/documents/persistExtraction";
import { sniffMime } from "@/lib/documents/magic";
import { MAX_UPLOAD_BYTES } from "@/lib/documents/limits";
import { DocumentLimitError } from "@/lib/documents/limits";
import { extractForm16WithAi } from "@/lib/form16-import/extract";
import { isForm16AiConfigured } from "@/lib/form16-import/gemini";
import { isForm16ImportMime } from "@/lib/form16-import/errors";
import { persistForm16Import, reviewFieldsFromExtractions } from "@/lib/form16-import/persist";
import { assertForm16PdfLimits } from "@/lib/form16-import/pdf";
import { fieldsFromEditedValues } from "@/lib/form16-import/parse";
import { applyConfirmedForm16Import } from "@/lib/form16-import/apply";
import { FORM16_IMPORT_FIELDS } from "@/lib/form16-import/fields";

function fail(returnId: string, code: string): never {
  redirect(`/returns/${returnId}/form16-import?error=${code}`);
}

export async function importForm16Action(formData: FormData) {
  const session = await getSession();
  if (!session) redirect("/login");
  const returnId = String(formData.get("returnId") || "");
  const ret = await prisma.taxReturn.findFirst({
    where: { id: returnId, userId: session.userId },
    include: { user: { include: { profile: true } } },
  });
  if (!ret) redirect("/dashboard");
  if (!isForm16AiConfigured()) fail(returnId, "unconfigured");
  if (!(await limitRequest(`form16-import:${session.userId}`, 10, 600_000)).ok) fail(returnId, "rate");

  const file = formData.get("file");
  if (!(file instanceof File) || !file.size) fail(returnId, "file");
  const bytes = Buffer.from(await file.arrayBuffer());
  const mime = sniffMime(bytes, file.name, file.type);
  if (!isForm16ImportMime(mime)) fail(returnId, "invalid_type");
  if (bytes.length <= 0) fail(returnId, "empty");
  if (bytes.length > MAX_UPLOAD_BYTES) fail(returnId, "oversize");
  try {
    await assertForm16PdfLimits(bytes, mime);
  } catch (error) {
    if (error instanceof DocumentLimitError) fail(returnId, "pages");
    throw error;
  }

  const key = newStorageKey(session.userId, file.name);
  try {
    await getStorage().put(key, bytes, mime);
  } catch {
    fail(returnId, "storage");
  }

  const doc = await prisma.document.create({
    data: {
      userId: session.userId,
      returnId,
      kind: "FORM_16",
      fileName: file.name,
      mimeType: mime,
      sizeBytes: file.size,
      storageKey: key,
      sha256: documentSha256(bytes),
      status: "PROCESSING",
    },
  });
  await audit({
    userId: session.userId,
    returnId,
    action: "UPLOAD",
    entity: "Document",
    entityId: doc.id,
    metadata: { kind: "FORM_16", size: file.size, source: "form16-ai-import" },
  });

  const extracted = await extractForm16WithAi({
    bytes,
    mimeType: mime,
    fileName: file.name,
    returnAssessmentYear: ret.assessmentYear,
    profilePan: ret.user.profile?.pan,
  });

  if (!extracted.ok) {
    const code = extracted.error === "TIMEOUT" ? "TIMEOUT" : extracted.error;
    await persistForm16Import({
      documentId: doc.id,
      returnId,
      userId: session.userId,
      fields: [],
      warnings: [],
      model: "",
      errorCode: code,
      errorMessage: code,
    });
    revalidatePath(`/returns/${returnId}/documents`);
    const detail = "detail" in extracted && typeof extracted.detail === "string" ? extracted.detail.slice(0, 180) : "";
    redirect(`/returns/${returnId}/form16-import?error=${code.toLowerCase()}${detail ? `&detail=${encodeURIComponent(detail)}` : ""}`);
  }

  await persistForm16Import({
    documentId: doc.id,
    returnId,
    userId: session.userId,
    fields: extracted.fields,
    warnings: extracted.warnings.map((w) => w.code),
    model: extracted.model,
  });
  revalidatePath(`/returns/${returnId}/documents`);
  redirect(`/returns/${returnId}/form16-import/${doc.id}`);
}

export async function confirmForm16ImportAction(formData: FormData) {
  const session = await getSession();
  if (!session) redirect("/login");
  const returnId = String(formData.get("returnId") || "");
  const documentId = String(formData.get("documentId") || "");
  if (String(formData.get("confirm") || "") !== "1") {
    redirect(`/returns/${returnId}/form16-import/${documentId}?error=confirm`);
  }
  const doc = await prisma.document.findFirst({
    where: { id: documentId, userId: session.userId, returnId, kind: "FORM_16" },
    include: { extractions: true },
  });
  if (!doc) redirect("/dashboard");
  const previous = reviewFieldsFromExtractions(doc.extractions);
  const values: Record<string, string> = {};
  for (const field of FORM16_IMPORT_FIELDS) {
    values[field.key] = String(formData.get(field.key) || "");
  }
  const fields = fieldsFromEditedValues(values, previous);
  const applied = await applyConfirmedForm16Import({
    returnId,
    userId: session.userId,
    documentId,
    fields,
    updatePan: String(formData.get("updatePan") || "") === "1",
  });
  if (!applied.ok) redirect("/dashboard");
  await audit({
    userId: session.userId,
    returnId,
    action: "FORM16_AI_CONFIRMED",
    entity: "Document",
    entityId: documentId,
  });
  revalidatePath(`/returns/${returnId}/income`);
  revalidatePath(`/returns/${returnId}/deductions`);
  revalidatePath(`/returns/${returnId}/profile`);
  revalidatePath(`/returns/${returnId}/documents`);
  redirect(`/returns/${returnId}/income`);
}
