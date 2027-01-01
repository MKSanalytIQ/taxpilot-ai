import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { notFound, redirect } from "next/navigation";
import { SiteHeader } from "@/components/site-header";
import { ReturnNav } from "@/components/return-nav";
import { Button, Card, Input, Label } from "@/components/ui";
import { importForm16Action } from "@/app/form16-import-actions";
import { isForm16AiConfigured } from "@/lib/form16-import/gemini";
import { form16ImportErrorMessage } from "@/lib/form16-import/errors";
import Link from "next/link";

export const maxDuration = 60;

export default async function Form16ImportPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string; detail?: string }>;
}) {
  const session = await getSession();
  if (!session) redirect("/login");
  const { id } = await params;
  const { error, detail } = await searchParams;
  const ret = await prisma.taxReturn.findFirst({ where: { id, userId: session.userId } });
  if (!ret) notFound();
  const configured = isForm16AiConfigured();
  const errorText = form16ImportErrorMessage(error, detail);
  return (
    <div>
      <SiteHeader authed name={session.name} />
      <div className="mx-auto max-w-3xl px-6 py-8">
        <ReturnNav id={id} current="documents" />
        <p className="sans text-sm">
          <Link href={`/returns/${id}/documents`}>← Documents</Link>
        </p>
        <h1 className="mt-2 text-3xl">Import from Form 16</h1>
        <p className="sans mt-2 text-sm text-[#5c6773]">
          Upload a Form 16 PDF, including a scanned PDF, or a photo. TaxPilot reads it with AI and shows every extracted
          figure for review. Nothing is applied to your return until you confirm.
        </p>
        <p className="sans mt-2 text-sm text-[#5c6773]">
          The file is stored the same way as other uploads on this return. Extracted figures stay in document review.
          TaxPilot does not keep a separate copy of the AI response, and the Gemini API key stays on the server.
        </p>
        {errorText ? <p className="sans mt-3 text-sm text-red-800">{errorText}</p> : null}
        {!configured ? (
          <Card className="mt-6">
            <p className="font-medium">AI import from Form 16 is unavailable</p>
            <p className="sans mt-2 text-sm text-[#5c6773]">
              This deployment does not have GEMINI_API_KEY configured. You can still upload Form 16 on the documents page
              or enter salary figures manually.
            </p>
            <Link href={`/returns/${id}/documents`} className="sans mt-3 inline-flex min-h-11 items-center text-sm underline">
              Go to documents
            </Link>
          </Card>
        ) : (
          <Card className="mt-6">
            <form action={importForm16Action} encType="multipart/form-data" className="space-y-3">
              <input type="hidden" name="returnId" value={id} />
              <Label htmlFor="form16-file">Form 16 file</Label>
              <Input
                id="form16-file"
                name="file"
                type="file"
                accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
                required
                aria-label="Upload Form 16"
                className="min-h-11"
              />
              <p className="sans text-xs text-[#5c6773]">PDF, JPEG, or PNG. Maximum size 12 MB.</p>
              <Button type="submit" className="min-h-11 w-full sm:w-auto">
                Read Form 16
              </Button>
            </form>
          </Card>
        )}
      </div>
    </div>
  );
}
