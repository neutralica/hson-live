import { build } from "esbuild";
import { readFile } from "node:fs/promises";
import { basename, dirname, relative, resolve, sep } from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const libraryRoot = fileURLToPath(new URL("../", import.meta.url));

function hosted_receiver_profile(ordinary) {
  // Specialize the lexical selectors before esbuild links the modules.
  // The public receiver keeps its full transport but omits server-side iterator planning.
  const selector = "const ordinaryHostedBuild = false;";
  const ordinaryFiles = new Set(["livemap.core.js", "hson-schema.js", "ssr-bootstrap.js", "receiving-document-attachment.js", "authored-events.js"]);
  const files = ordinary ? ordinaryFiles : new Set(["livemap.core.js"]);
  const serverOnlyProofs = new Set(["livemap.document.composition.js", "livemap.document.maintained.js"]);
  const proofHooks = /\/\* browser-maintained:start \*\/[\s\S]*?\/\* browser-maintained:end \*\//gu;
  const selected = new Set();
  return {
    name: "hosted-receiver-profile",
    setup(builder) {
      builder.onLoad({ filter: /\/(?:livemap\.core|livemap\.document\.(?:composition|maintained)|hson-schema|ssr-bootstrap|receiving-document-attachment|authored-events)\.js$/ }, async ({ path }) => {
        const name = basename(path);
        if (serverOnlyProofs.has(name)) {
          const contents = await readFile(path, "utf8");
          const specialized = contents.replace(proofHooks, "");
          if (specialized === contents || specialized.includes("/* browser-maintained:")) {
            throw new Error("Unmatched server-only composition proof in " + path);
          }
          return { contents: specialized, loader: "js" };
        }
        if (!files.has(name)) return;
        let specialized = await readFile(path, "utf8");
        if (ordinary) {
          if (specialized.split(selector).length !== 2) throw new Error(`Missing or repeated ordinary hosted selector in ${path}.`);
          specialized = specialized.replace(selector, "").replace(/\bordinaryHostedBuild\b/g, "true");
        }
        if (name === "livemap.core.js") {
          const authority = "const hostedReceiverBuild = false;";
          if (specialized.split(authority).length !== 2) throw new Error(`Missing or repeated hosted receiver selector in ${path}.`);
          specialized = specialized.replace(authority, "").replace(/\bhostedReceiverBuild\b/g, "true");
          const proof = /\/\* browser-maintained-proof:start \*\/[\s\S]*?\/\* browser-maintained-proof:end \*\//gu;
          if ([...specialized.matchAll(proof)].length !== 1) throw new Error("Missing server-only maintained role proof in " + path);
          specialized = specialized.replace(proof, "");
        }
        selected.add(name);
        return { contents: specialized, loader: "js" };
      });
      builder.onEnd(result => {
        if (result.errors.length === 0 && [...files].some(file => !selected.has(file))) {
          throw new Error("The hosted build did not specialize all receiving selectors.");
        }
      });
    },
  };
}

function stock_closed_profile() {
  // Keep the audited stock asset exact. The selected variant links the same
  // receiver modules with their private integration points enabled.
  const sites = /\/(?:browser-hosted|browser-events|browser-native|canonical-receiver|events-core)\.js$/;
  return {
    name: "stock-closed-profile",
    setup(builder) {
      builder.onLoad({ filter: sites }, async ({ path }) => {
        const source = await readFile(path, "utf8");
        return { contents: stripBrowserLocal(source, path), loader: "js" };
      });
    },
  };
}

function stripBrowserLocal(source, path) {
  const contents = source.replace(/\/\* browser-local:start \*\/[\s\S]*?\/\* browser-local:end \*\//gu, "");
  if (source === contents || contents.includes("/* browser-local:")) {
    throw new Error("Unmatched browser-local build hook in " + path);
  }
  return contents;
}

function pathInside(directory, file) {
  const local = relative(directory, file);
  return local !== ".." && !local.startsWith(".." + sep) && !local.split(sep).includes("node_modules");
}

function closed_hosted_profile() {
  // Exact wire Data uses the same carrier. Only the private receiving asset
  // omits its source-facing conversion module.
  return {
    name: "closed-hosted-profile",
    setup(builder) {
      builder.onLoad({ filter: /\/api\/data\/hson-data-hson\.js$/ }, () => ({
        contents: `
          function sourceUnavailable() { throw new TypeError("Hson source conversion requires the authoring entry."); }
          export { sourceUnavailable as admit_hson_data_source, sourceUnavailable as hson_data_value_to_hson };
        `,
        loader: "js",
      }));
    },
  };
}

/** Remove executable extractors that the verified argument reader rules out. */
function extraction_profile(capabilities) {
  const omitted = new Set();
  if (!capabilities.includes("structured")) {
    for (const name of ["qualify_structured_native_path", "qualify_formdata_file_result", "capture_structured_native_value"]) omitted.add(name);
  }
  if (!capabilities.includes("alias")) {
    omitted.add("qualify_native_relationship");
    omitted.add("qualify_native_alias_member");
  }
  if (!capabilities.includes("transfer")) omitted.add("capture_transfer_text");
  if (!capabilities.includes("modifier")) omitted.add("capture_modifier_state");
  return {
    name: "hosted-event-extraction",
    setup(builder) {
      const placements = capabilities.includes("native-placement");
      const stripPlacements = (source, expected) => {
        const blocks = /\/\* native-placement:start \*\/[\s\S]*?\/\* native-placement:end \*\//gu;
        const contents = source.replace(blocks, "");
        if ([...source.matchAll(blocks)].length !== expected || contents.includes("/* native-placement:")) {
          throw new Error("Unmatched hosted native placement profile specialization.");
        }
        return contents;
      };
      if (!placements) {
        builder.onLoad({ filter: /\/native-event-profiles\.js$/ }, async ({ path }) =>
          ({ contents: stripPlacements(await readFile(path, "utf8"), 3), loader: "js" }));
      }
      builder.onLoad({filter: /\/native-event-structured\.js$/}, async ({path}) => {
        const raw = await readFile(path, "utf8");
        const source = placements ? raw : stripPlacements(raw, 2);
        const tree = ts.createSourceFile(path, source, ts.ScriptTarget.ESNext, false, ts.ScriptKind.JS);
        const declarations = tree.statements.filter(node => ts.isFunctionDeclaration(node) && omitted.has(node.name?.text));
        if (declarations.length !== omitted.size) throw new Error("Unmatched hosted Event extraction specialization.");
        let contents = source;
        for (const node of declarations.reverse()) {
          contents = contents.slice(0, node.getStart(tree))
            + `export function ${node.name.text}() { throw new TypeError("Unreachable Event extraction capability."); }`
            + contents.slice(node.end);
        }
        return {contents, loader:"js"};
      });
    },
  };
}

/** Link authored executable fields for a reviewed direct hosted Document route. */
export async function build_hosted_executable({application, path, applicationBytes, composition, bindings, authoring, extraction = []}) {
  const fromDist = name => import(new URL("../dist/" + name, import.meta.url));
  const [{application_hosting}, {direct_ordinary_document, ordinary_route_access}, {load_installed_hosted_generation},
    {compileBrowserExecutable}, {validate_event_extraction_envelope}] = await Promise.all([
    fromDist("internal/application-admission.js"),
    fromDist("api/livehost/livehost.facade.js"),
    fromDist("api/livehost/node/livehost.node-hosted-generation.js"),
    fromDist("api/locus/closed/compile-browser-executable.js"),
    fromDist("internal/event-extraction-capability.js"),
  ]);
  const envelope = validate_event_extraction_envelope(extraction);
  const route = application_hosting(application)?.requests()?.find(candidate => candidate.method.toUpperCase() === "GET" && candidate.path === path);
  const document = route === undefined || ordinary_route_access(route) !== undefined ? undefined : direct_ordinary_document(route);
  const authority = document?.authority?.();
  if (authority === undefined || document === undefined) throw new Error("Hosted executable linking requires a direct authoritative GET Document route.");
  const { BROWSER_LOCAL_PLAN_ABI } = await fromDist("internal/browser-local-plan.js");
  const plan = JSON.stringify({
    abi: BROWSER_LOCAL_PLAN_ABI, receiver: load_installed_hosted_generation().id,
    application: createHash("sha256").update(applicationBytes).digest("hex"),
    route: path, document: document.name, extraction: envelope,
    ...compileBrowserExecutable(composition, bindings, authoring, envelope, {authority, document: document.name}),
  });
  const asset = (await build_hosted_bootstrap("browser-local", {plan, entry: authoring.entry.fileName})).outputFiles[0].contents;
  return {document: document.name, plan, asset};
}

/** Build a self-contained matched hosted Document module. */
export async function build_hosted_bootstrap(profile = "public", deployment) {
  const ordinary = profile === "ordinary";
  const configured = profile === "browser-local";
  const closed = configured || profile === "closed";
  let applicationDirectories, linkedEntry, footer, extraction, dynamicLayout;
  if (configured) {
    const { browserLocalPlan } = await import(new URL("../dist/internal/browser-local-plan.js", import.meta.url).href);
    const plan = browserLocalPlan(JSON.parse(deployment.plan));
    extraction = plan.extraction;
    const planId = createHash("sha256").update(deployment.plan).digest("hex");
    // The namespace is closed by the build. Explicit imports diagnose missing
    // exports before browser startup, including re-exports through helpers.
    const definitions = plan.definitions.map((definition, index) => ({
      ...definition, binding: "definition" + index,
    }));
    applicationDirectories = new Set();
    function entryImport(entry, bindings) {
      const path = resolve(entry);
      applicationDirectories.add(dirname(path));
      return `import {${bindings}} from ${JSON.stringify(path)};`;
    }
    const imports = definitions.length === 0 ? "" : deployment.exports === undefined
      ? entryImport(deployment.entry, definitions.map(({name, binding}) => JSON.stringify(name) + " as " + binding).join(", "))
      : definitions.map(({name, binding}) => {
        const source = deployment.exports.get(name);
        return entryImport(source.entry, JSON.stringify(source.name) + " as " + binding);
      }).join("\n");
    const linkedPlan = {...plan,
      ...(plan.maintained === undefined ? {} : {maintained: plan.maintained.slice(0, -1)}),
      ...(plan.query?.parts === undefined ? {} : {query: {inputs: [], events: [], sites: [], outputs: [], parts: [[], []]},
        querySignatures: plan.query.sites.flatMap(({name, signature}) => signature === undefined ? [] : [[name, signature]])}),
    };
    const queried = plan.presentation === "scalar";
    const planSource = queried
      ? (await import(new URL("../dist/internal/browser-query-plan.js", import.meta.url).href)).emitBrowserQueryData(linkedPlan)
      : JSON.stringify(linkedPlan);

    // All switches describe the reviewed plan, including capabilities that
    // can first be used by a later authorized cut or layout.
    dynamicLayout = plan.query?.parts !== undefined;
    const hasPart = regions => regions?.some(region => region.branches.some(branch => branch.parts?.length || hasPart(branch.regions)));
    const parts = (dynamicLayout && plan.definitions.some(definition => definition.signature !== undefined))
      || plan.graph?.parts?.length || hasPart(plan.graph?.regions);
    const graph = !!(plan.graph?.sites.length || plan.graph?.edit);
    const queryScheduler = (dynamicLayout && plan.definitions.length > 0) || !!plan.query?.sites.length;
    const actions = plan.definitions.some(definition => definition.bindings.length);
    const visitor = !!plan.graph?.regions?.length;
    const returns = !!plan.graph?.returns?.length;
    const outcomes = !!plan.graph?.hostedOutcomes?.length;
    const draft = plan.graph?.edit !== undefined;
    const information = !!(dynamicLayout || plan.query?.events.length);
    const placements = plan.query?.events[0]?.subject !== undefined;
    const local = "./dist/api/continuation/closed/";
    const bindings = "./dist/api/livemap/closed/browser-local-binding.js";
    const modules = [], capabilities = [];
    function link(key, name, from) {
      modules.push(`import {${name}} from ${JSON.stringify(from)};`);
      capabilities.push(`${key}: ${name}`);
    }
    if (queried) {
      link("scalar", "browserScalarPresentation", local + "browser-scalar-presentation.js");
      link("bindQueries", "browserQueryResults", local + "browser-query-results.js");
    }
    if (plan.maintained !== undefined) link("maintain", "browserMaintained", local + "browser-maintained.js");
    if (graph) link("bindGraph", "browserExecutableGraph", local + "browser-executable-graph.js");
    if (queryScheduler) link("bindScheduler", "browserExecutableGraph", local + "browser-executable-graph.js");
    if (parts) link("bindParts", "browserPartExecution", local + "browser-part-execution.js");
    if (actions) link("bindActions", "browserActionBindings", local + "browser-action-bindings.js");
    if (visitor) {
      link("bindVisitor", "browserVisitorRegions", local + "browser-visitor-regions.js");
      link("projectVisitorSteps", "visitorNativeSteps", local + "browser-visitor-regions.js");
    }
    if (dynamicLayout) link("readLayout", "readBrowserQueryLayout", "./dist/internal/browser-query-plan.js");
    if (returns) link("bindReturns", "browserOccurrenceReturns", local + "browser-occurrence-returns.js");
    if (actions || returns || draft) link("matchAction", returns || draft ? "matchBrowserLocal" : "matchBrowserAction", bindings);
    if (information) link("matchInformation", "matchBrowserInformation", bindings);
    if (placements) link("matchesFallback", "matchesBrowserQueryFallback", local + "browser-query-results.js");
    if (outcomes) {
      link("matchOutcomes", "matchHostedOutcomes", bindings);
      link("deliverOutcomes", "deliverReviewedOutcome", local + "browser-reviewed-outcomes.js");
    }
    if (draft) {
      link("draftEdit", "draftEdit", local + "browser-draft-edit.js");
      link("editArgument", "editArgument", local + "browser-draft-edit.js");
    }
    const handlers = definitions.map(({name, binding}) => "[" + JSON.stringify(name) + "]: " + binding).join(", ");
    linkedEntry = {
      sourcefile: "browser-local-linked.js", resolveDir: libraryRoot, loader: "js",
      contents: `import {bootstrap} from "./dist/api/continuation/closed/browser-hosted.js";
import {openCanonical} from "./dist/api/livemap/closed/canonical-receiver.js";
import {provisionBrowserLocal} from "./dist/api/continuation/closed/browser-local.js";
${modules.join("\n")}
${imports}
bootstrap("canonical", import.meta.url, openCanonical, () => provisionBrowserLocal(${planSource}, {${handlers}}, ${JSON.stringify(planId)}, {${capabilities.join(", ")}}));`,
    };
    footer = {js: "// hson-browser-local-plan:" + planId};
  }
  if (!configured && deployment?.extraction !== undefined) {
    if (!closed) throw new TypeError("Selective Event linking requires the economical receiver.");
    const { validate_event_extraction_envelope } = await import(new URL("../dist/internal/event-extraction-capability.js", import.meta.url));
    extraction = validate_event_extraction_envelope(deployment.extraction);
    const identity = createHash("sha256").update(JSON.stringify(extraction)).digest("hex");
    footer = {js: "// hson-event-extraction:" + identity};
  }
  const plugins = closed ? [closed_hosted_profile()] : [hosted_receiver_profile(ordinary)];
  if (extraction !== undefined) plugins.push(extraction_profile(extraction));
  if (closed) {
    const { closedSchemaImageProfile } = await import("./closed-schema-images.mjs");
    if (!configured) plugins.push(stock_closed_profile());
    plugins.push(closedSchemaImageProfile());
  }
  const asset = await build({ absWorkingDir: libraryRoot, bundle: true, format: "esm", platform: "browser", target: "es2022",
    plugins,
    define: {
      ...(closed && {__HSON_LINKED_DYNAMIC_QUERY_LAYOUT__: JSON.stringify(dynamicLayout === true)}),
      ...(extraction !== undefined && {__HSON_LINKED_EVENT_EXTRACTION__: JSON.stringify(extraction.join(",")),
        __HSON_LINKED_NATIVE_PLACEMENT__: JSON.stringify(extraction.includes("native-placement")),
        __HSON_LINKED_EVENT_PREDICATE__: JSON.stringify(extraction.includes("predicate"))}),
    },
    ...(configured && {logLevel: "silent"}),
    minify: true, write: false, metafile: true, legalComments: "none",
    ...(footer !== undefined && {footer}),
    ...(configured ? {stdin: linkedEntry} : {
      entryPoints: [closed ? "dist/api/continuation/closed/browser-canonical.js"
        : ordinary ? "dist/api/continuation/hosted-bootstrap.ordinary.js" : "dist/api/continuation/hosted-bootstrap.js"],
    }),
    outfile: closed ? "dist/hosted-document-closed.js" : ordinary ? "dist/hosted-document-ordinary.js" : "dist/hosted-document.js" });
  if (configured) {
    const syntax = ts.createSourceFile("linked.js", asset.outputFiles[0].text, ts.ScriptTarget.ESNext, false, ts.ScriptKind.JS);
    function fixedClosure(node) {
      if (node.kind === ts.SyntaxKind.ImportKeyword) throw new Error("Browser-local executable imports must be static.");
      ts.forEachChild(node, fixedClosure);
    }
    fixedClosure(syntax);
  }
  const [output] = Object.values(asset.metafile.outputs);
  if (asset.outputFiles.length !== 1 || output.imports.length || Object.values(asset.metafile.outputs).length !== 1) {
    throw new Error("Hosted bootstrap must be a self-contained browser module.");
  }
  if (Object.keys(asset.metafile.inputs).some(path => /(?:node:|api\/livehost\/node|node_modules\/ws\/)/.test(path))) {
    throw new Error("Server dependencies entered the hosted browser asset.");
  }
  // This file is independently served without its npm package's notice files.
  for (const [path, input] of Object.entries(output.inputs)) {
    const library = path.startsWith("dist/") && !path.includes("/node_modules/");
    const application = configured && (path === "browser-local-linked.js"
      || [...applicationDirectories].some(directory => pathInside(directory, resolve(libraryRoot, path))));
    if (input.bytesInOutput > 0 && !library && !application) {
      throw new Error(`Review redistribution notices before including ${path} in the hosted browser asset.`);
    }
  }
  if (Object.entries(output.inputs).some(([path, input]) => input.bytesInOutput > 0
    && /livemap\.document\.(?:composition|authoring|iterator)\.js$/.test(path))) {
    throw new Error("Document composition entered the hosted receiving asset.");
  }
  if (Object.entries(output.inputs).some(([path, input]) => input.bytesInOutput > 0
    && /\/api\/mirror\//.test(path))) {
    throw new Error("Projected Document realization entered the hosted receiving asset.");
  }
  if ((ordinary || closed) && Object.entries(output.inputs).some(([path, input]) => input.bytesInOutput > 0
    && /\/(?:livetree\/livetree|livetree\/lifecycle\/document-bound-edits|echo\/echo\.governed|livemap\/livemap\.collection-command)\.js$/.test(path))) {
    throw new Error("An editable public facade entered the ordinary hosted receiving asset.");
  }
  const authoring = Object.entries(output.inputs).find(([path, input]) => input.bytesInOutput > 0
    && /\/(?:schema\/hson-schema|livemap\/livemap\.queries)\.js$/.test(path));
  if ((ordinary || closed) && authoring !== undefined) {
    throw new Error(`Nominal Schema or maintained Query authoring entered the ordinary hosted receiving asset: ${authoring[0]}.`);
  }
  if ((ordinary || closed) && Object.entries(output.inputs).some(([path, input]) => input.bytesInOutput > 0
    && /\/internal\/authored-event-selectors\.js$/.test(path))) {
    throw new Error("Event source vocabulary entered a private receiving asset.");
  }
  if (closed && Object.entries(output.inputs).some(([path, input]) => input.bytesInOutput > 0
    && /\/(?:tokenize-hson|assemble-hson-tokens)\.js$/.test(path))) {
    throw new Error("Source parsing entered the closed receiving asset.");
  }
  if (closed && Object.entries(output.inputs).some(([path, input]) => input.bytesInOutput > 0
    && /\/(?:schema-terms|canonical-schema\/verify)\.js$/.test(path))) {
    throw new Error("Generic Schema program qualification entered the deployment image asset.");
  }
  return asset;
}
