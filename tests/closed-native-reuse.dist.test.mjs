import assert from "node:assert/strict";
import {test} from "node:test";
import {build} from "esbuild";
import {hsonTransform} from "../dist/api/transform/index.js";
import {normalize_document_root} from "../dist/api/livemap/livemap.document.js";
import {withChrome} from "../scripts/pilot/chrome.mjs";

const structure = (first, second) => `<html <head/> <body <main
  <input id="draft" value="authored"/> <p id="first" "${first}"/> <p id="second" "${second}"/>
  <p id="passive" "passive"/>/>/>/>`;
const root = (first, second) => normalize_document_root(hsonTransform.fromHson(structure(first, second)).toNode());
const css = "p { color: red; }";
const html = `<!doctype html><html><head><style data-hson-managed-document-css="managed">${css}</style></head>
<body><main><input id="draft" value="authored"><p id="first">before</p><p id="second">previous</p><p id="passive">passive</p></main></body></html>`
  .replace("</head>\n<body>", "</head><body>");

test("closed native reuse observes interference and compensates failed writes", {timeout: 60_000}, async () => {
  const {outputFiles: [bundle]} = await build({
    stdin: {resolveDir: new URL("..", import.meta.url).pathname, contents: `
      import {nativeOwner} from "./dist/api/livetree/closed/browser-native.js";
      import {seal_livemap_graph} from "./dist/api/livemap/livemap.node-admission.js";
      import {document_stylesheet} from "./dist/internal/css/portable-document-stylesheet.js";
      globalThis.exercise = ({initial, successor, css}, fault) => {
        const stylesheet = document_stylesheet([{kind: "text", text: css}]);
        const doc = root => Object.freeze({root: seal_livemap_graph(root), css: stylesheet, subjects: Object.freeze([])});
        const before = {doc: doc(initial)}, after = {doc: doc(successor)};
        const metrics = {nativeQualifications: 0, nativeVerificationPasses: 0, nativeReusedModels: 0};
        const native = nativeOwner(document, metrics);
        const normalFence = () => {};
        native.install(before, undefined, normalFence);
        const first = document.getElementById("first").firstChild;
        const second = document.getElementById("second").firstChild;
        const passive = document.getElementById("passive").firstChild;
        const style = document.querySelector("style");
        const input = document.getElementById("draft");
        input.focus();
        input.value = "dirty value";
        input.setSelectionRange(2, 5);
        let resources = 0;
        const descriptor = Object.getOwnPropertyDescriptor(CharacterData.prototype, "data");
        const injectWrite = (node, inject) => Object.defineProperty(node, "data", {
          get() { return descriptor.get.call(this); },
          set(value) { descriptor.set.call(this, value); inject(value); },
        });
        if (fault === "displacement") passive.replaceWith(passive.cloneNode());
        if (fault === "attribute") passive.parentNode.setAttribute("title", "external");
        if (fault === "cssom") style.sheet.disabled = true;
        if (fault === "intermediate") injectWrite(first, () => { second.data = "external"; });
        if (fault === "last-write") injectWrite(second, () => { throw Error("last write interrupted"); });
        const from = metrics.nativeQualifications;
        const passesBefore = metrics.nativeVerificationPasses;
        let error;
        try {
          native.install(["intermediate", "last-write", "resource-throw"].includes(fault) ? after : {...before}, [], normalFence,
            false, false, () => {
              resources++;
              if (fault === "resource-cssom") style.sheet.insertRule("* { color: green; }");
              if (fault === "resource-throw") throw Error("resource interrupted");
            });
        } catch (cause) { error = cause.message; }
        return {
          error, resources, first: first.data, second: second.data,
          continued: first === document.getElementById("first").firstChild
            && second === document.getElementById("second").firstChild
            && style === document.querySelector("style"),
          dirty: [input.value, input.selectionStart, input.selectionEnd, document.activeElement === input],
          css: [style.sheet.disabled, style.sheet.cssRules.length],
          visits: metrics.nativeQualifications - from,
          passes: metrics.nativeVerificationPasses - passesBefore,
          reused: metrics.nativeReusedModels,
        };
      };
    `},
    bundle: true, write: false, platform: "browser", format: "iife",
  });
  const material = JSON.stringify({initial: root("before", "previous"), successor: root("after", "next"), css});
  await withChrome(async ({command, evaluate, until}) => {
    await command("Page.enable");
    for (const [fault, expected, resources, second, cssState] of [
      ["none", undefined, 1, "previous", [false, 1]],
      ["displacement", /native peer displaced/, 0, "previous", [false, 1]],
      ["attribute", /native attributes/, 0, "previous", [false, 1]],
      ["cssom", /inactive managed CSS/, 0, "previous", [true, 1]],
      ["resource-cssom", /managed CSSOM changed/, 1, "previous", [false, 2]],
      ["intermediate", /native hook changed data predecessor/, 0, "external", [false, 1]],
      ["last-write", /last write interrupted/, 0, "previous", [false, 1]],
      ["resource-throw", /resource interrupted/, 1, "previous", [false, 1]],
    ]) {
      await command("Page.navigate", {url: "data:text/html," + encodeURIComponent(html)});
      await until('document.readyState === "complete" && document.getElementById("passive") !== null', "native reuse fixture");
      await evaluate(bundle.text);
      const result = await evaluate(`exercise(${material}, ${JSON.stringify(fault)})`);
      if (expected === undefined) {
        assert.equal(result.error, undefined, fault);
        if (process.env.HSON_ECO04_REFERENCE !== "1") assert.deepEqual([result.reused, result.passes], [1, 3]);
      } else assert.match(result.error, expected, fault);
      assert.deepEqual([result.resources, result.first, result.second, result.continued, result.dirty, result.css],
        [resources, "before", second, true, ["dirty value", 2, 5, true], cssState], fault);
      console.log("ECO04 native differential", JSON.stringify({fault, ...result}));
    }
  });
});
