# Dependency maintenance — December 19, 2026

Updates Next.js and targeted transitive dependencies, and migrates Vitest to 4.1.12 to remove vulnerable test-runner dependencies. Vitest 4 supports the existing Node 22 / Vite 6 toolchain. Its restored URL mocks exposed an incomplete CSV test; that test now verifies the actual download lifecycle.

The npm audit changed from 72 findings (9 critical, 38 high) to 63 (0 critical, 37 high). The production-only audit has one low finding and no moderate, high, or critical findings. Remaining high findings are in development/backend tooling; this change does not claim a clean full audit. The remaining production KaTeX finding requires a separate compatibility review.

Validation: full component suite and production Next.js build. CI and deployment use npm/package-lock.json; the legacy Bun lockfile is not regenerated.

The flag explanation disclosure now accurately says the explanation is saved, without promising it cannot be exported when the operator enables comment export.
