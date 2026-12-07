import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { Sources } from "./Sources";

afterEach(cleanup);
it("renders native worksheet cells without invented PDF pages", () => {
  render(
    <Sources
      sources={[
        {
          citation: 2,
          documentName: "originals/undergrad/UBER/model.xlsx",
          excerpt: "WACC 0.14",
          reference: { worksheet: "DCF & TSR", row: 2, cells: ["H2:L2"] },
        },
      ]}
    />,
  );
  expect(
    screen.getByText("Worksheet DCF & TSR, cells H2:L2"),
  ).toBeInTheDocument();
  expect(screen.queryByText(/Page 2/)).not.toBeInTheDocument();
});
it("keeps legacy PDF page citations", () => {
  render(
    <Sources
      sources={[
        {
          citation: 1,
          documentName: "Quant Fund Manual.pdf",
          excerpt: "Legacy evidence",
          pages: { start: 1, end: 2 },
        },
      ]}
    />,
  );
  expect(screen.getByText(/PDF pages 1–2/)).toBeInTheDocument();
});

it("preserves a nonconsecutive PDF page list", () => {
  render(
    <Sources
      sources={[
        {
          citation: 1,
          documentName: "manual.pdf",
          excerpt: "Evidence",
          pageNumbers: [1, 4],
          pages: { start: 1 },
        },
      ]}
    />,
  );
  expect(screen.getByText("PDF pages 1, 4")).toBeInTheDocument();
});

it.each([
  ["deck.pptx", { slide: 3 }, "Slide 3"],
  ["memo.docx", { block: 4 }, "Block 4"],
])("renders native provenance for %s", (name, reference, label) => {
  render(
    <Sources
      sources={[
        {
          documentName: name as string,
          excerpt: "Evidence",
          reference: reference as { slide?: number; block?: number },
        },
      ]}
    />,
  );
  expect(screen.getByText(label as string)).toBeInTheDocument();
  expect(screen.queryByText(/PDF pages/)).not.toBeInTheDocument();
});

it("keeps authenticated document downloads inside collapsed sources", () => {
  render(
    <Sources
      fund="grad"
      sources={[
        {
          documentName: "memo.docx",
          filename: "memo.docx",
          documentId: "a".repeat(64),
          excerpt: "Evidence",
          originalPageUrl: "https://evil.example/private",
        },
      ]}
    />,
  );
  const summary = screen.getByText("Show sources (1)");
  const disclosure = summary.closest("details")!;
  expect(disclosure).not.toHaveAttribute("open");
  expect(disclosure).toContainElement(
    screen.getByRole("button", { name: "Download memo.docx" }),
  );
  expect(screen.queryByRole("link")).not.toBeInTheDocument();
});

it.each([
  ["https://example.com/research", true],
  ["javascript:alert(1)", false],
  ["data:text/html,unsafe", false],
])("preserves safe legacy source links: %s", (url, allowed) => {
  render(
    <Sources
      sources={[
        {
          documentName: "legacy.pdf",
          excerpt: "Evidence",
          originalPageUrl: url,
        },
      ]}
    />,
  );
  const link = screen.queryByRole("link");
  if (allowed) expect(link).toHaveAttribute("href", url);
  else expect(link).not.toBeInTheDocument();
});
