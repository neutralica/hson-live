import { hsonTransform as T } from "hson-live/transform";

function check(reader) {
  const actual = typeof document === "object" && typeof DOMParser === "function" ? "Window"
    : typeof DedicatedWorkerGlobalScope === "function" && self instanceof DedicatedWorkerGlobalScope ? "Worker" : "other";
  if (actual !== reader) throw Error("Unexpected browser context: " + actual);
  const source = '<main><p>retained &amp; decoded</p><script>unwanted</script></main>';
  const trusted = T.fromTrustedHtml(source).toHson().serialize();
  const sanitized = T.fromUntrustedHtml(source).toJson().value();
  const expected = { _hson_elem: [{ main: { _hson_elem: [{ p: { _hson_elem: ["retained & decoded"] } }] } }] };
  if (!trusted.includes("unwanted") || JSON.stringify(sanitized) !== JSON.stringify(expected)) {
    throw Error(reader + " trust boundary: " + JSON.stringify({ trusted, sanitized }));
  }
}

if (typeof document === "undefined") {
  try { check("Worker"); postMessage("Worker"); }
  catch (error) { postMessage(String(error)); }
} else {
  try {
    check("Window");
    const worker = new Worker("/worker.js", { type: "module" });
    try {
      const result = await new Promise((resolve, reject) => {
        worker.onmessage = event => resolve(event.data);
        worker.onerror = event => reject(Error(event.message));
      });
      if (result !== "Worker") throw Error(result);
    } finally { worker.terminate(); }
    Object.assign(document.documentElement.dataset, { status: "pass", detail: "Window and Worker" });
  } catch (error) { Object.assign(document.documentElement.dataset, { status: "fail", detail: String(error) }); }
}
