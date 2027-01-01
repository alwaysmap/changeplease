## Summary
Briefly describe what changed and why.

## Checklist
- [ ] Followed Red → Green TDD (`test(red):` commit precedes `feat:`/`fix:` commit)
- [ ] `pnpm ci:tdd-and-lint` passes
- [ ] `pnpm ci:unit-and-rules` passes (coverage thresholds + Firestore rules)
- [ ] `pnpm ci:e2e-and-a11y` passes across mobile & desktop viewports
- [ ] Any schema changes are additive-only with `schemaVersion` upcaster
