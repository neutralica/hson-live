import assert from "node:assert/strict";
import { proposeConversion } from "../src/appearance-conversion.js";
import { constructIds, constructs, type ConstructDefinition } from "../src/appearance-constructs.js";
import { legacyDisposition } from "../src/appearance-legacy-origins.js";
import { duplicatePalette, editablePalette, factoryHouse, initialPaletteState, paletteById, readPaletteState,
  replacePalette, resolveConstruct } from "../src/construct-palette.js";
import { produce_document_diagnostics } from "../src/document-diagnostics.js";
import { buildAppearanceExamples } from "../src/appearance-examples.js";
import { load_hson_grammar } from "../src/highlighting.js";
import { resolve } from "node:path";
import { editablePalette as legacyEditablePalette, initialAppearance, roleCatalog } from "../src/appearance-model.js";

export async function checkAppearanceTransitions(): Promise<void> {
  assert.equal(constructIds.length, 84);
  assert.equal(new Set(Object.values(constructs).map(item => item.label)).size, 84);
  assert.deepEqual(Object.keys(legacyDisposition).sort(), Object.keys(roleCatalog).sort());
  const definitions: readonly ConstructDefinition[] = Object.values(constructs);
  assert.equal(definitions.filter(item => item.overrides.length === 2).length, 6);
  assert.equal(definitions.filter(item => item.overrides.length === 1 && item.overrides[0] === "document").length, 21);
  assert.equal(definitions.filter(item => item.overrides.length === 1 && item.overrides[0] === "data").length, 2);
  const predecessor = {version: 3, active: "house", palettes: [{id:"house", name:"House", constructs: {
    "event.argument": {base: {dark: {color: "#102030"}}},
    "part.sendingArgument": {base: {dark: {color: "#AABBCC"}, light: {color: "#332211"}}},
    "element.name": {base: {dark: {color: {follow: "event.argument"}}}},
  }}]};
  const rawSnapshot = JSON.stringify(predecessor);
  const merged = paletteById(proposeConversion(predecessor).state, "house");
  assert.equal(JSON.stringify(predecessor), rawSnapshot);
  assert.equal(resolveConstruct(merged, "argument.name", "base", "dark").color, "#102030");
  assert.equal(resolveConstruct(merged, "argument.name", "document", "dark").color, "#AABBCC");
  assert.equal(resolveConstruct(merged, "argument.name", "document", "light").color, "#332211");
  assert.equal(resolveConstruct(merged, "element.name", "document", "dark").color, "#102030");
  const previousUnversioned = initialAppearance();
  previousUnversioned.assignments.all = "house";
  const oldHouse = legacyEditablePalette(previousUnversioned, "house")!;
  oldHouse.roles["part.sendingArgument"].light!.foreground = "#663355";
  const convertedHouse = paletteById(proposeConversion(previousUnversioned).state, "house");
  assert.equal(convertedHouse?.constructs["element.name"], undefined, "old factory Light defaults do not become owner overrides");
  assert.equal(resolveConstruct(convertedHouse, "argument.name", "document", "light").color, "#663355");
  const split = readPaletteState({version: 3, active: "original", palettes: [{
    id: "original", name: "Current Colors", constructs: {
      "query.clause": {base: {light: {color: "#123456"}, dark: {color: "#aabbcc"}}},
      "query.operator": {base: {light: {color: "#223344"}, dark: {color: "#ddeeff"}}},
      "value.string": {document: {dark: {color: {follow: "query.clause"}}}},
    },
  }]});
  const sourcePalette = paletteById(split, "original")!;
  assert.deepEqual(sourcePalette.constructs["query.operation"], sourcePalette.constructs["query.condition"]);
  assert.deepEqual(sourcePalette.constructs["value.string"]?.document?.dark?.color, {follow: "query.operation"});
  sourcePalette.constructs["query.condition"]!.base!.dark = {color: "#556677"};
  replacePalette(split, sourcePalette, "house");
  const replacement = paletteById(readPaletteState(split), "house")!;
  assert.equal(replacement.name, "House");
  assert.deepEqual(replacement.constructs["value.string"]?.document?.dark, sourcePalette.constructs["value.string"]?.document?.dark);
  for (const mode of ["dark", "light"] as const) for (const id of constructIds) {
    for (const context of ["base", "document", "data"] as const) {
      assert.equal(resolveConstruct(replacement, id, context, mode).color, resolveConstruct(sourcePalette, id, context, mode).color);
    }
  }
  assert.equal(resolveConstruct(replacement, "query.operation", "base", "dark").color, "#AABBCC");
  assert.equal(resolveConstruct(replacement, "query.condition", "base", "dark").color, "#556677");
  assert.equal(resolveConstruct(replacement, "query.operator", "base", "dark").color, "#DDEEFF");
  const state = initialPaletteState();
  const palette = editablePalette(state, "house");
  palette.constructs["value.string"] = {
    base: {light: {color: "#112233"}, dark: {color: "#10203080"}},
    document: {dark: {color: "#abc8"}},
    data: {dark: {color: "#345678"}},
  };
  palette.constructs["value.attributeString"] = {base: {dark: {color: {follow: "value.string"}}}};
  palette.constructs["argument.name"] = {base: {dark: {color: {follow: "value.attributeString"}}}};
  palette.constructs["reference.address"] = {base: {dark: {color: {follow: "value.string"}}}};
  const stored = readPaletteState(state);
  const house = paletteById(stored, "house");
  const attribute = resolveConstruct(house, "value.attributeString", "base", "dark");
  assert.equal(attribute.color, "#AABBCC88", "exclusive receiver follows its own context");
  assert.equal(attribute.source, "value.string");
  assert.equal(attribute.context, "document");
  assert.equal(resolveConstruct(house, "argument.name", "base", "dark").color, "#AABBCC88", "cross-context chain copies final alpha color");
  assert.equal(resolveConstruct(house, "reference.address", "document", "dark").color, "#AABBCC88");
  assert.equal(resolveConstruct(house, "reference.address", "base", "dark").color, "#10203080");
  assert.equal(resolveConstruct(house, "value.string", "data", "light").color, "#112233");
  assert.equal(resolveConstruct(house, "value.string", "data", "dark").color, "#345678");
  assert.equal(resolveConstruct(undefined, "value.string", "document", "dark").color, undefined);
  assert.equal(Object.keys(factoryHouse.constructs).length, 0);
  assert.deepEqual(readPaletteState(stored), stored);

  const original = structuredClone(state);
  palette.constructs["value.string"].document = {dark: {color: {follow: "reference.address"}}};
  assert.throws(() => readPaletteState(state), /dark foreground cycle.*document/i);
  palette.constructs["value.string"].document = {dark: {color: "theme"}};
  assert.throws(() => readPaletteState(state), /source delegates its color to VS Code/);
  palette.constructs["schema.declaration"] = {data: {dark: {color: "#555"}}};
  assert.throws(() => readPaletteState(state), /has no data override/);
  assert.throws(() => readPaletteState({ ...original, assignments: {all: "native"} }), /Unknown appearance property/);
  assert.throws(() => readPaletteState({ version: 3, active: "x", palettes: [] }), /Unknown active palette/);
  assert.throws(() => readPaletteState({ version: 3, active: "house", palettes: [
    {id: "house", name: "House", constructs: {"value.string": {base: {dark: {intensity: .5}}}}},
  ] }), /Unknown appearance property/);

  duplicatePalette(original, original.palettes[0]!, "ocean", "Ocean");
  const ocean = paletteById(original, "ocean")!;
  assert.equal(resolveConstruct(ocean, "query.head", "base", "dark").color,
    resolveConstruct(factoryHouse, "query.head", "base", "dark").color);
  assert.equal(resolveConstruct(ocean, "value.attributeString", "document", "dark").color, "#AABBCC88");

  const legacy = initialAppearance();
  legacy.palettes.push({
    id: "custom", name: "Custom", blendBackground: {light: "#FFFFFF", dark: "#000000"},
    roles: {
      "value.string": {dark: {foreground: "#FFFFFF80", intensity: .5, fontStyle: "italic bold", italic: false}},
      "value.attributeString": {inherits: "value.string", dark: {underline: true}},
      "element.name": {dark: {foreground: "#DD4488"}},
      "punctuation.tagOpen": {dark: {foreground: "#112244"}},
      "punctuation.tagClose": {dark: {foreground: "#334466"}},
    },
  });
  legacy.assignments = {all: "custom", document: "house"};
  legacy.overrides.data = {"element.name": {dark: {foreground: "#22AAEE"}}};
  const untouched = JSON.stringify(legacy);
  const conversion = proposeConversion(legacy);
  assert.equal(JSON.stringify(legacy), untouched);
  assert.ok(conversion.disclosures.some(item => item.includes("baked") && item.includes("inherited")));
  assert.ok(conversion.disclosures.some(item => item.includes("no longer propagate")));
  const conflict = conversion.conflicts.find(item => item.construct === "structure.angle" && item.mode === "dark");
  assert.ok(conflict);
  const converted = readPaletteState(conversion.state);
  assert.deepEqual(proposeConversion(legacy), conversion, "conflicting legacy colors convert deterministically");
  assert.equal(conflict.options[0]!.recipe.color, resolveConstruct(paletteById(converted, "custom"), "structure.angle", "base", "dark").color);
  assert.ok(conversion.disclosures.some(item => item.includes("former font settings")));
  const custom = paletteById(converted, "custom");
  assert.equal(resolveConstruct(custom, "value.string", "base", "dark").color, "#80808080");
  assert.equal(resolveConstruct(custom, "value.attributeString", "document", "dark").color, "#80808080");
  assert.equal(resolveConstruct(paletteById(converted, converted.active), "data.member", "data", "dark").color, "#22AAEE");
  assert.doesNotMatch(JSON.stringify(converted), /"intensity"|"blendBackground"|"assignments"|"overrides"|"fontStyle"|"underline"|"italic"/);
  const previous = {
    version: 2, active: "house", palettes: [{id: "house", name: "House", constructs: {
      "value.string": {base: {dark: {color: "#122334", bold: true}}, data: {dark: {italic: false}}},
      "value.attributeString": {base: {dark: {color: {follow: "value.string"}, underline: true}}},
    }}],
  };
  const snapshot = structuredClone(previous);
  const colors = proposeConversion(previous).state;
  assert.deepEqual(previous, snapshot);
  assert.equal(colors.version, 3);
  assert.deepEqual(paletteById(colors, "house")?.constructs["value.string"], {base: {dark: {color: "#122334"}}});
  assert.equal(resolveConstruct(paletteById(colors, "house"), "value.attributeString", "base", "dark").color, "#122334");
  assert.throws(() => readPaletteState({...previous, version: 3}), /Unknown appearance property bold/);
  const examples = buildAppearanceExamples(await load_hson_grammar(resolve(__dirname, "..")));
  const missing = constructIds.filter(id => !examples(id, "base")?.spans.some(span => span.construct === id));
  assert.deepEqual(missing, [], "every construct has a mapped raw Scratchpad example");
  for (const id of constructIds) for (const context of ["base", ...constructs[id].overrides] as const) {
    const sample = examples(id, context)!;
    const diagnostics = produce_document_diagnostics({languageId: "hson", fileName: "sample.hson", text: sample.text, authoringMode: sample.authoringMode, mixedScratchpad: sample.authoringMode === undefined ? true : undefined});
    assert.equal(diagnostics.length > 0, (id === "invalid.character" || id === "schema.reference"), id + " in " + context);
  }
}
