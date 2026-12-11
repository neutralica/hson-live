import { capture_plain_instruction, freeze_owned_instruction } from "../../internal/capture-instruction.js";
import { assert_invariants } from "../../core/assert-invariants.js";
import { ELEM_TAG, ROOT_TAG, STR_TAG, VAL_TAG, HSON_META_MARKUP_PREFIX } from "../../core/constants.js";
import { clone_node } from "../../core/clone-node.js";
import {
  plan_public_attr_drop,
  plan_public_attr_set,
  plan_public_attrs_clear,
  plan_public_attrs_drop_many,
  plan_public_attrs_replace,
  plan_public_attrs_set_many,
  plan_public_flags_clear,
  plan_public_flags_set,
} from "../../core/public-attr-transitions.js";
import { is_Node, is_ordinary_element_node } from "../../core/node-guards.js";
import {
  assign_hson_node_quid,
  HsonNodeQuidValidationError,
  is_persisted_quid,
  read_hson_node_quid,
} from "../../core/hson-node-quid.js";
import type { HsonAttrs, HsonNode, Primitive } from "../../core/types.js";
import type {
  LiveMapDocumentAttrsMutationApi,
  LiveMapDocumentFlagsMutationApi,
  LiveMapDocumentMode,
  LiveMapDocumentAttributeValue,
  LiveMapDocumentAttrs,
  LiveMapDocumentContent,
  LiveMapDocumentCommitTarget,
  LiveMapDocumentRequestTarget,
  LiveMapGraphCommit,
  LiveMapGraphOp,
  LiveMapGraphInsertContentOp,
  LiveMapGraphMoveContentOp,
  LiveMapGraphRemoveAttrOp,
  LiveMapGraphReplaceAttrsOp,
  LiveMapGraphRemoveContentOp,
  LiveMapGraphSetAttrOp,
} from "../../types/livemap.types.js";
import type { LiveMapGraphEnsureQuidOp } from "./livemap.identity.types.js";
import type { LiveMapRuntimeIdentityParticipant } from "./livemap.runtime-identity.js";
import { LiveMapDocumentMutationError } from "./livemap.error.js";
import { copy_part_literal_sigils } from "../../internal/part-scalar-source.js";
import { clone_hson_graph_without_quids } from "../../core/hson-node-quid.js";
import { TransformError } from "../../core/errors.js";
import { capture_exact_hson_graph, capture_parsed_hson_graph } from "../../internal/exact-node-qualification.js";
import { admit_authored_livemap_document, is_livemap_primitive_slot, qualify_livemap_content, qualify_livemap_document } from "./livemap.node-admission.js";
import {
  build_livemap_document_identity_overlay,
  LiveMapDocumentIdentityError,
  preserve_livemap_document_identity_at_path,
  register_livemap_document_identity_at_path,
  reconcile_livemap_document_identity_overlay,
  type LiveMapDocumentIdentityEffect,
  type LiveMapDocumentIdentityOverlay,
  type LiveMapDocumentIdentityReconciliation,
} from "./livemap.document.identity.js";
import {
  append_document_path,
  document_path_effect_for_graph_operation,
  validate_document_path,
} from "./livemap.document.path.js";
import { classify_live_root_mode, is_sealed_document_graph, seal_document_graph } from "./livemap.document.js";
import {
  type DocumentGraphOp,
  type DocumentGraphReplaceContentOp,
  type DocumentReplacementLineage,
  apply_replacement_lineage,
  derive_replacement_lineage,
  normalize_replacement_lineage,
} from "./livemap.document.lineage.js";
import {
  decode_document_attr_value,
  decode_document_attrs,
  is_public_document_attr_name,
} from "./livemap.document.attrs.js";
import {
  canonicalize_document_request_target,
  normalize_document_commit_target,
  normalize_document_request_target,
  normalize_document_target,
  require_document_attr_element,
  resolve_document_commit_target,
  resolve_document_target,
} from "./livemap.document.target.js";

type DocumentOperation = LiveMapDocumentMutationError["operation"];
type PreparedTargetAuthority = "request" | "commit";

export type PreparedDocumentMutation<TOp extends DocumentGraphOp = DocumentGraphOp> = Readonly<{
  root: HsonNode;
  overlay: LiveMapDocumentIdentityOverlay;
  operation: TOp;
  identityEffects: readonly LiveMapDocumentIdentityEffect[];
}>;

/** Internal state boundary implemented by the shared LiveMap Core. */
export type LiveMapDocumentMutationController = Readonly<{
  mode: LiveMapDocumentMode;
  rev: () => number;
  captureFence: () => () => void;
  root: () => HsonNode;
  overlay: () => LiveMapDocumentIdentityOverlay;
  acquireLocalIdentity: (
    path: import("../../types/livemap.types.js").LiveMapDocumentPath,
    quid: string,
    participant?: LiveMapRuntimeIdentityParticipant,
  ) => void;
  commitOperation: <TOp extends DocumentGraphOp>(
    operation: TOp,
  ) => LiveMapGraphCommit<TOp>;
}>;

/** Build the document capability over one atomic Core controller. */
export function make_livemap_document_mutation_api(
  controller: LiveMapDocumentMutationController,
): Readonly<{
  attrs: LiveMapDocumentAttrsMutationApi;
  flags: LiveMapDocumentFlagsMutationApi;
  /** Internal atomic substrate shared by every public bulk attrs method. */
  replaceAttrs: (
    target: LiveMapDocumentRequestTarget,
    attrs: LiveMapDocumentAttrs,
  ) => LiveMapGraphCommit<LiveMapGraphReplaceAttrsOp>;
  replaceContent: (
    target: LiveMapDocumentRequestTarget,
    index: number,
    replacement: LiveMapDocumentContent,
  ) => LiveMapGraphCommit<DocumentGraphReplaceContentOp | LiveMapGraphRemoveContentOp>;
  insertContent: (
    target: LiveMapDocumentRequestTarget,
    index: number,
    content: LiveMapDocumentContent,
  ) => LiveMapGraphCommit<LiveMapGraphInsertContentOp>;
  removeContent: (
    target: LiveMapDocumentRequestTarget,
    index: number,
  ) => LiveMapGraphCommit<LiveMapGraphRemoveContentOp>;
  moveContent: (
    target: LiveMapDocumentRequestTarget,
    from: number,
    to: number,
  ) => LiveMapGraphCommit<LiveMapGraphMoveContentOp>;
}> {
  const attrs: LiveMapDocumentAttrsMutationApi = Object.freeze({
    set: (target, name, value) => set_document_attr(controller, target, name, value),
    drop: (target, name) => remove_document_attr(controller, target, name),
    setMany: (target, values) => set_many_document_attrs(controller, target, values),
    dropMany: (target, names) => drop_many_document_attrs(controller, target, names),
    clear: (target) => replace_document_attrs(controller, target, plan_public_attrs_clear()),
    replace: (target, values) => replace_document_attrs(controller, target, values),
  });
  const flags: LiveMapDocumentFlagsMutationApi = Object.freeze({
    set: (target, ...names) => set_document_flags(controller, target, names),
    clear: (target, ...names) => clear_document_flags(controller, target, names),
  });
  return Object.freeze({
    attrs,
    flags,
    replaceAttrs: (target, values) => replace_document_attrs(controller, target, values),
    replaceContent: (target, index, replacement) =>
      replace_document_content(controller, target, index, replacement),
    insertContent: (target, index, content) =>
      insert_document_content(controller, target, index, content),
    removeContent: (target, index) =>
      remove_document_content(controller, target, index),
    moveContent: (target, from, to) =>
      move_document_content(controller, target, from, to),
  });
}

/** Candidate-relative bulk intent; lowered to the existing replace-attrs operation. @internal */
export type DocumentAttrsCommand =
  | Readonly<{ kind: "setMany"; values: LiveMapDocumentAttrs }>
  | Readonly<{ kind: "dropMany" | "setFlags" | "clearFlags"; names: readonly string[] }>;

export function capture_document_attrs_command(input: DocumentAttrsCommand): DocumentAttrsCommand {
  // Select the envelope without capturing its attribute bag outside the domain mapper.
  const command = capture_plain_instruction(input, false);
  return command.kind === "setMany"
    ? Object.freeze({ kind: command.kind, values: capture_document_attrs(command.values) })
    : Object.freeze({ kind: command.kind, names: command.kind === "dropMany"
      ? normalize_attr_names(capture_plain_instruction(command.names)) : normalize_flag_names(capture_plain_instruction(command.names), true) });
}

export function lower_document_attrs_command(
  root: HsonNode, overlay: LiveMapDocumentIdentityOverlay,
  target: LiveMapDocumentCommitTarget, command: DocumentAttrsCommand,
): LiveMapGraphReplaceAttrsOp {
  const { attrs } = read_document_attrs({ mode: "document", root: () => root, overlay: () => overlay }, target);
  const captured = capture_document_attrs_command(command);
  const next = captured.kind === "setMany" ? plan_public_attrs_set_many(attrs, captured.values)
    : captured.kind === "dropMany" ? plan_public_attrs_drop_many(attrs, captured.names)
    : captured.kind === "setFlags" ? plan_public_flags_set(attrs, captured.names)
    : plan_public_flags_clear(attrs, captured.names);
  return Object.freeze({ domain: "graph", op: "replace-attrs", target, attrs: next });
}

function set_many_document_attrs(
  controller: LiveMapDocumentMutationController,
  targetInput: unknown,
  valuesInput: unknown,
): LiveMapGraphCommit<LiveMapGraphReplaceAttrsOp> {
  const { target, attrs: current } = read_document_attrs(controller, targetInput);
  const values = capture_document_attrs(valuesInput);
  return replace_document_attrs(controller, target, plan_public_attrs_set_many(current, values));
}

function drop_many_document_attrs(
  controller: LiveMapDocumentMutationController,
  targetInput: unknown,
  namesInput: unknown,
): LiveMapGraphCommit<LiveMapGraphReplaceAttrsOp> {
  const { target, attrs: current } = read_document_attrs(controller, targetInput);
  const names = normalize_attr_names(namesInput);
  return replace_document_attrs(controller, target, plan_public_attrs_drop_many(current, names));
}

function set_document_flags(
  controller: LiveMapDocumentMutationController,
  targetInput: unknown,
  namesInput: readonly unknown[],
): LiveMapGraphCommit<LiveMapGraphReplaceAttrsOp> {
  const names = normalize_flag_names(namesInput, true);
  const { target, attrs: current } = read_document_attrs(controller, targetInput);
  return replace_document_attrs(controller, target, plan_public_flags_set(current, names));
}

function clear_document_flags(
  controller: LiveMapDocumentMutationController,
  targetInput: unknown,
  namesInput: readonly unknown[],
): LiveMapGraphCommit<LiveMapGraphReplaceAttrsOp> {
  const names = normalize_flag_names(namesInput, true);
  const { target, attrs: current } = read_document_attrs(controller, targetInput);
  return replace_document_attrs(controller, target, plan_public_flags_clear(current, names));
}

function read_document_attrs(
  controller: Pick<LiveMapDocumentMutationController, "root" | "mode" | "overlay">,
  targetInput: unknown,
): Readonly<{ target: LiveMapDocumentRequestTarget; attrs: LiveMapDocumentAttrs }> {
  const operation = "replace-attrs";
  const target = normalize_document_target(targetInput, operation);
  const element = require_document_attr_element(
    resolve_document_target(controller.root(), controller.mode, controller.overlay(), target, operation),
    operation,
  );
  const attrs = decode_document_attrs(element.$_attrs ?? {});
  if (attrs === undefined) {
    throw mutation_error(
      "INVALID_DOCUMENT_REPLACEMENT",
      operation,
      "current ordinary attributes are not a canonical attribute bag",
    );
  }
  return Object.freeze({ target, attrs });
}

/** Own one ordinary attribute bag without resolving a target. @internal */
export function capture_document_attrs(input: unknown, field: "attrs" | "values" = "values"): LiveMapDocumentAttrs {
  const reason = `${field} must be a canonical ordinary-attribute bag with valid, unprotected names`;
  let captured: unknown;
  try { captured = capture_plain_instruction(input); }
  catch (cause) { throw mutation_error("INVALID_DOCUMENT_ATTRIBUTE_VALUE", "replace-attrs", reason, cause); }
  const attrs = decode_document_attrs(captured);
  if (attrs !== undefined) return attrs;
  throw mutation_error("INVALID_DOCUMENT_ATTRIBUTE_VALUE", "replace-attrs", reason);
}

function normalize_attr_names(input: unknown): readonly string[] {
  if (!Array.isArray(input)) {
    throw mutation_error(
      "INVALID_DOCUMENT_ATTRIBUTE_NAME",
      "replace-attrs",
      "names must be an array of canonical ordinary-attribute names",
    );
  }
  return Object.freeze(input.map((name) => normalize_attr_name(name, "replace-attrs")));
}

function normalize_flag_names(input: readonly unknown[], rejectStyle: boolean): readonly string[] {
  const names = input.map((name) => normalize_attr_name(name, "replace-attrs"));
  if (rejectStyle && names.includes("style")) {
    throw mutation_error(
      "INVALID_DOCUMENT_ATTRIBUTE_NAME",
      "replace-attrs",
      "style is not a semantic flag",
    );
  }
  return Object.freeze(names);
}

function replace_document_attrs(
  controller: LiveMapDocumentMutationController,
  targetInput: unknown,
  attrsInput: unknown,
): LiveMapGraphCommit<LiveMapGraphReplaceAttrsOp> {
  return submit_document_operation(controller, "replace-attrs", targetInput,
    target => ({ domain: "graph", op: "replace-attrs", target, attrs: capture_document_attrs(attrsInput, "attrs") }));
}

function set_document_attr(
  controller: LiveMapDocumentMutationController,
  targetInput: LiveMapDocumentRequestTarget,
  nameInput: string,
  valueInput: LiveMapDocumentAttributeValue,
): LiveMapGraphCommit<LiveMapGraphSetAttrOp> {
  return submit_document_operation(controller, "set-attr", targetInput, target => {
    const name = normalize_attr_name(nameInput, "set-attr");
    return { domain: "graph", op: "set-attr", target, name, value: capture_document_attr_value(name, valueInput, "set-attr") };
  });
}

function prepare_set_document_attr(
  inputRoot: HsonNode,
  mode: LiveMapDocumentMode,
  overlay: LiveMapDocumentIdentityOverlay,
  targetInput: unknown,
  nameInput: unknown,
  valueInput: unknown,
  targetAuthority: PreparedTargetAuthority = "request",
): PreparedDocumentMutation<LiveMapGraphSetAttrOp> {
  const operationName = "set-attr";
  const name = normalize_attr_name(nameInput, operationName);
  const value = capture_document_attr_value(name, valueInput, operationName);
  const { root, target, endpoint } = prepare_target(inputRoot, mode, overlay, targetInput, operationName, targetAuthority);
  const element = require_document_attr_element(endpoint, operationName);
  const attrs: HsonAttrs = { ...(element.$_attrs ?? {}) };
  const current = decode_document_attrs(attrs);
  if (current === undefined) throw mutation_error("INVALID_DOCUMENT_ATTRIBUTE_VALUE", operationName, "current attrs are not canonical");
  element.$_attrs = clone_node(plan_public_attr_set(current, name, value));

  const operation: LiveMapGraphSetAttrOp = Object.freeze({
    domain: "graph",
    op: operationName,
    target,
    name,
    value: clone_attr_value(value),
  });
  return prepare_finished_mutation(mode, root, overlay, operation, operationName);
}

function remove_document_attr(
  controller: LiveMapDocumentMutationController,
  targetInput: unknown,
  nameInput: unknown,
): LiveMapGraphCommit<LiveMapGraphRemoveAttrOp> {
  return submit_document_operation(controller, "remove-attr", targetInput,
    target => ({ domain: "graph", op: "remove-attr", target, name: normalize_attr_name(nameInput, "remove-attr") }));
}

function prepare_remove_document_attr(
  inputRoot: HsonNode,
  mode: LiveMapDocumentMode,
  overlay: LiveMapDocumentIdentityOverlay,
  targetInput: unknown,
  nameInput: unknown,
  targetAuthority: PreparedTargetAuthority = "request",
): PreparedDocumentMutation<LiveMapGraphRemoveAttrOp> {
  const operationName = "remove-attr";
  const name = normalize_attr_name(nameInput, operationName);
  const { root, target, endpoint } = prepare_target(inputRoot, mode, overlay, targetInput, operationName, targetAuthority);
  const element = require_document_attr_element(endpoint, operationName);
  const attrs = decode_document_attrs(element.$_attrs ?? {});
  if (attrs === undefined) throw mutation_error("INVALID_DOCUMENT_ATTRIBUTE_VALUE", operationName, "current attrs are not canonical");
  const next = plan_public_attr_drop(attrs, name);
  if (Object.keys(next).length === 0) delete element.$_attrs;
  else element.$_attrs = clone_node(next);

  const operation: LiveMapGraphRemoveAttrOp = Object.freeze({
    domain: "graph",
    op: operationName,
    target,
    name,
  });
  return prepare_finished_mutation(mode, root, overlay, operation, operationName);
}

function prepare_replace_document_attrs(
  inputRoot: HsonNode,
  mode: LiveMapDocumentMode,
  overlay: LiveMapDocumentIdentityOverlay,
  targetInput: unknown,
  attrsInput: unknown,
  targetAuthority: PreparedTargetAuthority = "request",
): PreparedDocumentMutation<LiveMapGraphReplaceAttrsOp> {
  const operationName = "replace-attrs";
  const decodedAttrs = decode_document_attrs(attrsInput);
  if (decodedAttrs === undefined) {
    throw mutation_error(
      "INVALID_DOCUMENT_ATTRIBUTE_VALUE",
      operationName,
      "attrs must be a canonical ordinary-attribute bag with valid, unprotected names",
    );
  }
  const attrs = plan_public_attrs_replace(decodedAttrs);
  const preparedTarget = prepare_target(inputRoot, mode, overlay, targetInput, operationName, targetAuthority);
  const { root } = preparedTarget;
  const element = require_document_attr_element(
    preparedTarget.endpoint,
    operationName,
  );
  if (Object.keys(attrs).length === 0) delete element.$_attrs;
  else element.$_attrs = clone_node(attrs);

  const operation: LiveMapGraphReplaceAttrsOp = Object.freeze({
    domain: "graph",
    op: operationName,
    target: preparedTarget.target,
    attrs: clone_node(attrs),
  });
  return prepare_finished_mutation(mode, root, overlay, operation, operationName);
}

function replace_document_content(
  controller: LiveMapDocumentMutationController,
  targetInput: unknown,
  indexInput: unknown,
  replacementInput: unknown,
): LiveMapGraphCommit<DocumentGraphReplaceContentOp | LiveMapGraphRemoveContentOp> {
  return submit_document_operation(controller, "replace-content", targetInput, target => ({
    domain: "graph", op: "replace-content", target,
    index: normalize_content_index(indexInput, "replace-content"),
    replacement: clone_content(replacementInput, "replace-content", true),
  }));
}

function prepare_replace_document_content(
  inputRoot: HsonNode,
  mode: LiveMapDocumentMode,
  overlay: LiveMapDocumentIdentityOverlay,
  targetInput: unknown,
  indexInput: unknown,
  replacementInput: unknown,
  targetAuthority: PreparedTargetAuthority = "request",
  lineageInput?: unknown,
): PreparedDocumentMutation<DocumentGraphReplaceContentOp> {
  const operationName = "replace-content";
  const index = normalize_content_index(indexInput, operationName);
  const replacement = clone_content(replacementInput, operationName, targetAuthority === "request");
  const preparedTarget = prepare_target(inputRoot, mode, overlay, targetInput, operationName, targetAuthority);
  const { root } = preparedTarget;
  const endpoint = require_content_endpoint(preparedTarget.endpoint, operationName);
  qualify_content_operand(endpoint, replacement, operationName, index);
  const canonicalReplacement = insertion_content(endpoint, replacement);
  const before = endpoint.$_content[index];
  if (before === undefined) {
    throw mutation_error("INVALID_DOCUMENT_REPLACEMENT", operationName, "replacement source is absent");
  }
  const sourceIdentity = { overlay, path: append_document_path(preparedTarget.target.path, index) };
  let lineage: DocumentReplacementLineage;
  try {
    lineage = lineageInput === undefined
      ? derive_replacement_lineage(before, canonicalReplacement, sourceIdentity)
      : normalize_replacement_lineage(lineageInput, before, canonicalReplacement);
    apply_replacement_lineage(before, canonicalReplacement, lineage, sourceIdentity);
  } catch (cause) {
    if (cause instanceof HsonNodeQuidValidationError) {
      throw mutation_error("INVALID_DOCUMENT_IDENTITY", operationName, "candidate persisted identity is invalid", cause);
    }
    throw mutation_error("INVALID_DOCUMENT_REPLACEMENT", operationName, "replacement lineage is invalid", cause);
  }
  // Exact evidence belongs to the internal operation; the installed graph stays portable.
  endpoint.$_content[index] = is_Node(canonicalReplacement) ? clone_hson_graph_without_quids(canonicalReplacement) : canonicalReplacement;

  const operation: DocumentGraphReplaceContentOp = Object.freeze({
    domain: "graph",
    op: operationName,
    target: preparedTarget.target,
    index,
    replacement: clone_content(canonicalReplacement, operationName),
    lineage,
  });
  return prepare_finished_mutation(mode, root, overlay, operation, operationName);
}

function insert_document_content(
  controller: LiveMapDocumentMutationController,
  targetInput: unknown,
  indexInput: unknown,
  contentInput: unknown,
): LiveMapGraphCommit<LiveMapGraphInsertContentOp> {
  return submit_document_operation(controller, "insert-content", targetInput, target => ({
    domain: "graph", op: "insert-content", target,
    index: normalize_content_index(indexInput, "insert-content"),
    content: clone_content(contentInput, "insert-content", true),
  }));
}

function prepare_insert_document_content(
  inputRoot: HsonNode,
  mode: LiveMapDocumentMode,
  overlay: LiveMapDocumentIdentityOverlay,
  targetInput: unknown,
  indexInput: unknown,
  contentInput: unknown,
  targetAuthority: PreparedTargetAuthority = "request",
): PreparedDocumentMutation<LiveMapGraphInsertContentOp> {
  const operationName = "insert-content";
  const index = normalize_content_index(indexInput, operationName);
  const content = clone_content(contentInput, operationName, targetAuthority === "request");
  const preparedTarget = prepare_target(inputRoot, mode, overlay, targetInput, operationName, targetAuthority);
  const { root } = preparedTarget;
  const endpoint = require_content_endpoint(preparedTarget.endpoint, operationName);
  qualify_content_operand(endpoint, content, operationName, index);
  endpoint.$_content.splice(index, 0, insertion_content(endpoint, content));

  const operation: LiveMapGraphInsertContentOp = Object.freeze({
    domain: "graph",
    op: operationName,
    target: preparedTarget.target,
    index,
    content: clone_content(content, operationName),
  });
  return prepare_finished_mutation(mode, root, overlay, operation, operationName);
}

function remove_document_content(
  controller: LiveMapDocumentMutationController,
  targetInput: unknown,
  indexInput: unknown,
): LiveMapGraphCommit<LiveMapGraphRemoveContentOp> {
  return submit_document_operation(controller, "remove-content", targetInput, target => ({
    domain: "graph", op: "remove-content", target, index: normalize_content_index(indexInput, "remove-content"),
  }));
}

function prepare_remove_document_content(
  inputRoot: HsonNode,
  mode: LiveMapDocumentMode,
  overlay: LiveMapDocumentIdentityOverlay,
  targetInput: unknown,
  indexInput: unknown,
  targetAuthority: PreparedTargetAuthority = "request",
): PreparedDocumentMutation<LiveMapGraphRemoveContentOp> {
  const operationName = "remove-content";
  const index = normalize_content_index(indexInput, operationName);
  const preparedTarget = prepare_target(inputRoot, mode, overlay, targetInput, operationName, targetAuthority);
  const { root } = preparedTarget;
  const endpoint = require_content_endpoint(preparedTarget.endpoint, operationName);
  require_existing_content_index(endpoint, index, operationName);
  endpoint.$_content.splice(index, 1);
  const operation: LiveMapGraphRemoveContentOp = Object.freeze({
    domain: "graph",
    op: operationName,
    target: preparedTarget.target,
    index,
  });
  return prepare_finished_mutation(mode, root, overlay, operation, operationName);
}

function move_document_content(
  controller: LiveMapDocumentMutationController,
  targetInput: unknown,
  fromInput: unknown,
  toInput: unknown,
): LiveMapGraphCommit<LiveMapGraphMoveContentOp> {
  return submit_document_operation(controller, "move-content", targetInput, target => ({
    domain: "graph", op: "move-content", target,
    from: normalize_content_index(fromInput, "move-content"), to: normalize_content_index(toInput, "move-content"),
  }));
}

function prepare_move_document_content(
  inputRoot: HsonNode,
  mode: LiveMapDocumentMode,
  overlay: LiveMapDocumentIdentityOverlay,
  targetInput: unknown,
  fromInput: unknown,
  toInput: unknown,
  targetAuthority: PreparedTargetAuthority = "request",
): PreparedDocumentMutation<LiveMapGraphMoveContentOp> {
  const operationName = "move-content";
  const from = normalize_content_index(fromInput, operationName);
  const to = normalize_content_index(toInput, operationName);
  const preparedTarget = prepare_target(inputRoot, mode, overlay, targetInput, operationName, targetAuthority);
  const { root } = preparedTarget;
  const endpoint = require_content_endpoint(preparedTarget.endpoint, operationName);
  require_existing_content_index(endpoint, from, operationName);
  require_existing_content_index(endpoint, to, operationName);
  if (from !== to) {
    const moved = endpoint.$_content.splice(from, 1)[0];
    if (moved === undefined) {
      throw mutation_error("INVALID_DOCUMENT_CONTENT_INDEX", operationName, `content index ${from} is unavailable`);
    }
    endpoint.$_content.splice(to, 0, moved);
  }

  const operation: LiveMapGraphMoveContentOp = Object.freeze({
    domain: "graph",
    op: operationName,
    target: preparedTarget.target,
    from,
    to,
  });
  return prepare_finished_mutation(mode, root, overlay, operation, operationName);
}

/** Own the submitted operand before the aggregate plans its one candidate. */
function submit_document_operation<TOp extends DocumentGraphOp>(
  controller: LiveMapDocumentMutationController,
  name: DocumentOperation,
  input: unknown,
  create: (target: LiveMapDocumentCommitTarget) => TOp,
): LiveMapGraphCommit<TOp> {
  const assertCurrent = controller.captureFence();
  const operation = create(normalize_document_request_target(input, name));
  assertCurrent();
  return controller.commitOperation(operation);
}

function prepare_finished_mutation<TOp extends DocumentGraphOp>(
  expectedMode: LiveMapDocumentMode,
  root: HsonNode,
  currentOverlay: LiveMapDocumentIdentityOverlay,
  operation: TOp,
  operationName: DocumentOperation,
): PreparedDocumentMutation<TOp> {
  try { qualify_livemap_document(root, `LiveMap.${operationName}`); }
  catch (cause) {
    throw mutation_error("INVALID_DOCUMENT_REPLACEMENT", operationName, "candidate graph violates its document receiving context", cause);
  }
  let reconciliation;
  try {
    reconciliation = reconcile_operation_identity(currentOverlay, operation);
  } catch (cause) {
    if (cause instanceof LiveMapDocumentIdentityError) {
      throw mutation_error(
        cause.code === "DUPLICATE_QUID"
          ? "DOCUMENT_IDENTITY_COLLISION"
          : "INVALID_DOCUMENT_IDENTITY",
        operationName,
        cause.message,
        cause,
      );
    }
    throw mutation_error("INVALID_DOCUMENT_IDENTITY", operationName, "candidate persisted identity is invalid", cause);
  }

  try {
    assert_invariants(root, `LiveMap.${operationName}`);
  } catch (cause) {
    throw mutation_error("INVALID_DOCUMENT_REPLACEMENT", operationName, "candidate graph violates canonical Hson invariants", cause);
  }

  const mode = classify_live_root_mode(root);
  if (mode !== expectedMode) {
    throw mutation_error(
      "DOCUMENT_MODE_MISMATCH",
      operationName,
      `candidate classifies as ${mode}; this façade must remain ${expectedMode}`,
    );
  }

  return {
    root: seal_document_graph(root),
    overlay: reconciliation.overlay,
    operation,
    identityEffects: reconciliation.effects,
  };
}

/** Plan one recorded ensure-if-absent registration; allocation is owned elsewhere. @internal */
export function prepare_ensure_document_quid(
  inputRoot: HsonNode,
  mode: LiveMapDocumentMode,
  overlay: LiveMapDocumentIdentityOverlay,
  targetInput: unknown,
  quidInput: unknown,
): PreparedDocumentMutation<LiveMapGraphEnsureQuidOp> {
  const operationName = "ensure-quid";
  if (!is_persisted_quid(quidInput)) {
    throw mutation_error(
      "INVALID_DOCUMENT_IDENTITY",
      operationName,
      "recorded QUID is malformed",
    );
  }
  const preparedTarget = prepare_target(
    inputRoot,
    mode,
    overlay,
    targetInput,
    operationName,
    "commit",
  );
  const { root } = preparedTarget;
  if (!is_ordinary_element_node(preparedTarget.endpoint)) {
    throw mutation_error(
      "DOCUMENT_IDENTITY_INELIGIBLE",
      operationName,
      "target must be an eligible ordinary document element",
    );
  }
  const existing = read_hson_node_quid(preparedTarget.endpoint);
  if (existing !== undefined && existing !== quidInput) {
    throw mutation_error(
      "DOCUMENT_IDENTITY_DIFFERENT",
      operationName,
      "target already carries a different canonical QUID",
    );
  }

  const operation: LiveMapGraphEnsureQuidOp = Object.freeze({
    domain: "graph",
    op: operationName,
    target: preparedTarget.target,
    quid: quidInput,
  });
  if (existing === quidInput) {
    return prepare_finished_mutation(mode, root, overlay, operation, operationName);
  }
  if (overlay.pathForQuid(quidInput) !== undefined) {
    throw mutation_error(
      "DOCUMENT_IDENTITY_COLLISION",
      operationName,
      "recorded QUID collides with another canonical node",
    );
  }
  if (preparedTarget.endpoint.$_meta !== undefined) preparedTarget.endpoint.$_meta = { ...preparedTarget.endpoint.$_meta };
  assign_hson_node_quid(preparedTarget.endpoint, quidInput);
  return prepare_finished_mutation(mode, root, overlay, operation, operationName);
}

export function reconcile_operation_identity(
  overlay: LiveMapDocumentIdentityOverlay,
  operation: DocumentGraphOp,
): LiveMapDocumentIdentityReconciliation {
  if (operation.op === "replace-root") {
    throw new LiveMapDocumentIdentityError(
      "OVERLAY_INVARIANT",
      "Whole-root identity replacement must use the document admission boundary.",
    );
  }
  if (operation.op === "set-attr" || operation.op === "remove-attr" || operation.op === "replace-attrs") {
    return preserve_livemap_document_identity_at_path(overlay, operation.target.path);
  }
  if (operation.op === "ensure-quid") {
    return register_livemap_document_identity_at_path(
      overlay,
      operation.quid,
      operation.target.path,
    );
  }
  const effect = document_path_effect_for_graph_operation(operation);
  if (effect === undefined || effect.kind === "replace-root") {
    throw new LiveMapDocumentIdentityError(
      "OVERLAY_INVARIANT",
      "Document mutation did not produce a local structural path effect.",
    );
  }
  if (operation.op === "insert-content") {
    return reconcile_livemap_document_identity_overlay(
      overlay,
      effect,
      { content: operation.content, path: append_document_path(operation.target.path, operation.index) },
    );
  }
  if (operation.op === "replace-content") {
    const replaced = reconcile_livemap_document_identity_overlay(
      overlay,
      effect,
      { content: operation.replacement, path: append_document_path(operation.target.path, operation.index) },
    );
    const base = append_document_path(operation.target.path, operation.index);
    let next = replaced.overlay;
    const effects: LiveMapDocumentIdentityEffect[] = [...replaced.effects];
    for (const entry of operation.lineage ?? []) {
      const source = validate_document_path([...base, ...entry.source]);
      const destination = validate_document_path([...base, ...entry.destination]);
      const quid = overlay.quidAtPath(source);
      if (quid === undefined) continue;
      const registered = register_livemap_document_identity_at_path(next, quid, destination);
      next = registered.overlay;
      effects.push(...registered.effects);
    }
    return Object.freeze({ overlay: next, effects: Object.freeze(effects) });
  }
  return reconcile_livemap_document_identity_overlay(overlay, effect);
}

/** Preserve graph-operation error mapping around the shared storage capture. */
function capture_public_instruction<T>(input: T, deep = true): T {
  try { return capture_plain_instruction(input, deep); }
  catch (cause) {
    throw mutation_error("INVALID_DOCUMENT_REPLACEMENT", "replace-content", "public graph instruction storage is malformed", cause);
  }
}

/** Admit one stable public instruction and its raw content before staging. */
export function admit_public_document_graph_operation(operation: LiveMapGraphOp): LiveMapGraphOp {
  // The shallow observation establishes all field selections without getters.
  const selected = capture_public_instruction(operation, false);
  if (!is_plain_record(selected) || selected.domain !== "graph") {
    throw mutation_error("INVALID_DOCUMENT_REPLACEMENT", "replace-content", "graph operation must have explicit graph domain");
  }
  switch (selected.op) {
    case "ensure-quid": throw new Error("Public graph operations cannot install generated identity.");
    case "replace-root": {
      must_exact_keys(selected, ["domain", "op", "mode", "root"], "replace-content");
      const root = admit_authored_livemap_document(selected.root, "LiveMap graph operation");
      return { ...capture_public_instruction({ ...selected, root: null }), root };
    }
    case "insert-content": {
      must_exact_keys(selected, ["domain", "op", "target", "index", "content"], selected.op);
      const content = clone_content(selected.content, selected.op, true);
      const admitted = { ...capture_public_instruction({ ...selected, content: null }), content };
      if (admitted.target?.witness !== undefined) throw new Error("Public graph operations cannot admit a QUID witness.");
      return admitted;
    }
    case "replace-content": {
      must_exact_keys(selected, ["domain", "op", "target", "index", "replacement"], selected.op);
      const replacement = clone_content(selected.replacement, selected.op, true);
      const admitted = { ...capture_public_instruction({ ...selected, replacement: null }), replacement };
      if (admitted.target?.witness !== undefined) throw new Error("Public graph operations cannot admit a QUID witness.");
      return admitted;
    }
    case "set-attr": must_exact_keys(selected, ["domain", "op", "target", "name", "value"], selected.op); break;
    case "remove-attr": must_exact_keys(selected, ["domain", "op", "target", "name"], selected.op); break;
    case "replace-attrs": must_exact_keys(selected, ["domain", "op", "target", "attrs"], selected.op); break;
    case "remove-content": must_exact_keys(selected, ["domain", "op", "target", "index"], selected.op); break;
    case "move-content": must_exact_keys(selected, ["domain", "op", "target", "from", "to"], selected.op); break;
    default: throw mutation_error("INVALID_DOCUMENT_REPLACEMENT", "replace-content", "unsupported public graph operation");
  }
  const admitted = capture_public_instruction(selected);
  if (admitted.target?.witness !== undefined) throw new Error("Public graph operations cannot admit a QUID witness.");
  return admitted;
}

/** Validate and plan one graph operation against a detached candidate root. */
export function prepare_document_graph_operation(
  root: HsonNode,
  mode: LiveMapDocumentMode,
  input: unknown,
  overlay: LiveMapDocumentIdentityOverlay = build_livemap_document_identity_overlay(root, mode),
): PreparedDocumentMutation {
  return prepare_graph_operation(root, mode, overlay, input, "commit");
}

function prepare_graph_operation(
  root: HsonNode,
  mode: LiveMapDocumentMode,
  overlay: LiveMapDocumentIdentityOverlay,
  input: unknown,
  targetAuthority: PreparedTargetAuthority,
): PreparedDocumentMutation {
  if (!is_plain_record(input) || input.domain !== "graph" || typeof input.op !== "string") {
    throw mutation_error("INVALID_DOCUMENT_REPLACEMENT", "replace-content", "graph operation must have explicit graph domain and operation discriminants");
  }
  if (input.op === "set-attr") {
    must_exact_keys(input, ["domain", "op", "target", "name", "value"], input.op);
    return prepare_set_document_attr(root, mode, overlay, input.target, input.name, input.value, targetAuthority);
  }
  if (input.op === "remove-attr") {
    must_exact_keys(input, ["domain", "op", "target", "name"], input.op);
    return prepare_remove_document_attr(root, mode, overlay, input.target, input.name, targetAuthority);
  }
  if (input.op === "replace-attrs") {
    must_exact_keys(input, ["domain", "op", "target", "attrs"], input.op);
    return prepare_replace_document_attrs(root, mode, overlay, input.target, input.attrs, targetAuthority);
  }
  if (input.op === "replace-content") {
    must_exact_keys(input, Object.hasOwn(input, "lineage")
      ? ["domain", "op", "target", "index", "replacement", "lineage"]
      : ["domain", "op", "target", "index", "replacement"], input.op);
    return prepare_replace_document_content(root, mode, overlay, input.target, input.index, input.replacement, targetAuthority, input.lineage);
  }
  if (input.op === "insert-content") {
    must_exact_keys(input, ["domain", "op", "target", "index", "content"], input.op);
    return prepare_insert_document_content(root, mode, overlay, input.target, input.index, input.content, targetAuthority);
  }
  if (input.op === "remove-content") {
    must_exact_keys(input, ["domain", "op", "target", "index"], input.op);
    return prepare_remove_document_content(root, mode, overlay, input.target, input.index, targetAuthority);
  }
  if (input.op === "move-content") {
    must_exact_keys(input, ["domain", "op", "target", "from", "to"], input.op);
    return prepare_move_document_content(root, mode, overlay, input.target, input.from, input.to, targetAuthority);
  }
  if (input.op === "ensure-quid") {
    must_exact_keys(input, ["domain", "op", "target", "quid"], input.op);
    return prepare_ensure_document_quid(root, mode, overlay, input.target, input.quid);
  }
  throw mutation_error("INVALID_DOCUMENT_REPLACEMENT", "replace-content", `unsupported graph operation ${JSON.stringify(input.op)}`);
}

function prepare_target(
  inputRoot: HsonNode,
  mode: LiveMapDocumentMode,
  overlay: LiveMapDocumentIdentityOverlay,
  input: unknown,
  operation: DocumentOperation,
  authority: PreparedTargetAuthority,
) {
  const { target, endpoint } = authority === "request"
    ? canonicalize_document_request_target(inputRoot, mode, overlay, input, operation)
    : resolve_document_commit_target(inputRoot, mode, overlay, input, operation);
  if (!is_Node(endpoint)) return { root: inputRoot, target, endpoint };
  const editsContent = operation === "replace-content" || operation === "insert-content"
    || operation === "remove-content" || operation === "move-content";
  const copyOwner = (node: HsonNode, copyEdges: boolean): HsonNode => {
    const copy = { ...node, $_content: copyEdges ? node.$_content.slice() : node.$_content };
    copy_part_literal_sigils(node, copy);
    return copy;
  };
  // Production roots are owned and sealed at admission. Detached exact inputs
  // used by local planners still require their own storage before sharing.
  const source = is_sealed_document_graph(inputRoot) ? inputRoot : seal_document_graph(capture_parsed_hson_graph(inputRoot, "LiveMap.document-plan", false));
  const root = copyOwner(source, target.path.length !== 0 || editsContent);
  let cursor = root;
  for (const [depth, index] of target.path.entries()) {
    const child = cursor.$_content[index];
    if (!is_Node(child)) throw new Error("Verified Document owner path changed.");
    const copy = copyOwner(child, depth + 1 < target.path.length || editsContent);
    cursor.$_content[index] = copy;
    cursor = copy;
  }
  return { root, target, endpoint: cursor };
}

function must_exact_keys(
  input: Readonly<Record<string, unknown>>,
  expected: readonly string[],
  operation: DocumentOperation,
): void {
  const keys = Object.keys(input);
  if (keys.length === expected.length && keys.every((key) => expected.includes(key))) return;
  throw mutation_error("INVALID_DOCUMENT_REPLACEMENT", operation, "graph operation contains missing or unknown fields");
}


function require_content_endpoint(endpoint: HsonNode | Primitive, operation: DocumentOperation): HsonNode {
  if (!is_Node(endpoint)) {
    throw mutation_error("DOCUMENT_TARGET_KIND", operation, "target is a primitive and has no content slots");
  }
  return endpoint;
}

function require_existing_content_index(
  endpoint: HsonNode,
  index: number,
  operation: DocumentOperation,
): void {
  if (index < endpoint.$_content.length) return;
  throw mutation_error(
    "INVALID_DOCUMENT_CONTENT_INDEX",
    operation,
    `content index ${index} is outside the existing ${endpoint.$_content.length} slot(s)`,
  );
}

function normalize_attr_name(input: unknown, operation: DocumentOperation): string {
  if (typeof input === "string" && input.startsWith(HSON_META_MARKUP_PREFIX)) {
    throw mutation_error("PROTECTED_DOCUMENT_METADATA", operation, "system metadata cannot be mutated through ordinary attrs");
  }
  if (!is_public_document_attr_name(input)) {
    throw mutation_error("INVALID_DOCUMENT_ATTRIBUTE_NAME", operation, "attribute name is not a canonical bare Hson name");
  }
  return input;
}

/** Own the supported primitive or structured attribute value. @internal */
export function capture_document_attr_value(
  name: string,
  input: unknown,
  operation: DocumentOperation,
): LiveMapDocumentAttributeValue {
  const decoded = decode_document_attr_value(name, input);
  if (decoded !== undefined) return decoded;
  throw mutation_error("INVALID_DOCUMENT_ATTRIBUTE_VALUE", operation, "value must be a canonical primitive or structured style map");
}

function normalize_content_index(input: unknown, operation: DocumentOperation): number {
  if (typeof input !== "number" || !Number.isSafeInteger(input) || input < 0) {
    throw mutation_error("INVALID_DOCUMENT_CONTENT_INDEX", operation, "content index must be a non-negative safe integer");
  }
  return input;
}

function clone_content(input: unknown, operation: DocumentOperation, publicInput = false): LiveMapDocumentContent {
  if (typeof input === "object" && input !== null) {
    try {
      return publicInput ? capture_parsed_hson_graph(input, `LiveMap.${operation}`)
        : capture_exact_hson_graph(input, `LiveMap.${operation}`, false);
    } catch (cause) {
      if (cause instanceof TransformError && cause.code === "PORTABLE_RUNTIME_QUID_FORBIDDEN") throw cause;
      throw mutation_error("INVALID_DOCUMENT_REPLACEMENT", operation, "replacement node storage is not exact", cause);
    }
  }
  if (is_finite_primitive(input)) return input;
  throw mutation_error("INVALID_DOCUMENT_REPLACEMENT", operation, "replacement must be one canonical Hson node or primitive");
}

/** Capture public content without resolving its eventual receiving location. @internal */
export function capture_document_content(
  input: LiveMapDocumentContent,
  operation: LiveMapGraphInsertContentOp["op"] | DocumentGraphReplaceContentOp["op"],
): LiveMapDocumentContent {
  return freeze_owned_instruction(clone_content(input, operation, true));
}

/** Qualify a raw authored operand in its actual candidate before source expansion can consume it. @internal */
export function qualify_document_composition_operand(
  root: HsonNode,
  overlay: LiveMapDocumentIdentityOverlay,
  operation: LiveMapGraphInsertContentOp | DocumentGraphReplaceContentOp,
): void {
  const { endpoint } = resolve_document_commit_target(root, "document", overlay, operation.target, operation.op);
  qualify_content_operand(require_content_endpoint(endpoint, operation.op),
    operation.op === "insert-content" ? operation.content : operation.replacement,
    operation.op, normalize_content_index(operation.index, operation.op));
}

function qualify_content_operand(endpoint: HsonNode, content: LiveMapDocumentContent,
  operation: "insert-content" | "replace-content", index: number): void {
  const length = endpoint.$_content.length;
  const insert = operation === "insert-content";
  if (index >= length + Number(insert)) {
    const message = insert ? `content index ${index} is outside the insertion range 0 through ${length}`
      : `content index ${index} is outside the existing ${length} slot(s)`;
    throw mutation_error("INVALID_DOCUMENT_CONTENT_INDEX", operation, message);
  }
  qualify_content_slot(endpoint, content, operation, length === (insert ? 0 : 1));
}

function qualify_content_slot(endpoint: HsonNode, content: LiveMapDocumentContent, operation: DocumentOperation, rootCarrier: boolean): void {
  try {
    if (is_Node(content)) {
      if (endpoint.$_tag === STR_TAG || endpoint.$_tag === VAL_TAG) {
        throw new TypeError("primitive leaves cannot receive node content");
      }
      qualify_livemap_content(content, endpoint, `LiveMap.${operation}`, rootCarrier);
    } else if (!is_livemap_primitive_slot(endpoint, content)) {
      throw new TypeError("primitive content is incompatible with the receiving slot");
    }
  } catch (cause) {
    throw mutation_error("INVALID_DOCUMENT_REPLACEMENT", operation, "replacement is invalid in its receiving context", cause);
  }
}

function insertion_content(endpoint: HsonNode, content: LiveMapDocumentContent): LiveMapDocumentContent {
  if ((endpoint.$_tag === ELEM_TAG || endpoint.$_tag === ROOT_TAG) && typeof content === "string") {
    return { $_tag: STR_TAG, $_content: [content] };
  }
  return content;
}

/** Build the exact canonical carrier accepted by the existing insert planner. @internal */
export function make_internal_document_content_carrier(
  contentInput: LiveMapDocumentContent,
): HsonNode {
  const content = is_Node(contentInput) ? capture_parsed_hson_graph(contentInput, "LiveMap.insert-content", false)
    : clone_content(contentInput, "insert-content");
  const carrier: HsonNode = { $_tag: ELEM_TAG, $_content: [] };
  qualify_content_slot(carrier, content, "insert-content", false);
  carrier.$_content.push(insertion_content(carrier, content));
  return carrier;
}

function clone_attr_value(value: LiveMapDocumentAttributeValue): LiveMapDocumentAttributeValue {
  return typeof value === "object" && value !== null ? clone_node(value) : value;
}

function is_finite_primitive(value: unknown): value is Primitive {
  return value === null || typeof value === "string" || typeof value === "boolean"
    || (typeof value === "number" && Number.isFinite(value));
}

function is_plain_record(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function mutation_error(
  code: LiveMapDocumentMutationError["code"],
  operation: DocumentOperation,
  reason: string,
  cause?: unknown,
): LiveMapDocumentMutationError {
  return new LiveMapDocumentMutationError(code, operation, reason, cause === undefined ? undefined : { cause });
}
