import { join } from 'node:path';
import { boolFlag, exists, PATHS, readJson, targetDir, writeJson } from '../lib/io.mjs';
import { runPreflight } from './preflight.mjs';
import { runExtract } from './extract.mjs';
import { runRebuild } from './rebuild.mjs';
import { runVerify } from './verify.mjs';
import { runCharacters } from './characters.mjs';
import { runCheck } from './check.mjs';
import { blocked, fail, heading, kv, ok, printJson, warn } from '../lib/report.mjs';

function textGate(target) {
  const path = join(targetDir(target), 'text.json');
  if (!exists(path)) return { ok: false, detail: `missing ${path}` };
  const text = readJson(path);
  const families = (text.families ?? []).filter((entry) => (
    entry.roundTrip === true
    && entry.proof
    && entry.proof.match === true
    && entry.proof.sourceSha256
    && entry.proof.sourceSha256 === entry.proof.encodedSha256
  ));
  if (text.status !== 'located') return { ok: false, detail: `status is ${text.status}` };
  if (families.length === 0) return { ok: false, detail: 'no family with roundTrip: true and matching source/encoded hashes' };
  const labels = families.map((entry) => `${entry.id ?? 'family'} (${entry.slotCount ?? '?'} slots at ${entry.offsetHex ?? '?'})`);
  return {
    ok: true,
    detail: `${families.length} families round-trip byte-identically: ${labels.join('; ')}`
  };
}

function characterGate(target, result) {
  if (!result || result.status !== 'ok') return { ok: false, detail: result?.error ?? 'dump did not run' };
  const table = result.table;
  if (!table || table.offset === null || table.stride === null) {
    return { ok: false, detail: 'table offset or stride is null' };
  }
  if (table.confidence < 0.9) {
    return { ok: false, detail: `confidence ${table.confidence} is below 0.9` };
  }
  if (!table.confirmedBy || table.confirmedBy.length === 0) {
    return { ok: false, detail: 'no confirmation record in the locator' };
  }
  return { ok: true, detail: `${table.offsetHex}, stride ${table.stride}, confidence ${table.confidence}` };
}

export function runGate(name, flags = {}) {
  const json = boolFlag(flags, 'json');
  if (name !== 'tier1') {
    const error = `Only the Tier 1 gate is implemented. "${name}" is defined in the runbook.`;
    if (!json) warn(error);
    return { ok: false, blocked: false, errors: [error] };
  }

  const steps = [];
  const add = (id, status, detail) => steps.push({ id, status, detail });
  const nested = { ...flags, json: true, silent: true };

  const preflight = runPreflight(['jp', 'en'], nested);
  add('preflight-jp', preflight.results?.[0]?.status ?? 'failed', preflight.results?.[0]?.status ?? 'no result');
  add('preflight-en', preflight.results?.[1]?.status ?? 'failed', preflight.results?.[1]?.status ?? 'no result');

  if (preflight.blocked) {
    add('extract', 'skipped', 'ROM missing');
    add('rebuild', 'skipped', 'ROM missing');
    add('verify', 'skipped', 'ROM missing');
    add('characters', 'skipped', 'ROM missing');
    add('text', 'skipped', 'ROM missing');
    add('tigers', 'skipped', 'ROM missing');
    add('inventory', 'skipped', 'ROM missing');
  } else {
    const extract = runExtract(['jp', 'en'], nested);
    add('extract', extract.ok ? 'ok' : 'failed', extract.ok ? 'both targets extracted' : 'extraction failed');

    const rebuild = runRebuild(['jp', 'en'], nested);
    const rebuildOk = rebuild.results?.every((result) => result.status === 'ok' && result.byteIdentical);
    add('rebuild', rebuildOk ? 'ok' : 'failed', rebuildOk ? 'both targets byte-identical' : 'rebuild drifted or failed');

    const verify = runVerify(['jp', 'en'], nested);
    add('verify', verify.ok ? 'ok' : 'failed', verify.ok ? 'region and output hashes match' : 'verification failed');

    const jpChars = runCharacters('dump', ['jp'], nested);
    const enChars = runCharacters('dump', ['en'], nested);
    const jpGate = characterGate('jp', jpChars.results?.[0]);
    const enGate = characterGate('en', enChars.results?.[0]);
    add('characters-jp', jpGate.ok ? 'ok' : 'failed', jpGate.detail);
    add('characters-en', enGate.ok ? 'ok' : 'failed', enGate.detail);

    const jpText = textGate('jp');
    const enText = textGate('en');
    add('text-jp', jpText.ok ? 'ok' : 'failed', jpText.detail);
    add('text-en', enText.ok ? 'ok' : 'failed', enText.detail);

    const check = runCheck(nested);
    add('tigers', check.sections?.tigers?.complete ? 'ok' : 'failed', check.sections?.tigers?.complete ? '98 pages indexed' : 'index incomplete');
    add('inventory', check.sections?.inventory?.entries >= 20 ? 'ok' : 'failed', `${check.sections?.inventory?.entries ?? 0} entries`);
    add('project-check', check.ok ? 'ok' : 'failed', check.ok ? 'data consistent' : `${check.errors.length} errors`);
  }

  const failed = steps.filter((step) => step.status === 'failed');
  const skipped = steps.filter((step) => step.status === 'skipped');
  const report = {
    schemaVersion: 1,
    gate: 'tier1',
    generatedAt: new Date().toISOString(),
    status: preflight.blocked ? 'blocked' : failed.length ? 'failed' : 'passed',
    steps
  };
  writeJson(join(PATHS.artifacts, 'gate-tier1.json'), report);

  if (json) {
    printJson(report);
  } else {
    heading('Tier 1 gate');
    for (const step of steps) {
      const label = step.status === 'ok' ? 'OK' : step.status === 'failed' ? 'FAIL' : step.status === 'blocked' ? 'BLOCKED' : 'SKIP';
      kv(step.id, `${label}  ${step.detail}`);
    }
    if (preflight.blocked) blocked('ROM inputs are missing; the gate cannot run.');
    else if (failed.length) fail(`${failed.length} gate criteria failed.`);
    else if (skipped.length) warn(`${skipped.length} criteria were skipped.`);
    else ok('Tier 1 gate passed.');
  }

  return { ok: report.status === 'passed', blocked: report.status === 'blocked', report };
}
