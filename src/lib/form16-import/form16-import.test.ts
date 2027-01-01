import { describe, expect, it } from "vitest";
import { parseForm16Extraction, fieldsFromEditedValues } from "./parse";
import { crossCheckForm16 } from "./crosscheck";
import { mapForm16ToPrefill } from "./prefill";
import { extractForm16WithAi } from "./extract";
import { FORM16_IMPORT_FIELDS } from "./fields";

function samplePayload(overrides: Record<string, unknown> = {}) {
  const base: Record<string, { value: string | number | null; confidence: number }> = {};
  for (const field of FORM16_IMPORT_FIELDS) {
    base[field.key] = { value: null, confidence: 0 };
  }
  Object.assign(base, {
    employerName: { value: "Acme Pvt Ltd", confidence: 0.94 },
    employerTan: { value: "MUMM12345B", confidence: 0.96 },
    employeeName: { value: "Ravi Kumar", confidence: 0.9 },
    employeePan: { value: "AAAPA1234A", confidence: 0.97 },
    assessmentYear: { value: "2026-27", confidence: 0.95 },
    financialYear: { value: "2025-26", confidence: 0.93 },
    taxRegime: { value: "NEW", confidence: 0.8 },
    salary17_1: { value: 1200000, confidence: 0.9 },
    perquisites17_2: { value: 50000, confidence: 0.88 },
    profitsInLieu17_3: { value: 0, confidence: 0.7 },
    grossSalary: { value: 1250000, confidence: 0.95 },
    hraExemption: { value: 120000, confidence: 0.86 },
    exemptAllowances: { value: 120000, confidence: 0.9 },
    standardDeduction: { value: 75000, confidence: 0.92 },
    professionalTax: { value: 2500, confidence: 0.84 },
    deduction80C: { value: 150000, confidence: 0.9 },
    deduction80D: { value: 25000, confidence: 0.88 },
    chapterViaTotal: { value: 175000, confidence: 0.85 },
    taxableIncome: { value: 1052500, confidence: 0.8 },
    tdsQuarter1: { value: 25000, confidence: 0.9 },
    tdsQuarter2: { value: 25000, confidence: 0.9 },
    tdsQuarter3: { value: 30000, confidence: 0.9 },
    tdsQuarter4: { value: 30000, confidence: 0.9 },
    tdsTotal: { value: 110000, confidence: 0.96 },
    ...overrides,
  });
  return base;
}

describe("Form 16 AI parse", () => {
  it("parses structured JSON and normalizes amounts, PAN and TAN", () => {
    const parsed = parseForm16Extraction(JSON.stringify(samplePayload()));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.fields.find((f) => f.key === "employeePan")?.value).toBe("AAAPA1234A");
    expect(parsed.fields.find((f) => f.key === "grossSalary")?.numericValue).toBe(1250000);
    expect(parsed.fields.find((f) => f.key === "ltaExemption")?.missing).toBe(true);
  });

  it("accepts fenced JSON and a nested fields object", () => {
    const parsed = parseForm16Extraction("```json\n" + JSON.stringify({ fields: samplePayload() }) + "\n```");
    expect(parsed.ok).toBe(true);
  });

  it("rejects malformed model output", () => {
    expect(parseForm16Extraction("not-json").ok).toBe(false);
    expect(parseForm16Extraction({ hello: "world" }).ok).toBe(false);
  });

  it("flags invalid PAN and low confidence", () => {
    const parsed = parseForm16Extraction(
      samplePayload({
        employeePan: { value: "BADPAN", confidence: 0.4 },
        employerName: { value: "Acme", confidence: 0.4 },
      }),
    );
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.fields.find((f) => f.key === "employeePan")?.invalid).toBe(true);
    expect(parsed.fields.find((f) => f.key === "employerName")?.lowConfidence).toBe(true);
  });
});

describe("Form 16 cross-check", () => {
  it("warns when breakup, TDS quarters, or AY do not match", () => {
    const parsed = parseForm16Extraction(
      samplePayload({
        grossSalary: { value: 1000000, confidence: 0.9 },
        tdsTotal: { value: 90000, confidence: 0.9 },
        assessmentYear: { value: "2025-26", confidence: 0.9 },
      }),
    );
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const warnings = crossCheckForm16(parsed.fields, { returnAssessmentYear: "2026-27", profilePan: "BBBBB1234B" });
    expect(warnings.map((w) => w.code)).toEqual(
      expect.arrayContaining(["GROSS_BREAKUP_MISMATCH", "TDS_QUARTER_MISMATCH", "AY_MISMATCH", "PAN_MISMATCH"]),
    );
  });

  it("does not warn when totals match", () => {
    const parsed = parseForm16Extraction(samplePayload());
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(crossCheckForm16(parsed.fields, { returnAssessmentYear: "2026-27", profilePan: "AAAPA1234A" })).toEqual([]);
  });
});

describe("Form 16 prefill mapping", () => {
  it("maps confirmed fields onto salary, deductions, PAN and regime", () => {
    const parsed = parseForm16Extraction(samplePayload());
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const mapped = mapForm16ToPrefill(parsed.fields);
    expect(mapped.salary).toMatchObject({
      employerName: "Acme Pvt Ltd",
      employerTan: "MUMM12345B",
      grossSalary: 1250000,
      exemptions: 120000,
      standardDeduction: 75000,
      tds: 110000,
    });
    expect(mapped.profile.pan).toBe("AAAPA1234A");
    expect(mapped.taxRegime).toBe("NEW");
    expect(mapped.deductions).toEqual(
      expect.arrayContaining([
        { section: "80C", amount: 150000 },
        { section: "80D_SELF", amount: 25000 },
      ]),
    );
  });

  it("sums section 10 components when the total exemption is missing", () => {
    const parsed = parseForm16Extraction(
      samplePayload({
        exemptAllowances: { value: null, confidence: 0 },
        hraExemption: { value: 80000, confidence: 0.9 },
        ltaExemption: { value: 20000, confidence: 0.9 },
      }),
    );
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(mapForm16ToPrefill(parsed.fields).salary.exemptions).toBe(100000);
  });

  it("keeps user edits when rebuilding review fields", () => {
    const parsed = parseForm16Extraction(samplePayload());
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const edited = fieldsFromEditedValues({ ...Object.fromEntries(parsed.fields.map((f) => [f.key, f.value])), grossSalary: "1300000" }, parsed.fields);
    expect(edited.find((f) => f.key === "grossSalary")?.numericValue).toBe(1300000);
  });
});

describe("Form 16 AI extract", () => {
  it("uses the injected model call and validates the payload", async () => {
    const result = await extractForm16WithAi(
      { bytes: Buffer.from("%PDF-"), mimeType: "application/pdf", fileName: "form16.pdf", returnAssessmentYear: "2026-27" },
      async () => ({ ok: true, payload: samplePayload(), model: "mock-gemini" }),
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.model).toBe("mock-gemini");
    expect(result.fields.find((f) => f.key === "tdsTotal")?.numericValue).toBe(110000);
  });

  it("surfaces model failures without throwing", async () => {
    const result = await extractForm16WithAi(
      { bytes: Buffer.from("img"), mimeType: "image/png", fileName: "form16.png" },
      async () => ({ ok: false, error: "TIMEOUT" }),
    );
    expect(result).toEqual({ ok: false, error: "TIMEOUT" });
  });
});
