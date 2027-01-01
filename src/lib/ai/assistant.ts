import { z } from "zod";
import { callGemini, isGeminiConfigured } from "./gemini";

export const ASSISTANT_DISCLAIMER =
  "This assistant explains your return. It does not calculate tax, change figures, or replace a tax professional. Chat is not stored after the reply is shown.";

const Reply = z.object({
  reply: z.string().min(1).max(4000),
  language: z.enum(["en", "hi", "other"]).optional(),
});

export type AssistantContext = {
  assessmentYear: string;
  regime: string;
  itrType: string;
  salaryGross: number;
  salaryTds: number;
  interest: number;
  dividend: number;
  deductions: Array<{ section: string; amount: number }>;
  taxableIncome: number | null;
  totalTax: number | null;
  refundOrPayable: number | null;
};

export function detectReplyLanguage(message: string): "hi" | "en" {
  return /[\u0900-\u097F]/.test(message) ? "hi" : "en";
}

export async function answerReturnQuestion(
  message: string,
  context: AssistantContext,
  generate: typeof callGemini = callGemini,
) {
  const trimmed = message.trim().slice(0, 1000);
  if (!trimmed) return { ok: false as const, error: "EMPTY" };
  if (!isGeminiConfigured() && generate === callGemini) return { ok: false as const, error: "UNCONFIGURED" };
  const language = detectReplyLanguage(trimmed);
  const result = await generate({
    parts: [
      {
        text: `You are TaxPilot's read-only tax assistant for an Indian income-tax return.
Answer in ${language === "hi" ? "Hindi" : "English"}, matching the user's language.
Use only the return context below. Do not invent figures.
Tax, eligibility and JSON are computed by the rules engine, not by you.
Do not tell the user to hide income or make unlawful claims.
If the question is outside this return, tax procedure in this app, or the figures given, say you can only help with this return and its computed results.
Do not ask for PAN, passwords, or portal credentials.
Return JSON: {"reply": string, "language": "en"|"hi"|"other"}.

Return context:
${JSON.stringify(context)}

User question:
${trimmed}`,
      },
    ],
    jsonSchema: {
      type: "object",
      properties: {
        reply: { type: "string" },
        language: { type: "string" },
      },
      required: ["reply"],
    },
    timeoutMs: 30_000,
  });
  if (!result.ok) return result;
  let parsed: unknown = null;
  try {
    parsed = JSON.parse(result.text);
  } catch {
    parsed = { reply: result.text };
  }
  const reply = Reply.safeParse(parsed);
  if (!reply.success) return { ok: false as const, error: "AI_FAILED" };
  return { ok: true as const, reply: reply.data.reply, language };
}
