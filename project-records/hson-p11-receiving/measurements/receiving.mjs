// Run from the source tree with: node --import tsx /absolute/path/to/receiving.mjs
import assert from "node:assert/strict";
import { Session } from "node:inspector/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const local = file => import(pathToFileURL(resolve(file)).href);
const { receiving_handoff_fixture } = await local("tests/fixtures/echo-receiving-handoff-cases.mts");
const { compose_client_projection_internal } = await local("src/api/echo/echo.projection.ts");
const { create_echo_aggregate_replica_capability_internal } = await local("src/api/echo/echo.aggregate-replica.lifecycle.ts");
const projection = await local("src/api/locus/locus.authority-projection-snapshot.ts");
const prepareReplacement = projection.client_projection_installation_internal
  ?? projection.authority_projection_as_client_composition_internal;
const { hsonLiveMap } = await local("src/api/livemap/index.ts");

const targets = {
  decode_hosted_root: "/livemap.hosted.ts",
  compile_portable_schema_definition: "/portable-definition.ts",
  parse_hson_source: "/parse-hson-source.ts",
  validate_hson_schema_graph: "/validate-canonical-hson.ts",
  assert_complete_document: "/complete-document-validation.ts",
  plan_browser_realization: "/browser-realization-plan.ts",
  plan_managed_document_css: "/managed-document-css.ts",
  decode_portable_document_stylesheet: "/portable-document-stylesheet.ts",
  render_portable_document_stylesheet_carriers: "/portable-document-stylesheet.ts",
  document_css_subject_identities: "/css-identity-translation.ts",
  translate_document_css_identities: "/css-identity-translation.ts",
  restore_document_scoped_library_styles: "/livemap.document.scoped-portable.ts",
  validate_interaction_state_internal: "/interactions.projection.ts",
  validate_descriptor_event_plan: "/event-argument-plan.ts",
  expand_document_composition: "/livemap.document.composition.ts",
};

const mixed = await receiving_handoff_fixture();
const eventLocus = hsonLiveMap.locus.create({
  page: { document: '<html <head/> <body <button "Open"/>/>/>', access: "shared" },
}, {
  authorizeProjection: ({ requested }) => ({ libraries: requested.libraries, systemFeatures: requested.systemFeatures }),
  interactions: [{
    id: "open", kind: "locus", key: "Open", subject: { library: "page", kind: "document" },
    listener: { event: "click", target: "document", capture: false, once: false, passive: false,
      missingTarget: "throw", preventDefault: false, stopPropagation: false, stopImmediatePropagation: false },
  }],
});
const eventSession = await eventLocus.session.create({ libraries: ["page"], systemFeatures: ["interactions"] });

async function count(run) {
  const session = new Session();
  session.connect();
  try {
    await session.post("Profiler.enable");
    await session.post("Profiler.startPreciseCoverage", { callCount: true, detailed: true });
    await session.post("Profiler.takePreciseCoverage");
    run();
    const { result } = await session.post("Profiler.takePreciseCoverage");
    return Object.fromEntries(Object.entries(targets).map(([name, suffix]) => [name, result
      .filter(script => script.url.endsWith(suffix))
      .flatMap(script => script.functions).filter(fn => fn.functionName === name)
      .reduce((total, fn) => total + (fn.ranges[0]?.count ?? 0), 0)]));
  } finally {
    await session.post("Profiler.stopPreciseCoverage");
    session.disconnect();
  }
}
function install(cut) {
  const snapshot = structuredClone(cut.libs);
  return count(() => assert.ok(compose_client_projection_internal(snapshot, [], true).doc.must("page")));
}

try {
  const initial = await install(mixed.cut);
  const grantedEvent = await install(eventSession.now({ html: "page" }));
  const receiving = compose_client_projection_internal(structuredClone(mixed.cut.libs), [], true);
  const replica = create_echo_aggregate_replica_capability_internal(receiving);
  try {
    await mixed.locus.stage(writer => writer.data.must("data").at(["n"]).set(1));
    const snapshot = structuredClone(mixed.session.now({ html: "page" }).libs);
    const replacement = await count(() => replica.restoreHosted(prepareReplacement(snapshot, true)));
    assert.equal(replica.clientProjection().revision, snapshot.revision);
    assert.equal(receiving.data.must("data").snap(["n"]), 1);
    console.log(JSON.stringify({ node: process.version, mixed: initial, grantedEvent, replacement }, null, 2));
  } finally { replica.dispose(); }
} finally {
  mixed.locus.dispose();
  eventLocus.dispose();
}
