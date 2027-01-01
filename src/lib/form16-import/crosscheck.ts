import type { Form16ReviewField } from "./parse";

export type Form16Warning = { code: string; message: string };

function num(fields: Form16ReviewField[], key: string) {
  return fields.find((f) => f.key === key)?.numericValue ?? null;
}

function text(fields: Form16ReviewField[], key: string) {
  return fields.find((f) => f.key === key)?.value || "";
}

function present(values: Array<number | null>) {
  return values.filter((v): v is number => v != null);
}

export function crossCheckForm16(fields: Form16ReviewField[], opts?: { returnAssessmentYear?: string; profilePan?: string }): Form16Warning[] {
  const warnings: Form16Warning[] = [];
  const gross = num(fields, "grossSalary");
  const parts = present([num(fields, "salary17_1"), num(fields, "perquisites17_2"), num(fields, "profitsInLieu17_3")]);
  if (gross != null && parts.length) {
    const sum = parts.reduce((s, n) => s + n, 0);
    if (Math.abs(sum - gross) > 2) {
      warnings.push({
        code: "GROSS_BREAKUP_MISMATCH",
        message: `Salary breakup (${sum.toLocaleString("en-IN")}) does not match gross salary (${gross.toLocaleString("en-IN")}).`,
      });
    }
  }

  const exemptParts = present([num(fields, "hraExemption"), num(fields, "ltaExemption"), num(fields, "otherSec10")]);
  const exemptTotal = num(fields, "exemptAllowances");
  if (exemptTotal != null && exemptParts.length) {
    const sum = exemptParts.reduce((s, n) => s + n, 0);
    if (Math.abs(sum - exemptTotal) > 2) {
      warnings.push({
        code: "EXEMPTION_MISMATCH",
        message: `Section 10 components (${sum.toLocaleString("en-IN")}) do not match total exempt allowances (${exemptTotal.toLocaleString("en-IN")}).`,
      });
    }
  }

  const taxable = num(fields, "taxableIncome");
  if (gross != null && taxable != null) {
    const exempt = exemptTotal ?? exemptParts.reduce((s, n) => s + n, 0);
    const std = num(fields, "standardDeduction") ?? 0;
    const pt = num(fields, "professionalTax") ?? 0;
    const expected = gross - exempt - std - pt;
    if (Math.abs(expected - taxable) > 2) {
      warnings.push({
        code: "TAXABLE_MISMATCH",
        message: `Gross salary minus exemptions, standard deduction and professional tax is ${expected.toLocaleString("en-IN")}, but taxable income is ${taxable.toLocaleString("en-IN")}.`,
      });
    }
  }

  const quarters = present([num(fields, "tdsQuarter1"), num(fields, "tdsQuarter2"), num(fields, "tdsQuarter3"), num(fields, "tdsQuarter4")]);
  const tdsTotal = num(fields, "tdsTotal");
  if (tdsTotal != null && quarters.length) {
    const sum = quarters.reduce((s, n) => s + n, 0);
    if (Math.abs(sum - tdsTotal) > 2) {
      warnings.push({
        code: "TDS_QUARTER_MISMATCH",
        message: `Quarterly TDS (${sum.toLocaleString("en-IN")}) does not match total TDS (${tdsTotal.toLocaleString("en-IN")}).`,
      });
    }
  }

  const viaParts = present([
    num(fields, "deduction80C"),
    num(fields, "deduction80CCC"),
    num(fields, "deduction80CCD1"),
    num(fields, "deduction80CCD1B"),
    num(fields, "deduction80CCD2"),
    num(fields, "deduction80D"),
    num(fields, "deduction80E"),
    num(fields, "deduction80G"),
    num(fields, "deduction80TTA"),
    num(fields, "deduction80TTB"),
  ]);
  const viaTotal = num(fields, "chapterViaTotal");
  if (viaTotal != null && viaParts.length) {
    const sum = viaParts.reduce((s, n) => s + n, 0);
    if (Math.abs(sum - viaTotal) > 2) {
      warnings.push({
        code: "CHAPTER_VIA_MISMATCH",
        message: `Chapter VI-A components (${sum.toLocaleString("en-IN")}) do not match the Chapter VI-A total (${viaTotal.toLocaleString("en-IN")}).`,
      });
    }
  }

  const ay = text(fields, "assessmentYear");
  const expectedAy = opts?.returnAssessmentYear || "2026-27";
  if (ay && ay !== expectedAy) {
    warnings.push({
      code: "AY_MISMATCH",
      message: `Form 16 assessment year is ${ay}. This return is for AY ${expectedAy}.`,
    });
  }

  const pan = text(fields, "employeePan");
  const profilePan = (opts?.profilePan || "").toUpperCase();
  if (pan && profilePan && pan !== profilePan) {
    warnings.push({
      code: "PAN_MISMATCH",
      message: "The PAN on this Form 16 does not match the PAN already saved on your profile.",
    });
  }

  for (const field of fields) {
    if (field.invalid) {
      warnings.push({ code: "INVALID_FIELD", message: `${field.label} does not look valid. Edit it before confirming.` });
    }
  }

  return warnings;
}

export function exemptionTotal(fields: Form16ReviewField[]) {
  const total = num(fields, "exemptAllowances");
  if (total != null) return total;
  const parts = present([num(fields, "hraExemption"), num(fields, "ltaExemption"), num(fields, "otherSec10")]);
  if (!parts.length) return null;
  return parts.reduce((s, n) => s + n, 0);
}
