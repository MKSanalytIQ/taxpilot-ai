import { GoogleGenAI, ThinkingLevel } from "@google/genai";
import { FORM16_IMPORT_MODEL, FORM16_IMPORT_TIMEOUT_MS, FORM16_JSON_SCHEMA } from "./fields";

export type Form16GenerateInput = {
  bytes: Buffer;
  mimeType: string;
  fileName: string;
};

export type Form16GenerateResult = { ok: true; payload: unknown; model: string } | { ok: false; error: string; detail?: string };

export type Form16Generator = (input: Form16GenerateInput) => Promise<Form16GenerateResult>;

export function geminiApiKey(env: NodeJS.ProcessEnv = process.env) {
  return String(env.GEMINI_API_KEY || "").trim();
}

export function isForm16AiConfigured(env: NodeJS.ProcessEnv = process.env) {
  return Boolean(geminiApiKey(env));
}

export function form16ImportModel(env: NodeJS.ProcessEnv = process.env) {
  return String(env.GEMINI_FORM16_MODEL || FORM16_IMPORT_MODEL).trim() || FORM16_IMPORT_MODEL;
}

const PROMPT = `You are reading an Indian Form 16 (TDS certificate for salary) for Assessment Year 2026-27.
Extract only figures that are visible on the document. Do not invent, estimate, or calculate missing values.
If a field is not shown, set value to null and confidence to 0.
Amounts must be integer rupees without currency symbols or commas.
PAN and TAN must be uppercase.
Assessment year and financial year must look like 2026-27.
taxRegime value must be NEW, OLD, or null.
confidence is a number from 0 to 1 for how sure you are of that field.
Return JSON that matches the provided schema.`;

function timeoutError() {
  return { ok: false as const, error: "TIMEOUT" };
}

export async function generateForm16Extraction(
  input: Form16GenerateInput,
  opts?: { apiKey?: string; model?: string; timeoutMs?: number; client?: GoogleGenAI },
): Promise<Form16GenerateResult> {
  const apiKey = (opts?.apiKey ?? geminiApiKey()).trim();
  if (!apiKey) return { ok: false, error: "UNCONFIGURED" };
  const model = opts?.model || form16ImportModel();
  const timeoutMs = opts?.timeoutMs ?? FORM16_IMPORT_TIMEOUT_MS;
  const ai = opts?.client ?? new GoogleGenAI({ apiKey });
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await ai.models.generateContent({
      model,
      contents: [
        {
          inlineData: {
            mimeType: input.mimeType === "image/jpg" ? "image/jpeg" : input.mimeType,
            data: input.bytes.toString("base64"),
          },
        },
        { text: PROMPT },
      ],
      config: {
        abortSignal: controller.signal,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: "application/json",
        responseJsonSchema: FORM16_JSON_SCHEMA,
      },
    });
    const text = response.text;
    if (!text) {
      console.error("form16 gemini empty response", response.candidates?.[0]?.finishReason || "EMPTY");
      return { ok: false, error: "AI_FAILED" };
    }
    return { ok: true, payload: text, model };
  } catch (error) {
    if (controller.signal.aborted) return timeoutError();
    const message = error instanceof Error ? error.message : "";
    const detail = message.replace(/AIza[0-9A-Za-z_-]+/g, "[redacted]").slice(0, 240);
    console.error("form16 gemini call failed", detail);
    if (/abort|timeout/i.test(message)) return timeoutError();
    return { ok: false, error: "AI_FAILED", detail };
  } finally {
    clearTimeout(timer);
  }
}
