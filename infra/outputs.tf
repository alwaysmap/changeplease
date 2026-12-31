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
