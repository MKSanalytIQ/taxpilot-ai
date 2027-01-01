import { geminiFailureMessage } from "@/lib/ai/gemini";

export function form16ImportErrorMessage(code?: string | null, detail?: string | null) {
  const friendly = geminiFailureMessage(detail || "");
  if (friendly) return friendly;
  const key = String(code || "").toLowerCase();
  if (!key) return "";
  if (key === "unconfigured") return "AI import from Form 16 is not configured on this deployment. Enter the figures manually, or ask the operator to set GEMINI_API_KEY.";
  if (key === "file") return "Please choose a Form 16 PDF or photo.";
  if (key === "invalid_type") return "Form 16 import accepts PDF, JPEG, or PNG files only.";
  if (key === "empty") return "This file is empty and cannot be processed.";
  if (key === "oversize") return "This file is too large. Maximum size is 12 MB.";
  if (key === "pages") return "This PDF exceeds the page limit. Enter the values manually.";
  if (key === "storage") return "Document storage is not configured. The file was not saved.";
  if (key === "rate") return "Too many Form 16 imports. Wait a few minutes and try again.";
  if (key === "timeout") return "Reading this Form 16 took too long. Try a clearer file, or enter the values manually.";
  if (key === "ai_failed") return "The Form 16 could not be read. Try a clearer PDF or photo, or enter the values manually.";
  if (key === "ai_malformed") return "The extracted figures could not be validated. Enter the values manually.";
  if (key === "ai_empty") return "No Form 16 figures were found in this file. Check that it is a Form 16, or enter the values manually.";
  if (key === "confirm") return "Confirm the reviewed figures before they are applied to your return.";
  return "Form 16 import failed. Check the file and try again.";
}

export function isForm16ImportMime(mime: string) {
  return mime === "application/pdf" || mime === "image/jpeg" || mime === "image/png";
}
