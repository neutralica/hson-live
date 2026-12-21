import { constructContext, constructs, type Construct, type Context } from './appearance-constructs.js';
import type { ConstructSpan } from './appearance-spans.js';
import { resolveConstruct, type Mode, type Palette } from './construct-palette.js';
import { depthColor, type DelimiterDepth } from './delimiter-depth.js';

export function foregroundPaint(color: string | undefined, delimiter: DelimiterDepth | undefined, nesting: boolean) {
  return { color, themeColor: color === undefined && delimiter && nesting ? depthColor(delimiter) : undefined };
}

/** Shared foreground decision for source ranges and the Appearance sample. */
export function paletteForegrounds(palette: Palette | undefined, mode: Mode, nesting: boolean) {
  const cache = new Map<string, ReturnType<typeof resolveConstruct>>();
  return (span: ConstructSpan) => {
    const owner: Construct = span.foregroundFrom ?? span.construct;
    const context = constructContext(owner, span.foregroundContext ?? span.context);
    const key = owner + '/' + context;
    let resolution = cache.get(key);
    if (resolution === undefined) {
      resolution = resolveConstruct(palette, owner, context, mode);
      cache.set(key, resolution);
    }
    return { owner, context, resolution, ...foregroundPaint(resolution.color, span.delimiter, nesting) };
  };
}


export function appearanceExampleForegrounds(spans: readonly ConstructSpan[], resolve: ReturnType<typeof paletteForegrounds>,
  id: Construct, context: Context) {
  const sources = new Set<string>();
  let usesCell = false;
  const colors = spans.map(span => {
    const decision = resolve(span);
    const affected = decision.resolution.recipes.some(recipe => recipe.id === id && recipe.context === context);
    const applicable = decision.owner === id && (context === 'base' || decision.context === context);
    if (applicable) {
      usesCell ||= affected;
      const source = decision.resolution.recipes[0]!;
      sources.add(constructs[source.id].label + ' (' + source.context[0]!.toUpperCase() + source.context.slice(1) + ')');
    }
    return {range: span.range, affected: affected || applicable, color: decision.color, themeColor: decision.themeColor};
  });
  return {colors, note: usesCell || !sources.size ? undefined : 'The highlighted construct uses ' + [...sources].join(' or ') + '.'};
}
