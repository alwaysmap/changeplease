variable "project_id" {
  description = "Google Cloud project ID."
  type        = string
}

variable "region" {
  description = "GCP region for Cloud Run, Artifact Registry, and GCS media bucket."
  type        = string
  default     = "us-central1"
}

variable "firestore_location" {
  description = "Firestore database location (nam5 or us-central1)."
  type        = string
  default     = "nam5"
}

variable "service_name" {
  description = "Cloud Run service name and resource prefix."
  type        = string
  default     = "changeplease"
}

variable "container_image" {
  description = "Initial container image URI (overridden by GitHub Actions release workflow on tags)."
  type        = string
  default     = "us-docker.pkg.dev/cloudrun/container/hello"
}

variable "max_instances" {
  description = "Upper autoscaling cap to keep costs predictable."
  type        = number
  default     = 5
}

variable "github_repository" {
  description = "Optional GitHub repo (owner/name, e.g. alwaysmap/ese-web) to provision keyless Workload Identity Federation for .github/workflows/release.yml. Leave empty to skip."
  type        = string
  default     = ""
}

variable "custom_domain" {
  description = "Optional verified custom domain to map to Cloud Run (e.g. esemaps.org). Leave empty to skip."
  type        = string
  default     = ""
}

variable "public_site_url" {
  description = "Optional canonical public origin passed to Cloud Run as PUBLIC_SITE_URL (defaults to https://<custom_domain> when custom_domain is set)."
  type        = string
  default     = ""
}
