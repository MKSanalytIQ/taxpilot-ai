import { z } from "zod";
import { parseAmount } from "@/lib/documents/rupees";
import { isValidPanFormat, isValidTanFormat } from "@/lib/documents/extractors/form16";
import { MEDIUM } from "@/lib/documents/types";
import { FORM16_IMPORT_FIELDS, type Form16FieldDef } from "./fields";

const RawField = z
  .object({
    value: z.union([z.string(), z.number(), z.null()]).optional(),
    confidence: z.number().optional(),
    sourcePage: z.number().int().nullable().optional(),
    sourceText: z.string().optional(),
  })
  .passthrough();

const RawExtraction = z.record(z.string(), z.unknown());

export type Form16ReviewField = {
  key: string;
  label: string;
  group: string;
  kind: Form16FieldDef["kind"];
  value: string;
  numericValue: number | null;
  confidence: number;
  sourcePage: number | null;
  missing: boolean;
  lowConfidence: boolean;
  invalid: boolean;
};

export type Form16ParseResult =
  | { ok: true; fields: Form16ReviewField[] }
  | { ok: false; error: string };

function stripFences(raw: string) {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return fenced ? fenced[1].trim() : trimmed;
}

export function parseModelJson(raw: unknown): unknown {
  if (raw == null) return null;
  if (typeof raw === "object") return raw;
  if (typeof raw !== "string") return null;
  try {
    return JSON.parse(stripFences(raw));
  } catch {
    return null;
  }
}

function clampConfidence(n: number | undefined, hasValue: boolean) {
  if (!hasValue) return 0;
  if (n == null || !Number.isFinite(n)) return 0.5;
  return Math.min(1, Math.max(0, n));
}

function normalizeYear(raw: string) {
  const m = raw.replace(/\s+/g, "").match(/^(20\d{2})-?(\d{2})$/);
  if (!m) return raw.trim();
  return `${m[1]}-${m[2]}`;
}

function normalizeRegime(raw: string) {
  const t = raw.trim().toUpperCase();
  if (!t) return "";
  if (t.includes("OLD")) return "OLD";
  if (t.includes("NEW") || t.includes("115BAC")) return "NEW";
  return raw.trim();
}

function asText(value: string | number | null | undefined) {
  if (value == null) return "";
  return String(value).trim();
}

function fieldFromRaw(def: Form16FieldDef, raw: unknown): Form16ReviewField {
  const parsed = RawField.safeParse(raw ?? {});
  const data = parsed.success ? parsed.data : {};
  let text = asText(data.value ?? null);
  let numeric: number | null = null;
  let invalid = false;

  if (def.kind === "amount") {
    numeric = typeof data.value === "number" && Number.isFinite(data.value) ? Math.round(data.value) : parseAmount(text);
    text = numeric == null ? "" : String(numeric);
    if (asText(data.value ?? null) && numeric == null) invalid = true;
  } else if (def.kind === "pan") {
    text = text.toUpperCase();
    if (text && !isValidPanFormat(text)) invalid = true;
  } else if (def.kind === "tan") {
    text = text.toUpperCase();
    if (text && !isValidTanFormat(text)) invalid = true;
  } else if (def.kind === "year") {
    text = text ? normalizeYear(text) : "";
  } else if (def.kind === "regime") {
    text = text ? normalizeRegime(text) : "";
    if (text && text !== "NEW" && text !== "OLD") invalid = true;
  }

  const missing = !text;
  const confidence = clampConfidence(data.confidence, !missing);
  return {
    key: def.key,
    label: def.label,
    group: def.group,
    kind: def.kind,
    value: text,
    numericValue: numeric,
    confidence,
    sourcePage: data.sourcePage && data.sourcePage > 0 ? data.sourcePage : null,
    missing,
    lowConfidence: missing || invalid || confidence < MEDIUM,
    invalid,
  };
}

export function parseForm16Extraction(raw: unknown): Form16ParseResult {
  const data = parseModelJson(raw);
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    return { ok: false, error: "AI_MALFORMED" };
  }
  const envelope = RawExtraction.safeParse(data);
  if (!envelope.success) return { ok: false, error: "AI_MALFORMED" };
  const record = envelope.data;
  const nested = record.fields && typeof record.fields === "object" && !Array.isArray(record.fields) ? (record.fields as Record<string, unknown>) : record;
  const fields = FORM16_IMPORT_FIELDS.map((def) => fieldFromRaw(def, nested[def.key]));
  if (fields.every((f) => f.missing)) return { ok: false, error: "AI_EMPTY" };
  return { ok: true, fields };
}

export function fieldsFromEditedValues(values: Record<string, string>, previous: Form16ReviewField[]): Form16ReviewField[] {
  return FORM16_IMPORT_FIELDS.map((def) => {
    const prev = previous.find((f) => f.key === def.key);
    const edited = values[def.key];
    const raw = edited == null ? prev?.value || "" : edited;
    const changed = edited != null && String(edited).trim() !== String(prev?.value || "").trim();
    return fieldFromRaw(def, {
      value: raw,
      confidence: changed ? 1 : (prev?.confidence ?? (raw ? 1 : 0)),
      sourcePage: prev?.sourcePage ?? null,
    });
  });
}

export function reviewFieldMap(fields: Form16ReviewField[]) {
  return Object.fromEntries(fields.map((f) => [f.key, f]));
}
