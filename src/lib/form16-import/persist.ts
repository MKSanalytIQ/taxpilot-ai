import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { rebuildDocumentConflicts } from "@/lib/documents/conflicts";
import { HIGH } from "@/lib/documents/types";
import { pageRef } from "@/lib/documents/rupees";
import { FORM16_IMPORT_FIELDS, FORM16_IMPORT_PROMPT_VERSION } from "./fields";
import { FORM16_NORMALIZED_FIELDS } from "./prefill";
import { fieldsFromEditedValues, type Form16ReviewField } from "./parse";

export async function persistForm16Import(opts: {
  documentId: string;
  returnId: string;
  userId: string;
  fields: Form16ReviewField[];
  warnings: string[];
  model: string;
  errorCode?: string;
  errorMessage?: string;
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
          pageRef: pageRef(field.sourcePage),
          sourceText: "",
          extractionMethod: "AI",
          status: field.lowConfidence ? "NEEDS_REVIEW" : field.confidence >= HIGH ? "EXTRACTED" : "NEEDS_REVIEW",
        },
      });
      await prisma.taxFact.create({
        data: {
          returnId: opts.returnId,
          sourceDocumentId: opts.documentId,
          documentType: "FORM_16",
          field: field.key,
          normalizedTaxField: FORM16_NORMALIZED_FIELDS[field.key] || "",
          value: field.value,
          numericValue: field.numericValue ?? undefined,
          confidence: field.confidence,
          sourcePage: pageRef(field.sourcePage),
          sourceText: "",
          originalValue: field.value,
          status: "AI_EXTRACTED",
          verified: false,
        },
      });
    }
  }

  await rebuildDocumentConflicts(opts.returnId);
  const warningCode = opts.warnings[0] || "";
  await prisma.document.update({
    where: { id: opts.documentId },
    data: {
      kind: "FORM_16",
      status: opts.errorCode ? "FAILED" : "NEEDS_REVIEW",
      processedAt: new Date(),
      errorCode: opts.errorCode || warningCode,
      errorMessage: opts.errorMessage || "",
      extractorVersion: FORM16_IMPORT_PROMPT_VERSION,
      extractionConfig: "gemini-form16",
      promptVersion: FORM16_IMPORT_PROMPT_VERSION,
      aiProvider: opts.errorCode ? "" : "google-gemini",
      aiModel: opts.errorCode ? "" : opts.model,
    },
  });
  await audit({
    userId: opts.userId,
    returnId: opts.returnId,
    action: opts.errorCode ? "FORM16_AI_FAILED" : "FORM16_AI_EXTRACTED",
    entity: "Document",
    entityId: opts.documentId,
    metadata: { fields: opts.fields.filter((f) => !f.missing).length, warnings: opts.warnings.length },
  });
}

export function reviewFieldsFromExtractions(
  rows: Array<{
    fieldKey: string;
    extractedValue: string;
    numericValue: number | null;
    confidence: number;
    pageRef: string;
  }>,
): Form16ReviewField[] {
  const previous = FORM16_IMPORT_FIELDS.map((def) => {
    const row = rows.find((r) => r.fieldKey === def.key);
    return {
      key: def.key,
      label: def.label,
      group: def.group,
      kind: def.kind,
      value: row?.extractedValue || "",
      numericValue: row?.numericValue ?? null,
      confidence: row?.confidence ?? 0,
      sourcePage: row?.pageRef ? Number(row.pageRef) : null,
      missing: !row?.extractedValue,
      lowConfidence: true,
      invalid: false,
    };
  });
  const values = Object.fromEntries(previous.map((f) => [f.key, f.value]));
  return fieldsFromEditedValues(values, previous);
}
