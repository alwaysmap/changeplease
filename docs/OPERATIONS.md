# Operations Manual — Initial Setup & Ongoing Maintenance

This manual tracks **every manual and automated setting** required to stand up a new production instance on Google Cloud Platform (GCP) and keep it running at free / near-free cost with zero tribal knowledge.

---

## Part 1: Initial One-Time Setup (Brand-New GCP Project)

Follow these steps in order when provisioning a fresh GCP project. Everything outside these bootstrap items is managed automatically by Terraform (`infra/`).

### 1.1 Create GCP Project & Billing Safeguard
1. In the [Google Cloud Console](https://console.cloud.google.com/), create a new project (example: `employment-social-enterprises`) and record its **Project ID**.
2. Link a **Billing Account** (required by GCP to enable Cloud Run, Artifact Registry, Secret Manager, and GCS).
3. Create a **\$5/month budget alert** under **Billing → Budgets & alerts** for early warning.

### 1.2 Create the Terraform Remote State Bucket
Terraform state is stored in GCS so any operator (or CI) can manage infrastructure without relying on one laptop.

1. Go to **Cloud Storage → Buckets → Create** (or run the 2 `gcloud` commands below):
   - **Name:** `<PROJECT_ID>-tfstate` (example: `employment-social-enterprises-tfstate`)
   - **Location type:** Region (`us-central1`)
   - **Storage class:** Standard
   - **Access control:** Enforce **Public access prevention** + **Uniform** access control
   - **Data protection (Step 5):** Enable **Object versioning** and set **Maximum number of versions per object** to **`10`** (or `5`). State files are ~15–30 KB, so 10 versions stays under 0.3 MB (well within the 5 GB free tier).

```bash
gcloud storage buckets create gs://<PROJECT_ID>-tfstate \
  --location=us-central1 \
  --uniform-bucket-level-access \
  --public-access-prevention

gcloud storage buckets update gs://<PROJECT_ID>-tfstate --versioning
```

### 1.3 Enable Bootstrap APIs (Required Before First `terraform apply`)
On a brand-new GCP project, Terraform cannot enable other APIs or read/write IAM policies until **Cloud Resource Manager** and **Service Usage** are enabled:

```bash
gcloud services enable \
  cloudresourcemanager.googleapis.com \
  serviceusage.googleapis.com \
  --project=<PROJECT_ID>
```

### 1.4 Google Workspace Org Policy Override (Domain Restricted Sharing)
If your GCP project lives inside a **Google Workspace Organization**, GCP enables `constraints/iam.allowedPolicyMemberDomains` by default, which blocks `allUsers` IAM bindings (causing HTTP 400/412 errors when Terraform makes the Cloud Run website and media bucket publicly readable).

Override this policy **only on this project** (leaving the rest of your organization restricted):
1. Open **IAM & Admin → Organization Policies** for your project:
   `https://console.cloud.google.com/iam-admin/orgpolicies/iam-allowedPolicyMemberDomains?project=<PROJECT_ID>`
2. Click **Manage policy** → select **Override parent's policy**.
   - *If **Manage policy** is grayed out:* go to **IAM & Admin → IAM** at the **Organization** level, grant your account the **Organization Policy Administrator** (`roles/orgpolicy.policyAdmin`) role, refresh, and return to this page.
3. Under **Rules**, click **Add a rule** → set **Policy values** to **Allow all** → **Done** → **Set policy**.
4. Wait ~15 seconds for propagation before re-running Terraform.

### 1.5 Run Terraform (Local Machine or Google Cloud Shell)
- **In Google Cloud Shell:** Do **not** run `gcloud auth application-default login` — Cloud Shell automatically provides your active GCP credentials to Terraform via its VM metadata server.
- **On a personal laptop/desktop:** Run `gcloud auth application-default login` once before running Terraform.

If running from **Google Cloud Shell** and `terraform` is not preinstalled, install the static binary into `~/.local/bin` (no `sudo` needed):

```bash
mkdir -p ~/.local/bin
curl -sSL https://releases.hashicorp.com/terraform/1.10.5/terraform_1.10.5_linux_amd64.zip -o /tmp/tf.zip
unzip -o /tmp/tf.zip -d ~/.local/bin && rm /tmp/tf.zip
export PATH="$HOME/.local/bin:$PATH"
```

Clone the repository and apply Terraform:
```bash
gcloud config set project <PROJECT_ID>
git clone https://github.com/alwaysmap/ese-web.git
cd ese-web/infra

terraform init -backend-config="bucket=<PROJECT_ID>-tfstate"
terraform apply \
  -var="project_id=<PROJECT_ID>" \
  -var="service_name=ese-web" \
  -var="github_repository=alwaysmap/ese-web"
```

**What Terraform provisions automatically:**
- Enables `run`, `firestore`, `secretmanager`, `storage`, `artifactregistry`, `identitytoolkit`, `iam`, and `iamcredentials` APIs.
- Creates Cloud Firestore `(default)` Native database (`nam5`).
- Creates GCS media bucket (`<PROJECT_ID>-<service_name>-media`) with CORS + public read.
- Creates Artifact Registry Docker repo with automatic `cleanup_policies` (retains latest 5 versions; prunes old untagged/tagged images).
- Creates least-privilege runtime service account (`<service_name>-runtime`) + Secret Manager slot.
- Creates scale-to-zero Cloud Run v2 service (`min_instance_count = 0`, `cpu_idle = true`, 100% `TRAFFIC_TARGET_ALLOCATION_TYPE_LATEST`).
- Creates keyless GitHub Actions Workload Identity Federation (WIF) pool, OIDC provider locked to `github_repository`, and `<service_name>-deployer` service account.

### 1.6 Configure GitHub Actions Repository Variables & Secrets
In **GitHub → Repository → Settings → Secrets and variables → Actions**:

- **Secrets tab:** **None required.** Deployment uses keyless Google Cloud Workload Identity Federation (no JSON service-account keys), and `PUBLIC_FIREBASE_API_KEY` is a public browser config identifier (not a private secret).
- **Variables tab:** Set the following repository variables:

| Variable | Value |
| :--- | :--- |
| `GCP_PROJECT_ID` | `<PROJECT_ID>` (e.g. `employment-social-enterprises`) |
| `CLOUD_RUN_SERVICE` | `<service_name>` (e.g. `ese-web`) |
| `GCP_REGION` | `us-central1` *(optional; defaults to `us-central1`)* |
| `GCP_WORKLOAD_IDENTITY_PROVIDER` | Terraform output `github_workload_identity_provider` |
| `GCP_DEPLOY_SERVICE_ACCOUNT` | Terraform output `github_deploy_service_account` |
| `SITE_OWNER_EMAILS` | Comma-separated verified Google emails granted Site Owner (`/site-owner`) access (e.g. `dylan@alwaysmap.com,co-owner@example.org`) |
| `PUBLIC_FIREBASE_API_KEY` | Public Firebase Web API key (`AIza...`) from Step 1.7 below |
| `PUBLIC_FIREBASE_PROJECT_ID` | `<PROJECT_ID>` *(optional; defaults to `GCP_PROJECT_ID`)* |
| `PUBLIC_FIREBASE_AUTH_DOMAIN` | `<PROJECT_ID>.firebaseapp.com` *(optional; defaults to `<PROJECT_ID>.firebaseapp.com`)* |

*(All four auth variables are passed automatically to Cloud Run by `.github/workflows/release.yml` on every tagged release.)*

### 1.7 Enable Firebase Authentication & First Site Owner Login
1. Attach Firebase to your existing GCP project directly from Cloud Shell (avoids Firebase Console's changing "Add project" UI):
   ```bash
   npx -y firebase-tools@latest projects:addfirebase <PROJECT_ID>
   ```
2. Open the Authentication providers page directly:
   `https://console.firebase.google.com/project/<PROJECT_ID>/authentication/providers`
3. Click **Get started** → **Google** → toggle **Enable** on:
   - Set **Public-facing name for project** (e.g. `Employment Social Enterprises` — shown on the Google sign-in prompt).
   - Select your email in the **Support email for project** dropdown (required before **Save** activates).
   - Ignore the Android SHA-1 note (not needed for web) and click **Save**.
4. Click the **Settings** tab at the top of Authentication → **Authorized domains** → **Add domain** → add your Cloud Run `*.a.run.app` hostname (and any custom domain).
5. Get your public Firebase Web API key (`AIza...`):
   - Open `https://console.firebase.google.com/project/<PROJECT_ID>/settings/general`
   - Scroll to **Your apps** (if none exists yet, click **Add app → Web `</>`** to create one) and copy the `apiKey` value (`AIza...` — this is a public browser config identifier, not a private secret).
   - Save it as `PUBLIC_FIREBASE_API_KEY` in GitHub Actions Variables (Step 1.6), alongside `SITE_OWNER_EMAILS`.
6. Trigger a release tag (Step 2.1), then open `https://<your-cloud-run-host>/login` and click **Continue with Google** using an email listed in `SITE_OWNER_EMAILS`. Verified emails in `SITE_OWNER_EMAILS` are automatically granted `super_admin` access and routed straight to `/site-owner` (no manual Firebase custom-claims script required).

### 1.8 Custom Domain & DNS (Squarespace Domains → Cloud Run)
1. Verify domain ownership once in [Cloud Run Domain Mappings](https://console.cloud.google.com/run/domains?project=employment-social-enterprises) (`google-site-verification=...` `TXT` record in Squarespace DNS) and add the 4 Google `A` records (`216.239.32/34/36/38.21`) + 4 `AAAA` records (`2001:4860:4802:32/34/36/38::15`) in **Squarespace → Domains → `<domain>` → DNS → Custom Records**.
2. If you created the mapping in the Cloud Console first, import it into Terraform so Terraform manages it cleanly without recreating your SSL cert:
   ```bash
   cd ~/ese-web/infra
   terraform import \
     -var="project_id=<PROJECT_ID>" \
     -var="service_name=ese-web" \
     -var="github_repository=alwaysmap/ese-web" \
     -var="custom_domain=esemaps.org" \
     'google_cloud_run_domain_mapping.app[0]' \
     'locations/us-central1/namespaces/<PROJECT_ID>/domainmappings/esemaps.org'
   ```
3. Apply Terraform with `custom_domain=esemaps.org` (this also sets `PUBLIC_SITE_URL=https://esemaps.org` on Cloud Run automatically):
   ```bash
   terraform apply \
     -var="project_id=<PROJECT_ID>" \
     -var="service_name=ese-web" \
     -var="github_repository=alwaysmap/ese-web" \
     -var="custom_domain=esemaps.org"
   ```
4. Add `esemaps.org` as a **trusted / authorized domain** under **Firebase Console → Authentication → Settings → Authorized domains** (already configured for `employment-social-enterprises`).
5. Wait ~10–15 minutes after DNS propagation for Google Cloud Run to finish provisioning the managed HTTPS certificate for `https://esemaps.org`.

---

## Part 2: Ongoing Maintenance & Day-2 Operations

### 2.1 Shipping New Releases (`latest` vs `stable`)
Releases are driven entirely by git tags via `.github/workflows/release.yml` (which runs all CI, TDD, security, and mobile visual gates before deploying):
- **Preview release (`latest` channel, 0% default traffic):**
  ```bash
  git tag v1.1.0-rc.1 && git push --tags
  ```
- **Production release (`stable` channel, 100% traffic + automatic old-revision pruning):**
  ```bash
  git tag v1.1.0 && git push --tags
  ```

### 2.2 Multi-Owner & Governance Hygiene (Zero Single Point of Failure)
- Always maintain **at least 2 Site Owners** in `/site-owner` (the app enforces a guard preventing removal of the last Site Owner, and the same guard prevents removing the last Directory Admin for any coalition).
- Store break-glass GCP billing / DNS / OAuth credentials in the shared 1Password vault (see `.env.op.example`). Never commit secrets to git.
- For non-technical operator handoff steps, see [`docs/HANDOFF.md`](./HANDOFF.md).

### 2.3 Quarterly Cost & Zero-Idle Audit (2 Minutes)
Verify no Cloud Run revisions have warm idle instances (`minScale`) or stray traffic splits:
```bash
gcloud run revisions list --service ese-web --region us-central1 \
  --format="table(metadata.name,status.conditions[0].status,spec.containerConcurrency,metadata.annotations.'autoscaling.knative.dev/minScale')"
```
Expected result: `minScale` is empty or `0` on every revision, and at most 2–3 recent revisions exist (the release workflow automatically prunes older unreferenced revisions).

### 2.4 Full-Platform Backup, Freeze & Cloud Migration
1. Freeze edits by setting `PLATFORM_READ_ONLY=1` on the Cloud Run service (all write APIs return HTTP `503`).
2. Sign in as a **Site Owner** → `/site-owner` → click **Export Full Platform JSON** (or `GET /api/site-owner/export`).
3. Archive the exported JSON (which includes all tenants, businesses, categories, tracking campaigns, and the deduplicated `assetManifest` of GCS photo URLs) and mirror the GCS media bucket if migrating clouds.
4. Remove `PLATFORM_READ_ONLY` to resume normal editing.

### 2.5 Updating Infrastructure Changes
Whenever `infra/*.tf` changes:
```bash
cd infra
terraform init -backend-config="bucket=<PROJECT_ID>-tfstate"
terraform plan -var="project_id=<PROJECT_ID>" -var="service_name=ese-web" -var="github_repository=alwaysmap/ese-web"
terraform apply -var="project_id=<PROJECT_ID>" -var="service_name=ese-web" -var="github_repository=alwaysmap/ese-web"
```
Because Terraform state lives in GCS with object versioning enabled, any authorized operator can run this safely from Cloud Shell or their workstation.
