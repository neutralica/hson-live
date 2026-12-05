import assert from "node:assert/strict";
import { Hson, hsonLiveMap } from "../../src/index.ts";
import { install_livemap_registry } from "../../src/api/livemap/livemap.core.ts";
import { qualify_document_material } from "../../src/api/livemap/livemap.document-material.ts";
import { validate_document_path } from "../../src/api/livemap/livemap.document.path.ts";
import { node_to_json_value } from "../../src/api/livemap/livemap.editor.ts";
import { make_livemap_from_canonical_libraries_internal } from "../../src/api/livemap/livemap.libraries.ts";
import { internal_livemap_aggregate_authority } from "../../src/api/livemap/livemap.internal.ts";
import { ANY_DOCUMENT } from "../../src/api/schema/hson-schema.ts";
import { is_Node } from "../../src/core/node-guards.ts";
import { INTERACTION_RESERVED_LIBRARY_KEY, INTERACTION_RESERVED_LIBRARY_TRANSPORT_NAME } from "../../src/internal/interaction-storage.ts";
import { encode_portable_document_stylesheet, empty_portable_document_stylesheet } from "../../src/internal/css/portable-document-stylesheet.ts";
import { interaction_schema_internal } from "../../src/api/interactions/interactions.projection.ts";
import { capture_semantic_state } from "../helpers/semantic-state.mts";

const first = validate_document_path([0, 0, 1, 0, 0, 0, 0]);
const second = validate_document_path([0, 0, 1, 0, 0, 0, 1]);

function fixture() {
  const map = hsonLiveMap.fromLibraries({
    parts: { parts: { item: {
      kind: "document",
      document: '<button hson:part @:trigger event:open "Open"/>',
      stylesheet: ':scope{color:red}',
      events: { open: "<hson:event on:click local:OPEN <> >" },
    } } },
    page: { document: '<main @:row <hson-part @:left lib="parts" at="item"/> <hson-part @:right lib="parts" at="item"/>/>' },
    state: { json: { count: 0 }, schema: Hson.schema`<hson:schema:data <object <'count' <number>>>>` },
  });
  const page = map.doc.must("page");
  const aggregate = internal_livemap_aggregate_authority(map);
  const document = aggregate.libraryBindings().find(entry => entry.name === "page")!.identity;
  const state = aggregate.libraryBindings().find(entry => entry.name === "state")!.identity;
  const system = aggregate.systemState(INTERACTION_RESERVED_LIBRARY_KEY)!;
  return { map, page, aggregate, document, state, system };
}

type Graph = ReturnType<typeof internal_livemap_aggregate_authority>;
function events(aggregate: Graph, system: object) {
  const value = node_to_json_value(aggregate.systemRoot(system));
  assert.ok(value !== null && typeof value === "object" && !Array.isArray(value) && Array.isArray(value.descriptors));
  return value.descriptors.map(event => {
    assert.ok(event !== null && !Array.isArray(event) && typeof event === "object");
    const { id, subject } = event;
    assert.ok(subject !== null && !Array.isArray(subject) && typeof subject === "object");
    return { id, path: subject.path };
  });
}

export function qualified_document_cases(check: (name: string, run: () => void) => void): void {
  check("deletion retires one occurrence and commits the surviving path, style and Event together", () => {
    const { map, page, aggregate, document, system } = fixture();
    const left = page.q("left")!, right = page.q("right")!;
    const before = aggregate.scopedDocumentState(document);
    const oldScopes = aggregate.documentScopes(document)!;
    const oldEvents = events(aggregate, system);
    const retained = oldScopes.occurrences[1]!;
    assert.deepEqual(right.path(), [1, 0, 1]);
    assert.deepEqual(oldEvents.map(event => event.path), [first, second]);
    assert.equal(before.css.order.length, 2);
    assert.deepEqual(aggregate.documentOverlay(document).pathForQuid(retained.rootQuid), second);

    const observed: unknown[] = [];
    const effect = () => ({
      revision: map.rev,
      deleted: !left.active,
      survivor: right.path(),
      occurrence: aggregate.documentScopes(document)?.occurrences[0],
      identityPath: aggregate.documentOverlay(document).pathForQuid(retained.rootQuid),
      css: aggregate.scopedDocumentState(document).css.order,
      events: events(aggregate, system),
    });
    const stop = map.commits.observe(() => observed.push(effect()));
    try { left.delete(); } finally { stop(); }

    const committed = effect();
    assert.equal(map.rev, 1);
    assert.equal(left.active, false);
    assert.equal(right.active, true);
    assert.deepEqual(committed.survivor, [1, 0, 0]);
    assert.equal(committed.occurrence?.lifetime, retained.lifetime);
    assert.equal(committed.occurrence?.rootQuid, retained.rootQuid);
    assert.deepEqual(committed.identityPath, first);
    assert.deepEqual(committed.css, [before.css.order[1]]);
    assert.deepEqual(committed.events, [{ id: oldEvents[1]?.id, path: first }]);
    assert.ok(aggregate.identityEpoch().issued().has(oldScopes.occurrences[0]!.rootQuid));
    assert.deepEqual(observed, [committed]);
  });

  check("a late Data Schema rejection leaves the entire Document and Data candidate uninstalled", () => {
    const { map, page, aggregate, document, state, system } = fixture();
    const left = page.q("left")!, right = page.q("right")!;
    const before = capture_semantic_state(aggregate);
    const ledger = aggregate.identityEpoch().issued();
    const overlay = aggregate.documentOverlay(document), dataOverlay = aggregate.projectedOverlay(state);
    const scopes = aggregate.documentScopes(document);
    const roots = { state: aggregate.root(state), page: aggregate.root(document), events: aggregate.systemRoot(system) };
    const css = aggregate.stylesheet(document);
    let notifications = 0;
    const stop = map.commits.observe(() => { notifications += 1; });
    try {
      assert.throws(() => map.batch(stage => {
        stage.doc.must("page").at([1, 0, 0]).delete();
        const count = stage.data.must("state").at(["count"]);
        count.set(2);
        Reflect.apply(count.set, count, ["invalid"]);
      }), /Schema validation failed/);
    } finally { stop(); }
    assert.equal(map.rev, 0);
    assert.equal(notifications, 0);
    assert.equal(left.active, true); assert.deepEqual(left.path(), [1, 0, 0]);
    assert.equal(right.active, true); assert.deepEqual(right.path(), [1, 0, 1]);
    assert.equal(aggregate.root(document), roots.page);
    assert.equal(aggregate.root(state), roots.state);
    assert.equal(aggregate.systemRoot(system), roots.events);
    assert.equal(aggregate.documentOverlay(document), overlay);
    assert.equal(aggregate.projectedOverlay(state), dataOverlay);
    assert.equal(aggregate.documentScopes(document), scopes);
    assert.equal(aggregate.identityEpoch().issued(), ledger);
    assert.equal(aggregate.stylesheet(document), css);
    assert.deepEqual(capture_semantic_state(aggregate), before);
  });

  check("canonical admission owns each Document before the next definition is observed", () => {
    const source = hsonLiveMap.fromLibraries({ first: { document: '<html title="before" <head/> <body/>/>' } });
    const root = source.doc.must("first").root();
    const html = root.$_content[0];
    assert.ok(is_Node(html) && html.$_attrs !== undefined);
    const attrs = html.$_attrs;
    const installed = make_livemap_from_canonical_libraries_internal([
      { name: "first", family: "document", schema: ANY_DOCUMENT, root },
      { name: "second", family: "document", schema: ANY_DOCUMENT, get root() {
        attrs["title"] = "after";
        return root;
      } },
    ]);
    assert.equal(installed.doc.must("first").at([]).asElement()!.attrs.get("title"), "before");
    assert.equal(installed.doc.must("second").at([]).asElement()!.attrs.get("title"), "after");
  });

  check("the registry installs and edits completed flat and scoped material without a source authoring capability", () => {
    const { aggregate, document, system } = fixture();
    const { root, scopes, css } = aggregate.scopedDocumentState(document);
    const flat = hsonLiveMap.fromLibraries({ flat: { document: "<main/>" } }).doc.must("flat").root();
    const scopedMaterial = qualify_document_material({ root, scopes, css, hsonSchema: ANY_DOCUMENT }, "test Document", "portable");
    const emptyScopes = { document: [], occurrences: [], subjects: [] };
    const emptyCss = encode_portable_document_stylesheet(empty_portable_document_stylesheet());
    const emptyMaterial = qualify_document_material({ root: flat, scopes: emptyScopes, css: emptyCss,
      hsonSchema: ANY_DOCUMENT }, "test empty scoped Document", "portable");
    const flatMaterial = qualify_document_material({ root: flat, hsonSchema: ANY_DOCUMENT }, "test flat Document", "portable");
    const recarried = { $_tag: "_hson_elem", $_content: flat.$_content };
    const quads = [{ name: "top", path: validate_document_path([0]) }];
    assert.throws(() => qualify_document_material({ root: recarried, quads, hsonSchema: ANY_DOCUMENT },
      "test recarried Document", "portable"), /exact canonical root/);
    assert.throws(() => qualify_document_material({ root: recarried, scopes: emptyScopes, css: emptyCss,
      hsonSchema: ANY_DOCUMENT }, "test recarried scoped Document", "portable"), /exact canonical root/);
    assert.throws(() => make_livemap_from_canonical_libraries_internal([
      { name: "flat", family: "document", root: recarried, quads, schema: ANY_DOCUMENT },
    ]), /canonical root/);
    assert.throws(() => install_livemap_registry([{ kind: "document", documentMaterial: structuredClone(scopedMaterial) }]), /unused qualification/);
    assert.throws(() => qualify_document_material({ root, scopes, quads: [], css, hsonSchema: ANY_DOCUMENT },
      "test mixed Document", "portable"), /Conflicting flat\/scoped/);
    const claim = structuredClone(flat);
    const html = claim.$_content[0];
    assert.ok(is_Node(html));
    html.$_meta = { quid: "000000001" };
    assert.throws(() => qualify_document_material({ root: claim, hsonSchema: ANY_DOCUMENT },
      "test QUID claim", "portable"), /QUID/);
    const installed = install_livemap_registry([
      { kind: "document", documentMaterial: scopedMaterial },
      { kind: "document", documentMaterial: emptyMaterial },
      { kind: "document", documentMaterial: flatMaterial },
    ], [{ key: INTERACTION_RESERVED_LIBRARY_KEY, transportName: INTERACTION_RESERVED_LIBRARY_TRANSPORT_NAME,
      root: aggregate.systemRoot(system), hsonSchema: interaction_schema_internal() }], { names: ["page", "empty", "flat"] });
    assert.throws(() => install_livemap_registry([{ kind: "document", documentMaterial: scopedMaterial }]), /unused qualification/);

    const graph = installed.aggregate;
    const [id, empty, flatId] = installed.identities;
    assert.ok(id && empty && flatId);
    assert.equal(graph.documentScopes(empty)?.occurrences.length, 0);
    assert.equal(graph.documentScopes(flatId), undefined);
    const retained = graph.documentScopes(id)!.occurrences[1]!;
    assert.notEqual(retained.rootQuid, aggregate.documentScopes(document)!.occurrences[1]?.rootQuid);
    const anchor = validate_document_path(first.slice(0, -1));
    graph.commit([{ target: graph.target(id, anchor), kind: "graph",
      operation: { domain: "graph", op: "remove-content", target: { kind: "path", path: anchor }, index: 0 } }]);
    assert.equal(graph.revision(), 1);
    assert.equal(graph.documentScopes(id)?.occurrences[0]?.lifetime, retained.lifetime);
    assert.deepEqual(graph.documentOverlay(id).pathForQuid(retained.rootQuid), first);
    assert.equal(graph.stylesheet(id).order.length, 1);
    const installedSystem = graph.systemState(INTERACTION_RESERVED_LIBRARY_KEY)!;
    assert.deepEqual(events(graph, installedSystem), [{ id: events(aggregate, system)[1]?.id, path: first }]);
  });
}
