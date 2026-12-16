import { isBrowserPresentationPlan } from "../../internal/browser-local-plan.js";
import type { ClosedRulePin } from "../locus/closed/closed-publication.types.js";
import { closedDelivery } from "../locus/locus.closed-delivery.js";
import { hosted_economical_delivery } from "../../internal/hosted-deployment.js";
import { closedIgnition } from "../echo/closed/closed-recovery.js";
import { DEFAULT_LOCUS_HOSTED_AGGREGATE_MAX_WIRE_BYTES } from "../locus/locus.aggregate.protocol.js";
import type { LocusSession, LocusSessionHtmlNow } from "../../types/locus.core.types.js";
import { assert_hosted_projection_without_parts, omit_automatic_event_outcomes_internal } from "../locus/locus.authority-projection-snapshot.js";
import { assert_hosted_data_initializers_internal } from "../locus/locus.local-initializer.js";
import { hosted_delivery_session } from "../../internal/hosted-delivery-session.js";
import { encode_ignition, ignition_path, MAX_IGNITION_BYTES } from "../continuation/hosted-ignition.js";
import { HOSTED_IGNITION_ATTRIBUTE } from "../../internal/hosted-ignition-attribute.js";

/** Deliver this Session's authorized HTML capture with its matched hosted bootstrap module.
 * The response contains a credential and is private and non-cacheable. */
export function deliver_hosted_document(
  session: LocusSession, now: LocusSessionHtmlNow, paths: Readonly<{ endpoint: string; module: string; closed?: Readonly<{ module: string; pins: readonly ClosedRulePin[]; liveRecordLimit: number }> }>,
): Response {
  const owner = hosted_delivery_session(session, now);
  assert_hosted_data_initializers_internal(now.local);
  assert_hosted_projection_without_parts(now.libs.libraries);
  let claimed = false;
  try {
    const deployment = hosted_economical_delivery.get(paths);
    const capture = closedDelivery.get(now);
    const candidate = deployment === undefined ? undefined
      : deployment.document !== now.document || capture === undefined ? "SCOPE"
      : deployment.liveRecordLimit > DEFAULT_LOCUS_HOSTED_AGGREGATE_MAX_WIRE_BYTES ? "ENVELOPE"
      : capture(deployment.events === "authorized", deployment.browserLocal);
    owner.begin(() => { claimed = true; });
    if (!owner.baseVerified) {
      throw new Error("Hosted delivery cannot verify an absolute or foreign HTML base; use a relative base href.");
    }
    const endpoint = ignition_path(paths.endpoint);
    const token = session.credential;
    if (token === undefined) throw new Error("Hosted delivery requires a retained Session credential.");
    if (!now.html.startsWith("<!doctype html><html") || !now.html.endsWith("</body></html>")
      || owner.hasIgnition) {
      throw new Error("Hosted delivery requires a complete captured HTML Document without delivery infrastructure.");
    }
    let module: string | undefined;
    // Keep the existing ignition acceptance limit during this qualification.
    const visible = omit_automatic_event_outcomes_internal(now.libs);
    let payload = encode_ignition(visible === now.libs ? now : { ...now, libs: visible }, now.document, token, endpoint);
    let selected = false;
    if (typeof candidate === "object" && deployment !== undefined) {
      const asset = ignition_path(deployment.module);
      const { grant, opening, cut } = candidate.cut;
      // Preserve the existing ignition field and byte charge. Both profiles now share this asset.
      const envelope = closedIgnition({ mode: "canonical", asset, compatibility: asset, endpoint, credential: token,
        grant, opening, cut, sessionBinding: now.sessionBinding, initializerDigest: now.initializerDigest, liveRecordLimit: deployment.liveRecordLimit });
      const packed = Buffer.from(JSON.stringify(envelope)).toString("base64url");
      if (packed.length <= MAX_IGNITION_BYTES) {
        module = asset;
        payload = packed;
        selected = true;
      }
    }
    if (!selected && deployment?.browserLocal !== undefined && !isBrowserPresentationPlan(deployment.browserLocal)) {
      throw new Error("Required browser-local receiving profile is unavailable.");
    }
    module ??= ignition_path(paths.module);
    const html = now.html.slice(0, -14)
      + `<script type="module" src="${module}" ${HOSTED_IGNITION_ATTRIBUTE}="${payload}"></script></body></html>`;
    const response = new Response(html, { headers: {
      "content-type": "text/html; charset=utf-8", "cache-control": "private, no-store", "referrer-policy": "no-referrer",
    } });
    owner.assertCurrent();
    if (selected && typeof candidate === "object") {
      candidate.select();
      deployment?.selected();
    } else if (deployment !== undefined) deployment.ordinary(typeof candidate === "string" ? candidate : "SIZE");
    return response;
  } catch (cause) {
    try { if (claimed) owner.release(); } catch { /* Keep the delivery failure primary. */ }
    throw cause;
  }
}
