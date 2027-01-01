import { NextResponse } from "next/server";
import { authed, loadOwnedReturn } from "../../../_util";
import { limitRequest } from "@/lib/rate-limit";
import { answerReturnQuestion } from "@/lib/ai/assistant";
import { loadAssistantContext } from "@/lib/ai/return-context";
import { geminiFailureMessage, isGeminiConfigured } from "@/lib/ai/gemini";

export const maxDuration = 60;

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await authed();
  if (!session) return error;
  const { id } = await params;
  const found = await loadOwnedReturn(id, session.userId, session.role);
  if (!found.ret) return found.error;
  if (!isGeminiConfigured()) {
    return NextResponse.json({ error: "AI assistant is unavailable because GEMINI_API_KEY is not configured." }, { status: 503 });
  }
  if (!(await limitRequest(`ai-chat:${session.userId}`, 20, 600_000)).ok) {
    return NextResponse.json({ error: "Too many assistant questions. Wait a few minutes and try again." }, { status: 429 });
  }
  const body = (await request.json().catch(() => null)) as { message?: string } | null;
  const context = await loadAssistantContext(id, session.userId);
  if (!context) return NextResponse.json({ error: "Return not found." }, { status: 404 });
  const result = await answerReturnQuestion(String(body?.message || ""), context);
  if (!result.ok) {
    const message =
      result.error === "TIMEOUT"
        ? "The assistant took too long. Try again."
        : result.error === "EMPTY"
          ? "Enter a question."
          : "The assistant could not answer. Try again.";
    const detail = "detail" in result && typeof result.detail === "string" ? result.detail : "";
    return NextResponse.json({ error: geminiFailureMessage(detail) || message }, { status: 502 });
  }
  return NextResponse.json({ reply: result.reply });
}
