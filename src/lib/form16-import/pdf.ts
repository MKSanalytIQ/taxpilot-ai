import { DocumentLimitError, MAX_PDF_PAGES } from "@/lib/documents/limits";

export async function assertForm16PdfLimits(bytes: Buffer, mimeType: string) {
  if (mimeType !== "application/pdf") return;
  if (bytes.length < 5 || bytes.subarray(0, 5).toString("ascii") !== "%PDF-") {
    throw new DocumentLimitError("PDF_PAGE_LIMIT");
  }
  try {
    const { getDocumentProxy } = await import("unpdf");
    const pdf = await getDocumentProxy(new Uint8Array(bytes));
    if (pdf.numPages > MAX_PDF_PAGES) throw new DocumentLimitError("PDF_PAGE_LIMIT");
  } catch (error) {
    if (error instanceof DocumentLimitError) throw error;
    // Scanned or unusual PDFs can fail text extraction; Gemini still reads the file.
  }
}
