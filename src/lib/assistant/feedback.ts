import { fetchAuthSession } from "aws-amplify/auth";
import { API_BASE_URL } from "@/lib/variables";
import type { FeedbackPayload, FeedbackReceipt } from "./adapter";

/** Authenticated, explicit feedback only. No private payloads in logs/storage. */
export async function submitFeedback(
  payload: FeedbackPayload,
  options?: { signal?: AbortSignal },
): Promise<FeedbackReceipt> {
  const body = JSON.stringify(payload);
  if (
    payload.sources.length > 32 ||
    payload.answer.length > 32000 ||
    JSON.stringify(payload.sources).length > 60000 ||
    new TextEncoder().encode(body).length > 65536
  )
    throw new Error(
      "This response exceeds the feedback size limit. Keep the request ID for investigation.",
    );
  const session = await fetchAuthSession();
  const token = session.tokens?.accessToken?.toString();
  if (!token) throw new Error("Please sign in again to submit feedback.");
  const response = await fetch(`${API_BASE_URL}chat/feedback`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body,
    signal: options?.signal,
    redirect: "error",
  });
  if (!response.ok) {
    if ([401, 403].includes(response.status))
      throw new Error("Please sign in again to submit feedback.");
    if (response.status === 429)
      throw new Error(
        "Too many requests. Please wait before retrying feedback.",
      );
    if ([413, 422].includes(response.status))
      throw new Error(
        "This response could not be accepted for feedback. Keep the request ID for investigation.",
      );
    throw new Error("Feedback could not be saved. Please retry.");
  }
  const receipt = await response.json();
  if (
    receipt.status !== "saved" ||
    typeof receipt.feedbackId !== "string" ||
    !receipt.feedbackId ||
    receipt.reviewStatus !== "unreviewed" ||
    receipt.snapshotOrigin !== "client_reported"
  )
    throw new Error("Feedback was not confirmed. Please retry.");
  return receipt;
}
