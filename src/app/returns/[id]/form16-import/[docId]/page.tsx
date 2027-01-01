import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { notFound, redirect } from "next/navigation";
import { SiteHeader } from "@/components/site-header";
import { ReturnNav } from "@/components/return-nav";
import { Card } from "@/components/ui";
import { Form16ImportReview } from "@/components/form16-import-review";
import { reviewFieldsFromExtractions } from "@/lib/form16-import/persist";
import { form16ImportErrorMessage } from "@/lib/form16-import/errors";
import Link from "next/link";

export default async function Form16ImportReviewPage({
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
  const ret = await prisma.taxReturn.findFirst({
    where: { id, userId: session.userId },
    include: { user: { include: { profile: true } } },
  });
  if (!ret) notFound();
  const doc = await prisma.document.findFirst({
    where: { id: docId, userId: session.userId, returnId: id },
    include: { extractions: true },
  });
  if (!doc) notFound();
  const fields = reviewFieldsFromExtractions(doc.extractions);
  const errorText = form16ImportErrorMessage(error);
  return (
    <div>
      <SiteHeader authed name={session.name} />
      <div className="mx-auto max-w-3xl px-6 py-8">
        <ReturnNav id={id} current="documents" />
        <p className="sans text-sm">
          <Link href={`/returns/${id}/form16-import`}>← Import from Form 16</Link>
        </p>
        <h1 className="mt-2 text-3xl">Review Form 16 figures</h1>
        <p className="sans mt-2 text-sm text-[#5c6773]">
          Every extracted value is editable. Missing or low-confidence fields are highlighted. Confirm only after you have
          checked the figures against your Form 16.
        </p>
        <p className="sans mt-2 text-sm text-[#5c6773]">
          The uploaded file is stored with your other documents. TaxPilot does not store a separate copy of the AI output
          beyond the extracted fields used for this review.
        </p>
        {errorText ? <p className="sans mt-3 text-sm text-red-800">{errorText}</p> : null}
        {doc.status === "FAILED" || !doc.extractions.length ? (
          <Card className="mt-6">
            <p className="font-medium">This Form 16 could not be read.</p>
            <p className="sans mt-2 text-sm text-[#5c6773]">
              {doc.errorMessage || "Try a clearer PDF or photo, or enter the figures manually."}
            </p>
          </Card>
        ) : (
          <div className="mt-6">
            <Form16ImportReview
              returnId={id}
              documentId={doc.id}
              fields={fields}
              assessmentYear={ret.assessmentYear}
              profilePan={ret.user.profile?.pan || ""}
            />
          </div>
        )}
      </div>
    </div>
  );
}
