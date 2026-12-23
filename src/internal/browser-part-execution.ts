import type { ExecutableSignature } from "./executable-signature.js";
import type { BrowserGraphOperand } from "./browser-executable-graph.js";
import type { MaintainedRole } from "./browser-maintained-program.types.js";
import { declarative_data_qualifier, type DeclarativeDataQualifier } from "./declarative-data-qualifier.js";
import { parse_ordered_json_text } from "../core/exact-data-codec.js";
import { is_css_custom_property } from "../core/css-custom-property.js";
import { is_public_attr_name } from "../core/public-attrs.js";
import { is_hson_identifier } from "../core/hson-name.js";

export type BrowserPartOperand<Source = BrowserGraphOperand> =
  | readonly ["literal", string]
  | readonly ["capture", number]
  | readonly ["source", Source]
  | readonly ["item", readonly (number | string)[]]
  | readonly ["result", number, readonly (number | string)[], BrowserPartOperand<Source>?]
  | readonly ["absent"]
  | readonly ["project", BrowserPartOperand<Source>, readonly (number | string)[], "required" | "optional" | "optional-base"]
  | readonly ["qualify", BrowserPartOperand<Source>, DeclarativeDataQualifier, boolean]
  | readonly ["fallback", BrowserPartOperand<Source>, string]
  | readonly ["interpolate", readonly (string | BrowserPartOperand<Source>)[]]
  | readonly ["construct", string, readonly (readonly [readonly (number | string)[], BrowserPartOperand<Source>])[]];

type BrowserPartPresentation<Source> = Readonly<{
  operand: BrowserPartOperand<Source>;
  attribute?: string;
  scalar?: true;
  optional?: true;
  authoredStyle?: true;
}>;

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
    | readonly [MaintainedRole[0], readonly (number | string)[], readonly string[] | BrowserPartPresentation<Source>])[];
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
      check(Array.isArray(leaf) && [2, 3].includes(leaf.length) && path(leaf[0]) && leaf[0].length >= site.owner.length
        && site.owner.every((part, at) => leaf[0][at] === part) && path(leaf[1], true));
      let attribute: string | undefined;
      if (leaf.length === 3) {
        if (!Array.isArray(leaf[2]) && leaf[2] !== null && typeof leaf[2] === "object" && "operand" in leaf[2]) {
          const presentation = leaf[2];
          attribute = presentation.attribute;
          check(leaf[1].length === 0 && Object.keys(presentation).every(key => ["operand", "attribute", "scalar", "optional", "authoredStyle"].includes(key))
            && (attribute === undefined ? Object.keys(presentation).length === 1
              : typeof attribute === "string" && (is_css_custom_property(attribute) || is_public_attr_name(attribute) && !/^(?:on|style$)/i.test(attribute)))
            && [presentation.scalar, presentation.optional, presentation.authoredStyle].every(flag => flag === undefined || flag === true)
            && (presentation.authoredStyle === undefined || attribute !== undefined && is_css_custom_property(attribute)));
          operand(leaf[2].operand, 0, true);
        } else check(Array.isArray(leaf[2]) && leaf[2].length >= 2 && leaf[2].length <= 64
          && leaf[2].every(literal => typeof literal === "string")
          && leaf[2].reduce((total, literal) => total + literal.length, 0) <= 32768);
      }
      check(attribute !== undefined || leaf[0].length > site.owner.length);
      const target = JSON.stringify([leaf[0], attribute]);
      check(!targets.has(target));
      targets.add(target);
    }
    function operand(value: BrowserPartOperand<Source>, depth = 0, presentation = false) {
      const child = (value: BrowserPartOperand<Source>) => operand(value, depth + 1, presentation);
      check(--remaining >= 0 && Array.isArray(value) && depth < 64);
      if (value[0] === "literal") { check(value.length === 2); literal(value[1]); }
      else if (value[0] === "capture") check(value.length === 2 && index(value[1]) && value[1] < site.captures);
      else if (value[0] === "source") { check(value.length === 2); source(value[1]); }
      else if (value[0] === "item") check(visitor && value.length === 2 && path(value[1], true));
      else if (value[0] === "result") {
        check((value.length === 3 || presentation && value.length === 4) && index(value[1])
          && value[1] < ordinal + Number(presentation) && path(value[2], true));
        if (value.length === 4) child(value[3]!);
      }
      else if (value[0] === "absent") check(value.length === 1);
      else if (value[0] === "project") {
        check(value.length === 4 && path(value[2], true) && ["required", "optional", "optional-base"].includes(value[3]));
        child(value[1]);
      }
      else if (value[0] === "qualify") {
        check(value.length === 4 && declarative_data_qualifier(value[2]) !== undefined && typeof value[3] === "boolean");
        child(value[1]);
      }
      else if (value[0] === "fallback") {
        check(value.length === 3);
        literal(value[2]);
        child(value[1]);
      }
      else if (value[0] === "interpolate") {
        check(value.length === 2 && Array.isArray(value[1]) && value[1].length <= 128);
        for (const fragment of value[1]) {
          if (typeof fragment === "string") check((bytes += fragment.length) <= 262144);
          else child(fragment);
        }
      }
      else {
        check(value[0] === "construct" && value.length === 3 && Array.isArray(value[2]) && value[2].length <= 128);
        literal(value[1]);
        for (const [where, nested] of value[2]) { check(path(where, true)); child(nested); }
      }
    }
    for (const argument of site.operands) operand(argument);
  }
}
