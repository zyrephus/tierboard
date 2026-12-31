#!/usr/bin/env node
// Idempotent company metadata + offices backfill and QA harness (Issue #9).
//
// Reads all `data/backfill/batch-*.json` files and either validates them
// (`--dry-run`) or upserts them into Supabase using `SUPABASE_SERVICE_ROLE_KEY`.
//
// Usage:
//   node scripts/backfill-companies.mjs --dry-run
//   node scripts/backfill-companies.mjs
//   node scripts/backfill-companies.mjs --dir=path/to/backfill --dry-run

import fs from 'node:fs';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';

const VALID_STAGES = new Set(['Public', 'Late', 'Growth', 'Early', 'Private', 'Subsidiary']);
const VALID_EMPLOYEE_BANDS = new Set(['<50', '50–250', '250–1k', '1k–10k', '10k+']);
const VALID_WORK_POLICIES = new Set(['In-Office', 'Hybrid', 'Remote']);
const VALID_MACRO_REGIONS = new Set(['North America', 'Europe', 'Asia-Pacific', 'Other']);
const VALID_METRO_REGIONS = new Set([
  'bay', 'nyc', 'seattle', 'la', 'austin', 'boston', 'chicago', 'dc',
  'toronto', 'vancouver', 'london', 'dublin', 'bangalore', 'singapore', 'tel-aviv',
]);

const UNNORMALIZED_COUNTRIES = new Map([
  ['usa', 'United States'],
  ['us', 'United States'],
  ['u.s.', 'United States'],
  ['u.s.a.', 'United States'],
  ['united states of america', 'United States'],
  ['uk', 'United Kingdom'],
  ['u.k.', 'United Kingdom'],
  ['great britain', 'United Kingdom'],
  ['england', 'United Kingdom'],
  ['uae', 'United Arab Emirates'],
  ['u.a.e.', 'United Arab Emirates'],
  ['s. korea', 'South Korea'],
  ['republic of korea', 'South Korea'],
  ['prc', 'China'],
  ['holland', 'Netherlands'],
]);

function loadEnvLocal(cwd) {
  const envPath = path.join(cwd, '.env.local');
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (!(key in process.env)) process.env[key] = val;
  }
}

function parseArgs(argv) {
  const opts = { dryRun: false, onlyMissing: false, dir: 'data/backfill' };
  for (const arg of argv) {
    if (arg === '--dry-run') opts.dryRun = true;
    else if (arg === '--only-missing') opts.onlyMissing = true;
    else if (arg.startsWith('--dir=')) opts.dir = arg.slice('--dir='.length);
  }
  return opts;
}

function validateRecord(rec, sourceFile, idx, errors, warnings) {
  const ctx = `${sourceFile}[${idx}] (${rec?.id ?? 'unknown'})`;
  if (!rec || typeof rec !== 'object' || Array.isArray(rec)) {
    errors.push(`${ctx}: record must be an object`);
    return;
  }
  if (typeof rec.id !== 'string' || !rec.id.trim()) {
    errors.push(`${ctx}: missing or invalid id`);
  }

  if (rec.stage != null && !VALID_STAGES.has(rec.stage)) {
    errors.push(`${ctx}: invalid stage "${rec.stage}" (expected one of ${[...VALID_STAGES].join(', ')})`);
  }
  if (rec.hq_city != null && (typeof rec.hq_city !== 'string' || !rec.hq_city.trim())) {
    errors.push(`${ctx}: hq_city must be a non-empty string`);
  }
  if (rec.founded_year != null) {
    if (!Number.isInteger(rec.founded_year) || rec.founded_year < 1700 || rec.founded_year > 2027) {
      errors.push(`${ctx}: invalid founded_year "${rec.founded_year}"`);
    }
  }
  if (rec.employee_count != null) {
    if (!Number.isInteger(rec.employee_count) || rec.employee_count <= 0) {
      errors.push(`${ctx}: invalid employee_count "${rec.employee_count}"`);
    }
  }
  if (rec.employee_band != null && !VALID_EMPLOYEE_BANDS.has(rec.employee_band)) {
    errors.push(
      `${ctx}: invalid employee_band "${rec.employee_band}" (expected one of ${[...VALID_EMPLOYEE_BANDS].join(', ')}; note en-dash "–")`,
    );
  }
  if (rec.valuation != null && typeof rec.valuation !== 'string') {
    errors.push(`${ctx}: valuation must be a string or null`);
  }
  if (rec.work_policy != null && !VALID_WORK_POLICIES.has(rec.work_policy)) {
    errors.push(`${ctx}: invalid work_policy "${rec.work_policy}" (expected one of ${[...VALID_WORK_POLICIES].join(', ')})`);
  }
  if (rec.core_focus != null) {
    if (!Array.isArray(rec.core_focus) || rec.core_focus.some(t => typeof t !== 'string' || !t.trim())) {
      errors.push(`${ctx}: core_focus must be an array of non-empty strings`);
    } else if (rec.core_focus.length < 2 || rec.core_focus.length > 3) {
      warnings.push(`${ctx}: core_focus has ${rec.core_focus.length} tags (recommended 2-3)`);
    }
  }
  if (rec.description != null && (typeof rec.description !== 'string' || !rec.description.trim())) {
    errors.push(`${ctx}: description must be a non-empty string`);
  }
  if (rec.funding_summary != null && typeof rec.funding_summary !== 'string') {
    errors.push(`${ctx}: funding_summary must be a string or null`);
  }

  if (!Array.isArray(rec.offices) || rec.offices.length === 0) {
    errors.push(`${ctx}: offices must be a non-empty array`);
    return;
  }

  let hqCount = 0;
  for (let i = 0; i < rec.offices.length; i++) {
    const o = rec.offices[i];
    const oCtx = `${ctx}.offices[${i}]`;
    if (!o || typeof o !== 'object') {
      errors.push(`${oCtx}: office must be an object`);
      continue;
    }
    if (typeof o.city !== 'string' || !o.city.trim()) {
      errors.push(`${oCtx}: city must be a non-empty string`);
    }
    if (typeof o.country !== 'string' || !o.country.trim()) {
      errors.push(`${oCtx}: country must be a non-empty string`);
    } else {
      const normalized = UNNORMALIZED_COUNTRIES.get(o.country.trim().toLowerCase());
      if (normalized) {
        errors.push(`${oCtx}: country "${o.country}" should be normalized to "${normalized}"`);
      }
    }
    if (o.region != null && !VALID_METRO_REGIONS.has(o.region)) {
      errors.push(`${oCtx}: invalid region metro slug "${o.region}"`);
    }
    if (!VALID_MACRO_REGIONS.has(o.macro_region)) {
      errors.push(
        `${oCtx}: invalid macro_region "${o.macro_region}" (expected one of ${[...VALID_MACRO_REGIONS].join(', ')})`,
      );
    }
    if (typeof o.lat !== 'number' || !Number.isFinite(o.lat) || o.lat < -90 || o.lat > 90) {
      errors.push(`${oCtx}: invalid lat "${o.lat}"`);
    }
    if (typeof o.lng !== 'number' || !Number.isFinite(o.lng) || o.lng < -180 || o.lng > 180) {
      errors.push(`${oCtx}: invalid lng "${o.lng}"`);
    }
    if (typeof o.is_hq !== 'boolean') {
      errors.push(`${oCtx}: is_hq must be a boolean`);
    } else if (o.is_hq) {
      hqCount++;
    }
  }

  if (hqCount !== 1) {
    errors.push(`${ctx}: expected exactly 1 HQ office, found ${hqCount}`);
  }
}

async function main() {
  const cwd = process.cwd();
  loadEnvLocal(cwd);
  const { dryRun, onlyMissing, dir } = parseArgs(process.argv.slice(2));
  const backfillDir = path.resolve(cwd, dir);

  if (!fs.existsSync(backfillDir)) {
    console.error(`Backfill directory not found: ${backfillDir}`);
    process.exit(1);
  }

  const batchFiles = fs
    .readdirSync(backfillDir)
    .filter(f => /^batch-.*\.json$/i.test(f))
    .sort();

  if (batchFiles.length === 0) {
    console.error(`No batch-*.json files found in ${backfillDir}`);
    process.exit(1);
  }

  const errors = [];
  const warnings = [];
  const seenIds = new Map();
  const records = [];

  for (const file of batchFiles) {
    const fullPath = path.join(backfillDir, file);
    let parsed;
    try {
      const rawJson = fs.readFileSync(fullPath, 'utf8').replace(/^\uFEFF/, '');
      parsed = JSON.parse(rawJson);
    } catch (err) {
      errors.push(`${file}: invalid JSON (${err.message})`);
      continue;
    }
    if (!Array.isArray(parsed)) {
      errors.push(`${file}: root value must be a JSON array`);
      continue;
    }
    for (let i = 0; i < parsed.length; i++) {
      const rec = parsed[i];
      validateRecord(rec, file, i, errors, warnings);
      if (rec?.id) {
        if (seenIds.has(rec.id)) {
          errors.push(`${file}[${i}]: duplicate company id "${rec.id}" (already seen in ${seenIds.get(rec.id)})`);
        } else {
          seenIds.set(rec.id, file);
          records.push(rec);
        }
      }
    }
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  let supabase = null;

  let existingPopulated = new Set();
  if (url && key) {
    supabase = createClient(url, key, { auth: { persistSession: false } });
    const { data: dbCompanies, error: dbErr } = await supabase.from('companies').select('id, stage');
    if (dbErr) {
      errors.push(`Supabase coverage query failed: ${dbErr.message}`);
    } else {
      const dbIds = new Set((dbCompanies ?? []).map(c => c.id));
      existingPopulated = new Set((dbCompanies ?? []).filter(c => c.stage != null).map(c => c.id));
      const missingInBatch = [...dbIds].filter(id => !seenIds.has(id)).sort();
      const unknownInBatch = [...seenIds.keys()].filter(id => !dbIds.has(id)).sort();

      console.log(`Coverage: ${seenIds.size}/${dbIds.size} companies present in ${batchFiles.length} batch file(s).`);
      if (missingInBatch.length > 0) {
        warnings.push(
          `Missing ${missingInBatch.length} DB companies in backfill: ${missingInBatch.slice(0, 15).join(', ')}${missingInBatch.length > 15 ? ' ...' : ''}`,
        );
      }
      if (unknownInBatch.length > 0) {
        errors.push(
          `Unknown ${unknownInBatch.length} company IDs not in DB: ${unknownInBatch.slice(0, 15).join(', ')}${unknownInBatch.length > 15 ? ' ...' : ''}`,
        );
      }
    }
  } else if (dryRun) {
    warnings.push('NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY not set — skipped DB coverage check.');
  } else {
    console.error('Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in environment / .env.local');
    process.exit(1);
  }

  if (warnings.length > 0) {
    console.warn(`\nWarnings (${warnings.length}):`);
    for (const w of warnings) console.warn(`  ⚠ ${w}`);
  }

  if (errors.length > 0) {
    console.error(`\nValidation errors (${errors.length}):`);
    for (const e of errors.slice(0, 50)) console.error(`  ✗ ${e}`);
    if (errors.length > 50) console.error(`  ... and ${errors.length - 50} more`);
    process.exit(1);
  }

  console.log(`\nValidation passed: ${records.length} companies across ${batchFiles.length} batch file(s).`);

  if (dryRun) {
    console.log('(dry-run) No database writes performed.');
    return;
  }

  async function withRetry(label, fn, attempts = 5) {
    let lastErr;
    for (let i = 1; i <= attempts; i++) {
      const { error } = await fn();
      if (!error) return;
      lastErr = error;
      if (i < attempts) {
        await new Promise(r => setTimeout(r, 2000 * i));
      }
    }
    throw new Error(`${label}: ${lastErr.message}`);
  }

  let updatedCompanies = 0;
  let syncedOffices = 0;

  const targetRecords = onlyMissing ? records.filter(r => !existingPopulated.has(r.id)) : records;
  if (onlyMissing) {
    console.log(`--only-missing: ${targetRecords.length} remaining companies to backfill.`);
  }

  for (const rec of targetRecords) {
    await withRetry(`Failed updating company ${rec.id}`, () =>
      supabase
        .from('companies')
        .update({
          stage: rec.stage ?? null,
          hq_city: rec.hq_city ?? null,
          founded_year: rec.founded_year ?? null,
          employee_count: rec.employee_count ?? null,
          employee_band: rec.employee_band ?? null,
          valuation: rec.valuation ?? null,
          work_policy: rec.work_policy ?? null,
          core_focus: rec.core_focus ?? null,
          description: rec.description ?? null,
          funding_summary: rec.funding_summary ?? null,
        })
        .eq('id', rec.id),
    );
    updatedCompanies++;

    // Idempotent office sync: replace offices for this company cleanly.
    await withRetry(`Failed clearing offices for ${rec.id}`, () =>
      supabase.from('company_offices').delete().eq('company_id', rec.id),
    );

    const officeRows = rec.offices.map(o => ({
      company_id: rec.id,
      city: o.city.trim(),
      country: o.country.trim(),
      region: o.region ?? null,
      macro_region: o.macro_region,
      lat: o.lat,
      lng: o.lng,
      is_hq: o.is_hq,
    }));

    await withRetry(`Failed inserting offices for ${rec.id}`, () =>
      supabase.from('company_offices').insert(officeRows),
    );
    syncedOffices += officeRows.length;
  }

  console.log(`Backfill complete: updated ${updatedCompanies} companies and synced ${syncedOffices} offices.`);
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
