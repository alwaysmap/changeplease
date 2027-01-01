output "service_url" {
  description = "Live HTTPS URL of the Cloud Run service."
  value       = google_cloud_run_v2_service.app.uri
}

output "media_bucket_name" {
  description = "GCS bucket storing tenant-scoped organization photos."
  value       = google_storage_bucket.media.name
}

output "artifact_registry_repo" {
  description = "Artifact Registry Docker repository path."
  value       = "${var.region}-docker.pkg.dev/${var.project_id}/${google_artifact_registry_repository.app.repository_id}"
}

output "runtime_service_account" {
  description = "Least-privilege service account email bound to Cloud Run."
  value       = google_service_account.runtime.email
}

output "github_workload_identity_provider" {
  description = "Value for GitHub Actions repository variable GCP_WORKLOAD_IDENTITY_PROVIDER (when github_repository is set)."
  value       = length(google_iam_workload_identity_pool_provider.github) > 0 ? google_iam_workload_identity_pool_provider.github[0].name : null
}

output "github_deploy_service_account" {
  description = "Value for GitHub Actions repository variable GCP_DEPLOY_SERVICE_ACCOUNT (when github_repository is set)."
  value       = length(google_service_account.deployer) > 0 ? google_service_account.deployer[0].email : null
}

output "custom_domain_url" {
  description = "Mapped custom domain HTTPS URL (when custom_domain is set)."
  value       = length(google_cloud_run_domain_mapping.app) > 0 ? "https://${google_cloud_run_domain_mapping.app[0].name}" : null
}
