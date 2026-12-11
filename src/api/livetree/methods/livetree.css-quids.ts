import { mediaToAtRule, convertSupportsToAt } from "../../../internal/css/global-css-scopes.js";
import { visit_structured_css } from "../../../internal/css/structured-css.js";
import { lookup_document_quad_internal } from "../../livemap/livemap.document.quad.js";
import { css_declaration, css_property } from "../../../core/css-map.js";
import { normalizeName, normalizeSpec } from "./anim.js";
import { css_subject, scope_css_selector, render_css_selector } from "../../../internal/css/relative-selector.js";
import { assert_mutation_publication_available } from "../lifecycle/mutation-publication.js";
// css-for-quid.ts


import { normalize_css_key } from "../../transform/utils/attrs-utils/normalize-css.js";
import { CssTreeHandle, CssHandleBase, StyleHandle, CssKey, MediaQueryInput, SupportsQueryInput, CssRuleFacade } from "../../../types/css.types.js";
import { LiveTree } from "../livetree.js";
import { CssRuntimeManager } from "../managers/css-manager.js";
import { bound_document_css_api, bound_document_css_for_tree } from "../managers/bound-document-css.js";
import { make_style_get_many, make_style_getter, StyleGetMany, StyleGetter, StyleGetterAdapters } from "../managers/style-getter.js";
import { prepare_style_map, make_css_var_facade, make_style_setter, StyleSetter, StyleSetterAdapters } from "../managers/style-setter.js";
import type { NormalizedCssMap } from "../../../core/css-map.js";
import { PERSISTED_QUID_LENGTH } from "../../../core/hson-node-quid.js";
import { active_subject_for_tree, attached_subject_for_tree, default_livetree_runtime, runtime_for_tree } from "../runtime/livetree-runtime.js";

function manager_for_host(host: LiveTree): CssRuntimeManager {
  const runtime = runtime_for_tree(host);
  return CssRuntimeManager.forRuntime(runtime, {
    claimAmbientDocument: runtime === default_livetree_runtime(),
  });
}

function assert_css_write_available(host: LiveTree, quid: string): void {
  attached_subject_for_tree(host)?.assertActive();
  const runtime = runtime_for_tree(host);
  const subject = runtime.quidToNode.get(quid);
  if (subject) assert_mutation_publication_available(subject);
}

function api_for_host(host: LiveTree): CssRuleFacade & ReturnType<typeof CssRuntimeManager.apiForRuntime> {
  return CssRuntimeManager.apiForRuntime(runtime_for_tree(host));
}

function cache_surface_value<TValue>(
  target: object,
  key: string,
  value: TValue,
): TValue {
  Object.defineProperty(target, key, {
    configurable: true,
    enumerable: true,
    value,
    writable: true,
  });
  return value;
}

/** Prepare every recursive branch before any runtime rule or identity is written. */
function prepare_tree_css(
  host: LiveTree, quid: string, selector: string, map: NormalizedCssMap,
  apply: (property: string, value: string | undefined) => void,
  scopeKey = "", ruleApi: CssRuleFacade = manager_for_host(host).ownedRulesForQuid(quid),
): () => void {
  const writes: (() => void)[] = [];
  visit_structured_css(map, selector, [], (targetSelector, scopes, property, value) => {
    const target = render_css_selector(targetSelector);
    if (target === selector && scopes.length === 0) { writes.push(() => apply(property, value)); return; }
    let api = ruleApi, key = scopeKey;
    for (const header of scopes) {
      api = api.media(header);
      key = joinScopeKey(key, scopeKeyFor("media", header));
    }
    const handle = api.rule(selectorRuleKey(host, quid, target, key), target);
    writes.push(() => handle.setProp(property, value));
  }, name => {
    const binding = bound_document_css_for_tree(host);
    const subject = binding && lookup_document_quad_internal(binding.document, name);
    return subject === undefined ? undefined : { subject: css_subject("runtime", subject.quid), steps: [] };
  });
  return () => { assert_css_write_available(host, quid); for (const write of writes) write(); };
}

const mkCssQuidAdapter = (host: LiveTree, mgr: CssRuntimeManager, quid: string): StyleSetterAdapters => ({
  prepareStructured: map => prepare_tree_css(host, quid, quidSelector(quid, mgr), map,
    (property, value) => value === undefined ? mgr.unsetForQuid(quid, normalize_css_key(property)) : mgr.setForQuid(quid, normalize_css_key(property), value)),
  apply: (property, value) => { assert_css_write_available(host, quid); mgr.setForQuid(quid, property, value); },
  remove: property => { assert_css_write_available(host, quid); mgr.unsetForQuid(quid, property); },
  clear: () => {
    assert_css_write_available(host, quid);
    mgr.clearQuid(quid);
    mgr.dropGlobalRulesByPrefix(selectorRuleOwnerKey(host, quid), quid);
  },
});

function quidSelector(quid: string, manager: CssRuntimeManager): string {
  const q = quid.trim();
  if (!q) throw new Error("quid_selector: empty quid");
  return manager.selectorForQuid(q);
}

function resolveSelector(
  quid: string,
  patternRaw: string,
  manager: CssRuntimeManager,
): string {
  const pattern = patternRaw.trim();
  if (!pattern) throw new Error("css.selector: empty selector pattern");

  return scope_css_selector(pattern, quidSelector(quid, manager));
}

function scopeKeyFor(kind: "media" | "supports" | "layer", header: string): string {
  return `${kind}:${header.trim()}`;
}

function joinScopeKey(parent: string, child: string): string {
  const p = parent.trim();
  const c = child.trim();
  if (!p) return c;
  if (!c) return p;
  return `${p}::${c}`;
}


function selectorRuleOwnerKey(
  host: LiveTree,
  quid: string,
  scopeKey = "",
): string {
  // CHANGED: selector rules created from one css handle share an owner prefix.
  // css.clear() can then drop selector/pseudo rules owned by this handle without
  // touching child-node selector rules, which use different QUID ids. Scoped
  // at-rules get their own prefix so base, media, supports, and layer rules do
  // not collide.
  const hostKey = host.id;
  const scope = scopeKey.trim();
  return `${hostKey} ${quid} ${scope ? `${scope} ` : ""}`;
}

function selectorRuleKey(
  host: LiveTree,
  quid: string,
  selector: string,
  scopeKey = "",
): string {
  // CHANGED: selector keys use the resolved selector string plus any at-rule
  // scope. The resolved selector is the actual CSS rule identity; the scope
  // keeps `css.setMany(...)` and `css.media(...).setMany(...)` independent.
  return `${selectorRuleOwnerKey(host, quid, scopeKey)}${selector}`;
}

function mkSelectorStyleGetter(
  host: LiveTree,
  quid: string,
  pattern: string,
  scopeKey = "",
): StyleGetterAdapters {
  const manager = manager_for_host(host);
  const selector = resolveSelector(quid, pattern, manager);
  const ruleKey = selectorRuleKey(host, quid, selector, scopeKey);
  const declarations = () => Object.entries(manager.readGlobalDeclarations(ruleKey, quid) ?? {});
  return {
    normalizeKey: property => property,
    read: property => {
      let native: string;
      try { native = css_property(property); } catch { return undefined; }
      return declarations().find(([key]) => css_property(key) === native)?.[1];
    },
    readMany: () => Object.fromEntries(declarations().map(([key, value]) => {
      const normalized = normalize_css_key(key);
      return [css_property(normalized) === css_property(key) ? normalized : key, value];
    })),
  };
}

function mkSelectorStyleHandle(
  ret: LiveTree,
  quid: string,
  patternRaw: string,
  scopeKey = "",
  ruleApi?: CssRuleFacade,
): StyleHandle<LiveTree> {
  const runtimeRuleApi = ruleApi ?? manager_for_host(ret).ownedRulesForQuid(quid);
  const setter = mkSelectorStyleSetter(ret, quid, patternRaw, scopeKey, runtimeRuleApi);
  const getterAdapters = mkSelectorStyleGetter(ret, quid, patternRaw, scopeKey);
  const getMany = make_style_get_many(getterAdapters);

  return {
    ...setter,
    get get(): StyleGetter {
      return cache_surface_value(this, "get", make_style_getter(getterAdapters));
    },
    getMany,
    get var() {
      return cache_surface_value(this, "var", make_css_var_facade<LiveTree>(
        ret,
        (name, value) => setter.set.var(name, value),
        (name) => getterAdapters.read(name),
      ));
    },
  };
}

function mkSelectorStyleSetter(
  ret: LiveTree,
  quid: string,
  patternRaw: string,
  scopeKey = "",
  ruleApi?: CssRuleFacade,
): StyleSetter<LiveTree> {
  const selector = resolveSelector(quid, patternRaw, manager_for_host(ret));
  return mkResolvedSelectorStyleSetter(ret, quid, selector, scopeKey, ruleApi);
}

/** Keep the resolved receiver and canonical selector/scope key through every branch. */
function mkResolvedSelectorStyleSetter(
  ret: LiveTree,
  quid: string,
  selector: string,
  scopeKey = "",
  ruleApi?: CssRuleFacade,
): StyleSetter<LiveTree> {
  const runtimeRuleApi = ruleApi ?? manager_for_host(ret).ownedRulesForQuid(quid);
  // CHANGED: setter and getter must address the selector rule by the same
  // resolved selector+scope key.
  const ruleKey = selectorRuleKey(ret, quid, selector, scopeKey);

  const handle = runtimeRuleApi.rule(ruleKey, selector);

  return make_style_setter<LiveTree>(ret, {
    prepareStructured: map => prepare_tree_css(ret, quid, selector, map,
      (property, value) => handle.setProp(property, value), scopeKey, runtimeRuleApi),
    apply: (property, value) => { assert_css_write_available(ret, quid); handle.setProp(property, value); },
    remove: property => { assert_css_write_available(ret, quid); handle.remove(property); },
    clear: () => {
      assert_css_write_available(ret, quid);
      handle.clear();
    },
  });
}

function mkScopedQuidStyleHandle(
  ret: LiveTree,
  quid: string,
  scopeKey: string,
  ruleApi: CssRuleFacade,
): CssHandleBase<LiveTree> {
  const gcss = api_for_host(ret);
  const manager = manager_for_host(ret);
  const selector = resolveSelector(quid, "&", manager);
  const ruleKey = selectorRuleKey(ret, quid, selector, scopeKey);
  const handle = ruleApi.rule(ruleKey, selector);

  const setter = make_style_setter<LiveTree>(ret, {
    prepareStructured: map => prepare_tree_css(ret, quid, selector, map,
      (property, value) => handle.setProp(property, value), scopeKey, ruleApi),
    apply: (property, value) => { assert_css_write_available(ret, quid); handle.setProp(property, value); },
    remove: property => { assert_css_write_available(ret, quid); handle.remove(property); },
    clear: () => {
      assert_css_write_available(ret, quid);
      handle.clear();
      manager.dropGlobalRulesByPrefix(selectorRuleOwnerKey(ret, quid, scopeKey), quid);
    },
  });

  const getterAdapters = mkSelectorStyleGetter(ret, quid, "&", scopeKey);
  const getMany = make_style_get_many(getterAdapters);

  return {
    ...setter,
    get get(): StyleGetter {
      return cache_surface_value(this, "get", make_style_getter(getterAdapters));
    },
    getMany,
    get var() {
      return cache_surface_value(this, "var", make_css_var_facade<LiveTree>(
        ret,
        (name, value) => setter.set.var(name, value),
        (name) => getterAdapters.read(name),
      ));
    },
    atProperty: gcss.atProperty,
    keyframes: gcss.keyframes,
    get anim() {
      return cache_surface_value(this, "anim", manager.animForQuids([quid], () => assert_css_write_available(ret, quid)));
    },
    selector: (pattern: string) => mkSelectorStyleHandle(ret, quid, pattern, scopeKey, ruleApi),
    media: (query: MediaQueryInput) => mkScopedQuidStyleHandle(ret, quid, joinScopeKey(scopeKey, scopeKeyFor("media", mediaToAtRule(query))), ruleApi.media(query)),
    supports: (cond: SupportsQueryInput) => mkScopedQuidStyleHandle(ret, quid, joinScopeKey(scopeKey, scopeKeyFor("supports", convertSupportsToAt(cond))), ruleApi.supports(cond)),
    layer: (layerName: string) => mkScopedQuidStyleHandle(ret, quid, joinScopeKey(scopeKey, scopeKeyFor("layer", layerName)), ruleApi.layer(layerName)),
  };
}

function make_getter_for_quid(mgr: CssRuntimeManager, quid: string): StyleGetter {
  return make_style_getter({
    read: (propCanon) => mgr.getForQuid(quid, propCanon),
    readMany: () => mgr.getAllForQuid(quid) ?? {},
  });
}

function scopedMethods(
  ret: LiveTree,
  quid: string,
) {
  const gcss = manager_for_host(ret).ownedRulesForQuid(quid);

  return {
    media: (query: MediaQueryInput) => mkScopedQuidStyleHandle(ret, quid, scopeKeyFor("media", mediaToAtRule(query)), gcss.media(query)),
    supports: (cond: SupportsQueryInput) => mkScopedQuidStyleHandle(ret, quid, scopeKeyFor("supports", convertSupportsToAt(cond)), gcss.supports(cond)),
    layer: (layerName: string) => mkScopedQuidStyleHandle(ret, quid, scopeKeyFor("layer", layerName), gcss.layer(layerName)),
  };
}

/** Global and snapshot access do not demand subject identity. Subject capabilities
 * delegate lazily to the existing QUID-authorized handle. */
export function css_for_tree(host: LiveTree): CssTreeHandle {
  let scoped: CssTreeHandle | undefined;
  let global: ReturnType<typeof bound_document_css_api> | undefined;
  // Retain document authority even before the global namespace is resolved.
  // Its capability enforces revocation; losing correspondence cannot authorize
  // runtime-global fallback. A current binding still permits legitimate rebinding.
  let documentBinding = bound_document_css_for_tree(host);
  const withQuid = (): CssTreeHandle => {
    scoped ??= css_for_quid(host, host.quid);
    return scoped;
  };
  // Every canonical QUID has the same token shape and width. Prepare the cold
  // subject path with that shape before demanding identity; this spelling is
  // never issued, stored or published. Warm handles prepare in their own setter.
  const preparationQuid = "0".repeat(PERSISTED_QUID_LENGTH);
  const setMany: CssTreeHandle["setMany"] = map => {
    if (!scoped) {
      const prepared = prepare_style_map(map, mkCssQuidAdapter(host, manager_for_host(host), preparationQuid));
      const hasWrite = (value: NormalizedCssMap): boolean => Object.values(value).some(item =>
        typeof item === "string" || item !== undefined && hasWrite(item));
      // No subject identity is needed to delete from an untouched contribution.
      const subject = active_subject_for_tree(host);
      if (!hasWrite(prepared) && subject.$_meta?.quid === undefined) {
        assert_mutation_publication_available(subject);
        return host;
      }
    }
    return withQuid().setMany(map);
  };
  // Author values must qualify before resolving the identity-bearing receiver.
  const setter = make_style_setter(host, {
    apply: (property, value) => { withQuid().setProp(property, value); },
    remove: property => {
      const subject = active_subject_for_tree(host);
      if (scoped || subject.$_meta?.quid !== undefined) withQuid().remove(property);
      else assert_mutation_publication_available(subject);
    },
    clear: () => { withQuid().clear(); },
  });
  const variables = make_css_var_facade(host,
    (name, value) => setter.set.var(name, value),
    name => {
      const subject = active_subject_for_tree(host);
      return scoped || subject.$_meta?.quid !== undefined ? withQuid().var.value(name) : undefined;
    });
  const animation: CssTreeHandle["anim"] = {
    begin: spec => { const prepared = normalizeSpec(spec); return withQuid().anim.begin(prepared); },
    restart: spec => { const prepared = normalizeSpec(spec); return withQuid().anim.restart(prepared); },
    beginName: name => { const prepared = normalizeName(name); return withQuid().anim.beginName(prepared); },
    restartName: name => { const prepared = normalizeName(name); return withQuid().anim.restartName(prepared); },
    setPlayState: state => { css_declaration(state); return withQuid().anim.setPlayState(state); },
    end: mode => withQuid().anim.end(mode),
    pause: () => withQuid().anim.pause(),
    resume: () => withQuid().anim.resume(),
  };
  const selector = (pattern: string): StyleHandle<LiveTree> => {
    if (!scoped) resolveSelector(preparationQuid, pattern, manager_for_host(host));
    return withQuid().selector(pattern);
  };
  const snapshot = (): string => {
    const documentCss = bound_document_css_for_tree(host)?.document.css.snapshot() ?? "";
    const runtimeCss = manager_for_host(host).renderCss();
    return documentCss && runtimeCss ? `${documentCss}\n\n${runtimeCss}` : documentCss || runtimeCss;
  };
  return new Proxy({} as CssTreeHandle, {
    get(_target, key) {
      if (key === "global") {
        const binding = bound_document_css_for_tree(host) ?? documentBinding;
        if (binding !== undefined) {
          if (global === undefined && !binding.active) {
            throw new Error("Document CSS continuation binding has been disposed.");
          }
          documentBinding = binding;
          return global ??= bound_document_css_api(binding);
        }
        return global ??= api_for_host(host);
      }
      if (key === "snapshot") return snapshot;
      if (key === "setMany") return setMany;
      if (key === "set") return setter.set;
      if (key === "setProp") return setter.setProp;
      if (key === "var") return variables;
      if (key === "anim") return animation;
      if (key === "selector") return selector;
      return Reflect.get(withQuid(), key);
    },
    ownKeys: () => Reflect.ownKeys(withQuid()),
    getOwnPropertyDescriptor(_target, key) {
      if (key === "global") return { configurable: true, enumerable: true, get: () => host.css.global };
      if (key === "snapshot") return { configurable: true, enumerable: true, value: snapshot };
      return Reflect.getOwnPropertyDescriptor(withQuid(), key);
    },
  });
}

/**
 * Create a stylesheet-backed handle for one QUID.
 *
 * @param quid QUID to target.
 * @returns A `CssHandle` targeting exactly one QUID.
 */

export function css_for_quid(host: LiveTree, quid: string): CssTreeHandle {
  const mgr = manager_for_host(host);
  const id = quid.trim();
  const setter = make_style_setter<LiveTree>(host, mkCssQuidAdapter(host, mgr, id));

  return {
    ...setter,
    get get(): StyleGetter {
      return cache_surface_value(this, "get", make_getter_for_quid(mgr, id));
    },
    getMany: () => mgr.getAllForQuid(id) ?? {},
    get var() {
      return cache_surface_value(this, "var", make_css_var_facade<LiveTree>(
        host,
        (name, value) => setter.set.var(name, value),
        (name) => mgr.getForQuid(id, name),
      ));
    },
    atProperty: mgr.atProperty,
    keyframes: mgr.keyframes,
    get global() {
      const binding = bound_document_css_for_tree(host);
      return cache_surface_value(this, "global", binding === undefined
        ? CssRuntimeManager.apiForRuntime(runtime_for_tree(host))
        : bound_document_css_api(binding));
    },
    snapshot: () => {
      const documentCss = bound_document_css_for_tree(host)?.document.css.snapshot() ?? "";
      const runtimeCss = mgr.renderCss();
      return documentCss && runtimeCss ? `${documentCss}\n\n${runtimeCss}` : documentCss || runtimeCss;
    },
    get anim() {
      return cache_surface_value(this, "anim", mgr.animForQuids([id], () => assert_css_write_available(host, id)));
    },
    selector: (pattern: string) => mkSelectorStyleHandle(host, id, pattern),
    ...scopedMethods(host, id),
  };
}
