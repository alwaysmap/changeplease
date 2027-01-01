# Optional keyless GitHub Actions Workload Identity Federation (WIF) for
# .github/workflows/release.yml. Provisioned only when var.github_repository
# is set (e.g. "alwaysmap/changeplease"), so forks without CI deploy work
# out of the box.

locals {
  enable_github_wif = length(trimspace(var.github_repository)) > 0
  wif_apis = local.enable_github_wif ? toset([
    "iam.googleapis.com",
    "iamcredentials.googleapis.com",
  ]) : toset([])
}

resource "google_project_service" "wif_apis" {
  for_each           = local.wif_apis
  service            = each.value
  disable_on_destroy = false
}

resource "google_iam_workload_identity_pool" "github" {
  count                     = local.enable_github_wif ? 1 : 0
  workload_identity_pool_id = "${var.service_name}-github-pool"
  display_name              = "GitHub Actions (${var.service_name})"
  description               = "Keyless OIDC authentication for GitHub Actions deploys."
  depends_on                = [google_project_service.wif_apis]
}

resource "google_iam_workload_identity_pool_provider" "github" {
  count                              = local.enable_github_wif ? 1 : 0
  workload_identity_pool_id          = google_iam_workload_identity_pool.github[0].workload_identity_pool_id
  workload_identity_pool_provider_id = "github-oidc"
  display_name                       = "GitHub OIDC"

  oidc {
    issuer_uri = "https://token.actions.githubusercontent.com"
  }

  attribute_mapping = {
    "google.subject"       = "assertion.sub"
    "attribute.repository" = "assertion.repository"
    "attribute.ref"        = "assertion.ref"
  }

  # Strictly restrict tokens to this single GitHub repository.
  attribute_condition = "assertion.repository == '${var.github_repository}'"
}

resource "google_service_account" "deployer" {
  count        = local.enable_github_wif ? 1 : 0
  account_id   = "${var.service_name}-deployer"
  display_name = "GitHub Actions Cloud Run Deployer"
  depends_on   = [google_project_service.wif_apis]
}

resource "google_project_iam_member" "deployer_run_admin" {
  count   = local.enable_github_wif ? 1 : 0
  project = var.project_id
  role    = "roles/run.admin"
  member  = "serviceAccount:${google_service_account.deployer[0].email}"
}

resource "google_artifact_registry_repository_iam_member" "deployer_ar_writer" {
  count      = local.enable_github_wif ? 1 : 0
  location   = google_artifact_registry_repository.app.location
  repository = google_artifact_registry_repository.app.repository_id
  role       = "roles/artifactregistry.writer"
  member     = "serviceAccount:${google_service_account.deployer[0].email}"
}

resource "google_service_account_iam_member" "deployer_act_as_runtime" {
  count              = local.enable_github_wif ? 1 : 0
  service_account_id = google_service_account.runtime.name
  role               = "roles/iam.serviceAccountUser"
  member             = "serviceAccount:${google_service_account.deployer[0].email}"
}

resource "google_service_account_iam_member" "github_wif_user" {
  count              = local.enable_github_wif ? 1 : 0
  service_account_id = google_service_account.deployer[0].name
  role               = "roles/iam.workloadIdentityUser"
  member             = "principalSet://iam.googleapis.com/${google_iam_workload_identity_pool.github[0].name}/attribute.repository/${var.github_repository}"
}
