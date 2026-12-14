# Shared knowledge and structured follow-ups

The assistant accepts optional API-provided topic, metric, as-of date, requested
period, fund and company subjects from the final SSE `done.followup` object.
`readFollowup` validates known fields; it never copies answer prose or financial
amounts. Only completed exchanges in the current fund selection are sent back,
with the existing six-turn maximum and retry snapshot behavior.

The API owns interpretation and evidence checks. Client-returned dates/metrics
are unverified reference hints, not financial evidence. Switching selections
excludes previous-fund context. Public fund-track explanations remain available
under every selection; actual research and financial comparisons retain scope.

`knowledgeSources` from the SSE sources event are displayed as `[K1]` section
excerpts alongside existing research sources. They have no private document ID,
fake PDF pages, or download action. The original private research source snapshots
remain separate. `README.md` is not chatbot knowledge.

Merge and release the companion `sf-web-api` change first: an older API forbids
the new request fields. An old frontend remains compatible with the new API and
ignores optional fields. Existing Amplify branch deployment behavior is unchanged;
merging into `dev` can deploy the frontend, so draft PR creation does not authorize
merging. No merge or deployment was performed for this work.

Validation: the 260-test Vitest suite passed; the updated 24-test parser suite also passed (261 distinct tests total); `tsc --noEmit` and lint of changed files passed.
The new tests cover fragmented SSE hints, invalid metadata, K-source display,
same-fund follow-ups, fund switching, and exclusion of prior answer prose.
See the API's `docs/general-knowledge.md` for canonical content, rules, cost
estimates, limitations, and complete release order.
