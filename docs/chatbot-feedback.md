# Chatbot answer feedback

Completed answers now offer thumbs-up, thumbs-down and flag controls in both
compact and expanded modes. A flag accepts a reason and an optional explanation
(up to 2,000 characters). Pending and failed streamed answers cannot be rated.

Each submission retains the exact original question, raw answer Markdown, selected
fund at question time, server request ID, and complete API source snapshots.
Worksheet/row, slide, Word block and PDF references remain intact. Changing the
current fund selector does not change an earlier answer's feedback scope. All
Funds is sent as null. Only a confirmed API save produces the saved message.

After a successful flag submission, **View your saved flag feedback** beneath that
answer displays the submitted reason and explanation. It preserves Unicode and
line breaks, renders the explanation as plain text, and survives assistant
resizing and closing/reopening during the same conversation. It is a view of the
confirmed submitted snapshot, not an admin dashboard or a browser-reload history.
Written comments stay in application storage and are excluded from hosted Arize
under the current privacy setting. Arize's flag label does not display the comment.

A rating is submitted immediately; one active rating per answer is allowed in this UI.
Click the selected thumb again to remove it, then either thumb can be selected.
The selection clears only after the server confirms removal; failures keep the
rating selected and offer an idempotent retry.
A separate flag can still be submitted after rating. Flag drafts and saved states
survive resizing and closing/reopening the assistant. New chat and sign-out clear
conversation state. Feedback snapshots stay in memory; the UI does not place
private questions or answers in browser storage or logs.

The authenticated client fetches the current Amplify access token and posts to the
same configured API base as chat, at `POST /chat/feedback`. Submissions have a
15-second timeout. An unconfirmed/failed request retains its original payload and
submission ID for an identical, idempotent retry; it does not silently change fund,
question, source data or explanation. Oversized snapshots produce an explicit
error rather than silently truncating financial evidence.

## API changes

The prior endpoint supported only `thumbs_down` and `flag`. `sf-web-api` now accepts
`thumbs_up` as well. The opt-in local SQLite adapter upgrades its existing kind
constraint transactionally while preserving report IDs, timestamps, payloads,
hashes, reporter identities and review states. The source-count limit is now 32,
matching the API's target-statement retrieval limit. Source and total request-size
limits are retained.

`DELETE /chat/feedback/{feedbackId}` withdraws only the authenticated reporter's
thumbs-up/down rating. Flags remain independent and cannot be withdrawn through
this endpoint. Original snapshots remain in the audit store with
`review_status=withdrawn`, and the review exporter excludes them. Pending local
annotation exports are cancelled; previously delivered hosted annotations remain
historical records and are not deleted. Removal sends only the rating ID, never
another research snapshot. Deploy the API endpoint before the updated frontend.

The review export includes `kind`, `request_id`, and `submission_id`, in addition
to question, reported answer, original fund, source snapshots, explanation and
reason. Reports remain client-reported and unreviewed; neither ratings nor comments
are automatically treated as verified financial facts or regression ground truth.

## Local configuration and review

Configure `NEXT_PUBLIC_FASTAPI_URL` using the existing frontend local setup. In the
API's local environment, set `CHATBOT_FEEDBACK_DB_PATH` to an absolute private file
path such as `/absolute/path/to/sf-web-api/.feedback/feedback.sqlite3`, then restart
the local API. Unconfigured storage returns 503 and the UI offers a retry.

From `sf-web-api`, export the review store with:

```bash
.venv/bin/python -m scripts.export_chatbot_feedback \
  --db /absolute/path/to/sf-web-api/.feedback/feedback.sqlite3 \
  --output .local-chatbot/feedback-review.json
```

Filter `kind` to distinguish positive ratings, negative ratings and flags. Review
reported source evidence before defining any expected answer for a future test.
See the API's [research quality guide](../../sf-web-api/docs/chatbot-research-quality.md)
for storage, authentication, payload budgets and deployment limits.

## Verification

```bash
npm test
npx tsc --noEmit
npm run lint
npm run build
```

Focused tests live in `src/components/assistant/Feedback.test.tsx` and
`src/lib/assistant/feedback.test.ts`, with stream-contract tests in `live.test.ts`.
They cover both layouts, positive/negative/flag submissions, optional explanations,
immutable exchange metadata, full source retention, retries, confirmation/failure
handling, pending answer suppression, cancellation/focus and duplicate prevention.

Actual Chromium tests used the real React assistant, streaming client, feedback
client, API feedback handler, SQLite adapter and review exporter on localhost.
Synthetic research and a private test-auth dependency kept AWS and the portfolio
database out of the test. Both layouts passed. Eight unique browser submissions
(two up, two down, four flags) appeared in the local review export with exact
question/answer/fund/request/source metadata and explanations. A simulated 503
followed by retry produced one stored report using the same submission ID.

Private browser screenshots and verification artifacts are ignored under
`.local-feedback-browser/`. The API's ignored `.local-chatbot/` contains the local
export and comparison results. No test-auth bypass or test-token configuration is
part of the shipped frontend/API code. No production writes, deployments, commits,
pushes or PRs were performed.

## Research follow-ups and workbook discovery

Recent same-fund company context resolves follow-up questions without treating
previous answers as research evidence. Feedback includes the original question,
resolved question and bounded subject context for investigation and retesting.
New chat resets context; use it after upgrading an older stored conversation.

Workbook discovery shows authenticated download buttons for original XLSX/XLSM
files when the API supplies a document ID. The local research API validates scope
and file hashes. The approved API branch also supports fund-scoped S3 originals through the same
authenticated route. Deployment, compatible indexed metadata and live Cognito
verification remain prerequisites for AWS delivery.

Compact and expanded browser checks covered CELH follow-ups, APH topic changes,
three distinct model files, original XLSX/XLSM byte comparisons and exported flags.
