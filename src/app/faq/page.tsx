import { SiteHeader } from "@/components/site-header";
import { Card, Disclaimer } from "@/components/ui";

export default function Faq() {
  const items = [
    ["Does TaxPilot file my return?", "No. You download ITR JSON and upload it on the Income Tax e-filing portal. Direct filing is not implemented."],
    ["Is this government software?", "No. TaxPilot AI is independent and is not affiliated with or endorsed by the Income Tax Department."],
    ["Does the AI calculate my tax?", "No. Tax, eligibility and JSON are produced by versioned rule engines. AI reads documents, explains mismatches and regime comparisons, and answers questions about the computed return."],
    ["Can I import Form 16 with AI?", "Yes. AI import from Form 16 reads a PDF or photo, then shows every extracted figure for review. Values are applied only after you confirm them. Tax is still calculated by the rules engine."],
    ["Can I import AIS, TIS or a bank statement with AI?", "Yes. AI reads a PDF, photo, CSV or Excel file and shows the extracted figures for review. Confirmed interest, dividend and rent can be applied. Salary is filled only if the return has no salary yet. Bank transactions other than confirmed interest stay for review."],
    ["Does the mismatch checker change my return?", "No. It compares Form 16, AIS, TIS and the figures you entered, shows the differences, and can explain them. You decide what to correct."],
    ["Are tax-saving tips advice?", "No. The rules engine computes old and new regime tax and unused deduction room. AI explains those computed numbers. This is not professional tax advice."],
    ["Is the tax assistant chat stored?", "No. Questions and answers stay on the page for that visit and are not stored. The assistant is read-only and replies in English or Hindi."],
    ["Which year is supported?", "Assessment Year 2026–27 (FY 2025–26). ITR-4 is the filing path. ITR-3 can be reviewed, and its JSON download stays off in production unless the deployment explicitly enables it."],
    ["Will AIS overwrite my numbers?", "Never automatically. AIS and TIS figures are applied only after you review and confirm them."],
  ];
  return (
    <div>
      <SiteHeader />
      <div className="mx-auto max-w-3xl px-6 py-16">
        <h1 className="text-4xl">FAQ</h1>
        <div className="mt-8 space-y-3">
          {items.map(([q, a]) => (
            <Card key={q}>
              <p className="text-lg">{q}</p>
              <p className="sans mt-2 text-sm text-[#5c6773]">{a}</p>
            </Card>
          ))}
        </div>
        <div className="mt-8">
          <Disclaimer />
        </div>
      </div>
    </div>
  );
}
