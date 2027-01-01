import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { normalizedTaxField } from "@/lib/documents/mapping";
import type { AiImportKind } from "./schema";
import type { AiReviewField, AiReviewLine } from "./parse";
import { fieldsForKind } from "./schema";
import { parseAiImport } from "./parse";

export async function persistAiImport(opts: {
  documentId: string;
  returnId: string;
  userId: string;
  kind: AiImportKind;
  fields: AiReviewField[];
  lines: AiReviewLine[];
  model: string;
  errorCode?: string;
}) {
  await prisma.documentExtraction.deleteMany({ where: { documentId: opts.documentId } });
  await prisma.taxFact.deleteMany({ where: { sourceDocumentId: opts.documentId } });
  if (!opts.errorCode) {
    for (const field of opts.fields) {
      if (field.missing) continue;
      await prisma.documentExtraction.create({
        data: {
          documentId: opts.documentId,
          fieldKey: field.key,
          extractedValue: field.value,
          originalValue: field.value,
          numericValue: field.numericValue ?? undefined,
          confidence: field.confidence,
          extractionMethod: "AI",
          status: field.lowConfidence ? "NEEDS_REVIEW" : "EXTRACTED",
        },
      });
      const mapped = opts.kind === "BANK_STATEMENT" ? "" : normalizedTaxField(opts.kind === "TIS" ? "TIS" : "AIS", field.key);
      await prisma.taxFact.create({
        data: {
          returnId: opts.returnId,
          sourceDocumentId: opts.documentId,
          documentType: opts.kind,
          field: field.key,
          normalizedTaxField: mapped,
          value: field.value,
          numericValue: field.numericValue ?? undefined,
          confidence: field.confidence,
          originalValue: field.value,
          status: "AI_EXTRACTED",
          verified: false,
        },
      });
    }
    for (const line of opts.lines) {
      await prisma.documentExtraction.create({
        data: {
          documentId: opts.documentId,
          fieldKey: `line.${line.index}`,
          extractedValue: JSON.stringify(line),
          originalValue: JSON.stringify(line),
          numericValue: line.numericValue ?? undefined,
          confidence: line.confidence,
          extractionMethod: "AI",
          status: line.lowConfidence ? "NEEDS_REVIEW" : "EXTRACTED",
          sourceText: [line.informationCode, line.date, line.description, line.direction, line.category].filter(Boolean).join(" · ").slice(0, 500),
        },
      });
    }
  }
  await prisma.document.update({
    where: { id: opts.documentId },
    data: {
      kind: opts.kind,
      status: opts.errorCode ? "FAILED" : "NEEDS_REVIEW",
      processedAt: new Date(),
      errorCode: opts.errorCode || "",
      errorMessage: opts.errorCode || "",
      extractorVersion: "ai-import-v1",
      extractionConfig: "gemini-ai-import",
      promptVersion: "ai-import-v1",
      aiProvider: opts.errorCode ? "" : "google-gemini",
      aiModel: opts.errorCode ? "" : opts.model,
    },
  });
  await audit({
    userId: opts.userId,
    returnId: opts.returnId,
    action: opts.errorCode ? "AI_IMPORT_FAILED" : "AI_IMPORT_EXTRACTED",
    entity: "Document",
    entityId: opts.documentId,
    metadata: { kind: opts.kind, fields: opts.fields.filter((f) => !f.missing).length, lines: opts.lines.length },
  });
}

export function reviewFromExtractions(
  kind: AiImportKind,
  rows: Array<{ fieldKey: string; extractedValue: string; numericValue: number | null; confidence: number }>,
) {
  const fieldsObj: Record<string, { value: string; confidence: number }> = {};
  const lines: unknown[] = [];
  for (const row of rows) {
    if (row.fieldKey.startsWith("line.")) {
      try {
        lines.push(JSON.parse(row.extractedValue));
      } catch {
        lines.push({ description: row.extractedValue, amount: row.numericValue, confidence: row.confidence });
      }
    } else {
      fieldsObj[row.fieldKey] = { value: row.extractedValue, confidence: row.confidence };
    }
  }
  const parsed = parseAiImport({ fields: fieldsObj, lines }, kind);
  if (parsed.ok) return parsed;
  return {
    ok: true as const,
    fields: fieldsForKind(kind).map((def) => ({
      key: def.key,
      label: def.label,
      group: def.group,
      value: "",
      numericValue: null,
      confidence: 0,
      missing: true,
      lowConfidence: true,
    })),
    lines: [],
  };
}
