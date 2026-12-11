import { ELEM_TAG, STR_TAG, VAL_TAG } from "../../../core/constants.js";
import { is_Node } from "../../../core/node-guards.js";
import { decode_public_attrs } from "../../../core/public-attrs.js";
import type { HsonNode } from "../../../core/types.js";
import type { LiveMapDocumentBindingSource, LiveMapDocumentCommitTarget, LiveMapDocumentPath } from "../../../types/livemap.types.js";
import type { EchoDocumentAction } from "../../echo/echo.document-authority.js";
import { echo_document_authority_for } from "../../echo/echo.document-authority-registry.js";
import { resolve_document_path, validate_document_path } from "../../livemap/livemap.document.path.js";
import type { DocumentBindingNodeRegistration, DocumentBoundAttrsMutation, DocumentBoundTextMutation } from "./document-binding-state.js";

type Edit = Exclude<EchoDocumentAction, { name: "document.css" }>;

function delegation_unsupported(reason: string): Error {
  return new Error(reason);
}

const execute_document_action = (
    targetMap: LiveMapDocumentBindingSource,
    action: Edit,
  ): void => {
    switch (action.name) {
      case "document.attrs.set": targetMap.document.attrs.set(action.payload.target, action.payload.name, action.payload.value); return;
      case "document.attrs.setMany": targetMap.document.attrs.setMany(action.payload.target, action.payload.values); return;
      case "document.attrs.drop": targetMap.document.attrs.drop(action.payload.target, action.payload.name); return;
      case "document.attrs.dropMany": targetMap.document.attrs.dropMany(action.payload.target, action.payload.names); return;
      case "document.attrs.clear": targetMap.document.attrs.clear(action.payload.target); return;
      case "document.attrs.replace": targetMap.document.attrs.replace(action.payload.target, action.payload.values); return;
      case "document.content.insert": targetMap.document.content.insert(action.payload.target, action.payload.index, action.payload.content); return;
      case "document.content.replace": targetMap.document.content.replace(action.payload.target, action.payload.index, action.payload.replacement); return;
      case "document.content.remove": targetMap.document.content.remove(action.payload.target, action.payload.index); return;
      case "document.content.move": targetMap.document.content.move(action.payload.target, action.payload.from, action.payload.to); return;
    }
  };

const lower_attrs_action = (
    target: LiveMapDocumentCommitTarget,
    current: HsonNode,
    mutation: DocumentBoundAttrsMutation,
  ): Edit => {
    if (mutation.kind === "transform") {
      return lower_attrs_action(target, current, mutation.apply(decode_public_attrs(current.$_attrs ?? {}) ?? {}));
    }
    switch (mutation.kind) {
      case "set": return Object.freeze({ name: "document.attrs.set", payload: { target, name: mutation.name, value: mutation.value } });
      case "setMany": return Object.freeze({ name: "document.attrs.setMany", payload: { target, values: mutation.values } });
      case "drop": return Object.freeze({ name: "document.attrs.drop", payload: { target, name: mutation.name } });
      case "dropMany": return Object.freeze({ name: "document.attrs.dropMany", payload: { target, names: mutation.names } });
      case "clear": return Object.freeze({ name: "document.attrs.clear", payload: { target } });
      case "replace": return Object.freeze({ name: "document.attrs.replace", payload: { target, values: mutation.values } });
    }
  };

const lower_text_action = (
    path: LiveMapDocumentPath, canonical: HsonNode,
    mutation: DocumentBoundTextMutation,
  ): Edit => {
    if (mutation.kind === "overwrite") {
      throw delegation_unsupported("text.overwrite changes complete effective content without one exact map operation");
    }
    const text = mutation.value === null ? "" : String(mutation.value);
    if (canonical.$_content.length === 0) {
      const bucket: HsonNode = { $_tag: ELEM_TAG, $_content: [{ $_tag: STR_TAG, $_content: [text] }] };
      return Object.freeze({ name: "document.content.insert", payload: { target: { kind: "path" as const, path }, index: 0, content: bucket } });
    }
    if (canonical.$_content.length !== 1) {
      throw delegation_unsupported("text mutation requires one canonical _hson_elem content bucket");
    }
    const bucket = canonical.$_content[0];
    if (!is_Node(bucket) || bucket.$_tag !== ELEM_TAG) {
      throw delegation_unsupported("text mutation requires canonical _hson_elem storage");
    }
    const bucketTarget: LiveMapDocumentCommitTarget = Object.freeze({
      kind: "path",
      path: validate_document_path([...path, 0]),
    });
    if (mutation.kind === "add") {
      return Object.freeze({ name: "document.content.insert", payload: { target: bucketTarget, index: bucket.$_content.length, content: text } });
    }
    if (mutation.kind === "insert") {
      const index = Number.isFinite(mutation.index)
        ? Math.max(0, Math.min(bucket.$_content.length, Math.floor(mutation.index)))
        : bucket.$_content.length;
      return Object.freeze({ name: "document.content.insert", payload: { target: bucketTarget, index, content: text } });
    }
    const leafIndexes = bucket.$_content.flatMap((item, index) =>
      is_Node(item) && (item.$_tag === STR_TAG || item.$_tag === VAL_TAG) ? [index] : []);
    if (leafIndexes.length === 0) {
      return Object.freeze({ name: "document.content.insert", payload: { target: bucketTarget, index: 0, content: text } });
    }
    if (leafIndexes.length !== 1) {
      throw delegation_unsupported("text.set would need more than one canonical content mutation");
    }
    return Object.freeze({
      name: "document.content.replace",
      payload: { target: bucketTarget, index: leafIndexes[0]!, replacement: { $_tag: STR_TAG, $_content: [text] } },
    });
  };

/** Lower against a qualified occurrence again when a governed write reaches queue head. */
export function attached_document_edits(
  selected: LiveMapDocumentBindingSource,
  current: () => { root: HsonNode; node: HsonNode; path: LiveMapDocumentPath },
  writable: boolean,
): Pick<DocumentBindingNodeRegistration, "delegateAttrs" | "delegateAttrsAsync" | "delegateText" | "delegateTextAsync"
  | "delegateEmpty" | "delegateEmptyAsync" | "delegateRemove" | "delegateRemoveAsync" | "rejectStructuralMutation"> {
  const check = () => {
    if (!writable) throw new Error("This LiveTree has no semantic mutation authority.");
    return current();
  };
  const sync = (lower: () => Edit | undefined): void => {
    check();
    if (echo_document_authority_for(selected) !== undefined) {
      throw new Error("Governed LiveTree document authoring requires tree.async.");
    }
    const before = check();
    const edit = lower();
    if (before.root !== check().root) throw new Error("Document changed while lowering the attached edit.");
    if (edit !== undefined) execute_document_action(selected, edit);
  };
  const asyncEdit = async (lower: () => Edit | undefined): Promise<void> => {
    check();
    const authority = echo_document_authority_for(selected);
    if (authority === undefined) return sync(lower);
    await authority.enqueue(() => {
      const before = check();
      const edit = lower();
      if (before.root !== check().root || echo_document_authority_for(selected) !== authority) {
        throw new Error("Document authority changed while lowering the attached edit.");
      }
      return edit;
    });
  };
  const attrs = (mutation: DocumentBoundAttrsMutation) => () => {
    const { node, path } = check();
    return lower_attrs_action({ kind: "path", path }, node, mutation);
  };
  const text = (mutation: DocumentBoundTextMutation) => () => {
    const { node, path } = check();
    return lower_text_action(path, node, mutation);
  };
  const empty = (): Edit | undefined => {
    const { node, path } = check();
    if (node.$_content.length === 0) return undefined;
    if (node.$_content.length !== 1) throw new Error("Empty requires one exact Document content removal.");
    return { name: "document.content.remove", payload: { target: { kind: "path", path }, index: 0 } };
  };
  const remove = (): Edit => {
    const { root, path } = check();
    if (path.length <= 1) throw new Error("Use disposeAttachment to release an attachment root.");
    let parent = path.slice(0, -1);
    let index = path.at(-1)!;
    const bucket = resolve_document_path(root, "document", validate_document_path(parent));
    if (is_Node(bucket) && bucket.$_tag === ELEM_TAG && bucket.$_content.length === 1) {
      index = parent.at(-1)!;
      parent = parent.slice(0, -1);
    }
    return { name: "document.content.remove", payload: { target: { kind: "path", path: validate_document_path(parent) }, index } };
  };
  return {
    delegateAttrs: mutation => sync(attrs(mutation)),
    delegateAttrsAsync: mutation => asyncEdit(attrs(mutation)),
    delegateText: mutation => sync(text(mutation)),
    delegateTextAsync: mutation => asyncEdit(text(mutation)),
    delegateEmpty: () => sync(empty),
    delegateEmptyAsync: () => asyncEdit(empty),
    delegateRemove: () => { sync(remove); return true; },
    delegateRemoveAsync: () => asyncEdit(remove),
    rejectStructuralMutation: operation => { throw new Error("Attached LiveTree cannot " + operation + " directly."); },
  };
}
