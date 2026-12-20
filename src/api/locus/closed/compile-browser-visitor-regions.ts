import { is_css_custom_property } from "../../../core/css-custom-property.js";
import type { EventOutcomePlan } from "../../../internal/event-outcome-plan.js";
import type { BrowserHostedOutcome } from "../../../internal/browser-executable-graph.js";
import { emit_ordered_json } from "../../../core/exact-data-codec.js";
import { visitorScalarAttribute, type VisitorScalar } from "../../../internal/browser-visitor-regions.js";
import type { AuthoredReference } from "../../../internal/maintained-reference.js";
import { compileBrowserPartExecution } from "./compile-browser-part-execution.js";
import { part_execution_evidence } from "../../livemap/livemap.part-execution-evidence.js";
import { validate_document_path } from "../../livemap/livemap.document.path.js";
import type { DocumentComposition } from "../../livemap/livemap.document.composition.js";
import { packTerm } from "../../livemap/closed/document-term.js";
import { fromEventCarrier } from "../../livemap/closed/events-core.js";
import { composed_interaction_value } from "../../interactions/interactions.descriptor.js";
import { remap_portable_document_css_identities } from "../../../internal/css/css-identity-translation.js";
import { scoped_disposable_subject_label } from "../../livemap/livemap.document.scoped-quad-codec.js";
import { is_ordinary_element_node, is_Node } from "../../../core/node-guards.js";
import { whole_maintained_choice, type MaintainedChoice } from "../../../internal/maintained-choice.js";
import type { BrowserGraphOperand } from "../../../internal/browser-executable-graph.js";
import type { MaintainedRole, ResidualReference } from "../../../internal/browser-maintained-program.types.js";
import type { ExecutableSignature } from "../../../internal/executable-signature.js";
import type { BrowserNestedVisitorRegion, BrowserVisitorRegion, VisitorBranch } from "../../../internal/browser-visitor-regions.js";

export type AuthoredVisitorRegion = Readonly<{
  id: string;
  from: string;
  key: BrowserVisitorRegion["key"];
  variant?: BrowserVisitorRegion["variant"];
  branches: Readonly<Record<string, DocumentComposition>>;
  children?: Readonly<Record<string, readonly AuthoredVisitorRegion[]>>;
}>;

function branchHolder(root: DocumentComposition["root"], id: string): MaintainedRole {
  let role: MaintainedRole | undefined;
  function visit(node: DocumentComposition["root"], path: readonly number[]) {
    if (node.$_attrs?.id === id) {
      if (role !== undefined) throw new TypeError("Ambiguous visitor-local child holder.");
      role = [path, node.$_tag, id];
    }
    node.$_content.forEach((child, index) => {
      if (is_Node(child)) visit(child, [...path, index]);
    });
  }
  visit(root, []);
  if (role === undefined) throw new TypeError("Missing authored visitor-local child holder.");
  return role;
}

/** Complete Parts stay in the authoring compiler. The visitor receives a closed material catalog. */
export function compileBrowserVisitorRegions(regions: readonly AuthoredVisitorRegion[], owner: DocumentComposition["root"],
  role: (id: string) => MaintainedRole, source: (value: MaintainedChoice) => BrowserGraphOperand,
  effect: (key: string) => ExecutableSignature, executable: (key: string) => ExecutableSignature,
  reaction: (outcome: EventOutcomePlan) => BrowserHostedOutcome["effects"][number],
  presentation: (choice: MaintainedChoice) => ResidualReference): readonly BrowserVisitorRegion[] {
  const branchCatalog = (region: AuthoredVisitorRegion, root: DocumentComposition["root"],
    resolveHolder: (id: string) => MaintainedRole, depth: number) => {
    if (depth > 12) throw new RangeError("Visitor-local composition exceeds its nested template depth.");
    const holder = resolveHolder(region.id);
    let node = root;
    for (const segment of holder[0]) {
      const child = node.$_content[segment];
      if (!is_Node(child)) throw new TypeError("Invalid visitor-local composition holder.");
      node = child;
    }
    if (node.$_content.length !== 0) throw new TypeError("Visitor-local composition requires an empty authored holder.");
    const from = whole_maintained_choice(region.from, true);
    if (from === undefined) throw new TypeError("Visitor-local composition requires a maintained Data source.");
    const branches = Object.entries(region.branches).map(([name, composition]): VisitorBranch => {
      const child = composition.root.$_content[0];
      if (composition.root.$_content.length !== 1 || !is_ordinary_element_node(child) || composition.scoped.document.length
        || composition.scoped.occurrences[0]?.root.length !== 1 || composition.scoped.occurrences[0].root[0] !== 0) {
        throw new TypeError("Visitor-local branch requires a completed authored Part without an exterior anchor.");
      }
      if (composition.visitorPresentation === undefined) {
        throw new TypeError("Visitor-local branch has an unresolved structural template.");
      }
      const assertPassive = (node: typeof child) => {
        if (/^(?:script|style|iframe|object|embed|link|base|meta)$/iu.test(node.$_tag) ||
          Object.keys(node.$_attrs ?? {}).some(name => /^on/iu.test(name) || name === "srcdoc")) {
          throw new TypeError("Visitor-local composition requires passive Document material.");
        }
        for (const nested of node.$_content) if (is_Node(nested)) assertPassive(nested);
      };
      assertPassive(child);
      function scalarSource(reference: AuthoredReference) {
        if (reference.library === "item" && reference.member === undefined) return ["item", reference.path] as const;
        return reference.member === undefined ? ["source", source(reference)] as const : ["query", presentation(reference)] as const;
      }
      const scalars = composition.visitorPresentation.map(({path, attribute, render}): VisitorScalar => {
        const property = attribute !== undefined && is_css_custom_property(attribute);
        if (render.fragments === undefined || render.optionalLeaf || attribute !== undefined
          && (!visitorScalarAttribute(attribute) || !property && (render.attributeScalar || render.optionalAttribute))) {
          throw new TypeError("Visitor-local branch requires qualified scalar presentation.");
        }
        const fragments = render.fragments.map(fragment => {
          if (typeof fragment === "string") return fragment;
          if (fragment.requires?.length) throw new TypeError("Visitor-local scalar has an unresolved Part input proof.");
          const reference = fragment.reference;
          return {choose: [scalarSource(reference), ...(reference.alternatives ?? []).map(alternative => "value" in alternative
            ? ["literal", emit_ordered_json(alternative.value)] as const : scalarSource(alternative))],
            ...(fragment.qualifier === undefined ? {} : {qualifier: fragment.qualifier})};
        });
        return {target: path, fragments, ...(attribute === undefined ? {} : {attribute}),
          ...(render.attributeScalar ? {scalar: true} : {}), ...(render.optionalAttribute ? {optional: true} : {}),
          ...(render.authoredStyle ? {authoredStyle: true} : {})};
      });
      const styles = composition.styles.map(({css, subjects}) => {
        if (css.entries.some(entry => entry.kind !== "rule" || typeof entry.selector === "string")) {
          throw new TypeError("Visitor-local stylesheet rules require an occurrence-owned selector.");
        }
        const names = new Map(subjects.map(({name}, ordinal) => [name, scoped_disposable_subject_label(ordinal)]));
        return {css: remap_portable_document_css_identities(css, names),
          subjects: subjects.map(({name, path}) => ({name: names.get(name)!, path: validate_document_path(path), disposition: "disposable" as const}))};
      });
      const events = composition.interactions.map(attachment => {
        if (attachment.kind !== "browser") {
          throw new TypeError("Visitor-local composition requires reviewed local Event definitions.");
        }
        const spec = fromEventCarrier(composed_interaction_value("visitor", attachment, attachment.attachment));
        const effects = attachment.outcomes.map(reaction);
        return {spec, signature: effect(spec.key), ...(effects.length === 0 ? {} : {effects})};
      });
      const executions = composition.executions;
      const parts = executions?.length ? {
        parts: compileBrowserPartExecution(executions, executable, source, true),
        captures: part_execution_evidence(executions).map(item => item.captured),
      } : {};
      const children = region.children?.[name];
      const nested: BrowserNestedVisitorRegion[] | undefined = children?.map(site => {
        const {from, ...region} = branchCatalog(site, composition.root, id => branchHolder(composition.root, id), depth + 1);
        if (from.library !== "item" || from.member !== undefined || from.alternatives?.length) {
          throw new TypeError("A visitor-local child region requires a maintained read from its containing item.");
        }
        return {...region, fromItem: from.path};
      });
      return {name, term: packTerm(child), scopes: composition.scoped.occurrences, styles, scalars, events, ...parts,
        ...(nested === undefined ? {} : {regions: nested})};
    });
    if (Object.keys(region.children ?? {}).some(name => !Object.hasOwn(region.branches, name))) {
      throw new TypeError("Unknown reviewed branch for visitor-local child region.");
    }
    return {holder, from, key: region.key, ...(region.variant === undefined ? {} : {variant: region.variant}), branches};
  };
  return regions.map(region => {
    const {from, ...catalog} = branchCatalog(region, owner, role, 0);
    return from.member !== undefined || from.alternatives?.some(alternative => "member" in alternative && alternative.member !== undefined)
      ? {...catalog, query: presentation(from)} : {...catalog, from: source(from)};
  });
}
