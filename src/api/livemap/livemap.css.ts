import { managed_css_rule_key, managed_css_group_header, trim_managed_css } from "../../internal/css/managed-css-lexical.js";
import type { CssMap } from "../../types/css.types.js";
import { css_declaration, css_property, normalize_css_map } from "../../core/css-map.js";
import { visit_structured_css } from "../../internal/css/structured-css.js";
import type { DocumentCssHandle, DocumentCssRuleFacade, DocumentCssRuleHandle, DocumentCssValue, DocumentCssSelector } from "../../types/document-css.types.js";
import type { LiveMapCssOp, LiveMapCssUnitOp } from "../../types/livemap.types.js";
import type { PropertyInput, PropertyRegistration, CssCustomPropName } from "../../types/at-property.types.js";
import type { KeyframesInput, KeyframesDef } from "../../types/keyframes.types.js";
import { normalize_css_var_name } from "../../internal/css/css-var-name.js";
import { canonical_css_selector } from "../../internal/css/relative-selector.js";
import { mediaToAtRule, convertSupportsToAt as convertSupportsToAtRule } from "../../internal/css/global-css-scopes.js";
import { canonical_property_registration } from "../../internal/css/property-registration.js";
import { canonical_keyframes_definition } from "../../internal/css/keyframes-definition.js";
import { opaque_document_stylesheet } from "../../internal/css/opaque-stylesheet.js";
import {
  decode_document_keyframes,
  document_stylesheet_rules,
  render_document_css_rule,
  encode_document_keyframes,
  render_portable_document_stylesheet,
  set_portable_document_declaration,
  type PortableDocumentStylesheet,
  type PortableDocumentRule,
} from "../../internal/css/portable-document-stylesheet.js";

const VAR_RULE_KEY = "global-vars::root";
type RuleRecord = PortableDocumentRule;

/** LiveMap owns the state and transition; this facade owns no revision or CSS cache. */
export function make_livemap_document_css(
  read: () => PortableDocumentStylesheet,
  commit: (operation: LiveMapCssOp) => void,
  resolveSubject?: (name: string) => DocumentCssSelector | undefined,
): DocumentCssHandle {
  const rules = (state: PortableDocumentStylesheet = read()) => document_stylesheet_rules(state).filter(item => item.owner === undefined);
  const properties = () => read().entries.flatMap(item => item.kind === "property" && item.owner === undefined ? [item.definition] : []);
  const frames = () => read().entries.flatMap(item => item.kind === "keyframes" && item.owner === undefined ? [item.definition] : []);
  const varDeclarations = () => rules().find(item => item.ruleKey === VAR_RULE_KEY && !item.scopes.length)?.declarations ?? [];
  const rule_identity = (rule: RuleRecord): string => JSON.stringify([rule.scopes, rule.ruleKey]);
  const changed_units = (before: PortableDocumentStylesheet, after: PortableDocumentStylesheet): LiveMapCssUnitOp[] => {
    const oldRules = rules(before);
    const newRules = rules(after);
    const oldByKey = new Map(oldRules.map((rule) => [rule_identity(rule), rule]));
    const newByKey = new Map(newRules.map((rule) => [rule_identity(rule), rule]));
    const units: LiveMapCssUnitOp[] = [];
    for (const prior of oldRules) if (!newByKey.has(rule_identity(prior))) {
      units.push({ domain: "css", kind: "rule", ruleKey: prior.ruleKey, scopes: prior.scopes });
    }
    for (const next of newRules) if (JSON.stringify(oldByKey.get(rule_identity(next))) !== JSON.stringify(next)) {
      const { kind: _kind, owner: _owner, ...rule } = next;
      units.push({ domain: "css", kind: "rule", ruleKey: next.ruleKey, scopes: next.scopes, rule });
    }
    return units;
  };
  const publish_rules = (before: PortableDocumentStylesheet, after: PortableDocumentStylesheet): void => {
    const units = changed_units(before, after);
    if (units.length === 1) commit(units[0]!);
    else if (units.length > 1) commit({ domain: "css", kind: "batch", operations: units });
  };
  const selector_key = (selector: string): string => "sel:" + canonical_css_selector(selector);
  const rule = (rawKey: string, rawSelector: string, scopes: readonly string[]): DocumentCssRuleHandle => {
    const ruleKey = managed_css_rule_key(rawKey);
    const selector = canonical_css_selector(rawSelector);
    if (!ruleKey || !selector) throw new TypeError("Document CSS rule key and selector must be nonempty.");
    if ((ruleKey.startsWith("stylesheet:") || ruleKey.startsWith("nested:"))) throw new TypeError("The stylesheet: rule key prefix is reserved for parsed CSS rules.");
    const write = (property: string, value: DocumentCssValue): void => {
      const before = read();
      const after = set_portable_document_declaration(before, ruleKey, selector, css_property(property),
        value === undefined ? undefined : css_declaration(value), scopes);
      publish_rules(before, after);
    };
    const api: DocumentCssRuleHandle = {
      ruleKey, selector,
      set: new Proxy({} as DocumentCssRuleHandle["set"], { get: (_target, key) => {
        if (key === "var") return (name: string, value: DocumentCssValue) => {
          const normalized = normalize_css_var_name(name);
          if (normalized) write(normalized, value);
        };
        return typeof key === "string" ? (value: DocumentCssValue) => write(key, value) : undefined;
      } }),
      setProp: (property, value) => { write(property, value); },
      remove: (property) => { write(property, undefined); },
      clear: () => { commit({ domain: "css", kind: "rule", ruleKey, scopes }); },
      drop: () => { commit({ domain: "css", kind: "rule", ruleKey, scopes }); },
      setMany: (map: CssMap) => {
        const normalized = normalize_css_map(map);
        const before = read();
        let after = before;
        visit_structured_css(normalized, selector, scopes, (target, context, property, value, address) => {
          const key = address.length === 0 ? ruleKey : typeof target === "string" ? selector_key(target) : "nested:" + JSON.stringify([ruleKey, ...address]);
          after = set_portable_document_declaration(after, key, target, property, value, context);
        }, resolveSubject);
        publish_rules(before, after);
      },
    };
    return api;
  };
  const vars: DocumentCssHandle["var"] = {
    name: (name) => normalize_css_var_name(name),
    key: (name) => {
      const normalized = normalize_css_var_name(name);
      if (!normalized) throw new TypeError("Invalid CSS variable name.");
      return `var(${normalized})`;
    },
    set: (name, value) => {
      const normalized = normalize_css_var_name(name);
      if (normalized) rule(VAR_RULE_KEY, ":root", []).setProp(normalized, value);
    },
    value: (name) => {
      const normalized = normalize_css_var_name(name);
      return normalized === undefined ? undefined : varDeclarations().find(([key]) => key === normalized)?.[1];
    },
    remove: (name) => {
      const normalized = normalize_css_var_name(name);
      if (normalized) rule(VAR_RULE_KEY, ":root", []).remove(normalized);
    },
    clear: () => { commit({ domain: "css", kind: "rule", ruleKey: VAR_RULE_KEY, scopes: [] }); },
    list: () => varDeclarations().map(([key]) => key).sort() as `--${string}`[],
  };
  const scoped = (scopes: readonly string[]): DocumentCssRuleFacade => ({
    rule: (key, selector) => rule(key, selector, scopes),
    sel: (selector) => rule(selector_key(selector), selector, scopes),
    var: vars,
    scope: (_name, atRule) => scoped([...scopes, managed_css_group_header(atRule)]),
    media: (query) => scoped([...scopes, managed_css_group_header(mediaToAtRule(query))]),
    supports: (condition) => scoped([...scopes, managed_css_group_header(convertSupportsToAtRule(condition))]),
    layer: (name) => scoped([...scopes, `@layer ${trim_managed_css(name)}`]),
  });
  const root = scoped([]);
  const atProperty: DocumentCssHandle["atProperty"] = {
    register: (input: PropertyInput) => {
      const definition = canonical_property_registration(input);
      commit({ domain: "css", kind: "property", name: definition.name, definition });
    },
    registerMany: (inputs: readonly PropertyInput[]) => {
      const definitions = inputs.map(canonical_property_registration);
      if (definitions.length) commit({ domain: "css", kind: "batch", operations: definitions.map((definition) =>
        ({ domain: "css", kind: "property", name: definition.name, definition })) });
    },
    unregister: (name: CssCustomPropName) => { commit({ domain: "css", kind: "property", name }); },
    has: (name: CssCustomPropName) => properties().some((item) => item.name === name),
    get: (name: CssCustomPropName): PropertyRegistration | undefined => properties().find((item) => item.name === name),
  };
  const keyframes: DocumentCssHandle["keyframes"] = {
    set: (input: KeyframesInput) => {
      const definition = encode_document_keyframes(canonical_keyframes_definition(input));
      commit({ domain: "css", kind: "keyframes", name: definition.name, definition });
    },
    setMany: (inputs: readonly KeyframesInput[]) => {
      const definitions = inputs.map(input => encode_document_keyframes(canonical_keyframes_definition(input)));
      if (definitions.length) commit({ domain: "css", kind: "batch", operations: definitions.map(definition =>
        ({ domain: "css", kind: "keyframes", name: definition.name, definition })) });
    },
    delete: (name: string) => { commit({ domain: "css", kind: "keyframes", name: trim_managed_css(name) }); },
    has: (name: string) => frames().some((item) => item.name === trim_managed_css(name)),
    get: (name: string): KeyframesDef | undefined => {
      const definition = frames().find(item => item.name === trim_managed_css(name));
      return definition === undefined ? undefined : decode_document_keyframes(definition);
    },
  };
  return Object.freeze({ ...root, var: vars, atProperty, keyframes,
    stylesheet: (cssText: string): void => {
      commit({ domain: "css", kind: "replace", stylesheet: opaque_document_stylesheet(cssText) });
    },
    drop: (ruleKey: string) => {
      const units = rules().filter((item) => item.ruleKey === managed_css_rule_key(ruleKey)).map((item): LiveMapCssUnitOp =>
        ({ domain: "css", kind: "rule", ruleKey: item.ruleKey, scopes: item.scopes }));
      if (units.length === 1) commit(units[0]!);
      else if (units.length > 1) commit({ domain: "css", kind: "batch", operations: units });
    },
    clearAll: () => { commit({ domain: "css", kind: "clear-all" }); },
    has: (ruleKey: string) => rules().some((item) => item.ruleKey === managed_css_rule_key(ruleKey)),
    list: () => [...new Set(rules().map((item) => item.ruleKey))].sort(),
    get: (ruleKey: string) => {
      const matches = rules();
      const item = matches.find((rule) => rule.ruleKey === managed_css_rule_key(ruleKey) && rule.scopes.length === 0)
        ?? matches.find((rule) => rule.ruleKey === managed_css_rule_key(ruleKey));
      return item === undefined ? undefined : render_document_css_rule(item);
    },
    snapshot: () => render_portable_document_stylesheet(read()),
  });
}
