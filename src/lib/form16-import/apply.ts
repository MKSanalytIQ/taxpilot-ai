import { prisma } from "@/lib/db";
import { recomputeReturn } from "@/lib/tax/persist";
import { importedEntry, parsePreparation, type PreparationState } from "@/lib/documents/prefill";
import { json } from "@/lib/utils";
import { mapForm16ToPrefill } from "./prefill";
import type { Form16ReviewField } from "./parse";

function stamp(prep: PreparationState, path: string, value: string | number | null, documentId: string, factId: string) {
  if (value == null || value === "") return;
  prep.fields[path] = importedEntry(
    {
      id: factId,
      status: "VERIFIED",
      verified: true,
      normalizedTaxField: path,
      documentType: "FORM_16",
      value: String(value),
      numericValue: typeof value === "number" ? value : null,
      sourceDocumentId: documentId,
      sourcePage: "",
    },
    String(value),
  );
}

export async function applyConfirmedForm16Import(opts: {
  returnId: string;
  userId: string;
  documentId: string;
  fields: Form16ReviewField[];
  updatePan: boolean;
}) {
  const mapped = mapForm16ToPrefill(opts.fields);
  const ret = await prisma.taxReturn.findFirst({
    where: { id: opts.returnId, userId: opts.userId },
    include: { salary: true, deductions: true, user: { include: { profile: true } } },
  });
  if (!ret) return { ok: false as const, error: "NOT_FOUND" };

  const facts = await prisma.taxFact.findMany({ where: { sourceDocumentId: opts.documentId } });
  for (const field of opts.fields) {
    const fact = facts.find((f) => f.field === field.key);
    const extraction = await prisma.documentExtraction.findFirst({
      where: { documentId: opts.documentId, fieldKey: field.key },
    });
    if (field.missing) {
      if (fact) {
        await prisma.taxFact.update({
          where: { id: fact.id },
          data: { status: "REJECTED", verified: false, value: "", numericValue: null },
        });
      }
      continue;
    }
    if (extraction) {
      await prisma.documentExtraction.update({
        where: { id: extraction.id },
        data: {
          extractedValue: field.value,
          editedValue: field.value !== extraction.originalValue ? field.value : extraction.editedValue,
          numericValue: field.numericValue ?? undefined,
          status: "CONFIRMED",
          confirmed: true,
          confirmedAt: new Date(),
        },
      });
    } else {
      await prisma.documentExtraction.create({
        data: {
          documentId: opts.documentId,
          fieldKey: field.key,
          extractedValue: field.value,
          originalValue: field.value,
          numericValue: field.numericValue ?? undefined,
          confidence: 1,
          extractionMethod: "AI",
          status: "CONFIRMED",
          confirmed: true,
          confirmedAt: new Date(),
        },
      });
    }
    if (fact) {
      await prisma.taxFact.update({
        where: { id: fact.id },
        data: {
          value: field.value,
          numericValue: field.numericValue ?? undefined,
          editedValue: field.value !== fact.originalValue ? field.value : fact.editedValue,
          status: "VERIFIED",
          verified: true,
          verifiedBy: opts.userId,
          verifiedAt: new Date(),
        },
      });
    }
  }

  const salaryData = {
    employerName: mapped.salary.employerName ?? ret.salary[0]?.employerName ?? "",
    employerTan: mapped.salary.employerTan ?? ret.salary[0]?.employerTan ?? "",
    grossSalary: mapped.salary.grossSalary ?? ret.salary[0]?.grossSalary ?? 0,
    exemptions: mapped.salary.exemptions ?? ret.salary[0]?.exemptions ?? 0,
    standardDeduction: mapped.salary.standardDeduction ?? ret.salary[0]?.standardDeduction ?? 0,
    tds: mapped.salary.tds ?? ret.salary[0]?.tds ?? 0,
  };
  if (ret.salary[0]) {
    await prisma.salaryIncome.update({ where: { id: ret.salary[0].id }, data: salaryData });
  } else if (salaryData.grossSalary || salaryData.tds || salaryData.employerName) {
    await prisma.salaryIncome.create({ data: { returnId: opts.returnId, ...salaryData } });
  }

  if (mapped.deductions.length) {
    for (const row of mapped.deductions) {
      const existing = ret.deductions.find((d) => d.section === row.section);
      if (existing) {
        await prisma.deduction.update({ where: { id: existing.id }, data: { amount: row.amount } });
      } else {
        await prisma.deduction.create({ data: { returnId: opts.returnId, section: row.section, amount: row.amount } });
      }
    }
  }

  const profilePan = ret.user.profile?.pan || "";
  if (mapped.profile.pan && (!profilePan || opts.updatePan)) {
    await prisma.profile.upsert({
      where: { userId: opts.userId },
      update: { pan: mapped.profile.pan },
      create: { userId: opts.userId, pan: mapped.profile.pan },
    });
  }

  const sources = json<string[]>(ret.incomeSourcesJson, []);
  const nextSources = sources.includes("SALARY") ? sources : [...sources, "SALARY"];
  const prep = parsePreparation(ret.preparationJson);
  const factId = (key: string) => facts.find((f) => f.field === key)?.id || "";
  stamp(prep, "salary.employerName", mapped.salary.employerName, opts.documentId, factId("employerName"));
  stamp(prep, "salary.employerTan", mapped.salary.employerTan, opts.documentId, factId("employerTan"));
  stamp(prep, "salary.grossSalary", mapped.salary.grossSalary, opts.documentId, factId("grossSalary"));
  stamp(prep, "salary.exemptions", mapped.salary.exemptions, opts.documentId, factId("exemptAllowances") || factId("hraExemption"));
  stamp(prep, "salary.standardDeduction", mapped.salary.standardDeduction, opts.documentId, factId("standardDeduction"));
  stamp(prep, "salary.tds", mapped.salary.tds, opts.documentId, factId("tdsTotal"));

  await prisma.taxReturn.update({
    where: { id: opts.returnId },
    data: {
      incomeSourcesJson: JSON.stringify(nextSources),
      preparationJson: JSON.stringify(prep),
      ...(mapped.taxRegime ? { taxRegime: mapped.taxRegime } : {}),
    },
  });
  await prisma.document.update({
    where: { id: opts.documentId },
    data: { status: "VERIFIED", errorCode: "", errorMessage: "" },
  });
  await recomputeReturn(opts.returnId);
  return { ok: true as const };
}
