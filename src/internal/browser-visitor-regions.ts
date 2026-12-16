import { qualifyBrowserPartExecutions, type BrowserPartExecution } from "./browser-part-execution.js";
import type { ClosedEventSpec } from "../api/livemap/closed/events-core.js";
import type { DocumentScopedQuadRecord } from "../api/livemap/livemap.document.scoped-quad-codec.js";
import type { DocumentCssRecord } from "../types/document-css.types.js";
import type { BrowserGraphOperand } from "./browser-executable-graph.js";
import type { MaintainedRole } from "./browser-maintained-program.js";
import type { ExecutableSignature } from "./executable-signature.js";
import { is_hson_identifier } from "../core/hson-name.js";

type DataPath = readonly (string | number)[];
type GraphPath = readonly number[];
export type VisitorEventTemplate = Readonly<{
  spec: ClosedEventSpec;
  signature: ExecutableSignature;
}>;
export type VisitorBranch = Readonly<{
  name: string;
  term: unknown;
  scopes: DocumentScopedQuadRecord["occurrences"];
  styles: readonly Readonly<{css: DocumentCssRecord; subjects: DocumentScopedQuadRecord["subjects"]}>[];
  text: readonly Readonly<{target: GraphPath; from: DataPath; qualifier?: "str" | "num" | "bool"}>[];
  events: readonly VisitorEventTemplate[];
  parts?: readonly BrowserPartExecution[];
  captures?: readonly (readonly (string | null)[])[];
}>;
export type BrowserVisitorRegion = Readonly<{
  holder: MaintainedRole;
  from: BrowserGraphOperand;
  key: DataPath;
  variant?: DataPath;
  branches: readonly VisitorBranch[];
}>;

const list = (value: unknown, limit: number): value is readonly unknown[] => Array.isArray(value) && value.length <= limit;
const index = (value: unknown) => typeof value === "number" && Number.isSafeInteger(value) && value >= 0 && !Object.is(value, -0);
const path = (value: unknown, typed = false) => list(value, 64)
  && value.every(segment => index(segment) || typed && typeof segment === "string" && segment.length <= 2048);
const exact = (value: unknown, keys: readonly string[]) => value !== null && typeof value === "object"
  && Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));

export function qualifyVisitorRegions(regions: readonly BrowserVisitorRegion[],
  source: (value: BrowserGraphOperand) => void, signature: (value: ExecutableSignature) => void): void {
  function check(value: unknown): asserts value {
    if (!value) throw new TypeError("Invalid reviewed visitor-local composition.");
  }
  check(list(regions, 16) && regions.length > 0 && JSON.stringify(regions).length <= 262144);
  const holders: GraphPath[] = [];
  for (const region of regions) {
    check(exact(region, ["holder", "from", "key", "branches", ...(region?.variant === undefined ? [] : ["variant"])]));
    check(list(region.holder, 3) && region.holder.length === 3 && path(region.holder[0])
      && typeof region.holder[1] === "string" && typeof region.holder[2] === "string" && path(region.key, true));
    const coordinate = region.holder[0];
    check(coordinate.length > 0 && !holders.some(other =>
      other.slice(0, Math.min(other.length, coordinate.length)).every((segment, index) => segment === coordinate[index])));
    holders.push(coordinate);
    check(region.variant === undefined || path(region.variant, true));
    source(region.from);
    check(list(region.branches, 32) && region.branches.length > 0 && (region.variant !== undefined || region.branches.length === 1));
    const names = new Set();
    for (const branch of region.branches) {
      check(exact(branch, ["name", "term", "scopes", "styles", "text", "events", ...(branch?.parts === undefined ? [] : ["parts", "captures"])])
        && is_hson_identifier(branch.name) && !names.has(branch.name) && Array.isArray(branch.term)
        && list(branch.scopes, 256) && branch.scopes[0]?.root.length === 1 && branch.scopes[0].root[0] === 0
        && list(branch.styles, 256) && list(branch.text, 256) && list(branch.events, 256));
      names.add(branch.name);
      if (branch.parts !== undefined) {
        qualifyBrowserPartExecutions(branch.parts, signature, source, true);
        const captures = branch.captures;
        check(list(captures, 64) && captures.length === branch.parts.length);
        for (const [ordinal, values] of captures.entries()) {
          check(list(values, 128) && values.length === branch.parts[ordinal].captures
            && values.every(value => value === null || typeof value === "string"));
        }
      }
      for (const text of branch.text) check(exact(text, ["target", "from", ...(text?.qualifier === undefined ? [] : ["qualifier"])]) && path(text.target) && path(text.from, true)
        && (text.qualifier === undefined || ["str", "num", "bool"].includes(text.qualifier)));
      for (const event of branch.events) {
        check(exact(event, ["spec", "signature"]) && event.spec?.kind === "browser" && is_hson_identifier(event.spec.key)
          && event.spec.subject?.kind !== "document" && path(event.spec.subject?.path));
        signature(event.signature);
      }
    }
  }
}
