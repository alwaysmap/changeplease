#!/usr/bin/env node
// One-shot Cloudflare Pages config sync. Reads your .env and pushes:
//   - All PUBLIC_* + AIRTABLE_* env vars to BOTH Production and Preview scopes
//   - The Astro framework preset (build command + output dir)
//   - A deploy hook named "airtable-on-approve" (created idempotently)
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
const VAR_SPECS = [
  { key: 'AIRTABLE_API_KEY', secret: true },
  { key: 'AIRTABLE_BASE_ID', secret: false },
  { key: 'AIRTABLE_TABLE_ID', secret: false },
  { key: 'PUBLIC_MAPTILER_API_KEY', secret: false },
  { key: 'PUBLIC_AIRTABLE_FORM_URL', secret: false },
  { key: 'PUBLIC_SITE_URL', secret: false },
];

const missingVars = VAR_SPECS.filter((v) => !process.env[v.key]).map((v) => v.key);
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
  const out = {};
  for (const spec of VAR_SPECS) {
    out[spec.key] = {
      value: process.env[spec.key],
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
for (const spec of VAR_SPECS) {
  const value = process.env[spec.key];
  const display = spec.secret ? `${value.slice(0, 6)}…` : value;
  console.log(`  ✓ ${spec.key.padEnd(28)} = ${display}`);
}

// ---- 4. Ensure the deploy hook exists ----
const HOOK_NAME = 'airtable-on-approve';
console.log(`[setup-cloudflare] Ensuring deploy hook "${HOOK_NAME}" exists...`);
const hooks = await cf('GET', `/accounts/${accountId}/pages/projects/${projectName}/deploy_hooks`);
let hook = hooks.find((h) => h.name === HOOK_NAME);
if (!hook) {
  hook = await cf('POST', `/accounts/${accountId}/pages/projects/${projectName}/deploy_hooks`, {
    name: HOOK_NAME,
    branch: project.production_branch,
  });
  console.log(`  created.`);
} else {
  console.log(`  already exists.`);
}

const hookUrl = `${BASE}/pages/webhooks/deploy_hooks/${hook.id}`;
console.log('');
console.log('=========================================================');
console.log('Deploy hook URL — paste this into your Airtable automation:');
console.log('');
console.log(`  ${hookUrl}`);
console.log('');
console.log('Airtable: Automations → "On Approve — deploy" → Send a request → URL.');
console.log('=========================================================');
console.log('Done. Push to main (or click "Trigger build" in the dashboard) to deploy.');
