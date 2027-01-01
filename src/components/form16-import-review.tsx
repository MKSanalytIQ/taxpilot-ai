"use client";

import { useMemo, useState } from "react";
import { confirmForm16ImportAction } from "@/app/form16-import-actions";
import { Badge, Button, Card, Input, Label } from "@/components/ui";
import { crossCheckForm16 } from "@/lib/form16-import/crosscheck";
import { FORM16_IMPORT_FIELDS } from "@/lib/form16-import/fields";
import { fieldsFromEditedValues, type Form16ReviewField } from "@/lib/form16-import/parse";

export function Form16ImportReview({
  returnId,
  documentId,
  fields,
  assessmentYear,
  profilePan,
}: {
  returnId: string;
  documentId: string;
  fields: Form16ReviewField[];
  assessmentYear: string;
  profilePan: string;
}) {
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(fields.map((f) => [f.key, f.value])),
  );
  const live = useMemo(() => fieldsFromEditedValues(values, fields), [values, fields]);
  const warnings = useMemo(
    () => crossCheckForm16(live, { returnAssessmentYear: assessmentYear, profilePan }),
    [live, assessmentYear, profilePan],
  );
  const groups = [...new Set(FORM16_IMPORT_FIELDS.map((f) => f.group))];
  const panMismatch = warnings.some((w) => w.code === "PAN_MISMATCH");

  return (
    <form action={confirmForm16ImportAction} className="space-y-4">
      <input type="hidden" name="returnId" value={returnId} />
      <input type="hidden" name="documentId" value={documentId} />
      {warnings.length ? (
        <Card className="border-amber-200 bg-amber-50">
          <p className="font-medium">Cross-check warnings</p>
          <ul className="sans mt-2 list-disc space-y-1 pl-5 text-sm text-amber-950">
            {warnings.map((w) => (
              <li key={w.code + w.message}>{w.message}</li>
            ))}
          </ul>
        </Card>
      ) : (
        <Card>
          <p className="sans text-sm text-[#5c6773]">Totals currently cross-check. Review every field before confirming.</p>
        </Card>
      )}
      {groups.map((group) => (
        <Card key={group} className="space-y-3">
          <p className="font-medium">{group}</p>
          {live
            .filter((f) => f.group === group)
            .map((field) => {
              const highlight = field.missing || field.lowConfidence || field.invalid;
              return (
                <div key={field.key} className={highlight ? "rounded-md border border-amber-300 bg-amber-50 p-3" : ""}>
                  <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                    <Label htmlFor={field.key}>{field.label}</Label>
                    {field.missing ? (
                      <Badge tone="warn">Missing</Badge>
                    ) : field.invalid ? (
                      <Badge tone="err">Check value</Badge>
                    ) : field.lowConfidence ? (
                      <Badge tone="warn">Low confidence {(field.confidence * 100).toFixed(0)}%</Badge>
                    ) : (
                      <Badge tone="ok">{(field.confidence * 100).toFixed(0)}%</Badge>
                    )}
                  </div>
                  <Input
                    id={field.key}
                    name={field.key}
                    value={values[field.key] ?? ""}
                    onChange={(e) => setValues((prev) => ({ ...prev, [field.key]: e.target.value }))}
                    inputMode={field.kind === "amount" ? "numeric" : undefined}
                    aria-label={field.label}
                    className="min-h-11"
                  />
                </div>
              );
            })}
        </Card>
      ))}
      {panMismatch ? (
        <label className="sans flex items-start gap-2 text-sm">
          <input type="checkbox" name="updatePan" value="1" className="mt-1" />
          Update the PAN on my profile to the PAN on this Form 16
        </label>
      ) : null}
      <label className="sans flex items-start gap-2 text-sm">
        <input type="checkbox" name="confirm" value="1" required className="mt-1" />
        I have reviewed these figures. Apply them to my return.
      </label>
      <Button type="submit" className="min-h-11 w-full sm:w-auto">
        Confirm and apply to return
      </Button>
    </form>
  );
}
