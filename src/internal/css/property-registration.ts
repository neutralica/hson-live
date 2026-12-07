import { assert_css_property_name } from "../../core/css-property-name.js";
import { assert_css_declaration_syntax } from "./declaration-syntax.js";
// Pure @property normalization and rendering shared by LiveTree and LiveMap

import { trim_managed_css } from "./managed-css-lexical.js";
import { CssCustomPropName, PropertyInput, PropertyInputTuple, PropertyRegistration, PropertyRegistry, PropertySyntax } from "../../types/at-property.types.js";

/**
 * Type guard for `PropertyInput` tuple form.
 *
 * `@property` registrations can be provided either as:
 * - a tuple (runtime array), or
 * - an object (runtime plain object).
 *
 * This guard discriminates the tuple form using `Array.isArray`, which is
 * reliable at runtime for distinguishing arrays from objects.
 *
 * @param x
 *   A `PropertyInput` value in either tuple or object form.
 *
 * @returns
 *   `true` if `x` is the tuple form (`PropertyInputTuple`), otherwise `false`.
 */
function isPropTuple(x: PropertyInput): x is PropertyInputTuple {
    // tuples are arrays at runtime; objects are not.
    return Array.isArray(x);
}

/**
 * Normalize a `PropertyInput` into a canonical `PropertyRegistration`.
 *
 * Accepts either tuple-style or object-style inputs and produces a single,
 * normalized registration shape:
 * - trims `init` when present
 * - defaults `inh` to `false`
 * - enforces that `init` is provided when `syn !== "*"`
 *
 * This function is intended to be the single “front door” for input coercion
 * so the rest of the manager can assume stable, comparable values.
 *
 * @param input
 *   A `PropertyInput` in tuple form or object form.
 *
 * @returns
 *   A normalized `PropertyRegistration`.
 *
 * @throws
 *   If `syn !== "*"` and `init` is missing or empty after trimming.
 */
export function canonical_property_registration(input: PropertyInput): PropertyRegistration {
    // tuple:
    if (isPropTuple(input)) {
        const [name, syn, initOrUndefined, inhOrUndefined] = input;
        const init: string | undefined = initOrUndefined === undefined ? undefined : trim_managed_css(initOrUndefined);
        const inh: boolean = inhOrUndefined ?? false;

        //  enforce init unless "*"
        if (syn !== "*" && (!init || init === "")) {
            throw new Error(`@property ${name}: init is required when syntax is not "*".`);
        }

        assert_property_slots(name, syn, initOrUndefined, inh);
        return { name, syn, inh, init };
    }

    // object:
    const name = input.name;
    const syn = input.syn;
    const inh = input.inh ?? false;
    const init = input.init === undefined ? undefined : trim_managed_css(input.init);

    if (syn !== "*" && (!init || init === "")) {
        throw new Error(`@property ${name}: init is required when syntax is not "*".`);
    }

    assert_property_slots(name, syn, input.init, inh);
    return { name, syn, inh, init };
}

function assert_property_slots(name: string, syntax: string, initial: string | undefined, inherits: boolean): void {
    if (typeof name !== "string" || !name.startsWith("--") || typeof inherits !== "boolean"
        || typeof syntax !== "string" || !/^(?:\*|<[a-z-]+>)$/.test(syntax)) throw new TypeError("Invalid CSS property registration.");
    assert_css_property_name(name);
    if (initial !== undefined) assert_css_declaration_syntax("initial-value", initial);
}

/** Pure deterministic rendering shared by runtime and portable document stylesheets. */
export function render_property_registration(r: PropertyRegistration): string {
    const lines = [`@property ${r.name} {`, `  syntax: "${r.syn}";`, `  inherits: ${r.inh ? "true" : "false"};`];
    if (r.init !== undefined) lines.push(`  initial-value: ${r.init};`);
    lines.push("}");
    return lines.join("\n");
}
