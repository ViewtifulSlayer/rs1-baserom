import { boolFlag } from '../lib/io.mjs';
import { loadModules, loadPresets, loadTiers, resolvePreset, validateModules } from '../lib/modules.mjs';
import { heading, kv, ok, printJson, warn } from '../lib/report.mjs';

export function runModules(flags = {}) {
  const json = boolFlag(flags, 'json');
  const modules = loadModules();
  const tiers = loadTiers();
  const presets = loadPresets();
  const validation = validateModules(modules, tiers, presets);

  let plan = null;
  if (flags.preset) {
    try {
      plan = resolvePreset(String(flags.preset), modules, presets);
    } catch (error) {
      if (!json) warn(error.message);
      return { ok: false, errors: [error.message] };
    }
  }

  if (json) {
    printJson({
      ok: validation.errors.length === 0,
      errors: validation.errors,
      warnings: validation.warnings,
      tiers: tiers.tiers,
      modules,
      plan
    });
    return { ok: validation.errors.length === 0, errors: validation.errors, modules, plan };
  }

  heading('Module contracts');
  for (const module of modules.sort((a, b) => a.tier - b.tier || a.id.localeCompare(b.id))) {
    kv(module.id, `T${module.tier} ${module.releaseLabel} | ${module.status} | patches=${module.patches?.length ?? 0} | provides=${module.provides?.length ?? 0}`);
  }

  if (plan) {
    heading(`Preset: ${plan.label} (${plan.preset})`);
    kv('Modules', plan.modules.map((module) => module.id).join(', ') || '(none)');
    kv('Patches', plan.patchCount);
    for (const entry of plan.autoAdded) kv('Auto-added', `${entry.id} (${entry.reason})`);
    for (const warning of plan.warnings) warn(warning);
  }

  for (const warning of validation.warnings) warn(warning);
  if (validation.errors.length) {
    for (const error of validation.errors) warn(error);
  } else {
    ok(`${modules.length} module contracts valid, ${Object.keys(presets.presets).length} presets valid.`);
  }
  return { ok: validation.errors.length === 0, errors: validation.errors, modules, plan };
}
