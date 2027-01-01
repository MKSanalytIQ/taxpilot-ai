import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { notFound, redirect } from "next/navigation";
import { SiteHeader } from "@/components/site-header";
import { ReturnNav } from "@/components/return-nav";
import { Badge, Button, Card } from "@/components/ui";
import { loadNormalized } from "@/lib/tax/load";
import { inr } from "@/lib/utils";
import { loadMismatchRows } from "@/lib/ai/return-context";
import { explainMismatchesAction } from "@/app/ai-actions";
import { isGeminiConfigured } from "@/lib/ai/gemini";

function aiMessage(code?: string) {
  if (!code) return "";
  if (code === "unconfigured") return "AI explanations are unavailable because GEMINI_API_KEY is not configured. The differences below are still computed from your documents and return.";
  if (code === "rate") return "Too many explanation requests. Wait a few minutes and try again.";
  if (code === "none") return "No mismatches were found between the available sources.";
  if (code === "timeout") return "The explanation took too long. The computed differences are still shown.";
  if (code === "ok") return "";
  return "The explanation could not be generated. The computed differences are still shown.";
}

export default async function ReconcilePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ ai?: string; explain?: string; detail?: string }>;
}) {
  const session = await getSession();
  if (!session) redirect("/login");
  const { id } = await params;
  const { ai, explain, detail } = await searchParams;
  const ret = await prisma.taxReturn.findFirst({ where: { id, userId: session.userId } });
  if (!ret) notFound();
  const data = await loadNormalized(id, session.userId);
  const ais = await prisma.documentExtraction.findMany({
    where: { document: { returnId: id, kind: { in: ["AIS", "FORM_26AS"] } } },
  });
  const aisInterest = ais.filter((e) => /interest/i.test(e.fieldKey)).reduce((s, e) => s + (e.numericValue || 0), 0);
  const aisSalary = ais.filter((e) => /salary/i.test(e.fieldKey)).reduce((s, e) => s + (e.numericValue || 0), 0);
  const aisTds = ais.filter((e) => /tds/i.test(e.fieldKey)).reduce((s, e) => s + (e.numericValue || 0), 0);
  const salary = data?.salary.gross || 0;
  const interest = data?.otherIncome.filter((o) => /interest/i.test(o.kind)).reduce((s, o) => s + o.amount, 0) || 0;
  const tds = (data?.tds.reduce((s, t) => s + t.amount, 0) || 0) + (data?.salary.tds || 0);
  const rows = [
    ["Salary", salary, aisSalary],
    ["Interest", interest, aisInterest],
    ["TDS", tds, aisTds],
  ] as const;
  const mismatches = await loadMismatchRows(id, session.userId);
  let explanations: Array<{ id: string; explanation: string; suggestion: string }> = [];
  if (explain) {
    try {
      explanations = JSON.parse(explain) as typeof explanations;
    } catch {
      explanations = [];
    }
  }
  const message = aiMessage(ai);
  return (
    <div>
      <SiteHeader authed name={session.name} />
      <div className="mx-auto max-w-3xl px-6 py-8">
        <ReturnNav id={id} current="reconcile" />
        <h1 className="text-3xl">AIS / 26AS reconciliation</h1>
        <p className="sans mt-2 text-sm text-[#5c6773]">AIS figures are for review. They are not assumed correct and do not overwrite your return.</p>
        <Card className="mt-6 overflow-x-auto">
          <table className="sans w-full text-left text-sm">
            <thead>
              <tr className="text-[#5c6773]">
                <th className="py-2">Income source</th>
                <th>Return</th>
                <th>AIS</th>
                <th>Difference</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(([name, retAmt, aisAmt]) => {
                const diff = retAmt - aisAmt;
                const status = !aisAmt && !retAmt ? "—" : diff === 0 ? "Match" : "Review";
                return (
                  <tr key={name} className="border-t border-[#efe8da]">
                    <td className="py-3">{name}</td>
                    <td>{inr(retAmt)}</td>
                    <td>{inr(aisAmt)}</td>
                    <td>{inr(diff)}</td>
                    <td>{status === "Match" ? <Badge tone="ok">✓</Badge> : status === "Review" ? <Badge tone="warn">⚠</Badge> : status}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
        <Card className="mt-6">
          <h2 className="text-xl">Mismatch checker</h2>
          <p className="sans mt-2 text-sm text-[#5c6773]">
            Differences are calculated from Form 16, AIS, TIS and the figures entered on this return. AI only explains
            those computed differences. It does not change any amount.
          </p>
          {message ? <p className="sans mt-3 text-sm text-red-800">{message}</p> : null}
          {detail ? <p className="sans mt-1 text-xs text-[#5c6773]">{detail}</p> : null}
          {!mismatches.length ? (
            <p className="sans mt-3 text-sm text-[#5c6773]">No salary, TDS, interest or dividend mismatch is currently computed.</p>
          ) : (
            <ul className="mt-4 space-y-3">
              {mismatches.map((row) => {
                const note = explanations.find((item) => item.id === row.id);
                return (
                  <li key={row.id} className="rounded-md border border-[#efe8da] p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-medium">{row.label}</p>
                      <Badge tone={row.severity === "HIGH" ? "err" : row.severity === "MEDIUM" ? "warn" : "muted"}>{row.severity}</Badge>
                    </div>
                    <p className="sans mt-2 text-sm text-[#5c6773]">
                      Form 16 {row.form16 == null ? "—" : inr(row.form16)} · AIS {row.ais == null ? "—" : inr(row.ais)} · TIS{" "}
                      {row.tis == null ? "—" : inr(row.tis)} · Entered {row.entered == null ? "—" : inr(row.entered)} · Difference{" "}
                      {row.difference == null ? "—" : inr(row.difference)}
                    </p>
                    {note ? (
                      <div className="sans mt-2 text-sm">
                        <p>{note.explanation}</p>
                        <p className="mt-1 text-[#5c6773]">{note.suggestion}</p>
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
          {mismatches.length && isGeminiConfigured() ? (
            <form action={explainMismatchesAction} className="mt-4">
              <input type="hidden" name="returnId" value={id} />
              <Button type="submit" className="min-h-11">
                Explain mismatches
              </Button>
            </form>
          ) : mismatches.length ? (
            <p className="sans mt-3 text-sm text-[#5c6773]">AI explanations are unavailable because GEMINI_API_KEY is not configured.</p>
          ) : null}
        </Card>
      </div>
    </div>
  );
}
