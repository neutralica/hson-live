import { validate_event_extraction_envelope } from "../../../internal/event-extraction-capability.js";
// Deployment-only entry. This module is outside the public package exports.
import ts from "typescript";
import { randomUUID } from "node:crypto";
import { readFile, realpath } from "node:fs/promises";
import { basename, dirname, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { hosted_digest, is_hosted_digest, load_installed_hosted_generation } from "./livehost.node-hosted-generation.js";
import { direct_ordinary_document, ordinary_route_access } from "../livehost.facade.js";
import { ordinary_route_selection } from "../livehost.document-selection.js";
import { application_hosting } from "../../../internal/application-admission.js";
import type { LiveHostApplication } from "../../../types/livehost.types.js";
import { start_node_application_host, type NodeApplicationHostOptions } from "./livehost.node-application-host.js";
import type { NodeApplicationSecurity } from "./livehost.node-policy.js";
import { browserLocalPlan } from "../../../internal/browser-local-plan.js";
import { hosted_release_approval, type HostedRouteApproval, type InstalledRouteApproval } from "./livehost.node-hosted-approval.js";

type ReleaseApplication = Readonly<{ entry: string; digest: string; name: string; routes: readonly HostedRouteApproval[] }>;
type Release = Readonly<{ format: 1; receiver: string; applications: readonly ReleaseApplication[] }>;

function object(value: unknown): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) throw new TypeError("Invalid hosted release record.");
  return value as Record<string, unknown>;
}
function label(value: unknown, limit = 2048): string {
  if (typeof value !== "string" || value.length === 0 || value.length > limit || /[\u0000-\u001f\u007f]/u.test(value)) {
    throw new TypeError("Invalid hosted release label.");
  }
  return value;
}
function ordered<T>(values: T[], key: (value: T) => string): readonly T[] {
  values.sort((a, b) => key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0);
  if (values.some((value, index) => index > 0 && key(values[index - 1]!) === key(value))) {
    throw new TypeError("Duplicate hosted release entry.");
  }
  return values;
}
function list(value: unknown): readonly unknown[] {
  if (!Array.isArray(value) || value.length > 1024) throw new TypeError("Invalid hosted release list.");
  return value;
}

function application(input: unknown): ReleaseApplication {
  const { entry, digest, name, routes, ...extra } = object(input);
  if (Object.keys(extra).length !== 0 || typeof entry !== "string" || !/^[a-zA-Z0-9_-][a-zA-Z0-9_.-]*\.mjs$/u.test(entry)
    || !is_hosted_digest(digest)) throw new TypeError("Invalid hosted release application identity.");
  return { entry, digest, name: label(name), routes: ordered(list(routes).map(route => {
    const { path, document, events, evidence, execution, extraction, ...extra } = object(route);
    if (Object.keys(extra).length !== 0 || typeof path !== "string" || !path.startsWith("/")
      || (events !== "withheld" && events !== "authorized")
      || (!is_hosted_digest(evidence) && !(evidence === null && events === "withheld"))) {
      throw new TypeError("Invalid hosted release route approval.");
    }
    if (extraction !== undefined) {
      const { capabilities, asset, ...other } = object(extraction);
      if (execution !== undefined || events !== "authorized" || evidence === null || Object.keys(other).length !== 0
        || !is_hosted_digest(asset)) throw new TypeError("Invalid hosted Event extraction approval.");
      return { path: label(path), document: label(document), events, evidence,
        extraction: { capabilities: validate_event_extraction_envelope(capabilities), asset } };
    }
    if (execution !== undefined) {
      const { plan, asset, ...other } = object(execution);
      if (events !== "authorized" || evidence === null || Object.keys(other).length !== 0
        || !is_hosted_digest(plan) || !is_hosted_digest(asset)) throw new TypeError("Invalid hosted browser-local approval.");
      return { path: label(path), document: label(document), events, evidence, execution: { plan, asset } };
    }
    return { path: label(path), document: label(document), events, evidence };
  }), route => route.path) };
}

/** Serialize an operator-reviewed release plan. Evidence and application digests identify reviewed release inputs. */
export function encode_hosted_release(receiver: string, applications: unknown): string {
  if (!is_hosted_digest(receiver)) throw new TypeError("Invalid release receiver identity.");
  const release: Release = { format: 1, receiver, applications: ordered(list(applications).map(application), item => item.name) };
  return JSON.stringify(release) + "\n";
}

function check_evidence(source: Buffer, receiver: string, item: ReleaseApplication, route: HostedRouteApproval): void {
  const evidence = object(JSON.parse(source.toString("utf8")));
  const steady = evidence.ordinaryCpuMsPerSecond;
  const economical = evidence.economicalCpuMsPerSecond;
  const reserve = evidence.cpuBudgetMsPerSecond;
  if (hosted_digest(source) !== route.evidence || evidence.format !== 1 || evidence.receiver !== receiver
    || evidence.application !== item.digest || evidence.path !== route.path || evidence.document !== route.document
    || evidence.events !== route.events || JSON.stringify(evidence.execution) !== JSON.stringify(route.execution)
    || JSON.stringify(evidence.extraction) !== JSON.stringify(route.extraction)
    || typeof steady !== "number" || !Number.isFinite(steady) || steady <= 0
    || typeof economical !== "number" || !Number.isFinite(economical) || economical <= 0
    || typeof reserve !== "number" || !Number.isFinite(reserve) || economical > Math.min(steady, reserve)) {
    throw new Error("Hosted route evidence does not qualify the immutable release and CPU budget.");
  }
}

const consumedEntries = new Set<string>();

function check_entry_imports(entry: string, bytes: Buffer): void {
  const tree = ts.createSourceFile(entry, bytes.toString("utf8"), ts.ScriptTarget.ESNext, false, ts.ScriptKind.JS);
  function visit(node: ts.Node): void {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
      const specifier = node.moduleSpecifier;
      if (specifier !== undefined && (!ts.isStringLiteral(specifier)
        || !/^(?:hson-live(?:\/[a-zA-Z0-9_/-]+)?|node:[a-zA-Z0-9_./-]+)$/u.test(specifier.text))) {
        throw new Error("Hosted release entry must bundle application dependencies.");
      }
    }
    if (node.kind === ts.SyntaxKind.ImportKeyword || ts.isImportEqualsDeclaration(node)) {
      throw new Error("Hosted release entry requires a fixed module dependency set.");
    }
    ts.forEachChild(node, visit);
  }
  visit(tree);
}

export async function start_node_hosted_release(
  path: string, reviewed: string, host: Omit<NodeApplicationHostOptions, "applications" | "security">,
) {
  const absolute = await realpath(path);
  const source = await readFile(absolute, "utf8");
  if (!is_hosted_digest(reviewed) || hosted_digest(source) !== reviewed) throw new Error("Hosted release differs from its reviewed identity.");
  const installed = load_installed_hosted_generation();
  const record = object(JSON.parse(source));
  if (record.receiver !== installed.id || source !== encode_hosted_release(installed.id, record.applications)) {
    throw new Error("Hosted release does not match the installed receiver generation.");
  }
  const release: Release = JSON.parse(source);
  const directory = dirname(absolute);
  const entries = await Promise.all(release.applications.map(async item => {
    const entry = await realpath(resolve(directory, item.entry));
    const bytes = await readFile(entry);
    if (dirname(entry) !== directory || basename(entry) !== item.entry || hosted_digest(bytes) !== item.digest) {
      throw new Error("Hosted application entry differs from its reviewed release.");
    }
    const routes = await Promise.all(item.routes.map(async (route): Promise<InstalledRouteApproval> => {
      if (route.evidence === null) return route;
      if (installed.economical === undefined) throw new Error("Hosted release requires an economical receiver.");
      const evidence = await readFile(resolve(directory, route.evidence + ".json"));
      check_evidence(evidence, installed.id, item, route);
      if (route.extraction !== undefined) {
        const filename = "bootstrap-" + route.extraction.asset + ".js";
        const bytes = await readFile(resolve(directory, filename));
        const identity = hosted_digest(JSON.stringify(route.extraction.capabilities));
        if (hosted_digest(bytes) !== route.extraction.asset
          || !bytes.toString("utf8").endsWith("// hson-event-extraction:" + identity + "\n")) {
          throw new Error("Event extraction asset differs from its approved capability envelope.");
        }
        return { ...route, extractionReceiver: {filename, bytes} };
      }
      if (route.execution === undefined) return route;
      const { plan: planId, asset: assetId } = route.execution;
      const filename = "bootstrap-" + assetId + ".js";
      const [planBytes, linked] = await Promise.all([
        readFile(resolve(directory, planId + ".json")), readFile(resolve(directory, filename)),
      ]);
      if (hosted_digest(planBytes) !== planId || hosted_digest(linked) !== assetId
        || !linked.toString("utf8").endsWith("// hson-browser-local-plan:" + planId + "\n")) {
        throw new Error("Browser-local plan or executable differs from its reviewed identity.");
      }
      const plan = browserLocalPlan(JSON.parse(planBytes.toString("utf8")));
      if (plan.receiver !== installed.id || plan.application !== item.digest || plan.route !== route.path || plan.document !== route.document) {
        throw new Error("Browser-local plan does not qualify the reviewed route.");
      }
      return { ...route, browserLocal: { plan, receiver: {filename, bytes: linked} } };
    }));
    check_entry_imports(entry, bytes);
    return { item, entry, routes };
  }));
  const entryPaths = new Set(entries.map(({ entry }) => entry));
  if (entryPaths.size !== entries.length || [...entryPaths].some(entry => consumedEntries.has(entry))) {
    throw new Error("Hosted release requires fresh application modules in this process.");
  }
  for (const entry of entryPaths) consumedEntries.add(entry);

  const loaderIdentity = randomUUID();
  const applications: LiveHostApplication[] = [];
  const security = new Map<string, NodeApplicationSecurity>();
  const approvals = new Map<LiveHostApplication, readonly InstalledRouteApproval[]>();
  try {
    for (const { item, entry, routes } of entries) {
      const url = pathToFileURL(entry);
      url.searchParams.set("hostedRelease", loaderIdentity);
      const module = await import(url.href);
      const app: LiveHostApplication = module.application;
      const ownership = app && application_hosting(app);
      if (ownership === undefined) throw new Error("Hosted release requires a genuine Application.");
      applications.push(app);
      if (app.name !== item.name) throw new Error("Hosted release application identity differs.");
      const policy: NodeApplicationSecurity | undefined = module.security;
      if (policy === undefined || typeof policy.origin !== "function" || typeof policy.authenticate !== "function"
        || typeof policy.authorize !== "function") throw new Error("Hosted release requires security from its reviewed application module.");
      security.set(app.name, policy);
      const authored = ownership.requests() ?? [];
      for (const approved of item.routes) {
        const route = authored.find(candidate => candidate.method.toUpperCase() === "GET" && candidate.path === approved.path);
        if (route === undefined || direct_ordinary_document(route)?.name !== approved.document
          || ordinary_route_access(route) !== undefined || ordinary_route_selection(app, route) !== undefined) {
          throw new Error("Hosted release route is absent or ineligible.");
        }
      }
      approvals.set(app, routes);
    }
    const options: NodeApplicationHostOptions = { ...host, applications, security };
    hosted_release_approval.set(options, { installed, id: hosted_digest(source), approvals });
    return await start_node_application_host(options);
  } catch (cause) {
    // Application disposal is idempotent after host custody has passed.
    await Promise.allSettled(applications.map(app => app.dispose()));
    throw cause;
  }
}
