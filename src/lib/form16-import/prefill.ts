import { exemptionTotal } from "./crosscheck";
import type { Form16ReviewField } from "./parse";

export type Form16Prefill = {
  profile: { name: string | null; pan: string | null };
  salary: {
    employerName: string | null;
    employerTan: string | null;
    grossSalary: number | null;
    exemptions: number | null;
    standardDeduction: number | null;
    professionalTax: number | null;
    tds: number | null;
  };
  deductions: Array<{ section: string; amount: number }>;
  taxRegime: "NEW" | "OLD" | null;
  assessmentYear: string | null;
};

function text(fields: Form16ReviewField[], key: string) {
  const value = fields.find((f) => f.key === key)?.value?.trim() || "";
  return value || null;
}

function amount(fields: Form16ReviewField[], key: string) {
  return fields.find((f) => f.key === key)?.numericValue ?? null;
}

const DEDUCTION_MAP: Array<{ key: string; section: string }> = [
  { key: "deduction80C", section: "80C" },
  { key: "deduction80CCC", section: "80CCC" },
  { key: "deduction80CCD1", section: "80CCD(1)" },
  { key: "deduction80CCD1B", section: "80CCD(1B)" },
  { key: "deduction80CCD2", section: "80CCD(2)" },
  { key: "deduction80D", section: "80D_SELF" },
  { key: "deduction80TTA", section: "80TTA" },
  { key: "deduction80TTB", section: "80TTB" },
];

export function mapForm16ToPrefill(fields: Form16ReviewField[]): Form16Prefill {
  const regimeRaw = text(fields, "taxRegime");
  const deductions = DEDUCTION_MAP.flatMap(({ key, section }) => {
    const value = amount(fields, key);
    return value != null && value > 0 ? [{ section, amount: value }] : [];
  });
  return {
    profile: {
      name: text(fields, "employeeName"),
      pan: text(fields, "employeePan"),
    },
    salary: {
      employerName: text(fields, "employerName"),
      employerTan: text(fields, "employerTan"),
      grossSalary: amount(fields, "grossSalary"),
      exemptions: exemptionTotal(fields),
      standardDeduction: amount(fields, "standardDeduction"),
      professionalTax: amount(fields, "professionalTax"),
      tds: amount(fields, "tdsTotal"),
    },
    deductions,
    taxRegime: regimeRaw === "NEW" || regimeRaw === "OLD" ? regimeRaw : null,
    assessmentYear: text(fields, "assessmentYear"),
  };
}

export const FORM16_NORMALIZED_FIELDS: Record<string, string> = {
  employeeName: "profile.name",
  employeePan: "profile.pan",
  employerName: "salary.employerName",
  employerTan: "salary.employerTan",
  assessmentYear: "return.assessmentYear",
  financialYear: "return.financialYear",
  taxRegime: "return.taxRegime",
  grossSalary: "salary.grossSalary",
  exemptAllowances: "salary.exemptions",
  hraExemption: "salary.hraExemption",
  standardDeduction: "salary.standardDeduction",
  professionalTax: "salary.professionalTax",
  taxableIncome: "salary.taxable",
  tdsTotal: "salary.tds",
  deduction80C: "deductions.80C",
  deduction80CCC: "deductions.80CCC",
  deduction80CCD1: "deductions.80CCD(1)",
  deduction80CCD1B: "deductions.80CCD(1B)",
  deduction80CCD2: "deductions.80CCD(2)",
  deduction80D: "deductions.80D",
  deduction80TTA: "deductions.80TTA",
  deduction80TTB: "deductions.80TTB",
  chapterViaTotal: "deductions.chapterVia",
};
