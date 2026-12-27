import { join } from 'node:path';
import { boolFlag, ensureDir, exists, PATHS, readFileSync, sha256, writeFileSync, writeJson } from '../lib/io.mjs';
import { applyPatches, buildPlan, readManifest, rebuildFrom } from '../lib/pipeline.mjs';
import { createIpsPatch } from '../lib/ips.mjs';
import { loadModules, loadPresets, loadTiers, resolvePreset, targetsOf, validateModules } from '../lib/modules.mjs';
import { loadTarget, validateTarget } from '../lib/rom.mjs';
import { blocked, heading, info, kv, ok, printJson, warn } from '../lib/report.mjs';

function ipsPathFor(outputPath) {
  if (/\.(sfc|smc)$/i.test(outputPath)) return outputPath.replace(/\.(sfc|smc)$/i, '.ips');
  return `${outputPath}.ips`;
}

function countChangedBytes(a, b) {
  const length = Math.min(a.length, b.length);
  let changed = 0;
  for (let i = 0; i < length; i += 1) if (a[i] !== b[i]) changed += 1;
  return changed + Math.abs(a.length - b.length);
}

export function runBuild(targets, flags = {}) {
  const json = boolFlag(flags, 'json');
  const dryRun = boolFlag(flags, 'dry-run');
  const writeIps = boolFlag(flags, 'ips');
  const presetName = flags.preset ? String(flags.preset) : 'vanilla';
  const modules = loadModules();
  const tiers = loadTiers();
  const presets = loadPresets();
  const validation = validateModules(modules, tiers, presets);

  if (validation.errors.length) {
    if (json) printJson({ ok: false, errors: validation.errors, warnings: validation.warnings });
    else {
      heading('Module validation failed');
      for (const error of validation.errors) warn(error);
    }
    return { ok: false, blocked: false, errors: validation.errors };
  }

  let plan;
  try {
    plan = resolvePreset(presetName, modules, presets);
  } catch (error) {
    if (json) printJson({ ok: false, error: error.message });
    else warn(error.message);
    return { ok: false, blocked: false, errors: [error.message] };
  }

  const supportedTargets = targetsOf(presets.presets?.[presetName]);
  const unsupportedTargets = targets.filter((target) => !supportedTargets.includes(target));
  if (unsupportedTargets.length) {
    const message = `Preset "${presetName}" targets ${supportedTargets.join('/')} only; requested ${unsupportedTargets.join('/')}. Use --target=${supportedTargets[0]} for this preset.`;
    if (json) printJson({ ok: false, error: message, preset: presetName, targets: supportedTargets });
    else warn(message);
    return { ok: false, blocked: false, errors: [message] };
  }

  const results = [];
  let okAll = true;
  let anyBlocked = false;

  for (const target of targets) {
    if (!json) heading(`Build: ${target.toUpperCase()} / ${plan.label}`);
    const targetPlan = buildPlan(plan, target, presetName);
    const planPath = join(PATHS.artifacts, 'plans', `${target}-${presetName}.json`);
    writeJson(planPath, targetPlan);

    if (!json) {
      kv('Plan', planPath);
      kv('Modules', plan.modules.map((module) => module.id).join(', ') || '(none)');
      kv('Patches', plan.patchCount);
      kv('Auto-added', plan.autoAdded.length ? plan.autoAdded.map((entry) => `${entry.id} (${entry.reason})`).join(', ') : 'none');
      kv('Mapping debt', `${plan.mappingDebt.length} items`);
      for (const warning of plan.warnings) warn(warning);
      for (const item of plan.mappingDebt.slice(0, 5)) info(`${item.module}: ${item.item}`);
    }

    if (dryRun) {
      results.push({ target, status: 'planned', plan: planPath, patchCount: plan.patchCount });
      if (!json) info('Dry run only. No ROM was read and no ROM was written.');
      continue;
    }

    let loaded;
    try {
      loaded = loadTarget(target, flags);
    } catch (error) {
      if (error.code !== 'ROM_MISSING') throw error;
      anyBlocked = true;
      results.push({ target, status: 'blocked', error: error.message, plan: planPath });
      if (!json) {
        blocked(error.message);
        info('Use --dry-run to inspect the composition without a ROM.');
      }
      continue;
    }

    const romValidation = validateTarget(loaded);
    if (!romValidation.ok) {
      okAll = false;
      results.push({ target, status: 'failed', errors: romValidation.errors, plan: planPath });
      if (!json) for (const error of romValidation.errors) warn(error);
      continue;
    }

    let baseline = loaded.data;
    let baselineSource = 'rom';
    const extractedDir = join(PATHS.extracted, target);
    if (exists(join(extractedDir, 'rom.json'))) {
      const manifest = readManifest(extractedDir);
      if (manifest.source.sha256 === loaded.sha256) {
        const baselinePath = join(PATHS.build, target, `.baseline-${presetName}.sfc`);
        ensureDir(join(baselinePath, '..'));
        const report = rebuildFrom(extractedDir, baselinePath);
        baseline = readFileSync(baselinePath);
        baselineSource = `extraction:${report.sha256}`;
      } else {
        warn('Extraction source hash does not match the current ROM; building from the ROM directly.');
      }
    }

    const patched = applyPatches(baseline, plan, target);
    const outputPath = flags.out
      ? String(flags.out)
      : join(PATHS.build, target, `${target}-${presetName}.sfc`);
    ensureDir(join(outputPath, '..'));
    writeFileSync(outputPath, patched.buffer);

    let patchReport = null;
    if (writeIps) {
      const patchPath = ipsPathFor(outputPath);
      const patch = createIpsPatch(baseline, patched.buffer);
      ensureDir(join(patchPath, '..'));
      writeFileSync(patchPath, patch);
      patchReport = {
        format: 'ips',
        path: patchPath,
        size: patch.length,
        sha256: sha256(patch)
      };
    }

    const changedBytes = countChangedBytes(baseline, patched.buffer);
    const report = {
      schemaVersion: 1,
      generatedAt: new Date().toISOString(),
      target,
      preset: presetName,
      plan: planPath,
      baselineSource,
      baselineSha256: sha256(baseline),
      output: outputPath,
      outputSha256: sha256(patched.buffer),
      size: patched.buffer.length,
      changedBytes,
      patches: patched.changes,
      implementedModules: targetPlan.implementedModules,
      moduleCount: plan.modules.length
    };
    if (patchReport) report.patch = patchReport;
    writeJson(join(PATHS.build, target, `${presetName}.report.json`), report);
    results.push({ target, status: 'ok', ...report });

    if (!json) {
      kv('Baseline', baselineSource);
      kv('Output', outputPath);
      if (patchReport) kv('IPS patch', patchReport.path);
      kv('Changed bytes', changedBytes);
      kv('Implemented modules', targetPlan.implementedModules.join(', ') || 'none');
      if (plan.patchCount === 0) {
        info('No module patches exist yet; the output is the verified vanilla baseline.');
      }
      ok(`${target.toUpperCase()} build written.`);
    }
  }

  if (json) printJson({ ok: okAll, blocked: anyBlocked, preset: presetName, modules: plan.modules, results });
  return { ok: okAll, blocked: anyBlocked, results, plan };
}
