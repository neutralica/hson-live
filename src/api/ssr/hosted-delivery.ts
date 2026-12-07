import type { LocusSession, LocusSessionHtmlNow } from "../../types/locus.core.types.js";
import { assert_hosted_projection_without_parts } from "../locus/locus.authority-projection-snapshot.js";
import { assert_hosted_data_initializers_internal } from "../locus/locus.local-initializer.js";
import { hosted_delivery_session } from "../../internal/hosted-delivery-session.js";
import { encode_ignition, ignition_path } from "../continuation/hosted-ignition.js";
import { HOSTED_IGNITION_ATTRIBUTE } from "../../internal/hosted-ignition-attribute.js";

/** Deliver this Session's authorized HTML capture with its matched hosted bootstrap module.
 * The response contains a credential and is private and non-cacheable. */
export function deliver_hosted_document(
  session: LocusSession, now: LocusSessionHtmlNow, paths: Readonly<{ endpoint: string; module: string }>,
): Response {
  const owner = hosted_delivery_session(session, now);
  assert_hosted_data_initializers_internal(now.local);
  assert_hosted_projection_without_parts(now.libs.libraries);
  let claimed = false;
  try {
    owner.begin(() => { claimed = true; });
    if (!owner.baseVerified) {
      throw new Error("Hosted delivery cannot verify an absolute or foreign HTML base; use a relative base href.");
    }
    const endpoint = ignition_path(paths.endpoint), module = ignition_path(paths.module);
    const token = session.credential;
    if (token === undefined) throw new Error("Hosted delivery requires a retained Session credential.");
    if (!now.html.startsWith("<!doctype html><html") || !now.html.endsWith("</body></html>")
      || owner.hasIgnition) {
      throw new Error("Hosted delivery requires a complete captured HTML Document without delivery infrastructure.");
    }
    const payload = encode_ignition(now, now.document, token, endpoint);
    const html = now.html.slice(0, -14)
      + `<script type="module" src="${module}" ${HOSTED_IGNITION_ATTRIBUTE}="${payload}"></script></body></html>`;
    const response = new Response(html, { headers: {
      "content-type": "text/html; charset=utf-8", "cache-control": "private, no-store", "referrer-policy": "no-referrer",
    } });
    owner.assertCurrent();
    return response;
  } catch (cause) {
    try { if (claimed) session.revoke(); } catch { /* Keep the delivery failure primary. */ }
    throw cause;
  }
}
