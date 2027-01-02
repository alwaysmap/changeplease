# Site Owner Handoff & Operator Runbook

This 1-page checklist lets you hand off full platform administration to a non-technical Site Owner with almost zero setup, and covers routine day-2 operations. For the complete step-by-step GCP/Terraform initial bootstrap and ongoing maintenance manual, see [`docs/OPERATIONS.md`](./OPERATIONS.md).

---

## 1. Non-Technical Site Owner Handoff (3 Steps)
1. **Share the 1Password Vault**: Invite the new Site Owner to the shared 1Password vault containing GCP/Firebase billing, domain DNS, and OAuth break-glass credentials (see `.env.op.example` — zero secrets ever live in git).
2. **Add Billing Access**: Add their Google Account as a Billing Administrator / Owner on the Google Cloud & Firebase project.
3. **Grant `super_admin` Role**: Assign their Google Account the `super_admin` custom claim so signing in routes them directly to `/site-owner`.

---

## 2. Routine Operations

### Approve a New Organization or Coalition (1 Click)
1. Organizations submit a request at `/enroll` (choosing whether to opt into public listing on the public home page (`/`)).
2. Sign in as **Site Owner** → lands automatically on `/site-owner`.
3. Click **Review request** next to the request, then click **Approve & Create Directory**. This immediately creates the `/<slug>` directory and grants the requester **Organization Admin** access to `/<slug>/admin`.
4. To undo/remove a test or retired directory, click **Delete** in the Active Directories table (or call `DELETE /api/site-owner/tenants`).

### Ship a New App Version (`latest` vs `stable` Release Channels)
- **Early-access preview (`latest`)**: Push a pre-release git tag (`git tag v1.2.0-rc.1 && git push --tags`). GitHub Actions runs all fail-fast CI gates and deploys a scale-to-zero `latest` Cloud Run tag.
- **Promote to everyone (`stable`)**: Push a release tag (`git tag v1.2.0 && git push --tags`). All organizations on the `stable` channel automatically receive 100% of traffic, and the workflow automatically prunes old unreferenced Cloud Run revisions so old deploys can never linger or bill you.

### Data Safety: Freeze & Full-Platform Export / Cloud Migration
1. Set `PLATFORM_READ_ONLY=1` on the Cloud Run service to freeze all writes (all mutation APIs return HTTP `503`).
2. Sign in as **Site Owner** and click **Export Full Platform JSON** on `/site-owner` (or call `GET /api/site-owner/export`).
3. The downloaded `platform-export.json` contains every tenant, organization, category, tracking campaign, and a deduplicated `assetManifest` of every uploaded photo URL in Google Cloud Storage so you can mirror the media bucket and import onto any new host.
4. Remove `PLATFORM_READ_ONLY` when maintenance finishes.

---

## 3. Zero-Secret Local Developer Onboarding
Any open-source contributor can run and test everything locally with zero cloud accounts or secrets:
```bash
mise install
pnpm install
pnpm dev:fast        # Auto-seeded with example, denver & portland-arts tenants
pnpm dev:empty       # Completely empty first-run experience (EMPTY_SEED=1)
pnpm dev:emulators   # Lightweight auth+firestore Firebase Emulators with 5 auto-seeded personas
pnpm ci:security     # Official user-input security + Firestore rules suite
```
