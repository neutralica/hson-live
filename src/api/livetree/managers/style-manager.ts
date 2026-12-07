import type { HsonAttrs, HsonNode, CanonicalPublicAttrs } from "../../../core/types.js";
import type { CssVarFacade } from "../../../types/css.types.js";
import type { LiveTree } from "../livetree.js";
import { get_el_for_node } from "../utils/node-map-helpers.js";
import { make_css_var_facade, make_style_setter, type StyleSetter } from "./style-setter.js";
import { make_style_get_many, make_style_getter, type StyleGetMany, type StyleGetter } from "./style-getter.js";
import { ensure_node_attrs, prune_empty_node_attrs } from "../../../core/node-storage.js";
import { document_binding_for_node } from "../lifecycle/document-binding-state.js";
import { assert_mutation_publication_available, begin_mutation_publication } from "../lifecycle/mutation-publication.js";
import { active_subject_for_tree } from "../runtime/livetree-runtime.js";
import { serialize_style } from "../../transform/utils/attrs-utils/serialize-style.js";
import { canonical_public_attrs_equal, decode_public_attrs } from "../../../core/public-attrs.js";
import { css_property, css_property_identity } from "../../../core/css-property-name.js";
import { trim_css_value_boundary } from "../../../core/css-value-boundary.js";

type InlineStyleMap = Exclude<HsonAttrs["style"], string | undefined>;

function propertyIdentity(key: string): string {
    return css_property_identity(css_property(key));
}

function readStyle(node: HsonNode): InlineStyleMap | undefined {
    const style = node.$_attrs?.style;
    return typeof style === "object" ? style : undefined;
}

function readablePropertyIdentity(key: string): string | undefined {
    try { return propertyIdentity(key); }
    catch { return undefined; }
}

function readProperty(node: HsonNode, property: string): string | undefined {
    const style = readStyle(node);
    if (!style) return;
    if (Object.hasOwn(style, property)) {
        const value = style[property];
        return typeof value === "string" ? value : undefined;
    }
    const native = readablePropertyIdentity(trim_css_value_boundary(property));
    if (native === undefined) return;
    const key = Object.keys(style).find(key => readablePropertyIdentity(key) === native);
    const value = key === undefined ? undefined : style[key];
    return typeof value === "string" ? value : undefined;
}

function readDeclarations(node: HsonNode): StyleGetMany {
    return Object.fromEntries(Object.entries(readStyle(node) ?? {}).flatMap(([key, leaf]) =>
        typeof leaf === "string" ? [[key, leaf]] : []));
}

function editStyle(
    stored: HsonAttrs["style"],
    changes: Readonly<Record<string, string | undefined>>,
): InlineStyleMap | undefined {
    if (typeof stored === "string") {
        throw new TypeError("Clear or replace the opaque style attribute before editing its declarations.");
    }
    const remaining = { ...stored };
    for (const [key, value] of Object.entries(changes)) {
        const property = propertyIdentity(key);
        const aliases = Object.keys(remaining).filter(name => propertyIdentity(name) === property);
        if (!aliases.length && !value) continue;
        for (const alias of aliases) delete remaining[alias];
        if (value) Object.defineProperty(remaining, aliases[0] ?? property, { value, enumerable: true, writable: true, configurable: true });
    }
    return Object.keys(remaining).length || stored && !Object.keys(stored).length ? remaining : undefined;
}

/** Fluent inline declarations backed by the node's structured style slot. */
export class StyleManager<TTree extends LiveTree> {
    public readonly setter: StyleSetter<TTree, true>;
    public readonly getter: StyleGetter;
    public readonly getMany: () => StyleGetMany;
    public readonly var: CssVarFacade<TTree>;

    constructor(private readonly tree: TTree) {
        this.setter = make_style_setter<TTree>(tree, {
            normalizeKey: css_property,
            apply: (property, value) => this.applyMany({ [property]: value }),
            applyMany: values => this.applyMany(values),
            remove: property => this.applyMany({ [property]: undefined }),
            clear: () => this.clear(),
        });
        const getters = {
            normalizeKey: (property: string) => property,
            read: (property: string) => readProperty(active_subject_for_tree(tree), property),
            readMany: () => readDeclarations(active_subject_for_tree(tree)),
        };
        this.getter = make_style_getter(getters);
        this.getMany = make_style_get_many(getters);
        this.var = make_css_var_facade(tree, (name, value) => this.setter.set.var(name, value), getters.read);
    }

    private applyMany(values: Readonly<Record<string, string | undefined>>): void {
        const subject = active_subject_for_tree(this.tree);
        assert_mutation_publication_available(subject);
        if (!Object.keys(values).length) return;
        const binding = document_binding_for_node(subject);
        if (binding !== undefined) {
            binding.delegateAttrs({ kind: "transform", apply: (attrs: CanonicalPublicAttrs) => {
                const stored = attrs.style;
                if (stored !== undefined && typeof stored !== "string" && typeof stored !== "object") throw new TypeError("Invalid inline style slot.");
                const style = editStyle(stored ?? undefined, values);
                return style === undefined ? { kind: "drop", name: "style" } : { kind: "set", name: "style", value: style };
            } });
        } else this.publishStyle(editStyle(subject.$_attrs?.style, values));
    }

    private clear(): void {
        const subject = active_subject_for_tree(this.tree);
        assert_mutation_publication_available(subject);
        if (document_binding_for_node(subject) !== undefined) this.tree.attrs.drop("style");
        else this.publishStyle(undefined);
    }

    private publishStyle(style: InlineStyleMap | undefined): void {
        const subject = active_subject_for_tree(this.tree);
        const current = decode_public_attrs(subject.$_attrs ?? {});
        const next = decode_public_attrs(style !== undefined ? { ...subject.$_attrs, style }
            : Object.fromEntries(Object.entries(subject.$_attrs ?? {}).filter(([key]) => key !== "style")));
        if (current && next && canonical_public_attrs_equal(current, next)) return;
        const css = style === undefined ? undefined : serialize_style(style);
        const element = get_el_for_node(subject);
        const previous = element?.getAttribute("style") ?? null;
        const finish = begin_mutation_publication([subject]);
        try {
            if (element) {
                if (css !== undefined) element.setAttribute("style", css);
                else element.removeAttribute("style");
            }
            if (style !== undefined) ensure_node_attrs(subject).style = style;
            else if (subject.$_attrs) { delete subject.$_attrs.style; prune_empty_node_attrs(subject); }
        } catch (error) {
            if (element && element.getAttribute("style") !== previous) {
                if (previous === null) element.removeAttribute("style");
                else element.setAttribute("style", previous);
            }
            throw error;
        } finally { finish(); }
    }
}
