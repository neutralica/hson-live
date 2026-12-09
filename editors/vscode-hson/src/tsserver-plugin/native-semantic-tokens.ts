import type ts from "typescript";
import { createHash, randomUUID } from "node:crypto";
import { isRecord, nativeTokenTypes, nativeTokenModifiers, NATIVE_SEMANTIC_COMMAND, NATIVE_SEMANTIC_PROTOCOL,
  NATIVE_REQUEST_LIMIT, SEMANTIC_DOCUMENT_LIMIT } from "../native-semantic-tokens.js";

// Weak identities distinguish recreated projects and different server processes.
const sessions = new WeakSet<ts.server.Session<unknown>>();
const projects = new WeakMap<ts.server.Project, string>();

function semantic_revision(project: ts.server.Project): string {
  let identity = projects.get(project);
  if (identity === undefined) projects.set(project, identity = randomUUID());
  return identity + ":" + project.getProjectVersion();
}

export function register_native_semantic_tokens(typescript: typeof ts, info: ts.server.PluginCreateInfo,
  partEvents: (project: ts.server.Project, file: string, text: string) => number[]): void {
  const session = info.session;
  if (session === undefined || sessions.has(session)) return;
  session.addProtocolHandler(NATIVE_SEMANTIC_COMMAND, request => {
    const args: unknown = request.arguments;
    const absent = { response: {}, responseRequired: true };
    if (typescript.SemanticClassificationFormat.TwentyTwenty !== "2020") return absent;
    if (!isRecord(args) || typeof args.file !== "string") return absent;
    const file = typescript.server.toNormalizedPath(args.file);
    const service = info.project.projectService;
    if (args.probe === true) {
      const project = service.getDefaultProjectForFile(file, false);
      return project?.languageServiceEnabled
        ? { response: { protocol: NATIVE_SEMANTIC_PROTOCOL, revision: semantic_revision(project) }, responseRequired: true }
        : absent;
    }
    if (args.partEventsOnly === true) {
      const project = service.getDefaultProjectForFile(file, true), script = service.getScriptInfoForNormalizedPath(file);
      if (!project?.languageServiceEnabled || !script || typeof args.textHash !== "string") return absent;
      const snapshot = script.getSnapshot();
      if (snapshot.getLength() > SEMANTIC_DOCUMENT_LIMIT) return absent;
      const text = snapshot.getText(0, snapshot.getLength());
      if (createHash("sha256").update(text).digest("hex") !== args.textHash) return absent;
      const starts = partEvents(project, file, text);
      return { responseRequired: true, response: { protocol: NATIVE_SEMANTIC_PROTOCOL, revision: semantic_revision(project),
        textHash: args.textHash, partEvents: starts } };
    }
    if (typeof args.start !== "number" || typeof args.length !== "number"
      || !Number.isSafeInteger(args.start) || args.start < 0 || !Number.isSafeInteger(args.length) || args.length <= 0
      || args.length > NATIVE_REQUEST_LIMIT || typeof args.textHash !== "string" || typeof args.requestId !== "string") return absent;
    const project = service.getDefaultProjectForFile(file, true);
    const script = service.getScriptInfoForNormalizedPath(file);
    if (!project?.languageServiceEnabled || script === undefined) return absent;
    const version = script.getLatestVersion(), snapshot = script.getSnapshot();
    if (snapshot.getLength() > SEMANTIC_DOCUMENT_LIMIT || args.start + args.length > snapshot.getLength()) return absent;
    const text = snapshot.getText(0, snapshot.getLength());
    const textHash = createHash("sha256").update(text).digest("hex");
    if (textHash !== args.textHash) return absent;
    // Reuse the project's installed service, including its existing authored
    // coordinate mapping. No new Program, parser, classifier, or provider.
    const spans = project.getLanguageService().getEncodedSemanticClassifications(file,
      { start: args.start, length: args.length }, typescript.SemanticClassificationFormat.TwentyTwenty).spans;
    if (script.getLatestVersion() !== version || spans.length % 3 !== 0) return absent;
    const data: number[] = [];
    let previousLine = 0, previousCharacter = 0, previousEnd = -1;
    for (let index = 0; index < spans.length; index += 3) {
      const start = spans[index]!, length = spans[index + 1]!, classification = spans[index + 2]!;
      if (![start, length, classification].every(Number.isSafeInteger) || start < 0 || length <= 0
        || start < previousEnd || start + length > text.length || classification < 256 || classification > 0xffffffff) return absent;
      previousEnd = start + length;
      const begin = script.positionToLineOffset(start), end = script.positionToLineOffset(start + length);
      let emitted = false;
      for (let line = begin.line; line <= end.line; line++) {
        const lineSpan = script.lineToTextSpan(line);
        const lineLength = text.slice(lineSpan.start, lineSpan.start + lineSpan.length).replace(/[\r\n]+$/, "").length;
        const character = line === begin.line ? begin.offset - 1 : 0;
        const stop = line === end.line ? end.offset - 1 : lineLength;
        if (stop <= character) continue; // Only physical newline/empty-line portions.
        const delta = line - 1 - previousLine;
        data.push(delta, delta === 0 ? character - previousCharacter : character, stop - character,
          Math.floor(classification / 256) - 1, classification % 256);
        previousLine = line - 1; previousCharacter = character;
        emitted = true;
      }
      if (!emitted) return absent;
    }
    const starts = args.start === 0 ? partEvents(project, file, text) : [];
    return { responseRequired: true, response: { protocol: NATIVE_SEMANTIC_PROTOCOL, requestId: args.requestId,
      start: args.start, length: args.length, textHash, revision: semantic_revision(project),
      partEvents: starts,
      legend: { tokenTypes: nativeTokenTypes, tokenModifiers: nativeTokenModifiers }, data } };
  });
  sessions.add(session);
}
