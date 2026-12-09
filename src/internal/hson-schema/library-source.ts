import defaultTs from "typescript";
import type ts from "typescript";
import { immutable_source_declaration } from "./schema-identity.js";
import { hson_package_declaration_path, package_value_import, hson_source_alias_eligible, hson_source_syntactic_eligibility, read_supported_hson_import_symbols } from "../embedded-hson/discover-hson-tagged-templates.js";

/** Literal source coordinates only; runtime membership and Schema checks remain runtime work. */
export function literal_member(expression: ts.Expression, ts: typeof defaultTs = defaultTs): Readonly<{ owner: ts.Expression; name: string }> | undefined {
  if ((expression.flags & ts.NodeFlags.OptionalChain) !== 0) return undefined;
  if (ts.isPropertyAccessExpression(expression)) return { owner: expression.expression, name: expression.name.text };
  if (ts.isElementAccessExpression(expression) && ts.isStringLiteral(expression.argumentExpression)) {
    return { owner: expression.expression, name: expression.argumentExpression.text };
  }
  return undefined;
}

export type LibrarySourceSelection = Readonly<{
  map: ts.Identifier;
  library: ts.StringLiteral | undefined;
  facade: ts.Expression;
  selector: ts.Expression;
  family: "doc" | "data" | "parts";
  required: boolean;
  checked: boolean;
}>;

/** Require the official selector signature, not merely a property with a familiar name. */
export function library_source_selection(expression: ts.Expression, checker: ts.TypeChecker, ts: typeof defaultTs = defaultTs): LibrarySourceSelection | undefined {
  let namespace: ts.Expression;
  let library: ts.StringLiteral | undefined;
  let required = true;
  let checked = false;
  if (ts.isCallExpression(expression)) {
    if ((expression.flags & ts.NodeFlags.OptionalChain) !== 0
      || expression.arguments.length < 1 || expression.arguments.length > 2) return undefined;
    const member = literal_member(expression.expression, ts);
    required = member?.name === "must";
    namespace = required && member !== undefined ? member.owner : expression.expression;
    const name = expression.arguments[0];
    library = name !== undefined && ts.isStringLiteral(name) ? name : undefined;
    checked = expression.arguments.length === 2;
  } else {
    const member = literal_member(expression, ts);
    if (member === undefined || is_reserved_selector_property(member.name)) return undefined;
    namespace = member.owner;
    library = ts.factory.createStringLiteral(member.name);
  }
  const family = literal_member(namespace, ts);
  if (family === undefined || !ts.isIdentifier(family.owner)
    || (family.name !== "doc" && family.name !== "data" && family.name !== "parts")) return undefined;
  const signatures = checker.getSignaturesOfType(checker.getTypeAtLocation(namespace), ts.SignatureKind.Call);
  if (!signatures.some(signature => {
    const declaration = signature.getDeclaration();
    return declaration !== undefined && official_library_source(declaration, "library-selectors.types");
  })) return undefined;
  return { map: family.owner, library, facade: expression, selector: namespace, family: family.name, required, checked };
}

const reserved = new Set([
  "must", "name", "length", "then", "toJSON", "call", "apply", "bind", "prototype", "constructor",
  "__proto__", "arguments", "caller", "toString", "toLocaleString", "valueOf", "hasOwnProperty",
  "isPrototypeOf", "propertyIsEnumerable", "__defineGetter__", "__defineSetter__", "__lookupGetter__", "__lookupSetter__",
]);

export function is_reserved_selector_property(name: string): boolean { return reserved.has(name); }

export function official_library_source(declaration: ts.Declaration, file: string): boolean {
  const path = hson_package_declaration_path(declaration.getSourceFile().fileName);
  return path === `src/types/${file}.ts` || path === `dist/types/${file}.d.ts`;
}

/** Shared construction/admission recognition for static candidates. No evaluation or alias guessing. */
export function library_source_definitions(
  expression: ts.Expression,
  checker: ts.TypeChecker,
  mapSymbols: ReadonlySet<ts.Symbol>,
  localConstructionOnly = false,
  ts: typeof defaultTs = defaultTs,
  eligible = hson_source_syntactic_eligibility(ts),
): ts.ObjectLiteralExpression | undefined {
  // Schema preflight retains its fresh-literal boundary and lazy checker work.
  if (!ts.isCallExpression(expression) || expression.arguments[0] === undefined || !ts.isObjectLiteralExpression(expression.arguments[0])) return undefined;
  const source = library_source_admission(expression, checker, mapSymbols, localConstructionOnly, ts, eligible);
  return source?.eligible && ts.isObjectLiteralExpression(source.definitions) ? source.definitions : undefined;
}

/** Recognition is independent of whether the argument has a statically known inventory. */
export function library_source_admission(
  expression: ts.Expression, checker: ts.TypeChecker, mapSymbols: ReadonlySet<ts.Symbol>,
  localConstructionOnly = false, ts: typeof defaultTs = defaultTs,
  eligible = hson_source_syntactic_eligibility(ts),
): Readonly<{ call: ts.CallExpression; operation: "create" | "admit"; family: "local" | "locus";
  receiver: ts.Expression; definitions: ts.Expression; eligible: boolean; owner: ts.CallExpression }> | undefined {
  if (!ts.isCallExpression(expression) || (expression.flags & ts.NodeFlags.OptionalChain) !== 0) return undefined;
  const member = literal_member(expression.expression, ts);
  const definitions = expression.arguments[0];
  if (member === undefined || definitions === undefined) return undefined;
  if (member.name !== "create" && member.name !== "admit") return undefined;
  const result = (operation: "create" | "admit", family: "local" | "locus", provenanceEligible: boolean,
    owner = expression) => ({ call: expression, operation, family, receiver: member.owner, definitions,
    eligible: eligible(expression) && provenanceEligible, owner });
  const constructor = official_library_constructor(expression, checker, mapSymbols, ts, eligible);
  if (constructor !== undefined && (constructor.family === "local" || !localConstructionOnly)) {
    return result(constructor.operation, constructor.family, constructor.eligible);
  }
  if (localConstructionOnly || member.name !== "admit" || expression.arguments.length > 2) return undefined;
  const declaration = checker.getResolvedSignature(expression)?.getDeclaration();
  if (declaration !== undefined) {
    const family = official_library_source(declaration, "livemap.types") ? "local"
      : expression.arguments.length === 1 && official_library_source(declaration, "locus.core.types") ? "locus" : undefined;
    const receiver = family === undefined ? undefined : official_receiving_value(member.owner, family, checker, ts, eligible);
    if (family !== undefined && receiver !== undefined) return result(member.name, family, receiver.eligible && eligible(declaration), receiver.call);
  }
  return undefined;
}

function official_map_source(owner: ts.Expression, operation: "locus" | "create", checker: ts.TypeChecker,
  mapSymbols: ReadonlySet<ts.Symbol>, ts: typeof defaultTs, eligible: (node: ts.Node) => boolean, eventOwner: boolean): Readonly<{ eligible: boolean }> | undefined {
  const umbrella = literal_member(owner, ts);
  const roots = read_supported_hson_import_symbols(owner.getSourceFile(), checker, [], "hson", ts);
  const rootSymbol = umbrella !== undefined && ts.isIdentifier(umbrella.owner) ? checker.getSymbolAtLocation(umbrella.owner) : undefined;
  if (umbrella?.name === "liveMap" && rootSymbol !== undefined && roots.has(rootSymbol)) {
    const target = checker.getAliasedSymbol(rootSymbol);
    const declaration = target.valueDeclaration;
    const path = declaration === undefined ? undefined : hson_package_declaration_path(declaration.getSourceFile().fileName);
    return target.name === "hson" && (path === "src/hson.ts" || path === "dist/hson.d.ts")
      ? { eligible: eventOwner ? package_value_import(ts, checker, rootSymbol, eligible) === target : hson_source_alias_eligible(rootSymbol, checker, eligible, ts, true) } : undefined;
  }
  const namespace = umbrella?.name === "hsonLiveMap" ? umbrella : undefined;
  const reference = namespace?.owner ?? owner;
  if (!ts.isIdentifier(reference)) return undefined;
  const symbol = checker.getSymbolAtLocation(reference);
  if (symbol === undefined || !mapSymbols.has(symbol) || symbol.declarations?.length !== 1) return undefined;
  const imported = symbol.declarations[0];
  if (imported === undefined) return undefined;
  const namespaceMember = ts.isNamespaceImport(imported) ? namespace?.name ?? (operation === "locus" ? "locus" : undefined) : undefined;
  if (ts.isNamespaceImport(imported) ? namespaceMember === undefined : namespace !== undefined) return undefined;
  let provenanceEligible = hson_source_alias_eligible(symbol, checker, eligible, ts, true, namespaceMember);
  const unalias = (value: ts.Symbol): ts.Symbol => (value.flags & ts.SymbolFlags.Alias) !== 0 ? checker.getAliasedSymbol(value) : value;
  let target = unalias(symbol);
  let name = "hsonLiveMap";
  let files = ["livemap/livemap.public", "livemap/livemap.facade", "livemap/data"];
  if (ts.isNamespaceImport(imported)) {
    const exported = checker.getExportsOfModule(target).find(value => value.name === namespaceMember);
    if (exported === undefined) return undefined;
    provenanceEligible &&= hson_source_alias_eligible(exported, checker, eligible, ts, true);
    target = unalias(exported);
    if (namespaceMember === "locus") { name = "locus"; files = ["locus/locus.facade"]; }
  }
  // Import/export aliases preserve values. A consumer variable annotated with
  // an official type does not: require the exported value's own declaration.
  const declaration = target.valueDeclaration;
  const path = declaration === undefined ? undefined : hson_package_declaration_path(declaration.getSourceFile().fileName);
  return target.name === name && files.some(file => path === `src/api/${file}.ts` || path === `dist/api/${file}.d.ts`)
    ? { eligible: provenanceEligible && (!eventOwner || package_value_import(ts, checker, symbol, eligible,
      namespaceMember) === target) } : undefined;
}

/** Called declarations and exported values jointly establish constructor ownership. */
export function official_library_constructor(expression: ts.Expression, checker: ts.TypeChecker, mapSymbols: ReadonlySet<ts.Symbol>, ts: typeof defaultTs,
  eligible: (node: ts.Node) => boolean, eventOwner = false):
  Readonly<{ operation: "create"; family: "locus" | "local"; eligible: boolean }> | undefined {
  if (!ts.isCallExpression(expression) || (expression.flags & ts.NodeFlags.OptionalChain) !== 0) return undefined;
  const member = literal_member(expression.expression, ts);
  if (member === undefined || member.name !== "create") return undefined;
  // Do not instantiate generic constructor signatures just to recognize their origin.
  const declaration = checker.getTypeAtLocation(expression.expression).getSymbol()?.valueDeclaration
    ?? checker.getPropertyOfType(checker.getTypeAtLocation(member.owner), member.name)?.declarations?.[0];
  const origin = declaration === undefined ? undefined : hson_package_declaration_path(declaration.getSourceFile().fileName);
  const localOrigin = ["livemap.creation", "livemap.facade", "livemap.public", "data"].some(file =>
    origin === `src/api/livemap/${file}.ts` || origin === `dist/api/livemap/${file}.d.ts`);
  if (expression.arguments.length <= 2 && localOrigin && declaration !== undefined) {
    const source = official_map_source(member.owner, "create", checker, mapSymbols, ts, eligible, eventOwner);
    if (source !== undefined) return { operation: "create", family: "local",
      eligible: source.eligible && eligible(expression) && eligible(declaration) };
  }
  const locus = literal_member(member.owner, ts);
  if (member.name === "create" && expression.arguments.length >= 1 && expression.arguments.length <= 2
    && locus?.name === "locus"
    && (origin === "src/api/locus/locus.public.ts" || origin === "dist/api/locus/locus.public.d.ts")) {
    const source = official_map_source(locus.owner, "locus", checker, mapSymbols, ts, eligible, eventOwner);
    if (source !== undefined) return { operation: member.name, family: "locus", eligible: source.eligible && eligible(expression) && eligible(declaration!) };
  }
  return undefined;
}

/** A compatible method type does not prove that its owner is an official receiving value. */
function official_receiving_value(input: ts.Expression, family: "locus" | "local", checker: ts.TypeChecker, ts: typeof defaultTs,
  eligible: (node: ts.Node) => boolean): Readonly<{ eligible: boolean; call: ts.CallExpression }> | undefined {
  const seen = new Set<ts.Declaration>();
  const construction = (value: ts.Expression): Readonly<{ eligible: boolean; call: ts.CallExpression }> | undefined => {
    const syntaxEligible = eligible(value);
    while (ts.isParenthesizedExpression(value) || ts.isAsExpression(value) || ts.isSatisfiesExpression(value) || ts.isAwaitExpression(value)) {
      value = value.expression;
    }
    if (ts.isIdentifier(value)) {
      const found = immutable_source_declaration(ts, checker, value, eligible);
      if (found === undefined || found.declaration.initializer === undefined || seen.has(found.declaration) || seen.size >= 16) return undefined;
      seen.add(found.declaration);
      const next = construction(found.declaration.initializer);
      return next === undefined ? undefined : { call: next.call, eligible: syntaxEligible && found.eligible && next.eligible };
    }
    if (!ts.isCallExpression(value)) return undefined;
    const symbols = read_supported_hson_import_symbols(value.getSourceFile(), checker, [], "hsonLiveMap", ts);
    const found = official_library_constructor(value, checker, symbols, ts, eligible);
    return found?.family === family ? { call: value, eligible: syntaxEligible && found.eligible } : undefined;
  };
  return construction(input);
}

/** Only colon-form, noncomputed prototype setters alter [[Prototype]] instead of defining an own property. */
export function is_object_literal_prototype_setter(property: ts.ObjectLiteralElementLike, ts: typeof defaultTs = defaultTs): boolean {
  return ts.isPropertyAssignment(property) && (ts.isIdentifier(property.name) || ts.isStringLiteral(property.name))
    && property.name.text === "__proto__";
}

/** Spreads, dynamic computed names, duplicate fields and accessors withdraw static evidence. */
export function library_source_fields(node: ts.ObjectLiteralExpression, ts: typeof defaultTs = defaultTs,
  inspect?: (relativeDepth: number) => boolean): ReadonlyMap<string, ts.Expression> | undefined {
  const evidence = library_source_field_candidates(node, ts, undefined, inspect);
  return evidence.complete ? new Map(evidence.fields.flatMap(field => field.name === undefined || field.value === undefined ? [] : [[field.name, field.value]])) : undefined;
}

/** A partial record can still establish individual fields after its last unknown key. */
export function library_source_field_candidates(node: ts.ObjectLiteralExpression, ts: typeof defaultTs = defaultTs,
  options: Readonly<{ methods?: true }> = {}, inspect?: (relativeDepth: number) => boolean) {
  const keys = new Set<string>();
  const selected = new Set<string>();
  const candidates: { name?: string; value?: ts.Expression; declaration: ts.ObjectLiteralElementLike }[] = [];
  let complete = true;
  for (const property of node.properties) {
    if (inspect?.(1) === false) { complete = false; break; }
    const name = property.name;
    if (name && inspect?.(2) === false) { complete = false; break; }
    if (is_object_literal_prototype_setter(property, ts)) continue;
    const computed = name && ts.isComputedPropertyName(name) ? name : undefined;
    if (computed && inspect?.(3) === false) { complete = false; break; }
    const literal = computed?.expression ?? name;
    const key = literal && (ts.isStringLiteralLike(literal) || ts.isNumericLiteral(literal)
      || literal === name && ts.isIdentifier(literal)) ? literal.text : undefined;
    const value = ts.isPropertyAssignment(property) ? property.initializer
      : ts.isShorthandPropertyAssignment(property) && property.objectAssignmentInitializer === undefined ? property.name : undefined;
    const method = options.methods && ts.isMethodDeclaration(property) && !ts.isComputedPropertyName(property.name);
    const duplicate = key !== undefined && keys.has(key);
    if (key !== undefined) keys.add(key);
    if (key === undefined || duplicate || value === undefined && !method) {
      if (key === undefined) selected.clear();
      else selected.delete(key);
      complete = false;
      candidates.push({ declaration: property, ...(ts.isPropertyAssignment(property) ? { value: property.initializer } : {}) });
      continue;
    }
    selected.add(key);
    candidates.push({ name: key, ...(value === undefined ? {} : { value }), declaration: property });
  }
  return { fields: candidates, complete, selected };
}
