import { z } from "zod";
import { parseAmount } from "@/lib/documents/rupees";
import { MEDIUM } from "@/lib/documents/types";
import { parseJsonPayload } from "@/lib/ai/gemini";
import { fieldsForKind, type AiImportKind } from "./schema";

const RawAmount = z
  .object({
    value: z.union([z.string(), z.number(), z.null()]).optional(),
    confidence: z.number().optional(),
  })
  .passthrough();

const RawLine = z
  .object({
    informationCode: z.union([z.string(), z.null()]).optional(),
    date: z.union([z.string(), z.null()]).optional(),
    description: z.union([z.string(), z.null()]).optional(),
    amount: z.union([z.string(), z.number(), z.null()]).optional(),
    direction: z.union([z.string(), z.null()]).optional(),
    category: z.union([z.string(), z.null()]).optional(),
    confidence: z.number().optional(),
  })
  .passthrough();

export type AiReviewField = {
  key: string;
  label: string;
  group: string;
  value: string;
  numericValue: number | null;
  confidence: number;
  missing: boolean;
  lowConfidence: boolean;
};

export type AiReviewLine = {
  index: number;
  informationCode: string;
  date: string;
  description: string;
  amount: string;
  numericValue: number | null;
  direction: string;
  category: string;
  confidence: number;
  lowConfidence: boolean;
};

export type AiImportParse =
  | { ok: true; fields: AiReviewField[]; lines: AiReviewLine[] }
  | { ok: false; error: string };

function amountOf(raw: unknown) {
  const parsed = RawAmount.safeParse(raw ?? {});
  const data = parsed.success ? parsed.data : {};
  const numeric =
    typeof data.value === "number" && Number.isFinite(data.value)
      ? Math.round(data.value)
      : parseAmount(data.value == null ? "" : String(data.value));
  const missing = numeric == null;
  const confidence = missing ? 0 : Math.min(1, Math.max(0, data.confidence ?? 0.5));
  return {
    value: missing ? "" : String(numeric),
    numericValue: numeric,
    confidence,
    missing,
    lowConfidence: missing || confidence < MEDIUM,
  };
}

export function parseAiImport(raw: unknown, kind: AiImportKind): AiImportParse {
  const data = typeof raw === "string" ? parseJsonPayload(raw) : raw;
  if (!data || typeof data !== "object" || Array.isArray(data)) return { ok: false, error: "AI_MALFORMED" };
  const record = data as { fields?: unknown; lines?: unknown };
  const fieldSource =
    record.fields && typeof record.fields === "object" && !Array.isArray(record.fields)
      ? (record.fields as Record<string, unknown>)
      : (record as Record<string, unknown>);
  const fields = fieldsForKind(kind).map((def) => ({
    key: def.key,
    label: def.label,
    group: def.group,
    ...amountOf(fieldSource[def.key]),
  }));
  const rawLines = Array.isArray(record.lines) ? record.lines.slice(0, 20) : [];
  const lines: AiReviewLine[] = [];
  for (const [index, item] of rawLines.entries()) {
    const parsed = RawLine.safeParse(item);
    if (!parsed.success) continue;
    const amount = amountOf({ value: parsed.data.amount ?? null, confidence: parsed.data.confidence });
    const description = String(parsed.data.description || "").trim();
    if (!description && amount.missing) continue;
    lines.push({
      index,
      informationCode: String(parsed.data.informationCode || "").trim(),
      date: String(parsed.data.date || "").trim(),
      description,
      amount: amount.value,
      numericValue: amount.numericValue,
      direction: String(parsed.data.direction || "").trim().toUpperCase(),
      category: String(parsed.data.category || "").trim().toUpperCase(),
      confidence: amount.confidence,
      lowConfidence: amount.lowConfidence || !description,
    });
  }
  if (fields.every((f) => f.missing) && !lines.length) return { ok: false, error: "AI_EMPTY" };
  return { ok: true, fields, lines };
}

export function fieldsFromEdits(kind: AiImportKind, values: Record<string, string>, previous: AiReviewField[]): AiReviewField[] {
  return fieldsForKind(kind).map((def) => {
    const prev = previous.find((f) => f.key === def.key);
    const raw = values[def.key] ?? prev?.value ?? "";
    const parsed = amountOf({ value: raw, confidence: raw.trim() === (prev?.value || "") ? prev?.confidence : 1 });
    return { key: def.key, label: def.label, group: def.group, ...parsed };
  });
}

export function linesFromEdits(form: Record<string, string>, count: number): AiReviewLine[] {
  const lines: AiReviewLine[] = [];
  for (let index = 0; index < count; index++) {
    const description = String(form[`line.${index}.description`] || "").trim();
    const amount = amountOf({ value: form[`line.${index}.amount`] || "", confidence: 1 });
    if (!description && amount.missing) continue;
    lines.push({
      index,
      informationCode: String(form[`line.${index}.informationCode`] || "").trim(),
      date: String(form[`line.${index}.date`] || "").trim(),
      description,
      amount: amount.value,
      numericValue: amount.numericValue,
      direction: String(form[`line.${index}.direction`] || "").trim().toUpperCase(),
      category: String(form[`line.${index}.category`] || "").trim().toUpperCase(),
      confidence: 1,
      lowConfidence: amount.missing || !description,
    });
  }
  return lines;
}
