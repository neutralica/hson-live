import { is_css_custom_property } from "../../../core/css-custom-property.js";
import { PART_DECLARATION, is_part_iterator_attribute, is_part_receiving_attribute, whole_part_reference } from "../../../internal/part-placeholder.js";
import { inferred_part_argument_name, is_part_maintained_attribute, is_part_scalar_qualifier, part_argument_name } from "../../../internal/part-placeholder.js";
import { part_bare_operand, part_css_associations, part_literal_sigils } from "../../../internal/part-scalar-source.js";
import { is_part_coordinate_operand } from "../../../internal/part-coordinates.js";
import { event_attachment_position, is_event_attachment_attribute } from "../../../core/authored-event-names.js";
import { serialize_hson_content_string } from "../../../core/hson-content-string.js";
import {
  ARR_TAG,
  ELEM_OBJ_ARR,
  ELEM_TAG,
  EVERY_VSN,
  HSON_SYS_PREFIX,
  II_TAG,
  OBJ_TAG,
  ROOT_TAG,
  STR_TAG,
  VAL_TAG,
  HSON_META_QUID,
} from "../../../core/constants.js";
import { assert_invariants } from "../../../core/assert-invariants.js";
import { collect_hson_node_quid_claims } from "../../../core/hson-node-quid.js";
import { is_Node } from "../../../core/node-guards.js";
import { is_persisted_quid } from "../../../core/persisted-quid.js";
import { is_valid_hson_attribute_name } from "../../../core/hson-name.js";
import { hson_metadata_policy } from "../../../core/hson-metadata.js";
import type { HsonMeta, HsonNode, Primitive } from "../../../core/types.js";
import { serialize_hson_tag_name } from "../utils/hson-utils/hson-tag-helpers.js";
import { serialize_primitive_hson } from "../utils/primitive-utils/serialize-primitive.utils.js";
import { _throw_transform_err } from "../utils/sys-utils/throw-transform-err.utils.js";
import type { HsonCanonical } from "../transform.types.js";
import { canonical_inline_style, is_typed_css_value } from "../../../core/inline-style.js";
import { ordered_projected_object } from "../../../core/ordered-projected-value.js";
import { serialize_canonical_hson_data } from "../../../core/hson-data-canonical-codec.js";
import { is_document_quad_name } from "../../../internal/document-quad-name.js";
import { is_projected_value_hson_node, projected_value_from_hson_node } from "../../../core/projected-value-graph.js";

type ParentCluster = typeof OBJ_TAG | typeof ELEM_TAG | typeof ARR_TAG;
type HsonLayout = "readable" | "compact";

export type HsonSerializeInputOptions = Readonly<{
  noBreak?: boolean;
}>;

type HsonSerializeOptions = Readonly<{
  layout: HsonLayout;
  exactRuntimeIdentity: boolean;
}>;

type SerializeContext = Readonly<{
  options: HsonSerializeOptions;
  guard: ReturnType<typeof cycleGuard>;
  inlineEvents?: boolean;
  authoredQuad?: (node: HsonNode) => string | undefined;
}>;

function cycleGuard() {
  const seen = new WeakSet<object>();
  return {
    enter(node: object): void {
      if (seen.has(node)) {
        _throw_transform_err(
          "serialize-hson: cycle detected in node graph",
          "serialize_hson.cycleGuard.enter",
        );
      }
      seen.add(node);
    },
    leave(node: object): void {
      seen.delete(node);
    },
  };
}

function indent(ctx: SerializeContext, depth: number): string {
  return ctx.options.layout === "readable" ? "  ".repeat(depth) : "";
}

function childSeparator(ctx: SerializeContext, cluster: ParentCluster): string {
  if (ctx.options.layout === "readable") return "\n";
  return cluster === ELEM_TAG ? " " : "";
}

function escape_hson_quoted_attr_value(value: string): string {
  return JSON.stringify(value).slice(1, -1).replace(/[\u0085\u2028\u2029]/g, character => `\\u${character.charCodeAt(0).toString(16).padStart(4, "0")}`);
}

/**
 * Validate metadata and create the small effective on-wire view. This is not a
 * graph clone: only the metadata map for the current ordinary node is copied.
 */
function effectiveMeta(
  nodeTag: string,
  meta: Readonly<HsonMeta> | undefined,
  exactRuntimeIdentity: boolean,
): Readonly<Record<string, string>> | undefined {
  if (!meta) return undefined;

  const out: Record<string, string> = {};
  for (const key of Object.keys(meta)) {
    const policy = hson_metadata_policy(nodeTag, key);
    if (!policy.valid) {
      _throw_transform_err(
        `serialize-hson: metadata key "${key}" is invalid on <${nodeTag}>: ${policy.reason}`,
        "serialize_hson",
      );
    }

    const value = (meta as Readonly<Record<string, unknown>>)[key];
    if (!policy.definition.validateValue(value)) {
      _throw_transform_err(
        `serialize-hson: invalid value for metadata "${key}"`,
        "serialize_hson",
      );
    }

    if (!exactRuntimeIdentity && key === HSON_META_QUID) continue;
    if (policy.definition.hsonProjection === "quid-sigil") {
      out[key] = value;
    }
  }

  return Object.keys(out).length === 0 ? undefined : out;
}

function serializeAttribute(name: string, value: unknown, literalSigils?: ReadonlySet<number>): string {
  if (!is_valid_hson_attribute_name(name) && !is_css_custom_property(name)) {
    _throw_transform_err(
      `serialize-hson: invalid attribute name "${name}"`,
      "serialize_hson.serializeAttribute",
    );
  }
  if (name === "style" && typeof value !== "string") {
    const style = canonical_inline_style(value);
    if (style === undefined) throw new TypeError("Invalid structured inline style.");
    const object = ordered_projected_object(Object.entries(style).map(([key, leaf]) => {
      if (is_typed_css_value(leaf)) {
        if (Object.hasOwn(leaf, "unit") && leaf.unit === undefined) {
          throw new TypeError("An explicit undefined CSS unit has no readable HSON representation.");
        }
        return [key, ordered_projected_object(leaf.unit === undefined
          ? [["value", leaf.value]]
          : [["value", leaf.value], ["unit", leaf.unit]])];
      }
      if (leaf === undefined || typeof leaf === "object" && leaf !== null) throw new TypeError("Invalid inline declaration.");
      return [key, leaf];
    }));
    return name + "=" + serialize_canonical_hson_data(object, { noBreak: true });
  }

  if (typeof value !== "string") {
    _throw_transform_err(
      `serialize-hson: canonical ordinary attribute "${name}" must be a string`,
      "serialize_hson.serializeAttribute",
    );
  }
  let serializedValue = "";
  let start = 0;
  for (const at of literalSigils ?? []) {
    serializedValue += escape_hson_quoted_attr_value(value.slice(start, at))
      + `\\u${value.charCodeAt(at).toString(16).padStart(4, "0")}`;
    start = at + 1;
  }
  serializedValue += escape_hson_quoted_attr_value(value.slice(start));
  return `${name}="${serializedValue}"`;
}

function compareKeys([left]: readonly [string, unknown], [right]: readonly [string, unknown]): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

/** Sort ordinary attributes canonically; flags remain after valued entries. */
function emitAttrsAndMeta(
  node: HsonNode,
  authored: boolean,
  inlineEvents = false,
): string {
  const entries = Object.entries(node.$_attrs ?? {});
  const connector = node.$_tag.toLowerCase() === "hson-part";
  const isFlag = ([key, value]: readonly [string, unknown]): boolean =>
    is_event_attachment_attribute(key) ? event_attachment_position(node, key) !== undefined : key !== "style" && key !== "id" && key !== "class"
      && !(connector && (key === "at" || key === "lib"))
      && value === key && !(connector && is_part_scalar_qualifier(part_argument_name(key)?.kind));
  const partRoot = authored && Object.hasOwn(node.$_attrs ?? {}, PART_DECLARATION);
  const local = (key: string): boolean => partRoot && is_part_receiving_attribute(node.$_tag, key);
  const declarative = ([key]: readonly [string, unknown]): boolean =>
    event_attachment_position(node, key) !== undefined || local(key)
    || authored && connector && (part_argument_name(key) !== undefined || inferred_part_argument_name(key) !== undefined);
  const ordinary = entries.filter(entry => !declarative(entry));
  const ordered = [
    ...ordinary.filter(entry => !isFlag(entry)).sort(compareKeys),
    ...entries.filter(declarative),
    ...ordinary.filter(isFlag).sort(compareKeys),
  ];
  const terms = ordered.map(entry => {
    const [key, value] = entry;
    const spelling = connector && key === "at" ? "lib:at" : key;
    if (isFlag(entry)) {
      const source = inlineEvents ? event_attachment_position(node, key)?.inlineEvent : undefined;
      return source === undefined ? key : `${key}={${source}}`;
    }
    const argument = connector ? part_argument_name(key) : undefined;
    if (connector && inferred_part_argument_name(key) !== undefined && typeof value === "string" && value.startsWith("^{")
      && whole_part_reference(value)?.namespace === "local") return `${spelling}=${value}`;
    if (connector && (key === "at" || key === "lib") && typeof value === "string") {
      if (is_part_coordinate_operand(value, key === "lib") || part_bare_operand(node.$_attrs, key)) return `${spelling}=${value}`;
    }
    const bareScalar = typeof value === "string" && (argument?.kind === "num" || argument?.kind === "bool"
      || local(key) && (key.startsWith("num:") || key.startsWith("bool:")))
      && !/^[?^%]/.test(value);
    return part_bare_operand(node.$_attrs, key)
      && typeof value === "string" && (bareScalar || authored && (value.startsWith("?{")
        || connector && (key === "at" || key === "lib")
        || local(key) && (/^[%^]/.test(value) || /^(?:data|obj|arr):/.test(key) && value.startsWith("{"))
        || is_part_iterator_attribute(key) && /^[%^]/.test(value)
        || is_part_maintained_attribute(node.$_tag, key) && /^[%^]/.test(value)
        || argument !== undefined || connector && inferred_part_argument_name(key) !== undefined))
      ? `${spelling}=${value}` : serializeAttribute(spelling, value, part_literal_sigils(node.$_attrs, key));
  });
  if (authored) for (const [name, {value, bare, literalSigils}] of part_css_associations(node) ?? []) {
    terms.push(bare ? `${name}=${value}` : serializeAttribute(name, value, literalSigils));
  }
  return terms.length === 0 ? "" : ` ${terms.join(" ")}`;
}

function emit_content_string(node: HsonNode, value: string, depth: number, ctx: SerializeContext): string {
  const literal = ctx.authoredQuad === undefined ? undefined : part_literal_sigils(node, "");
  if (literal === undefined) return serialize_hson_content_string(value, depth, ctx.options.layout === "compact");
  let start = 0, interior = "";
  for (const at of literal) {
    interior += JSON.stringify(value.slice(start, at)).slice(1, -1)
      + `\\u${value.charCodeAt(at).toString(16).padStart(4, "0")}`;
    start = at + 1;
  }
  return '"' + interior + JSON.stringify(value.slice(start)).slice(1);
}

function emitLeaf(node: HsonNode, depth: number, ctx: SerializeContext): string {
  if (node.$_content.length !== 1) {
    _throw_transform_err(
      `serialize-hson: ${node.$_tag} must contain exactly one primitive`,
      "serialize_hson.emitLeaf",
    );
  }

  const value = node.$_content[0];
  if (node.$_tag === STR_TAG) {
    if (typeof value !== "string") {
      _throw_transform_err(
        "serialize-hson: _hson_str must contain a string",
        "serialize_hson.emitLeaf",
      );
    }
    return indent(ctx, depth) + emit_content_string(node, value, depth, ctx);
  }

  if (!(typeof value === "number" || typeof value === "boolean" || value === null)) {
    _throw_transform_err(
      "serialize-hson: _hson_val must contain number|boolean|null",
      "serialize_hson.emitLeaf",
    );
  }
  if (typeof value === "number" && !Number.isFinite(value)) {
    _throw_transform_err(
      `serialize-hson: invalid Hson number ${String(value)}; numbers must be finite`,
      "serialize_hson.emitLeaf",
    );
  }
  return indent(ctx, depth) + (Object.is(value, -0) ? "-0" : String(value));
}

function arrayItemNode(wrapper: HsonNode, ctx: SerializeContext): HsonNode {
  ctx.guard.enter(wrapper);
  try {
    if (wrapper.$_tag !== II_TAG) {
      _throw_transform_err(
        "serialize-hson: only _hson_ii allowed directly under _hson_arr",
        "serialize_hson.emitArray",
      );
    }
    const content = wrapper.$_content;
    if (content.length !== 1 || !is_Node(content[0])) {
      _throw_transform_err(
        "serialize-hson: _hson_ii must contain exactly one child node",
        "serialize_hson.emitArray",
      );
    }
    return content[0];
  } finally {
    ctx.guard.leave(wrapper);
  }
}

function emitArray(node: HsonNode, depth: number, ctx: SerializeContext): string {
  const pad = indent(ctx, depth);
  if (node.$_attrs && Object.keys(node.$_attrs).length !== 0) {
    _throw_transform_err("serialize-hson: _hson_arr may not carry $_attrs", "serialize_hson.emitArray");
  }
  const meta = effectiveMeta(node.$_tag, node.$_meta, ctx.options.exactRuntimeIdentity);
  const quid = meta?.[HSON_META_QUID];
  const header = quid === undefined ? "«" : `«@${quid}`;
  const wrappers = node.$_content;
  if (wrappers.length === 0) return `${pad}${header}»`;

  const rendered = wrappers.map((wrapper) => {
    if (!is_Node(wrapper)) {
      _throw_transform_err(
        "serialize-hson: non-node item in _hson_arr",
        "serialize_hson.emitArray",
      );
    }
    const item = arrayItemNode(wrapper, ctx);
    return emitNode(
      item,
      ctx.options.layout === "readable" ? depth + 1 : 0,
      undefined,
      ctx,
    );
  });

  if (ctx.options.layout === "compact") return `${header}${quid === undefined ? "" : " "}${rendered.join(",")}»`;
  return `${pad}${header}\n${rendered.join(",\n")}\n${pad}»`;
}

function emitObjectMember(
  property: HsonNode,
  depth: number,
  ctx: SerializeContext,
  propertyPath: string,
): string {
  ctx.guard.enter(property);
  try {
    const pad = indent(ctx, depth);
    if (property.$_attrs && Object.keys(property.$_attrs).length !== 0) {
      _throw_transform_err(
        `serialize-hson: object member <${property.$_tag}> cannot carry attributes or flags`,
        "serialize_hson.emitObjectMember",
        undefined,
        undefined,
        {
          code: "HSON_OBJECT_MEMBER_ATTRIBUTES_FORBIDDEN",
          stage: "serialization-admission",
          path: `${propertyPath}.$_attrs`,
        },
      );
    }
    if (property.$_meta && Object.keys(property.$_meta).length !== 0) {
      _throw_transform_err(
        `serialize-hson: object member <${property.$_tag}> cannot carry metadata or a QUID`,
        "serialize_hson.emitObjectMember",
        undefined,
        undefined,
        {
          code: "HSON_OBJECT_MEMBER_METADATA_FORBIDDEN",
          stage: "serialization-admission",
          path: `${propertyPath}.$_meta`,
        },
      );
    }
    if (property.$_content.length !== 1 || !is_Node(property.$_content[0])) {
      _throw_transform_err(
        `serialize-hson: object member <${property.$_tag}> must own exactly one canonical value`,
        "serialize_hson.emitObjectMember",
      );
    }

    const relationship = property.$_content[0];
    let semanticValue = relationship;
    if (
      relationship.$_tag === OBJ_TAG
      && relationship.$_content.length === 1
      && is_Node(relationship.$_content[0])
      && (relationship.$_content[0].$_tag === STR_TAG || relationship.$_content[0].$_tag === VAL_TAG)
    ) {
      semanticValue = relationship.$_content[0];
    }
    const value = emitNode(semanticValue, depth, OBJ_TAG, ctx).trimStart();
    return `${pad}${serialize_hson_tag_name(property.$_tag)} ${value}`;
  } finally {
    ctx.guard.leave(property);
  }
}

function emitObject(node: HsonNode, depth: number, ctx: SerializeContext): string {
  const pad = indent(ctx, depth);
  if (node.$_attrs && Object.keys(node.$_attrs).length !== 0) {
    _throw_transform_err(
      "serialize-hson: _hson_obj may not carry $_attrs",
      "serialize_hson.emitObject",
    );
  }
  const meta = effectiveMeta(node.$_tag, node.$_meta, ctx.options.exactRuntimeIdentity);
  const quid = meta?.[HSON_META_QUID];
  const header = quid === undefined ? "<" : `<@${quid}`;
  if (node.$_content.length === 0) return `${pad}${header}>`;

  if (
    node.$_content.length === 1
    && is_Node(node.$_content[0])
    && (node.$_content[0].$_tag === STR_TAG || node.$_content[0].$_tag === VAL_TAG)
  ) {
    _throw_transform_err(
      "serialize-hson: detached scalar _hson_obj carrier is not a canonical semantic object value",
      "serialize_hson.emitObject",
    );
  }

  const rendered = node.$_content.map((property, index) => {
    if (!is_Node(property)) {
      _throw_transform_err(
        "serialize-hson: non-node in _hson_obj.$_content",
        "serialize_hson.emitObject",
      );
    }
    if (EVERY_VSN.includes(property.$_tag)) {
      _throw_transform_err(
        `serialize-hson: _hson_obj must contain ordinary named members, found ${property.$_tag}`,
        "serialize_hson.emitObject",
      );
    }
    return emitObjectMember(
      property,
      ctx.options.layout === "readable" ? depth + 1 : 0,
      ctx,
      `$_content[${index}]`,
    );
  });

  if (ctx.options.layout === "readable") {
    if (rendered.length === 1 && !rendered[0].includes("\n")) {
      return `${pad}${header}${quid === undefined ? "" : " "}${rendered[0].trimStart()}>`;
    }
    return `${pad}${header}\n${rendered.join("\n")}\n${pad}>`;
  }
  return `${header}${quid === undefined ? "" : " "}${rendered.join(" ")}>`;
}

function emitElementCluster(
  node: HsonNode,
  depth: number,
  isRootSemanticValue: boolean,
  ctx: SerializeContext,
): string {
  if (node.$_attrs && Object.keys(node.$_attrs).length !== 0) {
    _throw_transform_err(
      "serialize-hson: _hson_elem may not carry $_attrs",
      "serialize_hson.emitElement",
    );
  }
  const only = node.$_content.length === 1 ? node.$_content[0] : undefined;
  if (isRootSemanticValue && is_Node(only) && only.$_tag === STR_TAG) {
    // At a complete Hson value boundary, ELEM[STR] aliases the universal
    // string value. Nested element-content relationships remain intact.
    return emitNode(only, depth, undefined, ctx);
  }
  return node.$_content.map((child) => {
    if (!is_Node(child)) {
      _throw_transform_err(
        "serialize-hson: non-node in _hson_elem.$_content",
        "serialize_hson.emitElement",
      );
    }
    return emitNode(child, depth, ELEM_TAG, ctx);
  }).join(childSeparator(ctx, ELEM_TAG));
}

function standardContent(node: HsonNode): Readonly<{
  children: readonly HsonNode[];
  closer: ">" | "/>";
  cluster: ParentCluster;
}> {
  const content = node.$_content;
  if (
    content.length === 1
    && is_Node(content[0])
    && ELEM_OBJ_ARR.includes(content[0].$_tag)
  ) {
    const cluster = content[0];
    if (cluster.$_tag === ELEM_TAG) {
      return {
        children: cluster.$_content.filter(is_Node),
        closer: "/>",
        cluster: ELEM_TAG,
      };
    }
    if (
      cluster.$_tag === OBJ_TAG
      && cluster.$_content.length === 1
      && is_Node(cluster.$_content[0])
      && (cluster.$_content[0].$_tag === STR_TAG || cluster.$_content[0].$_tag === VAL_TAG)
    ) {
      return {
        children: [cluster.$_content[0]],
        closer: ">",
        cluster: OBJ_TAG,
      };
    }
    return {
      children: [cluster],
      closer: ">",
      cluster: cluster.$_tag === ARR_TAG ? ARR_TAG : OBJ_TAG,
    };
  }

  return {
    children: content.filter(is_Node),
    closer: "/>",
    cluster: ELEM_TAG,
  };
}

function emitStandardNode(
  node: HsonNode,
  depth: number,
  ctx: SerializeContext,
): string {
  const pad = indent(ctx, depth);
  const tag = serialize_hson_tag_name(node.$_tag);
  const meta = effectiveMeta(node.$_tag, node.$_meta, ctx.options.exactRuntimeIdentity);
  const quid = meta?.[HSON_META_QUID];
  if (quid !== undefined && !is_persisted_quid(quid)) {
    _throw_transform_err(`serialize-hson: invalid quid`, "serialize_hson");
  }
  const quad = ctx.authoredQuad?.(node);
  const header = `<${tag}${quad === undefined ? "" : ` @:${quad}`}${quid === undefined ? "" : ` @${quid}`}${emitAttrsAndMeta(node, ctx.authoredQuad !== undefined, ctx.inlineEvents)}`;
  const { children, closer, cluster } = standardContent(node);

  if (children.length === 0) return `${pad}${header}${closer}`;

  if (children.length === 1 && (children[0].$_tag === STR_TAG || children[0].$_tag === VAL_TAG)) {
    const value = children[0].$_content[0] as Primitive;
    return `${pad}${header} ${typeof value === "string" ? emit_content_string(children[0], value, depth, ctx) : serialize_primitive_hson(value)}${closer}`;
  }

  const childDepth = ctx.options.layout === "readable" ? depth + 1 : 0;
  const rendered = children.map((child) => emitNode(child, childDepth, cluster, ctx));

  if (ctx.options.layout === "compact") {
    return `${header} ${rendered.join(childSeparator(ctx, cluster))}${closer}`;
  }

  return `${pad}${header}\n${rendered.join("\n")}\n${pad}${closer}`;
}

/** One structural recursive emitter shared by readable and compact layouts. */
function emitNode(
  node: HsonNode,
  depth: number,
  parentCluster: ParentCluster | undefined,
  ctx: SerializeContext,
): string {
  ctx.guard.enter(node);
  try {
    if (node.$_tag.startsWith(HSON_SYS_PREFIX) && !EVERY_VSN.includes(node.$_tag)) {
      _throw_transform_err(
        `serialize-hson: unknown VSN-like tag <${node.$_tag}>`,
        "serialize_hson.emitNode",
      );
    }

    if (node.$_tag === STR_TAG || node.$_tag === VAL_TAG) {
      return emitLeaf(node, depth, ctx);
    }
    if (node.$_tag === II_TAG) {
      const content = node.$_content;
      if (content.length !== 1 || !is_Node(content[0])) {
        _throw_transform_err(
          "serialize-hson: _hson_ii must contain exactly one child node",
          "serialize_hson.emitNode",
        );
      }
      return emitNode(content[0], depth, parentCluster, ctx);
    }
    if (node.$_tag === ARR_TAG) return emitArray(node, depth, ctx);
    if (node.$_tag === OBJ_TAG) return emitObject(node, depth, ctx);
    if (node.$_tag === ELEM_TAG) {
      return emitElementCluster(node, depth, parentCluster === undefined, ctx);
    }
    return emitStandardNode(node, depth, ctx);
  } finally {
    ctx.guard.leave(node);
  }
}

/** Serialize a canonical Hson graph in readable (default) or compact layout. */
function serialize_hson_with_ownership(
  root: HsonNode,
  inputOptions: HsonSerializeInputOptions = {},
  ownedDocumentText = false,
  exactRuntimeIdentity = false,
  authoredQuad?: (node: HsonNode) => string | undefined,
  inlineEvents = false,
): string {
  if (Object.hasOwn(inputOptions, "noQuid")) {
    _throw_transform_err("noQuid is retired; ordinary portable Hson always omits generated QUIDs", "serialize_hson");
  }
  assert_invariants(root, "serialize_hson");
  if (!is_Node(root)) {
    _throw_transform_err(
      "serialize-hson: root must be a HsonNode",
      "serialize-hson",
    );
  }
  if (root.$_tag === ROOT_TAG) {
    _throw_transform_err(
      "serialize-hson: _hson_root is an internal attachment carrier and cannot be serialized",
      "serialize_hson",
      undefined,
      undefined,
      {
        code: "HSON_ROOT_SERIALIZATION_FORBIDDEN",
        stage: "serialization-admission",
        path: "$",
      },
    );
  }

  if (!ownedDocumentText && is_projected_value_hson_node(root)
    && !is_detached_scalar_object_carrier(root)
    && has_no_annotations(root)) {
    try {
      return serialize_canonical_hson_data(
        projected_value_from_hson_node(root),
        inputOptions.noBreak === undefined ? {} : { noBreak: inputOptions.noBreak },
      ) as HsonCanonical;
    } catch {
      // Malformed projected-looking graphs continue through ordinary serializer diagnostics.
    }
  }

  // Egress is a cold canonical boundary: validate every supplied identity,
  // while deliberately allowing equal valid claims on distinct graph nodes.
  collect_hson_node_quid_claims(root);
  const ctx: SerializeContext = {
    options: {
      layout: inputOptions.noBreak ? "compact" : "readable",
      exactRuntimeIdentity,
    },
    guard: cycleGuard(),
    authoredQuad, inlineEvents,
  };
  return emitNode(root, 0, undefined, ctx).trim();
}

function is_detached_scalar_object_carrier(node: HsonNode): boolean {
  if (node.$_tag !== OBJ_TAG || node.$_content.length !== 1) return false;
  const child = node.$_content[0];
  return is_Node(child) && (child.$_tag === STR_TAG || child.$_tag === VAL_TAG);
}

function has_no_annotations(node: HsonNode): boolean {
  if ((node.$_attrs !== undefined && Object.keys(node.$_attrs).length !== 0)
    || (node.$_meta !== undefined && Object.keys(node.$_meta).length !== 0)) return false;
  return node.$_content.every((child) => !is_Node(child) || has_no_annotations(child));
}

/** Serialize an ordinary detached semantic value; malformed carriers reject. */
export function serialize_hson(
  root: HsonNode,
  inputOptions: HsonSerializeInputOptions = {},
): HsonCanonical {
  return serialize_hson_with_ownership(root, inputOptions, false) as HsonCanonical;
}

/** @internal Serialize authored document content while detaching its internal root. */
export function serialize_hson_owned_document_content(
  root: HsonNode,
  inputOptions: HsonSerializeInputOptions = {},
): HsonCanonical {
  return serialize_document_content(root, inputOptions) as HsonCanonical;
}

/** @internal Same document serializer with operation-local authored associations. */
export function serialize_hson_authored_document_content(root: HsonNode, quads: ReadonlyMap<HsonNode, string>, inlineEvents = false): string {
  const emitted = new Set<HsonNode>();
  const source = serialize_document_content(root, {}, node => {
    const name = quads.get(node);
    if (name !== undefined) {
      if (!is_document_quad_name(name)) throw new TypeError("Invalid authored QUAD association.");
      emitted.add(node);
    }
    return name;
  }, inlineEvents);
  if (emitted.size !== quads.size) throw new Error("Authored QUAD occurrence was lost during serialization.");
  return source;
}

function serialize_document_content(root: HsonNode, inputOptions: HsonSerializeInputOptions,
  authoredQuad?: (node: HsonNode) => string | undefined,
  inlineEvents = false,
): string {
  if (root.$_tag === ROOT_TAG) {
    assert_invariants(root, "serialize_hson_owned_document_content");
    if (root.$_content.length === 0) {
      _throw_transform_err("public Hson document serialization requires at least one content item",
        "serialize_hson_owned_document_content", undefined, undefined,
        { code: "HSON_DOCUMENT_EMPTY", stage: "serialization-admission", path: "$" });
    }
    const separator = inputOptions.noBreak ? " " : "\n";
    return root.$_content.map((item) => {
      if (!is_Node(item)) {
        _throw_transform_err(
          "serialize-hson: document root content must be canonical Hson nodes",
          "serialize_hson_owned_document_content",
        );
      }
      return serialize_hson_with_ownership(item, inputOptions, true, false, authoredQuad, inlineEvents);
    }).join(separator);
  }
  return serialize_hson_with_ownership(root, inputOptions, true, false, authoredQuad, inlineEvents);
}

/** @internal Temporary exact-runtime Hson codec for hosted recovery. */
export function serialize_hson_exact_runtime(
  root: HsonNode,
  inputOptions: HsonSerializeInputOptions = {},
): string {
  return serialize_hson_with_ownership(root, inputOptions, false, true);
}
