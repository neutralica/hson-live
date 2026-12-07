import { css_property } from "../../core/css-property-name.js";
import { css_data_entries } from "../../core/css-map.js";
import { assert_css_declaration_syntax } from "./declaration-syntax.js";
// Pure keyframes normalization and rendering shared by LiveTree and LiveMap

import { trim_managed_css } from "./managed-css-lexical.js";
import { canon_to_css_prop } from "../../api/transform/utils/attrs-utils/normalize-css.js";
import { KeyframesInput, KeyframesInputTuple, KeyframeSelector, CssDeclMap, KeyframeStep, KeyframesDef, KeyframesName, KeyframesRegistry } from "../../types/keyframes.types.js";

/**
 * Narrow a `KeyframesInput` union to the tuple-shaped variant.
 *
 * Tuple-shaped inputs store steps as an ordered list of `[selector, decls]`
 * pairs, while object-shaped inputs store steps as a selector-keyed record.
 *
 * This discriminator is intentionally shallow and structural:
 * it inspects the first `steps` entry and checks whether it is an array.
 * That keeps it fast and avoids depending on any sentinel properties.
 *
 * Notes:
 * - Empty `steps` technically makes this ambiguous; in that case, this
 *   function returns `false` and normalization will later reject the input
 *   as invalid (no steps).
 * - This is internal-only and assumes callers validate the overall shape.
 *
 * @param x
 *   A `KeyframesInput` value that may be object-shaped or tuple-shaped.
 *
 * @returns
 *   `true` if `x` is the tuple-shaped `KeyframesInputTuple` form.
 */
function isKeyframesTupleInput(x: KeyframesInput): x is KeyframesInputTuple {
  // tuple input has steps as an array of tuples; object input has a record.
  // We discriminate by checking whether the first entry is an array.
  const first = (x as KeyframesInputTuple).steps[0] as unknown;
  return Array.isArray(first);
}

/**
 * Validate that a keyframe selector is within the accepted subset.
 *
 * Allowed selectors:
 * - `"from"`
 * - `"to"`
 * - `"<number>%"` where `<number>` is finite and within `[0, 100]`
 *
 * This is stricter than CSS (which tolerates some oddities) on purpose:
 * the manager aims to be deterministic and “diff-friendly”, and tighter
 * validation helps catch mistakes early at the boundary.
 *
 * @param at
 *   A keyframe selector (`"from"`, `"to"`, or a percentage string).
 *
 * @throws {Error}
 *   If the selector is not `"from"`/`"to"`, not parseable as a percentage,
 *   or the numeric percentage is outside the range `0..100`.
 */
function assertValidSelector(at: KeyframeSelector): void {
  // allow from/to.
  if (at === "from" || at === "to") return;

  // parse "<number>%".
  if (!/^(?:\d+(?:\.\d+)?|\.\d+)%$/.test(at)) throw new TypeError("Invalid CSS keyframe offset.");
  const n = Number(at.slice(0, -1));

  // basic sanity checks.
  if (!Number.isFinite(n)) {
    throw new Error(`@keyframes: invalid selector "${at}" (not a number%).`);
  }

  // enforce 0–100 range (CSS effectively expects this).
  if (n < 0 || n > 100) {
    throw new Error(`@keyframes: invalid selector "${at}" (must be 0%..100%).`);
  }
}

/**
 * Normalize a declaration map used inside a keyframe step.
 *
 * Normalization rules:
 * - Drops entries whose property key is empty/whitespace.
 * - Trims keys and values.
 * - Drops entries whose trimmed value becomes the empty string.
 *
 * This keeps the stored form canonical and reduces noisy diffs between
 * semantically equivalent inputs (e.g. accidental trailing whitespace).
 *
 * @param decls
 *   A map of CSS property → raw CSS value text.
 *
 * @returns
 *   A fresh declaration map containing only non-empty keys,
 *   with all keys/values trimmed.
 */
export function normalize_decls(decls: CssDeclMap): CssDeclMap {
  // create a fresh object with trimmed values.
  const out: Record<string, string> = Object.create(null);

  // normalize entries.
  for (const [k, v] of css_data_entries(decls)) {
    // skip empty keys.
    if (!k || trim_managed_css(k) === "") continue;

    // keep value trimming conservative.
    if (typeof v !== "string") throw new TypeError("CSS keyframe declarations require text.");
    assert_css_declaration_syntax(css_property(trim_managed_css(k)), v);
    const vv = trim_managed_css(v);

    // store.
    out[trim_managed_css(k)] = vv;
  }

  // freeze-ish via Readonly return type.
  return out;
}

/**
 * Sort keyframe steps into a deterministic order.
 *
 * Ordering rules:
 * Sort by numeric position: from equals 0%, and to equals 100%.
 * Stable ties preserve authored precedence among equivalent positions.
 * Original offset spellings and declaration maps remain distinct.
 */
function sortSteps(steps: readonly KeyframeStep[]): KeyframeStep[] {
  // copy so we don’t mutate caller data.
  const copy = [...steps];

  // Stable sorting preserves authored precedence at numerically equivalent offsets.
  const offset = (at: KeyframeSelector): number => at === "from" ? 0 : at === "to" ? 100 : Number(at.slice(0, -1));
  copy.sort((a, b) => offset(a.at) - offset(b.at));

  // return sorted copy.
  return copy;
}

/**
 * Normalize any accepted `KeyframesInput` shape into canonical `KeyframesDef`.
 *
 * Responsibilities:
 * - Trims and validates the keyframes name.
 * - Validates all selectors (`from` / `to` / `n%` in `0..100`).
 * - Normalizes per-step declaration maps via `normalizeDecls`.
 * - Coerces both input forms (object-record or tuple-list) into a single
 *   stored representation.
 * - Collapses duplicate selectors using a last-wins rule.
 * - Sorts steps into deterministic order via `sortSteps`.
 *
 * This function is the main “boundary normalizer” for the manager: callers
 * should treat the returned `KeyframesDef` as stable/canonical.
 *
 * @param input
 *   Either:
 *   - `{ name, steps: { from: {...}, "50%": {...}, to: {...} } }`, or
 *   - `{ name, steps: [["from", {...}], ["50%", {...}], ["to", {...}]] }`
 *
 * @returns
 *   A canonical `KeyframesDef` suitable for storage and rendering.
 *
 * @throws {Error}
 *   If:
 *   - the name is empty after trimming
 *   - there are zero steps
 *   - any selector is invalid
 */
export function canonical_keyframes_definition(input: KeyframesInput): KeyframesDef {
  // normalize name (trim only).
  assert_css_declaration_syntax("", input.name);
  const name: KeyframesName = trim_managed_css(input.name);

  // basic name guard.
  if (name === "") {
    throw new Error(`@keyframes: name cannot be empty.`);
  }

  // build steps array.
  const steps: KeyframeStep[] = [];

  // tuple input path.
  if (isKeyframesTupleInput(input)) {
    for (const [at, decls] of input.steps) {
      assertValidSelector(at);
      steps.push({ at, decls: normalize_decls(decls) });
    }
  } else {
    // object input path.
    for (const [atRaw, decls] of Object.entries(input.steps)) {
      if (!decls) continue; // Partial<Record> may yield undefined

      const at = atRaw as KeyframeSelector;
      assertValidSelector(at);

      steps.push({ at, decls: normalize_decls(decls) });
    }
  }

  // reject empty steps.
  if (steps.length === 0) {
    throw new Error(`@keyframes ${name}: must have at least one step.`);
  }

  // merge duplicate selectors by last-wins (simple, predictable).
  const byAt: Map<KeyframeSelector, KeyframeStep> = new Map();
  for (const s of steps) byAt.set(s.at, s);

  // deterministic ordering.
  const sorted = sortSteps(Array.from(byAt.values()));

  // canonical form.
  return { name, steps: sorted };
}

/**
 * Render a declaration map into CSS declaration lines.
 *
 * Output is deterministic: properties are emitted in sorted key order.
 * The returned lines are intended to be inserted inside a surrounding
 * `{ ... }` block by the caller.
 *
 * @param decls
 *   A map of CSS property → raw CSS value text.
 *
 * @returns
 *   An array of CSS lines like `"    transform: rotate(90deg);"` suitable
 *   for inclusion in a keyframe step block.
 */
function renderDecls(decls: CssDeclMap, sourceOrder = false): string[] {
  const keys = Object.keys(decls);
  if (!sourceOrder) keys.sort();

  return keys.map((k) => {
    // CHANGE: canonical -> emitted css prop (camel->kebab, keep --vars, etc.)
    const prop = sourceOrder ? k : canon_to_css_prop(k);

    // CHANGE: index safely; avoid "possibly undefined" by falling back to ""
    const val = decls[k] ?? "";

    return `    ${prop}: ${val};`;
  });
}

/**
 * Render a full `@keyframes` block from a canonical `KeyframesDef`.
 *
 * Assumes `def` has already been normalized:
 * - name is trimmed and non-empty
 * - steps are sorted deterministically
 * - declaration maps contain trimmed values and non-empty keys
 *
 * Rendering style:
 * - Uses a stable indentation scheme
 * - Emits selectors in canonical order
 * - Emits declarations in sorted order per step
 *
 * @param def
 *   A canonical keyframes definition.
 *
 * @returns
 *   Complete CSS text for a single `@keyframes <name> { ... }` block.
 */
export function render_keyframes_definition(def: KeyframesDef, emittedName: string = def.name, sourceOrder = false): string {
  // start block.
  const lines: string[] = [];
  lines.push(`@keyframes ${emittedName} {`);

  // render steps.
  for (const step of def.steps) {
    lines.push(`  ${step.at} {`);
    lines.push(...renderDecls(step.decls, sourceOrder));
    lines.push(`  }`);
  }

  // end block.
  lines.push(`}`);

  // join.
  return lines.join("\n");
}
