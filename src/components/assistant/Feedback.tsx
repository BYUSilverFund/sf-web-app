import { useEffect, useId, useRef } from "react";
import { Flag, ThumbsDown, ThumbsUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import type {
  AssistantAdapter,
  AssistantMessage,
  FeedbackKind,
  FeedbackPayload,
  FeedbackReason,
  FeedbackState,
} from "@/lib/assistant/adapter";

export function Feedback({
  message,
  submit,
  remove,
  onChange,
}: {
  message: AssistantMessage;
  submit: NonNullable<AssistantAdapter["submitFeedback"]>;
  remove?: AssistantAdapter["removeFeedback"];
  onChange: (state: FeedbackState) => void;
}) {
  const state = message.feedback ?? {};
  const id = useId();
  const flagButton = useRef<HTMLButtonElement>(null);
  const reasonInput = useRef<HTMLSelectElement>(null);
  useEffect(() => {
    if (state.flagOpen) reasonInput.current?.focus();
  }, [state.flagOpen]);
  const controller = useRef<AbortController | null>(null);
  const latest = useRef({ state, onChange });
  latest.current = { state, onChange };
  useEffect(() => () => controller.current?.abort(), []);
  const change = (patch: Partial<FeedbackState>) =>
    latest.current.onChange({ ...latest.current.state, ...patch });
  const blocked = Boolean(
    state.saving || state.pending || state.pendingRemovalId,
  );

  async function removeRating(retryId?: string) {
    const feedbackId = retryId ?? state.ratingFeedbackId;
    if (
      !remove ||
      !feedbackId ||
      state.saving ||
      controller.current ||
      state.pending
    )
      return;
    const abort = new AbortController();
    controller.current = abort;
    change({
      saving: true,
      pendingRemovalId: feedbackId,
      error: undefined,
      flagOpen: false,
    });
    const timeout = setTimeout(() => abort.abort(), 15000);
    try {
      await remove(feedbackId, { signal: abort.signal });
      change({
        rating: undefined,
        ratingFeedbackId: undefined,
        ratingRemoved: true,
        pendingRemovalId: undefined,
        saving: false,
        error: undefined,
      });
    } catch (error) {
      change({
        saving: false,
        pendingRemovalId: feedbackId,
        error: abort.signal.aborted
          ? "Feedback removal was not confirmed. Please retry."
          : error instanceof Error
            ? error.message
            : "Feedback could not be removed. Please retry.",
      });
    } finally {
      clearTimeout(timeout);
      controller.current = null;
    }
  }

  async function send(kind: FeedbackKind, retry?: FeedbackPayload) {
    if (
      state.saving ||
      controller.current ||
      state.pendingRemovalId ||
      (!retry && state.pending)
    )
      return;
    const payload: FeedbackPayload = retry ?? {
      submissionId: crypto.randomUUID(),
      requestId: message.requestId!,
      kind,
      reason: kind === "flag" ? (state.reason ?? "other") : "other",
      question: message.question!,
      answer: message.content,
      fund: !message.fund || message.fund === "all_funds" ? null : message.fund,
      sources:
        message.sourceSnapshots ??
        (message.sources ?? []).map((source) => ({
          citation: source.citation,
          documentKey: source.documentName,
          excerpt: source.excerpt,
          ...(source.pages
            ? { page: source.pages.start, pageEnd: source.pages.end }
            : {}),
          ...(source.reference ? { reference: source.reference } : {}),
        })),
      comment: kind === "flag" ? (state.comment ?? "") : "",
      ...(message.context?.length ? { context: message.context } : {}),
      ...(message.resolvedQuestion
        ? { resolvedQuestion: message.resolvedQuestion }
        : {}),
    };
    const abort = new AbortController();
    controller.current = abort;
    change({
      pending: payload,
      saving: true,
      error: undefined,
      flagOpen: false,
    });
    const timeout = setTimeout(() => abort.abort(), 15000);
    try {
      const receipt = await submit(payload, { signal: abort.signal });
      change({
        pending: undefined,
        saving: false,
        error: undefined,
        ratingRemoved: false,
        ...(payload.kind === "flag"
          ? {
              flagged: true,
              savedFlag: { reason: payload.reason, comment: payload.comment },
            }
          : {
              rating: payload.kind,
              ratingFeedbackId: receipt.feedbackId,
            }),
      });
    } catch (error) {
      change({
        pending: payload,
        saving: false,
        error: abort.signal.aborted
          ? "Feedback was not confirmed. Retry to check or save it."
          : error instanceof Error
            ? error.message
            : "Feedback could not be saved. Please retry.",
      });
    } finally {
      clearTimeout(timeout);
      controller.current = null;
    }
  }

  return (
    <section className="sf-feedback" aria-label="Answer feedback">
      <div
        className="sf-feedback-controls"
        role="group"
        aria-label="Rate or flag this answer"
      >
        <Button
          type="button"
          variant="ghost"
          size="sm"
          aria-label="Helpful answer"
          title={
            state.rating === "thumbs_up" ? "Remove thumbs up" : "Helpful answer"
          }
          aria-pressed={state.rating === "thumbs_up"}
          disabled={
            blocked ||
            state.rating === "thumbs_down" ||
            (state.rating === "thumbs_up" &&
              (!remove || !state.ratingFeedbackId))
          }
          onClick={() =>
            void (state.rating === "thumbs_up"
              ? removeRating()
              : send("thumbs_up"))
          }
        >
          <ThumbsUp aria-hidden="true" />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          aria-label="Unhelpful answer"
          title={
            state.rating === "thumbs_down"
              ? "Remove thumbs down"
              : "Unhelpful answer"
          }
          aria-pressed={state.rating === "thumbs_down"}
          disabled={
            blocked ||
            state.rating === "thumbs_up" ||
            (state.rating === "thumbs_down" &&
              (!remove || !state.ratingFeedbackId))
          }
          onClick={() =>
            void (state.rating === "thumbs_down"
              ? removeRating()
              : send("thumbs_down"))
          }
        >
          <ThumbsDown aria-hidden="true" />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          ref={flagButton}
          aria-label="Flag answer"
          aria-expanded={!!state.flagOpen}
          aria-controls={`${id}-form`}
          disabled={blocked || state.flagged}
          onClick={() => change({ flagOpen: !state.flagOpen })}
        >
          <Flag aria-hidden="true" />
          <span>{state.flagged ? "Flagged" : "Flag"}</span>
        </Button>
        <span role="status" aria-live="polite">
          {state.saving
            ? state.pendingRemovalId
              ? "Removing feedback…"
              : "Saving feedback…"
            : state.ratingRemoved
              ? "Feedback removed."
              : state.flagged
                ? "Flag saved. Thank you."
                : state.rating
                  ? "Feedback saved. Thank you."
                  : ""}
        </span>
      </div>
      {state.flagged && (
        <details className="sf-feedback-form">
          <summary>View your saved flag feedback</summary>
          <p>
            Reason:{" "}
            {(state.savedFlag?.reason ?? state.reason ?? "other").replaceAll(
              "_",
              " ",
            )}
          </p>
          <p style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
            {(state.savedFlag?.comment ?? state.comment) ||
              "No written explanation was included."}
          </p>
          <p>Written feedback stays private and is not sent to Arize.</p>
        </details>
      )}
      {state.flagOpen && !state.pending && !state.pendingRemovalId && (
        <form
          id={`${id}-form`}
          className="sf-feedback-form"
          onSubmit={(event) => {
            event.preventDefault();
            void send("flag");
          }}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.preventDefault();
              event.stopPropagation();
              change({ flagOpen: false });
              flagButton.current?.focus();
            }
          }}
        >
          <Label htmlFor={`${id}-reason`}>Reason</Label>
          <select
            ref={reasonInput}
            id={`${id}-reason`}
            value={state.reason ?? "other"}
            onChange={(event) =>
              change({ reason: event.target.value as FeedbackReason })
            }
          >
            <option value="other">Other / general feedback</option>
            <option value="incorrect_financial_information">
              Incorrect financial information
            </option>
            <option value="conflicting_targets">
              Conflicting target prices
            </option>
            <option value="incorrect_attribution">Incorrect attribution</option>
            <option value="unsupported_answer">Unsupported answer</option>
            <option value="incorrect_citation">Incorrect citation</option>
          </select>
          <Label htmlFor={`${id}-comment`}>Explanation (optional)</Label>
          <textarea
            id={`${id}-comment`}
            rows={3}
            maxLength={2000}
            value={state.comment ?? ""}
            onChange={(event) => change({ comment: event.target.value })}
            placeholder="Tell us what needs investigation."
          />
          <div className="sf-feedback-actions">
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => {
                change({ flagOpen: false });
                flagButton.current?.focus();
              }}
            >
              Cancel flag
            </Button>
            <Button type="submit" size="sm">
              Submit flag
            </Button>
          </div>
        </form>
      )}
      {state.error && (
        <div className="sf-feedback-error" role="alert">
          <p>{state.error}</p>
          {state.pending && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => void send(state.pending!.kind, state.pending)}
            >
              Retry feedback
            </Button>
          )}
          {state.pendingRemovalId && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => void removeRating(state.pendingRemovalId)}
            >
              Retry removing feedback
            </Button>
          )}
        </div>
      )}
    </section>
  );
}
