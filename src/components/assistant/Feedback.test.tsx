import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import SilverFundAssistant from "./SilverFundAssistant";
import type { AssistantAdapter } from "@/lib/assistant/adapter";

const requestId = "8b344988-73ed-4d23-8946-57b78727b26c";
const rawSource = {
  citation: 2,
  documentKey: "synthetic-pitch.pptx",
  page: 4,
  reference: { slide: 4 },
  excerpt: "Synthetic evidence",
  content_hash: "test-hash",
  ticker: "EXAMPLE",
};
const receipt = {
  feedbackId: "1a1f69e3-3135-4015-ad47-e5772191220e",
  status: "saved",
  reviewStatus: "unreviewed",
  snapshotOrigin: "client_reported",
} as const;
afterEach(cleanup);

function setup(
  submit = vi.fn().mockResolvedValue(receipt),
  remove = vi.fn(async (feedbackId: string) => ({
    feedbackId,
    status: "removed" as const,
  })),
) {
  const adapter: AssistantAdapter = {
    connected: true,
    submitFeedback: submit,
    removeFeedback: remove,
    ask: vi.fn().mockResolvedValue({
      content: "Synthetic answer [2].",
      requestId,
      sourceSnapshots: [rawSource],
      sources: [
        {
          citation: 2,
          documentName: rawSource.documentKey,
          excerpt: rawSource.excerpt,
          reference: rawSource.reference,
        },
      ],
    }),
  };
  render(<SilverFundAssistant adapter={adapter} />);
  fireEvent.click(
    screen.getByRole("button", { name: "Open Silver Fund Assistant" }),
  );
  return { adapter, submit, remove };
}
async function chooseFund(value: string) {
  const form = screen.getByRole("combobox", { name: "Fund" }).closest("form")!;
  fireEvent.change(form.querySelector("select")!, { target: { value } });
  await waitFor(() => expect(form.querySelector("select")).toHaveValue(value));
}
async function ask() {
  fireEvent.change(screen.getByRole("textbox", { name: "Your question" }), {
    target: { value: "Original question" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Send" }));
  await screen.findByRole("button", { name: "Helpful answer" });
}

describe.each(["compact", "expanded"])("feedback in %s mode", (mode) => {
  it.each([
    ["Helpful answer", "thumbs_up"],
    ["Unhelpful answer", "thumbs_down"],
  ])(
    "submits %s with the immutable exchange and sources",
    async (button, kind) => {
      const { submit } = setup();
      if (mode === "expanded")
        fireEvent.click(
          screen.getByRole("button", { name: "Expand assistant" }),
        );
      await chooseFund("grad");
      await ask();
      await chooseFund("quant");
      fireEvent.click(screen.getByRole("button", { name: button }));
      await screen.findByText("Feedback saved. Thank you.");
      expect(submit).toHaveBeenCalledTimes(1);
      expect(submit).toHaveBeenCalledWith(
        {
          submissionId: expect.any(String),
          requestId,
          kind,
          reason: "other",
          question: "Original question",
          answer: "Synthetic answer [2].",
          fund: "grad",
          sources: [rawSource],
          comment: "",
        },
        { signal: expect.any(AbortSignal) },
      );
      expect(screen.getByRole("button", { name: button })).toHaveAttribute(
        "aria-pressed",
        "true",
      );
      fireEvent.click(screen.getByRole("button", { name: "Close assistant" }));
      fireEvent.click(
        screen.getByRole("button", { name: "Open Silver Fund Assistant" }),
      );
      expect(screen.getByRole("button", { name: button })).toBeEnabled();
      expect(screen.getByText("Feedback saved. Thank you.")).toBeVisible();
    },
  );

  it.each(["Helpful answer", "Unhelpful answer"])(
    "unclicks a saved %s and permits a new rating",
    async (button) => {
      const { submit, remove } = setup();
      if (mode === "expanded")
        fireEvent.click(
          screen.getByRole("button", { name: "Expand assistant" }),
        );
      await ask();
      fireEvent.click(screen.getByRole("button", { name: button }));
      await screen.findByText("Feedback saved. Thank you.");
      fireEvent.click(screen.getByRole("button", { name: button }));
      await screen.findByText("Feedback removed.");
      expect(remove).toHaveBeenCalledWith(receipt.feedbackId, {
        signal: expect.any(AbortSignal),
      });
      for (const name of ["Helpful answer", "Unhelpful answer"]) {
        expect(screen.getByRole("button", { name })).toHaveAttribute(
          "aria-pressed",
          "false",
        );
        expect(screen.getByRole("button", { name })).toBeEnabled();
      }
      fireEvent.click(
        screen.getByRole("button", {
          name:
            button === "Helpful answer" ? "Unhelpful answer" : "Helpful answer",
        }),
      );
      await screen.findByText("Feedback saved. Thank you.");
      expect(submit).toHaveBeenCalledTimes(2);
      expect(submit.mock.calls[1][0].submissionId).not.toBe(
        submit.mock.calls[0][0].submissionId,
      );
    },
  );

  it.each([
    "",
    "The target's source needs investigation.",
    "Synthetic café note\nSecond line 🔎 <script>not executable</script>",
  ])("sends a flag with optional explanation %j", async (comment) => {
    const { submit } = setup();
    await ask();
    fireEvent.click(screen.getByRole("button", { name: "Flag answer" }));
    fireEvent.change(screen.getByRole("combobox", { name: "Reason" }), {
      target: { value: "incorrect_attribution" },
    });
    fireEvent.change(
      screen.getByRole("textbox", { name: "Explanation (optional)" }),
      { target: { value: comment } },
    );
    fireEvent.click(
      screen.getByRole("button", {
        name: "Expand assistant",
      }),
    );
    if (mode === "compact")
      fireEvent.click(
        screen.getByRole("button", { name: "Minimize assistant" }),
      );
    expect(
      screen.getByRole("textbox", { name: "Explanation (optional)" }),
    ).toHaveValue(comment);
    fireEvent.click(screen.getByRole("button", { name: "Submit flag" }));
    await screen.findByText("Flag saved. Thank you.");
    const summary = screen.getByText("View your saved flag feedback");
    expect(summary.closest("details")).toHaveTextContent(
      comment.replace(/\s+/g, " ") || "No written explanation was included.",
    );
    expect(summary.closest("details")).toHaveTextContent(
      "Written feedback stays private and is not sent to Arize.",
    );
    expect(summary.closest("details")?.querySelector("script")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Close assistant" }));
    fireEvent.click(
      screen.getByRole("button", { name: "Open Silver Fund Assistant" }),
    );
    expect(
      screen.getByText("View your saved flag feedback").closest("details"),
    ).toHaveTextContent(
      comment.replace(/\s+/g, " ") || "No written explanation was included.",
    );
    expect(submit).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: "flag",
        reason: "incorrect_attribution",
        comment,
        fund: null,
        requestId,
        sources: [rawSource],
      }),
      expect.any(Object),
    );
  });
});

it("keeps the selected rating when removal fails and retries the same saved ID", async () => {
  const remove = vi
    .fn()
    .mockRejectedValueOnce(
      new Error("Feedback could not be removed. Please retry."),
    )
    .mockImplementation(async (feedbackId: string) => ({
      feedbackId,
      status: "removed" as const,
    }));
  setup(undefined, remove);
  await ask();
  const helpful = screen.getByRole("button", { name: "Helpful answer" });
  fireEvent.click(helpful);
  await screen.findByText("Feedback saved. Thank you.");
  fireEvent.click(helpful);
  await screen.findByRole("alert");
  expect(helpful).toHaveAttribute("aria-pressed", "true");
  expect(screen.queryByText("Feedback removed.")).not.toBeInTheDocument();
  fireEvent.click(
    screen.getByRole("button", { name: "Retry removing feedback" }),
  );
  await screen.findByText("Feedback removed.");
  expect(remove.mock.calls.map((call) => call[0])).toEqual([
    receipt.feedbackId,
    receipt.feedbackId,
  ]);
});

it("keeps a failed submission for an identical retry and only acknowledges a saved response", async () => {
  const submit = vi
    .fn()
    .mockRejectedValueOnce(
      new Error("Feedback could not be saved. Please retry."),
    )
    .mockResolvedValue(receipt);
  setup(submit);
  await ask();
  fireEvent.click(screen.getByRole("button", { name: "Unhelpful answer" }));
  await screen.findByRole("alert");
  expect(
    screen.queryByText("Feedback saved. Thank you."),
  ).not.toBeInTheDocument();
  await chooseFund("grad");
  fireEvent.click(screen.getByRole("button", { name: "Expand assistant" }));
  fireEvent.click(screen.getByRole("button", { name: "Retry feedback" }));
  await screen.findByText("Feedback saved. Thank you.");
  expect(submit.mock.calls[1][0]).toEqual(submit.mock.calls[0][0]);
});

it("does not expose feedback on partial or failed streamed answers", async () => {
  let reject!: (error: Error) => void;
  const adapter: AssistantAdapter = {
    connected: true,
    submitFeedback: vi.fn(),
    ask: vi.fn(
      (_question, options) =>
        new Promise<Awaited<ReturnType<AssistantAdapter["ask"]>>>(
          (_resolve, fail) => {
            reject = fail;
            options!.onUpdate({ content: "Partial answer", requestId });
          },
        ),
    ),
  };
  render(<SilverFundAssistant adapter={adapter} />);
  fireEvent.click(
    screen.getByRole("button", { name: "Open Silver Fund Assistant" }),
  );
  fireEvent.change(screen.getByRole("textbox", { name: "Your question" }), {
    target: { value: "Question" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Send" }));
  await screen.findByText("Partial answer");
  expect(
    screen.queryByRole("button", { name: "Helpful answer" }),
  ).not.toBeInTheDocument();
  reject(new Error("Interrupted"));
  await screen.findByRole("alert");
  expect(
    screen.queryByRole("button", { name: "Flag answer" }),
  ).not.toBeInTheDocument();
});

it("cancels a flag without sending and returns keyboard focus to its control", async () => {
  const { submit } = setup();
  await ask();
  const flag = screen.getByRole("button", { name: "Flag answer" });
  fireEvent.click(flag);
  expect(screen.getByRole("combobox", { name: "Reason" })).toHaveFocus();
  fireEvent.click(screen.getByRole("button", { name: "Cancel flag" }));
  expect(flag).toHaveFocus();
  expect(submit).not.toHaveBeenCalled();
});

it("prevents duplicate submissions while a rating is saving", async () => {
  let finish!: (value: typeof receipt) => void;
  const submit = vi.fn(
    () =>
      new Promise<typeof receipt>((resolve) => {
        finish = resolve;
      }),
  );
  setup(submit);
  await ask();
  const helpful = screen.getByRole("button", { name: "Helpful answer" });
  fireEvent.click(helpful);
  fireEvent.click(helpful);
  expect(helpful).toBeDisabled();
  expect(submit).toHaveBeenCalledTimes(1);
  expect(screen.getByText("Saving feedback…")).toBeVisible();
  finish(receipt);
  await screen.findByText("Feedback saved. Thank you.");
});
