import { locus_publication_byte_limit_internal } from "../../locus/locus.transport.internal.js";
import { qualify_closed_deployment_pins } from "../../locus/closed/deployment-pins.js";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { application_hosting } from "../../../internal/application-admission.js";
import type { LiveHostApplication, LiveHostApplicationContext, LiveHostPrincipal, LiveHostRequestRoute } from "../../../types/livehost.types.js";
import type { Locus, LocusSession } from "../../../types/locus.types.js";
import { make_session_credential_issuer } from "../../../internal/session-credential.js";
import { LocusProjectionUnavailableError } from "../../locus/locus.projection.js";
import { ordinary_route_selection } from "../livehost.document-selection.js";
import { ordinary_hosted_locus } from "../../../internal/ordinary-hosted-locus.js";
import { ignition_path } from "../../continuation/hosted-ignition.js";
import { bind_locus_http_internal, bind_selected_locus_http_internal } from "../../locus/locus.http.js";
import { direct_ordinary_authority, ordinary_document_route, ordinary_route_access } from "../livehost.facade.js";
import { ordinary_connection, ordinary_credential_context, type OrdinaryDocumentMount } from "../livehost.document-delivery.js";

const hash = (value: string | Uint8Array): string => createHash("sha256").update(value).digest("hex");

function installed_bootstrap(profile = "ordinary") {
  const publicBootstrap = new URL(import.meta.resolve("hson-live/hosted-document/bootstrap"));
  const bytes = readFileSync(new URL("./hosted-document-" + profile + ".js", publicBootstrap));
  return { bytes, filename: "bootstrap-" + hash(bytes) + ".js" };
}

type AuthorizePage = (url: URL, route: LiveHostRequestRoute, refresh: boolean) => Promise<boolean>;
type InternalRoute = Readonly<{
  method: string;
  page: LiveHostRequestRoute;
  matches(path: string): boolean;
  handle(request: Request, context: LiveHostApplicationContext, authorizePage: AuthorizePage): Promise<Response>;
}>;
type HostedLocus = Pick<Locus, "session">;

export function create_node_document_host(application: LiveHostApplication, authored: readonly LiveHostRequestRoute[],
  diagnose?: (route: string, code: string, message: string) => void) {
  const lifetime = new AbortController();
  const ownership = application_hosting(application);
  const admission = ownership?.signal;
  const signal = admission === undefined ? lifetime.signal : AbortSignal.any([admission, lifetime.signal]);
  const mounts = new Map<LiveHostRequestRoute, OrdinaryDocumentMount>();
  const routes: InternalRoute[] = [];
  const reserved = new Set<string>();
  const releaseBindings: (() => void)[] = [];
  let sessions: Set<LocusSession> | undefined;
  let releaseAfterDrain: (() => void) | undefined;
  let fixed: HostedLocus | undefined = ownership?.soleLocus();
  let asset: ReturnType<typeof installed_bootstrap> | undefined;
  let closedAsset: ReturnType<typeof installed_bootstrap> | undefined;
  let compatibilityAsset: ReturnType<typeof installed_bootstrap> | undefined;
  let closedPins: ReturnType<typeof qualify_closed_deployment_pins> | undefined;

  function closedDeployment(prefix: string, locus: HostedLocus) {
    if (process.env.HSON_P14_M7_CANDIDATE !== "1") return undefined;
    closedAsset ??= installed_bootstrap("closed");
    compatibilityAsset ??= installed_bootstrap("compatibility");
    if (closedPins === undefined) {
      const bootstrap = new URL(import.meta.resolve("hson-live/hosted-document/bootstrap"));
      const manifest = JSON.parse(readFileSync(new URL("./hosted-document-closed-pins.json", bootstrap), "utf8"));
      if (manifest?.asset !== hash(closedAsset.bytes)) throw new Error("Closed deployment manifest and asset differ.");
      closedPins = qualify_closed_deployment_pins(manifest.pins);
    }
    return { module: prefix + closedAsset.filename, compatibility: prefix + compatibilityAsset.filename, pins: closedPins,
      liveRecordLimit: locus_publication_byte_limit_internal(locus) };
  }

  function qualify(locus: HostedLocus): void {
    signal.throwIfAborted();
    if (fixed !== undefined && fixed !== locus) throw new Error("Document belongs to another Application authority.");
  }

  for (const page of authored) {
    if (!ordinary_document_route(page)) continue;
    const select = ordinary_route_selection(application, page);
    const direct = direct_ordinary_authority(page);
    if (direct !== undefined) {
      qualify(direct);
      fixed = direct;
    }
    const routeLabel = page.method.toUpperCase() + " " + page.path;
    const namespace = "_hson/" + hash(JSON.stringify([application.name, page.method.toUpperCase(), page.path])) + "/";
    // Ignition accepts a bounded, unambiguous same-origin path. Retain every
    // representable directory in the mount, including on otherwise unusual page URLs.
    let directory = "/";
    for (const part of page.path.split("/").slice(1, -1)) {
      const candidate = directory + part + "/";
      try { ignition_path(candidate + namespace + "bootstrap-" + "0".repeat(64) + ".js"); }
      catch { break; }
      directory = candidate;
    }
    const prefix = directory + namespace;
    const endpoint = prefix + "session";
    const deliveryScope = Object.freeze({});
    const issuer = select === undefined ? undefined : make_session_credential_issuer();
    const issued = new Map<string, Readonly<{
      locus: HostedLocus; current?: () => boolean; url: string; principal: LiveHostPrincipal;
    }>>();
    const credentialScope = (url: URL, principal: LiveHostPrincipal) =>
      JSON.stringify([principal.id, ordinary_credential_context(url, principal)]);
    const access = ordinary_route_access(page);
    if (select !== undefined && access === undefined) throw new TypeError("Dynamic Document delivery requires an ordinary access policy.");
    let binding: ReturnType<typeof bind_locus_http_internal> | undefined;
    reserved.add(prefix);
    function prepare(locus: HostedLocus, issuerCurrent?: () => boolean) {
      function assertIssuer(): void {
        if (select === undefined) qualify(locus);
        else if (signal.aborted || issuerCurrent?.() !== true) throw new LocusProjectionUnavailableError();
      }
      assertIssuer();
      return {
        endpoint, deliveryScope,
        ...(issuer === undefined ? {} : { issueCredential: (url: URL, principal: LiveHostPrincipal) =>
          issuer.issue(credentialScope(url, principal)) }),
        get module() {
          asset ??= installed_bootstrap();
          return prefix + asset.filename;
        },
        get closed() { return closedDeployment(prefix, locus); },
        register(session: LocusSession, onTermination: (cleanup: () => void) => void, url: string, principal: LiveHostPrincipal) {
          assertIssuer();
          const credential = session.credential;
          if (credential === undefined) throw new Error("Ordinary Session requires a credential.");
          if (binding === undefined) {
            binding = select === undefined ? bind_locus_http_internal(locus, endpoint, deliveryScope, signal)
              : bind_selected_locus_http_internal(token => {
                const record = issued.get(token);
                return record?.current?.() === true ? record.locus : undefined;
              }, endpoint, deliveryScope, signal);
            releaseBindings.push(() => {
              const owned = binding;
              binding = undefined;
              owned?.dispose();
            });
          }
          releaseAfterDrain ??= ownership?.afterDrain(close);
          if (select === undefined) fixed = locus;
          if (issued.has(credential)) throw new Error("Ordinary Session credential already registered.");
          onTermination(() => {
            issued.delete(credential);
            sessions?.delete(session);
            if (sessions?.size === 0) sessions = undefined;
          });
          (sessions ??= new Set()).add(session);
          issued.set(credential, { locus, current: issuerCurrent, url, principal });
        },
      };
    }
    let reported: Set<string> | undefined;
    function onLocalActionOmitted(document: string, action: string): void {
      if (diagnose === undefined) return;
      const seen = reported ??= new Set();
      if (seen.size > 64) return;
      const label = (name: string) => JSON.stringify(name.length <= 160 ? name : name.slice(0, 160) + "…");
      let message = "Ordinary delivery of Document " + label(document) + " omitted the listener for local Action " + label(action)
        + ". Application-defined local Actions require explicit browser continuation.";
      if (seen.has(message)) return;
      if (seen.size === 64) message = "Further local Action omission diagnostics for this route are suppressed.";
      seen.add(message);
      // An application logger may reenter the authority. Report outside graph capture and publication.
      queueMicrotask(() => diagnose(routeLabel, "LIVEHOST_LOCAL_ACTION_OMITTED", message));
    }
    let omittedEvents = false;
    function onEventOmitted(): void {
      if (diagnose === undefined || omittedEvents) return;
      omittedEvents = true;
      queueMicrotask(() => diagnose(routeLabel, "LIVEHOST_EVENT_DISCLOSURE_OMITTED",
        "Ordinary delivery omitted an eligible Event. Check recipient Event disclosure and the operand-free Event contract."));
    }
    mounts.set(page, { signal, applicationIdentity: admission ?? application, prepare, select,
      access, onLocalActionOmitted, onEventOmitted });
    routes.push({
      page, method:"GET",matches:path=>[asset, closedAsset, compatibilityAsset].some(candidate=>candidate!==undefined&&path===prefix+candidate.filename),
      async handle(request) {
        const matched=[asset, closedAsset, compatibilityAsset].find(candidate=>candidate!==undefined&&new URL(request.url).pathname===prefix+candidate.filename);
        if(signal.aborted||matched===undefined)return new Response(null,{status:404});
        return new Response(matched.bytes,{headers:{
          "content-type": "text/javascript; charset=utf-8", "cache-control": "public, max-age=31536000, immutable",
          "x-content-type-options": "nosniff",
        } });
      },
    }, {
      page, method: "POST", matches: path => path === endpoint || path === endpoint + "/sync",
      async handle(request, context, authorizePage) {
        if (binding === undefined || signal.aborted) return new Response(null, { status: 403 });
        const connection = ordinary_connection(context);
        const url = new URL(request.url);
        const proof = ordinary_credential_context(url, context.principal);
        const scope = credentialScope(url, context.principal);
        const gone = (credential: string) => issuer === undefined
          ? fixed !== undefined && ordinary_hosted_locus(fixed).credentialGone(credential, connection, deliveryScope, proof)
          : !issued.has(credential) && issuer.issued(credential, scope);
        return binding.handle(request, connection, async (credential, refresh) => {
          const record = issued.get(credential);
          if (record === undefined) return gone(credential) ? "gone" : false;
          if (record.principal.id !== context.principal.id || record.principal.anonymous !== context.principal.anonymous
            || new URL(record.url).origin !== url.origin || record.current?.() === false) return false;
          if (!await authorizePage(new URL(record.url), page, refresh) || signal.aborted) return false;
          if (issued.get(credential) === record) return record.current?.() !== false;
          return gone(credential) ? "gone" : false;
        }, gone);
      },
    });
  }
  let closed = false;
  function close() {
    if (closed) return;
    closed = true;
    lifetime.abort();
    releaseAfterDrain?.();
    releaseAfterDrain = undefined;
    const failures: unknown[] = [];
    function releaseSafely(release: () => unknown): void {
      try { release(); } catch (cause) { failures.push(cause); }
    }
    if (sessions !== undefined) {
      for (const session of sessions) releaseSafely(session.revoke);
      sessions = undefined;
    }
    for (const release of releaseBindings.splice(0)) releaseSafely(release);
    asset = undefined;
    closedAsset = undefined;
    compatibilityAsset = undefined;
    closedPins = undefined;
    fixed = undefined;
    if (failures.length === 1) throw failures[0];
    if (failures.length > 1) throw new AggregateError(failures, "Hosted Document cleanup failed.");
  }
  return { mounts, routes, reserved, stopAdmission: () => lifetime.abort(), dispose: close };
}
