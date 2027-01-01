"use client";

import { useState } from "react";
import { Button, Card, Input } from "@/components/ui";

export function ReturnAssistant({ returnId, configured }: { returnId: string; configured: boolean }) {
  const [message, setMessage] = useState("");
  const [reply, setReply] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function ask() {
    setBusy(true);
    setError("");
    try {
      const res = await fetch(`/api/returns/${returnId}/assistant`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message }),
      });
      const data = (await res.json()) as { reply?: string; error?: string };
      if (!res.ok || !data.reply) setError(data.error || "The assistant could not answer.");
      else setReply(data.reply);
    } catch {
      setError("The assistant could not answer.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="mt-8">
      <h2 className="text-xl">Ask about this return</h2>
      <p className="sans mt-2 text-sm text-[#5c6773]">
        Ask in English or Hindi. The assistant replies in the language you use, using this return and the figures already
        computed by the rules engine. It cannot change your return. Questions and answers stay in this page only and are
        not stored.
      </p>
      {!configured ? (
        <p className="sans mt-3 text-sm text-[#5c6773]">
          The AI assistant is unavailable because GEMINI_API_KEY is not configured.
        </p>
      ) : (
        <div className="mt-4 space-y-3">
          <Input
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            aria-label="Question about this return"
            placeholder="Why is my taxable income this amount?"
            className="min-h-11"
          />
          <Button type="button" className="min-h-11" disabled={busy || !message.trim()} onClick={() => void ask()}>
            {busy ? "Asking…" : "Ask"}
          </Button>
          {error ? <p className="sans text-sm text-red-800">{error}</p> : null}
          {reply ? <p className="sans whitespace-pre-wrap text-sm text-[#102033]">{reply}</p> : null}
        </div>
      )}
    </Card>
  );
}
