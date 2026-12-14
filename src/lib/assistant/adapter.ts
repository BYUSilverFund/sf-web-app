/** UI-owned messages and bounded, same-fund company context. */
export interface AssistantSource {
  citation?: number;
  documentName: string;
  pages?: { start: number; end?: number };
  pageNumbers?: number[];
  excerpt: string;
  originalPageUrl?: string;
  documentId?: string;
  filename?: string;
  reference?: {
    worksheet?: string;
    cells?: string[];
    row?: number;
    slide?: number;
    block?: number;
    page?: number;
  };
}
export interface ConversationContext {
  topic?:
    | "market_calendar"
    | "data_dates"
    | "funds"
    | "research"
    | "metrics"
    | "website";
  metric?:
    | "dividend yield"
    | "tracking error"
    | "information ratio"
    | "portfolio value"
    | "price target"
    | "target price"
    | "sharpe ratio"
    | "volatility"
    | "beta"
    | "alpha"
    | "total return"
    | "return"
    | "dividends"
    | "holdings"
    | "positions"
    | "weight";
  as_of?: string;
  start_date?: string;
  end_date?: string;
  intent?: "holdings";
  subjects: string[];
  fund: string | null;
}
export interface AssistantMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  sources?: AssistantSource[];
  followup?: ConversationContext;
  fund?: string;
  requestId?: string;
  subjects?: string[];
  intent?: "holdings";
  resolvedQuestion?: string;
  context?: ConversationContext[];
  dataSource?:
    "local_research" | "portfolio_database" | "portfolio_database_and_research";
  sourceSnapshots?: Record<string, unknown>[];
  question?: string;
  completed?: boolean;
  feedback?: FeedbackState;
}
export type FeedbackKind = "thumbs_up" | "thumbs_down" | "flag";
export type FeedbackReason =
  | "incorrect_financial_information"
  | "conflicting_targets"
  | "incorrect_attribution"
  | "unsupported_answer"
  | "incorrect_citation"
  | "other";
export interface FeedbackPayload {
  submissionId: string;
  requestId: string;
  kind: FeedbackKind;
  reason: FeedbackReason;
  question: string;
  answer: string;
  fund: string | null;
  sources: Record<string, unknown>[];
  comment: string;
  context?: ConversationContext[];
  resolvedQuestion?: string;
}
export interface FeedbackReceipt {
  feedbackId: string;
  status: "saved";
  reviewStatus: "unreviewed";
  snapshotOrigin: "client_reported";
}
export interface FeedbackState {
  savedFlag?: { reason: FeedbackReason; comment: string };
  rating?: "thumbs_up" | "thumbs_down";
  ratingFeedbackId?: string;
  ratingRemoved?: boolean;
  pendingRemovalId?: string;
  flagged?: boolean;
  flagOpen?: boolean;
  comment?: string;
  reason?: FeedbackReason;
  pending?: FeedbackPayload;
  saving?: boolean;
  error?: string;
}
export interface AssistantAdapter {
  connected: boolean;
  submitFeedback?: (
    payload: FeedbackPayload,
    options?: { signal?: AbortSignal },
  ) => Promise<FeedbackReceipt>;
  removeFeedback?: (
    feedbackId: string,
    options?: { signal?: AbortSignal },
  ) => Promise<{ feedbackId: string; status: "removed" }>;
  ask(
    question: string,
    options?: {
      signal: AbortSignal;
      fund?: string;
      context?: ConversationContext[];
      onUpdate: (answer: Omit<AssistantMessage, "id" | "role">) => void;
    },
  ): Promise<Omit<AssistantMessage, "id" | "role">>;
}
export const disconnectedAdapter: AssistantAdapter = {
  connected: false,
  async ask() {
    throw new Error("Not connected yet");
  },
};
