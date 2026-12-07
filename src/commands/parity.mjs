import { join } from 'node:path';
import { boolFlag, exists, parseNumber, PATHS, readJson, targetDir, writeJson } from '../lib/io.mjs';
import { loadRegionSpec } from '../lib/regions.mjs';
import { heading, info, kv, ok, printJson, warn } from '../lib/report.mjs';

function readOptional(path) {
  return exists(path) ? readJson(path) : null;
}

export function runParity(flags = {}) {
  const json = boolFlag(flags, 'json');
  const jpSpec = loadRegionSpec('jp');
  const enSpec = loadRegionSpec('en');
  const jpConfig = readJson(join(targetDir('jp'), 'config.json'));
  const enConfig = readJson(join(targetDir('en'), 'config.json'));
  const jpChars = readJson(join(targetDir('jp'), 'character-locator.json'));
  const enChars = readJson(join(targetDir('en'), 'character-locator.json'));
  const jpText = readJson(join(targetDir('jp'), 'text.json'));
  const enText = readJson(join(targetDir('en'), 'text.json'));

  const warnings = [];
  const errors = [];
  const declared = (spec) => (spec.regions ?? []).filter((region) => !['unmapped', 'tail'].includes(region.kind));
  const jpRegions = declared(jpSpec);
  const enRegions = declared(enSpec);

  const jpIds = new Set(jpRegions.map((region) => region.id));
  const enIds = new Set(enRegions.map((region) => region.id));

  for (const region of jpRegions) {
    const match = enRegions.find((candidate) => candidate.id === region.id);
    if (!match) {
      warnings.push(`Region "${region.id}" exists in JP but not EN.`);
      continue;
    }
    if (match.kind !== region.kind) {
      warnings.push(`Region "${region.id}" is ${region.kind} in JP but ${match.kind} in EN.`);
    }
    const sameStart = parseNumber(match.start) === parseNumber(region.start);
    const sameEnd = parseNumber(match.end) === parseNumber(region.end);
    if (!sameStart || !sameEnd) {
      warnings.push(`Region "${region.id}" boundaries differ (JP ${region.start}-${region.end}, EN ${match.start}-${match.end}).`);
    }
  }
  for (const region of enRegions) {
    if (!jpIds.has(region.id)) warnings.push(`Region "${region.id}" exists in EN but not JP.`);
  }

  if (jpConfig.mapping.mode !== enConfig.mapping.mode) {
    errors.push(`Mapping mode differs: JP ${jpConfig.mapping.mode}, EN ${enConfig.mapping.mode}.`);
  }

  const jpLoaded = readOptional(join(PATHS.artifacts, 'preflight-jp.json'));
  const enLoaded = readOptional(join(PATHS.artifacts, 'preflight-en.json'));
  if (jpLoaded?.summary?.sha256 && enLoaded?.summary?.sha256 && jpLoaded.summary.sha256 === enLoaded.summary.sha256) {
    errors.push('JP and EN resolve to the same ROM hash. The targets must be different files.');
  }

  const result = {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    mapping: {
      jp: jpConfig.mapping,
      en: enConfig.mapping
    },
    declaredRegions: {
      jp: jpRegions.map((region) => ({ id: region.id, kind: region.kind, start: region.start, end: region.end })),
      en: enRegions.map((region) => ({ id: region.id, kind: region.kind, start: region.start, end: region.end })),
      shared: [...jpIds].filter((id) => enIds.has(id)),
      jpOnly: [...jpIds].filter((id) => !enIds.has(id)),
      enOnly: [...enIds].filter((id) => !jpIds.has(id))
    },
    characters: {
      jp: jpChars.status,
      en: enChars.status,
      comparable: jpChars.status === 'confirmed' && enChars.status === 'confirmed'
    },
    text: {
      jp: jpText.status,
      en: enText.status,
      comparable: jpText.status === 'located' && enText.status === 'located'
    },
    roms: {
      jp: jpLoaded?.summary ?? null,
      en: enLoaded?.summary ?? null
    },
    warnings,
    errors
  };

  writeJson(join(PATHS.artifacts, 'parity.json'), result);

  if (json) {
    printJson(result);
  } else {
    heading('JP / EN parity');
    kv('Mapping', `${jpConfig.mapping.mode} vs ${enConfig.mapping.mode}`);
    kv('Shared declared regions', result.declaredRegions.shared.join(', ') || '(none)');
    kv('JP-only', result.declaredRegions.jpOnly.join(', ') || '(none)');
    kv('EN-only', result.declaredRegions.enOnly.join(', ') || '(none)');
    kv('Character locator', `JP ${jpChars.status}, EN ${enChars.status}`);
    kv('Text map', `JP ${jpText.status}, EN ${enText.status}`);
    if (!result.characters.comparable || !result.text.comparable) {
      info('Table-level parity is not yet comparable; only structural checks ran.');
    }
    for (const warning of warnings) warn(warning);
    for (const error of errors) warn(error);
    if (!errors.length) ok('Structural parity checks completed.');
  }

  return { ok: errors.length === 0, blocked: false, result };
}
