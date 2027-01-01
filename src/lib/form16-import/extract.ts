import { generateForm16Extraction, isForm16AiConfigured, type Form16Generator } from "./gemini";
import { parseForm16Extraction, type Form16ReviewField } from "./parse";
import { crossCheckForm16, type Form16Warning } from "./crosscheck";

export type Form16ExtractOutcome =
  | { ok: true; fields: Form16ReviewField[]; warnings: Form16Warning[]; model: string }
  | { ok: false; error: string };

export async function extractForm16WithAi(
  input: { bytes: Buffer; mimeType: string; fileName: string; returnAssessmentYear?: string; profilePan?: string },
  generate: Form16Generator = generateForm16Extraction,
): Promise<Form16ExtractOutcome> {
  if (generate === generateForm16Extraction && !isForm16AiConfigured()) {
    return { ok: false, error: "UNCONFIGURED" };
  }
  const generated = await generate({ bytes: input.bytes, mimeType: input.mimeType, fileName: input.fileName });
  if (!generated.ok) return generated;
  const parsed = parseForm16Extraction(generated.payload);
  if (!parsed.ok) return parsed;
  return {
    ok: true,
    fields: parsed.fields,
    warnings: crossCheckForm16(parsed.fields, {
      returnAssessmentYear: input.returnAssessmentYear,
      profilePan: input.profilePan,
    }),
    model: generated.model,
  };
}
