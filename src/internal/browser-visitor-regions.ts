import { is_css_custom_property } from "../core/css-custom-property.js";
import { qualifyBrowserPartExecutions, type BrowserPartExecution } from "./browser-part-execution.js";
import type { ClosedEventSpec } from "../api/livemap/closed/events-core.types.js";
import type { DocumentScopedQuadRecord } from "../api/livemap/livemap.document.scoped-quad-codec.js";
import type { DocumentCssRecord } from "../types/document-css.types.js";
import type { BrowserGraphOperand, BrowserHostedOutcome } from "./browser-executable-graph.js";
import type { MaintainedRole, ResidualReference } from "./browser-maintained-program.types.js";
import type { ExecutableSignature } from "./executable-signature.js";
import { is_hson_identifier } from "../core/hson-name.js";

type DataPath = readonly (string | number)[];
type GraphPath = readonly number[];
export type VisitorEventTemplate = Readonly<{
  spec: ClosedEventSpec;
  signature: ExecutableSignature;
  effects?: BrowserHostedOutcome["effects"];
}>;
type VisitorScalarSelection = readonly ["item", DataPath] | readonly ["source", BrowserGraphOperand]
  | readonly ["query", ResidualReference] | readonly ["literal", string];
export type VisitorScalar = Readonly<{target: GraphPath; attribute?: string; scalar?: true; optional?: true; authoredStyle?: true; fragments: readonly (
  string | Readonly<{choose: readonly VisitorScalarSelection[]; qualifier?: "str" | "num" | "bool"}>
)[]}>;
export type VisitorBranch = Readonly<{
  name: string;
  term: unknown;
  scopes: DocumentScopedQuadRecord["occurrences"];
  styles: readonly Readonly<{css: DocumentCssRecord; subjects: DocumentScopedQuadRecord["subjects"]}>[];
  scalars: readonly VisitorScalar[];
  events: readonly VisitorEventTemplate[];
  parts?: readonly BrowserPartExecution[];
  captures?: readonly (readonly (string | null)[])[];
  regions?: readonly BrowserNestedVisitorRegion[];
}>;
type VisitorRegion = Readonly<{
  holder: MaintainedRole;
  key: DataPath;
  variant?: DataPath;
  branches: readonly VisitorBranch[];
}>;
export type BrowserVisitorRegion = VisitorRegion & Readonly<{from: BrowserGraphOperand} | {query: ResidualReference}>;
export type BrowserNestedVisitorRegion = VisitorRegion & Readonly<{fromItem: DataPath}>;

const list = (value: unknown, limit: number): value is readonly unknown[] => Array.isArray(value) && value.length <= limit;
const index = (value: unknown) => typeof value === "number" && Number.isSafeInteger(value) && value >= 0 && !Object.is(value, -0);
const path = (value: unknown, typed = false) => list(value, 64)
  && value.every(segment => index(segment) || typed && typeof segment === "string" && segment.length <= 2048);
const exact = (value: unknown, keys: readonly string[]) => value !== null && typeof value === "object"
  && Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));

/** Restrict visitor writes to inert presentation attributes. */
export function visitorScalarAttribute(name: string): boolean {
  return is_css_custom_property(name) || /^(?:title|class|alt|placeholder|role|aria-[a-z][a-z0-9-]*|data-(?!hson(?:-|$))[a-z][a-z0-9-]*)$/u.test(name);
}

export function qualifyVisitorRegions(regions: readonly BrowserVisitorRegion[],
  source: (value: BrowserGraphOperand) => void, signature: (value: ExecutableSignature) => void,
  effects: (value: BrowserHostedOutcome["effects"], hosted: boolean) => void,
  query: (value: ResidualReference) => void): void {
  function check(value: unknown): asserts value {
    if (!value) throw new TypeError("Invalid reviewed visitor-local composition.");
  }
  check(JSON.stringify(regions).length <= 262144);
  let catalog = 256;
  function qualify(current: readonly (BrowserVisitorRegion | BrowserNestedVisitorRegion)[], depth: number) {
    check(depth <= 12 && list(current, 16) && current.length > 0);
    const holders: GraphPath[] = [];
    for (const region of current) {
      check(--catalog >= 0 && exact(region, ["holder", depth === 0 ? ("query" in region ? "query" : "from") : "fromItem", "key", "branches", ...(region?.variant === undefined ? [] : ["variant"])]));
      check(list(region.holder, 3) && region.holder.length === 3 && path(region.holder[0])
        && typeof region.holder[1] === "string" && typeof region.holder[2] === "string" && path(region.key, true));
      const coordinate = region.holder[0];
      check(coordinate.length > 0 && !holders.some(other =>
        other.slice(0, Math.min(other.length, coordinate.length)).every((segment, index) => segment === coordinate[index])));
      holders.push(coordinate);
      check(region.variant === undefined || path(region.variant, true));
      if (depth === 0 && "query" in region) query(region.query);
      else if (depth === 0 && "from" in region) source(region.from);
      else check("fromItem" in region && path(region.fromItem, true));
      check(list(region.branches, 32) && region.branches.length > 0 && (region.variant !== undefined || region.branches.length === 1));
      const names = new Set();
      for (const branch of region.branches) {
        check(exact(branch, ["name", "term", "scopes", "styles", "scalars", "events", ...(branch?.parts === undefined ? [] : ["parts", "captures"]),
          ...(branch?.regions === undefined ? [] : ["regions"])])
          && is_hson_identifier(branch.name) && !names.has(branch.name) && Array.isArray(branch.term)
          && list(branch.scopes, 256) && branch.scopes[0]?.root.length === 1 && branch.scopes[0].root[0] === 0
          && list(branch.styles, 256) && list(branch.scalars, 256) && list(branch.events, 256));
        names.add(branch.name);
        if (branch.regions !== undefined) qualify(branch.regions, depth + 1);
        if (branch.parts !== undefined) {
          qualifyBrowserPartExecutions(branch.parts, signature, source, true);
          const captures = branch.captures;
          check(list(captures, 64) && captures.length === branch.parts.length);
          for (const [ordinal, values] of captures.entries()) {
            check(list(values, 128) && values.length === branch.parts[ordinal].captures
              && values.every(value => value === null || typeof value === "string"));
          }
        }
        const destinations = new Set<string>();
        for (const use of branch.scalars) {
          const slot = JSON.stringify([use.target, use.attribute]);
          const property = typeof use.attribute === "string" && is_css_custom_property(use.attribute);
          check(exact(use, ["target", "fragments", ...(use.attribute === undefined ? [] : ["attribute"]),
            ...(use.scalar === undefined ? [] : ["scalar"]), ...(use.optional === undefined ? [] : ["optional"]),
            ...(use.authoredStyle === undefined ? [] : ["authoredStyle"])])
            && (use.authoredStyle === undefined || property && use.authoredStyle === true)
            && path(use.target) && (use.attribute === undefined || typeof use.attribute === "string" && visitorScalarAttribute(use.attribute))
            && list(use.fragments, 256) && use.fragments.length > 0 && !destinations.has(slot)
            && (use.scalar === undefined || property && use.scalar === true && use.fragments.length === 1)
            && (use.optional === undefined || property && use.optional === true));
          destinations.add(slot);
          for (const fragment of use.fragments) {
            if (typeof fragment === "string") continue;
            check(exact(fragment, ["choose", ...(fragment?.qualifier === undefined ? [] : ["qualifier"])])
              && (fragment.qualifier === undefined || ["str", "num", "bool"].includes(fragment.qualifier))
              && list(fragment.choose, 32) && fragment.choose.length > 0);
            for (const term of fragment.choose) {
              check(Array.isArray(term) && term.length === 2);
              if (term[0] === "item") check(path(term[1], true));
              else if (term[0] === "literal") check(typeof term[1] === "string");
              else if (term[0] === "query") query(term[1]);
              else { check(term[0] === "source"); source(term[1]); }
            }
          }
        }
        for (const event of branch.events) {
          check(exact(event, ["spec", "signature", ...(event?.effects === undefined ? [] : ["effects"])])
            && event.spec?.kind === "browser" && is_hson_identifier(event.spec.key)
            && event.spec.subject?.kind !== "document" && path(event.spec.subject?.path));
          signature(event.signature);
          if (event.effects !== undefined) effects(event.effects, false);
          check((event.effects === undefined) === (event.spec.eventOutcomes === undefined));
        }
      }
    }
  }
  qualify(regions, 0);
}
