import assert from "node:assert/strict";
import { acceptConversion, proposeConversion } from "../src/appearance-conversion.js";
import { constructIds, constructs, type ConstructDefinition } from "../src/appearance-constructs.js";
import { legacyDisposition } from "../src/appearance-legacy-origins.js";
import { duplicatePalette, editablePalette, factoryHouse, initialPaletteState, paletteById, readPaletteState,
  resolveConstruct } from "../src/construct-palette.js";
import { initialAppearance, roleCatalog } from "../src/appearance-model.js";

export async function checkAppearanceTransitions(): Promise<void> {
  assert.equal(constructIds.length, 75);
  assert.equal(new Set(Object.values(constructs).map(item => item.label)).size, 75);
  assert.deepEqual(Object.keys(legacyDisposition).sort(), Object.keys(roleCatalog).sort());
  const definitions: readonly ConstructDefinition[] = Object.values(constructs);
  assert.equal(definitions.filter(item => item.overrides.length === 2).length, 6);
  assert.equal(definitions.filter(item => item.overrides.length === 1 && item.overrides[0] === "document").length, 18);
  assert.equal(definitions.filter(item => item.overrides.length === 1 && item.overrides[0] === "data").length, 2);
  const state = initialPaletteState();
  const palette = editablePalette(state, "house");
  palette.constructs["value.string"] = {
    base: {light: {color: "#112233"}, dark: {color: "#10203080", italic: true}},
    document: {dark: {color: "#abc8"}},
    data: {dark: {color: "#345678"}},
  };
  palette.constructs["value.attributeString"] = {base: {dark: {color: {follow: "value.string"}, bold: false}}};
  palette.constructs["event.argument"] = {base: {dark: {color: {follow: "value.attributeString"}, underline: true}}};
  palette.constructs["reference.address"] = {base: {dark: {color: {follow: "value.string"}}}};
  const stored = readPaletteState(state);
  const house = paletteById(stored, "house");
  const attribute = resolveConstruct(house, "value.attributeString", "base", "dark");
  assert.equal(attribute.color, "#AABBCC88", "exclusive receiver follows its own context");
  assert.equal(attribute.source, "value.string");
  assert.equal(attribute.context, "document");
  assert.equal(attribute.emphasis.bold, false);
  assert.notEqual(attribute.emphasis.italic, true);
  assert.equal(resolveConstruct(house, "event.argument", "base", "dark").color, "#AABBCC88", "cross-context chain copies final alpha color");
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
  assert.throws(() => readPaletteState({ version: 2, active: "x", palettes: [] }), /Unknown active palette/);
  assert.throws(() => readPaletteState({ version: 2, active: "house", palettes: [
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
  assert.throws(() => acceptConversion(conversion, new Map()), /Choose a value/);
  const choices = new Map(conversion.conflicts.map(item => [item.key, 0]));
  choices.set(conflict.key, 1);
  const converted = readPaletteState(acceptConversion(conversion, choices));
  const custom = paletteById(converted, "custom");
  assert.equal(resolveConstruct(custom, "value.string", "base", "dark").color, "#80808080");
  assert.equal(resolveConstruct(custom, "value.attributeString", "document", "dark").color, "#80808080");
  assert.equal(resolveConstruct(custom, "value.attributeString", "document", "dark").emphasis.underline, true);
  assert.equal(resolveConstruct(custom, "value.string", "base", "dark").emphasis.italic, false);
  assert.equal(resolveConstruct(paletteById(converted, converted.active), "data.member", "data", "dark").color, "#22AAEE");
  assert.doesNotMatch(JSON.stringify(converted), /"intensity"|"blendBackground"|"assignments"|"overrides"/);
}
