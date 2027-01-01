import { geminiFailureMessage } from "@/lib/ai/gemini";

export function aiImportErrorMessage(code?: string | null, detail?: string | null) {
  const friendly = geminiFailureMessage(detail || "");
  if (friendly) return friendly;
  const key = String(code || "").toLowerCase();
  if (!key) return "";
  if (key === "unconfigured") return "AI document import is unavailable because GEMINI_API_KEY is not configured. You can still upload the file on the documents page or enter figures manually.";
  if (key === "file") return "Please choose a file to import.";
  if (key === "invalid_type") return "AI import accepts PDF, JPEG, PNG, CSV, TXT, or XLSX.";
  if (key === "empty") return "This file is empty and cannot be processed.";
  if (key === "oversize") return "This file is too large. Maximum size is 12 MB.";
  if (key === "pages") return "This PDF exceeds the page limit. Enter the values manually.";
  if (key === "storage") return "Document storage is not configured. The file was not saved.";
  if (key === "rate") return "Too many AI imports. Wait a few minutes and try again.";
  if (key === "timeout") return "Reading this document took too long. Try a clearer file, or enter the values manually.";
  if (key === "ai_failed") return "The document could not be read. Try a clearer file, or enter the values manually.";
  if (key === "ai_malformed") return "The extracted figures could not be validated. Enter the values manually.";
  if (key === "ai_empty") return "No figures were found in this file. Check the document type, or enter the values manually.";
  if (key === "confirm") return "Confirm the reviewed figures before they are applied.";
  if (key === "kind") return "Choose AIS, TIS, or bank statement.";
  return "AI import failed. Check the file and try again.";
}

export function isAiImportMime(mime: string) {
  return [
    "application/pdf",
    "image/jpeg",
    "image/png",
    "text/csv",
    "text/plain",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ].includes(mime);
}
