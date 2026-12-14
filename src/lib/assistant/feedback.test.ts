import { afterEach, expect, it, vi } from "vitest";
import { fetchAuthSession } from "aws-amplify/auth";
import { submitFeedback, removeFeedback } from "./feedback";
import type { FeedbackPayload } from "./adapter";
vi.mock("aws-amplify/auth", () => ({
  fetchAuthSession: vi.fn(async () => ({
    tokens: { accessToken: "current-test-token" },
  })),
}));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});
const payload: FeedbackPayload = {
  submissionId: "4487a542-e958-4ab8-95d5-b87f19171cd6",
  requestId: "ba134a40-a258-4a83-8146-267e195496f4",
  kind: "thumbs_up",
  reason: "other",
  question: "Question",
  answer: "Answer",
  fund: null,
  sources: [],
  comment: "",
};
it("posts the exact snapshot with a current access token and abort signal", async () => {
  const receipt = {
    feedbackId: "test-id",
    status: "saved",
    reviewStatus: "unreviewed",
    snapshotOrigin: "client_reported",
  };
  const fetcher = vi
    .fn()
    .mockResolvedValue(new Response(JSON.stringify(receipt)));
  vi.stubGlobal("fetch", fetcher);
  const signal = new AbortController().signal;
  expect(await submitFeedback(payload, { signal })).toEqual(receipt);
  expect(fetcher).toHaveBeenCalledWith(
    expect.stringMatching(/\/chat\/feedback$/),
    expect.objectContaining({
      body: JSON.stringify(payload),
      signal,
      redirect: "error",
      headers: expect.objectContaining({
        Authorization: "Bearer current-test-token",
      }),
    }),
  );
});
it.each([401, 403, 409, 413, 422, 429, 503])(
  "does not acknowledge HTTP %s as saved",
  async (status) => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(new Response("Private backend details", { status })),
    );
    await expect(submitFeedback(payload)).rejects.toThrow(
      /sign in|retry|investigation/,
    );
  },
);
it("rejects unconfirmed success and sends nothing when signed out", async () => {
  const fetcher = vi
    .fn()
    .mockResolvedValue(new Response(JSON.stringify({ status: "ok" })));
  vi.stubGlobal("fetch", fetcher);
  await expect(submitFeedback(payload)).rejects.toThrow(/not confirmed/);
  vi.mocked(fetchAuthSession).mockResolvedValueOnce({} as never);
  await expect(submitFeedback(payload)).rejects.toThrow(/sign in/);
  expect(fetcher).toHaveBeenCalledTimes(1);
});
it("rejects oversized snapshots instead of silently dropping financial evidence", async () => {
  const fetcher = vi.fn();
  vi.stubGlobal("fetch", fetcher);
  await expect(
    submitFeedback({ ...payload, answer: "a".repeat(32001) }),
  ).rejects.toThrow(/size limit/);
  expect(fetcher).not.toHaveBeenCalled();
});

it("serializes a flag explanation without dropping Unicode or newlines", async () => {
  const flag = {
    ...payload,
    kind: "flag" as const,
    comment: "Synthetic café note\nSecond line 🔎",
  };
  const fetcher = vi.fn().mockResolvedValue(
    new Response(
      JSON.stringify({
        feedbackId: "test-id",
        status: "saved",
        reviewStatus: "unreviewed",
        snapshotOrigin: "client_reported",
      }),
    ),
  );
  vi.stubGlobal("fetch", fetcher);
  await submitFeedback(flag);
  expect(JSON.parse(fetcher.mock.calls[0][1].body)).toEqual(flag);
});

it("removes a rating with authentication and no research snapshot", async () => {
  const feedbackId = "1a1f69e3-3135-4015-ad47-e5772191220e";
  const receipt = { feedbackId, status: "removed" };
  const fetcher = vi
    .fn()
    .mockResolvedValue(new Response(JSON.stringify(receipt)));
  vi.stubGlobal("fetch", fetcher);
  const signal = new AbortController().signal;
  expect(await removeFeedback(feedbackId, { signal })).toEqual(receipt);
  expect(fetcher).toHaveBeenCalledWith(
    expect.stringContaining(`/chat/feedback/${feedbackId}`),
    expect.objectContaining({
      method: "DELETE",
      signal,
      redirect: "error",
      headers: expect.objectContaining({
        Authorization: "Bearer current-test-token",
      }),
    }),
  );
  expect(fetcher.mock.calls[0][1]).not.toHaveProperty("body");
});

it.each([401, 403, 404, 429, 503])(
  "does not clear a rating after HTTP %s",
  async (status) => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response("Private details", { status })),
    );
    await expect(removeFeedback(payload.submissionId)).rejects.toThrow(
      /sign in|retry/,
    );
  },
);

it("rejects an unconfirmed removal and unsafe rating IDs", async () => {
  const fetcher = vi
    .fn()
    .mockResolvedValue(
      new Response(JSON.stringify({ status: "removed", feedbackId: "wrong" })),
    );
  vi.stubGlobal("fetch", fetcher);
  await expect(removeFeedback(payload.submissionId)).rejects.toThrow(
    /not confirmed/,
  );
  await expect(removeFeedback("../other-user")).rejects.toThrow(/identified/);
  expect(fetcher).toHaveBeenCalledTimes(1);
});
