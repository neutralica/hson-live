import type ts from "typescript";
import { createHash, randomUUID } from "node:crypto";
import { isRecord, nativeTokenTypes, nativeTokenModifiers, NATIVE_SEMANTIC_COMMAND, NATIVE_SEMANTIC_PROTOCOL,
  NATIVE_REQUEST_LIMIT, SEMANTIC_DOCUMENT_LIMIT } from "../native-semantic-tokens.js";

// Weak identities distinguish actual compiler graphs across project lifetimes.
const sessions = new WeakSet<ts.server.Session<unknown>>();
const projects = new WeakMap<ts.server.Project, string>();
const programs = new WeakMap<ts.Program, number>();
let programCount = 0;

function program_identity(program: ts.Program): number {
  let identity = programs.get(program);
  if (identity === undefined) programs.set(program, identity = ++programCount);
  return identity;
}

const hashes = new WeakMap<ts.IScriptSnapshot, string>();

function snapshot_hash(snapshot: ts.IScriptSnapshot, text: string): string {
  let hash = hashes.get(snapshot);
  if (hash === undefined) {
    hash = createHash("sha256").update(text).digest("hex");
    hashes.set(snapshot, hash);
  }
  return hash;
}

type AuthoredEvidence = Readonly<{
  program: () => ts.Program | undefined;
  partEventStarts: (program: ts.Program, file: string, text: string) => number[] | undefined;
}>;

export function register_native_semantic_tokens(typescript: typeof ts, info: ts.server.PluginCreateInfo,
  authoredEvidence: (project: ts.server.Project) => AuthoredEvidence | undefined): void {
  const session = info.session, service = info.project.projectService;
  if (session === undefined || sessions.has(session)) return;
  session.addProtocolHandler(NATIVE_SEMANTIC_COMMAND, request => {
    const args: unknown = request.arguments;
    const absent = { response: {}, responseRequired: true };
    if (typescript.SemanticClassificationFormat.TwentyTwenty !== "2020") return absent;
    if (!isRecord(args) || typeof args.file !== "string") return absent;
    const file = typescript.server.toNormalizedPath(args.file);
    const project = service.getDefaultProjectForFile(file, args.probe !== true);
    if (!project?.languageServiceEnabled) return absent;
    const language = project.getLanguageService();
    const authored = authoredEvidence(project);
    const readPrograms = () => {
      const native = language.getProgram();
      if (native === undefined) return undefined;
      const source = authored === undefined ? native : authored.program();
      return source === undefined || service.getDefaultProjectForFile(file, false) !== project ? undefined : {native, source};
    };
    const revisionOf = ({native, source}: NonNullable<ReturnType<typeof readPrograms>>) => {
      let identity = projects.get(project);
      if (identity === undefined) projects.set(project, identity = randomUUID());
      return identity + ":" + program_identity(native) + ":" + program_identity(source);
    };
    if (args.probe === true) {
      const programs = readPrograms();
      return programs === undefined ? absent
        : { response: { protocol: NATIVE_SEMANTIC_PROTOCOL, revision: revisionOf(programs) }, responseRequired: true };
    }
    const partEventsOnly = args.partEventsOnly === true;
    const {start: offset, length, requestId} = args;
    if (typeof args.textHash !== "string" || !partEventsOnly && (
      typeof offset !== "number" || !Number.isSafeInteger(offset) || offset < 0
      || typeof length !== "number" || !Number.isSafeInteger(length) || length <= 0
      || length > NATIVE_REQUEST_LIMIT || typeof requestId !== "string")) return absent;
    const script = project.projectService.getScriptInfoForNormalizedPath(file);
    if (script === undefined) return absent;
    const snapshot = script.getSnapshot();
    const textLength = snapshot.getLength();
    if (textLength > SEMANTIC_DOCUMENT_LIMIT || !partEventsOnly
      && typeof offset === "number" && typeof length === "number" && offset + length > textLength) return absent;
    const text = snapshot.getText(0, textLength);
    const textHash = snapshot_hash(snapshot, text);
    if (textHash !== args.textHash) return absent;
    const before = readPrograms();
    if (before === undefined || before.source.getSourceFile(file)?.text !== text
      || script.getSnapshot() !== snapshot) return absent;
    const starts = partEventsOnly || offset === 0
      ? authored === undefined ? [] : authored.partEventStarts(before.source, file, text)
      : [];
    if (starts === undefined) return absent;
    if (partEventsOnly) {
      return { responseRequired: true, response: { protocol: NATIVE_SEMANTIC_PROTOCOL, revision: revisionOf(before), textHash, partEvents: starts } };
    }
    if (typeof offset !== "number" || typeof length !== "number") return absent;
    // Use the installed classifier and its authored coordinate mapping. Reject
    // the whole packet if that invocation advances either of its inputs.
    const spans = language.getEncodedSemanticClassifications(file,
      { start: offset, length }, typescript.SemanticClassificationFormat.TwentyTwenty).spans;
    const after = readPrograms();
    if (after?.native !== before.native || after.source !== before.source
      || script.getSnapshot() !== snapshot || spans.length % 3 !== 0) return absent;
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
    return { responseRequired: true, response: { protocol: NATIVE_SEMANTIC_PROTOCOL, requestId,
      start: offset, length, textHash, revision: revisionOf(before),
      partEvents: starts,
      legend: { tokenTypes: nativeTokenTypes, tokenModifiers: nativeTokenModifiers }, data } };
  });
  sessions.add(session);
}
