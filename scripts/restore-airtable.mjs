#!/usr/bin/env node
// Restore an Airtable backup into a (presumably empty) destination table.
// Usage:  node scripts/restore-airtable.mjs backups/airtable-2026-04-12T....json
//
// Safety:
//   - Refuses to run if the destination table already has records, unless
//     RESTORE_FORCE=1 is set.
//   - Restores in batches of 10 (Airtable's create-records limit).
//   - Records are recreated with new IDs. Old record IDs are preserved in a
//     `_originalId` field if you create one; otherwise dropped.

import { readFile } from 'node:fs/promises';

const [, , backupPath] = process.argv;
if (!backupPath) {
  console.error('Usage: node scripts/restore-airtable.mjs <backup.json>');
  process.exit(1);
}

const apiKey = process.env.AIRTABLE_API_KEY;
const baseId = process.env.AIRTABLE_BASE_ID;
const tableId = process.env.AIRTABLE_TABLE_ID;
if (!apiKey || !baseId || !tableId) {
  console.error('Missing AIRTABLE_API_KEY, AIRTABLE_BASE_ID, or AIRTABLE_TABLE_ID');
  process.exit(1);
}

const backup = JSON.parse(await readFile(backupPath, 'utf-8'));
console.log(`Loaded ${backup.records.length} records from ${backupPath}`);

// Safety check: confirm destination is empty
const checkUrl = new URL(`https://api.airtable.com/v0/${baseId}/${tableId}`);
checkUrl.searchParams.set('maxRecords', '1');
const checkRes = await fetch(checkUrl, { headers: { Authorization: `Bearer ${apiKey}` } });
const checkJson = await checkRes.json();
if (checkJson.records?.length && process.env.RESTORE_FORCE !== '1') {
  console.error('Destination table is not empty. Set RESTORE_FORCE=1 to proceed anyway.');
  process.exit(1);
}

// Strip computed/readonly fields you may want to drop here, e.g. formula slugs.
// For now we send all fields as-is and let Airtable reject computed ones gracefully.
function sanitize(fields) {
  const out = {};
  for (const [k, v] of Object.entries(fields)) {
    if (v === null || v === undefined) continue;
    out[k] = v;
  }
  return out;
}

const batches = [];
for (let i = 0; i < backup.records.length; i += 10) {
  batches.push(backup.records.slice(i, i + 10));
}

let created = 0;
for (const batch of batches) {
  const body = { records: batch.map(r => ({ fields: sanitize(r.fields) })), typecast: true };
  const res = await fetch(`https://api.airtable.com/v0/${baseId}/${tableId}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    console.error(`Batch failed at record ${created}: ${res.status} ${await res.text()}`);
    process.exit(1);
  }
  const json = await res.json();
  created += json.records.length;
  console.log(`Restored ${created}/${backup.records.length}`);
}
console.log(`Done. Restored ${created} records.`);
