import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { crc32Hex, exists, hex, parseNumber, ROOT, sha256, targetDir, readJson } from './io.mjs';

const HEADER_CANDIDATES = [
  { mode: 'LoROM', offset: 0x7FC0 },
  { mode: 'HiROM', offset: 0xFFC0 }
];

const PRINTABLE = /^[\x20-\x7E]*$/;

function ascii(data, offset, length) {
  let out = '';
  for (let i = 0; i < length; i += 1) {
    const byte = data[offset + i] ?? 0;
    out += byte >= 0x20 && byte <= 0x7E ? String.fromCharCode(byte) : ' ';
  }
  return out;
}

function u16le(data, offset) {
  return (data[offset] ?? 0) | ((data[offset + 1] ?? 0) << 8);
}

export function checksumSums(data, headerOffset) {
  const zeroStart = headerOffset + 0x1C;
  let sumZeroed = 0;
  let sumFF = 0;
  let sumAsIs = 0;
  for (let i = 0; i < data.length; i += 1) {
    const byte = data[i];
    const inChecksumFields = i >= zeroStart && i < zeroStart + 4;
    sumZeroed += inChecksumFields ? 0 : byte;
    sumFF += inChecksumFields ? 0xFF : byte;
    sumAsIs += byte;
  }
  return { sumZeroed: sumZeroed & 0xFFFF, sumFF: sumFF & 0xFFFF, sumAsIs: sumAsIs & 0xFFFF };
}

export function parseHeaderAt(data, offset, mode) {
  const title = ascii(data, offset, 21).replace(/\s+$/, '');
  const mapMode = data[offset + 0x15] ?? 0;
  const romType = data[offset + 0x16] ?? 0;
  const romSizeCode = data[offset + 0x17] ?? 0;
  const sramSizeCode = data[offset + 0x18] ?? 0;
  const countryCode = data[offset + 0x19] ?? 0;
  const licenseCode = data[offset + 0x1A] ?? 0;
  const version = data[offset + 0x1B] ?? 0;
  const checksumComplement = u16le(data, offset + 0x1C);
  const checksum = u16le(data, offset + 0x1E);

  const vectors = {
    native: {
      cop: u16le(data, offset + 0x24),
      brk: u16le(data, offset + 0x26),
      abort: u16le(data, offset + 0x28),
      nmi: u16le(data, offset + 0x2A),
      irq: u16le(data, offset + 0x2E)
    },
    emulation: {
      cop: u16le(data, offset + 0x34),
      abort: u16le(data, offset + 0x38),
      nmi: u16le(data, offset + 0x3A),
      reset: u16le(data, offset + 0x3C),
      irqBrk: u16le(data, offset + 0x3E)
    }
  };

  const { sumZeroed, sumFF, sumAsIs } = checksumSums(data, offset);
  let checksumVariant = null;
  if (checksum === sumZeroed) checksumVariant = 'zeroed';
  else if (checksum === sumFF) checksumVariant = 'ff';
  // Romancing SaGa's JP releases checksum the full file, including these fields.
  else if (checksum === sumAsIs) checksumVariant = 'full-file';
  const checksumValid = checksumVariant !== null;
  const complementValid = ((checksum ^ 0xFFFF) & 0xFFFF) === checksumComplement;

  return {
    mode,
    offset,
    offsetHex: hex(offset),
    title,
    titleHex: Buffer.from(title, 'ascii').toString('hex').toUpperCase(),
    mapMode,
    mapModeHex: hex(mapMode, 2),
    romType,
    romTypeHex: hex(romType, 2),
    romSizeCode,
    romSizeCodeHex: hex(romSizeCode, 2),
    romSizeBytes: romSizeCode > 0 ? (1 << romSizeCode) * 1024 : null,
    sramSizeCode,
    sramSizeCodeHex: hex(sramSizeCode, 2),
    sramSizeBytes: sramSizeCode > 0 ? (1 << sramSizeCode) * 1024 : 0,
    countryCode,
    licenseCode,
    version,
    checksum,
    checksumComplement,
    checksumValid,
    checksumVariant,
    complementValid,
    checksumSums: { sumZeroed, sumFF, sumAsIs },
    vectors
  };
}

function titleScore(header) {
  if (!PRINTABLE.test(header.title)) return 0;
  const nonSpace = header.title.replaceAll(' ', '').length;
  let score = Math.min(nonSpace, 21);
  if (/ROMANCING/i.test(header.title)) score += 60;
  if (header.checksumValid) score += 30;
  if (header.vectors.emulation.reset >= 0x8000) score += 10;
  if ((header.mapMode & 0x0F) <= 5) score += 5;
  return score;
}

export function detectHeader(data) {
  const candidates = HEADER_CANDIDATES.map((candidate) => {
    const parsed = parseHeaderAt(data, candidate.offset, candidate.mode);
    return { ...parsed, score: titleScore(parsed) };
  });
  candidates.sort((a, b) => b.score - a.score);
  return candidates;
}

export function resolveRomPath(config, flags = {}) {
  const fromFlag = flags.rom;
  const fromEnv = process.env[config.rom.envVar];
  const chosen = fromFlag || fromEnv || config.rom.defaultPath;
  return resolve(ROOT, chosen);
}

export function loadTarget(target, flags = {}) {
  const config = readJson(resolve(targetDir(target), 'config.json'));
  const romPath = resolveRomPath(config, flags);

  if (!exists(romPath)) {
    const error = new Error(`ROM not found for target "${target}": ${romPath}`);
    error.code = 'ROM_MISSING';
    error.details = {
      target,
      path: romPath,
      expectedDefault: config.rom.defaultPath,
      envVar: config.rom.envVar,
      sizeRange: config.rom.sizeRange
    };
    throw error;
  }

  const raw = readFileSync(romPath);
  const hasCopierHeader = raw.length % 0x8000 === 512;
  const data = hasCopierHeader ? raw.subarray(512) : raw;
  const sizeOk = data.length >= config.rom.sizeRange[0] && data.length <= config.rom.sizeRange[1];

  const detected = detectHeader(data);
  const expectedOffset = parseNumber(config.mapping.headerOffset);
  const header = parseHeaderAt(data, expectedOffset, config.mapping.mode);
  const best = detected[0];

  return {
    target,
    label: config.label,
    path: romPath,
    config,
    rawSize: raw.length,
    size: data.length,
    sizeHex: hex(data.length),
    copierHeader: hasCopierHeader,
    copierHeaderBytes: hasCopierHeader ? raw.length - data.length : 0,
    copierHeaderData: hasCopierHeader ? raw.subarray(0, raw.length - data.length) : null,
    data,
    header,
    detected,
    bestCandidate: best,
    sizeOk,
    sha256: sha256(data),
    sha256Raw: sha256(raw),
    crc32: crc32Hex(data),
    crc32Raw: crc32Hex(raw)
  };
}

function softExpectation(name, actual, expected, problems) {
  if (expected === null || expected === undefined) return;
  const actualText = String(actual).toLowerCase();
  const expectedList = Array.isArray(expected) ? expected : [expected];
  const matches = expectedList.some((value) => {
    if (typeof value === 'string' && value.startsWith('0x')) {
      return parseNumber(value) === actual;
    }
    return String(value).toLowerCase() === actualText;
  });
  if (!matches) problems.push(`${name}: expected ${expectedList.join(' or ')}, found ${actual}`);
}

export function validateKnownIdentity(loaded) {
  const errors = [];
  const romConfig = loaded.config?.rom ?? {};
  const knownCrc32 = (romConfig.knownCrc32 ?? []).map((value) => String(value).toUpperCase());
  const knownSha256 = (romConfig.knownSha256 ?? []).map((value) => String(value).toLowerCase());
  const identityStatus = romConfig.identityStatus ?? 'unverified';

  if (identityStatus === 'verified' && (knownCrc32.length === 0 || knownSha256.length === 0)) {
    errors.push('Target identity is marked verified but knownCrc32 and knownSha256 are not both pinned.');
  }
  if (knownCrc32.length > 0 && !knownCrc32.includes(String(loaded.crc32).toUpperCase())) {
    errors.push(`CRC32 ${loaded.crc32} is not pinned for this target (expected ${knownCrc32.join(' or ')}).`);
  }
  if (knownSha256.length > 0 && !knownSha256.includes(String(loaded.sha256).toLowerCase())) {
    errors.push(`SHA-256 ${loaded.sha256} is not pinned for this target (expected ${knownSha256.join(' or ')}).`);
  }

  return { ok: errors.length === 0, errors };
}

export function validateTarget(loaded) {
  const { config, header, data } = loaded;
  const errors = [];
  const warnings = [];
  const expectations = config.headerExpectations ?? {};

  if (!loaded.sizeOk) {
    errors.push(`ROM size ${data.length} is outside the declared range ${config.rom.sizeRange.join('-')}.`);
  }
  if (!/^[\x20-\x7E]*$/.test(header.title)) {
    errors.push('Header title is not printable ASCII; header offset or mapping is likely wrong.');
  }
  if (expectations.titleIncludes && !header.title.toUpperCase().includes(expectations.titleIncludes.toUpperCase())) {
    errors.push(`Header title "${header.title}" does not include "${expectations.titleIncludes}".`);
  }
  if (expectations.titleExact && header.title !== expectations.titleExact) {
    warnings.push(`Header title "${header.title}" differs from the documented "${expectations.titleExact}".`);
  }

  softExpectation('mapMode', header.mapMode, expectations.mapMode, warnings);
  softExpectation('romType', header.romType, expectations.romType, warnings);
  softExpectation('romSizeCode', header.romSizeCode, expectations.romSizeCode, warnings);
  softExpectation('sramSizeCode', header.sramSizeCode, expectations.sramSizeCode, warnings);
  softExpectation('countryCode', header.countryCode, expectations.countryCode, warnings);
  softExpectation('version', header.version, expectations.version, warnings);

  if (!header.checksumValid) {
    warnings.push(`Stored checksum 0x${header.checksum.toString(16).toUpperCase()} does not match the computed sum (zeroed: 0x${header.checksumSums.sumZeroed.toString(16).toUpperCase()}, ff: 0x${header.checksumSums.sumFF.toString(16).toUpperCase()}, full-file: 0x${header.checksumSums.sumAsIs.toString(16).toUpperCase()}).`);
  }
  if (!header.complementValid) {
    warnings.push('Checksum complement does not invert the checksum.');
  }
  if (header.vectors.emulation.reset < 0x8000) {
    warnings.push(`Reset vector ${hex(header.vectors.emulation.reset, 4)} is not in ROM space.`);
  }

  return { ok: errors.length === 0, errors, warnings };
}

export function romSummary(loaded) {
  return {
    target: loaded.target,
    label: loaded.label,
    identityStatus: loaded.config.rom.identityStatus ?? 'unverified',
    path: loaded.path,
    size: loaded.size,
    sizeHex: loaded.sizeHex,
    copierHeader: loaded.copierHeader,
    sha256: loaded.sha256,
    crc32: loaded.crc32,
    header: {
      mode: loaded.header.mode,
      offset: loaded.header.offsetHex,
      title: loaded.header.title,
      mapMode: loaded.header.mapModeHex,
      romType: loaded.header.romTypeHex,
      romSizeCode: loaded.header.romSizeCodeHex,
      sramSizeCode: loaded.header.sramSizeCodeHex,
      sramSizeBytes: loaded.header.sramSizeBytes,
      countryCode: loaded.header.countryCode,
      version: loaded.header.version,
      checksum: loaded.header.checksum,
      checksumComplement: loaded.header.checksumComplement,
      checksumValid: loaded.header.checksumValid,
      checksumVariant: loaded.header.checksumVariant,
      complementValid: loaded.header.complementValid,
      resetVector: loaded.header.vectors.emulation.reset,
      nmiVector: loaded.header.vectors.native.nmi,
      irqVector: loaded.header.vectors.native.irq
    },
    detected: loaded.detected.map((candidate) => ({
      mode: candidate.mode,
      offset: candidate.offsetHex,
      title: candidate.title,
      score: candidate.score,
      checksumValid: candidate.checksumValid
    }))
  };
}
