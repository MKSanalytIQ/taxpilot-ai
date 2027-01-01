import { GoogleGenAI, ThinkingLevel } from "@google/genai";

export const GEMINI_MODEL = "gemini-3.8-flash";
export const GEMINI_TIMEOUT_MS = 45_000;

export function geminiApiKey(env: NodeJS.ProcessEnv = process.env) {
  return String(env.GEMINI_API_KEY || "").trim();
}

export function isGeminiConfigured(env: NodeJS.ProcessEnv = process.env) {
  return Boolean(geminiApiKey(env));
}

export function geminiModel(env: NodeJS.ProcessEnv = process.env) {
  return String(env.GEMINI_FORM16_MODEL || GEMINI_MODEL).trim() || GEMINI_MODEL;
}

export type GeminiPart =
  | { text: string }
  | { inlineData: { mimeType: string; data: string } };

export type GeminiCallResult =
  | { ok: true; text: string; model: string }
  | { ok: false; error: "UNCONFIGURED" | "TIMEOUT" | "AI_FAILED"; detail?: string };

export function sanitizeGeminiError(error: unknown) {
  const message = error instanceof Error ? error.message : String(error || "");
  return message
    .replace(/AIza[0-9A-Za-z_-]+/g, "[redacted]")
    .replace(/key=[^&\s]+/gi, "key=[redacted]")
    .slice(0, 240);
}

export async function callGemini(opts: {
  parts: GeminiPart[];
  jsonSchema?: unknown;
  timeoutMs?: number;
  apiKey?: string;
  model?: string;
}): Promise<GeminiCallResult> {
  const apiKey = (opts.apiKey ?? geminiApiKey()).trim();
  if (!apiKey) return { ok: false, error: "UNCONFIGURED" };
  const model = opts.model || geminiModel();
  const timeoutMs = opts.timeoutMs ?? GEMINI_TIMEOUT_MS;
  const ai = new GoogleGenAI({ apiKey });
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await ai.models.generateContent({
      model,
      contents: opts.parts,
      config: {
        abortSignal: controller.signal,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        ...(opts.jsonSchema
          ? { responseMimeType: "application/json", responseJsonSchema: opts.jsonSchema }
          : {}),
      },
    });
    const text = response.text;
    if (!text) {
      const finish = response.candidates?.[0]?.finishReason || "EMPTY";
      console.error("gemini empty response", finish);
      return { ok: false, error: "AI_FAILED", detail: String(finish) };
    }
    return { ok: true, text, model };
  } catch (error) {
    if (controller.signal.aborted) return { ok: false, error: "TIMEOUT" };
    const message = sanitizeGeminiError(error);
    console.error("gemini call failed", message);
    if (/abort|timeout/i.test(message)) return { ok: false, error: "TIMEOUT" };
    return { ok: false, error: "AI_FAILED", detail: message };
  } finally {
    clearTimeout(timer);
  }
}

export function geminiFailureMessage(detail?: string) {
  const text = String(detail || "");
  if (/credits are depleted|prepayment|billing/i.test(text) || /"code":\s*402/.test(text)) {
    return "AI is unavailable because the Gemini account has no remaining credits. You can still enter figures manually.";
  }
  if (/API key|UNAUTHENTICATED|401|403|PERMISSION_DENIED/i.test(text)) {
    return "AI is unavailable because the Gemini API key was rejected. You can still enter figures manually.";
  }
  if (/429|RESOURCE_EXHAUSTED|rate limit/i.test(text)) {
    return "AI is temporarily rate-limited. Wait a few minutes and try again, or enter the figures manually.";
  }
  return "";
}

export function parseJsonPayload(raw: string): unknown {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  try {
    return JSON.parse(fenced ? fenced[1].trim() : trimmed);
  } catch {
    return null;
  }
}
