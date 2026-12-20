import type { ExecutableSignature } from "./executable-signature.js";
import type { BrowserGraphOperand } from "./browser-executable-graph.js";
import type { MaintainedRole } from "./browser-maintained-program.types.js";
import type { DeclarativeDataQualifier } from "./declarative-data-qualifier.js";
import { parse_ordered_json_text } from "../core/exact-data-codec.js";
import { is_hson_identifier } from "../core/hson-name.js";

export type BrowserPartOperand<Source = BrowserGraphOperand> =
  | readonly ["literal", string]
  | readonly ["capture", number]
  | readonly ["source", Source]
  | readonly ["item", readonly (number | string)[]]
  | readonly ["result", number, readonly (number | string)[]]
  | readonly ["construct", string, readonly (readonly [readonly (number | string)[], BrowserPartOperand<Source>])[]];

export type BrowserPartExecution<Source = BrowserGraphOperand> = Readonly<{
  owner: MaintainedRole[0];
  local: string;
  name: string;
  proof: string;
  qualifier: DeclarativeDataQualifier;
  signature: ExecutableSignature;
  operands: readonly BrowserPartOperand<Source>[];
  captures: number;
  optional: readonly number[];
  text: readonly (readonly [MaintainedRole[0], readonly (number | string)[]]
    | readonly [MaintainedRole[0], readonly (number | string)[], readonly string[]])[];
}>;

export type BrowserPartPosition = readonly [owner: readonly number[], text: readonly (readonly number[] | null)[],
  captures: readonly (string | null)[]];

export type BrowserPartOpening = readonly [...BrowserPartPosition, permit: string];

/** Closed admission validates the shape before an attachment can allocate lanes. */
export function qualifyBrowserPartExecutions<Source>(sites: readonly BrowserPartExecution<Source>[],
  signature: (value: ExecutableSignature) => void, source: (value: Source) => void, visitor = false): void {
  const check = (value: unknown) => { if (!value) throw new TypeError("Invalid browser Part executable plan."); };
  const index = (n: unknown) => typeof n === "number" && Number.isSafeInteger(n) && n >= 0 && !Object.is(n, -0);
  const path = (p: unknown, typed = false) => Array.isArray(p) && p.length <= 64
    && p.every(part => index(part) || typed && typeof part === "string" && part.length <= 2048);
  const literal = (text: string) => {
    check(typeof text === "string" && (bytes += text.length) <= 262144);
    parse_ordered_json_text(text);
  };
  check(Array.isArray(sites) && sites.length > 0 && sites.length <= 64);
  const targets = new Set<string>(), lanes = new Set<string>();
  let remaining = 4096, bytes = 0;
  for (const [ordinal, site] of sites.entries()) {
    check(site !== null && typeof site === "object" && Object.keys(site).length === 10);
    check(is_hson_identifier(site.name) && is_hson_identifier(site.local) && path(site.owner) && site.owner.length > 0
      && /^[a-f0-9]{64}$/u.test(site.proof) && ["data", "obj", "arr", "str", "num", "bool"].includes(site.qualifier));
    const address = JSON.stringify([site.owner, site.local]);
    check(!lanes.has(address));
    lanes.add(address);
    signature(site.signature);
    check(index(site.captures) && site.captures <= 128 && Array.isArray(site.operands)
      && site.operands.length <= site.signature.parameters.length && Array.isArray(site.optional)
      && new Set(site.optional).size === site.optional.length && site.optional.every(at =>
        index(at) && at < site.operands.length && site.signature.parameters[at]?.optional === true)
      && Array.isArray(site.text) && site.text.length <= 64);
    for (const leaf of site.text) {
      check(Array.isArray(leaf) && [2, 3].includes(leaf.length) && path(leaf[0]) && leaf[0].length > site.owner.length
        && site.owner.every((part, at) => leaf[0][at] === part) && path(leaf[1], true));
      if (leaf.length === 3) {
        check(Array.isArray(leaf[2]) && leaf[2].length >= 2 && leaf[2].length <= 64
          && leaf[2].every(literal => typeof literal === "string")
          && leaf[2].reduce((total, literal) => total + literal.length, 0) <= 32768);
      }
      const target = JSON.stringify(leaf[0]);
      check(!targets.has(target));
      targets.add(target);
    }
    function operand(value: BrowserPartOperand<Source>, depth = 0) {
      check(--remaining >= 0 && Array.isArray(value) && depth < 64);
      if (value[0] === "literal") { check(value.length === 2); literal(value[1]); }
      else if (value[0] === "capture") check(value.length === 2 && index(value[1]) && value[1] < site.captures);
      else if (value[0] === "source") { check(value.length === 2); source(value[1]); }
      else if (value[0] === "item") check(visitor && value.length === 2 && path(value[1], true));
      else if (value[0] === "result") check(value.length === 3 && index(value[1]) && value[1] < ordinal && path(value[2], true));
      else {
        check(value[0] === "construct" && value.length === 3 && Array.isArray(value[2]) && value[2].length <= 128);
        literal(value[1]);
        for (const [where, nested] of value[2]) { check(path(where, true)); operand(nested, depth + 1); }
      }
    }
    for (const argument of site.operands) operand(argument);
  }
}
