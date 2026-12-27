import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  ensureDir,
  hex,
  parseNumber,
  readJson,
  sha256,
  writeJson
} from './io.mjs';
import { regionStats, validateRegions } from './regions.mjs';
import { targetsOf } from './modules.mjs';

export function serializeRegions(regions) {
  return regions.map((region) => ({
    id: region.id,
    kind: region.kind,
    start: hex(region.start),
    end: hex(region.end),
    size: region.end - region.start,
    status: region.status,
    tier: region.tier,
    note: region.note,
    evidence: region.evidence
  }));
}

export function extractTo(loaded, regions, outDir) {
  ensureDir(outDir);
  ensureDir(join(outDir, 'regions'));

  const manifestRegions = [];
  for (const region of regions) {
    const bytes = loaded.data.subarray(region.start, region.end);
    const file = `regions/${region.id}.bin`;
    writeFileSync(join(outDir, file), bytes);
    manifestRegions.push({
      id: region.id,
      kind: region.kind,
      start: region.start,
      end: region.end,
      size: bytes.length,
      sha256: sha256(bytes),
      file
    });
  }

  const manifest = {
    schemaVersion: 1,
    target: loaded.target,
    label: loaded.label,
    generatedAt: new Date().toISOString(),
    source: {
      path: loaded.path,
      size: loaded.size,
      sha256: loaded.sha256,
      crc32: loaded.crc32,
      copierHeader: loaded.copierHeader,
      copierHeaderBytesHex: loaded.copierHeaderData ? loaded.copierHeaderData.toString('hex').toUpperCase() : null
    },
    header: {
      mode: loaded.header.mode,
      offset: loaded.header.offsetHex,
      title: loaded.header.title,
      mapMode: loaded.header.mapModeHex,
      romSizeCode: loaded.header.romSizeCodeHex,
      sramSizeCode: loaded.header.sramSizeCodeHex,
      countryCode: loaded.header.countryCode,
      version: loaded.header.version,
      checksum: loaded.header.checksum,
      checksumValid: loaded.header.checksumValid,
      checksumVariant: loaded.header.checksumVariant
    },
    regions: manifestRegions
  };

  writeJson(join(outDir, 'rom.json'), manifest);
  writeJson(join(outDir, 'regions.json'), {
    schemaVersion: 1,
    target: loaded.target,
    size: loaded.size,
    sizeHex: hex(loaded.size),
    regions: serializeRegions(regions)
  });
  writeJson(join(outDir, 'coverage.json'), regionStats(regions, loaded.size));

  return manifest;
}

export function readManifest(extractedDir) {
  return readJson(join(extractedDir, 'rom.json'));
}

export function rebuildFrom(extractedDir, outPath, options = {}) {
  const manifest = readManifest(extractedDir);
  const errors = [];
  const pieces = [];
  let cursor = 0;

  for (const region of manifest.regions) {
    if (region.start !== cursor) {
      errors.push(`${region.id} starts at ${hex(region.start)} but previous data ended at ${hex(cursor)}.`);
    }
    const bytes = readFileSync(join(extractedDir, region.file));
    if (bytes.length !== region.size) {
      errors.push(`${region.id} is ${bytes.length} bytes on disk, expected ${region.size}.`);
    }
    const digest = sha256(bytes);
    if (digest !== region.sha256) {
      errors.push(`${region.id} hash changed: ${digest} != ${region.sha256}.`);
    }
    pieces.push(bytes);
    cursor = region.end;
  }

  if (cursor !== manifest.source.size) {
    errors.push(`Rebuilt length would be ${cursor}, expected ${manifest.source.size}.`);
  }
  if (errors.length) {
    const error = new Error(`Extraction is incomplete or modified:\n- ${errors.join('\n- ')}`);
    error.code = 'EXTRACT_INVALID';
    throw error;
  }

  const body = Buffer.concat(pieces);
  const digest = sha256(body);
  if (digest !== manifest.source.sha256) {
    const error = new Error(`Rebuild hash mismatch: ${digest} != ${manifest.source.sha256}. Refusing to write.`);
    error.code = 'REBUILD_DRIFT';
    throw error;
  }

  let output = body;
  if (options.withCopierHeader) {
    const headerHex = manifest.copierHeaderBytesHex ?? '';
    if (!/^([0-9a-f]{2}){512}$/i.test(headerHex)) {
      const error = new Error('Copier header was requested but the extraction did not record its 512 bytes.');
      error.code = 'COPIER_HEADER_MISSING';
      throw error;
    }
    output = Buffer.concat([Buffer.from(headerHex, 'hex'), body]);
  }

  ensureDir(join(outPath, '..'));
  writeFileSync(outPath, output);

  return {
    target: manifest.target,
    outPath,
    size: output.length,
    sha256: sha256(output),
    sourceSha256: manifest.source.sha256,
    byteIdentical: sha256(body) === manifest.source.sha256,
    copierHeader: Boolean(options.withCopierHeader),
    regionCount: manifest.regions.length
  };
}

export function verifyExtraction(extractedDir) {
  const manifest = readManifest(extractedDir);
  const results = [];
  let ok = true;
  for (const region of manifest.regions) {
    const bytes = readFileSync(join(extractedDir, region.file));
    const digest = sha256(bytes);
    const pass = digest === region.sha256 && bytes.length === region.size;
    if (!pass) ok = false;
    results.push({ id: region.id, size: bytes.length, ok: pass });
  }
  return { target: manifest.target, ok, regions: results, sourceSha256: manifest.source.sha256 };
}

export function applyPatches(buffer, plan, options = {}) {
  const target = typeof options === 'string' ? options : options?.target;
  if (target !== undefined && !['jp', 'en'].includes(target)) {
    throw new Error(`Invalid patch target "${target}". Use jp or en.`);
  }
  const output = Buffer.from(buffer);
  const changes = [];
  const claimed = [];

  for (const module of plan.modules) {
    if (target !== undefined && !targetsOf(module).includes(target)) {
      const error = new Error(`Module "${module.id}" targets ${targetsOf(module).join('/')} only; cannot apply to ${target}.`);
      error.code = 'MODULE_TARGET_UNSUPPORTED';
      throw error;
    }
    for (const patch of module.patches ?? []) {
      const offset = parseNumber(patch.offset);
      const length = patch.op === 'fill' ? patch.length : patch.bytes.length / 2;
      const end = offset + length;
      if (offset < 0 || end > output.length) {
        throw new Error(`Patch "${patch.id}" targets ${hex(offset)}-${hex(end)}, outside the ROM.`);
      }
      for (const range of claimed) {
        if (offset < range.end && range.start < end) {
          throw new Error(`Patch "${patch.id}" overlaps patch "${range.id}".`);
        }
      }
      claimed.push({ id: patch.id, start: offset, end });
      if (patch.op === 'write') {
        const bytes = Buffer.from(patch.bytes, 'hex');
        bytes.copy(output, offset);
      } else {
        output.fill(Number.parseInt(patch.value, 16), offset, end);
      }
      changes.push({ module: module.id, patch: patch.id, start: offset, end, length });
    }
  }

  return { buffer: output, changes };
}

export function buildPlan(plan, target, presetName) {
  return {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    target,
    preset: presetName,
    label: plan.label,
    description: plan.description,
    tiers: plan.tiers,
    targets: plan.targets ?? [target],
    modules: plan.modules,
    autoAdded: plan.autoAdded,
    warnings: plan.warnings,
    patchCount: plan.patchCount,
    mappingDebt: plan.mappingDebt,
    implementedModules: plan.modules.filter((module) => module.patchCount > 0).map((module) => module.id)
  };
}
