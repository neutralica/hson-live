import { allowsOverride, constructIds, constructs, type Construct, type ConstructDefinition, type Context } from './appearance-constructs.js';
import { legacyDisposition, legacyOrigins } from './appearance-legacy-origins.js';
import { housePalette, readAppearance, resolveStyle, type AppearanceState, type Family, type RoleStyle } from './appearance-model.js';
import { factoryHouse, initialPaletteState, modes, normalizeHex, paletteById,
  resolveConstruct, typography, validateForegrounds, type Mode, type Palette, type PaletteState, type Recipe } from './construct-palette.js';

type ConflictOption = { origin: string; recipe: Recipe };
export type ConversionConflict = {
  key: string; palette: string; construct: Construct; context: Context; mode: Mode; options: ConflictOption[];
};
export type AppearanceConversion = {
  state: PaletteState; conflicts: ConversionConflict[]; disclosures: string[];
};

const contexts = ['base', 'document', 'data'] as const;
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

function setRecipe(palette: Palette, id: Construct, context: Context, mode: Mode, recipe: Recipe): void {
  const row = palette.constructs[id] ??= {};
  const values = row[context] ??= {};
  values[mode] = recipe;
}

function convertRecipe(style: ReturnType<typeof resolveStyle>['style']): Recipe {
  const recipe: Recipe = { color: normalizeHex(style.foreground) ?? 'theme' };
  const flags = style.fontStyle?.split(/\s+/);
  for (const flag of typography) {
    const field = style[flag];
    recipe[flag] = field === 'native' || field === undefined && flags === undefined
      ? 'theme' : field ?? flags?.includes(flag);
  }
  return recipe;
}

function originContext(id: Construct, context: Context, legacyRole: string): Family {
  if (legacyRole.startsWith('event.')) return 'all';
  if (legacyRole.startsWith('schema.declaration')) return 'data';
  if (id === 'declaration.prefix' && legacyRole.startsWith('part.declaration')) return 'document';
  const origin: { preferred: string; family?: Context } = legacyOrigins[id];
  const definition: ConstructDefinition = constructs[id];
  const resolved = origin.family ?? definition.family ?? context;
  return resolved === 'base' ? 'all' : resolved;
}

function customStyle(state: AppearanceState, family: Family, role: string, mode: Mode): boolean {
  const id = state.assignments[family] ?? state.assignments.all;
  const custom = state.palettes.find(palette => palette.id === id)?.roles[role];
  const shipped = id === 'house' ? housePalette.roles[role] : undefined;
  return (custom !== undefined && (!same(custom[mode], shipped?.[mode]) || custom.inherits !== shipped?.inherits))
    || Boolean(state.overrides[family]?.[role] || state.overrides.all?.[role]);
}

function candidates(state: AppearanceState, id: Construct, context: Context, mode: Mode): ConflictOption[] {
  const { preferred, alternates } = legacyOrigins[id];
  return [preferred, ...alternates].filter(role => context === 'base' || !role.startsWith('event.')).map(role => {
    const family = originContext(id, context, role);
    return {
      origin: role + ' · ' + family,
      recipe: convertRecipe(resolveStyle(state, family, role, mode).style),
    };
  });
}

function convertPalette(state: AppearanceState, palette: Palette, conflicts: ConversionConflict[]): void {
  for (const id of constructIds) for (const mode of modes) {
    let baseRecipe: Recipe | undefined;
    for (const context of contexts) {
      if (context !== 'base' && !allowsOverride(id, context)) continue;
      const values = candidates(state, id, context, mode);
      const chosen = values[0];
      if (!chosen) continue;
      if (context === 'base') baseRecipe = chosen.recipe;
      if (context === 'base' || !same(baseRecipe, chosen.recipe)) setRecipe(palette, id, context, mode, chosen.recipe);
      const disagree = values.filter((candidate, index) => {
        const role = candidate.origin.split(' · ')[0]!;
        const selected = legacyOrigins[id].preferred;
        return !same(candidate.recipe, chosen.recipe) && (customStyle(state, originContext(id, context, role), role, mode)
          || index > 0 && typeof selected === 'string' && customStyle(state, originContext(id, context, selected), selected, mode));
      });
      if (disagree.length) conflicts.push({
        key: [palette.id, id, context, mode].join('/'), palette: palette.name, construct: id,
        context, mode, options: [chosen, ...disagree],
      });
    }
  }
}

/** The old calculator is confined to predecessor settings and this one-time proposal. */
export function proposeConversion(input: unknown): AppearanceConversion {
  const legacy = readAppearance(input);
  const state = initialPaletteState(), conflicts: ConversionConflict[] = [], disclosures: string[] = [];
  const convert = (id: string, name: string, source: AppearanceState) => {
    const palette: Palette = { id, name, constructs: {} };
    convertPalette(source, palette, conflicts);
    state.palettes.push(palette);
    return palette;
  };

  for (const palette of legacy.palettes) {
    const isFactory = palette.id === 'house' && same(palette.roles, housePalette.roles)
      && same(palette.blendBackground, housePalette.blendBackground) && palette.name === housePalette.name;
    if (isFactory) continue;
    const isolated: AppearanceState = { palettes: legacy.palettes, assignments: { all: palette.id }, overrides: {} };
    const result = convert(palette.id, palette.name, isolated);
    preservePaletteLinks(isolated, palette.roles, result, conflicts, disclosures);
    recordLegacyPreferences(palette.roles, palette.name, disclosures, palette.id === 'house' ? housePalette.roles : {});
    if (palette.id === 'house') sparsifyHouse(result, conflicts);
  }
  const assignments = Object.values(legacy.assignments);
  const composed = assignments.some(id => id !== legacy.assignments.all)
    || Object.values(legacy.overrides).some(layer => Object.keys(layer).length > 0);
  if (composed) {
    let id = 'converted-active', suffix = 2;
    while (paletteById(state, id)) id = 'converted-active-' + suffix++;
    const composite = convert(id, 'Converted active appearance', legacy);
    preservePaletteLinks(legacy, legacy.overrides.all ?? {}, composite, conflicts, disclosures);
    for (const context of ['document', 'data'] as const) preservePaletteLinks(legacy, legacy.overrides[context] ?? {}, composite, conflicts, disclosures, context);
    state.active = id;
    disclosures.push('The active look becomes one new palette. Later edits to the previous family palettes and shared overrides no longer propagate to it.');
  } else state.active = legacy.assignments.all;
  for (const [family, roles] of Object.entries(legacy.overrides)) recordLegacyPreferences(roles, family + ' overrides', disclosures);
  disclosures.push('Existing values equal to shipped House defaults cannot be distinguished from deliberate pins. Save the original settings for downgrade or to recover these choices.');
  return { state, conflicts, disclosures: [...new Set(disclosures)] };
}

function sparsifyHouse(palette: Palette, conflicts: readonly ConversionConflict[]): void {
  for (const id of constructIds) for (const mode of modes) {
    const entry = palette.constructs[id]?.base?.[mode];
    if (!entry || conflicts.some(conflict => conflict.key === [palette.id, id, 'base', mode].join('/'))) continue;
    const baseline = resolveConstruct(factoryHouse, id, 'base', mode);
    if (entry.color === (baseline.color ?? 'theme')) delete entry.color;
    for (const flag of typography) if (entry[flag] === (baseline.emphasis[flag] ?? 'theme')) delete entry[flag];
  }
}

function preservePaletteLinks(source: AppearanceState, roles: Record<string, RoleStyle>, palette: Palette,
  conflicts: readonly ConversionConflict[], disclosures: string[], context: Context = 'base'): void {
  for (const id of constructIds) {
    if (context !== 'base' && !allowsOverride(id, context)) continue;
    const old = legacyOrigins[id].preferred;
    if (!old) continue;
    const role = roles[old];
    if (!role?.inherits || palette.id === 'house' && role.inherits === housePalette.roles[old]?.inherits) continue;
    const targets: readonly Construct[] = Object.entries(legacyDisposition).find(([name]) => name === role.inherits)?.[1] ?? [];
    const target = targets.length === 1 ? targets[0] : undefined;
    for (const mode of modes) {
      const active = role[mode]?.foreground === undefined && role[mode]?.intensity === undefined;
      const prior = palette.constructs[id]?.[context]?.[mode] ?? {};
      if (target && active && resolveConstruct(palette, id, context, mode).color
        && !conflicts.some(item => item.key.startsWith(palette.id + '/' + id + '/') && item.mode === mode)) {
        const expected = contexts.map(occurrence => resolveConstruct(palette, id, occurrence, mode).color);
        setRecipe(palette, id, context, mode, { ...prior, color: { follow: target } });
        let preserves = false;
        try {
          validateForegrounds(palette);
          preserves = contexts.every((context, index) => resolveConstruct(palette, id, context, mode).color === expected[index]);
        } catch { /* Present the previously known color as a literal. */ }
        if (preserves) continue;
        setRecipe(palette, id, context, mode, prior);
      }
      const previous = resolveStyle(source, originContext(id, context, old), old, mode);
      disclosures.push(palette.name + ' · ' + constructs[id].label + ' · ' + mode + ': saved link to ' + role.inherits
        + (active ? ' becomes ' + (previous.style.foreground ?? 'theme delegation') : ' was masked by a local setting.'));
    }
  }
}

function recordLegacyPreferences(roles: Record<string, RoleStyle>, origin: string, disclosures: string[],
  baseline: Record<string, RoleStyle> = {}): void {
  for (const [id, recipe] of Object.entries(roles)) {
    if (same(recipe, baseline[id])) continue;
    const mapped: readonly Construct[] = Object.entries(legacyDisposition).find(([role]) => role === id)?.[1] ?? [];
    if (mapped.length === 0) disclosures.push(origin + ' · ' + id + ': this control has retired.');
    if (recipe.inherits !== undefined && recipe.inherits !== baseline[id]?.inherits) {
      disclosures.push(origin + ' · ' + id + ' followed ' + recipe.inherits
        + '. Typography is copied independently. Review whether the foreground link remains in the converted recipe.');
    }
    if (origin.endsWith(' overrides')) {
      const family = origin.slice(0, -' overrides'.length);
      if (family !== 'all' && !mapped.some(construct => {
        const definition: ConstructDefinition = constructs[construct];
        return definition.family === family || legacyOrigins[construct].preferred === id
          && originContext(construct, 'base', id) === family
          || allowsOverride(construct, family === 'document' ? 'document' : 'data');
      })) disclosures.push(origin + ' · ' + id + ': this contextual preference has no matching occurrence.');
    }
    for (const mode of modes) {
      const value = recipe[mode]?.intensity;
      if (value !== undefined && value !== baseline[id]?.[mode]?.intensity) {
        disclosures.push(origin + ' · ' + id + ' · ' + mode + ': the previous blend is baked into the effective hexadecimal color where available. It no longer responds to the blend background or inherited colors.');
      }
    }
  }
}

export function acceptConversion(proposal: AppearanceConversion, choices: ReadonlyMap<string, number>): PaletteState {
  const state = structuredClone(proposal.state);
  for (const conflict of proposal.conflicts) {
    const choice = choices.get(conflict.key);
    const recipe = choice === undefined ? undefined : conflict.options[choice]?.recipe;
    if (!recipe) throw new Error('Choose a value for ' + constructs[conflict.construct].label + ' (' + conflict.context + ', ' + conflict.mode + ').');
    const palette = state.palettes.find(item => item.id === conflict.key.split('/')[0]);
    if (!palette) throw new Error('The conversion palette was removed.');
    setRecipe(palette, conflict.construct, conflict.context, conflict.mode, recipe);
  }
  for (const palette of state.palettes) validateForegrounds(palette);
  return state;
}
