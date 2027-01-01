import { prisma } from "@/lib/db";
import { recomputeReturn } from "@/lib/tax/persist";
import type { AiImportKind } from "./schema";
import type { AiReviewField, AiReviewLine } from "./parse";

function amount(fields: AiReviewField[], key: string) {
  return fields.find((f) => f.key === key)?.numericValue ?? null;
}

async function upsertOther(returnId: string, kind: string, value: number | null, source: string) {
  if (value == null || value <= 0) return;
  const existing = await prisma.otherIncome.findFirst({ where: { returnId, kind } });
  if (existing) await prisma.otherIncome.update({ where: { id: existing.id }, data: { amount: value, source } });
  else await prisma.otherIncome.create({ data: { returnId, kind, amount: value, source } });
}

export async function applyConfirmedAiImport(opts: {
  returnId: string;
  userId: string;
  documentId: string;
  kind: AiImportKind;
  fields: AiReviewField[];
  lines: AiReviewLine[];
}) {
  const ret = await prisma.taxReturn.findFirst({
    where: { id: opts.returnId, userId: opts.userId },
    include: { salary: true },
  });
  if (!ret) return { ok: false as const };

  for (const field of opts.fields) {
    const extraction = await prisma.documentExtraction.findFirst({
      where: { documentId: opts.documentId, fieldKey: field.key },
    });
    if (field.missing) continue;
    if (extraction) {
      await prisma.documentExtraction.update({
        where: { id: extraction.id },
        data: {
          extractedValue: field.value,
          numericValue: field.numericValue ?? undefined,
          status: "CONFIRMED",
          confirmed: true,
          confirmedAt: new Date(),
        },
      });
    }
    await prisma.taxFact.updateMany({
      where: { sourceDocumentId: opts.documentId, field: field.key },
      data: {
        value: field.value,
        numericValue: field.numericValue ?? undefined,
        status: "VERIFIED",
        verified: true,
        verifiedBy: opts.userId,
        verifiedAt: new Date(),
      },
    });
  }

  const source = opts.kind === "BANK_STATEMENT" ? "Bank statement (AI import, confirmed)" : `${opts.kind} (AI import, confirmed)`;
  if (opts.kind === "BANK_STATEMENT") {
    await upsertOther(opts.returnId, "Interest", amount(opts.fields, "interestCredits"), source);
    await prisma.bankTransaction.deleteMany({ where: { documentId: opts.documentId } });
    for (const line of opts.lines) {
      const credit = line.direction === "DEBIT" ? 0 : line.numericValue || 0;
      const debit = line.direction === "DEBIT" ? line.numericValue || 0 : 0;
      await prisma.bankTransaction.create({
        data: {
          documentId: opts.documentId,
          returnId: opts.returnId,
          date: line.date,
          description: line.description,
          debit,
          credit,
          category: line.category || "UNKNOWN",
          rawCategory: line.category || "UNKNOWN",
          suggestedCategory: line.category || "UNKNOWN",
          verifiedCategory: "",
          verified: false,
        },
      });
    }
  } else {
    await upsertOther(opts.returnId, "Interest", amount(opts.fields, "interest"), source);
    await upsertOther(opts.returnId, "Dividend", amount(opts.fields, "dividend"), source);
    await upsertOther(opts.returnId, "Rent", amount(opts.fields, "rent"), source);
    const salary = amount(opts.fields, "salary");
    const tds = amount(opts.fields, "tds");
    const existing = ret.salary[0];
    if ((!existing || !existing.grossSalary) && salary && salary > 0) {
      if (existing) {
        await prisma.salaryIncome.update({
          where: { id: existing.id },
          data: { grossSalary: salary, tds: tds && tds > 0 ? tds : existing.tds },
        });
      } else {
        await prisma.salaryIncome.create({
          data: { returnId: opts.returnId, grossSalary: salary, tds: tds && tds > 0 ? tds : 0 },
        });
      }
    }
  }

  await prisma.document.update({
    where: { id: opts.documentId },
    data: { status: "VERIFIED", errorCode: "", errorMessage: "" },
  });
  await recomputeReturn(opts.returnId);
  return { ok: true as const };
}
