import { readFile, realpath } from "node:fs/promises";
import { isAbsolute, relative, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { application_hosting } from "../dist/internal/application-admission.js";
import { direct_ordinary_document, ordinary_route_access } from "../dist/api/livehost/livehost.facade.js";
import { hosted_release_approval } from "../dist/api/livehost/node/livehost.node-hosted-approval.js";
import { hosted_digest, load_installed_hosted_generation } from "../dist/api/livehost/node/livehost.node-hosted-generation.js";
import { locus_map_internal } from "../dist/internal/governor-maps.js";
import { internal_livemap_aggregate_authority } from "../dist/api/livemap/livemap.internal.js";
import { projected_value_from_hson_node } from "../dist/core/projected-value-graph.js";
import { interaction_descriptors_from_root } from "../dist/internal/interaction-partitions.js";
import { fromEventCarrier, isBrowserInformationEvent } from "../dist/api/livemap/closed/events-core.js";
import { browserLocalBinding, iteratorBrowserBinding, matchBrowserLocal } from "../dist/api/livemap/closed/browser-local-binding.js";
import { browserLocalPlan } from "../dist/internal/browser-local-plan.js";
import { emitBrowserQueryData } from "../dist/internal/browser-query-plan.js";
import { compileBrowserQueries, captureBrowserQueryInputs, reviewIteratorQuery, iteratorQueryPlacements } from "../dist/api/locus/closed/compile-browser-queries.js";

// An unregistered structural Application remains admissible. Recognize the
// facade's own methods for a diagnostic without evaluating optional getters.
function has_application_facade(application) {
  try {
    return ["GET", "bind", "add"].every(name => typeof Object.getOwnPropertyDescriptor(application, name)?.value === "function");
  } catch {
    return false;
  }
}

export async function provision_local_app_browser_actions(options, applicationEntry, workspace) {
  if (options.host !== "127.0.0.1" || options.deployment?.mode === "production" || hosted_release_approval.has(options)) {
    throw new Error("Local App browser linking requires loopback development hosting.");
  }

  const routes = [];
  for (const application of options.applications) {
    const owner = application_hosting(application);
    if (owner === undefined) {
      if (has_application_facade(application)) {
        console.warn(`[HSON_LOCAL_APP_RUNTIME_IDENTITY] ${application.name} at ${applicationEntry}: the host cannot find this application's HSON runtime registration. With linked Vite SSR, set ssr.external: ["hson-live"] and verify the application and host resolve the same physical hson-live package. Rebuild and restart Local App.`);
      }
      continue;
    }
    const handlers = owner.localActions();
    for (const route of owner.requests() ?? []) {
      if (route.method.toUpperCase() !== "GET" || ordinary_route_access(route) !== undefined) continue;
      const document = direct_ordinary_document(route);
      const locus = document?.authority?.();
      if (!locus) continue;
      const aggregate = internal_livemap_aggregate_authority(locus_map_internal(locus));
      const system = projected_value_from_hson_node(aggregate.systemRoot(aggregate.interactionSystem()));
      const events = interaction_descriptors_from_root(system).map(fromEventCarrier)
        .filter(event => event.kind === "browser" && event.subject.library === document.name && !isBrowserInformationEvent(event));
      const coordinates = aggregate.maintainedCoordinates(document.name)?.textProofs;
      const needsLayout = coordinates?.some(recipe => recipe.attribute !== undefined || recipe.presentation !== undefined) === true;
      const query = compileBrowserQueries(aggregate, document.name, owner.localQuerySignature, coordinates, needsLayout ? {} : undefined);
      if (query !== undefined) captureBrowserQueryInputs(aggregate, query);
      if (query !== undefined || handlers.size && events.length) routes.push({ application, route, document, aggregate, handlers, events, query });
    }
  }
  if (!routes.length) return;

  const origin = await realpath(applicationEntry);
  const needed = new Set();
  function location({ application, route, document }) {
    return `${application.name} GET ${route.path} (Document ${document.name}, entry ${origin})`;
  }
  for (const demand of routes) {
    const {handlers, events, query} = demand;
    demand.keys = new Set([...events.map(event => event.key), ...query?.sites.map(site => site.name) ?? [],
      ...query?.parts?.[0].map(site => site.name) ?? []]);
    const missing = [...demand.keys].filter(key => !handlers.has(key));
    if (missing.length) throw new Error(`[HSON_LOCAL_APP_REGISTRATION] ${location(demand)}: unresolved local Action ${missing.map(key => JSON.stringify(key)).join(", ")}. Register each demanded key as a local Action on this application.`);
    for (const key of demand.keys) needed.add(handlers.get(key));
  }
  const { found: exports, searched } = needed.size === 0 ? { found: new Map(), searched: 0 }
    : await imported_handlers(origin, await realpath(workspace), needed, options.signal);
  for (const demand of routes) {
    const missing = [...demand.keys].filter(key => !exports.has(demand.handlers.get(key)));
    if (missing.length) throw new Error(`[HSON_LOCAL_APP_HANDLER_ORIGIN] ${location(demand)}: no eligible emitted origin for ${missing.map(key => JSON.stringify(key)).join(", ")} after checking ${searched} reachable modules besides the application entry. Export the registered function by name from a browser-compatible .js or .mjs module reached through a static relative import or re-export. Use a separate build entry or preserve modules, then rebuild and restart Local App.`);
  }
  const id = hosted_digest(await readFile(origin));
  const installed = load_installed_hosted_generation();
  const { build_hosted_bootstrap } = await import("./hosted-bootstrap-build.mjs");
  const approvals = new Map();
  for (const {application, route, document, aggregate, handlers, events, query: compiled} of routes) {
    options.signal?.throwIfAborted();
    // Automatic continuity review belongs to a single ordinary route.
    const singleRoute = !routes.some(candidate => candidate.route !== route && candidate.aggregate === aggregate
      && candidate.document.name === document.name);
    const query = compiled !== undefined && singleRoute ? reviewIteratorQuery(aggregate, document.name, compiled, events) : compiled;
    const initial = query?.events[0]?.subject === undefined ? undefined : iteratorQueryPlacements(aggregate, document.name, query);
    const definitions = new Map();
    const modules = new Map();
    function definition(name) {
      const existing = definitions.get(name);
      if (existing !== undefined) return existing;
      const bindings = new Set();
      const source = exports.get(handlers.get(name));
      if (!source) throw new Error(`Missing linked origin for local Action "${name}".`);
      definitions.set(name, bindings);
      modules.set(name, source);
      return bindings;
    }
    for (const event of events) {
      const binding = initial === undefined ? browserLocalBinding(event) : iteratorBrowserBinding(query, event, initial);
      if (binding === undefined) throw new Error("Missing authored browser Event recipe for " + event.key);
      definition(event.key).add(binding);
    }
    for (const site of query?.sites ?? []) definition(site.name);
    for (const site of query?.parts?.[0] ?? []) definition(site.name);
    const {localQuerySignature} = application_hosting(application);
    const signatures = new Map([...definitions.keys()].map(name => [name, localQuerySignature(name)]));
    // A linked typed Action can serve a Part admitted after startup on this fixed scalar route.
    const partExecution = query?.parts !== undefined || (initial === undefined
      && [...signatures.values()].some(signature => signature !== undefined));
    const linkedQuery = partExecution
      ? {...(query ?? {inputs: [], events: [], sites: []}),
        outputs: query?.outputs.filter(({fragments}) => !fragments.some(fragment => fragment !== null
          && typeof fragment !== "string" && "fallback" in fragment)) ?? [],
        parts: [[], []]}
      : query;
    const plan = browserLocalPlan({
      abi: 2, receiver: installed.id, application: id, route: route.path, document: document.name,
      maintained: [[], [[[], ["literal", "null"], null]], [], [], false, []],
      ...(linkedQuery === undefined ? {} : {query: linkedQuery}),
      definitions: [...definitions].map(([name, bindings]) => {
        const signature = bindings.size || partExecution ? signatures.get(name) : undefined;
        return { name, version: "v1", capabilities: [], reads: [], bindings: [...bindings],
          ...(signature === undefined ? {} : { signature }) };
      }),
    });
    const unsupported = events.find(event => !matchBrowserLocal(plan, event, initial));
    if (unsupported) throw new Error(`${application.name} GET ${route.path}: unsupported local Event for "${unsupported.key}".`);
    const body = linkedQuery === undefined ? JSON.stringify(plan) : emitBrowserQueryData(plan);
    const {outputFiles: [{contents}]} = await build_hosted_bootstrap("browser-local", {plan: body, exports: modules});
    const asset = hosted_digest(contents);
    const approval = { path: route.path, document: document.name, events: "authorized", evidence: null,
      development: true, execution: {plan: hosted_digest(body), asset},
      browserLocal: {plan, receiver: {filename: `bootstrap-${asset}.js`, bytes: contents}} };
    const entries = approvals.get(application) ?? [];
    entries.push(approval);
    approvals.set(application, entries);
  }
  options.signal?.throwIfAborted();
  hosted_release_approval.set(options, { installed, id, approvals });
}

// Follow emitted, relative ESM imports and re-exports. Identity ties the
// already loaded handler to the exact export the browser build will import.
async function imported_handlers(entry, workspace, needed, signal) {
  const {default: ts} = await import("typescript");
  const found = new Map();
  const seen = new Set([entry]);
  const pending = [entry];
  let searched = 0;
  for (const source of pending) {
    signal?.throwIfAborted();
    if (source !== entry) {
      searched++;
      const namespace = await import(pathToFileURL(source).href);
      for (const [name, value] of Object.entries(namespace)) {
        if (name !== "default" && needed.has(value) && !found.has(value)) found.set(value, {entry: source, name});
      }
      if (found.size === needed.size) break;
    }
    const syntax = ts.createSourceFile(source, await readFile(source, "utf8"),
      ts.ScriptTarget.ESNext, false, ts.ScriptKind.JS);
    for (const statement of syntax.statements) {
      if (!ts.isImportDeclaration(statement) && !ts.isExportDeclaration(statement)) continue;
      const specifier = statement.moduleSpecifier;
      if (!specifier || !ts.isStringLiteral(specifier) || !/^\.\.?\//u.test(specifier.text)) continue;
      const url = new URL(specifier.text, pathToFileURL(source));
      if (url.search || url.hash || !/\.m?js$/u.test(url.pathname)) continue;
      const candidate = await realpath(fileURLToPath(url));
      const path = relative(workspace, candidate);
      if (path === ".." || path.startsWith(".." + sep) || isAbsolute(path)
        || path.split(sep).includes("node_modules") || seen.has(candidate)) continue;
      seen.add(candidate);
      pending.push(candidate);
    }
  }
  return { found, searched };
}
