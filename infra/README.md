# Infrastructure as Code (`infra/`)

One-command, scale-to-zero Google Cloud setup for running the multi-tenant Social Impact Directories platform at free / near-free cost.

## Prerequisites
- `mise install` (pins Terraform 1.x automatically via `mise.toml`)
- `gcloud auth application-default login`

## One-Command Provisioning
```bash
cd infra
terraform init
terraform apply -var="project_id=<YOUR_GCP_PROJECT_ID>"
```

This enables all required APIs and creates:
1. **Cloud Firestore** `(default)` database (free tier)
2. **Google Cloud Storage** media bucket (`<project>-changeplease-media`) for tenant-scoped photo uploads
3. **Google Cloud Secret Manager** secret slots + least-privilege Cloud Run service account
4. **Artifact Registry** Docker repository (with automatic `cleanup_policies` retaining the 5 most recent images) + scale-to-zero **Cloud Run** service (`min_instance_count = 0`, `cpu_idle = true`, 100% `TRAFFIC_TARGET_ALLOCATION_TYPE_LATEST`)

## Zero-Cost & Old-Revision Billing Protection
- **Scale to zero (`min_instance_count = 0`) + request-based billing (`cpu_idle = true`)** are enforced in both `infra/main.tf` and `.github/workflows/release.yml` (`--min-instances=0 --cpu-throttling`). Idle and tagged revisions never keep warm instances running.
- **Automatic revision pruning**: Every deploy in `.github/workflows/release.yml` routes 100% of default traffic `--to-latest` (for stable releases) and automatically deletes old unreferenced Cloud Run revisions (`gcloud run revisions delete`).
- **Quick billing audit** — verify zero revisions have warm instances or stray traffic splits:
  ```bash
  gcloud run revisions list --service changeplease --region us-central1 \
    --format="table(metadata.name,status.conditions[0].status,spec.containerConcurrency,metadata.annotations.'autoscaling.knative.dev/minScale')"
  ```
