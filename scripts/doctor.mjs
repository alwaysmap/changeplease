#!/usr/bin/env node
// Health check for the moving parts that tend to fail silently.
// Run this when edits to the sheet aren't propagating and you want to find
// out WHICH link in the chain is broken.
//
// Does NOT check Apps Script — that side is only observable from Google's UI
// (Apps Script editor → Executions). But it checks everything else.
//
//   set -a; source .env; set +a
//   npm run doctor

const checks = [];
function ok(name, detail = '') {
  checks.push({ ok: true, name, detail });
  console.log(`  ✓ ${name}${detail ? '  —  ' + detail : ''}`);
}
function fail(name, detail = '') {
  checks.push({ ok: false, name, detail });
  console.log(`  ✗ ${name}${detail ? '  —  ' + detail : ''}`);
}

console.log('[doctor] Checking the pipeline...\n');

// ---- Env vars ----
console.log('Env vars:');
const envVars = ['SHEET_ID', 'CLOUDFLARE_API_TOKEN', 'CLOUDFLARE_ACCOUNT_ID', 'CLOUDFLARE_PAGES_PROJECT', 'MAPTILER_API_KEY'];
for (const v of envVars) {
  if (process.env[v]) ok(v, `(${process.env[v].slice(0, 10)}…)`);
  else fail(v, 'missing. Run: set -a; source .env; set +a');
}

if (!process.env.SHEET_ID) {
  console.log('\n[doctor] Can\'t continue without SHEET_ID.');
  process.exit(1);
}

// ---- Sheet sharing ----
console.log('\nGoogle Sheet:');
const sheetTab = process.env.SHEET_TAB || 'Locations';
const csvUrl = `https://docs.google.com/spreadsheets/d/${process.env.SHEET_ID}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent(sheetTab)}`;
try {
  const res = await fetch(csvUrl);
  const text = await res.text();
  if (res.status === 401 || text.includes('<!DOCTYPE html')) {
    fail('Sheet CSV fetch', 'returned HTML/login page. The sheet is NOT shared as "Anyone with the link → Viewer". Fix: open sheet → Share → change access.');
  } else if (!res.ok) {
    fail('Sheet CSV fetch', `HTTP ${res.status}. Body: ${text.slice(0, 120)}`);
  } else {
    const headerRow = text.split('\n')[0];
    const required = ['Name', 'Status', 'Lat', 'Lng', 'Category'];
    const missing = required.filter((h) => !headerRow.includes(h));
    if (missing.length) {
      fail('Sheet headers', `missing required columns: ${missing.join(', ')}. Did someone rename them?`);
    } else {
      const rowCount = text.trim().split('\n').length - 1;
      ok('Sheet readable', `${rowCount} data rows, all required headers present`);
    }
  }
} catch (err) {
  fail('Sheet CSV fetch', err.message);
}

// ---- MapTiler geocoding ----
console.log('\nMapTiler:');
if (process.env.MAPTILER_API_KEY) {
  try {
    const url = `https://api.maptiler.com/geocoding/${encodeURIComponent('Denver, CO')}.json?key=${process.env.MAPTILER_API_KEY}&limit=1`;
    const res = await fetch(url);
    if (res.status === 403) {
      fail('MapTiler geocode', 'HTTP 403 "Key usage restricted". The key has an HTTP origin allowlist set — Apps Script calls must use an UNRESTRICTED key. Fix: in MapTiler dashboard, clear "Allowed HTTP Origins" on the key Apps Script uses.');
    } else if (!res.ok) {
      fail('MapTiler geocode', `HTTP ${res.status}: ${(await res.text()).slice(0, 120)}`);
    } else {
      const json = await res.json();
      if (json.features?.[0]) ok('MapTiler geocode', `returned ${json.features[0].place_name}`);
      else fail('MapTiler geocode', 'returned no features. Response: ' + JSON.stringify(json).slice(0, 120));
    }
  } catch (err) {
    fail('MapTiler geocode', err.message);
  }
} else {
  fail('MapTiler geocode', 'skipped (MAPTILER_API_KEY not set locally — Apps Script has its own copy in Script Properties)');
}

// ---- Cloudflare API ----
console.log('\nCloudflare:');
if (process.env.CLOUDFLARE_API_TOKEN && process.env.CLOUDFLARE_ACCOUNT_ID && process.env.CLOUDFLARE_PAGES_PROJECT) {
  try {
    const res = await fetch(
      `https://api.cloudflare.com/client/v4/accounts/${process.env.CLOUDFLARE_ACCOUNT_ID}/pages/projects/${process.env.CLOUDFLARE_PAGES_PROJECT}`,
      { headers: { Authorization: `Bearer ${process.env.CLOUDFLARE_API_TOKEN}` } }
    );
    const json = await res.json();
    if (!res.ok || json.success === false) {
      const err = json.errors?.[0]?.message || res.statusText;
      fail('Cloudflare Pages project', `${res.status}: ${err}`);
    } else {
      const latest = json.result.latest_deployment;
      const status = latest?.latest_stage?.status ?? 'unknown';
      const when = latest?.created_on ? new Date(latest.created_on).toLocaleString() : 'never';
      ok('Cloudflare Pages project', `latest deployment: ${status} at ${when}`);
    }
  } catch (err) {
    fail('Cloudflare Pages project', err.message);
  }

  // Deploy hook existence
  try {
    const res = await fetch(
      `https://api.cloudflare.com/client/v4/accounts/${process.env.CLOUDFLARE_ACCOUNT_ID}/pages/projects/${process.env.CLOUDFLARE_PAGES_PROJECT}/deploy_hooks`,
      { headers: { Authorization: `Bearer ${process.env.CLOUDFLARE_API_TOKEN}` } }
    );
    const json = await res.json();
    if (res.ok && json.success) {
      const hook = json.result.find((h) => h.name === 'sheet-on-approve') ?? json.result.find((h) => h.name === 'airtable-on-approve');
      if (hook) {
        const id = hook.hook_id ?? hook.id;
        ok('Deploy hook', `"${hook.name}" exists (id: ${id?.slice(0, 8)}…)`);
      } else fail('Deploy hook', 'no hook found. Run `npm run setup:cloudflare` to create one.');
    }
  } catch (err) {
    fail('Deploy hook check', err.message);
  }
} else {
  fail('Cloudflare check', 'skipped (CLOUDFLARE_* env vars not fully set)');
}

// ---- Summary ----
const failed = checks.filter((c) => !c.ok);
console.log('');
if (failed.length === 0) {
  console.log('[doctor] All checks passed. Pipeline is wired correctly.');
  console.log('If edits still aren\'t propagating, check Apps Script → Executions');
  console.log('(only observable from Google\'s UI, not from here).');
  process.exit(0);
} else {
  console.log(`[doctor] ${failed.length} check${failed.length > 1 ? 's' : ''} failed. See above for fixes.`);
  process.exit(1);
}
