import { describe, expect, it } from "vitest";
import { parseAiImport, fieldsFromEdits } from "@/lib/ai-import/parse";
import { extractAiImport } from "@/lib/ai-import/extract";
import { compareReturnSources } from "@/lib/ai/mismatch";
import { computeTaxSavingSnapshot } from "@/lib/ai/tips";
import { answerReturnQuestion, detectReplyLanguage } from "@/lib/ai/assistant";
import { geminiFailureMessage } from "@/lib/ai/gemini";
import { fixtures } from "@/lib/tax/fixtures";
import { TaxEngine } from "@/lib/tax/engine";

describe("AIS AI import parse", () => {
  it("validates totals and line items and flags low confidence", () => {
    const parsed = parseAiImport(
      {
        fields: {
          salary: { value: 840000, confidence: 0.93 },
          interest: { value: "12,400", confidence: 0.4 },
          dividend: { value: null, confidence: 0 },
          securities: { value: null, confidence: 0 },
          mutualFund: { value: null, confidence: 0 },
          rent: { value: 0, confidence: 0.8 },
          tds: { value: 40000, confidence: 0.91 },
          tcs: { value: null, confidence: 0 },
          other: { value: null, confidence: 0 },
        },
        lines: [{ informationCode: "TDS-192", description: "Salary", amount: 840000, confidence: 0.9 }],
      },
      "AIS",
    );
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.fields.find((f) => f.key === "salary")?.numericValue).toBe(840000);
    expect(parsed.fields.find((f) => f.key === "interest")?.lowConfidence).toBe(true);
    expect(parsed.fields.find((f) => f.key === "dividend")?.missing).toBe(true);
    expect(parsed.lines[0]?.informationCode).toBe("TDS-192");
  });

  it("rejects malformed model output", () => {
    expect(parseAiImport("not-json", "AIS")).toEqual({ ok: false, error: "AI_MALFORMED" });
  });

  it("keeps user edits", () => {
    const parsed = parseAiImport(
      { fields: { interestCredits: { value: 1200, confidence: 0.9 }, largeCreditTotal: { value: null, confidence: 0 }, largeDebitTotal: { value: null, confidence: 0 } }, lines: [] },
      "BANK_STATEMENT",
    );
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const edited = fieldsFromEdits("BANK_STATEMENT", { interestCredits: "1500" }, parsed.fields);
    expect(edited.find((f) => f.key === "interestCredits")?.numericValue).toBe(1500);
  });
});

describe("AIS AI extract", () => {
  it("uses the injected model call", async () => {
    const result = await extractAiImport(
      { kind: "TIS", bytes: Buffer.from("tis"), mimeType: "text/plain", fileName: "tis.txt" },
      async () => ({
        ok: true,
        model: "mock",
        text: JSON.stringify({
          fields: {
            reportedIncome: { value: 900000, confidence: 0.9 },
            processed: { value: 900000, confidence: 0.8 },
            salary: { value: 840000, confidence: 0.9 },
            interest: { value: 20000, confidence: 0.88 },
            dividend: { value: 1000, confidence: 0.8 },
            tds: { value: 40000, confidence: 0.9 },
            tcs: { value: null, confidence: 0 },
          },
          lines: [],
        }),
      }),
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.fields.find((f) => f.key === "interest")?.numericValue).toBe(20000);
  });

  it("surfaces model failures", async () => {
    const result = await extractAiImport(
      { kind: "AIS", bytes: Buffer.from("%PDF-"), mimeType: "application/pdf", fileName: "ais.pdf" },
      async () => ({ ok: false, error: "TIMEOUT" }),
    );
    expect(result).toEqual({ ok: false, error: "TIMEOUT" });
  });
});

describe("mismatch checker", () => {
  it("computes differences and severity from the sources", () => {
    const rows = compareReturnSources({
      form16Salary: 840000,
      form16Tds: 40000,
      aisSalary: 860000,
      aisInterest: 18000,
      aisDividend: 0,
      aisTds: 40000,
      tisSalary: null,
      tisInterest: null,
      tisDividend: null,
      tisTds: null,
      enteredSalary: 840000,
      enteredTds: 40000,
      enteredInterest: 5000,
      enteredDividend: null,
    });
    const salary = rows.find((r) => r.id === "salary");
    const interest = rows.find((r) => r.id === "interest");
    expect(salary?.difference).toBe(20000);
    expect(salary?.severity).toBe("HIGH");
    expect(interest?.difference).toBe(13000);
    expect(rows.find((r) => r.id === "tds")).toBeUndefined();
  });
});

describe("tax-saving snapshot", () => {
  it("uses the rules engine for both regimes and unused 80C room", () => {
    const data = {
      ...fixtures.salaryPlusBusiness,
      regime: "NEW" as const,
      deductions: [{ section: "80C", amount: 50000 }],
    };
    const snapshot = computeTaxSavingSnapshot(data);
    expect(snapshot.newRegimeTax).toBe(TaxEngine.calculate({ ...data, regime: "NEW" }).totalTax);
    expect(snapshot.oldRegimeTax).toBe(TaxEngine.calculate({ ...data, regime: "OLD" }).totalTax);
    expect(snapshot.unused.find((row) => row.section === "80C")?.unused).toBe(100000);
  });
});

describe("Gemini failure messages", () => {
  it("explains depleted credits without showing the raw API payload", () => {
    expect(geminiFailureMessage('{"error":{"code":402,"message":"Your prepayment credits are depleted."}}')).toMatch(/no remaining credits/);
  });
});

describe("tax assistant", () => {
  it("detects Hindi and returns a mocked reply", async () => {
    expect(detectReplyLanguage("मेरा कर कितना है?")).toBe("hi");
    const result = await answerReturnQuestion(
      "What is my tax?",
      {
        assessmentYear: "2026-27",
        regime: "NEW",
        itrType: "ITR-4",
        salaryGross: 840000,
        salaryTds: 40000,
        interest: 0,
        dividend: 0,
        deductions: [],
        taxableIncome: 765000,
        totalTax: 0,
        refundOrPayable: 40000,
      },
      async () => ({ ok: true, text: JSON.stringify({ reply: "The rules engine computed total tax of ₹0.", language: "en" }), model: "mock" }),
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.reply).toContain("₹0");
  });

  it("rejects an empty question", async () => {
    const result = await answerReturnQuestion("  ", {
      assessmentYear: "2026-27",
      regime: "NEW",
      itrType: "ITR-4",
      salaryGross: 0,
      salaryTds: 0,
      interest: 0,
      dividend: 0,
      deductions: [],
      taxableIncome: null,
      totalTax: null,
      refundOrPayable: null,
    });
    expect(result).toEqual({ ok: false, error: "EMPTY" });
  });
});
