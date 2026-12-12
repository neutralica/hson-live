import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import ts from "typescript";

// This linker runs after compilation. Keep emitted files outside the source
// dependency graph used by the Schema generator before dist exists.
const compiled = new URL("../dist/", import.meta.url);
const [
  { COMPILER_REVISION },
  { builtinTerms },
  { admitRules, DOCUMENT_DEFINITION, INTERACTION_DEFINITION },
  { checkProgramBudget, encodeProgram, SchemaTermLimit },
  { is_ordered_projected_object, is_ordered_projected_value },
] = await Promise.all([
  import(new URL("api/livemap/closed/canonical-profile.js", compiled).href),
  import(new URL("api/livemap/closed/schema-builtins.js", compiled).href),
  import(new URL("api/livemap/closed/schema-rules.js", compiled).href),
  import(new URL("api/livemap/closed/schema-terms.js", compiled).href),
  import(new URL("core/ordered-projected-value.js", compiled).href),
]);

function programBounds(term) {
  let depth = 0, slots = 0, stringUnits = 0;
  function visit(value, level) {
    depth = Math.max(depth, level);
    slots++;
    if (Array.isArray(value)) for (const child of value) visit(child, level + 1);
    else if (typeof value === "string") stringUnits += value.length;
  }
  visit(term, 0);
  return [depth, slots, stringUnits];
}

function imageExpression(value) {
  if (Object.is(value, -0)) return "-0";
  if (is_ordered_projected_object(value)) return "ordered_projected_object(" + imageExpression(value.entries) + ")";
  if (Array.isArray(value)) {
    const array = "[" + value.map(imageExpression).join(",") + "]";
    return is_ordered_projected_value(value) ? "ordered_projected_array(" + array + ")" : array;
  }
  if (value !== null && typeof value === "object") {
    // Computed keys keep __proto__ in the own-property domain.
    return "{" + Object.entries(value).map(([key, child]) =>
      "[" + JSON.stringify(key) + "]:" + imageExpression(child)).join(",") + "}";
  }
  return value === undefined ? "void 0" : JSON.stringify(value);
}

function specializeEvaluator(source, nodeKinds, refinementKinds) {
  const ast = ts.createSourceFile("evaluate.js", source, ts.ScriptTarget.ESNext, true, ts.ScriptKind.JS);
  const replacements = [];
  let marked = 0;
  function visit(node) {
    if (ts.isBinaryExpression(node) && ts.isStringLiteral(node.right)) {
      // Only comparisons explicitly marked in the evaluator depend on the
      // installed graphs. Candidate and diagnostic discriminators stay general.
      const marker = source.slice(node.right.getFullStart(), node.right.getStart(ast)).trim();
      const kinds = marker === "/* @schema-node */" ? nodeKinds
        : marker === "/* @schema-refinement */" ? refinementKinds : undefined;
      if (kinds !== undefined) {
        marked++;
        const operator = node.operatorToken.kind;
        assert(operator === ts.SyntaxKind.EqualsEqualsEqualsToken || operator === ts.SyntaxKind.ExclamationEqualsEqualsToken);
        if (!kinds.has(node.right.text)) {
          replacements.push([node.getStart(ast), node.end, String(operator === ts.SyntaxKind.ExclamationEqualsEqualsToken)]);
        }
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(ast);
  assert(marked > 0, "Closed Schema evaluator annotations disappeared");
  for (const [start, end, replacement] of replacements.reverse()) {
    source = source.slice(0, start) + replacement + source.slice(end);
  }
  return source;
}

// Trusted offers are derived from locally admitted Locus Library definitions.
export function closedSchemaImageProfile(pins, offers) {
  const programs = new Map();
  function include(wire, definition, pin) {
    const { rules, graph } = admitRules(wire, definition, pin);
    const term = typeof wire === "number" ? builtinTerms[wire] : wire;
    assert.deepEqual(encodeProgram(graph), term, "Closed Schema image must round-trip its canonical program");
    programs.set(JSON.stringify([definition, rules]), [definition, rules, graph, programBounds(term)]);
  }
  include(0, DOCUMENT_DEFINITION);
  include(1, INTERACTION_DEFINITION);

  assert.deepEqual(offers.map(({ document, pin }) => ({ document, ...pin })), pins, "Mismatched closed Schema deployment");
  for (const { wire, pin } of offers) {
    if (!programs.has(JSON.stringify([pin.definition, pin.rules]))) include(wire, pin.definition, pin);
  }
  const images = [...programs.values()];
  const nodeKinds = new Set(), refinementKinds = new Set();
  for (const [, , graph] of images) for (const node of graph.nodes) {
    nodeKinds.add(node.kind);
    if (node.kind === "projected-refinement") refinementKinds.add(node.rule.kind);
  }
  const imageModule = `
    import { deployedSchemaAdmission } from "./schema-image.js";
    import { ordered_projected_array, ordered_projected_object } from "../../../core/ordered-projected-value.js";
    export { DOCUMENT_DEFINITION, INTERACTION_DEFINITION, programDigest } from "./schema-program.js";
    export const admitRules = deployedSchemaAdmission(${JSON.stringify(COMPILER_REVISION)}, ${imageExpression(images)});
  `;
  const suffix = "?deployed-schema";
  return {
    name: "closed-schema-images",
    setup(builder) {
      let loadedImages = false, loadedEvaluator = false;
      builder.onLoad({ filter: /\/closed\/schema-rules\.js$/ }, () => {
        loadedImages = true;
        return { contents: imageModule, loader: "js" };
      });
      // Keep a distinct module identity for the restricted evaluator. No other
      // consumer of the general evaluator can inherit the images' assumptions.
      builder.onResolve({ filter: /\/canonical-schema\/evaluate\.js$/ }, args => {
        if (args.importer.endsWith("/closed/schema-program.js")) {
          return { path: resolve(args.resolveDir, args.path), suffix };
        }
      });
      builder.onLoad({ filter: /\/canonical-schema\/evaluate\.js$/ }, async args => {
        if (args.suffix !== suffix) return;
        loadedEvaluator = true;
        const source = await readFile(args.path, "utf8");
        return { contents: specializeEvaluator(source, nodeKinds, refinementKinds), loader: "js" };
      });
      builder.onEnd(result => {
        if (result.errors.length === 0 && (!loadedImages || !loadedEvaluator)) {
          throw Error("Closed deployment must link both Schema images and their evaluator");
        }
      });
    },
  };
}

export async function offersFromDefinitions(path, { forImages = false } = {}) {
  // This is an explicit deployment build input. Import only a trusted module
  // shared with the application. The live grant and its pins are checked again
  // by the issuer and recipient.
  const { default: definitions } = await import(pathToFileURL(resolve(path)).href);
  const { hsonLiveMap } = await import(new URL("index.js", compiled).href);
  const { schemaOffer } = await import(new URL("api/locus/closed/schema-authority.js", compiled).href);
  const locus = hsonLiveMap.locus.create(definitions);
  try {
    return Object.getOwnPropertyNames(definitions).flatMap(document => {
      const library = locus.doc(document);
      if (library === undefined) return [];
      const { wire, pin } = schemaOffer(library.schema.get());
      if (wire === 0) return [];
      if (forImages && typeof wire !== "number") {
        try { checkProgramBudget(wire); }
        catch (error) {
          // The ordinary receiver still serves authored contracts that exceed
          // the closed program envelope.
          if (error instanceof SchemaTermLimit) return [];
          throw error;
        }
      }
      return [{ document, wire, pin }];
    });
  } finally {
    locus.dispose();
  }
}
