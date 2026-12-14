import { fetchAuthSession } from "aws-amplify/auth";
import { API_BASE_URL } from "@/lib/variables";
import type {
  AssistantAdapter,
  AssistantSource,
  AssistantMessage,
  ConversationContext,
} from "./adapter";
import { submitFeedback, removeFeedback } from "./feedback";

export const liveAdapter: AssistantAdapter = {
  connected: Boolean(process.env.NEXT_PUBLIC_FASTAPI_URL),
  submitFeedback,
  removeFeedback,
  async ask(question, options) {
    const session = await fetchAuthSession();
    const token = session.tokens?.accessToken?.toString();
    if (!token) throw new Error("Please sign in again to use the assistant.");
    const response = await fetch(`${API_BASE_URL}chat/stream`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        Accept: "text/event-stream",
      },
      body: JSON.stringify({
        message: question,
        ...(options?.fund ? { fund: options.fund } : {}),
        ...(options?.context?.length ? { context: options.context } : {}),
      }),
      signal: options?.signal,
    });
    if (!response.ok) {
      if ([401, 403].includes(response.status))
        throw new Error("Please sign in again to use the assistant.");
      if (response.status === 429)
        throw new Error("Too many requests. Please wait before retrying.");
      throw new Error(
        `Chat request failed (HTTP ${response.status}). Please retry.`,
      );
    }
    if (
      !response.headers.get("content-type")?.includes("text/event-stream") ||
      !response.body
    )
      throw new Error("The API did not return a chat stream.");
    return readChatStream(response.body, options?.onUpdate);
  },
};

/** Parse the sf-web-api dev SSE contract, independently of network chunk boundaries. */
export async function readChatStream(
  body: ReadableStream<Uint8Array>,
  onUpdate?: (answer: Omit<AssistantMessage, "id" | "role">) => void,
) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "",
    content = "",
    done = false;
  let sources: AssistantSource[] | undefined;
  let requestId: string | undefined;
  let dataSource:
    | "local_research"
    | "portfolio_database"
    | "portfolio_database_and_research"
    | undefined;
  let subjects: string[] | undefined;
  let intent: "holdings" | undefined;
  let resolvedQuestion: string | undefined;
  let followup: ConversationContext | undefined;
  let sourceSnapshots: Record<string, unknown>[] | undefined;
  const snapshot = () => ({
    content,
    sources,
    ...(followup ? { followup } : {}),
    ...(requestId ? { requestId } : {}),
    ...(dataSource ? { dataSource } : {}),
    ...(subjects ? { subjects } : {}),
    ...(intent ? { intent } : {}),
    ...(resolvedQuestion ? { resolvedQuestion } : {}),
    ...(sourceSnapshots ? { sourceSnapshots } : {}),
  });
  const validRequestId = (value: unknown): value is string =>
    typeof value === "string" && /^[a-zA-Z0-9-]{1,80}$/.test(value);
  function frame(value: string) {
    let event = "message";
    const data: string[] = [];
    for (const line of value.split("\n")) {
      if (line.startsWith("event:")) event = line.slice(6).trim();
      if (line.startsWith("data:")) data.push(line.slice(5).trimStart());
    }
    if (!data.length) return;
    const payload = JSON.parse(data.join("\n"));
    if ((event === "meta" || event === "done") && payload.followup) {
      followup = readFollowup(payload.followup);
    }
    if (event === "meta" && payload.intent === "holdings") intent = "holdings";
    if (
      event === "meta" &&
      Array.isArray(payload.subjects) &&
      payload.subjects.length <= 8 &&
      payload.subjects.every(
        (subject: unknown) =>
          typeof subject === "string" &&
          /^[A-Z][A-Z0-9.-]{0,19}$/.test(subject),
      )
    )
      subjects = payload.subjects;
    if (event === "meta" && typeof payload.resolvedQuestion === "string")
      resolvedQuestion = payload.resolvedQuestion;
    if (
      event === "meta" &&
      (payload.dataSource === "local_research" ||
        payload.dataSource === "portfolio_database" ||
        payload.dataSource === "portfolio_database_and_research")
    )
      dataSource = payload.dataSource;
    if (event === "meta" && validRequestId(payload.requestId))
      requestId = payload.requestId;
    if (event === "error") {
      const id = validRequestId(payload.requestId)
        ? payload.requestId
        : requestId;
      throw new Error(
        `The API could not finish the answer. Please retry.${id ? ` Request ID: ${id}` : ""}`,
      );
    }
    if (event === "delta") {
      if (typeof payload.text !== "string")
        throw new Error("Invalid chat response.");
      content += payload.text;
    }
    if (event === "sources") {
      if (!Array.isArray(payload.sources))
        throw new Error("Invalid source response.");
      sourceSnapshots = payload.sources;
      sources = payload.sources.map((source: Record<string, unknown>) => {
        if (
          typeof source.documentKey !== "string" ||
          typeof source.excerpt !== "string" ||
          !Number.isInteger(source.citation)
        )
          throw new Error("Invalid document source.");
        return {
          citation: source.citation as number,
          documentName: source.documentKey,
          excerpt: source.excerpt,
          ...(typeof source.documentId === "string" &&
          /^[a-f0-9]{64}$/.test(source.documentId)
            ? { documentId: source.documentId }
            : {}),
          ...(typeof source.filename === "string"
            ? { filename: source.filename }
            : {}),
          ...(source.reference &&
          typeof source.reference === "object" &&
          !Array.isArray(source.reference)
            ? { reference: source.reference as AssistantSource["reference"] }
            : {}),
          ...(Array.isArray(source.pdfPages) &&
          source.pdfPages.length > 0 &&
          source.pdfPages.length <= 100 &&
          source.pdfPages.every(
            (p: unknown) =>
              typeof p === "number" && Number.isInteger(p) && p > 0,
          )
            ? { pageNumbers: [...new Set(source.pdfPages as number[])] }
            : {}),
          pages:
            typeof source.page === "number" && source.page > 0
              ? { start: source.page }
              : undefined,
        };
      });
      if (Array.isArray(payload.knowledgeSources)) {
        for (const item of payload.knowledgeSources.slice(0, 5)) {
          if (
            item.kind !== "general_knowledge" ||
            typeof item.id !== "string" ||
            !/^K[1-5]$/.test(item.id) ||
            typeof item.documentKey !== "string" ||
            typeof item.section !== "string" ||
            typeof item.excerpt !== "string" ||
            item.excerpt.length > 16000
          )
            continue;
          sources?.push({
            documentName: `[${item.id}] ${item.documentKey} — ${item.section}`,
            excerpt: item.excerpt,
          });
        }
      }
    }
    if (event === "done") done = true;
    onUpdate?.(snapshot());
  }
  try {
    while (!done) {
      const chunk = await reader.read();
      buffer += decoder.decode(chunk.value, { stream: !chunk.done });
      // Normalize only complete CRLF pairs; a trailing CR may cross chunks.
      buffer = buffer.replace(/\r\n/g, "\n");
      let boundary: number;
      while ((boundary = buffer.indexOf("\n\n")) >= 0) {
        const value = buffer.slice(0, boundary);
        buffer = buffer.slice(boundary + 2);
        frame(value);
        if (done) break;
      }
      if (chunk.done) break;
    }
    if (!done)
      throw new Error(
        "The connection ended before the answer finished. Please retry.",
      );
    if (!content.trim())
      throw new Error("The API returned an empty answer. Please retry.");
    return snapshot();
  } finally {
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}

/** Only structured reference hints survive; never preserve prior answer prose. */
export function readFollowup(value: unknown): ConversationContext | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value))
    return undefined;
  const v = value as Record<string, unknown>;
  const funds = [
    "grad",
    "undergrad",
    "quant",
    "brigham_capital",
    "quant_paper",
  ];
  if (
    v.fund !== null &&
    (typeof v.fund !== "string" || !funds.includes(v.fund))
  )
    return undefined;
  const subjects = Array.isArray(v.subjects)
    ? v.subjects
        .filter(
          (s): s is string =>
            typeof s === "string" && /^[A-Z][A-Z0-9.-]{0,19}$/.test(s),
        )
        .slice(0, 8)
    : [];
  const result: ConversationContext = {
    fund: v.fund as string | null,
    subjects,
  };
  if (v.intent === "holdings") result.intent = "holdings";
  const topics = [
    "market_calendar",
    "data_dates",
    "funds",
    "research",
    "metrics",
    "website",
  ];
  const metrics = [
    "dividend yield",
    "tracking error",
    "information ratio",
    "portfolio value",
    "price target",
    "target price",
    "sharpe ratio",
    "volatility",
    "beta",
    "alpha",
    "total return",
    "return",
    "dividends",
    "holdings",
    "positions",
    "weight",
  ];
  if (typeof v.topic === "string" && topics.includes(v.topic))
    result.topic = v.topic as ConversationContext["topic"];
  if (typeof v.metric === "string" && metrics.includes(v.metric))
    result.metric = v.metric as ConversationContext["metric"];
  for (const key of ["as_of", "start_date", "end_date"] as const) {
    if (
      typeof v[key] === "string" &&
      /^\d{4}-\d{2}-\d{2}$/.test(v[key]) &&
      !Number.isNaN(Date.parse(v[key])) &&
      new Date(v[key]).toISOString().slice(0, 10) === v[key]
    )
      result[key] = v[key];
  }
  return result;
}
