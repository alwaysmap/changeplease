# Infrastructure as Code (`infra/`)

One-command, scale-to-zero Google Cloud setup for running the multi-tenant Social Impact Directories platform at free / near-free cost.

> For the full step-by-step initial GCP setup (including bootstrap APIs, Google Workspace Organization Policy override, Cloud Shell Terraform install, and ongoing maintenance), see [`docs/OPERATIONS.md`](../docs/OPERATIONS.md).

## Prerequisites
- `mise install` (pins Terraform 1.x automatically via `mise.toml`)
- `gcloud auth application-default login`

## One-Command Provisioning (Remote GCS State)
1. Create one versioned GCS bucket for Terraform state (e.g. `<YOUR_GCP_PROJECT_ID>-tfstate`, with Object Versioning set to 5–10 max versions and Public Access Prevention enforced).
2. Run Terraform:
```bash
cd infra
terraform init -backend-config="bucket=<YOUR_GCP_PROJECT_ID>-tfstate"
terraform apply \
  -var="project_id=<YOUR_GCP_PROJECT_ID>" \
  -var="github_repository=alwaysmap/ese-web"
```
*(You can also copy `backend.hcl.example` → `backend.hcl` (gitignored) and run `terraform init -backend-config=backend.hcl`. Omit `-var="github_repository=..."` if you don't need GitHub Actions keyless deploys.)*

This enables all required APIs and creates:
1. **Cloud Firestore** `(default)` database (free tier)
2. **Google Cloud Storage** media bucket (`<project>-changeplease-media`) for tenant-scoped photo uploads
3. **Google Cloud Secret Manager** secret slots + least-privilege Cloud Run service account
4. **Artifact Registry** Docker repository (with automatic `cleanup_policies` retaining the 5 most recent images) + scale-to-zero **Cloud Run** service (`min_instance_count = 0`, `cpu_idle = true`, 100% `TRAFFIC_TARGET_ALLOCATION_TYPE_LATEST`)
5. **Keyless GitHub Actions WIF** (when `github_repository` is set) — copy the printed `github_workload_identity_provider` and `github_deploy_service_account` outputs (plus `GCP_PROJECT_ID`) into **GitHub Repo → Settings → Secrets and variables → Actions → Variables** so `.github/workflows/release.yml` deploys automatically on `v*.*.*` tags with zero service-account keys.

## Zero-Cost & Old-Revision Billing Protection
- **Scale to zero (`min_instance_count = 0`) + request-based billing (`cpu_idle = true`)** are enforced in both `infra/main.tf` and `.github/workflows/release.yml` (`--min-instances=0 --cpu-throttling`). Idle and tagged revisions never keep warm instances running.
- **Automatic revision pruning**: Every deploy in `.github/workflows/release.yml` routes 100% of default traffic `--to-latest` (for stable releases) and automatically deletes old unreferenced Cloud Run revisions (`gcloud run revisions delete`).
- **Quick billing audit** — verify zero revisions have warm instances or stray traffic splits:
  ```bash
  gcloud run revisions list --service changeplease --region us-central1 \
    --format="table(metadata.name,status.conditions[0].status,spec.containerConcurrency,metadata.annotations.'autoscaling.knative.dev/minScale')"
  ```
