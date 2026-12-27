import { join } from 'node:path';
import { listFiles, parseNumber, PATHS, readJson } from './io.mjs';

const TIER_LABELS = {
  2: 'Bugfix',
  3: 'QoL',
  4: 'Restoration',
  5: 'Expansion'
};

export const ALL_TARGETS = ['jp', 'en'];

export function targetsOf(entry) {
  return Array.isArray(entry?.targets) ? entry.targets : [...ALL_TARGETS];
}

export function presetTargets(presets, name) {
  return targetsOf(presets.presets?.[name]);
}

export function loadModules() {
  const files = listFiles(PATHS.modules).filter((path) => path.endsWith('module.json'));
  return files.map((path) => {
    const data = readJson(path);
    return { ...data, path };
  });
}

export function loadTiers() {
  return readJson(join(PATHS.dbCommon, 'tiers.json'));
}

export function loadPresets() {
  return readJson(join(PATHS.dbCommon, 'presets.json'));
}

function parseRange(value) {
  const text = String(value).trim();
  const match = text.match(/^(0x[0-9a-f]+|\d+)\s*[-:]\s*(0x[0-9a-f]+|\d+)$/i);
  if (match) {
    const start = parseNumber(match[1]);
    const end = parseNumber(match[2]);
    return { start, end: Math.max(start, end) };
  }
  const point = parseNumber(text);
  return { start: point, end: point };
}

function rangesOverlap(a, b) {
  return a.start < b.end && b.start < a.end;
}

function detectCycle(modulesById) {
  const state = new Map();
  const stack = [];
  const cycles = [];

  function visit(id) {
    if (state.get(id) === 'done') return;
    if (state.get(id) === 'visiting') {
      const start = stack.indexOf(id);
      cycles.push([...stack.slice(start), id].join(' -> '));
      return;
    }
    state.set(id, 'visiting');
    stack.push(id);
    for (const dependency of modulesById.get(id)?.requires ?? []) {
      if (modulesById.has(dependency)) visit(dependency);
    }
    stack.pop();
    state.set(id, 'done');
  }

  for (const id of modulesById.keys()) visit(id);
  return cycles;
}

export function validateModules(modules, tiers, presets) {
  const errors = [];
  const warnings = [];
  const byId = new Map();
  const provideOwners = new Map();
  const patchIds = new Map();

  for (const module of modules) {
    if (byId.has(module.id)) errors.push(`Duplicate module id "${module.id}".`);
    byId.set(module.id, module);

    if (module.targets !== undefined) {
      if (!Array.isArray(module.targets) || module.targets.length === 0) {
        errors.push(`Module "${module.id}" targets must be a non-empty array.`);
      } else {
        for (const target of module.targets) {
          if (!ALL_TARGETS.includes(target)) errors.push(`Module "${module.id}" has unknown target "${target}".`);
        }
      }
    }

    if (!Number.isInteger(module.tier) || module.tier < 2 || module.tier > 5) {
      errors.push(`Module "${module.id}" has invalid tier ${module.tier}.`);
    } else if (module.releaseLabel !== TIER_LABELS[module.tier]) {
      errors.push(`Module "${module.id}" is tier ${module.tier} but labeled "${module.releaseLabel}".`);
    }
    for (const field of ['requires', 'recommends', 'provides', 'conflicts']) {
      if (!Array.isArray(module[field])) errors.push(`Module "${module.id}" is missing array field ${field}.`);
    }
    for (const key of ['rom', 'ram', 'flags', 'text']) {
      if (!Array.isArray(module.owns?.[key])) errors.push(`Module "${module.id}" owns.${key} must be an array.`);
    }
    if (!module.summary || module.summary.length < 10) errors.push(`Module "${module.id}" needs a summary.`);

    for (const provided of module.provides ?? []) {
      if (provideOwners.has(provided)) {
        errors.push(`Provide id "${provided}" is claimed by both "${provideOwners.get(provided)}" and "${module.id}".`);
      } else {
        provideOwners.set(provided, module.id);
      }
    }

    for (const patch of module.patches ?? []) {
      if (!patch.id) errors.push(`Module "${module.id}" has a patch without an id.`);
      if (patchIds.has(patch.id)) errors.push(`Patch id "${patch.id}" is duplicated.`);
      patchIds.set(patch.id, module.id);
      if (!['write', 'fill'].includes(patch.op)) errors.push(`Patch "${patch.id}" has unsupported op "${patch.op}".`);
      if (!/^0x[0-9a-f]+$/i.test(patch.offset ?? '')) errors.push(`Patch "${patch.id}" has an invalid offset.`);
      if (patch.op === 'write') {
        if (!/^([0-9a-f]{2})+$/i.test(patch.bytes ?? '')) errors.push(`Patch "${patch.id}" bytes must be whole hex bytes.`);
      }
      if (patch.op === 'fill') {
        if (!Number.isInteger(patch.length) || patch.length <= 0) errors.push(`Patch "${patch.id}" fill needs a positive length.`);
        if (!/^[0-9a-f]{2}$/i.test(patch.value ?? '')) errors.push(`Patch "${patch.id}" fill needs a one-byte value.`);
      }
    }
  }

  for (const module of modules) {
    for (const dependency of module.requires ?? []) {
      if (!byId.has(dependency)) errors.push(`Module "${module.id}" requires unknown module "${dependency}".`);
      if (dependency === module.id) errors.push(`Module "${module.id}" requires itself.`);
    }
    for (const conflict of module.conflicts ?? []) {
      if (!byId.has(conflict)) errors.push(`Module "${module.id}" conflicts with unknown module "${conflict}".`);
    }
  }

  const cycles = detectCycle(byId);
  for (const cycle of cycles) errors.push(`Requirement cycle: ${cycle}.`);

  const ids = [...byId.keys()];
  for (let i = 0; i < ids.length; i += 1) {
    for (let j = i + 1; j < ids.length; j += 1) {
      const a = byId.get(ids[i]);
      const b = byId.get(ids[j]);
      for (const category of ['rom', 'ram']) {
        const aRanges = (a.owns?.[category] ?? []).map(parseRange);
        const bRanges = (b.owns?.[category] ?? []).map(parseRange);
        for (const ar of aRanges) {
          for (const br of bRanges) {
            if (rangesOverlap(ar, br)) {
              errors.push(`Ownership overlap (${category}) between "${a.id}" and "${b.id}".`);
            }
          }
        }
      }
      for (const category of ['flags', 'text']) {
        const shared = (a.owns?.[category] ?? []).filter((value) => (b.owns?.[category] ?? []).includes(value));
        for (const value of shared) {
          errors.push(`Ownership overlap (${category}) for "${value}" between "${a.id}" and "${b.id}".`);
        }
      }
    }
  }

  const tierIds = new Set((tiers.tiers ?? []).map((tier) => tier.id));
  for (const module of modules) {
    if (!tierIds.has(module.tier)) warnings.push(`Module "${module.id}" targets tier ${module.tier}, which is not defined.`);
  }

  for (const [name, preset] of Object.entries(presets.presets ?? {})) {
    if (preset.targets !== undefined) {
      if (!Array.isArray(preset.targets) || preset.targets.length === 0) {
        errors.push(`Preset "${name}" targets must be a non-empty array.`);
      } else {
        for (const target of preset.targets) {
          if (!ALL_TARGETS.includes(target)) errors.push(`Preset "${name}" has unknown target "${target}".`);
        }
      }
    }
    const allowedTargets = targetsOf(preset);
    for (const moduleId of preset.modules ?? []) {
      if (!byId.has(moduleId)) {
        errors.push(`Preset "${name}" references unknown module "${moduleId}".`);
        continue;
      }
      const moduleTargets = targetsOf(byId.get(moduleId));
      const missing = moduleTargets.filter((target) => !allowedTargets.includes(target));
      if (missing.length) {
        errors.push(`Preset "${name}" targets ${allowedTargets.join('/')} but includes "${moduleId}" which requires ${moduleTargets.join('/')}; declare compatible preset targets.`);
      }
    }
    for (const tier of preset.tiers ?? []) {
      if (!tierIds.has(tier)) errors.push(`Preset "${name}" references unknown tier ${tier}.`);
    }
  }

  return { errors, warnings, byId };
}

export function resolvePreset(name, modules, presets, options = {}) {
  const preset = presets.presets?.[name];
  if (!preset) {
    const error = new Error(`Unknown preset "${name}". Available: ${Object.keys(presets.presets ?? {}).join(', ')}`);
    error.code = 'PRESET_UNKNOWN';
    throw error;
  }

  const requestedTarget = options.target;
  if (requestedTarget !== undefined && !targetsOf(preset).includes(requestedTarget)) {
    const error = new Error(
      `Preset "${name}" targets ${targetsOf(preset).join('/')} only; requested target ${requestedTarget}.`
    );
    error.code = 'PRESET_TARGET_UNSUPPORTED';
    throw error;
  }

  const byId = new Map(modules.map((module) => [module.id, module]));
  const selected = new Set();
  const autoAdded = [];
  const warnings = [];

  function add(id, reason) {
    if (selected.has(id)) return;
    if (!byId.has(id)) {
      throw new Error(`Preset "${name}" needs unknown module "${id}".`);
    }
    selected.add(id);
    if (reason) autoAdded.push({ id, reason });
    for (const dependency of byId.get(id).requires ?? []) add(dependency, `required by ${id}`);
  }

  for (const id of preset.modules ?? []) add(id, null);

  for (const module of modules) {
    if (selected.has(module.id)) {
      for (const conflict of module.conflicts ?? []) {
        if (selected.has(conflict)) {
          throw new Error(`Preset "${name}" selects "${module.id}" and "${conflict}", which conflict.`);
        }
      }
    }
  }

  const ordered = [];
  const visited = new Set();
  function visit(id) {
    if (visited.has(id)) return;
    visited.add(id);
    const module = byId.get(id);
    for (const dependency of module.requires ?? []) visit(dependency);
    ordered.push(module);
  }
  for (const id of selected) visit(id);

  for (const module of ordered) {
    for (const recommendation of module.recommends ?? []) {
      if (!selected.has(recommendation)) {
        warnings.push(`"${module.id}" recommends "${recommendation}", which is not selected.`);
      }
    }
  }

  const patchCount = ordered.reduce((total, module) => total + (module.patches?.length ?? 0), 0);
  const mappingDebt = ordered.flatMap((module) => (module.mappingDebt ?? []).map((item) => ({ module: module.id, item })));

  return {
    preset: name,
    label: preset.label,
    description: preset.description,
    tiers: preset.tiers,
    targets: targetsOf(preset),
    modules: ordered.map((module) => ({
      id: module.id,
      tier: module.tier,
      releaseLabel: module.releaseLabel,
      status: module.status,
      targets: targetsOf(module),
      patchCount: module.patches?.length ?? 0,
      patches: module.patches ?? []
    })),
    autoAdded,
    warnings,
    patchCount,
    mappingDebt,
    ready: options.requirePatches ? patchCount > 0 : true
  };
}
