# Contributing to Social Impact Businesses

Welcome! Everything in this repo is designed to work locally with **zero secrets and zero cloud accounts**.

## Quick Start (5 minutes)

```bash
# 1. Install pinned toolchain (Node 22, pnpm 12, JRE 21 for local Firestore emulator)
mise install

# 2. Install dependencies & wire git hooks
pnpm install

# 3. Verify your local environment
pnpm doctor

# 4. Run the app locally against offline JSON fixtures
pnpm dev:fast
```

Open http://localhost:4321.

## Strict Red → Green TDD Workflow

All features (`feat:`) and bugfixes (`fix:`) are enforced by `.githooks/` and GitHub Actions:

1. **Write a failing test first** (`*.test.ts` or `tests/*.spec.ts`), stage only the test file(s), and commit with prefix `test(red):`:
   ```bash
   git add src/lib/my-feature.test.ts
   git commit -m "test(red): verify my feature behavior"
   ```
   The `pre-commit` hook verifies that the test lints cleanly and **fails**.

2. **Implement the minimal fix/feature**, stage your changes, and commit with `feat:` or `fix:`:
   ```bash
   git add src/lib/my-feature.ts
   git commit -m "feat: implement my feature"
   ```
   The `pre-commit` hook runs ESLint, `astro check`, and Vitest with strict coverage thresholds.

3. **Push your branch**:
   `pre-push` automatically runs the exact same fail-fast gates as GitHub Actions:
   - `pnpm ci:tdd-and-lint`
   - `pnpm ci:unit-and-rules`
   - `pnpm ci:e2e-and-a11y`

## Useful Commands

- `pnpm dev:fast` — offline dev server (fixtures)
- `pnpm lint` — ESLint (`--max-warnings=0`)
- `pnpm check` — Astro + TypeScript check
- `pnpm test:coverage` — Vitest unit tests + coverage thresholds
- `pnpm test:rules` — Firestore Security Rules tests against lightweight local emulator
- `pnpm test:visual` — Multi-phone + desktop Playwright E2E suite
