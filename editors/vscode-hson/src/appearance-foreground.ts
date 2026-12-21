import { constructContext, type Construct } from './appearance-constructs.js';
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
