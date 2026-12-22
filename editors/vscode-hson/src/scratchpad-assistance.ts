import * as vscode from "vscode";
import { scratchpadCompletions } from "./scratchpad-completion.js";
import { source_revision } from "./source-revision.js";
import type { BindingSnapshot } from "./binding-intelligence.js";
import { validateStandalone } from "./document-diagnostics.js";
import { mixedScratchpadScheme, type AppearanceScratchpads } from "./scratchpads.js";

export function registerScratchpadAssistance(context: vscode.ExtensionContext, scratchpads: AppearanceScratchpads,
  snapshot: (document: vscode.TextDocument) => BindingSnapshot): void {
  const revision = (document: vscode.TextDocument, text: string) => source_revision({uri: document.uri.toString(),
    version: document.version, fileName: document.fileName, languageId: document.languageId, text, mixedScratchpad: true});
  const checks = vscode.languages.createDiagnosticCollection("hson-scratchpad-selection");
  const checkSelection = (family: "data" | "document"): void => {
    const editor = vscode.window.activeTextEditor;
    if (!editor || !scratchpads.isMixed(editor.document)) return;
    const document = editor.document;
    const offset = document.offsetAt(editor.selection.active);
    const text = document.getText();
    const region = editor.selection.isEmpty
      ? revision(document, text).regions.find(candidate => candidate.start <= offset && offset <= candidate.end)
      : { start: document.offsetAt(editor.selection.start), end: document.offsetAt(editor.selection.end) };
    if (!region) return;
    const issues = validateStandalone(text.slice(region.start, region.end), family);
    const name = family === "data" ? "Data" : "Document";
    const range = (start: number, end: number) => new vscode.Range(
      document.positionAt(region.start + start), document.positionAt(region.start + end));
    checks.clear();
    checks.set(document.uri, issues.map(issue => {
      const diagnostic = new vscode.Diagnostic(range(issue.range.start, issue.range.end), issue.message);
      diagnostic.source = "Hson Scratchpad · " + name;
      diagnostic.code = issue.code;
      diagnostic.relatedInformation = issue.related.map(related => new vscode.DiagnosticRelatedInformation(
        new vscode.Location(document.uri, range(related.range.start, related.range.end)), related.message));
      return diagnostic;
    }));
    vscode.window.setStatusBarMessage("Hson selection as " + name + (issues.length === 0 ? " passed" : " · see Problems"), 4000);
  };

  context.subscriptions.push(checks,
    vscode.commands.registerCommand("hson.openScratchpad", () => scratchpads.openMixed(false)),
    vscode.commands.registerCommand("hson.checkScratchpadSelectionAsData", () => checkSelection("data")),
    vscode.commands.registerCommand("hson.checkScratchpadSelectionAsDocument", () => checkSelection("document")),
    vscode.workspace.onDidChangeTextDocument(event => { if (event.contentChanges.length) checks.delete(event.document.uri); }),
    vscode.workspace.onDidCloseTextDocument(document => checks.delete(document.uri)),
    vscode.window.onDidChangeTextEditorSelection(event => checks.delete(event.textEditor.document.uri)),
    vscode.languages.registerCompletionItemProvider(["untitled", mixedScratchpadScheme].map(scheme => ({ language: "hson", scheme })), {
      provideCompletionItems(document, position) {
        if (!scratchpads.isMixed(document)) return [];
        const text = document.getText();
        return scratchpadCompletions(text, document.offsetAt(position), revision(document, text), snapshot(document)).map(({candidate, range, cursorInInsert}) => {
          const kind = candidate.kind === "member" ? vscode.CompletionItemKind.Field
            : candidate.kind === "reference" ? vscode.CompletionItemKind.Variable : vscode.CompletionItemKind.Keyword;
          const item = new vscode.CompletionItem(candidate.label, kind);
          item.range = new vscode.Range(document.positionAt(range.start), document.positionAt(range.end));
          item.detail = candidate.detail;
          item.sortText = candidate.sortText;
          if (cursorInInsert === undefined) item.insertText = candidate.insertText;
          else {
            const snippet = new vscode.SnippetString().appendText(candidate.insertText.slice(0, cursorInInsert));
            item.insertText = snippet.appendTabstop(0).appendText(candidate.insertText.slice(cursorInInsert));
          }
          return item;
        });
      },
    }, "<", ":", " ", ".", "[", "«", "{"),
  );
}
