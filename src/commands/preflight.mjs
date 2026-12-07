import { join } from 'node:path';
import { boolFlag } from '../lib/io.mjs';
import { writeJson, PATHS } from '../lib/io.mjs';
import { loadTarget, romSummary, validateKnownIdentity, validateTarget } from '../lib/rom.mjs';
import { blocked, heading, info, kv, ok, printJson, rule, warn } from '../lib/report.mjs';

const KiB = 1024;

export function runPreflight(targets, flags = {}) {
  const json = boolFlag(flags, 'json');
  const silent = boolFlag(flags, 'silent');
  const results = [];
  let okAll = true;
  let anyBlocked = false;

  for (const target of targets) {
    if (!json) heading(`Preflight: ${target.toUpperCase()}`);

    let loaded;
    try {
      loaded = loadTarget(target, flags);
    } catch (error) {
      if (error.code !== 'ROM_MISSING') throw error;
      anyBlocked = true;
      results.push({ target, status: 'blocked', error: error.message, details: error.details });
      if (!json) {
        blocked(error.message);
        kv('Expected default', error.details.expectedDefault);
        kv('Environment var', error.details.envVar);
        kv('Accepted size range', `${error.details.sizeRange[0]} - ${error.details.sizeRange[1]} bytes`);
        info('Place the ROM at the path above or pass --rom=<path>. No ROM is downloaded by this project.');
      }
      continue;
    }

    const validation = validateTarget(loaded);
    const identity = validateKnownIdentity(loaded);
    validation.errors.push(...identity.errors);
    validation.ok = validation.errors.length === 0;
    if (!validation.ok) okAll = false;
    const summary = romSummary(loaded);
    results.push({ target, status: validation.ok ? 'ok' : 'failed', summary, validation });
    writeJson(join(PATHS.artifacts, `preflight-${target}.json`), {
      schemaVersion: 1,
      generatedAt: new Date().toISOString(),
      summary,
      validation
    });

    if (!json) {
      kv('Path', loaded.path);
      kv('Identity', identity.ok ? (loaded.config.rom.identityStatus ?? 'unverified') : 'mismatch');
      kv('Size', `${loaded.size} bytes (${(loaded.size / KiB).toFixed(0)} KiB)${loaded.copierHeader ? `, stripped ${loaded.copierHeaderBytes}-byte copier header` : ', no copier header'}`);
      kv('SHA-256', loaded.sha256);
      kv('CRC32', loaded.crc32);
      kv('Header', `${loaded.header.mode} at ${loaded.header.offsetHex}`);
      kv('Title', `"${loaded.header.title}"`);
      kv('Map mode', `${loaded.header.mapModeHex} (${loaded.header.mode})`);
      kv('ROM type', loaded.header.romTypeHex);
      kv('ROM size code', `${loaded.header.romSizeCodeHex} (${loaded.header.romSizeBytes ? `${(loaded.header.romSizeBytes / KiB).toFixed(0)} KiB declared` : 'unknown'})`);
      kv('SRAM', `${loaded.header.sramSizeCodeHex} (${loaded.header.sramSizeBytes} bytes)`);
      kv('Country / version', `${loaded.header.countryCode} / ${loaded.header.version}`);
      const checksumStatus = loaded.header.checksumValid
        ? `(valid${loaded.header.checksumVariant ? `, ${loaded.header.checksumVariant}` : ''})`
        : '(mismatch)';
      kv('Checksum', `0x${loaded.header.checksum.toString(16).toUpperCase().padStart(4, '0')} ${checksumStatus}`);
      kv('Reset vector', `0x${loaded.header.vectors.emulation.reset.toString(16).toUpperCase().padStart(4, '0')}`);
      kv('NMI / IRQ', `0x${loaded.header.vectors.native.nmi.toString(16).toUpperCase().padStart(4, '0')} / 0x${loaded.header.vectors.native.irq.toString(16).toUpperCase().padStart(4, '0')}`);
      if (loaded.detected.length > 1) {
        kv('Candidates', loaded.detected.map((candidate) => `${candidate.mode}:${candidate.offsetHex} score=${candidate.score}`).join(', '));
      }
      rule();
      for (const warning of validation.warnings) warn(warning);
      for (const error of validation.errors) warn(error);
      if (validation.ok) ok(`${target.toUpperCase()} identity checks passed.`);
      else warn(`${target.toUpperCase()} identity checks failed.`);
    }
  }

  if (json && !silent) printJson({ ok: okAll, blocked: anyBlocked, results });
  return { ok: okAll, blocked: anyBlocked, results };
}
