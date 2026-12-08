import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import SilverFundAssistant from "./SilverFundAssistant";
import fixture from "./__fixtures__/tracking-error-answer.json";

afterEach(cleanup);

// Public educational response from sf-web-api's reviewed tracking-error answer.
// No private research, API credentials, or live model requests are used.
it.each([false, true])(
  "renders the tracking-error answer as LaTeX (expanded=%s)",
  async (expanded) => {
    const ask = vi
      .fn()
      .mockResolvedValue({ content: fixture.answer, sources: [] });
    render(<SilverFundAssistant adapter={{ connected: true, ask }} />);
    fireEvent.click(
      screen.getByRole("button", { name: "Open Silver Fund Assistant" }),
    );
    if (expanded)
      fireEvent.click(screen.getByRole("button", { name: "Expand assistant" }));
    const container = screen.getByRole("dialog");
    const input = screen.getByRole("textbox", { name: "Your question" });
    fireEvent.change(input, { target: { value: fixture.question } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    await waitFor(() =>
      expect(container.querySelectorAll(".katex-display")).toHaveLength(3),
    );
    expect(ask).toHaveBeenCalledWith(fixture.question, expect.any(Object));
    expect(container.querySelector(".katex-error")).toBeNull();
    const equations = Array.from(
      container.querySelectorAll(".katex annotation"),
    ).map((node) => node.textContent);
    expect(equations).toContain(
      String.raw`\mathrm{TE}_{\mathrm{periodic}} = \sqrt{\frac{1}{n-1}\sum_{t=1}^{n}(a_t-\bar a)^2}`,
    );
    expect(equations).toContain(
      String.raw`\mathrm{TE}_{\mathrm{annual}} = \mathrm{TE}_{\mathrm{periodic}}\sqrt{m}`,
    );
    expect(screen.getByText("General finance definition:")).toBeVisible();
    expect(
      screen.getByRole("link", { name: "MSCI IndexMetrics, Appendix A" }),
    ).toHaveAttribute("href", expect.stringContaining("msci.com"));
    expect(
      container.querySelector(".sf-answer pre, .sf-answer code"),
    ).toBeNull();
  },
);
