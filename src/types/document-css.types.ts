import type { CssMap, CssMapInputCheck, CssDeclarationValue, AllowedStyleKey } from "../core/style.types.js";
import type { PropertyManager } from "./at-property.types.js";
import type { KeyframesManager } from "./keyframes.types.js";
import type { PropertyRegistration } from "./at-property.types.js";
import type { KeyframeSelector } from "./keyframes.types.js";

/** Graph correspondence supplies these references. Ordinary selector text carries no subjects. */
export type DocumentCssSubject = Readonly<{ space: "portable" | "runtime"; name: string }>;
export type DocumentCssSelector = string | Readonly<{
  subject: DocumentCssSubject | "part-root";
  steps: readonly DocumentCssSelectorStep[];
}>;
export type DocumentCssSelectorStep = Readonly<
  | { kind: "pseudo"; value: string }
  | { kind: "self" | "child" | "descendant"; value: string }
>;

export type DocumentCssDeclarationPairs = readonly (readonly [string, string])[];
export type DocumentCssRuleRecord = Readonly<{
  ruleKey: string;
  selector: DocumentCssSelector;
  scopes: readonly string[];
  declarations: DocumentCssDeclarationPairs;
}>;
export type DocumentCssKeyframesRecord = Readonly<{
  name: string;
  steps: readonly Readonly<{ at: KeyframeSelector; declarations: DocumentCssDeclarationPairs }>[];
}>;

/** Each contribution has its own native position and optional occurrence owner. */
export type DocumentCssOrderEntry = Readonly<{ owner?: DocumentCssSubject } & (
  | ({ kind: "rule" } & DocumentCssRuleRecord)
  | { kind: "property"; definition: PropertyRegistration }
  | { kind: "keyframes"; definition: DocumentCssKeyframesRecord }
  | { kind: "text"; text: string }
)>;

/** Versioned, ordered, DOM-free capture and commit payload. */
export type DocumentCssRecord = Readonly<{
  format: "hson-document-css-2";
  entries: readonly DocumentCssOrderEntry[];
}>;

/** Browser-independent value vocabulary used by document stylesheet authoring. */
export type DocumentCssValue = CssDeclarationValue | undefined;
export type DocumentCssMediaQuery = string | Readonly<{
  maxWidth?: string | number; minWidth?: string | number;
  maxHeight?: string | number; minHeight?: string | number;
  orientation?: "portrait" | "landscape"; hover?: "hover" | "none";
  pointer?: "fine" | "coarse" | "none";
}>;
export type DocumentCssSupportsQuery = string | Readonly<Record<string, string | number | boolean>>;

/** The proxy supports arbitrary CSS property spellings, with a var helper. */
export type DocumentCssSetSurface = Readonly<Record<AllowedStyleKey | (string & {}), (value: DocumentCssValue) => void>
  & { var: (name: string, value: DocumentCssValue) => void }>;

export type DocumentCssRuleHandle = Readonly<{
  readonly ruleKey: string;
  readonly selector: string;
  set: DocumentCssSetSurface;
  setProp: (property: string, value: DocumentCssValue) => void;
  setMany: <const T extends CssMap>(declarations: T & CssMapInputCheck<NoInfer<T>>) => void;
  remove: (property: string) => void;
  clear: () => void;
  drop: () => void;
}>;

export type DocumentCssVarFacade = Readonly<{
  name: (name: string) => `--${string}` | undefined;
  key: (name: string) => `var(--${string})`;
  set: (name: string, value: DocumentCssValue) => void;
  value: (name: string) => string | undefined;
  remove: (name: string) => void;
  clear: () => void;
  list: () => readonly `--${string}`[];
}>;

export type DocumentCssRuleFacade = Readonly<{
  rule: (ruleKey: string, selector: string) => DocumentCssRuleHandle;
  sel: (selector: string) => DocumentCssRuleHandle;
  var: DocumentCssVarFacade;
  scope: (scopeName: string, atRule: string) => DocumentCssRuleFacade;
  media: (query: DocumentCssMediaQuery) => DocumentCssRuleFacade;
  supports: (condition: DocumentCssSupportsQuery) => DocumentCssRuleFacade;
  layer: (name: string) => DocumentCssRuleFacade;
}>;

/** Root-only, document-wide portable stylesheet capability. */
export type DocumentCssHandle = DocumentCssRuleFacade & Readonly<{
  /** Replace the complete managed stylesheet with one opaque text contribution. */
  stylesheet: (cssText: string) => void;
  drop: (ruleKey: string) => void;
  clearAll: () => void;
  has: (ruleKey: string) => boolean;
  list: () => readonly string[];
  get: (ruleKey: string) => string | undefined;
  atProperty: PropertyManager;
  keyframes: KeyframesManager;
  snapshot: () => string;
}>;

/** The existing stylesheet authoring vocabulary with command results and no state reads. */
type CssCommandMethods<T, TResult> = { readonly [K in keyof T]: T[K] extends (...args: infer TArgs) => unknown ? (...args: TArgs) => TResult : never };
export type DocumentCssRuleCommands<TResult> = Readonly<{
  rule: (ruleKey: string, selector: string) => CssCommandMethods<Pick<DocumentCssRuleHandle, "setProp" | "remove" | "clear" | "drop">, TResult>
    & { readonly setMany: <const T extends CssMap>(declarations: T & CssMapInputCheck<NoInfer<T>>) => TResult }
    & Pick<DocumentCssRuleHandle, "ruleKey" | "selector"> & { readonly set: CssCommandMethods<DocumentCssSetSurface, TResult> };
  sel: (selector: string) => ReturnType<DocumentCssRuleCommands<TResult>["rule"]>;
  var: CssCommandMethods<Pick<DocumentCssVarFacade, "set" | "remove" | "clear">, TResult>;
  scope: (scopeName: string, atRule: string) => DocumentCssRuleCommands<TResult>;
  media: (query: DocumentCssMediaQuery) => DocumentCssRuleCommands<TResult>;
  supports: (condition: DocumentCssSupportsQuery) => DocumentCssRuleCommands<TResult>;
  layer: (name: string) => DocumentCssRuleCommands<TResult>;
}>;
export type DocumentCssCommands<TResult> = DocumentCssRuleCommands<TResult>
  & CssCommandMethods<Pick<DocumentCssHandle, "stylesheet" | "drop" | "clearAll">, TResult>
  & Readonly<{
    atProperty: CssCommandMethods<Pick<PropertyManager, "register" | "registerMany" | "unregister">, TResult>;
    keyframes: CssCommandMethods<Pick<KeyframesManager, "set" | "setMany" | "delete">, TResult>;
  }>;
export type DocumentCssRead = Pick<DocumentCssHandle, "snapshot" | "has" | "list" | "get"> & Readonly<{
  var: Pick<DocumentCssVarFacade, "name" | "key" | "value" | "list">;
  atProperty: Pick<PropertyManager, "has" | "get">;
  keyframes: Pick<KeyframesManager, "has" | "get">;
}>;
