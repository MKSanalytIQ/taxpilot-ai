export type MismatchSeverity = "HIGH" | "MEDIUM" | "LOW";

export type MismatchRow = {
  id: string;
  label: string;
  form16: number | null;
  ais: number | null;
  tis: number | null;
  entered: number | null;
  difference: number | null;
  severity: MismatchSeverity;
};

function num(value: number | null | undefined) {
  return value == null || !Number.isFinite(value) ? null : Math.round(value);
}

function severityFor(diff: number, base: number): MismatchSeverity {
  const abs = Math.abs(diff);
  if (abs <= 2) return "LOW";
  if (abs >= 10_000 || (base > 0 && abs / base >= 0.1)) return "HIGH";
  return "MEDIUM";
}

function row(id: string, label: string, form16: number | null, ais: number | null, tis: number | null, entered: number | null): MismatchRow | null {
  const sources = [form16, ais, tis, entered].filter((v): v is number => v != null);
  if (sources.length < 2) return null;
  const enteredOrFirst = entered ?? sources[0];
  const other = sources.find((v) => v !== enteredOrFirst) ?? sources[0];
  const difference = enteredOrFirst - other;
  if (Math.abs(difference) <= 2 && sources.every((v) => Math.abs(v - sources[0]) <= 2)) return null;
  const worst = Math.max(...sources) - Math.min(...sources);
  return {
    id,
    label,
    form16,
    ais,
    tis,
    entered,
    difference: worst,
    severity: severityFor(worst, Math.max(...sources.map(Math.abs))),
  };
}

export function compareReturnSources(input: {
  form16Salary: number | null;
  form16Tds: number | null;
  aisSalary: number | null;
  aisInterest: number | null;
  aisDividend: number | null;
  aisTds: number | null;
  tisSalary: number | null;
  tisInterest: number | null;
  tisDividend: number | null;
  tisTds: number | null;
  enteredSalary: number | null;
  enteredTds: number | null;
  enteredInterest: number | null;
  enteredDividend: number | null;
}): MismatchRow[] {
  return [
    row("salary", "Salary", num(input.form16Salary), num(input.aisSalary), num(input.tisSalary), num(input.enteredSalary)),
    row("tds", "TDS", num(input.form16Tds), num(input.aisTds), num(input.tisTds), num(input.enteredTds)),
    row("interest", "Interest", null, num(input.aisInterest), num(input.tisInterest), num(input.enteredInterest)),
    row("dividend", "Dividend", null, num(input.aisDividend), num(input.tisDividend), num(input.enteredDividend)),
  ].filter((item): item is MismatchRow => Boolean(item));
}

export const MISMATCH_EXPLAIN_SCHEMA = {
  type: "object",
  properties: {
    explanations: {
      type: "array",
      items: {
        type: "object",
        properties: {
          id: { type: "string" },
          explanation: { type: "string" },
          suggestion: { type: "string" },
        },
        required: ["id", "explanation", "suggestion"],
      },
    },
  },
  required: ["explanations"],
} as const;
