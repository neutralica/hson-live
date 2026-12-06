// Run from the source tree with: node --import tsx /absolute/path/to/receiving.mjs
import assert from "node:assert/strict";
import { Session } from "node:inspector/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const local = file => import(pathToFileURL(resolve(file)).href);
const { receiving_handoff_fixture } = await local("tests/fixtures/echo-receiving-handoff-cases.mts");
const { compose_client_projection_internal } = await local("src/api/echo/echo.projection.ts");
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

async function count(cut) {
  const snapshot = structuredClone(cut.libs);
  const session = new Session();
  session.connect();
  try {
    await session.post("Profiler.enable");
    await session.post("Profiler.startPreciseCoverage", { callCount: true, detailed: true });
    await session.post("Profiler.takePreciseCoverage");
    const received = compose_client_projection_internal(snapshot, [], true);
    assert.ok(received.doc.must("page"));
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
try {
  console.log(JSON.stringify({ node: process.version, mixed: await count(mixed.cut),
    grantedEvent: await count(eventSession.now({ html: "page" })) }, null, 2));
} finally {
  mixed.locus.dispose();
  eventLocus.dispose();
}
