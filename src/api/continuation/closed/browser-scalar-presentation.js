import { appendScalarPresentation, preparePresentationDocument } from "./browser-presentation-document.js";

// Scalar consequences share canonical Document preparation and the attachment's
// verification, publication and native owner. They never evaluate a rich program.
export function browserScalarPresentation(metrics, readPresentation) {
  let authority, display;
  Object.assign(metrics, {localCompositionMs: 0, localQueryMs: 0});

  function prepare(state, pending) {
    const readStart = performance.now();
    let presentations;
    try { presentations = readPresentation(pending, state.doc.root); }
    finally { metrics.localQueryMs += performance.now() - readStart; }
    const start = performance.now();
    try {
      const prior = authority === state ? display : state;
      const operations = [];
      appendScalarPresentation(operations, prior.doc.root, state.doc.root, presentations);
      const {state: doc} = preparePresentationDocument(prior.doc, operations, metrics);
      return doc === prior.doc ? prior : {...state, doc};
    } finally {
      metrics.localCompositionMs += performance.now() - start;
    }
  }

  return {
    partNativePath: lane => lane.path,
    preparePart(state, pending) {
      const next = prepare(state, pending);
      return {state: next, unchanged: next === display, changed: true, accept() { display = next; }};
    },
    present(state, fallbackOnly) {
      if (fallbackOnly) return {state};
      const next = prepare(state);
      authority = state;
      display = next;
      return {state: next};
    },
    invalidate() { authority = display = undefined; },
  };
}
