import { callGemini, type GeminiCallResult, type GeminiPart } from "@/lib/ai/gemini";
import { readXlsxSheet } from "@/lib/documents/xlsx-sheet";
import { parseAiImport, type AiImportParse } from "./parse";
import { aiImportLabel, jsonSchemaForKind, type AiImportKind } from "./schema";

export type AiImportGenerate = (input: {
  kind: AiImportKind;
  bytes: Buffer;
  mimeType: string;
  fileName: string;
}) => Promise<GeminiCallResult>;

function promptFor(kind: AiImportKind) {
  if (kind === "BANK_STATEMENT") {
    return `You are reading an Indian bank statement for income-tax preparation.
Extract only figures visible in the statement. Do not invent amounts.
interestCredits is the total of interest credited.
largeCreditTotal and largeDebitTotal are totals of credits and debits of ₹50,000 or more.
lines are those large transactions, plus interest credits. direction is CREDIT or DEBIT.
category is one of INTEREST, SALARY, DIVIDEND, TRANSFER, BUSINESS_RECEIPT, OTHER.
Amounts are integer rupees. confidence is 0 to 1. Use null when a value is not shown.
Return JSON matching the schema.`;
  }
  return `You are reading an Indian ${aiImportLabel(kind)} for Assessment Year 2026-27.
Extract only figures visible on the document. Do not invent or calculate missing totals.
fields are category totals. lines are individual reported items with informationCode when shown
(for example TDS-194A, SFT-016, salary). Amounts are integer rupees.
confidence is 0 to 1. Use null when a value is not shown.
Return JSON matching the schema.`;
}

export function partsForDocument(input: { bytes: Buffer; mimeType: string; fileName: string; kind: AiImportKind }): GeminiPart[] {
  const prompt = { text: promptFor(input.kind) };
  if (input.mimeType === "text/csv" || input.mimeType === "text/plain") {
    return [{ text: input.bytes.toString("utf8").slice(0, 80_000) }, prompt];
  }
  if (input.mimeType.includes("spreadsheet") || /\.xlsx$/i.test(input.fileName)) {
    const rows = readXlsxSheet(new Uint8Array(input.bytes), 400);
    const text = rows.map((row) => row.join("\t")).join("\n").slice(0, 80_000);
    return [{ text: text || "(empty spreadsheet)" }, prompt];
  }
  return [
    {
      inlineData: {
        mimeType: input.mimeType === "image/jpg" ? "image/jpeg" : input.mimeType,
        data: input.bytes.toString("base64"),
      },
    },
    prompt,
  ];
}

export async function generateAiImport(input: {
  kind: AiImportKind;
  bytes: Buffer;
  mimeType: string;
  fileName: string;
}): Promise<GeminiCallResult> {
  return callGemini({
    parts: partsForDocument(input),
    jsonSchema: jsonSchemaForKind(input.kind),
  });
}

export async function extractAiImport(
  input: { kind: AiImportKind; bytes: Buffer; mimeType: string; fileName: string },
  generate: AiImportGenerate = generateAiImport,
): Promise<AiImportParse | { ok: false; error: string }> {
  const generated = await generate(input);
  if (!generated.ok) return generated;
  return parseAiImport(generated.text, input.kind);
}
