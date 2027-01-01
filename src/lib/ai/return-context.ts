import { prisma } from "@/lib/db";
import { loadNormalized } from "@/lib/tax/load";
import { json } from "@/lib/utils";
import type { TaxComputation } from "@/lib/tax/engine";
import { compareReturnSources, type MismatchRow } from "./mismatch";
import { computeTaxSavingSnapshot } from "./tips";
import type { AssistantContext } from "./assistant";

function factAmount(
  facts: Array<{ documentType: string; field: string; numericValue: number | null; status: string }>,
  kinds: string[],
  fields: string[],
) {
  const rows = facts.filter(
    (f) => kinds.includes(f.documentType) && fields.includes(f.field) && f.status !== "REJECTED" && f.numericValue != null,
  );
  if (!rows.length) return null;
  return rows.reduce((s, f) => s + (f.numericValue || 0), 0);
}

export async function loadMismatchRows(returnId: string, userId: string): Promise<MismatchRow[]> {
  const data = await loadNormalized(returnId, userId);
  if (!data) return [];
  const facts = await prisma.taxFact.findMany({ where: { returnId } });
  return compareReturnSources({
    form16Salary: factAmount(facts, ["FORM_16"], ["grossSalary", "salary"]),
    form16Tds: factAmount(facts, ["FORM_16"], ["tdsTotal", "tds"]),
    aisSalary: factAmount(facts, ["AIS"], ["salary"]),
    aisInterest: factAmount(facts, ["AIS"], ["interest"]),
    aisDividend: factAmount(facts, ["AIS"], ["dividend"]),
    aisTds: factAmount(facts, ["AIS"], ["tds"]),
    tisSalary: factAmount(facts, ["TIS"], ["salary"]),
    tisInterest: factAmount(facts, ["TIS"], ["interest"]),
    tisDividend: factAmount(facts, ["TIS"], ["dividend"]),
    tisTds: factAmount(facts, ["TIS"], ["tds"]),
    enteredSalary: data.salary.gross || null,
    enteredTds: data.salary.tds || null,
    enteredInterest: data.otherIncome.filter((o) => /interest/i.test(o.kind)).reduce((s, o) => s + o.amount, 0) || null,
    enteredDividend: data.otherIncome.filter((o) => /dividend/i.test(o.kind)).reduce((s, o) => s + o.amount, 0) || null,
  });
}

export async function loadTipsSnapshot(returnId: string, userId: string) {
  const data = await loadNormalized(returnId, userId);
  if (!data) return null;
  return computeTaxSavingSnapshot(data);
}

export async function loadAssistantContext(returnId: string, userId: string): Promise<AssistantContext | null> {
  const data = await loadNormalized(returnId, userId);
  const ret = await prisma.taxReturn.findFirst({ where: { id: returnId, userId } });
  if (!data || !ret) return null;
  const calc = json<Partial<TaxComputation>>(ret.calculationJson, {});
  return {
    assessmentYear: data.assessmentYear,
    regime: data.regime,
    itrType: data.itrType,
    salaryGross: data.salary.gross,
    salaryTds: data.salary.tds,
    interest: data.otherIncome.filter((o) => /interest/i.test(o.kind)).reduce((s, o) => s + o.amount, 0),
    dividend: data.otherIncome.filter((o) => /dividend/i.test(o.kind)).reduce((s, o) => s + o.amount, 0),
    deductions: data.deductions.map((d) => ({ section: d.section, amount: d.amount })),
    taxableIncome: calc.taxableIncome ?? null,
    totalTax: calc.totalTax ?? null,
    refundOrPayable: calc.refundOrPayable ?? null,
  };
}
