import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { notFound, redirect } from "next/navigation";
import { SiteHeader } from "@/components/site-header";
import { ReturnNav } from "@/components/return-nav";
import { Button, Card, Input, Label } from "@/components/ui";
import { importAiDocumentAction } from "@/app/ai-actions";
import { isGeminiConfigured } from "@/lib/ai/gemini";
import { aiImportErrorMessage } from "@/lib/ai-import/errors";
import Link from "next/link";

export const maxDuration = 60;

export default async function AiImportPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string; kind?: string; detail?: string }>;
}) {
  const session = await getSession();
  if (!session) redirect("/login");
  const { id } = await params;
  const { error, kind, detail } = await searchParams;
  const ret = await prisma.taxReturn.findFirst({ where: { id, userId: session.userId } });
  if (!ret) notFound();
  const configured = isGeminiConfigured();
  const errorText = aiImportErrorMessage(error);
  const selected = kind === "TIS" || kind === "BANK_STATEMENT" ? kind : "AIS";
  return (
    <div>
      <SiteHeader authed name={session.name} />
      <div className="mx-auto max-w-3xl px-6 py-8">
        <ReturnNav id={id} current="documents" />
        <p className="sans text-sm">
          <Link href={`/returns/${id}/documents`}>← Documents</Link>
        </p>
        <h1 className="mt-2 text-3xl">Import AIS, TIS or bank statement</h1>
        <p className="sans mt-2 text-sm text-[#5c6773]">
          Upload a PDF, including a scanned PDF, a photo, CSV, or Excel file. AI reads TDS, TCS, interest, dividends,
          securities, rent and bank interest, then shows every extracted figure for review. Nothing is applied until you
          confirm.
        </p>
        <p className="sans mt-2 text-sm text-[#5c6773]">
          The file is stored the same way as other uploads on this return. Extracted figures stay in document review.
          TaxPilot does not keep a separate copy of the AI response, and the Gemini API key stays on the server.
        </p>
        {errorText ? <p className="sans mt-3 text-sm text-red-800">{errorText}</p> : null}
        {detail ? <p className="sans mt-1 text-xs text-[#5c6773]">{detail}</p> : null}
        {!configured ? (
          <Card className="mt-6">
            <p className="font-medium">AI document import is unavailable</p>
            <p className="sans mt-2 text-sm text-[#5c6773]">
              This deployment does not have GEMINI_API_KEY configured. You can still upload the file on the documents page
              or enter figures manually.
            </p>
          </Card>
        ) : (
          <Card className="mt-6">
            <form action={importAiDocumentAction} encType="multipart/form-data" className="space-y-3">
              <input type="hidden" name="returnId" value={id} />
              <Label htmlFor="ai-kind">Document type</Label>
              <select
                id="ai-kind"
                name="kind"
                defaultValue={selected}
                className="sans min-h-11 w-full rounded-md border border-[#d7cfc0] bg-white px-3 py-2 text-sm"
              >
                <option value="AIS">AIS</option>
                <option value="TIS">TIS</option>
                <option value="BANK_STATEMENT">Bank statement</option>
              </select>
              <Label htmlFor="ai-file">File</Label>
              <Input
                id="ai-file"
                name="file"
                type="file"
                accept=".pdf,.jpg,.jpeg,.png,.csv,.txt,.xlsx,application/pdf,image/jpeg,image/png,text/csv,text/plain,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                required
                aria-label="Upload AIS, TIS or bank statement"
                className="min-h-11"
              />
              <p className="sans text-xs text-[#5c6773]">PDF, JPEG, PNG, CSV, TXT, or XLSX. Maximum size 12 MB.</p>
              <Button type="submit" className="min-h-11 w-full sm:w-auto">
                Read document
              </Button>
            </form>
          </Card>
        )}
      </div>
    </div>
  );
}
