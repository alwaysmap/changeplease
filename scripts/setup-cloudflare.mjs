#!/usr/bin/env node
// One-shot Cloudflare Pages config sync. Reads your .env and pushes:
//   - All PUBLIC_* + AIRTABLE_* env vars to BOTH Production and Preview scopes
//   - The Astro framework preset (build command + output dir)
//   - A deploy hook named "sheet-on-approve" (created idempotently)
//
// What it can NOT do (vendor-side limitations, not script bugs):
//   - Create the Pages project for the first time. You must connect the GitHub
//     repo via the Cloudflare dashboard once. After that, this script keeps
//     env vars + the deploy hook in sync.
//
// Prereqs (one-time, in your .env):
//   CLOUDFLARE_API_TOKEN     — token with "Cloudflare Pages: Edit" permission
//                              (https://dash.cloudflare.com/profile/api-tokens →
//                              Create Token → Custom → Account: Cloudflare Pages: Edit)
//   CLOUDFLARE_ACCOUNT_ID    — find at dash.cloudflare.com → right sidebar
//   CLOUDFLARE_PAGES_PROJECT — your Pages project name (e.g. "impact-cafes")
//
// Run:
//   set -a; source .env; set +a
//   npm run setup:cloudflare

const apiToken = process.env.CLOUDFLARE_API_TOKEN;
const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
const projectName = process.env.CLOUDFLARE_PAGES_PROJECT;

if (!apiToken || !accountId || !projectName) {
  console.error('Missing one or more of: CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_PAGES_PROJECT');
  console.error('See header of this script for where to get them.');
  process.exit(1);
}

// Env vars we ship to Cloudflare. AIRTABLE_API_KEY is sensitive (secret_text);
// the rest are plain. MAPTILER_API_KEY (server-side) is intentionally NOT here —
// it's local-only.
//
// NODE_ENV=production is also pinned so Cloudflare's `npm install` skips
// devDependencies (pa11y-ci, @astrojs/check, etc.). Those are local-only
// tools — shipping them inflates the build, drags in puppeteer, and surfaces
// a wall of deprecation warnings for transitive deps we never use.
const VAR_SPECS = [
  { key: 'SHEET_ID', secret: false },
  { key: 'SHEET_TAB', secret: false, optional: true },
  { key: 'PUBLIC_MAPTILER_API_KEY', secret: false, optional: true },
  { key: 'PUBLIC_FORM_URL', secret: false },
  { key: 'PUBLIC_SITE_URL', secret: false },
];

// Constant values not sourced from the user's .env.
const FIXED_VARS = {
  NODE_ENV: { value: 'production', type: 'plain_text' },
};

const missingVars = VAR_SPECS.filter((v) => !v.optional && !process.env[v.key]).map((v) => v.key);
if (missingVars.length) {
  console.error(`Missing values in environment for: ${missingVars.join(', ')}`);
  console.error('Source your .env first:  set -a; source .env; set +a');
  process.exit(1);
}

const BASE = `https://api.cloudflare.com/client/v4`;
const headers = {
  Authorization: `Bearer ${apiToken}`,
  'Content-Type': 'application/json',
};

async function cf(method, path, body) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json();
  if (!res.ok || json.success === false) {
    const errMsg = json.errors?.map((e) => `${e.code}: ${e.message}`).join('; ') || res.statusText;
    throw new Error(`CF ${method} ${path} → ${res.status}: ${errMsg}`);
  }
  return json.result;
}

// ---- 1. Verify the project exists ----
console.log(`[setup-cloudflare] Looking up Pages project "${projectName}"...`);
let project;
try {
  project = await cf('GET', `/accounts/${accountId}/pages/projects/${projectName}`);
} catch (err) {
  if (err.message.includes('404') || err.message.includes('8000007')) {
    console.error(`Pages project "${projectName}" doesn't exist yet.`);
    console.error('Create it once via the Cloudflare dashboard:');
    console.error('  Workers & Pages → Create application → Pages → Connect to Git');
    console.error(`Then re-run this script.`);
    process.exit(1);
  }
  throw err;
}
console.log(`  found. production_branch="${project.production_branch}"`);

// ---- 2. Build the env-var payload ----
function buildVars() {
  const out = { ...FIXED_VARS };
  for (const spec of VAR_SPECS) {
    const value = process.env[spec.key];
    if (!value) continue; // optional vars can be missing
    out[spec.key] = {
      value,
      type: spec.secret ? 'secret_text' : 'plain_text',
    };
  }
  return out;
}
const vars = buildVars();

// ---- 3. PATCH the project to set env vars + build config ----
console.log(`[setup-cloudflare] Updating env vars on Production AND Preview scopes...`);
await cf('PATCH', `/accounts/${accountId}/pages/projects/${projectName}`, {
  build_config: {
    build_command: 'npm run build',
    destination_dir: 'dist',
  },
  deployment_configs: {
    production: { env_vars: vars },
    preview: { env_vars: vars },
  },
});
for (const [key, v] of Object.entries(FIXED_VARS)) {
  console.log(`  ✓ ${key.padEnd(28)} = ${v.value}  (fixed)`);
}
for (const spec of VAR_SPECS) {
  const value = process.env[spec.key];
  if (!value) {
    console.log(`  · ${spec.key.padEnd(28)} (unset, skipped)`);
    continue;
  }
  const display = spec.secret ? `${value.slice(0, 6)}…` : value;
  console.log(`  ✓ ${spec.key.padEnd(28)} = ${display}`);
}

// ---- 4. Ensure the deploy hook exists ----
// Cloudflare's API uses `hook_id` (not `id`) on both list and create responses
// for deploy hooks. Other Pages endpoints use `id`. Just don't trust the field
// name — check both.
const HOOK_NAME = 'sheet-on-approve';
console.log(`[setup-cloudflare] Ensuring deploy hook "${HOOK_NAME}" exists...`);
let hooks = await cf('GET', `/accounts/${accountId}/pages/projects/${projectName}/deploy_hooks`);
let hook = hooks.find((h) => h.name === HOOK_NAME);
if (!hook) {
  await cf('POST', `/accounts/${accountId}/pages/projects/${projectName}/deploy_hooks`, {
    name: HOOK_NAME,
    branch: project.production_branch,
  });
  hooks = await cf('GET', `/accounts/${accountId}/pages/projects/${projectName}/deploy_hooks`);
  hook = hooks.find((h) => h.name === HOOK_NAME);
  if (!hook) throw new Error(`Created deploy hook but couldn't re-fetch it by name "${HOOK_NAME}"`);
  console.log(`  created.`);
} else {
  console.log(`  already exists.`);
}

const hookId = hook.hook_id ?? hook.id;
if (!hookId) throw new Error(`Deploy hook response missing hook_id/id: ${JSON.stringify(hook)}`);
const hookUrl = `${BASE}/pages/webhooks/deploy_hooks/${hookId}`;
console.log('');
console.log('=========================================================');
console.log('Deploy hook URL:');
console.log('');
console.log(`  ${hookUrl}`);
console.log('');
console.log('⚠️  If this is a NEW hook (first setup or after a rotation), copy');
console.log('    this URL into your sheet\'s Apps Script:');
console.log('      Extensions → Apps Script → Project Settings → Script Properties');
console.log('      → edit CLOUDFLARE_DEPLOY_HOOK_URL → paste → Save.');
console.log('');
console.log('    If you skip this step, sheet edits will NO LONGER trigger');
console.log('    builds — Apps Script will POST to the old (deleted) URL and');
console.log('    get 404s silently.');
console.log('=========================================================');
console.log('Done. Push to main (or click "Trigger build" in the dashboard) to deploy.');
