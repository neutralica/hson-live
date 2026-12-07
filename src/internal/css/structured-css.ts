import { mediaToAtRule } from "./global-css-scopes.js";
import { CSS_PSEUDOS, normalize_css_map, type NormalizedCssMap } from "../../core/css-map.js";
import { document_stylesheet } from "./portable-document-stylesheet.js";
import type { DocumentCssRecord, DocumentCssOrderEntry, DocumentCssSelector } from "../../types/document-css.types.js";
import { append_css_selector_step, css_subject, relative_css_step } from "./relative-selector.js";
import { managed_css_group_header } from "./managed-css-lexical.js";

/** Lower explicit structured relationships. The address is independent of resolved identities. */
export function visit_structured_css(
  map: NormalizedCssMap,
  selector: DocumentCssSelector,
  scopes: readonly string[],
  declaration: (target: DocumentCssSelector, scopes: readonly string[], property: string, value: string | undefined, address: readonly string[]) => void,
  resolveSubject?: (name: string) => DocumentCssSelector | undefined,
): void {
  let length = 0;
  const emit = (value: NormalizedCssMap, subject: DocumentCssSelector, context: readonly string[], address: readonly string[]): void => {
    for (const [key, body] of Object.entries(value)) {
      if (body === undefined || typeof body === "string") {
        length += JSON.stringify(subject).length + key.length + (body?.length ?? 0);
        if (length > 4_000_000) throw new TypeError("Structured CSS expansion limit exceeded.");
        declaration(subject, context, key, body, address);
      } else if (key === "$media") {
        for (const [condition, group] of Object.entries(body)) {
          if (group === undefined || typeof group === "string") throw new TypeError("Invalid CSS media group.");
          const header = managed_css_group_header(mediaToAtRule(condition));
          emit(group, subject, [...context, header], [...address, key, header]);
        }
      } else if (key.startsWith("@:")) {
        const target = resolveSubject?.(key.slice(2));
        if (target === undefined) throw new TypeError("CSS subject cannot be resolved: " + key);
        emit(body, target, context, [...address, key]);
      } else {
        const pseudo = CSS_PSEUDOS[key];
        const step = pseudo === undefined ? relative_css_step(key) : { kind: "pseudo" as const, value: pseudo };
        emit(body, step === undefined ? subject : append_css_selector_step(subject, step), context, step === undefined ? address : [...address, key]);
      }
    }
  };
  emit(map, selector, scopes, []);
}

export function structured_part_stylesheet(input: unknown, names: ReadonlySet<string>, rootSelector?: string): DocumentCssRecord {
  const rules: DocumentCssOrderEntry[] = [];
  visit_structured_css(normalize_css_map(input), rootSelector ?? { subject: "part-root", steps: [] }, [],
    (selector, scopes, property, value) => {
      if (value !== undefined) rules.push({ kind: "rule", ruleKey: "stylesheet:" + (rules.length + 1), selector, scopes, declarations: [[property, value]] });
    },
    name => names.has(name) ? { subject: css_subject("portable", name), steps: [] } : undefined);
  return document_stylesheet(rules);
}
