import { completeEditorTest } from "./completion.js";
import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import * as vscode from "vscode";
import { AppearanceSpanCache } from "../../src/appearance-spans.js";
import { AppearanceRenderer } from "../../src/appearance-renderer.js";
import { load_hson_grammar } from "../../src/highlighting.js";
import { initialAppearance } from "../../src/appearance-model.js";
import { document_semantic_tokens, hsonSemanticLegend } from "../../src/semantic-tokens.js";
import { checkScratchpads } from "./scratchpads.js";
import { checkInstalledAppearance } from "./ed01-native.js";

const appearanceRoles = ["value.attributeString", "value.string", "punctuation.attributeQuotes", "punctuation.quoteOpen"] as const;
const pause = () => new Promise(resolve => setTimeout(resolve, 100));
let sequence = 0;
type AppearanceView = {
  rows: { id: string; label: string; cells: (string | null)[] }[];
  titles: string[]; detail: string; foreground: string; saveDisabled: boolean; status: string; inputError: string;
  scratchpadError: string; conflict: boolean; review: boolean;
};
export async function ui<T = AppearanceView>(workspace: string, request: Record<string, unknown>): Promise<T> {
  const id = ++sequence;
  await writeFile(join(workspace, "appearance-ui-request.json"), JSON.stringify({ ...request, id }));
  for (let attempt = 0; attempt < 150; attempt++) {
    const response = await readFile(join(workspace, "appearance-ui-response.json"), "utf8").then(JSON.parse).catch(() => undefined);
    if (response?.id === id) { assert.equal(response.error, undefined, "Rendered UI: " + request.action); return response.value; }
    await pause();
  }
  assert.fail("Rendered UI probe timed out");
}
const rgb = (hex: string) => `rgb(${[1, 3, 5].map(at => parseInt(hex.slice(at, at + 2), 16)).join(", ")})`;
export async function rendered(workspace: string, document: vscode.TextDocument, label: string,
  samples: readonly { needle: string; length?: number; offset?: number; expected?: string }[]) {
  const id = ++sequence, text = document.getText();
  const tokens = samples.map(sample => {
    const start = text.indexOf(sample.needle);
    assert.ok(start >= 0, sample.needle);
    const position = document.positionAt(start + (sample.offset ?? 0));
    return { lineText: document.lineAt(position.line).text, character: position.character,
      length: sample.length ?? sample.needle.length, expected: sample.expected };
  });
  await writeFile(join(workspace, "binding-color-request.json"), JSON.stringify({ id, label, tokens, pairs: [] }));
  for (let attempt = 0; attempt < 180; attempt++) {
    const response = await readFile(join(workspace, "binding-color-response.json"), "utf8").then(JSON.parse).catch(() => undefined);
    if (response?.id === id) { assert.equal(response.error, undefined, label); const colors: string[] = response.colors; return colors; }
    await pause();
  }
  assert.fail("Rendered color probe timed out: " + label);
}

/** Exercise local Event decorations while only the imported module changes. */
async function checkEventAppearance(workspace: string): Promise<void> {
  const project = join(workspace, "event-appearance");
  await mkdir(join(project, "dist"), { recursive: true });
  await writeFile(join(project, "package.json"), JSON.stringify({ name: "hson-live", type: "module" }));
  await writeFile(join(project, "dist/index.d.ts"), "export declare const Hson: { event: typeof String.raw; document: typeof String.raw };");
  await writeFile(join(project, "tsconfig.json"), JSON.stringify({ compilerOptions: {
    module: "NodeNext", types: [], paths: { "hson-live": ["./dist/index.d.ts"], "hson-live/hson": ["./bridge.cts"] },
  }, files: ["consumer.ts"] }));
  const bridge = join(project, "bridge.cts"), valid = 'export { Hson } from "hson-live";';
  await writeFile(bridge, 'export * as Hson from "hson-live";');
  const file = join(project, "consumer.ts");
  await writeFile(file, ['import { Hson } from "hson-live";', 'import { Hson as E } from "hson-live/hson";',
    'Hson.document`<p title="adjacentword"/>`;', 'E.event`<div title="eventword"/>`;'].join("\n"));
  const settings = vscode.workspace.getConfiguration("hson.appearance");
  const previous = settings.inspect("state")?.workspaceValue, state = initialAppearance();
  const foreground = "#12cb96";
  state.overrides.all = { "value.attributeString": { dark: { foreground }, light: { foreground } } };
  try {
    await settings.update("state", state, vscode.ConfigurationTarget.Workspace);
    const document = await vscode.workspace.openTextDocument(vscode.Uri.file(file));
    await vscode.window.showTextDocument(document);
    const version = document.version;
    const adjacent = { needle: "adjacentword", expected: rgb(foreground) };
    await rendered(workspace, document, "Event appearance before remap", [{ needle: "eventword", expected: adjacent.expected }, adjacent]);
    for (const [step, route] of [
      ["re-exported", valid],
      ["substituted", valid + "\nexport = {};"],
      ["restored", valid],
    ] as const) {
      await writeFile(bridge, route);
      await rendered(workspace, document, "Event appearance " + step, [{ needle: "eventword", expected: adjacent.expected }, adjacent]);
      assert.equal(document.version, version);
    }
  } finally { await settings.update("state", previous, vscode.ConfigurationTarget.Workspace); }
  console.log("ok - visible local Event decorations survive dependency changes on unchanged source");
}

async function checkNativeCompatibility(workspace: string, extension: vscode.Extension<unknown>): Promise<void> {
  const grammar = load_hson_grammar(extension.extensionPath);
  const document = await vscode.workspace.openTextDocument(vscode.Uri.file(join(workspace, "proof.ts")));
  const editor = await vscode.window.showTextDocument(document);
  const cancellation = new vscode.CancellationTokenSource();
  let semantic: vscode.SemanticTokens | undefined;
  for (let attempt = 0; attempt < 100 && !semantic; attempt++) {
    semantic = await document_semantic_tokens(document, cancellation.token, grammar);
    if (!semantic) await pause();
  }
  cancellation.dispose();
  assert.ok(semantic, "production native/Hson semantic composition is active");
  const types = [...semantic.data].filter((_, index) => index % 5 === 3).map(index => hsonSemanticLegend.tokenTypes[index]);
  assert.ok(types.includes("hsonString") && types.includes("hsonQuote") && types.includes("variable"));
  await vscode.workspace.getConfiguration("editor").update("semanticTokenColorCustomizations", { rules: { hsonString: "#223344", hsonQuote: "#334455" } }, vscode.ConfigurationTarget.Workspace);
  await vscode.workspace.getConfiguration("editor").update("tokenColorCustomizations", { textMateRules: [{ scope: ["string.quoted.double.hson", "string.template.ts"], settings: { foreground: "#112233" } }] }, vscode.ConfigurationTarget.Workspace);
  await rendered(workspace, document, "semantic tokens override TextMate before appearance", [
    { needle: "attribute text", expected: "rgb(34, 51, 68)" }, { needle: '"content text', length: 1, expected: "rgb(51, 68, 85)" },
  ]);
  const native = [
    { needle: "hostValue", offset: 0, length: 9 },
    { needle: "${hostValue", offset: 2, length: 9 },
    { needle: "${", offset: 1, length: 1 },
    { needle: "<p", length: 1 },
    { needle: "Hson.document", length: 1 },
    { needle: "%{input}", offset: 2, length: 5 },
  ];
  const before = await rendered(workspace, document, "native before", native);
  let predecessor = initialAppearance();
  const renderer = new AppearanceRenderer(grammar, new AppearanceSpanCache(), () => predecessor);
  const preview=initialAppearance();preview.overrides.all=Object.fromEntries(appearanceRoles.map((role,i)=>[role,{dark:{foreground:["#ff0000","#00ff00","#0000ff","#ff00ff"][i]}}]));
  predecessor = preview;
  await renderer.refresh(document);
  await rendered(workspace, document, "four independent rendered roles", [
    { needle: "attribute text", expected: "rgb(255, 0, 0)" },
    { needle: "content text", expected: "rgb(0, 255, 0)" },
    { needle: '"attribute text', length: 1, expected: "rgb(0, 0, 255)" },
    { needle: '"content text', length: 1, expected: "rgb(255, 0, 255)" },
    ...native.map((sample, i) => ({ ...sample, expected: before[i] })),
  ]);
  const editorSettings = vscode.workspace.getConfiguration('editor');
  const decoration = () => ui<{textDecoration:string}>(workspace,{action:'text-style',needle:'content text'});
  const decorations: Record<string, string> = {};
  for (const [label, underline, strikethrough, nativeUnderline, nativeStrike, foreground] of [
    ['both Native', 'native', 'native', true, true, '#124447'],
    ['authored underline', true, 'native', false, true, '#334447'],
    ['authored strikethrough', 'native', true, true, false, '#554447'],
    ['both authored', true, true, false, false, '#774447'],
  ] as const) {
    predecessor = initialAppearance();
    await renderer.refresh(document);
    await editorSettings.update('semanticTokenColorCustomizations', { rules: {
      hsonString: { foreground: '#223344', underline: nativeUnderline, strikethrough: nativeStrike }, hsonQuote: '#334455',
    } }, vscode.ConfigurationTarget.Workspace);
    const nativeLine = [nativeUnderline ? 'underline' : '', nativeStrike ? 'line-through' : ''].filter(Boolean).join(' ') || 'none';
    let baselineLine: string | undefined;
    for (let attempt = 0; attempt < 15 && baselineLine !== nativeLine; attempt++) {
      baselineLine = (await decoration()).textDecoration;
    }
    assert.equal(baselineLine, nativeLine, label + ' native baseline');
    preview.overrides.all!['value.string'] = {dark:{underline,strikethrough,foreground}};
    predecessor = preview;
  await renderer.refresh(document);
    await rendered(workspace,document,label + ' with native styling',[
      {needle:'content text',expected:rgb(foreground)},
    ]);
    decorations[label] = (await decoration()).textDecoration;
  }
  console.log('Rendered text-decoration ownership', JSON.stringify(decorations));
  // VS Code exposes one CSS text-decoration value for the entire range. These
  // probes expose the mixed-ownership limitation without masking either case.
  assert.equal(decorations['both Native'], 'underline line-through');
  assert.equal(decorations['both authored'], 'underline line-through');
  assert.ok(decorations['authored underline']!.includes('underline'));
  assert.ok(decorations['authored strikethrough']!.includes('line-through'));
  if (decorations['authored underline'] !== 'underline line-through'
    || decorations['authored strikethrough'] !== 'underline line-through') {
    console.log('VS Code limitation: an authored text-decoration line replaces the Native line in mixed cases');
  }
  preview.overrides.all!['value.string'] = {dark:{foreground:'#00ff00'}};
  predecessor = preview;
  await renderer.refresh(document);
  assert.equal(editor.document, document);
  await vscode.workspace.getConfiguration("editor").update("semanticHighlighting.enabled", false, vscode.ConfigurationTarget.Workspace);
  await rendered(workspace, document, "appearance also overrides TextMate with semantic tokens disabled", [
    { needle: "attribute text", expected: "rgb(255, 0, 0)" }, { needle: "content text", expected: "rgb(0, 255, 0)" },
  ]);
  renderer.dispose();
  renderer.dispose();
  await rendered(workspace, document, "disposal restores TextMate styling", [{ needle: "attribute text", expected: "rgb(17, 34, 51)" }]);
  await vscode.workspace.getConfiguration("editor").update("semanticHighlighting.enabled", true, vscode.ConfigurationTarget.Workspace);
  await vscode.workspace.getConfiguration("editor").update("semanticTokenColorCustomizations", undefined, vscode.ConfigurationTarget.Workspace);
  await vscode.workspace.getConfiguration("editor").update("tokenColorCustomizations", undefined, vscode.ConfigurationTarget.Workspace);
  console.log("ok - actual native editor colors: four independent roles, host/branding/bracket preservation, disposable renderer");
}

export async function run(scratchpadStorage?: vscode.Memento): Promise<void> {
  const workspace = process.env.HSON_APPEARANCE_WORKSPACE!;
  const extension = vscode.extensions.getExtension("terminal-gothic.hson-language")!;
  await extension.activate();
  if (process.env.HSON_SCRATCHPAD_TESTS === "1") {
    await checkScratchpads(workspace, scratchpadStorage);
    await completeEditorTest("scratchpads");
    return;
  }
  const reloaded = process.env.HSON_APPEARANCE_RELOAD === "1";
  if (!reloaded) {
    await checkEventAppearance(workspace);
    await checkNativeCompatibility(workspace, extension);
  }
  await checkInstalledAppearance(workspace, reloaded);
  await completeEditorTest("appearance");
}
