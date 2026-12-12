import { hsonTransform } from "hson-live/transform";
import { canonical_hson_graph_equal } from "../../src/core/canonical-hson-equal.ts";
import { htmlXmlTrusted, htmlXmlRejected, htmlXmlRejectedIdentity, htmlXmlUntrusted, htmlAttributeRoundTrips } from "../fixtures/html-xml-contract.mts";

try {
  if (typeof Window !== "undefined" || typeof DOMParser !== "undefined" || typeof document !== "undefined"
    || !(self instanceof DedicatedWorkerGlobalScope)) {
    throw new Error("expected a real DedicatedWorker without native XML decoding");
  }
  let checks = 0;
  for (const [parse, cases] of [
    [hsonTransform.fromTrustedHtml, htmlXmlTrusted], [hsonTransform.fromUntrustedHtml, htmlXmlUntrusted],
  ]) {
    for (const [source, expected] of cases) {
      if (!canonical_hson_graph_equal(parse(source).toNode(), expected)) throw new Error("graph mismatch: " + source);
      checks++;
    }
  }
  for (const parse of [hsonTransform.fromTrustedHtml, hsonTransform.fromUntrustedHtml]) {
    for (const source of [...htmlXmlRejected, ...htmlXmlRejectedIdentity]) {
      let error;
      try { parse(source); } catch (cause) { error = cause; }
      if (!error || (htmlXmlRejectedIdentity.includes(source) && error.code !== "PORTABLE_RUNTIME_QUID_FORBIDDEN")) {
        throw new Error("expected source refusal: " + source);
      }
      checks++;
    }
  }
  for (const [format, input, expected] of htmlAttributeRoundTrips) {
    const source = format === "hson" ? hsonTransform.fromHson(input) : hsonTransform.fromTrustedHtml(input);
    const graph = { $_tag: "_hson_root", $_content: [expected] };
    if (!canonical_hson_graph_equal(source.toNode(), format === "hson" ? expected : graph)
      || !canonical_hson_graph_equal(hsonTransform.fromTrustedHtml(source.toHtml().serialize()).toNode(), graph)) {
      throw new Error("empty attribute or presence changed during HTML transport: " + input);
    }
    checks++;
  }
  postMessage({ checks });
} catch (error) {
  postMessage({ error: error.stack ?? error.message });
}
