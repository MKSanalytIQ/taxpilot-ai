"use client";

import { useMemo, useState } from "react";
import { confirmAiImportAction } from "@/app/ai-actions";
import { Badge, Button, Card, Input, Label } from "@/components/ui";
import { fieldsFromEdits, type AiReviewField, type AiReviewLine } from "@/lib/ai-import/parse";
import type { AiImportKind } from "@/lib/ai-import/schema";

export function AiImportReview({
  returnId,
  documentId,
  kind,
  fields,
  lines,
}: {
  returnId: string;
  documentId: string;
  kind: AiImportKind;
  fields: AiReviewField[];
  lines: AiReviewLine[];
}) {
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(fields.map((f) => [f.key, f.value])),
  );
  const [lineState] = useState(lines);
  const live = useMemo(() => fieldsFromEdits(kind, values, fields), [kind, values, fields]);
  const groups = [...new Set(live.map((f) => f.group))];

  return (
    <form action={confirmAiImportAction} className="space-y-4">
      <input type="hidden" name="returnId" value={returnId} />
      <input type="hidden" name="documentId" value={documentId} />
      <input type="hidden" name="lineCount" value={String(lineState.length)} />
      {groups.map((group) => (
        <Card key={group} className="space-y-3">
          <p className="font-medium">{group}</p>
          {live
            .filter((f) => f.group === group)
            .map((field) => {
              const highlight = field.missing || field.lowConfidence;
              return (
                <div key={field.key} className={highlight ? "rounded-md border border-amber-300 bg-amber-50 p-3" : ""}>
                  <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                    <Label htmlFor={field.key}>{field.label}</Label>
                    {field.missing ? (
                      <Badge tone="warn">Missing</Badge>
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
                    inputMode="numeric"
                    aria-label={field.label}
                    className="min-h-11"
                  />
                </div>
              );
            })}
        </Card>
      ))}
      {lineState.length ? (
        <Card className="space-y-3">
          <p className="font-medium">{kind === "BANK_STATEMENT" ? "Large transactions and interest credits" : "Reported items"}</p>
          <p className="sans text-sm text-[#5c6773]">
            {kind === "BANK_STATEMENT"
              ? "Interest credits can be applied after you confirm. Other transactions are stored for review and are not treated as income until you classify them."
              : "Items are stored with this document. Category totals above are what can be applied after you confirm."}
          </p>
          {lineState.map((line, index) => (
            <div key={index} className={line.lowConfidence ? "space-y-2 rounded-md border border-amber-300 bg-amber-50 p-3" : "space-y-2"}>
              <div className="grid gap-2 sm:grid-cols-2">
                <Input
                  name={`line.${index}.informationCode`}
                  defaultValue={line.informationCode}
                  aria-label={`Item ${index + 1} information code`}
                  placeholder="Information code"
                />
                <Input name={`line.${index}.date`} defaultValue={line.date} aria-label={`Item ${index + 1} date`} placeholder="Date" />
                <Input
                  name={`line.${index}.description`}
                  defaultValue={line.description}
                  aria-label={`Item ${index + 1} description`}
                  placeholder="Description"
                  className="sm:col-span-2"
                />
                <Input
                  name={`line.${index}.amount`}
                  defaultValue={line.amount}
                  aria-label={`Item ${index + 1} amount`}
                  placeholder="Amount"
                  inputMode="numeric"
                />
                <Input
                  name={`line.${index}.direction`}
                  defaultValue={line.direction}
                  aria-label={`Item ${index + 1} direction`}
                  placeholder="CREDIT or DEBIT"
                />
                <Input
                  name={`line.${index}.category`}
                  defaultValue={line.category}
                  aria-label={`Item ${index + 1} category`}
                  placeholder="Category"
                />
              </div>
            </div>
          ))}
        </Card>
      ) : null}
      <label className="sans flex items-start gap-2 text-sm">
        <input type="checkbox" name="confirm" value="1" required className="mt-1" />
        I have reviewed these figures. Apply the confirmed totals to my return.
      </label>
      <Button type="submit" className="min-h-11 w-full sm:w-auto">
        Confirm and apply to return
      </Button>
    </form>
  );
}
