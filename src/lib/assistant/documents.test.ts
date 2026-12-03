import { createHash, webcrypto } from "node:crypto";
import { afterEach, expect, it, vi } from "vitest";
import { downloadWorkbook } from "./documents";
import { fetchAuthSession } from "aws-amplify/auth";
vi.mock("aws-amplify/auth", () => ({
  fetchAuthSession: vi.fn(async () => ({
    tokens: { accessToken: "current-token" },
  })),
}));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});
const source = {
  documentId: "a".repeat(64),
  documentName: "research/model.xlsm",
  filename: "model.xlsm",
  excerpt: "Evidence",
};
it("downloads the actual authenticated workbook using original fund scope", async () => {
  vi.useFakeTimers();
  const create = vi.fn().mockReturnValue("blob:workbook");
  const revoke = vi.fn();
  vi.stubGlobal(
    "URL",
    class extends URL {
      static createObjectURL = create;
      static revokeObjectURL = revoke;
    },
  );
  const fetcher = vi
    .fn()
    .mockResolvedValue(new Response(new Uint8Array([80, 75, 1, 2])));
  vi.stubGlobal("fetch", fetcher);
  let downloaded = "";
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    downloaded = this.download;
  });
  await downloadWorkbook(source, "grad");
  expect(fetcher).toHaveBeenCalledWith(
    expect.stringMatching(/chat\/documents\/a{64}\?fund=grad$/),
    expect.objectContaining({
      headers: { Authorization: "Bearer current-token" },
      redirect: "error",
      cache: "no-store",
    }),
  );
  expect(fetcher).toHaveBeenCalledOnce();
  expect(downloaded).toBe("model.xlsm");
  expect(create).toHaveBeenCalledOnce();
  vi.advanceTimersByTime(30000);
  expect(revoke).toHaveBeenCalledWith("blob:workbook");
});
it("does not download when signed out or when source identifier is invalid", async () => {
  const fetcher = vi.fn();
  vi.stubGlobal("fetch", fetcher);
  await expect(
    downloadWorkbook({ ...source, documentId: "../../secret" }),
  ).rejects.toThrow(/unavailable/);
  vi.mocked(fetchAuthSession).mockResolvedValueOnce({} as never);
  await expect(downloadWorkbook(source)).rejects.toThrow(/sign in/);
  expect(fetcher).not.toHaveBeenCalled();
});

it.each([401, 403, 404, 409, 503])(
  "handles unavailable or unauthorized document status %s",
  async (status) => {
    const fetcher = vi.fn().mockResolvedValue(new Response(null, { status }));
    vi.stubGlobal("fetch", fetcher);
    await expect(downloadWorkbook(source)).rejects.toThrow();
    expect(fetcher).toHaveBeenCalledOnce();
  },
);

it.each([true, false])(
  "checks the streamed original hash (matching=%s)",
  async (matches) => {
    vi.useFakeTimers();
    vi.stubGlobal("crypto", webcrypto);
    const raw = new Uint8Array([80, 75, 1, 2]);
    const hash = createHash("sha256").update(raw).digest("hex");
    const fetcher = vi.fn().mockResolvedValue(
      new Response(raw, {
        headers: { "X-Content-SHA256": matches ? hash : "0".repeat(64) },
      }),
    );
    vi.stubGlobal("fetch", fetcher);
    const create = vi.fn().mockReturnValue("blob:original");
    vi.stubGlobal(
      "URL",
      class extends URL {
        static createObjectURL = create;
        static revokeObjectURL = vi.fn();
      },
    );
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    if (matches) {
      await downloadWorkbook(source, "grad");
      expect(create).toHaveBeenCalledOnce();
    } else {
      await expect(downloadWorkbook(source, "grad")).rejects.toThrow(/changed/);
      expect(create).not.toHaveBeenCalled();
    }
    expect(fetcher).toHaveBeenCalledOnce();
  },
);
