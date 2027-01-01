export const FORM16_IMPORT_MODEL = "gemini-3.8-flash";
export const FORM16_IMPORT_PROMPT_VERSION = "form16-gemini-v1";
export const FORM16_IMPORT_TIMEOUT_MS = 45_000;
export const FORM16_IMPORT_MIMES = ["application/pdf", "image/jpeg", "image/png"] as const;

export type Form16FieldKind = "text" | "amount" | "pan" | "tan" | "year" | "regime";

export type Form16FieldDef = {
  key: string;
  label: string;
  group: string;
  kind: Form16FieldKind;
  requiredForReview?: boolean;
};

export const FORM16_IMPORT_FIELDS: Form16FieldDef[] = [
  { key: "employerName", label: "Employer name", group: "Employer and employee", kind: "text", requiredForReview: true },
  { key: "employerTan", label: "Employer TAN", group: "Employer and employee", kind: "tan", requiredForReview: true },
  { key: "employeeName", label: "Employee name", group: "Employer and employee", kind: "text" },
  { key: "employeePan", label: "Employee PAN", group: "Employer and employee", kind: "pan", requiredForReview: true },
  { key: "assessmentYear", label: "Assessment year", group: "Employer and employee", kind: "year", requiredForReview: true },
  { key: "financialYear", label: "Financial year", group: "Employer and employee", kind: "year" },
  { key: "taxRegime", label: "Tax regime (if shown)", group: "Employer and employee", kind: "regime" },
  { key: "salary17_1", label: "Salary as per section 17(1)", group: "Gross salary breakup", kind: "amount" },
  { key: "perquisites17_2", label: "Perquisites as per section 17(2)", group: "Gross salary breakup", kind: "amount" },
  { key: "profitsInLieu17_3", label: "Profits in lieu of salary 17(3)", group: "Gross salary breakup", kind: "amount" },
  { key: "grossSalary", label: "Gross salary", group: "Gross salary breakup", kind: "amount", requiredForReview: true },
  { key: "hraExemption", label: "HRA exemption (s.10)", group: "Exemptions under section 10", kind: "amount" },
  { key: "ltaExemption", label: "LTA exemption (s.10)", group: "Exemptions under section 10", kind: "amount" },
  { key: "otherSec10", label: "Other section 10 exemptions", group: "Exemptions under section 10", kind: "amount" },
  { key: "exemptAllowances", label: "Total exempt allowances", group: "Exemptions under section 10", kind: "amount" },
  { key: "standardDeduction", label: "Standard deduction", group: "Deductions under section 16", kind: "amount" },
  { key: "professionalTax", label: "Professional tax", group: "Deductions under section 16", kind: "amount" },
  { key: "deduction80C", label: "80C", group: "Chapter VI-A deductions", kind: "amount" },
  { key: "deduction80CCC", label: "80CCC", group: "Chapter VI-A deductions", kind: "amount" },
  { key: "deduction80CCD1", label: "80CCD(1)", group: "Chapter VI-A deductions", kind: "amount" },
  { key: "deduction80CCD1B", label: "80CCD(1B)", group: "Chapter VI-A deductions", kind: "amount" },
  { key: "deduction80CCD2", label: "80CCD(2) employer NPS", group: "Chapter VI-A deductions", kind: "amount" },
  { key: "deduction80D", label: "80D", group: "Chapter VI-A deductions", kind: "amount" },
  { key: "deduction80E", label: "80E", group: "Chapter VI-A deductions", kind: "amount" },
  { key: "deduction80G", label: "80G", group: "Chapter VI-A deductions", kind: "amount" },
  { key: "deduction80TTA", label: "80TTA", group: "Chapter VI-A deductions", kind: "amount" },
  { key: "deduction80TTB", label: "80TTB", group: "Chapter VI-A deductions", kind: "amount" },
  { key: "chapterViaTotal", label: "Total Chapter VI-A", group: "Chapter VI-A deductions", kind: "amount" },
  { key: "taxableIncome", label: "Taxable income / income chargeable under salaries", group: "Taxable income and TDS", kind: "amount" },
  { key: "tdsQuarter1", label: "TDS quarter 1", group: "Taxable income and TDS", kind: "amount" },
  { key: "tdsQuarter2", label: "TDS quarter 2", group: "Taxable income and TDS", kind: "amount" },
  { key: "tdsQuarter3", label: "TDS quarter 3", group: "Taxable income and TDS", kind: "amount" },
  { key: "tdsQuarter4", label: "TDS quarter 4", group: "Taxable income and TDS", kind: "amount" },
  { key: "tdsTotal", label: "Total TDS deducted", group: "Taxable income and TDS", kind: "amount", requiredForReview: true },
];

export const FORM16_FIELD_KEYS = FORM16_IMPORT_FIELDS.map((f) => f.key);

export function form16FieldDef(key: string) {
  return FORM16_IMPORT_FIELDS.find((f) => f.key === key);
}

const fieldSchema = {
  type: "object",
  properties: {
    value: { type: ["string", "number", "null"] },
    confidence: { type: "number" },
    sourcePage: { type: ["integer", "null"] },
  },
  required: ["value", "confidence"],
} as const;

export const FORM16_JSON_SCHEMA = {
  type: "object",
  properties: Object.fromEntries(FORM16_IMPORT_FIELDS.map((f) => [f.key, fieldSchema])),
  required: [...FORM16_FIELD_KEYS],
} as const;
