import { lookup_document_quad_internal } from "../livemap/livemap.document.quad.js";
import { css_subject } from "../../internal/css/relative-selector.js";
import {
  active_subject_for_tree,
} from "./runtime/livetree-runtime.js";
import { canonical_attr_is_flag } from "../../core/public-attr-transitions.js";
import type { CanonicalPublicAttrs, Primitive } from "../../core/types.js";
import type {
  LiveMapDocumentAttributeValue,
  LiveMapDocumentAttrs,
} from "../../types/livemap.types.js";
import { document_binding_for_node, type DocumentBoundAttrsMutation } from "./lifecycle/document-binding-state.js";
import { parent_for_node } from "./lifecycle/graph-ownership.js";
import type { LiveTree } from "./livetree.js";
import type { DocumentCssHandle, DocumentCssValue } from "../../types/document-css.types.js";
import type { CssMap, CssMapInputCheck } from "../../core/style.types.js";
import { make_livemap_document_css } from "../livemap/livemap.css.js";
import { commit_document_css_internal, document_css_state_internal } from "../livemap/livemap.libraries.js";
import { bound_document_css_for_tree } from "./managers/bound-document-css.js";
import { echo_document_authority_for } from "../echo/echo.document-authority-registry.js";
import {
  livetree_flag_values,
  normalize_livetree_attr_name,
  normalize_livetree_attr_value,
  normalize_livetree_attrs_input,
  normalize_livetree_drop_names,
  normalize_livetree_flag_names,
} from "./managers/attr-handle.js";

export type AsyncLiveTreeAttrs<TOwner extends LiveTree> = Readonly<{
  set(name: string, value: LiveMapDocumentAttributeValue): Promise<AsyncLiveTree<TOwner>>;
  setMany(values: LiveMapDocumentAttrs): Promise<AsyncLiveTree<TOwner>>;
  drop(name: string): Promise<AsyncLiveTree<TOwner>>;
  dropMany(names: readonly string[]): Promise<AsyncLiveTree<TOwner>>;
  clear(): Promise<AsyncLiveTree<TOwner>>;
  replace(values: LiveMapDocumentAttrs): Promise<AsyncLiveTree<TOwner>>;
}>;

export type AsyncLiveTreeFlags<TOwner extends LiveTree> = Readonly<{
  set(...names: string[]): Promise<AsyncLiveTree<TOwner>>;
  clear(...names: string[]): Promise<AsyncLiveTree<TOwner>>;
}>;

export type AsyncLiveTreeId<TOwner extends LiveTree> = Readonly<{
  set(value: string): Promise<AsyncLiveTree<TOwner>>;
  clear(): Promise<AsyncLiveTree<TOwner>>;
}>;

export type AsyncLiveTreeClasslist<TOwner extends LiveTree> = Readonly<{
  set(value: string | readonly string[]): Promise<AsyncLiveTree<TOwner>>;
  add(...names: string[]): Promise<AsyncLiveTree<TOwner>>;
  remove(...names: string[]): Promise<AsyncLiveTree<TOwner>>;
  toggle(name: string, force?: boolean): Promise<AsyncLiveTree<TOwner>>;
  clear(): Promise<AsyncLiveTree<TOwner>>;
}>;

export type AsyncLiveTreeText<TOwner extends LiveTree> = Readonly<{
  set(value: Primitive): Promise<AsyncLiveTree<TOwner>>;
  add(value: Primitive): Promise<AsyncLiveTree<TOwner>>;
  insert(index: number, value: Primitive): Promise<AsyncLiveTree<TOwner>>;
}>;

export type AsyncLiveTreeForm<TOwner extends LiveTree> = Readonly<{
  setValue(value: string): Promise<AsyncLiveTree<TOwner>>;
  setChecked(value: boolean): Promise<AsyncLiveTree<TOwner>>;
}>;

export type AsyncLiveTreeCssRule<TOwner extends LiveTree> = Readonly<{
  setProp(property: string, value: DocumentCssValue): Promise<AsyncLiveTree<TOwner>>;
  setMany<const T extends CssMap>(values: T & CssMapInputCheck<NoInfer<T>>): Promise<AsyncLiveTree<TOwner>>;
  remove(property: string): Promise<AsyncLiveTree<TOwner>>;
  clear(): Promise<AsyncLiveTree<TOwner>>;
  drop(): Promise<AsyncLiveTree<TOwner>>;
}>;

/** One completed document stylesheet transition through the owning authority. */
export type AsyncLiveTreeCssGlobal<TOwner extends LiveTree> = Readonly<{
  edit(write: (css: DocumentCssHandle) => void): Promise<AsyncLiveTree<TOwner>>;
  stylesheet(text: string): Promise<AsyncLiveTree<TOwner>>;
  clearAll(): Promise<AsyncLiveTree<TOwner>>;
  rule(key: string, selector: string): AsyncLiveTreeCssRule<TOwner>;
  sel(selector: string): AsyncLiveTreeCssRule<TOwner>;
}>;

/** Explicit Promise-settled exact document-authoring context for one LiveTree. */
export interface AsyncLiveTree<TOwner extends LiveTree = LiveTree> {
  readonly attrs: AsyncLiveTreeAttrs<TOwner>;
  readonly flags: AsyncLiveTreeFlags<TOwner>;
  readonly id: AsyncLiveTreeId<TOwner>;
  readonly classlist: AsyncLiveTreeClasslist<TOwner>;
  readonly text: AsyncLiveTreeText<TOwner>;
  readonly form: AsyncLiveTreeForm<TOwner>;
  readonly css: Readonly<{ global: AsyncLiveTreeCssGlobal<TOwner> }>;
  readonly sync: TOwner;
  empty(): Promise<AsyncLiveTree<TOwner>>;
  remove(): Promise<void>;
}

class AsyncLiveTreeImplementation<TOwner extends LiveTree> implements AsyncLiveTree<TOwner> {
  public readonly attrs: AsyncLiveTreeAttrs<TOwner>;
  public readonly flags: AsyncLiveTreeFlags<TOwner>;
  public readonly id: AsyncLiveTreeId<TOwner>;
  public readonly classlist: AsyncLiveTreeClasslist<TOwner>;
  public readonly text: AsyncLiveTreeText<TOwner>;
  public readonly form: AsyncLiveTreeForm<TOwner>;
  public readonly css: Readonly<{ global: AsyncLiveTreeCssGlobal<TOwner> }>;

  public constructor(private readonly owner: TOwner) {
    const fluent = (operation: () => void | Promise<void>): Promise<AsyncLiveTree<TOwner>> => {
      try {
        return Promise.resolve(operation()).then(() => this);
      } catch (cause) {
        return Promise.reject(cause);
      }
    };

    const editCss: AsyncLiveTreeCssGlobal<TOwner>["edit"] = (write) => fluent(async () => {
      const binding = bound_document_css_for_tree(owner);
      if (binding === undefined || !binding.active) throw new Error("Async document CSS requires an active bound document.");
      const build = () => {
        let operation: import("../../types/livemap.types.js").LiveMapCssOp | undefined;
        const css = make_livemap_document_css(
          () => document_css_state_internal(binding.document),
          (next) => {
            if (operation !== undefined) throw new Error("Async CSS edit must produce one semantic transition.");
            operation = next;
          },
          name => {
            const subject = lookup_document_quad_internal(binding.document, name);
            return subject === undefined ? undefined : { subject: css_subject("runtime", subject.quid), steps: [] };
          },
        );
        const returned: unknown = write(css);
        if (returned instanceof Promise) throw new Error("Async CSS edit callback must complete synchronously.");
        return operation;
      };
      if (binding.hosted) {
        const authority = echo_document_authority_for(binding.document);
        if (authority === undefined) throw new Error("Hosted document CSS authority is unavailable.");
        await authority.enqueue(() => {
          const assertCurrent = (): void => {
            if (!binding.active || bound_document_css_for_tree(owner) !== binding) {
              throw new Error("Async document CSS requires an active bound document.");
            }
            if (echo_document_authority_for(binding.document) !== authority) {
              throw new Error("Hosted document CSS authority is unavailable.");
            }
          };
          assertCurrent(); // The binding may have been revoked while this write waited.
          const operation = build();
          assertCurrent(); // A synchronous author callback can dispose its own binding.
          return operation === undefined ? undefined : { name: "document.css", payload: { operation } };
        });
      } else {
        const operation = build();
        if (!binding.active || bound_document_css_for_tree(owner) !== binding) {
          throw new Error("Async document CSS requires an active bound document.");
        }
        if (operation !== undefined) commit_document_css_internal(binding.document, operation);
      }
    });
    const cssRule = (select: (css: DocumentCssHandle) => ReturnType<DocumentCssHandle["rule"]>): AsyncLiveTreeCssRule<TOwner> => Object.freeze({
      setProp: (property, value) => editCss((css) => { select(css).setProp(property, value); }),
      setMany: (values: Parameters<ReturnType<DocumentCssHandle["rule"]>["setMany"]>[0]) =>
        editCss((css) => { select(css).setMany(values); }),
      remove: (property) => editCss((css) => { select(css).remove(property); }),
      clear: () => editCss((css) => { select(css).clear(); }),
      drop: () => editCss((css) => { select(css).drop(); }),
    });
    this.css = Object.freeze({ global: Object.freeze({
      edit: editCss,
      stylesheet: (text: string) => editCss((css) => { css.stylesheet(text); }),
      clearAll: () => editCss((css) => { css.clearAll(); }),
      rule: (key: string, selector: string) => cssRule((css) => css.rule(key, selector)),
      sel: (selector: string) => cssRule((css) => css.sel(selector)),
    }) });

    const attrs = (mutation: DocumentBoundAttrsMutation, local: () => void): Promise<AsyncLiveTree<TOwner>> =>
      fluent(async () => {
        const binding = document_binding_for_node(active_subject_for_tree(owner));
        if (binding !== undefined) await binding.delegateAttrsAsync(mutation);
        else local();
      });

    const attrSet = (name: string, value: LiveMapDocumentAttributeValue, operation: string): Promise<AsyncLiveTree<TOwner>> =>
      fluent(async () => {
        const key = normalize_livetree_attr_name(owner, name, operation);
        const decoded = normalize_livetree_attr_value(owner, key, value, operation);
        const binding = document_binding_for_node(active_subject_for_tree(owner));
        if (binding !== undefined) await binding.delegateAttrsAsync({ kind: "set", name: key, value: decoded });
        else owner.attrs.set(key, decoded);
      });

    const attrDrop = (name: string, operation: string): Promise<AsyncLiveTree<TOwner>> =>
      fluent(async () => {
        const key = normalize_livetree_attr_name(owner, name, operation);
        const binding = document_binding_for_node(active_subject_for_tree(owner));
        if (binding !== undefined) await binding.delegateAttrsAsync({ kind: "drop", name: key });
        else owner.attrs.drop(key);
      });

    this.attrs = Object.freeze({
      set: (name, value) => attrSet(name, value, "set"),
      setMany: (values) => fluent(async () => {
        const normalized = normalize_livetree_attrs_input(owner, values, "setMany");
        const binding = document_binding_for_node(active_subject_for_tree(owner));
        if (binding !== undefined) await binding.delegateAttrsAsync({ kind: "setMany", values: normalized });
        else owner.attrs.setMany(normalized);
      }),
      drop: (name) => attrDrop(name, "drop"),
      dropMany: (names) => fluent(async () => {
        const normalized = normalize_livetree_drop_names(owner, names, "dropMany");
        const binding = document_binding_for_node(active_subject_for_tree(owner));
        if (binding !== undefined) await binding.delegateAttrsAsync({ kind: "dropMany", names: normalized });
        else owner.attrs.dropMany(normalized);
      }),
      clear: () => attrs({ kind: "clear" }, () => { owner.attrs.clear(); }),
      replace: (values) => fluent(async () => {
        const normalized = normalize_livetree_attrs_input(owner, values, "replace");
        const binding = document_binding_for_node(active_subject_for_tree(owner));
        if (binding !== undefined) await binding.delegateAttrsAsync({ kind: "replace", values: normalized });
        else owner.attrs.replace(normalized);
      }),
    });

    this.flags = Object.freeze({
      set: (...names) => fluent(async () => {
        const normalized = normalize_livetree_flag_names(owner, names, "flags.set", true);
        const binding = document_binding_for_node(active_subject_for_tree(owner));
        if (binding !== undefined) await binding.delegateAttrsAsync({ kind: "setMany", values: livetree_flag_values(normalized) });
        else owner.flags.set(...normalized);
      }),
      clear: (...names) => fluent(async () => {
        const normalized = normalize_livetree_flag_names(owner, names, "flags.clear", true);
        const binding = document_binding_for_node(active_subject_for_tree(owner));
        if (binding !== undefined) {
          await binding.delegateAttrsAsync({
            kind: "transform",
            apply: (current: CanonicalPublicAttrs) => ({
              kind: "dropMany",
              names: normalized.filter((name) => canonical_attr_is_flag(current, name)),
            }),
          });
        } else owner.flags.clear(...normalized);
      }),
    });

    this.id = Object.freeze({
      set: (value) => attrSet("id", value, "id.set"),
      clear: () => attrDrop("id", "id.clear"),
    });

    const classTransform = (
      operation: (current: Set<string>) => Set<string>,
    ): Promise<AsyncLiveTree<TOwner>> => attrs({
      kind: "transform",
      apply: (current) => {
        const raw = typeof current.class === "string" ? current.class : "";
        const next = [...operation(new Set(raw.split(/\s+/).filter(Boolean)))].filter(Boolean).join(" ").trim();
        return next.length === 0
          ? { kind: "drop", name: "class" }
          : { kind: "set", name: "class", value: next };
      },
    }, () => {
      const raw = owner.attrs.get("class");
      const current = typeof raw === "string" ? raw : "";
      const next = [...operation(new Set(current.split(/\s+/).filter(Boolean)))].filter(Boolean).join(" ").trim();
      if (next.length === 0) owner.attrs.drop("class");
      else owner.attrs.set("class", next);
    });

    this.classlist = Object.freeze({
      set: (value) => {
        const next = (typeof value === "string" ? value : value.filter(Boolean).join(" ")).trim();
        return next.length === 0 ? attrDrop("class", "classlist.set") : attrSet("class", next, "classlist.set");
      },
      add: (...names) => classTransform((current) => {
        for (const name of names) if (name) current.add(name);
        return current;
      }),
      remove: (...names) => classTransform((current) => {
        for (const name of names) if (name) current.delete(name);
        return current;
      }),
      toggle: (name, force) => classTransform((current) => {
        const shouldHave = force === undefined ? !current.has(name) : force;
        if (shouldHave) current.add(name);
        else current.delete(name);
        return current;
      }),
      clear: () => attrDrop("class", "classlist.clear"),
    });

    const text = (kind: "set" | "add", value: Primitive): Promise<AsyncLiveTree<TOwner>> => fluent(async () => {
      const binding = document_binding_for_node(active_subject_for_tree(owner));
      if (binding !== undefined) await binding.delegateTextAsync({ kind, value });
      else owner.text[kind](value);
    });
    this.text = Object.freeze({
      set: (value) => text("set", value),
      add: (value) => text("add", value),
      insert: (index, value) => fluent(async () => {
        const binding = document_binding_for_node(active_subject_for_tree(owner));
        if (binding !== undefined) await binding.delegateTextAsync({ kind: "insert", index, value });
        else owner.text.insert(index, value);
      }),
    });

    // Cut A preserves these authored-attribute routes, including standalone
    // async use. They do not promise an immediate current native property write.
    this.form = Object.freeze({
      setValue: (value) => attrSet("value", value, "form.setValue"),
      setChecked: (value) => attrSet("checked", value, "form.setChecked"),
    });
    Object.freeze(this);
  }

  /** Explicitly return to projected/runtime synchronous LiveTree concerns. */
  public get sync(): TOwner {
    return this.owner;
  }

  public empty(): Promise<AsyncLiveTree<TOwner>> {
    try {
      const binding = document_binding_for_node(active_subject_for_tree(this.owner));
      const operation = binding !== undefined
        ? binding.delegateEmptyAsync()
        : Promise.resolve(this.owner.empty()).then(() => {});
      return operation.then(() => this);
    } catch (cause) {
      return Promise.reject(cause);
    }
  }

  public remove(): Promise<void> {
    try {
      const binding = document_binding_for_node(active_subject_for_tree(this.owner));
      if (binding !== undefined) return binding.delegateRemoveAsync();
      if (parent_for_node(active_subject_for_tree(this.owner)) === undefined) {
        return Promise.reject(new Error("AsyncLiveTree.remove requires a non-root tree."));
      }
      this.owner.remove();
      return Promise.resolve();
    } catch (cause) {
      return Promise.reject(cause);
    }
  }
}

/** @internal Construct the one facade owned by LiveTree.async. */
export function create_async_livetree_internal<TOwner extends LiveTree>(owner: TOwner): AsyncLiveTree<TOwner> {
  return new AsyncLiveTreeImplementation(owner);
}
