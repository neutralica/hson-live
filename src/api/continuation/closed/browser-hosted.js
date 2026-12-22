import { EventExtractionCapabilityError } from "../../../internal/event-extraction-capability.js";
import { HOSTED_IGNITION_ATTRIBUTE } from "../../../internal/hosted-ignition-attribute.js";
import { decodeCompatibilityValue } from "./compatibility-decoder.js";
import { DEFAULT_HOSTED_HTTP_REQUEST_MS, HOSTED_RECOVERY_DELAYS_MS } from "../../livemap/livemap.hosted-limits.internal.js";
import { nativeOwner } from "../../livetree/closed/browser-native.js";
import { eventOwner } from "../../livetree/closed/browser-events.js";
import { createDocumentMetrics } from "../../livemap/closed/semantic-document.js";
import { document_concealment } from "../../../internal/browser-realization/document-concealment.js";
import { create_echo_http_transport_internal } from "../../echo/echo.http.internal.js";
import { create_echo_endpoint_internal } from "../../echo/echo.endpoint.js";
import { suspend_echo_transport_internal } from "../../echo/echo.transport-owner.internal.js";
import { decode_hson_data_internal } from "../../data/hson-data.js";
import { createClosedRecovery, closedIgnition, decodeClosedRecord } from "../../echo/closed/closed-recovery.js";
/* browser-local:start */import { standingRecoveryFingerprint } from "../../livemap/closed/closed-grant.js";
/* browser-local:end */

const settlementDelays = [1_000, 3_000, 10_000, 30_000];

function check(ok, reason) { if (!ok) throw new Error(reason); }
function localPath(value) {
  return typeof value === "string" && value.length <= 2048
    && /^\/(?:[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)*\/)*[A-Za-z0-9_-]*(?:\.[A-Za-z0-9_-]+)*$/.test(value);
}

/* browser-local:start */import { echo_action_started_waiting } from "../../echo/echo.endpoint.js";
/* browser-local:end */
export function bootstrap(mode, moduleUrl, admit/* browser-local:start */, provision/* browser-local:end */) {
  const m = { ...createDocumentMetrics(), nativeQualifications: 0, nativeVerificationPasses: 0, nativePlanningPasses: 0, nativeReusedModels: 0,
    nativeApplicationVisits: 0, nativeResourceReconciliations: 0, nativePlacements: 0, nativeAllocations: 0,
    nativeAttributeWrites: 0, nativeCharacterWrites: 0, listenerAdds: 0, listenerRemoves: 0, cuts: 0, updates: 0,
    nativeMs: 0, semanticMs: 0, admittedPeers: 0, registeredEvents: 0, scopeIds: 0, ledgerIds: 0 };
  // Only the opt-in qualification asset exposes the instrumentation.
  const status = globalThis.__p14 = { phase: "starting", acceptedRev: null, realizedRev: null, settlements: [], errors: [], metrics: m };
/* browser-local:start */  if (provision !== undefined) Object.defineProperty(status, "metrics", {get: () => ({...m})});
/* browser-local:end */  const report = cause => {
    try {
      status.errors.push(String(cause?.cause?.message ?? cause?.message ?? cause));
      if (status.errors.length > 12) status.errors.shift();
    } catch { /* Diagnostics cannot interrupt withdrawal. */ }
  };
  const native = nativeOwner(document, m);
  const visibility = document_concealment(document.documentElement);
  const settling = new Set();
  let cfg, transport, endpoint, owner, grant, position, cutSessionBinding, openingController, subscription, retry, settlementTimer, recoveryDeadline, readySince;
  let checkingSettlements = false, settlementAttempts = 0;
  let generation = 0, attempts = 0, failedNative = false, suspended = false, disposed = false, attached = false;
  let installing = false, deferredRelease;
/* browser-local:start */  let deferredRestore;
/* browser-local:end */
  let nativeRecoveryAttempted = false, reattachedDuringFailure = false;
  let grantInvalidated = false, renewAttempted = false;

  const /* browser-local:start */nativeReady = () => !disposed && !suspended && !installing
    && owner?.read()?.revision === status.realizedRev && !blockedLocal;
  const /* browser-local:end */mayInvoke = () => !disposed && !suspended && status.phase === "ready" && !installing
    && owner?.read()?.revision === status.realizedRev/* browser-local:start */ && !blockedLocal && !local?.accepting/* browser-local:end */;
/* browser-local:start */  let local, realizedAuthority, realizedProjection = [], localReady = false, localAuthorized = false, blockedLocal = false;
  const publicationReady = () => localAuthorized && localReady && !failedNative
    && owner?.read() === realizedAuthority && nativeReady();
  const canInvokeLocal = () => publicationReady() && !local?.accepting;
/* browser-local:end */  const events = eventOwner(native, mayInvoke, (name, payload/* browser-local:start */, outcome/* browser-local:end */) => { void action(name, payload/* browser-local:start */, outcome/* browser-local:end */); }, m, report/* browser-local:start */, {
    ready: canInvokeLocal,
    invoke: (rec, payload, subject, currentNative) => local?.invoke(rec, payload, subject, currentNative),
    publish: (rec, payload, currentNative) => local?.publish(rec, payload, currentNative),
    mayPublish: rec => local?.mayPublish(rec) === true,
    mayApply: rec => rec.spec.kind === "locus" ? !grant.allowed || grant.allowed.includes(rec.spec.key) : local?.mayApply(rec) === true,
    hostOutcomes: (rec, currentNative) => local?.hostOutcomes(rec, currentNative)
  }/* browser-local:end */);

  function measured(key, fn) {
    const start = performance.now();
    try { return fn(); } finally { m[key] += performance.now() - start; }
  }
  function gauge() {
    m.admittedPeers = native.size;
    m.registeredEvents = events.size;
    m.scopeIds = owner?.read()?.doc.ids.size ?? 0;
    m.ledgerIds = owner?.read()?.doc.ledger.size ?? 0;
  }
  function assertCurrent(turn) {
    check(turn === generation && !disposed && !suspended, "Obsolete delivery invocation");
  }
  function record(entry, state, details) {
    if (!settling.delete(entry) || disposed) return;
    status.settlements.push({ name: entry.name, state, ...details });
    if (status.settlements.length > 32) status.settlements.shift();
  }
  function scheduleSettlements() {
    if (checkingSettlements || settlementTimer !== undefined || !mayInvoke()
      || ![...settling].some(entry => entry.uncertain)) return;
    const turn = generation;
    const delay = settlementDelays[Math.min(settlementAttempts++, settlementDelays.length - 1)];
    settlementTimer = setTimeout(async () => {
      settlementTimer = undefined;
      checkingSettlements = true;
      try {
        for (const entry of settling) {
          if (turn !== generation || !mayInvoke()) break;
          if (!entry.uncertain) continue;
          try {
            const result = await endpoint.actionStatus(entry.id);
            if (result.state !== "pending") record(entry, result.state,
              { via: "status", completionRev: result.outcome?.completionRev ?? null });
          } catch { break; }
        }
      } finally {
        checkingSettlements = false;
        scheduleSettlements();
      }
    }, delay);
  }
  async function action(name, payload/* browser-local:start */, outcome/* browser-local:end */) {
    if (!mayInvoke()) return;
    const args = payload === undefined ? undefined : decode_hson_data_internal(payload);
    let result;
    try { result = endpoint.action(name, ...(args === undefined ? [] : [args])); }
    catch (cause) {
      report(cause);
/* browser-local:start */      outcome?.("fail", args);
/* browser-local:end */      return;
    }
    const entry = { name, id: result.request.requestId, uncertain: false };
    settling.add(entry);
/* browser-local:start */    if (outcome && echo_action_started_waiting(result)) outcome("pend", args);
/* browser-local:end */    try {
      const reply = await result;
      const state = reply.type === "ack" && reply.ok === true ? "succeeded"
        : reply.delivery === "rejected" ? "rejected" : "failed";
      record(entry, state, { via: "reply", completionRev: reply.completionRev ?? null });
/* browser-local:start */      outcome?.(state === "succeeded" ? "ok"
        : reply.error?.code === "LOCUS_ACTION_OUTCOME_NORMALIZATION_FAILED" ? "unk" : "fail", args, reply.result);
/* browser-local:end */    } catch (cause) {
      if (cause?.delivery === "not-submitted") {
        record(entry, "not-submitted", { via: "submission" });
/* browser-local:start */        outcome?.("fail", args);
/* browser-local:end */        return;
      }
      if (disposed || !settling.has(entry)) return;
      entry.uncertain = true;
/* browser-local:start */      outcome?.("unk", args);
/* browser-local:end */      scheduleSettlements();
    }
  }

  function closeFeed() {
    generation += 1;
    events.cancelHosted();
    clearTimeout(settlementTimer);
    settlementTimer = undefined;
    clearTimeout(retry);
    retry = undefined;
    clearTimeout(recoveryDeadline);
    openingController?.abort();
    openingController = undefined;
    subscription?.cancel();
    subscription = undefined;
  }
  function release(phase, retry = true/* browser-local:start */, authority, restore/* browser-local:end */) {
    let failed = false;
    const attempt = operation => {
      try { operation(); } catch (cause) { failed = true; report(cause); }
    };
/* browser-local:start */    if (authority !== undefined && phase !== "withdrawn") {
      // Terminal disposal leaves only independently admitted authority at
      // this mount. No visitor result or Event listener participates.
      attempt(() => {
        native.install(authority, restore, () => check(disposed, "Obsolete disposal"), failedNative);
        native.reveal(visibility.reveal, () => check(disposed, "Obsolete disposal"));
      });
      if (failed) phase = "withdrawn";
    }
/* browser-local:end */    if (phase === "withdrawn") {
      attempt(() => native.conceal(visibility.conceal));
      attempt(() => native.withdraw(visibility.reveal));
      status.realizedRev = null;
    }
    attempt(events.release);
    if (failed && retry) {
      queueMicrotask(() => release(phase, false));
      return;
    }
    native.release();
    gauge();
  }
  function stop(phase) {
    if (disposed) return;
    if (grantInvalidated) phase = "withdrawn";
    disposed = true;
    status.phase = phase;
/* browser-local:start */    const authority = local?.retainsDerivedDisplay ? owner?.read() : undefined;
    const previousVisitor = realizedProjection.find(step => step.visitor)?.visitor;
    const inverse = authority === undefined || authority !== realizedAuthority || failedNative ? undefined
      : realizedProjection.filter(step => step.visitor === undefined).map(step => ({mapPath: path => step.mapPath(path, true)})).reverse();
    const restore = previousVisitor && inverse ? provision.projectVisitorSteps(previousVisitor, [], inverse) : inverse;
    local?.release();
    local = undefined;
    localReady = localAuthorized = false;
    realizedAuthority = undefined;
    realizedProjection = [];
/* browser-local:end */    owner?.withdraw();
    owner = undefined;
    const cleanup = operation => { try { operation(); } catch (cause) { report(cause); } };
    cleanup(closeFeed);
    cleanup(() => window.removeEventListener("online", wake));
    cleanup(() => window.removeEventListener("pagehide", hide));
    cleanup(() => window.removeEventListener("pageshow", show));
    if (installing) deferredRelease = () => release(phase, true/* browser-local:start */, authority, restore/* browser-local:end */);
    else release(phase, true/* browser-local:start */, authority, restore/* browser-local:end */);
    if (attached && readySince !== undefined) {
      try { void endpoint.session.goodbye().catch(() => {}).finally(disposeTransport); }
      catch (cause) { report(cause); disposeTransport(); }
    } else disposeTransport();
    settling.clear();
  }
  function disposeTransport() {
    try { endpoint?.dispose(); } catch (cause) { report(cause); }
    try { transport?.dispose(); } catch (cause) { report(cause); }
  }
  function hide(event) {
    if (!event.persisted) { stop("disposed"); return; }
    if (suspended || disposed) return;
    suspended = true;
    status.phase = "suspended";
    closeFeed();
/* browser-local:start */    localAuthorized = false;
    local?.revoke("connection");
    if (local) events.cancelLocal();
/* browser-local:end */
    if (attached) void endpoint.detachSession().catch(() => {});
    attached = false;
    endpoint.disconnect();
    suspend_echo_transport_internal(transport);
/* browser-local:start */    restoreAuthority(grantInvalidated);
/* browser-local:end */  }
  function show(event) {
    if (!event.persisted || !suspended || disposed) return;
    suspended = false;
    attempts = 0;
    void connect();
  }
  function wake() {
    if (retry !== undefined && !disposed && !suspended && status.phase !== "ready") void connect();
  }

/* browser-local:start */  function restoreAuthority(grantChanged = false) {
    localAuthorized = false;
    if (grantChanged) events.cancelLocal();
    const authority = owner?.read();
    if (local === undefined || authority === undefined) return;
    if (installing) {
      if (grantChanged) local.revoke("grant");
      deferredRestore = grantChanged ? "grant" : deferredRestore ?? "connection";
      return;
    }
    localReady = false;
    if (grantChanged) local.revoke("grant");
    try { present(authority, authority === realizedAuthority ? [] : undefined, generation,
      () => check(owner?.read() === authority, "Displaced authority presentation"), false,
      grantChanged && local.retainsDerivedDisplay && !local.restoresQueryFallback ? "concealed" : local.retainsDerivedDisplay ? "fallback" : true); }
    catch (cause) { report(cause); }
  }

/* browser-local:end */  function present(state, steps, turn, checkState, staticReuse = false/* browser-local:start */, prepared = false, projection = []/* browser-local:end */) {
/* browser-local:start */    const authoritative = owner?.read();
    let holdMask = blockedLocal;
    const restoringSuspended = prepared && suspended && status.phase === "suspended";
/* browser-local:end */    const fence = () => {
/* browser-local:start */      if (restoringSuspended) check(turn === generation && !disposed && suspended, "Obsolete suspension presentation");
      else /* browser-local:end */assertCurrent(turn);
      checkState();
    };
    installing = true;
    try {
      measured("nativeMs", () => {
/* browser-local:start */        if (prepared === "concealed") blockedLocal = true;
        else if (prepared !== true && local !== undefined) {
          const display = local.display(state, grant.disclose, prepared === "fallback", grant.standingExecution, grant.documentRoles, grant.partExecution, grant.eventInformation !== false);
          state = display.state;
          projection = display.projection ?? [];
          localReady = display.ready;
          blockedLocal = display.blocked === true;
        } else if (prepared) blockedLocal = false;
        holdMask ||= blockedLocal;
        const formerVisitor = realizedProjection.find(step => step.visitor)?.visitor;
        const nextVisitor = projection.find(step => step.visitor)?.visitor;
        if (steps !== undefined && (projection.length || realizedProjection.length)) {
          // Native paths in visitor rows follow their own admitted occurrence. Other
          // paths unwind the former local Document operations and then follow the wire.
          const formerDocument = realizedProjection.filter(step => step.visitor === undefined);
          const nextDocument = projection.filter(step => step.visitor === undefined);
          const retained = (left, right) => left.document !== undefined && right.document !== undefined
            && left.document.site === right.document.site && left.document.child === right.document.child
            && left.document.value === right.document.value;
          const undo = formerDocument.filter(old => !nextDocument.some(next => retained(old, next)))
            .map(step => ({mapPath: path => step.mapPath(path, true)})).reverse();
          const forward = nextDocument.filter(next => !formerDocument.some(old => retained(old, next)));
          steps = [...undo, ...steps, ...forward];
          if (formerVisitor !== undefined || nextVisitor !== undefined) {
            steps = provision.projectVisitorSteps(formerVisitor ?? [], nextVisitor ?? [], steps);
          }
        }
/* browser-local:end */        native.install(state, steps, fence, failedNative, staticReuse, () => {
          if (events.reconcile(state.events, fence)) m.nativeResourceReconciliations++;
        }/* browser-local:start */, holdMask/* browser-local:end */);
        fence();
        if (/* browser-local:start */!blockedLocal && (holdMask || /* browser-local:end */failedNative/* browser-local:start */)/* browser-local:end */) native.reveal(visibility.reveal, fence);
      });
      status.realizedRev = state.revision;
/* browser-local:start */      realizedAuthority = authoritative;
      realizedProjection = projection;
/* browser-local:end */      failedNative = false;
    } catch (cause) {
      if (!disposed) {
        failedNative = true;
        try { native.conceal(visibility.conceal); }
        catch (concealment) { report(concealment); }
      }
      throw cause;
    } finally {
      installing = false;
      if (deferredRelease !== undefined) {
        const finish = deferredRelease;
        deferredRelease = undefined;
        finish();
      }
/* browser-local:start */      if (deferredRestore !== undefined) {
        const reason = deferredRestore;
        deferredRestore = undefined;
        if (!disposed && (suspended || reason === "grant")) restoreAuthority(reason === "grant");
      }
/* browser-local:end */      gauge();
    }
  }

  function retryFeed(turn, cause, grantChanged = false) {
    if (generation !== turn || disposed || suspended) return;
    if (failedNative && nativeRecoveryAttempted && (attached || reattachedDuringFailure)) {
      if (cause !== undefined) report(cause);
      stop("failed");
      return;
    }
    if (readySince !== undefined && performance.now() - readySince >= 30_000) attempts = 0;
    readySince = undefined;
    closeFeed();
    status.phase = failedNative ? "failed" : "recovering";
    if (grantChanged || cause?.code === "LOCUS_SESSION_NOT_ATTACHED") {
      grantInvalidated = true;
/* browser-local:start */      restoreAuthority(true);
/* browser-local:end */    }
    if (cause !== undefined) report(cause);
    const rebind = cause === "LOCUS_SYNC_GRANT_CHANGED" || cause === "LOCUS_SYNC_PROFILE_REQUIRED";
    const renew = cause?.code === "LOCUS_SESSION_NOT_ATTACHED" && !attached && !renewAttempted;
    if (renew) renewAttempted = true;
    const delay = failedNative || rebind || renew ? 40 : HOSTED_RECOVERY_DELAYS_MS[Math.min(attempts++, HOSTED_RECOVERY_DELAYS_MS.length - 1)];
    retry = setTimeout(() => { void connect(); }, delay);
  }

  function refuse(digest, sequence) {
    if (!failedNative) clearTimeout(recoveryDeadline);
    if (grantInvalidated || digest !== grant.projectionDigest || sequence !== position.sequence) {
      stop("withdrawn");
      return;
    }
    // Keep the qualified semantic and native predecessor under its retained
    // control observation. No callback can invoke an Action in this phase.
    status.phase = "incompatible";
/* browser-local:start */    localAuthorized = false;
    local?.revoke("incompatible");
    restoreAuthority();
/* browser-local:end */
  }

  function refuseExtraction(cause) {
    if (!(cause instanceof EventExtractionCapabilityError)) return false;
    if (!failedNative) clearTimeout(recoveryDeadline);
    report(cause);
    status.unavailableExtraction = cause.capability;
    status.phase = "incompatible";
/* browser-local:start */    localAuthorized = false;
    local?.revoke("incompatible");
    if (local?.retainsDerivedDisplay) restoreAuthority(grantInvalidated);
/* browser-local:end */
    return true;
  }

  async function connect() {
    if (disposed || suspended) return;
    closeFeed();
    if (failedNative) {
      nativeRecoveryAttempted = true;
      recoveryDeadline = setTimeout(() => {
        report("Hosted native recovery exceeded its request window");
        stop("failed");
      }, DEFAULT_HOSTED_HTTP_REQUEST_MS);
    }
    const turn = generation, ctrl = openingController = new AbortController();
    status.phase = cutSessionBinding === undefined ? "starting" : "recovering";
    try {
      endpoint.connect();
      if (!attached) {
        if (failedNative) reattachedDuringFailure = true;
        try { await endpoint.session.reattach(); }
        catch (cause) {
          if (cause?.code === "LOCUS_SESSION_ALREADY_GONE" || cause?.code === "LOCUS_SESSION_CREDENTIAL_REVOKED"
            || cause?.code === "LOCUS_SESSION_CREDENTIAL_EXPIRED") stop("withdrawn");
          throw cause;
        }
        assertCurrent(turn);
        check(endpoint.session.logicalMapId === grant.logicalMapId && endpoint.session.incarnationId === grant.incarnationId,
          "Attachment authority differs from the delivered Document");
        attached = true;
      }
      const id = crypto.randomUUID();
      const state = owner.read();
      const cursor = {
        incarnationId: grant.incarnationId, registryDigest: grant.registryDigest, projectionDigest: grant.projectionDigest,
        projectionSequence: position.sequence, lastAppliedRev: state.revision, closedProfile: owner.profile,
        ...(cutSessionBinding === undefined ? {
          initialSessionBinding: cfg.sessionBinding, initialInitializerDigest: cfg.initializerDigest,
          initialStateFingerprint: /* browser-local:start */standingRecoveryFingerprint(grant, state.seal) ?? /* browser-local:end */state.seal,
        } : { cutSessionBinding }),
      };
      const receive = createClosedRecovery({ id, authority: cfg.grant, cursor, liveRecordLimit: cfg.liveRecordLimit, assertCurrent: () => assertCurrent(turn) });
      if (!failedNative) recoveryDeadline = setTimeout(() => {
        retryFeed(turn, new Error("Hosted recovery exceeded its request window"));
      }, DEFAULT_HOSTED_HTTP_REQUEST_MS);
      const opened = await transport.synchronization.open({ type: "recover", id, logicalMapId: grant.logicalMapId, ...cursor }, {
        async onOutput(output) {
          if (status.phase === "incompatible" && output.type !== "error") return;
          let msg;
          try { msg = receive(output); }
          catch (cause) {
            retryFeed(turn, cause, true);
            return;
          }
          if (msg.type === "error") {
            if (msg.code === "LOCUS_PROJECTION_UNAVAILABLE") stop("withdrawn");
            else {
              const changed = msg.code === "LOCUS_SYNC_GRANT_CHANGED";
              if (changed) grantInvalidated = true;
              retryFeed(turn, msg.code, changed);
            }
            return;
          }
          if (msg.type === "plan" && (msg.plan.projectionDigest !== grant.projectionDigest
            || msg.plan.registryDigest !== grant.registryDigest || msg.plan.sequence !== position.sequence)) {
            grantInvalidated = true;
/* browser-local:start */            restoreAuthority(true);
/* browser-local:end */          }
          if (msg.type === "incompatible") {
            refuse(msg.plan.projectionDigest, msg.plan.sequence);
            return;
          }
          if (msg.type === "plan" && msg.plan.outcome === "current") {
            const prior = owner;
            position = { id, sequence: msg.plan.sequence };
            prior.confirm(position);
            cutSessionBinding = msg.plan.cutSessionBinding;
            present(state, failedNative ? undefined : [], turn, () => check(owner === prior, "Displaced confirmed cut"));
            status.acceptedRev = state.revision;
            return;
          }
          if (msg.type === "cut") {
            let receipt;
            try {
              const decodeValue = msg.profile === "exact" ? decodeCompatibilityValue : undefined;
              assertCurrent(turn);
              receipt = measured("semanticMs", () => owner.installCut(msg.cut, msg.grant, msg.opening, m,
                { profile: msg.profile, decodeValue, continuous: msg.continuous && !grantInvalidated && !failedNative
                  /* browser-local:start */&& (local === undefined || localAuthorized)/* browser-local:end */ }));
            } catch (cause) {
              if (turn !== generation || disposed || suspended) return;
              if (refuseExtraction(cause)) return;
              report(cause);
              refuse(msg.grant.projectionDigest, msg.opening.sequence);
              return;
            }
            if (receipt.continues) {
              grant = msg.grant;
              position = msg.opening;
              status.acceptedRev = receipt.successor.revision;
              try { native.verify(); receipt.assertCurrent(); }
              catch (cause) {
                failedNative = true;
                native.conceal(visibility.conceal);
                throw cause;
              }
              assertCurrent(turn);
              status.realizedRev = receipt.successor.revision;
/* browser-local:start */              realizedAuthority = receipt.successor;
/* browser-local:end */              return;
            }
/* browser-local:start */            localAuthorized = false;
            const continuingExecution = local?.ownsAuthoredExecution && grant.standingExecution !== undefined
              && grant.standingExecution === msg.grant.standingExecution
              && grant.registryDigest === msg.grant.registryDigest && grant.projectionDigest === msg.grant.projectionDigest
              && position.sequence === msg.opening.sequence;
            const continuingPresentation = receipt.continuesPresentation
              && grant.projectionDigest === msg.grant.projectionDigest && grant.registryDigest === msg.grant.registryDigest
              && position.sequence === msg.opening.sequence;
            const continuingExecutionPresentation = continuingExecution && continuingPresentation
              && state.revision === receipt.successor.revision;
            local?.revoke("cut", continuingPresentation, continuingExecution);
            local?.advance(undefined, true, continuingExecutionPresentation);
/* browser-local:end */            const first = cutSessionBinding === undefined;
            const sameGrant = grant.projectionDigest === msg.grant.projectionDigest
              && grant.registryDigest === msg.grant.registryDigest;
            grant = msg.grant;
            position = msg.opening;
            cutSessionBinding = cfg.sessionBinding;
            m.cuts++;
            status.acceptedRev = receipt.successor.revision;
            present(receipt.successor, receipt.continuesPresentation && !failedNative
              && (first/* browser-local:start */ || continuingExecutionPresentation/* browser-local:end */) ? [] : undefined,
              turn, receipt.assertCurrent, first && sameGrant);
            return;
          }
          if (msg.type === "ready") {
            check(status.realizedRev === msg.revision && owner.read().revision === msg.revision, "Unrealized recovery completion");
            clearTimeout(recoveryDeadline);
            grantInvalidated = false;
            renewAttempted = false;
            nativeRecoveryAttempted = false;
            reattachedDuringFailure = false;
/* browser-local:start */            localAuthorized = true;
/* browser-local:end */            delete status.unavailableExtraction;
            status.phase = "ready";
/* browser-local:start */            local?.schedule();
/* browser-local:end */            readySince = status.readyMs = performance.now();
            settlementAttempts = 0;
            scheduleSettlements();
            return;
          }
          if (msg.type === "plan") return;
          let receipt;
          try { receipt = measured("semanticMs", () => owner.prepare(msg.frame, m).install()); }
          catch (cause) {
            if (refuseExtraction(cause)) return;
            retryFeed(turn, cause, true);
            return;
          }
/* browser-local:start */          if (local && !receipt.progress) {
            const continues = local.continueAuthority(receipt);
            local.advance(receipt.steps, false);
            events.fenceLocal(continues);
          }
/* browser-local:end */          status.acceptedRev = receipt.successor.revision;
          m.updates++;
          present(receipt.successor, receipt.steps, turn, receipt.assertCurrent);
/* browser-local:start */          local?.schedule();
/* browser-local:end */
        },
        onEnd(end) {
          if (turn !== generation || disposed || suspended || end.kind === "cancelled") return;
          if (grantInvalidated && end.kind === "invalid") {
            report(end.cause);
            stop("withdrawn");
          } else retryFeed(turn, end.cause, end.kind === "invalid");
        },
      }, { signal: ctrl.signal });
      if (turn === generation && !disposed && !suspended) subscription = opened;
      else opened.cancel();
    } catch (cause) { retryFeed(turn, cause); }
  }

  try {
    const carriers = document.querySelectorAll("[" + HOSTED_IGNITION_ATTRIBUTE + "]");
    const carrier = carriers[0];
    check(carriers.length === 1 && carrier.localName === "script" && carrier.parentNode === document.body
      && carrier.attributes.length === 3 && carrier.type === "module" && !carrier.childNodes.length
      && localPath(carrier.getAttribute("src")) && carrier.src === moduleUrl, "Unmatched delivery asset");
    const raw = carrier.getAttribute(HOSTED_IGNITION_ATTRIBUTE);
    check(raw.length <= 3_000_000 && /^[a-zA-Z0-9_-]+$/.test(raw), "Ignition envelope");
    const base64 = raw.replace(/-/g, "+").replace(/_/g, "/");
    const binary = atob(base64);
    check(btoa(binary).replace(/=+$/u, "") === base64, "Noncanonical ignition encoding");
    const bytes = Uint8Array.from(binary, character => character.charCodeAt(0));
    check(!(bytes[0] === 239 && bytes[1] === 187 && bytes[2] === 191), "Noncanonical ignition UTF-8");
    const source = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    cfg = closedIgnition(JSON.parse(source));
    check(JSON.stringify(cfg) === source && cfg.mode === mode && cfg.asset === carrier.getAttribute("src") && localPath(cfg.endpoint)
      && typeof cfg.credential === "string" && /^[\x21-\x7e]{16,512}$/.test(cfg.credential), "Invalid ignition fields");
    // Keep the original closed ignition shape and URL validation.
    const directory = cfg.asset.slice(0, cfg.asset.lastIndexOf("/") + 1);
    check(localPath(cfg.compatibility) && cfg.compatibility.startsWith(directory)
      && /^bootstrap-[0-9a-f]{64}\.js$/u.test(cfg.compatibility.slice(directory.length)), "Invalid compatibility asset");
    carrier.remove();
    check(!carrier.isConnected, "Ignition removal");
    grant = cfg.grant;
    position = cfg.opening;
/* browser-local:start */    if (provision) {
      provision = provision();
      check(grant.document === provision.plan.document, "Browser-local release Document mismatch");
      if (provision.plan.query) Object.defineProperty(status, "queryText", {
        get: () => (provision.plan.query.events[0]?.subject === undefined
          ? provision.plan.query.outputs.map(({path}) => path)
          : owner?.read()?.eventPlacements?.map(([, , , path]) => path) ?? []).map(path => native.realizedText(path)),
      });
      Object.assign(m, { localRevision: 0, localAttempts: 0, localInvocationMs: 0, nativePlanningMs: 0, nativeQualificationMs: 0 });
      const settlements = [];
      Object.defineProperty(status, "local", {get: () => settlements.slice(), enumerable: true});
      local = provision.attach({ current: () => owner?.read(), ready: canInvokeLocal, publicationReady,
        native, report, metrics: m, record(name, settlement) {
          settlements.push({name, ...settlement});
          if (settlements.length > 32) settlements.shift();
        }, publish(state, fence, failed, projection) {
          const turn = generation;
          try { present(state, [], turn, fence, false, true, projection); }
          catch (cause) { failed(); retryFeed(turn, cause); throw cause; }
        } });
    }
/* browser-local:end */    owner = measured("semanticMs", () => admit(cfg.cut, grant, position, m/* browser-local:start */, undefined, {browserLocal: provision?.qualify, qualifyQuery: provision?.qualifyQuery}/* browser-local:end */));
    delete cfg.cut;
    m.cuts++;
    const first = owner.read();
    measured("nativeMs", () => native.install(first, undefined, () => check(!disposed, "Obsolete SSR mount")));
/* browser-local:start */    realizedAuthority = first;
/* browser-local:end */    status.realizedRev = first.revision;
    status.presentationMs = performance.now();
    gauge();
    transport = create_echo_http_transport_internal({ endpoint: cfg.endpoint }, async () => ({
      encode: JSON.stringify,
      decode: raw => decodeClosedRecord(raw, cfg.liveRecordLimit),
      isGraphRecord: raw => /^\{"type":"(?:closed-cut|closed-update|closed-incompatible|recovery-plan|recovery-caught-up)",/u.test(raw),
    }), true);
    endpoint = create_echo_endpoint_internal({
      operations: transport.operations, attachment: transport.attachment, sessionRequired: true, credential: cfg.credential,
      additionalReady: mayInvoke,
      onAttachmentLost(reason, cause) {
        attached = false;
        if (reason === "ended" || reason === "fenced") stop("withdrawn");
        else if (!suspended) retryFeed(generation, cause);
      },
    });
    window.addEventListener("online", wake);
    window.addEventListener("pagehide", hide);
    window.addEventListener("pageshow", show);
    void connect();
  } catch (cause) {
    if (!refuseExtraction(cause)) { report(cause); stop("failed"); }
  }
}
