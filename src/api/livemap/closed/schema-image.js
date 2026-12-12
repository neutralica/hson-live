import { COMPILER_REVISION } from "./canonical-profile.js";
import { DOCUMENT_DEFINITION, INTERACTION_DEFINITION, makeSchemaHandle, programDigest } from "./schema-program.js";

function freezeGraph(value) {
  if (value !== null && typeof value === "object" && !Object.isFrozen(value)) {
    for (const child of Object.values(value)) freezeGraph(child);
    Object.freeze(value);
  }
  return value;
}

// The input is a private JSON-parsed term. Check this image's maximum work
// before serialization or hashing, and reject scalars JSON.stringify aliases.
function withinBounds(term, [maxDepth, slots, stringUnits]) {
  function visit(value, depth) {
    if (depth > maxDepth || --slots < 0) return false;
    if (Array.isArray(value)) {
      if (value.length > slots) return false;
      for (const child of value) if (!visit(child, depth + 1)) return false;
      return true;
    }
    if (typeof value === "string") return (stringUnits -= value.length) >= 0;
    if (typeof value === "number") return Number.isFinite(value) && !Object.is(value, -0);
    return value === null || typeof value === "boolean";
  }
  return Array.isArray(term) && visit(term, 0);
}

// Called only by the build-emitted module, with graphs admitted by the full
// compiler and term verifier. The first two programs are the built-in selectors.
export function deployedSchemaAdmission(compiler, programs) {
  if (compiler !== COMPILER_REVISION) throw Error("Unmatched deployment Schema compiler");
  const definitions = [DOCUMENT_DEFINITION, INTERACTION_DEFINITION];
  const images = programs.map(([definition, rules, graph, bounds]) => ({
    handle: makeSchemaHandle(definition, rules, freezeGraph(graph)),
    bounds,
  }));

  return function admitRules(wire, expectedDefinition, pin) {
    if (wire === 0 || wire === 1) {
      if (Object.is(wire, -0) || expectedDefinition !== definitions[wire]) throw Error("Mismatched built-in Schema definition");
      return images[wire].handle;
    }
    if (!pin || pin.definition !== expectedDefinition) throw Error("Unqualified Schema association");
    const image = images.find(({ handle }) => handle.definition === expectedDefinition && handle.rules === pin.rules);
    if (!image) throw Error("Unqualified Schema program");
    // Built-ins can also be offered as a full term under an explicit matching pin.
    if (!withinBounds(wire, image.bounds) || programDigest(wire) !== image.handle.rules) {
      throw Error("Unqualified Schema program");
    }
    return image.handle;
  };
}
