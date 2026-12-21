import { allowsOverride, constructContext, constructIds, constructs, isConstruct, type Construct, type Context } from './appearance-constructs.js';
import { houseRecipes } from './appearance-house.js';

export type Mode = 'light' | 'dark';
export const modes = ['light', 'dark'] as const;
export type Foreground = string | { follow: Construct };
export type Recipe = { color?: Foreground };
export type ConstructRecipes = Partial<Record<Context, Partial<Record<Mode, Recipe>>>>;
export type Palette = {
  id: string;
  name: string;
  constructs: Partial<Record<Construct, ConstructRecipes>>;
  previewBackgrounds?: Partial<Record<Mode, string>>;
};
export type PaletteState = { version: 3; active: string; palettes: Palette[] };
export const factoryHouse: Palette = { id: 'house', name: 'House', constructs: {} };
export function initialPaletteState(): PaletteState { return { version: 3, active: 'native', palettes: [] }; }

export function paletteById(state: PaletteState, id: string): Palette | undefined {
  return state.palettes.find(palette => palette.id === id) ?? (id === 'house' ? factoryHouse : undefined);
}

export function palettes(state: PaletteState): readonly Palette[] {
  return state.palettes.some(palette => palette.id === 'house') ? state.palettes : [factoryHouse, ...state.palettes];
}

export function editablePalette(state: PaletteState, id: string): Palette {
  const palette = state.palettes.find(palette => palette.id === id);
  if (palette) return palette;
  if (id !== 'house') throw new Error('Unknown palette.');
  const house = structuredClone(factoryHouse);
  state.palettes.push(house);
  return house;
}

export function duplicatePalette(state: PaletteState, source: Palette, id: string, name: string): void {
  if (paletteById(state, id)) throw new Error('Palette ID already exists.');
  const copy: Palette = { ...structuredClone(source), id, name };
  // A named copy of House is self-contained. Future factory edits belong to House.
  if (source.id === 'house') for (const construct of constructIds) {
    const recipes = copy.constructs[construct] ??= {};
    preserveSplitOverrides(source, construct, recipes);
    recipes.base = {
      light: copiedBaseRecipe(source, construct, 'light'),
      dark: copiedBaseRecipe(source, construct, 'dark'),
    };
  }
  state.palettes.push(copy);
}

/** Replace the destination's recipes while retaining its identity and name. */
export function replacePalette(state: PaletteState, source: Palette, destination: string): void {
  const recipes = structuredClone(source.constructs);
  if (source.id === 'house' || destination === 'house') for (const id of constructIds) {
    const row = recipes[id] ??= {};
    preserveSplitOverrides(source, id, row);
    row.base = {
      light: { color: copiedBaseRecipe(source, id, 'light').color ?? 'theme' },
      dark: { color: copiedBaseRecipe(source, id, 'dark').color ?? 'theme' },
    };
  }
  const target = editablePalette(state, destination);
  target.constructs = recipes;
  if (source.previewBackgrounds) target.previewBackgrounds = { ...source.previewBackgrounds };
  else delete target.previewBackgrounds;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function keys(record: Record<string, unknown>, allowed: readonly string[]): void {
  for (const key of Object.keys(record)) {
    if (!allowed.includes(key)) throw new Error('Unknown appearance property ' + key + '.');
  }
}

export function normalizeHex(value: unknown): string | undefined {
  if (typeof value !== 'string' || !/^#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i.test(value)) return;
  return (value.length < 6 ? '#' + [...value.slice(1)].map(digit => digit + digit).join('') : value).toUpperCase();
}

export function readPreviewBackground(value: unknown): string {
  if (typeof value !== 'string' || !/^#[\da-f]{6}$/i.test(value)) {
    throw new Error('Enter an opaque hexadecimal preview background (#RRGGBB).');
  }
  return value;
}

export function readForeground(value: unknown): Foreground {
  if (value === 'theme') return value;
  const hex = normalizeHex(value);
  if (hex) return hex;
  if (isRecord(value) && (isConstruct(value.follow) || value.follow === 'query.clause')) {
    keys(value, ['follow']);
    return { follow: value.follow === 'query.clause' ? 'query.operation' : value.follow };
  }
  throw new Error('Enter a hexadecimal color or choose a construct with a concrete foreground.');
}

const previousTypography = ['bold', 'italic', 'underline', 'strikethrough'] as const;

function readRecipe(value: unknown, previous: boolean): Recipe {
  if (!isRecord(value)) throw new Error('Expected a color setting.');
  keys(value, previous ? ['color', ...previousTypography] : ['color']);
  if (previous) for (const flag of previousTypography) {
    if (Object.hasOwn(value, flag) && typeof value[flag] !== 'boolean' && value[flag] !== 'theme') {
      throw new Error('Invalid previous Appearance setting.');
    }
  }
  return Object.hasOwn(value, 'color') ? {color: readForeground(value.color)} : {};
}

const argumentName = 'argument.name';
const formerActionArgument = 'event.argument';
const formerPartArgument = 'part.sendingArgument';

function isFormerArgument(value: unknown): value is typeof formerActionArgument | typeof formerPartArgument {
  return value === formerActionArgument || value === formerPartArgument;
}

export function usesFormerArgumentNames(state: unknown): boolean {
  return isRecord(state) && Array.isArray(state.palettes) && state.palettes.some((palette: unknown) =>
    isRecord(palette) && isRecord(palette.constructs) && hasFormerArgumentNames(palette.constructs));
}

function hasFormerArgumentNames(entries: Record<string, unknown>): boolean {
  return Object.keys(entries).some(isFormerArgument) || Object.values(entries).some(row => isRecord(row) &&
    Object.values(row).some(context => isRecord(context) && Object.values(context).some(recipe =>
      isRecord(recipe) && isRecord(recipe.color) && isFormerArgument(recipe.color.follow))));
}

/** Preserve former argument colors and the effective values of links to them.
 * The controller keeps the original recipes before saving the conversion. */
function migrateArgumentRecipes(entries: Record<string, unknown>, house: boolean): void {
  if (!hasFormerArgumentNames(entries)) return;
  const former = structuredClone(entries);
  const resolve = (id: Construct | typeof formerActionArgument | typeof formerPartArgument, context: Context, mode: Mode, seen = new Set<string>()): string => {
    const actualContext = id === formerActionArgument ? 'base' : id === formerPartArgument ? 'document' : constructContext(id, context);
    const key = id + '/' + actualContext;
    if (seen.has(key)) throw new Error('Former argument recipes contain a foreground cycle.');
    seen.add(key);
    const row = former[id];
    const colorAt = (key: Context): unknown => {
      if (!isRecord(row)) return;
      const values = row[key];
      const recipe = isRecord(values) ? values[mode] : undefined;
      return isRecord(recipe) ? recipe.color : undefined;
    };
    const selected = colorAt(actualContext) ?? colorAt('base');
    if (isRecord(selected) && (selected.follow === 'query.clause' || isFormerArgument(selected.follow) || isConstruct(selected.follow))) {
      keys(selected, ['follow']);
      const linked = resolve(selected.follow === 'query.clause' ? 'query.operation' : selected.follow, actualContext, mode, seen);
      if (linked === 'theme') throw new Error('A former argument link delegates its color to VS Code.');
      return linked;
    }
    if (selected !== undefined) {
      if (typeof selected === 'string') return selected;
      throw new Error('Invalid former argument color.');
    }
    if (!house) return 'theme';
    if (id === formerActionArgument) return mode === 'light' ? '#465467' : '#84A9D6';
    if (id === formerPartArgument && mode === 'light') return '#405F83';
    const fallback = houseRecipes[id === formerPartArgument ? argumentName : id][mode].color;
    return typeof fallback === 'string' ? fallback : 'theme';
  };
  const part = entries[formerPartArgument], event = entries[formerActionArgument];
  if (part !== undefined && !isRecord(part) || event !== undefined && !isRecord(event)) throw new Error('Expected argument recipes.');
  // Bake only links that name a former argument directly. All other links
  // retain their original target and follow its converted recipe.
  for (const [id, row] of Object.entries(entries)) {
    if (!isConstruct(id) && !isFormerArgument(id) || !isRecord(row)) continue;
    for (const context of ['base', 'document', 'data'] as const) {
      const values = row[context];
      if (!isRecord(values)) continue;
      for (const mode of modes) {
        const recipe = values[mode];
        if (!isRecord(recipe) || !isRecord(recipe.color)
          || !isFormerArgument(recipe.color.follow)) continue;
        values[mode] = {...recipe, color: resolve(id, context, mode)};
      }
    }
  }
  if (isRecord(part)) keys(part, ['base']);
  if (isRecord(event)) keys(event, ['base']);
  const merged = entries[argumentName];
  if (merged !== undefined && !isRecord(merged)) throw new Error('Expected argument recipes.');
  if (part !== undefined || event !== undefined) {
    entries[argumentName] = {
      ...(isRecord(event) && event.base !== undefined ? {base: event.base} : {}),
      ...(isRecord(part) && part.base !== undefined ? {document: part.base} : {}),
      ...merged,
    };
  }
  delete entries[formerActionArgument];
  delete entries[formerPartArgument];
}

function readPalette(value: unknown, previous: boolean): Palette {
  if (!isRecord(value)) throw new Error('Expected a palette.');
  keys(value, ['id', 'name', 'constructs', 'previewBackgrounds']);
  const { id, name } = value;
  if (typeof id !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/.test(id) || id === 'native') throw new Error('Invalid palette ID.');
  if (typeof name !== 'string' || !name.trim()) throw new Error('Enter a palette name.');
  if (!isRecord(value.constructs)) throw new Error('Expected construct recipes.');
  const palette: Palette = { id, name, constructs: {} };
  if (Object.hasOwn(value, 'previewBackgrounds')) {
    const backgrounds = value.previewBackgrounds;
    if (!isRecord(backgrounds)) throw new Error('Expected Light and Dark preview backgrounds.');
    keys(backgrounds, modes);
    for (const mode of modes) {
      if (Object.hasOwn(backgrounds, mode)) (palette.previewBackgrounds ??= {})[mode] = readPreviewBackground(backgrounds[mode]);
    }
  }
  // Older settings used one recipe for both words. Split it before validation
  // and let an explicitly authored recipe for the new construct take priority.
  const { 'query.clause': queryClause, ...entries } = structuredClone(value.constructs);
  if (Object.hasOwn(value.constructs, 'query.clause')) {
    if (!isRecord(queryClause)) throw new Error('Expected Query clause recipes.');
    if (!Object.hasOwn(entries, 'query.operation')) entries['query.operation'] = queryClause;
    if (!Object.hasOwn(entries, 'query.condition')) entries['query.condition'] = queryClause;
  }
  migrateArgumentRecipes(entries, id === 'house');
  for (const [construct, entry] of Object.entries(entries)) {
    if (!isConstruct(construct) || !isRecord(entry)) throw new Error('Unknown construct ' + construct + '.');
    keys(entry, ['base', 'document', 'data']);
    const recipes: ConstructRecipes = {};
    for (const context of ['base', 'document', 'data'] as const) {
      if (!Object.hasOwn(entry, context)) continue;
      if (context !== 'base' && !allowsOverride(construct, context)) {
        throw new Error(constructs[construct].label + ' has no ' + context + ' override.');
      }
      const values = entry[context];
      if (!isRecord(values)) throw new Error('Expected Light and Dark recipes.');
      keys(values, modes);
      recipes[context] = {};
      for (const mode of modes) {
        if (!Object.hasOwn(values, mode)) continue;
        const recipe = readRecipe(values[mode], previous);
        if (Object.keys(recipe).length) recipes[context][mode] = recipe;
      }
      if (!Object.keys(recipes[context]).length) delete recipes[context];
    }
    if (Object.keys(recipes).length) palette.constructs[construct] = recipes;
  }
  return palette;
}

export function readPaletteState(value: unknown): PaletteState { return readState(value, false); }

/** Read an existing 0.1.2 snapshot without changing or rewriting its saved values. */
export function readPreviousPaletteState(value: unknown): PaletteState { return readState(value, true); }

function readState(value: unknown, previous: boolean): PaletteState {
  if (value === undefined) return initialPaletteState();
  if (!isRecord(value)) throw new Error('Expected Appearance settings.');
  keys(value, ['version', 'active', 'palettes']);
  if (value.version !== (previous ? 2 : 3) || typeof value.active !== 'string' || !Array.isArray(value.palettes)) throw new Error('Invalid Appearance settings format.');
  const state: PaletteState = { version: 3, active: value.active, palettes: [] };
  const ids = new Set<string>();
  for (const entry of value.palettes) {
    const palette = readPalette(entry, previous);
    if (ids.has(palette.id)) throw new Error('Duplicate palette ID ' + palette.id + '.');
    ids.add(palette.id);
    validateForegrounds(palette);
    state.palettes.push(palette);
  }
  if (state.active !== 'native' && !paletteById(state, state.active)) throw new Error('Unknown active palette ' + state.active + '.');
  return state;
}

export function localRecipe(palette: Palette | undefined, id: Construct, context: Context, mode: Mode): Recipe {
  return palette?.constructs[id]?.[context]?.[mode] ?? {};
}

/** A saved predecessor recipe seeds an unconfigured split cell. Keep the
 * original cell and its links intact. Explicit colors or Theme on the split
 * control take precedence, without rewriting the saved state. */
const splitRecipeSource: Readonly<Partial<Record<Construct, Construct>>> = {
  'part.directivePrefix': 'part.directive',
  'event.selectorFamily': 'event.selectorName',
  'executable.name': 'query.operation',
  'structure.application': 'event.operation',
  'structure.attachment': 'reference.braces',
  'structure.emptyContent': 'structure.angle',
  'reference.index': 'reference.selector',
};

function preserveSplitOverrides(source: Palette, id: Construct, row: ConstructRecipes): void {
  const predecessor = splitRecipeSource[id];
  if (predecessor === undefined) return;
  for (const context of constructs[id].overrides) for (const mode of modes) {
    const inherited = localRecipe(source, predecessor, context, mode);
    if (inherited.color === undefined || savedRecipe(source, id, context, mode).color !== undefined) continue;
    const values = row[context] ??= {};
    values[mode] = structuredClone(inherited);
  }
}

function savedRecipe(palette: Palette | undefined, id: Construct, context: Context, mode: Mode): Recipe {
  const override = allowsOverride(id, context) ? localRecipe(palette, id, context, mode) : {};
  return override.color === undefined ? localRecipe(palette, id, 'base', mode) : override;
}

function recipeSelection(palette: Palette | undefined, id: Construct, context: Context, mode: Mode) {
  const own = allowsOverride(id, context) ? localRecipe(palette, id, context, mode) : {};
  if (own.color !== undefined) return { recipe: own, id, context };
  const base = localRecipe(palette, id, 'base', mode);
  if (base.color !== undefined) return { recipe: base, id, context: 'base' as const };
  const source = splitRecipeSource[id];
  if (id !== 'schema.definitionQualifier' && source !== undefined) {
    const inheritedContext = constructContext(source, context);
    const override = allowsOverride(source, inheritedContext) ? localRecipe(palette, source, inheritedContext, mode) : {};
    if (override.color !== undefined) return { recipe: override, id: source, context: inheritedContext };
    const inherited = localRecipe(palette, source, 'base', mode);
    if (inherited.color !== undefined) return { recipe: inherited, id: source, context: 'base' as const };
  }
  const recipe = (id === 'schema.definitionQualifier' && palette !== undefined || palette?.id === 'house') ? houseRecipes[id][mode] : {};
  return { recipe, id, context: 'base' as const };
}

function copiedBaseRecipe(source: Palette, id: Construct, mode: Mode): Recipe {
  const {recipe} = recipeSelection(source, id, 'base', mode);
  return id === 'schema.definitionQualifier' && resolveConstruct(source, id, 'base', mode).color === undefined
    ? {color: 'theme'} : structuredClone(recipe);
}

export type ForegroundRecipe = Readonly<{ id: Construct; context: Context }>;
export type ForegroundResolution = Readonly<{ color?: string; source: Construct; context: Context;
  recipes: readonly ForegroundRecipe[] }>;

export function resolveConstruct(palette: Palette | undefined, id: Construct, context: Context, mode: Mode,
  path: readonly { id: Construct; context: Context }[] = []): ForegroundResolution {
  context = constructContext(id, context);
  const index = path.findIndex(step => step.id === id && step.context === context);
  if (index !== -1) {
    const cycle = [...path.slice(index), { id, context }].map(step => constructs[step.id].label + ' (' + step.context + ')');
    throw new Error(mode + ' foreground cycle: ' + cycle.join(' → '));
  }
  const {recipe, id: recipeId, context: recipeContext} = recipeSelection(palette, id, context, mode);
  const selected = recipe.color;
  const recipes = [{id: recipeId, context: recipeContext}];
  if (!selected || selected === 'theme') return { source: id, context, recipes };
  if (typeof selected === 'string') return { color: normalizeHex(selected), source: id, context, recipes };
  const resolved = resolveConstruct(palette, selected.follow, context, mode, [...path, {id, context}]);
  if (resolved.color === undefined) {
    // An unconfigured qualifier follows the existing qualifier, including its
    // theme delegation. A user-authored link still requires concrete color.
    if (id === 'schema.definitionQualifier' && savedRecipe(palette, id, context, mode).color === undefined) {
      return { ...resolved, recipes: [...recipes, ...resolved.recipes] };
    }
    throw new Error(constructs[id].label + ' follows ' + constructs[selected.follow].label
      + ' in ' + mode + ' (' + context + '). The source delegates its color to VS Code.');
  }
  return { ...resolved, recipes: [...recipes, ...resolved.recipes] };
}

export function validateForegrounds(palette: Palette): void {
  for (const mode of modes) for (const context of ['base', 'document', 'data'] as const) {
    for (const id of constructIds) resolveConstruct(palette, id, context, mode);
  }
}


export function linkChoices(palette: Palette | undefined, id: Construct, context: Context, mode: Mode) {
  if (!palette) return [];
  return constructIds.filter(source => source !== id)
    .sort((left, right) => constructs[left].label.localeCompare(constructs[right].label))
    .map(source => {
      const row = palette.constructs[id] ?? {};
      const candidate: Palette = { ...palette, constructs: { ...palette.constructs,
        [id]: { ...row, [context]: { ...row[context],
          [mode]: { ...localRecipe(palette, id, context, mode), color: { follow: source } },
        } },
      } };
      try {
        for (const occurrence of ['base', 'document', 'data'] as const) resolveConstruct(candidate, id, occurrence, mode);
        return { id: source };
      } catch (error) {
        return { id: source, unavailable: error instanceof Error ? error.message : String(error) };
      }
    });
}
