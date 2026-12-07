import { join } from 'node:path';
import { boolFlag, PATHS, targetDir, writeJson } from '../lib/io.mjs';
import { loadTextMap, verifyTextFamily } from '../lib/text.mjs';
import { loadTarget, validateTarget } from '../lib/rom.mjs';
import { blocked, heading, info, kv, ok, printJson, warn } from '../lib/report.mjs';

function verifyTarget(target, flags) {
  const loaded = loadTarget(target, flags);
  const validation = validateTarget(loaded);
  if (!validation.ok) {
    return {
      target,
      status: 'failed',
      errors: validation.errors
    };
  }

  const text = loadTextMap(target);
  if (!Array.isArray(text.families) || text.families.length === 0) {
    return {
      target,
      status: 'failed',
      errors: [`${target.toUpperCase()} text map has no families to verify.`]
    };
  }

  const families = text.families.map((family) => {
    try {
      const result = verifyTextFamily(loaded.data, family);
      return {
        id: family.id,
        ok: result.ok,
        proof: result.proof,
        errors: result.errors,
        paddingErrorSlots: result.paddingErrorSlots,
        mismatchedSlots: result.mismatchedSlots
      };
    } catch (error) {
      return {
        id: family.id,
        ok: false,
        proof: null,
        errors: [{ error: error.message, code: error.code }]
      };
    }
  });

  const okAll = families.every((family) => family.ok);
  const artifact = {
    schemaVersion: 1,
    target,
    generatedAt: new Date().toISOString(),
    rom: {
      path: loaded.path,
      size: loaded.size,
      sha256: loaded.sha256,
      crc32: loaded.crc32
    },
    text: {
      status: text.status,
      encoding: text.encoding
    },
    families
  };
  const artifactPath = join(PATHS.artifacts, `text-${target}.json`);
  writeJson(artifactPath, artifact);

  let mapPath = null;
  if (boolFlag(flags, 'write')) {
    const updated = {
      ...text,
      status: okAll ? 'located' : 'partial',
      encoding: [...new Set(families.map((family) => family.proof?.codec).filter(Boolean))].join(', ') || text.encoding,
      families: text.families.map((family, index) => {
        const result = families[index];
        return {
          ...family,
          roundTrip: result.ok,
          proof: result.proof
        };
      })
    };
    mapPath = join(targetDir(target), 'text.json');
    writeJson(mapPath, updated);
  }

  return {
    target,
    status: okAll ? 'ok' : 'failed',
    textStatus: text.status,
    encoding: text.encoding,
    families,
    artifactPath,
    mapPath
  };
}

export function runText(subcommand, targets, flags = {}) {
  const json = boolFlag(flags, 'json');
  const silent = boolFlag(flags, 'silent');
  if (subcommand !== 'verify') {
    const error = `Unknown text subcommand "${subcommand}". Use verify.`;
    if (!json) warn(error);
    return { ok: false, blocked: false, errors: [error] };
  }

  const results = [];
  let okAll = true;
  let anyBlocked = false;

  for (const target of targets) {
    if (!json) heading(`Text verify: ${target.toUpperCase()}`);
    let result;
    try {
      result = verifyTarget(target, flags);
    } catch (error) {
      if (error.code !== 'ROM_MISSING') throw error;
      anyBlocked = true;
      results.push({ target, status: 'blocked', error: error.message });
      if (!json) blocked(error.message);
      continue;
    }

    if (result.status !== 'ok') okAll = false;
    results.push(result);

    if (!json) {
      for (const error of result.errors ?? []) warn(error);
      for (const family of result.families ?? []) {
        kv('Family', family.id);
        if (!family.proof) {
          for (const error of family.errors ?? []) warn(error.error ?? error);
          continue;
        }
        const proof = family.proof;
        kv('Range', `${proof.offsetHex}-${proof.endOffsetHex} (${proof.stride} x ${proof.slotCount})`);
        kv('Slots', `${proof.slots.nonEmpty} non-empty, ${proof.slots.empty} empty, ${proof.slots.full} full`);
        kv('Glyphs', Object.entries(proof.glyphs).map(([kind, count]) => `${kind} ${count}`).join(', '));
        kv('Proof', proof.sourceSha256);
        if (proof.match) ok(`${family.id} round-trips byte-identically.`);
        else warn(`${family.id} did not round-trip; see ${result.artifactPath}.`);
      }
      if (result.mapPath) info(`Recorded proofs in ${result.mapPath}.`);
      info(`Artifact: ${result.artifactPath}`);
    }
  }

  if (json && !silent) printJson({ ok: okAll, blocked: anyBlocked, results });
  return { ok: okAll, blocked: anyBlocked, results };
}
