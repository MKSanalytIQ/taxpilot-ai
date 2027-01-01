export const AI_IMPORT_KINDS = ["AIS", "TIS", "BANK_STATEMENT"] as const;
export type AiImportKind = (typeof AI_IMPORT_KINDS)[number];

export type AiImportFieldDef = {
  key: string;
  label: string;
  group: string;
};

export const AIS_FIELDS: AiImportFieldDef[] = [
  { key: "salary", label: "Salary", group: "AIS totals" },
  { key: "interest", label: "Interest", group: "AIS totals" },
  { key: "dividend", label: "Dividend", group: "AIS totals" },
  { key: "securities", label: "Sale of securities", group: "AIS totals" },
  { key: "mutualFund", label: "Mutual funds", group: "AIS totals" },
  { key: "rent", label: "Rent", group: "AIS totals" },
  { key: "tds", label: "TDS", group: "AIS totals" },
  { key: "tcs", label: "TCS", group: "AIS totals" },
  { key: "other", label: "Other reported information", group: "AIS totals" },
];

export const TIS_FIELDS: AiImportFieldDef[] = [
  { key: "reportedIncome", label: "Reported income", group: "TIS totals" },
  { key: "processed", label: "Processed information", group: "TIS totals" },
  { key: "salary", label: "Salary", group: "TIS totals" },
  { key: "interest", label: "Interest", group: "TIS totals" },
  { key: "dividend", label: "Dividend", group: "TIS totals" },
  { key: "tds", label: "TDS", group: "TIS totals" },
  { key: "tcs", label: "TCS", group: "TIS totals" },
];

export const BANK_FIELDS: AiImportFieldDef[] = [
  { key: "interestCredits", label: "Interest credits", group: "Bank statement" },
  { key: "largeCreditTotal", label: "Large credits total", group: "Bank statement" },
  { key: "largeDebitTotal", label: "Large debits total", group: "Bank statement" },
];

export function fieldsForKind(kind: AiImportKind) {
  if (kind === "TIS") return TIS_FIELDS;
  if (kind === "BANK_STATEMENT") return BANK_FIELDS;
  return AIS_FIELDS;
}

export function aiImportLabel(kind: string) {
  if (kind === "BANK_STATEMENT") return "bank statement";
  return kind;
}

const amountField = {
  type: "object",
  properties: {
    value: { type: ["number", "string", "null"] },
    confidence: { type: "number" },
  },
  required: ["value", "confidence"],
};

export function jsonSchemaForKind(kind: AiImportKind) {
  const fields = fieldsForKind(kind);
  return {
    type: "object",
    properties: {
      fields: {
        type: "object",
        properties: Object.fromEntries(fields.map((f) => [f.key, amountField])),
        required: fields.map((f) => f.key),
      },
      lines: {
        type: "array",
        items: {
          type: "object",
          properties: {
            informationCode: { type: ["string", "null"] },
            date: { type: ["string", "null"] },
            description: { type: ["string", "null"] },
            amount: { type: ["number", "string", "null"] },
            direction: { type: ["string", "null"] },
            category: { type: ["string", "null"] },
            confidence: { type: "number" },
          },
          required: ["description", "amount", "confidence"],
        },
      },
    },
    required: ["fields", "lines"],
  };
}
