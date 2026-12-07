import { join } from 'node:path';
import { boolFlag, exists, parseNumber, PATHS, readJson, targetDir, writeJson } from '../lib/io.mjs';
import { buildRegions, loadRegionSpec } from '../lib/regions.mjs';
import { loadModules, loadPresets, loadTiers, validateModules } from '../lib/modules.mjs';
import { checkTigerIndex } from '../lib/tigers.mjs';
import { getCodec } from '../lib/text.mjs';
import { heading, info, kv, ok, printJson, warn } from '../lib/report.mjs';

const ROLES = new Set([
  'protagonist',
  'subcharacter',
  'npc-data',
  'empty',
  'unused-data',
  'unused-boss-data',
  'enemy-data',
  'generic-name'
]);

const SOURCE_TYPES = new Set(['sfc-rom', 'wsc', 'jp-patch', 'en-patch', 'remake', 'research', 'handoff-claim', 'design']);
const CATEGORIES = new Set(['bugfix', 'qol', 'restoration', 'expansion', 'randomizer', 'platform', 'claim']);
const EVIDENCE = new Set(['confirmed', 'corroborated', 'reported', 'contradicted', 'blocked', 'design']);
const DECISIONS = new Set(['adopt', 'decompose', 'reimplement', 'reject', 'defer', 'reference-only', 'record']);

function checkCharacterSeed(seed) {
  const errors = [];
  const warnings = [];
  if (!Array.isArray(seed.records) || seed.records.length !== 31) {
    errors.push(`Character seed should have 31 records (0x00-0x1E), found ${seed.records?.length ?? 0}.`);
    return { errors, warnings };
  }
  const ids = new Set();
  seed.records.forEach((record, index) => {
    const expected = `0x${index.toString(16).toUpperCase().padStart(2, '0')}`;
    if (record.id !== expected) errors.push(`Character record ${index} has id ${record.id}, expected ${expected}.`);
    if (ids.has(record.id)) errors.push(`Duplicate character id ${record.id}.`);
    ids.add(record.id);
    if (!ROLES.has(record.role)) errors.push(`Character ${record.id} has invalid role "${record.role}".`);
    if (record.role === 'empty' && record.nameEn !== null) warnings.push(`Empty character ${record.id} has a name.`);
    if (record.role !== 'empty' && !record.nameEn) warnings.push(`Character ${record.id} has no English name.`);
    for (const field of ['fatherClass', 'motherClass']) {
      if (record[field] && !seed.classKeys[record[field]]) {
        errors.push(`Character ${record.id} uses unknown class "${record[field]}".`);
      }
    }
    if (record.hp !== undefined && record.hp !== null && !Number.isInteger(record.hp)) {
      errors.push(`Character ${record.id} HP is not an integer.`);
    }
  });
  if (!Array.isArray(seed.genericNames) || seed.genericNames.length !== 6) {
    errors.push('Expected six generic name entries.');
  }
  for (const generic of seed.genericNames ?? []) {
    if (generic.id !== null) errors.push(`Generic name "${generic.nameEn}" should not have an ID until the table dump.`);
  }
  for (const required of ['0x12', '0x13']) {
    const record = seed.records.find((candidate) => candidate.id === required);
    if (!record || record.role !== 'npc-data') errors.push(`Character ${required} should be an npc-data record.`);
  }
  return { errors, warnings };
}

function checkTextMap(text, size, target) {
  const errors = [];
  const warnings = [];
  const families = Array.isArray(text.families) ? text.families : [];
  const ids = new Set();
  const ranges = [];

  if (!['unlocated', 'partial', 'located'].includes(text.status)) {
    errors.push(`${target.toUpperCase()} text map has invalid status "${text.status}".`);
  }
  if (!Array.isArray(text.families)) {
    errors.push(`${target.toUpperCase()} text map families must be an array.`);
  }

  for (const family of families) {
    const label = family.id ?? '(unnamed)';
    for (const field of ['id', 'kind', 'codec', 'offset', 'stride', 'slotCount', 'terminator']) {
      if (!(field in family)) errors.push(`${target.toUpperCase()} text family ${label} is missing ${field}.`);
    }
    if (family.id) {
      if (ids.has(family.id)) errors.push(`${target.toUpperCase()} duplicate text family id "${family.id}".`);
      ids.add(family.id);
    }

    const codec = getCodec(family.codec);
    if (!codec) {
      errors.push(`${target.toUpperCase()} text family ${label} uses unknown codec "${family.codec}".`);
      continue;
    }

    const { offset, stride, slotCount } = family;
    if (!Number.isInteger(offset) || offset < 0) {
      errors.push(`${target.toUpperCase()} text family ${label} has invalid offset.`);
    }
    if (!Number.isInteger(stride) || stride < 1) {
      errors.push(`${target.toUpperCase()} text family ${label} has invalid stride.`);
    }
    if (!Number.isInteger(slotCount) || slotCount < 1) {
      errors.push(`${target.toUpperCase()} text family ${label} has invalid slotCount.`);
    }
    if (Number.isInteger(offset) && Number.isInteger(stride) && Number.isInteger(slotCount)) {
      const end = offset + stride * slotCount;
      if (end > size) {
        errors.push(`${target.toUpperCase()} text family ${label} ends at 0x${end.toString(16).toUpperCase()}, past the ROM.`);
      }
      if (end > offset) ranges.push({ id: family.id ?? label, start: offset, end });
    }

    let terminator = null;
    try {
      terminator = parseNumber(String(family.terminator), 'terminator');
    } catch {
      terminator = null;
    }
    if (terminator !== codec.terminator) {
      errors.push(`${target.toUpperCase()} text family ${label} terminator does not match codec ${codec.id}.`);
    }

    if (family.roundTrip === true) {
      if (!family.proof) {
        errors.push(`${target.toUpperCase()} text family ${label} is roundTrip: true but has no proof.`);
      } else {
        const source = family.proof.sourceSha256;
        const encoded = family.proof.encodedSha256;
        if (!/^[0-9a-f]{64}$/i.test(source ?? '')) {
          errors.push(`${target.toUpperCase()} text family ${label} proof.sourceSha256 is not a SHA-256.`);
        }
        if (!/^[0-9a-f]{64}$/i.test(encoded ?? '')) {
          errors.push(`${target.toUpperCase()} text family ${label} proof.encodedSha256 is not a SHA-256.`);
        }
        if (source !== encoded) {
          errors.push(`${target.toUpperCase()} text family ${label} proof source and encoded hashes differ.`);
        }
        if (family.proof.match !== true) {
          errors.push(`${target.toUpperCase()} text family ${label} proof.match is not true.`);
        }
        if (family.proof.codec !== family.codec) {
          errors.push(`${target.toUpperCase()} text family ${label} proof codec does not match.`);
        }
        if (family.proof.slotCount !== family.slotCount) {
          errors.push(`${target.toUpperCase()} text family ${label} proof slotCount does not match.`);
        }
      }
    }
  }

  ranges.sort((a, b) => a.start - b.start || a.end - b.end);
  for (let i = 1; i < ranges.length; i += 1) {
    if (ranges[i].start < ranges[i - 1].end) {
      errors.push(`${target.toUpperCase()} text families "${ranges[i - 1].id}" and "${ranges[i].id}" overlap.`);
    }
  }

  const verified = families.some((family) => (
    family.roundTrip === true
    && family.proof
    && family.proof.match === true
    && family.proof.sourceSha256
    && family.proof.sourceSha256 === family.proof.encodedSha256
  ));
  if (text.status === 'located' && !verified) {
    errors.push(`${target.toUpperCase()} text map is located but no family has roundTrip: true with matching source/encoded hashes.`);
  }
  if (text.status !== 'located') {
    warnings.push(`${target.toUpperCase()} text-family map is ${text.status}.`);
  }

  return { errors, warnings, families: families.length, verified };
}

function checkInventory(inventory) {
  const errors = [];
  const warnings = [];
  const ids = new Set();
  const counts = { byStatus: {}, byTier: {}, byDecision: {} };
  if (!Array.isArray(inventory.entries)) {
    return { errors: ['Inventory entries must be an array.'], warnings, counts };
  }
  for (const entry of inventory.entries) {
    if (!entry.id) errors.push('Inventory entry without an id.');
    if (ids.has(entry.id)) errors.push(`Duplicate inventory id "${entry.id}".`);
    ids.add(entry.id);
    if (!SOURCE_TYPES.has(entry.sourceType)) errors.push(`Inventory "${entry.id}" has invalid sourceType.`);
    if (!CATEGORIES.has(entry.category)) errors.push(`Inventory "${entry.id}" has invalid category.`);
    if (!EVIDENCE.has(entry.evidenceStatus)) errors.push(`Inventory "${entry.id}" has invalid evidenceStatus.`);
    if (!DECISIONS.has(entry.decision)) errors.push(`Inventory "${entry.id}" has invalid decision.`);
    if (entry.tier !== null && (!Number.isInteger(entry.tier) || entry.tier < 1 || entry.tier > 5)) {
      errors.push(`Inventory "${entry.id}" has invalid tier.`);
    }
    if (!Array.isArray(entry.refs) || entry.refs.length === 0) {
      errors.push(`Inventory "${entry.id}" needs at least one reference.`);
    }
    if (!entry.summary || entry.summary.length < 20) errors.push(`Inventory "${entry.id}" needs a substantive summary.`);
    if (entry.evidenceStatus === 'contradicted' && entry.decision === 'adopt') {
      errors.push(`Inventory "${entry.id}" is contradicted but marked adopt.`);
    }
    counts.byStatus[entry.evidenceStatus] = (counts.byStatus[entry.evidenceStatus] ?? 0) + 1;
    counts.byTier[String(entry.tier)] = (counts.byTier[String(entry.tier)] ?? 0) + 1;
    counts.byDecision[entry.decision] = (counts.byDecision[entry.decision] ?? 0) + 1;
  }
  if (inventory.entries.length < 20) warnings.push('Inventory is smaller than expected.');
  return { errors, warnings, counts };
}

export function runCheck(flags = {}) {
  const json = boolFlag(flags, 'json');
  const silent = boolFlag(flags, 'silent');
  const errors = [];
  const warnings = [];
  const sections = {};

  const modules = loadModules();
  const tiers = loadTiers();
  const presets = loadPresets();
  const moduleValidation = validateModules(modules, tiers, presets);
  errors.push(...moduleValidation.errors);
  warnings.push(...moduleValidation.warnings);
  sections.modules = { count: modules.length, errors: moduleValidation.errors.length };

  const seed = readJson(join(PATHS.dbCommon, 'characters', 'seed.json'));
  const seedCheck = checkCharacterSeed(seed);
  errors.push(...seedCheck.errors);
  warnings.push(...seedCheck.warnings);
  sections.characters = { records: seed.records.length, errors: seedCheck.errors.length };

  const inventory = readJson(join(PATHS.references, 'patches', 'inventory.json'));
  const inventoryCheck = checkInventory(inventory);
  errors.push(...inventoryCheck.errors);
  warnings.push(...inventoryCheck.warnings);
  sections.inventory = { entries: inventory.entries.length, counts: inventoryCheck.counts };

  for (const target of ['jp', 'en']) {
    const config = readJson(join(targetDir(target), 'config.json'));
    const spec = loadRegionSpec(target);
    const size = config.rom.expectedSize ?? config.rom.sizeRange[0];
    const maxSize = config.rom.sizeRange?.[1] ?? size;
    try {
      const regions = buildRegions(size, spec);
      const hasHeader = regions.some((region) => region.kind === 'header');
      const hasVectors = regions.some((region) => region.kind === 'vectors');
      if (!hasHeader) errors.push(`${target.toUpperCase()} region map has no header region.`);
      if (!hasVectors) errors.push(`${target.toUpperCase()} region map has no vector region.`);
      sections[`regions_${target}`] = { size, regions: regions.length, valid: true };
    } catch (error) {
      errors.push(`${target.toUpperCase()} region map: ${error.message}`);
      sections[`regions_${target}`] = { size, valid: false };
    }

    const locator = readJson(join(targetDir(target), 'character-locator.json'));
    const text = readJson(join(targetDir(target), 'text.json'));
    if (!['unlocated', 'candidate', 'confirmed'].includes(locator.status)) {
      errors.push(`${target.toUpperCase()} character locator has invalid status "${locator.status}".`);
    }
    if (locator.status === 'confirmed') {
      for (const field of ['tableOffset', 'stride', 'hpOffset', 'slotCount']) {
        if (!Number.isInteger(locator[field]) || locator[field] < 0) {
          errors.push(`${target.toUpperCase()} confirmed character locator has invalid ${field}.`);
        }
      }
      if (!Array.isArray(locator.confirmedBy) || locator.confirmedBy.length === 0) {
        errors.push(`${target.toUpperCase()} confirmed character locator needs confirmedBy evidence.`);
      }
    }
    const textCheck = checkTextMap(text, maxSize, target);
    errors.push(...textCheck.errors);
    warnings.push(...textCheck.warnings);
    sections[`text_${target}`] = {
      status: text.status,
      families: textCheck.families,
      verified: textCheck.verified,
      errors: textCheck.errors.length
    };
    if (locator.status !== 'confirmed') warnings.push(`${target.toUpperCase()} character table is ${locator.status}.`);
  }

  const tigerPath = join(PATHS.references, 'tigers', 'index.json');
  if (!exists(tigerPath)) {
    errors.push('Tiger manifest is missing. Run: npm run index:tigers');
    sections.tigers = { present: false };
  } else {
    const index = readJson(tigerPath);
    const tigerCheck = checkTigerIndex(index);
    errors.push(...tigerCheck.errors);
    warnings.push(...tigerCheck.warnings);
    sections.tigers = { pageCount: index.pageCount, dataPageCount: index.dataPageCount, deepExtractCount: index.deepExtractCount, complete: index.complete, rights: Boolean(index.rights) };
  }

  for (const fatedFile of ['behavior-inventory.json', 'address-evidence.json']) {
    const path = join(PATHS.references, 'fated', fatedFile);
    if (!exists(path)) errors.push(`Missing Fated reference: ${fatedFile}`);
    else readJson(path);
  }

  const leadsPath = join(PATHS.references, 'offsets', 'leads.json');
  if (!exists(leadsPath)) {
    errors.push('Missing offset leads file: references/offsets/leads.json');
    sections.leads = { present: false };
  } else {
    const leads = readJson(leadsPath);
    const leadIds = new Set();
    for (const lead of leads.entries ?? []) {
      if (!lead.id) errors.push('Offset lead without an id.');
      if (leadIds.has(lead.id)) errors.push(`Duplicate offset lead id "${lead.id}".`);
      leadIds.add(lead.id);
      if (!lead.claim || lead.claim.length < 20) errors.push(`Offset lead "${lead.id}" needs a substantive claim.`);
      if (!lead.source) errors.push(`Offset lead "${lead.id}" needs a source.`);
      if (!EVIDENCE.has(lead.evidenceStatus)) errors.push(`Offset lead "${lead.id}" has an invalid evidence status.`);
      if (lead.range) {
        const start = parseNumber(lead.range.start, `${lead.id}.start`);
        const end = parseNumber(lead.range.end, `${lead.id}.end`);
        if (end <= start) errors.push(`Offset lead "${lead.id}" has an invalid range.`);
        if (lead.range.size !== end - start + 1) errors.push(`Offset lead "${lead.id}" range size is inconsistent.`);
      }
    }
    if (leads.status !== 'unverified-against-rom') {
      warnings.push(`Offset leads are marked "${leads.status}"; confirm each one before promoting it to a region.`);
    }
    sections.leads = { entries: leads.entries?.length ?? 0 };
  }

  const result = {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    ok: errors.length === 0,
    errors,
    warnings,
    sections
  };
  writeJson(join(PATHS.artifacts, 'check.json'), result);

  if (json) {
    if (!silent) printJson(result);
    return { ok: result.ok, errors, warnings, sections };
  }

  heading('Project check');
  kv('Modules', `${sections.modules.count} (${sections.modules.errors} contract errors)`);
  kv('Character seed', `${sections.characters.records} records`);
  kv('Patch inventory', `${sections.inventory.entries} entries`);
  kv('Offset leads', sections.leads?.present === false ? 'missing' : `${sections.leads.entries} reported leads`);
  kv('Tiger manifest', sections.tigers.present === false ? 'missing' : `${sections.tigers.pageCount} pages, ${sections.tigers.dataPageCount} data, ${sections.tigers.deepExtractCount} capture candidates`);
  for (const target of ['jp', 'en']) {
    const section = sections[`regions_${target}`];
    kv(`${target.toUpperCase()} region map`, section.valid ? `${section.regions} regions over ${section.size} bytes` : 'invalid');
  }
  for (const warning of warnings) warn(warning);
  for (const error of errors) warn(error);
  if (result.ok) ok('Project data is internally consistent.');
  else info('Fix the errors above; warnings are expected while the ROM map is unmapped.');
  return { ok: result.ok, errors, warnings, sections };
}
