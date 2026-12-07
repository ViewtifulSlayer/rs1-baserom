import { hex, parseNumber, readJson, targetDir } from './io.mjs';

const BANK_SIZE = 0x8000;

export function loadRegionSpec(target) {
  return readJson(`${targetDir(target)}/regions.json`);
}

function bankName(index) {
  return `bank_${index.toString(16).toUpperCase().padStart(2, '0')}`;
}

function normalizeDeclared(spec, size) {
  const errors = [];
  const seen = new Set();
  const declared = [];

  for (const raw of spec.regions ?? []) {
    let valid = true;
    for (const field of ['id', 'kind', 'start', 'end', 'status']) {
      if (!(field in raw)) {
        errors.push(`Region "${raw.id ?? '(unnamed)'}" is missing ${field}.`);
        valid = false;
      }
    }
    if (!valid) continue;
    if (seen.has(raw.id)) errors.push(`Duplicate region id "${raw.id}".`);
    seen.add(raw.id);

    const start = parseNumber(raw.start, `${raw.id}.start`);
    const end = parseNumber(raw.end, `${raw.id}.end`);
    if (start < 0 || end <= start) errors.push(`Region "${raw.id}" has an invalid range.`);
    if (end > size) errors.push(`Region "${raw.id}" ends past the ROM (${hex(end)} > ${hex(size)}).`);
    declared.push({ ...raw, start, end });
  }

  declared.sort((a, b) => a.start - b.start || a.end - b.end);
  for (let i = 1; i < declared.length; i += 1) {
    if (declared[i].start < declared[i - 1].end) {
      errors.push(`Regions "${declared[i - 1].id}" and "${declared[i].id}" overlap.`);
    }
  }
  return { declared, errors };
}

export function buildRegions(size, spec) {
  const { declared, errors } = normalizeDeclared(spec, size);
  if (errors.length) {
    const error = new Error(`Region map for "${spec.target}" is invalid:\n- ${errors.join('\n- ')}`);
    error.code = 'REGION_INVALID';
    throw error;
  }

  const cuts = new Set([0, size]);
  for (let offset = BANK_SIZE; offset < size; offset += BANK_SIZE) cuts.add(offset);
  for (const region of declared) {
    cuts.add(region.start);
    cuts.add(region.end);
  }
  const points = [...cuts].sort((a, b) => a - b);

  const atoms = [];
  for (let i = 0; i < points.length - 1; i += 1) {
    const start = points[i];
    const end = points[i + 1];
    if (start === end) continue;
    const owner = declared.find((region) => start >= region.start && end <= region.end);
    atoms.push({ start, end, owner: owner ?? null });
  }

  const merged = [];
  for (const atom of atoms) {
    const previous = merged[merged.length - 1];
    const sameOwner = previous && (
      (atom.owner && previous.owner && atom.owner.id === previous.owner.id)
      || (!atom.owner && !previous.owner && Math.floor(atom.start / BANK_SIZE) === Math.floor(previous.start / BANK_SIZE))
    );
    if (sameOwner && previous.end === atom.start) {
      previous.end = atom.end;
    } else {
      merged.push({ ...atom });
    }
  }

  const perBankCount = new Map();
  const regions = merged.map((piece) => {
    if (piece.owner) {
      return {
        id: piece.owner.id,
        kind: piece.owner.kind,
        start: piece.start,
        end: piece.end,
        status: piece.owner.status,
        tier: piece.owner.tier ?? 1,
        note: piece.owner.note ?? '',
        evidence: piece.owner.evidence ?? []
      };
    }
    const bank = Math.floor(piece.start / BANK_SIZE);
    const count = (perBankCount.get(bank) ?? 0) + 1;
    perBankCount.set(bank, count);
    const id = count === 1 ? bankName(bank) : `${bankName(bank)}_${count}`;
    const isTail = piece.end === size && size % BANK_SIZE !== 0 && piece.start === bank * BANK_SIZE;
    return {
      id,
      kind: isTail ? 'tail' : 'unmapped',
      start: piece.start,
      end: piece.end,
      status: 'unmapped',
      tier: 1,
      note: isTail ? 'Short final bank; size remainder is explicit.' : 'Unmapped bank. Add a sourced region to split it.',
      evidence: []
    };
  });

  const coverageErrors = validateRegions(regions, size);
  if (coverageErrors.length) {
    const error = new Error(`Generated region map does not cover the ROM cleanly:\n- ${coverageErrors.join('\n- ')}`);
    error.code = 'REGION_COVERAGE';
    throw error;
  }

  return regions;
}

export function validateRegions(regions, size) {
  const errors = [];
  let cursor = 0;
  for (const region of regions) {
    if (region.start !== cursor) {
      errors.push(`${region.id} starts at ${hex(region.start)} but the previous region ended at ${hex(cursor)}.`);
    }
    if (region.end <= region.start) errors.push(`${region.id} has an empty range.`);
    cursor = region.end;
  }
  if (cursor !== size) errors.push(`Coverage ends at ${hex(cursor)}, ROM size is ${hex(size)}.`);
  return errors;
}

export function regionStats(regions, size) {
  const byStatus = {};
  const byKind = {};
  let mappedBytes = 0;
  for (const region of regions) {
    const length = region.end - region.start;
    byStatus[region.status] = (byStatus[region.status] ?? 0) + length;
    byKind[region.kind] = (byKind[region.kind] ?? 0) + length;
    if (region.status === 'mapped') mappedBytes += length;
  }
  return {
    size,
    regionCount: regions.length,
    mappedBytes,
    mappedPercent: size === 0 ? 0 : Number(((mappedBytes / size) * 100).toFixed(2)),
    byStatus,
    byKind
  };
}

export function findRegion(regions, offset) {
  return regions.find((region) => offset >= region.start && offset < region.end) ?? null;
}
