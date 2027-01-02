# AGENTS.md — Repository Guardrails

These rules apply to all human contributors and AI coding agents working in this repository.

## 1. Toolchain
- Use **`pnpm`** (never `npm` or `yarn`). Tool versions are pinned in `mise.toml`.
- Local dev runs offline with zero secrets via `pnpm dev:fast`.

## 2. Strict Red → Green TDD (Mechanically Enforced)
Every feature (`feat:`) or bugfix (`fix:`) touching `src/` MUST follow two commits:
1. **Red commit (`test(red): <summary>`)**:
   - Stage **only** test files (`*.test.ts`, `tests/*.spec.ts`).
   - `.githooks/pre-commit` verifies the test lints/type-checks cleanly and **actually fails**.
2. **Green commit (`feat:` / `fix:`)**:
   - Implement the minimal production code to make all tests pass with required coverage.
   - `.githooks/pre-commit` enforces `pnpm lint`, `pnpm check`, and `pnpm test:coverage`.

`.githooks/pre-push` and GitHub Actions (`scripts/check-tdd-history.mjs`) will fail fast if any `feat:`/`fix:` commit touching `src/` is not preceded by a `test(red):` commit.

- **Hard rule — Green CI before stacking**: Any GitHub Actions failure on an open PR or branch MUST be diagnosed, understood, and fixed until CI passes before pushing additional code or opening downstream PRs.

## 3. Mobile UI, Determinism & Regression Protection
- **No timing-based tests (strictly prohibited):** Never use `waitForTimeout`, `sleep`, `setTimeout`, or timing-dependent assertions in tests. Assert strictly on deterministic state via pure TypeScript unit tests (preferred) or the presence/visibility/geometry of verifiable on-screen components.
- Never weaken or skip mobile Playwright specs (`tests/mobile-stable.spec.ts`, `tests/touch-drag*.spec.ts`, `tests/layout.spec.ts`, `tests/map-and-mobile-controls.spec.ts`).
- `pnpm test:visual` runs unconditionally on push across multiple phone viewports (`chromium-mobile-small`, `chromium-mobile`, `webkit-mobile`) and desktop engines.

## 4. Multi-Tenant & Data Safety Invariants
- All tenant data lives strictly under `tenants/{tenantId}/...`. Never introduce top-level shared business collections.
- Schema changes must be **additive-only** with `schemaVersion` + read-time upcasting in `src/services/migrations/upcast.ts`. Never delete deprecated fields on read/write.
- Keep campaign tracking isolated behind `CampaignTracker` (`src/services/tracking/`). No coupons and no third-party analytics SDKs.
- Never commit secrets. Production secrets live in Google Cloud Secret Manager (provisioned via `infra/`) and human credentials in 1Password (`.env.op.example`).

## 5. Plain, Human-Sounding Copy (No LLM Filler)
- Write user-facing copy in plain, direct, everyday English — the way a local shop owner or neighborhood organizer actually talks.
- **Cut self-congratulatory adjectives and moralizing filler:** Never call numbers, metrics, or features *"honest"* (e.g., no *"simple, honest numbers"*), *"authentic"*, *"genuine"*, or *"meaningful"*. State what the thing actually does or counts instead (e.g., *"a clear count of how many customers visited in person"*).
- **Ban LLM clichés and corporate buzzwords:** Do not use phrases like *"choice that compounds"*, *"surface convenience metrics"*, *"meaningful work behind the counter"*, *"delve"*, *"tapestry"*, *"testament"*, *"seamless"*, *"frictionless"*, *"game-changing"*, *"transformative"*, *"supercharge"*, *"synergy"*, *"holistic"*, *"bespoke"*, or *"more than just X — it's Y"*.
- **Prefer concrete nouns and verbs over abstract framing:** Say *"hours, Wi-Fi, and star ratings"* instead of *"convenience metrics"*; keep em dashes sparse rather than putting one in every sentence.
- Enforced mechanically in `src/lib/prose-typography.test.ts`.
