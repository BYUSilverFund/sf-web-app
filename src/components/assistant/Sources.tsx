import { useState } from "react";
import { Button } from "@/components/ui/button";
import { downloadDocument } from "@/lib/assistant/documents";
import { ChevronDown, Download, ExternalLink } from "lucide-react";
import type { AssistantSource } from "@/lib/assistant/adapter";
import { Answer } from "./Answer";

function safeLink(url?: string) {
  if (!url) return undefined;
  try {
    const parsed = new URL(url);
    return ["https:", "http:"].includes(parsed.protocol)
      ? parsed.href
      : undefined;
  } catch {
    return undefined;
  }
}

function WorkbookDownload({
  source,
  fund,
}: {
  source: AssistantSource;
  fund?: string;
}) {
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  return (
    <div>
      <Button
        className="sf-workbook-download"
        type="button"
        variant="outline"
        size="sm"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setStatus("");
          setError("");
          try {
            await downloadDocument(source, fund);
            setStatus("Document download started.");
          } catch (failure) {
            setError(
              failure instanceof Error
                ? failure.message
                : "Document download failed.",
            );
          } finally {
            setBusy(false);
          }
        }}
      >
        <Download aria-hidden="true" />
        <span>
          {busy
            ? "Preparing document…"
            : `Download ${source.filename ?? source.documentName}`}
        </span>
      </Button>
      <p role="status">{status}</p>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}

/** Native disclosure keeps evidence accessible without overwhelming the answer. */
export function Sources({
  sources,
  fund,
}: {
  sources: AssistantSource[];
  fund?: string;
}) {
  const workbooks = [
    ...new Map(
      sources
        .filter((source) => source.documentId)
        .map((source) => [source.documentId, source]),
    ).values(),
  ];
  return (
    <>
      <details className="sf-sources">
        <summary>
          <span>Show sources ({sources.length})</span>
          <ChevronDown aria-hidden="true" className="sf-source-chevron" />
        </summary>
        {!!workbooks.length && (
          <div
            className="sf-workbook-downloads"
            role="group"
            aria-label="Matching documents"
          >
            {workbooks.map((source) => (
              <WorkbookDownload
                key={source.documentId}
                source={source}
                fund={fund}
              />
            ))}
          </div>
        )}
        <div className="sf-source-list">
          {sources.map((source, index) => (
            <div className="sf-source-card" key={index}>
              <div className="sf-source-heading">
                <strong>
                  {source.citation ? `[${source.citation}] ` : ""}
                  {source.documentName}
                </strong>
              </div>
              {source.reference &&
              (source.reference.worksheet ||
                source.reference.slide ||
                source.reference.block) ? (
                <p className="sf-source-pages">
                  {source.reference.worksheet
                    ? `Worksheet ${source.reference.worksheet}${source.reference.cells?.length ? `, cells ${source.reference.cells.join(", ")}` : source.reference.row ? `, row ${source.reference.row}` : ""}`
                    : source.reference.slide
                      ? `Slide ${source.reference.slide}`
                      : `Block ${source.reference.block}`}
                </p>
              ) : (
                (source.pageNumbers?.length || source.pages) && (
                  <p className="sf-source-pages">
                    PDF pages{" "}
                    {source.pageNumbers?.length
                      ? source.pageNumbers.join(", ")
                      : `${source.pages!.start}${source.pages!.end && source.pages!.end !== source.pages!.start ? `–${source.pages!.end}` : ""}`}
                  </p>
                )
              )}
              <blockquote>
                <Answer content={source.excerpt} />
              </blockquote>
              {!source.documentId && safeLink(source.originalPageUrl) && (
                <a
                  href={safeLink(source.originalPageUrl)}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Open original page <ExternalLink aria-hidden="true" />
                  <span className="sr-only">(new tab)</span>
                </a>
              )}
            </div>
          ))}
        </div>
      </details>
    </>
  );
}
