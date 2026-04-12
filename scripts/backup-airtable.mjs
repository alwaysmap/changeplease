#!/usr/bin/env node
// Manual Airtable backup. Run with: npm run backup
// Writes a timestamped JSON snapshot of the Locations table into ./backups/.
// Commit the backups directory if you want git history of your data.

import { writeFile, mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';

const apiKey = process.env.AIRTABLE_API_KEY;
const baseId = process.env.AIRTABLE_BASE_ID;
const tableId = process.env.AIRTABLE_TABLE_ID;

if (!apiKey || !baseId || !tableId) {
  console.error('Missing AIRTABLE_API_KEY, AIRTABLE_BASE_ID, or AIRTABLE_TABLE_ID');
  console.error('Source your .env first:  set -a; source .env; set +a');
  process.exit(1);
}

const records = [];
let offset;

do {
  const url = new URL(`https://api.airtable.com/v0/${baseId}/${tableId}`);
  url.searchParams.set('returnFieldsByFieldId', 'true');
  url.searchParams.set('pageSize', '100');
  if (offset) url.searchParams.set('offset', offset);

  const res = await fetch(url, { headers: { Authorization: `Bearer ${apiKey}` } });
  if (!res.ok) {
    console.error(`Airtable ${res.status}: ${await res.text()}`);
    process.exit(1);
  }
  const json = await res.json();
  records.push(...json.records);
  offset = json.offset;
} while (offset);

await mkdir('backups', { recursive: true });
const ts = new Date().toISOString().replace(/[:.]/g, '-');
const path = resolve('backups', `airtable-${ts}.json`);
await writeFile(path, JSON.stringify({ baseId, tableId, recordCount: records.length, savedAt: new Date().toISOString(), records }, null, 2));

console.log(`Backed up ${records.length} records to ${path}`);
