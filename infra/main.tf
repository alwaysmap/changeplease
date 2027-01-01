terraform {
  required_version = ">= 1.6.0"

  # Remote state in Google Cloud Storage (pass bucket via -backend-config=backend.hcl
  # or -backend-config="bucket=<project-id>-tfstate").
  backend "gcs" {
    prefix = "terraform/state"
  }

  required_providers {
    google = {
      source  = "hashicorp/google"
      version = "~> 6.0"
    }
  }
}

provider "google" {
  project = var.project_id
  region  = var.region
}

locals {
  apis = toset([
    "run.googleapis.com",
    "firestore.googleapis.com",
    "secretmanager.googleapis.com",
    "storage.googleapis.com",
    "artifactregistry.googleapis.com",
    "identitytoolkit.googleapis.com",
  ])
}

resource "google_project_service" "enabled" {
  for_each           = local.apis
  service            = each.value
  disable_on_destroy = false
}

# Dedicated Artifact Registry repo for Cloud Run container images
# Cleanup policies prevent old container images from accumulating storage charges.
resource "google_artifact_registry_repository" "app" {
  location               = var.region
  repository_id          = var.service_name
  format                 = "DOCKER"
  cleanup_policy_dry_run = false

  cleanup_policies {
    id     = "keep-recent-releases"
    action = "KEEP"
    most_recent_versions {
      keep_count = 5
    }
  }

  cleanup_policies {
    id     = "delete-old-untagged"
    action = "DELETE"
    condition {
      tag_state  = "UNTAGGED"
      older_than = "604800s" # 7 days
    }
  }

  cleanup_policies {
    id     = "delete-old-tagged"
    action = "DELETE"
    condition {
      tag_state  = "TAGGED"
      older_than = "2592000s" # 30 days (KEEP policy above always preserves latest 5)
    }
  }

  depends_on = [google_project_service.enabled]
}

# Cloud Firestore Native database (free tier eligible)
resource "google_firestore_database" "default" {
  name        = "(default)"
  location_id = var.firestore_location
  type        = "FIRESTORE_NATIVE"
  depends_on  = [google_project_service.enabled]
}

# Dedicated GCS bucket for tenant-scoped business & organization photos
resource "google_storage_bucket" "media" {
  name                        = "${var.project_id}-${var.service_name}-media"
  location                    = var.region
  uniform_bucket_level_access = true
  force_destroy               = false

  cors {
    origin          = ["*"]
    method          = ["GET", "HEAD"]
    response_header = ["Content-Type"]
    max_age_seconds = 3600
  }

  depends_on = [google_project_service.enabled]
}

resource "google_storage_bucket_iam_member" "media_public_read" {
  bucket = google_storage_bucket.media.name
  role   = "roles/storage.objectViewer"
  member = "allUsers"
}

# Least-privilege runtime service account for Cloud Run
resource "google_service_account" "runtime" {
  account_id   = "${var.service_name}-runtime"
  display_name = "Social Impact Platform Cloud Run Runtime"
}

resource "google_project_iam_member" "runtime_firestore" {
  project = var.project_id
  role    = "roles/datastore.user"
  member  = "serviceAccount:${google_service_account.runtime.email}"
}

resource "google_project_iam_member" "runtime_firebase_auth" {
  project = var.project_id
  role    = "roles/firebaseauth.admin"
  member  = "serviceAccount:${google_service_account.runtime.email}"
}

resource "google_storage_bucket_iam_member" "runtime_media_admin" {
  bucket = google_storage_bucket.media.name
  role   = "roles/storage.objectAdmin"
  member = "serviceAccount:${google_service_account.runtime.email}"
}

# Secret Manager slot for optional geocoding / session secrets (zero secrets in git)
resource "google_secret_manager_secret" "session_secret" {
  secret_id = "${var.service_name}-session-secret"
  replication {
    auto {}
  }
  depends_on = [google_project_service.enabled]
}

resource "google_secret_manager_secret_iam_member" "runtime_secret_accessor" {
  secret_id = google_secret_manager_secret.session_secret.id
  role      = "roles/secretmanager.secretAccessor"
  member    = "serviceAccount:${google_service_account.runtime.email}"
}

# Scale-to-zero Cloud Run v2 service (free-tier friendly; never bills idle or old revisions)
resource "google_cloud_run_v2_service" "app" {
  name     = var.service_name
  location = var.region
  ingress  = "INGRESS_TRAFFIC_ALL"

  # Always route 100% of default traffic to the latest revision so old revisions
  # are never left pinned in a traffic split.
  traffic {
    type    = "TRAFFIC_TARGET_ALLOCATION_TYPE_LATEST"
    percent = 100
  }

  template {
    service_account = google_service_account.runtime.email
    # Revision-level min_instance_count MUST stay 0: any non-zero value causes
    # every serving or traffic-tagged revision to hold warm idle instances and bill 24/7.
    scaling {
      min_instance_count = 0
      max_instance_count = var.max_instances
    }
    containers {
      image = var.container_image
      ports {
        container_port = 8080
      }
      resources {
        # Explicit request-based billing: throttle CPU when idle (never always-allocated).
        cpu_idle = true
      }
      env {
        name  = "MEDIA_BUCKET"
        value = google_storage_bucket.media.name
      }
      env {
        name  = "CAMPAIGN_TRACKER"
        value = "memory"
      }
      dynamic "env" {
        for_each = length(trimspace(var.public_site_url)) > 0 || length(trimspace(var.custom_domain)) > 0 ? [1] : []
        content {
          name  = "PUBLIC_SITE_URL"
          value = length(trimspace(var.public_site_url)) > 0 ? trimspace(var.public_site_url) : "https://${trimspace(var.custom_domain)}"
        }
      }
    }
  }

  depends_on = [google_project_service.enabled]
}

resource "google_cloud_run_v2_service_iam_member" "public_invoker" {
  location = google_cloud_run_v2_service.app.location
  name     = google_cloud_run_v2_service.app.name
  role     = "roles/run.invoker"
  member   = "allUsers"
}

# Optional Cloud Run custom domain mapping (e.g. esemaps.org).
# DNS records (4x A + 4x AAAA + Google TXT verification) live at your registrar
# (e.g. Squarespace Domains); Google Cloud Run manages the HTTPS certificate.
resource "google_cloud_run_domain_mapping" "app" {
  count    = length(trimspace(var.custom_domain)) > 0 ? 1 : 0
  location = var.region
  name     = trimspace(var.custom_domain)

  metadata {
    namespace = var.project_id
  }

  spec {
    route_name = google_cloud_run_v2_service.app.name
  }

  depends_on = [google_cloud_run_v2_service.app]
}
