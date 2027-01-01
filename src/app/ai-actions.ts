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
import { MAX_UPLOAD_BYTES, DocumentLimitError } from "@/lib/documents/limits";
import { assertForm16PdfLimits } from "@/lib/form16-import/pdf";
import { isGeminiConfigured, callGemini, parseJsonPayload } from "@/lib/ai/gemini";
import { AI_IMPORT_KINDS, type AiImportKind } from "@/lib/ai-import/schema";
import { isAiImportMime } from "@/lib/ai-import/errors";
import { extractAiImport } from "@/lib/ai-import/extract";
import { persistAiImport, reviewFromExtractions } from "@/lib/ai-import/persist";
import { fieldsFromEdits, linesFromEdits } from "@/lib/ai-import/parse";
import { applyConfirmedAiImport } from "@/lib/ai-import/apply";
import { loadMismatchRows, loadTipsSnapshot } from "@/lib/ai/return-context";
import { MISMATCH_EXPLAIN_SCHEMA } from "@/lib/ai/mismatch";
import { TIPS_EXPLAIN_SCHEMA } from "@/lib/ai/tips";
import { z } from "zod";

function failImport(returnId: string, code: string): never {
  redirect(`/returns/${returnId}/ai-import?error=${code}`);
}

export async function importAiDocumentAction(formData: FormData) {
  const session = await getSession();
  if (!session) redirect("/login");
  const returnId = String(formData.get("returnId") || "");
  const ret = await prisma.taxReturn.findFirst({ where: { id: returnId, userId: session.userId } });
  if (!ret) redirect("/dashboard");
  if (!isGeminiConfigured()) failImport(returnId, "unconfigured");
  if (!(await limitRequest(`ai-import:${session.userId}`, 10, 600_000)).ok) failImport(returnId, "rate");
  const kindRaw = String(formData.get("kind") || "");
  if (!(AI_IMPORT_KINDS as readonly string[]).includes(kindRaw)) failImport(returnId, "kind");
  const kind = kindRaw as AiImportKind;
  const file = formData.get("file");
  if (!(file instanceof File) || !file.size) failImport(returnId, "file");
  const bytes = Buffer.from(await file.arrayBuffer());
  const mime = sniffMime(bytes, file.name, file.type);
  if (!isAiImportMime(mime)) failImport(returnId, "invalid_type");
  if (bytes.length <= 0) failImport(returnId, "empty");
  if (bytes.length > MAX_UPLOAD_BYTES) failImport(returnId, "oversize");
  try {
    await assertForm16PdfLimits(bytes, mime);
  } catch (error) {
    if (error instanceof DocumentLimitError) failImport(returnId, "pages");
    throw error;
  }
  const key = newStorageKey(session.userId, file.name);
  try {
    await getStorage().put(key, bytes, mime);
  } catch {
    failImport(returnId, "storage");
  }
  const doc = await prisma.document.create({
    data: {
      userId: session.userId,
      returnId,
      kind,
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
    metadata: { kind, size: file.size, source: "ai-import" },
  });
  const extracted = await extractAiImport({ kind, bytes, mimeType: mime, fileName: file.name });
  if (!extracted.ok) {
    await persistAiImport({
      documentId: doc.id,
      returnId,
      userId: session.userId,
      kind,
      fields: [],
      lines: [],
      model: "",
      errorCode: extracted.error,
    });
    const detail = "detail" in extracted && typeof extracted.detail === "string" ? extracted.detail.slice(0, 180) : "";
    redirect(`/returns/${returnId}/ai-import?error=${extracted.error.toLowerCase()}${detail ? `&detail=${encodeURIComponent(detail)}` : ""}`);
  }
  await persistAiImport({
    documentId: doc.id,
    returnId,
    userId: session.userId,
    kind,
    fields: extracted.fields,
    lines: extracted.lines,
    model: "gemini-3.8-flash",
  });
  revalidatePath(`/returns/${returnId}/documents`);
  redirect(`/returns/${returnId}/ai-import/${doc.id}`);
}

export async function confirmAiImportAction(formData: FormData) {
  const session = await getSession();
  if (!session) redirect("/login");
  const returnId = String(formData.get("returnId") || "");
  const documentId = String(formData.get("documentId") || "");
  if (String(formData.get("confirm") || "") !== "1") {
    redirect(`/returns/${returnId}/ai-import/${documentId}?error=confirm`);
  }
  const doc = await prisma.document.findFirst({
    where: { id: documentId, userId: session.userId, returnId },
    include: { extractions: true },
  });
  if (!doc || !(AI_IMPORT_KINDS as readonly string[]).includes(doc.kind)) redirect("/dashboard");
  const kind = doc.kind as AiImportKind;
  const previous = reviewFromExtractions(kind, doc.extractions);
  const values: Record<string, string> = {};
  for (const field of previous.fields) values[field.key] = String(formData.get(field.key) || "");
  const lineCount = Number(formData.get("lineCount") || previous.lines.length);
  const lineForm: Record<string, string> = {};
  for (let i = 0; i < lineCount; i++) {
    for (const key of ["informationCode", "date", "description", "amount", "direction", "category"]) {
      lineForm[`line.${i}.${key}`] = String(formData.get(`line.${i}.${key}`) || "");
    }
  }
  const fields = fieldsFromEdits(kind, values, previous.fields);
  const lines = linesFromEdits(lineForm, lineCount);
  await applyConfirmedAiImport({
    returnId,
    userId: session.userId,
    documentId,
    kind,
    fields,
    lines,
  });
  await audit({ userId: session.userId, returnId, action: "AI_IMPORT_CONFIRMED", entity: "Document", entityId: documentId });
  revalidatePath(`/returns/${returnId}/income`);
  revalidatePath(`/returns/${returnId}/reconcile`);
  redirect(`/returns/${returnId}/income`);
}

const ExplainList = z.object({
  explanations: z.array(z.object({ id: z.string(), explanation: z.string(), suggestion: z.string() })),
});

export async function explainMismatchesAction(formData: FormData) {
  const session = await getSession();
  if (!session) redirect("/login");
  const returnId = String(formData.get("returnId") || "");
  const ret = await prisma.taxReturn.findFirst({ where: { id: returnId, userId: session.userId } });
  if (!ret) redirect("/dashboard");
  if (!isGeminiConfigured()) redirect(`/returns/${returnId}/reconcile?ai=unconfigured`);
  if (!(await limitRequest(`ai-explain:${session.userId}`, 12, 600_000)).ok) redirect(`/returns/${returnId}/reconcile?ai=rate`);
  const rows = await loadMismatchRows(returnId, session.userId);
  if (!rows.length) redirect(`/returns/${returnId}/reconcile?ai=none`);
  const generated = await callGemini({
    parts: [
      {
        text: `Explain each mismatch in plain language for an Indian taxpayer. Use only the numbers given. Do not change any figure. Suggest what to check. Severity is already computed.
Return JSON matching the schema.
Mismatches:
${JSON.stringify(rows)}`,
      },
    ],
    jsonSchema: MISMATCH_EXPLAIN_SCHEMA,
    timeoutMs: 30_000,
  });
  if (!generated.ok) {
    const detail = generated.detail ? `&detail=${encodeURIComponent(generated.detail.slice(0, 180))}` : "";
    redirect(`/returns/${returnId}/reconcile?ai=${generated.error.toLowerCase()}${detail}`);
  }
  const parsed = ExplainList.safeParse(parseJsonPayload(generated.text));
  if (!parsed.success) redirect(`/returns/${returnId}/reconcile?ai=ai_failed`);
  const q = new URLSearchParams({ ai: "ok", explain: JSON.stringify(parsed.data.explanations).slice(0, 3500) });
  redirect(`/returns/${returnId}/reconcile?${q.toString()}`);
}

const TipsExplain = z.object({ summary: z.string(), suggestions: z.array(z.string()) });

export async function explainTaxTipsAction(formData: FormData) {
  const session = await getSession();
  if (!session) redirect("/login");
  const returnId = String(formData.get("returnId") || "");
  const ret = await prisma.taxReturn.findFirst({ where: { id: returnId, userId: session.userId } });
  if (!ret) redirect("/dashboard");
  if (!isGeminiConfigured()) redirect(`/returns/${returnId}/summary?tips=unconfigured`);
  if (!(await limitRequest(`ai-tips:${session.userId}`, 8, 600_000)).ok) redirect(`/returns/${returnId}/summary?tips=rate`);
  const snapshot = await loadTipsSnapshot(returnId, session.userId);
  if (!snapshot) redirect(`/returns/${returnId}/summary?tips=ai_failed`);
  const generated = await callGemini({
    parts: [
      {
        text: `Explain this rules-engine tax comparison in plain language. Use only these computed numbers. Give lawful suggestions only. Do not invent deductions or amounts. This is not professional tax advice.
Return JSON matching the schema.
${JSON.stringify(snapshot)}`,
      },
    ],
    jsonSchema: TIPS_EXPLAIN_SCHEMA,
    timeoutMs: 30_000,
  });
  if (!generated.ok) {
    const detail = generated.detail ? `&detail=${encodeURIComponent(generated.detail.slice(0, 180))}` : "";
    redirect(`/returns/${returnId}/summary?tips=${generated.error.toLowerCase()}${detail}`);
  }
  const parsed = TipsExplain.safeParse(parseJsonPayload(generated.text));
  if (!parsed.success) redirect(`/returns/${returnId}/summary?tips=ai_failed`);
  const q = new URLSearchParams({
    tips: "ok",
    tipSummary: parsed.data.summary.slice(0, 1200),
    tipList: JSON.stringify(parsed.data.suggestions.slice(0, 6)).slice(0, 2000),
  });
  redirect(`/returns/${returnId}/summary?${q.toString()}`);
}
