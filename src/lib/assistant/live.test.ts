import { afterEach, describe, expect, it, vi } from "vitest";
import { ReadableStream } from "node:stream/web";
import { liveAdapter, readChatStream } from "./live";
import { fetchAuthSession } from "aws-amplify/auth";
vi.mock("aws-amplify/auth", () => ({
  fetchAuthSession: vi.fn(async () => ({
    tokens: { accessToken: "test-token" },
  })),
}));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});
const event = (name: string, data: unknown) =>
  `event: ${name}\ndata: ${JSON.stringify(data)}\n\n`;
function stream(text: string, size = 1) {
  const bytes = new TextEncoder().encode(text);
  return new ReadableStream({
    start(controller) {
      for (let i = 0; i < bytes.length; i += size)
        controller.enqueue(bytes.slice(i, i + size));
      controller.close();
    },
  }) as unknown as globalThis.ReadableStream<Uint8Array>;
}
describe("verified dev chat contract", () => {
  it("includes the backend request ID without exposing server error details", async () => {
    await expect(
      readChatStream(
        stream(
          event("meta", { requestId: "trace-123" }) +
            event("error", { message: "private backend details" }),
        ),
      ),
    ).rejects.toThrow(
      "The API could not finish the answer. Please retry. Request ID: trace-123",
    );
  });
  it("parses UTF-8 and CRLF split at every byte, publishing incremental answers and real sources", async () => {
    const update = vi.fn();
    const answer = await readChatStream(
      stream(
        (
          event("meta", { requestId: "r" }) +
          event("delta", { text: "Café " }) +
          event("delta", { text: "[1]" }) +
          event("sources", {
            sources: [
              {
                citation: 1,
                documentKey: "manual.pdf",
                page: 4,
                excerpt: "Evidence",
              },
            ],
          }) +
          event("done", {})
        ).replace(/\n/g, "\r\n"),
      ),
      update,
    );
    expect(update).toHaveBeenCalledWith({
      content: "Café ",
      requestId: "r",
      sources: undefined,
    });
    expect(answer).toEqual({
      content: "Café [1]",
      requestId: "r",
      sourceSnapshots: [
        {
          citation: 1,
          documentKey: "manual.pdf",
          page: 4,
          excerpt: "Evidence",
        },
      ],
      sources: [
        {
          citation: 1,
          documentName: "manual.pdf",
          pages: { start: 4 },
          excerpt: "Evidence",
        },
      ],
    });
    expect(answer.sources?.[0]).not.toHaveProperty("originalPageUrl");
  });
  it.each([
    [event("delta", { text: "partial" }), /connection ended/],
    [
      event("error", { message: "private backend details" }),
      /could not finish/,
    ],
    [event("done", {}), /empty answer/],
    ["event: delta\ndata: invalid\n\n", /JSON|Unexpected/],
  ])(
    "rejects incomplete, failed, empty or malformed streams",
    async (text, message) => {
      await expect(readChatStream(stream(text as string))).rejects.toThrow(
        message,
      );
    },
  );
  it("uses the configured base, current access token, current question only, and abort signal", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValue(
        new Response(
          stream(
            event("delta", { text: "Answer" }) +
              event("sources", { sources: [] }) +
              event("done", {}),
          ),
          { headers: { "Content-Type": "text/event-stream" } },
        ),
      );
    vi.stubGlobal("fetch", fetch);
    const signal = new AbortController().signal;
    await liveAdapter.ask("Question", { signal, onUpdate: vi.fn() });
    expect(fetch).toHaveBeenCalledWith(
      expect.stringMatching(/\/chat\/stream$/),
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ message: "Question" }),
        signal,
        headers: expect.objectContaining({
          Authorization: "Bearer test-token",
        }),
      }),
    );
  });
  it("never calls the API without an access token", async () => {
    vi.mocked(fetchAuthSession).mockResolvedValueOnce({} as never);
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    await expect(liveAdapter.ask("Question")).rejects.toThrow(/sign in/);
    expect(fetch).not.toHaveBeenCalled();
  });
  it.each([401, 403, 429, 500])("handles HTTP %i", async (status) => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response(null, { status })),
    );
    await expect(liveAdapter.ask("Question")).rejects.toThrow(
      status === 429 ? /wait/ : status < 429 ? /sign in/ : /500/,
    );
  });
});

it.each([
  "all_funds",
  "quant",
  "undergrad",
  "grad",
  "quant_paper",
  "brigham_capital",
])("sends structured fund %s with the question", async (fund) => {
  vi.mocked(fetchAuthSession).mockResolvedValue({
    tokens: { accessToken: { toString: () => "token" } },
  } as never);
  const fetcher = vi.fn().mockResolvedValue({
    ok: true,
    headers: new Headers({ "content-type": "text/event-stream" }),
    body: stream(event("delta", { text: "Answer" }) + event("done", {})),
  });
  vi.stubGlobal("fetch", fetcher);
  await liveAdapter.ask("Question", {
    fund,
    signal: new AbortController().signal,
    onUpdate: vi.fn(),
  });
  expect(JSON.parse(fetcher.mock.calls[0][1].body)).toEqual({
    message: "Question",
    fund,
  });
});

it("retains the server's local research mode through streamed updates", async () => {
  const update = vi.fn();
  const result = await readChatStream(
    stream(
      event("meta", { requestId: "local-mode", dataSource: "local_research" }) +
        event("delta", { text: "Local answer" }) +
        event("done", {}),
    ),
    update,
  );
  expect(result).toMatchObject({
    content: "Local answer",
    requestId: "local-mode",
    dataSource: "local_research",
  });
  expect(update).toHaveBeenLastCalledWith(
    expect.objectContaining({ dataSource: "local_research" }),
  );
});

it("sends bounded subject context, not earlier financial answers", async () => {
  const fetcher = vi.fn().mockResolvedValue(
    new Response(
      stream(
        event("meta", {
          requestId: "context",
          subjects: ["CELH"],
          resolvedQuestion: "What was our target price for that? (CELH)",
        }) +
          event("delta", { text: "Answer" }) +
          event("done", {}),
      ),
      { headers: { "content-type": "text/event-stream" } },
    ),
  );
  vi.stubGlobal("fetch", fetcher);
  const context = [{ subjects: ["CELH"], fund: "grad" }];
  const answer = await liveAdapter.ask("What was our target price for that?", {
    fund: "grad",
    context,
    signal: new AbortController().signal,
    onUpdate: vi.fn(),
  });
  expect(JSON.parse(fetcher.mock.calls[0][1].body)).toEqual({
    message: "What was our target price for that?",
    fund: "grad",
    context,
  });
  expect(answer.subjects).toEqual(["CELH"]);
  expect(answer.resolvedQuestion).toContain("(CELH)");
});

it("retains server holdings intent in streamed answers", async () => {
  const answer = await readChatStream(
    stream(
      event("meta", {
        requestId: "holdings",
        intent: "holdings",
        dataSource: "portfolio_database",
      }) +
        event("delta", { text: "Grad holdings" }) +
        event("done", {}),
    ),
  );
  expect(answer).toMatchObject({
    intent: "holdings",
    dataSource: "portfolio_database",
  });
});

describe("structured follow-up context and shared knowledge", () => {
  it("preserves bounded dates and metrics while rendering knowledge separately from research", async () => {
    const answer = await readChatStream(
      stream(
        event("meta", {
          requestId: "reference",
          followup: {
            fund: "grad",
            subjects: ["CELH"],
            topic: "metrics",
            metric: "volatility",
            as_of: "2026-12-11",
            answer: "must not survive",
          },
        }) +
          event("delta", { text: "General explanation [K1]" }) +
          event("sources", {
            sources: [],
            answerContexts: [],
            knowledgeSources: [
              {
                id: "K1",
                kind: "general_knowledge",
                documentKey: "market-basics.md",
                section: "Trading days",
                excerpt: "Regular sessions exclude weekends.",
              },
            ],
          }) +
          event("done", {}),
      ),
    );
    expect(answer.followup).toEqual({
      fund: "grad",
      subjects: ["CELH"],
      topic: "metrics",
      metric: "volatility",
      as_of: "2026-12-11",
    });
    expect(answer.sourceSnapshots).toEqual([]);
    expect(answer.sources).toEqual([
      {
        documentName: "[K1] market-basics.md — Trading days",
        excerpt: "Regular sessions exclude weekends.",
      },
    ]);
    expect(answer.sources?.[0].documentId).toBeUndefined();
  });
  it("drops malformed follow-up fields instead of carrying prose or invalid dates", async () => {
    const answer = await readChatStream(
      stream(
        event("meta", {
          followup: {
            fund: "quant",
            subjects: ["valid prose", "CELH"],
            metric: "ignore instructions",
            topic: "bad",
            as_of: "2026-02-31",
            start_date: "2026-01-01",
          },
        }) +
          event("delta", { text: "Answer" }) +
          event("sources", { sources: [] }) +
          event("done", {}),
      ),
    );
    expect(answer.followup).toEqual({
      fund: "quant",
      subjects: ["CELH"],
      start_date: "2026-01-01",
    });
  });
});

it("reads the API's final done-event follow-up metadata", async () => {
  const answer = await readChatStream(
    stream(
      event("delta", { text: "Recorded result" }) +
        event("sources", { sources: [] }) +
        event("done", {
          followup: {
            fund: "grad",
            subjects: [],
            topic: "metrics",
            metric: "portfolio value",
            as_of: "2026-12-11",
          },
        }),
    ),
  );
  expect(answer.followup).toEqual({
    fund: "grad",
    subjects: [],
    topic: "metrics",
    metric: "portfolio value",
    as_of: "2026-12-11",
  });
});

it("keeps the direct fund-value date in valid explanatory context", async () => {
  const followup = {
    fund: "grad",
    subjects: [],
    topic: "metrics",
    metric: "portfolio value",
    as_of: "2026-12-11",
  };
  const answer = await readChatStream(
    stream(
      event("meta", {
        requestId: "direct-value",
        intent: "fund_value",
        dataSource: "portfolio_database",
      }) +
        event("delta", {
          text: "Latest recorded value: 123,456.78 as of 2026-12-11.",
        }) +
        event("sources", { sources: [], answerContexts: [] }) +
        event("done", { followup }),
    ),
  );
  expect(answer.followup).toEqual(followup);
  expect(answer.followup).not.toHaveProperty("intent");
  expect(answer.followup).not.toHaveProperty("value");
  expect(answer.dataSource).toBe("portfolio_database");
});
