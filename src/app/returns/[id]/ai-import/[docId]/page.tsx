import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { notFound, redirect } from "next/navigation";
import { SiteHeader } from "@/components/site-header";
import { ReturnNav } from "@/components/return-nav";
import { Card } from "@/components/ui";
import { AiImportReview } from "@/components/ai-import-review";
import { reviewFromExtractions } from "@/lib/ai-import/persist";
import { aiImportErrorMessage } from "@/lib/ai-import/errors";
import { AI_IMPORT_KINDS, aiImportLabel, type AiImportKind } from "@/lib/ai-import/schema";
import Link from "next/link";

export default async function AiImportReviewPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string; docId: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const session = await getSession();
  if (!session) redirect("/login");
  const { id, docId } = await params;
  const { error } = await searchParams;
  const ret = await prisma.taxReturn.findFirst({ where: { id, userId: session.userId } });
  if (!ret) notFound();
  const doc = await prisma.document.findFirst({
    where: { id: docId, userId: session.userId, returnId: id },
    include: { extractions: true },
  });
  if (!doc || !(AI_IMPORT_KINDS as readonly string[]).includes(doc.kind)) notFound();
  const kind = doc.kind as AiImportKind;
  const review = reviewFromExtractions(kind, doc.extractions);
  const errorText = aiImportErrorMessage(error);
  return (
    <div>
      <SiteHeader authed name={session.name} />
      <div className="mx-auto max-w-3xl px-6 py-8">
        <ReturnNav id={id} current="documents" />
        <p className="sans text-sm">
          <Link href={`/returns/${id}/ai-import`}>← Import AIS, TIS or bank statement</Link>
        </p>
        <h1 className="mt-2 text-3xl">Review {aiImportLabel(kind)} figures</h1>
        <p className="sans mt-2 text-sm text-[#5c6773]">
          Every extracted value is editable. Missing or low-confidence fields are highlighted. Confirm only after you have
          checked the figures against the document. AIS and TIS figures are review data; confirming applies interest,
          dividend and rent, and fills salary only if the return has no salary yet.
        </p>
        <p className="sans mt-2 text-sm text-[#5c6773]">
          The uploaded file is stored with your other documents. TaxPilot does not store a separate copy of the AI output
          beyond the extracted fields used for this review.
        </p>
        {errorText ? <p className="sans mt-3 text-sm text-red-800">{errorText}</p> : null}
        {doc.status === "FAILED" || !doc.extractions.length ? (
          <Card className="mt-6">
            <p className="font-medium">This document could not be read.</p>
            <p className="sans mt-2 text-sm text-[#5c6773]">
              {doc.errorMessage || "Try a clearer file, or enter the values manually."}
            </p>
          </Card>
        ) : (
          <div className="mt-6">
            <AiImportReview returnId={id} documentId={doc.id} kind={kind} fields={review.fields} lines={review.lines} />
          </div>
        )}
      </div>
    </div>
  );
}
