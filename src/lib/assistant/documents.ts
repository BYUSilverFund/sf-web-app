import { fetchAuthSession } from "aws-amplify/auth";
import { API_BASE_URL } from "@/lib/variables";
import type { AssistantSource } from "./adapter";

export async function downloadDocument(source: AssistantSource, fund?: string) {
  if (!source.documentId || !/^[a-f0-9]{64}$/.test(source.documentId))
    throw new Error("This document is unavailable for download.");
  const session = await fetchAuthSession();
  const token = session.tokens?.accessToken?.toString();
  if (!token) throw new Error("Please sign in again to download the document.");
  const scope =
    fund && fund !== "all_funds" ? `?fund=${encodeURIComponent(fund)}` : "";
  const response = await fetch(
    `${API_BASE_URL}chat/documents/${source.documentId}${scope}`,
    {
      headers: { Authorization: `Bearer ${token}` },
      redirect: "error",
      cache: "no-store",
    },
  );
  if (!response.ok)
    throw new Error(
      response.status === 401 || response.status === 403
        ? "Please sign in again to download the document."
        : "The document is unavailable or changed. Refresh the research and try again.",
    );
  const blob = await response.blob();
  const expectedHash = response.headers.get("X-Content-SHA256");
  if (expectedHash) {
    const digest = await crypto.subtle.digest(
      "SHA-256",
      await blob.arrayBuffer(),
    );
    const hash = Array.from(new Uint8Array(digest), (b) =>
      b.toString(16).padStart(2, "0"),
    ).join("");
    if (hash !== expectedHash)
      throw new Error("Original document changed; refresh the research.");
  }
  const filename = source.filename ?? source.documentName.split(/[\\/]/).pop()!;
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

// Retain the existing local-workbook client contract.
export const downloadWorkbook = downloadDocument;
