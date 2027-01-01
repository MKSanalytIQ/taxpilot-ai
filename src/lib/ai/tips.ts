import { TaxEngine } from "@/lib/tax/engine";
import type { NormalizedReturn } from "@/lib/tax/model";
import { LIMITS, STANDARD_DEDUCTION_NEW, STANDARD_DEDUCTION_OLD } from "@/lib/tax-rules/ay2026_27/deductions";

export type TaxSavingSnapshot = {
  currentRegime: "NEW" | "OLD";
  newRegimeTax: number;
  oldRegimeTax: number;
  cheaperRegime: "NEW" | "OLD" | "SAME";
  taxDifference: number;
  unused: Array<{ section: string; claimed: number; limit: number; unused: number; note: string }>;
};

function claimed(data: NormalizedReturn, sections: string[]) {
  return data.deductions.filter((d) => sections.includes(d.section)).reduce((s, d) => s + Math.max(0, d.amount), 0);
}

export function computeTaxSavingSnapshot(data: NormalizedReturn): TaxSavingSnapshot {
  const newTax = TaxEngine.calculate({ ...data, regime: "NEW" }).totalTax;
  const oldTax = TaxEngine.calculate({ ...data, regime: "OLD" }).totalTax;
  const unused: TaxSavingSnapshot["unused"] = [];
  const add = (section: string, amount: number, limit: number, note: string) => {
    unused.push({ section, claimed: amount, limit, unused: Math.max(0, limit - amount), note });
  };
  add("80C", claimed(data, ["80C", "80CCC", "80CCD(1)"]), LIMITS["80C"], "80C, 80CCC and 80CCD(1) share a ₹1,50,000 ceiling. These apply in the old regime.");
  add("80CCD(1B)", claimed(data, ["80CCD(1B)"]), LIMITS["80CCD(1B)"], "Additional NPS deduction, old regime.");
  add("80D", claimed(data, ["80D", "80D_SELF", "80D_SELF_PREVENTIVE", "80D_SELF_MEDICAL", "80D_PARENTS", "80D_PARENTS_PREVENTIVE", "80D_PARENTS_MEDICAL"]), LIMITS["80D_SELF_SENIOR"], "Health insurance. The engine applies the age-based cap.");
  const homeLoan = data.houseProperties.reduce((s, p) => s + Math.max(0, p.interestOnLoan), 0);
  add("24B", homeLoan, LIMITS["24B_SELF_OCCUPIED"], "Home-loan interest on a self-occupied property is considered in the old regime, up to ₹2,00,000.");
  if (data.salary.gross > 0 && data.salary.exemptions <= 0) {
    unused.push({
      section: "HRA",
      claimed: 0,
      limit: 0,
      unused: 0,
      note: "No salary exemption is entered. If you receive HRA and pay rent, the old-regime exemption may apply. The rules engine uses the exemption amount you confirm.",
    });
  }
  unused.push({
    section: "STD",
    claimed: data.regime === "NEW" ? STANDARD_DEDUCTION_NEW : STANDARD_DEDUCTION_OLD,
    limit: data.regime === "NEW" ? STANDARD_DEDUCTION_NEW : STANDARD_DEDUCTION_OLD,
    unused: 0,
    note: `Standard deduction is applied by the rules engine: ₹${STANDARD_DEDUCTION_NEW.toLocaleString("en-IN")} new regime, ₹${STANDARD_DEDUCTION_OLD.toLocaleString("en-IN")} old regime.`,
  });
  return {
    currentRegime: data.regime,
    newRegimeTax: newTax,
    oldRegimeTax: oldTax,
    cheaperRegime: newTax === oldTax ? "SAME" : newTax < oldTax ? "NEW" : "OLD",
    taxDifference: Math.abs(newTax - oldTax),
    unused: unused.filter((row) => row.section === "STD" || row.section === "HRA" || row.unused > 0),
  };
}

export const TIPS_EXPLAIN_SCHEMA = {
  type: "object",
  properties: {
    summary: { type: "string" },
    suggestions: { type: "array", items: { type: "string" } },
  },
  required: ["summary", "suggestions"],
} as const;
