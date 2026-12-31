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
4. **Artifact Registry** Docker repository + scale-to-zero **Cloud Run** service (`min_instance_count = 0`)
