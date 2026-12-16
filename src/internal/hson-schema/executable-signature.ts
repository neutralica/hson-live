import type ts from "typescript";
import { is_hson_identifier, is_valid_hson_data_name } from "../../core/hson-name.js";
import type { ExecutableDataType, ExecutableParameter, ExecutableSignature } from "../executable-signature.js";

/** Resolve a named export in a checked entry. Nothing in the entry is evaluated. */
export function infer_executable_signature(typescript: typeof ts, program: ts.Program, entry: ts.SourceFile,
  name: string, outcome = false): ExecutableSignature {
  function invalid(detail: string): never {
    throw new TypeError(`Cannot infer signature of ${name} in ${entry.fileName}. ${detail}`);
  }
  if (!is_hson_identifier(name)) invalid("Expected a governed export identifier.");
  const checker = program.getTypeChecker();
  const module = checker.getSymbolAtLocation(entry);
  const symbol = module && checker.getExportsOfModule(module).find(candidate => candidate.name === name);
  if (symbol === undefined) return invalid("Expected a static executable export.");
  const signatures = checker.getTypeOfSymbolAtLocation(symbol, entry).getCallSignatures();
  if (signatures.length !== 1 || signatures[0].typeParameters?.length) {
    return invalid("Expected one concrete, non-overloaded function signature.");
  }
  const signature = signatures[0];
  if (signature.thisParameter !== undefined || signature.parameters.length > 64) invalid("Unsupported parameter list.");
  const active = new Set<ts.Type>();
  let remaining = 1024;
  function data(type: ts.Type, depth = 0, optional = false): ExecutableDataType {
    if (--remaining < 0 || depth > 32 || active.has(type)) return invalid("Unproved recursive or excessive Data type.");
    const nested = (child: ts.Type) => data(child, depth + 1);
    active.add(type);
    try {
      const flags = type.flags;
      const typeFlags = typescript.TypeFlags;
      if (flags & typeFlags.String) return "str";
      if (flags & typeFlags.Number) return "num";
      if (flags & typeFlags.Boolean) return "bool";
      if (flags & typeFlags.Null) return "null";
      if (type.isStringLiteral() || type.isNumberLiteral()) return { exact: type.value };
      if (flags & typeFlags.BooleanLiteral) return { exact: checker.typeToString(type) === "true" };
      if (type.isUnion()) {
        const choices = type.types.filter(member => !optional || !(member.flags & typeFlags.Undefined)).map(nested);
        if (choices.length === 0) return invalid("Optional parameter does not declare a Data type.");
        return choices.length === 1 ? choices[0] : { union: choices };
      }
      if (checker.isArrayType(type) && is_type_reference(typescript, type)) {
        return { array: nested(checker.getTypeArguments(type)[0]) };
      }
      if (checker.isTupleType(type) && is_type_reference(typescript, type) && is_tuple_type(type.target)) {
        const { elementFlags } = type.target;
        return { tuple: checker.getTypeArguments(type).map((item, index) => {
          const element = elementFlags[index];
          if (element === undefined || element & typescript.ElementFlags.Variable) return invalid("Expandable tuple elements require an explicit contract.");
          const optional = (element & typescript.ElementFlags.Optional) !== 0;
          return { name: String(index), type: data(item, depth + 1, optional), ...(optional ? { optional: true } : {}) };
        }) };
      }
      if (type.isClassOrInterface() && type.symbol?.flags & typescript.SymbolFlags.Class) return invalid("Class instances are outside the Data boundary.");
      if (!(flags & typeFlags.Object) || type.getCallSignatures().length || type.getConstructSignatures().length
        || checker.getIndexInfosOfType(type).length) return invalid("Type has no bounded Hson Data proof.");
      return {
        object: type.getProperties().map(field => {
          if (!is_valid_hson_data_name(field.name) || field.name.startsWith("__@")) return invalid("Invalid or symbolic Data member.");
          const optional = (field.flags & typescript.SymbolFlags.Optional) !== 0;
          const member = checker.getTypeOfSymbolAtLocation(field, field.valueDeclaration ?? field.declarations?.[0] ?? entry);
          return { name: field.name, type: data(member, depth + 1, optional), ...(optional ? { optional: true } : {}) };
        }),
      };
    } finally {
      active.delete(type);
    }
  }
  const parameters = signature.parameters.map((parameter): ExecutableParameter => {
    const location = parameter.valueDeclaration;
    if (location === undefined || !typescript.isParameter(location) || location.dotDotDotToken) {
      return invalid("A positional parameter requires a fixed declaration.");
    }
    const optional = Boolean(location.questionToken || location.initializer);
    const type = checker.getTypeOfSymbolAtLocation(parameter, location);
    return { name: typescript.isIdentifier(location.name) ? parameter.name : location.name.getText(), type: data(type, 0, optional),
      ...(optional ? { optional: true } : {}) };
  });
  if (outcome) return {parameters, result: "null", successive: false};
  const returned = checker.getReturnTypeOfSignature(signature);
  const awaited = checker.getAwaitedType(returned);
  if (awaited === undefined) return invalid("Return does not resolve to a proved Data type.");
  const base = awaited.symbol?.name;
  const successive = (base === "Generator" || base === "AsyncGenerator" || base === "IterableIterator" || base === "AsyncIterableIterator")
    && awaited.symbol.declarations?.some(declaration => program.isSourceFileDefaultLibrary(declaration.getSourceFile())) === true;
  const result = successive && is_type_reference(typescript, awaited) ? checker.getTypeArguments(awaited)[0] : awaited;
  if (result === undefined) return invalid("Successive return requires a proved yield type.");
  return { parameters, result: data(result), successive };
}

function is_type_reference(typescript: typeof ts, type: ts.Type): type is ts.TypeReference {
  return (type.flags & typescript.TypeFlags.Object) !== 0 && "objectFlags" in type
    && typeof type.objectFlags === "number" && (type.objectFlags & typescript.ObjectFlags.Reference) !== 0;
}

function is_tuple_type(type: ts.GenericType): type is ts.TupleType {
  return "elementFlags" in type;
}
