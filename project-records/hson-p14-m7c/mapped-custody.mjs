import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { build } from "esbuild";
import { hsonTransform } from "../../src/index.ts";
import { normalize_document_root } from "../../src/api/livemap/livemap.document.ts";
import { withChrome } from "../hson-p14-m7/driver.mjs";

const initial = '<html <head/> <body <main <div id="editor" contenteditable="true"/> <p id="peer" "next"/>/>/>/>';
const successor = '<html <head/> <body <main <p id="peer" "next"/> <div id="editor" contenteditable="true"/>/>/>/>';
const withNewPeer = initial.replace('<p id="peer" "next"/>', '<p id="peer" "next"/> <small id="detached-probe"/>');
const transform = source => normalize_document_root(hsonTransform.fromHson(source).toNode());
const input = JSON.stringify([transform(initial), transform(successor),
  hsonTransform.fromHson('<span "free"/>').toNode().$_content[0], transform(withNewPeer)]);
const bundle = await build({ bundle: true, write: false, format: "iife", platform: "browser", target: "es2022", stdin: {
  resolveDir: process.cwd(), contents: `
    import { nativeOwner } from "./dist/api/livetree/closed/browser-native.js";
    import { link_node_to_dom, unlinkNode } from "./dist/api/livetree/utils/node-map-helpers.js";
    import { empty_portable_document_stylesheet } from "./dist/internal/css/portable-document-stylesheet.js";
    globalThis.proveCustody = ([root, proposed, other, expanded], detached) => {
      const metrics = {};
      const state = root => ({doc:{root, subjects:[], css:empty_portable_document_stylesheet()}});
      const native = nativeOwner(document, metrics);
      const current = () => {};
      native.install(state(root), undefined, current);
      if (detached) {
        const external = document.implementation.createHTMLDocument("independent owner");
        const set = Element.prototype.setAttribute;
        let captured, refused = false;
        try {
          Element.prototype.setAttribute = function(name, value) {
            set.call(this, name, value);
            if (name === "id" && value === "detached-probe") {
              captured = this;
              external.adoptNode(this);
            }
          };
          native.install(state(expanded), [{mapPath:path=>path}], current);
        } catch (cause) {
          refused = String(cause.cause?.message ?? cause.message).includes("qualified successor");
        } finally { Element.prototype.setAttribute = set; }
        return { refused, remainedExternal: captured?.ownerDocument === external,
          detached: captured?.parentNode === null, inserted: document.querySelector("#detached-probe") !== null };
      }
      const mount = document.documentElement;
      const editor = document.querySelector("#editor");
      const peer = document.querySelector("#peer");
      link_node_to_dom(other, mount);
      let rootGuarded = false;
      try { native.conceal(() => { mount.style.display = "none"; }); }
      catch { rootGuarded = mount.style.display === ""; }
      unlinkNode(other);
      const independent = document.createElement("span");
      independent.textContent = "free";
      editor.appendChild(independent);
      link_node_to_dom(other, independent);
      let qualificationGuarded = false;
      try { native.verify(); } catch (cause) { qualificationGuarded = cause.message.includes("foreign custody"); }
      native.conceal(() => mount.style.setProperty("display","none","important"));
      const steps = [{ mapPath(path) {
        const mainChildren = [0,0,1,0,0,0];
        return path.length > mainChildren.length && mainChildren.every((segment,i)=>path[i]===segment)
          ? [...mainChildren,1-path[mainChildren.length],...path.slice(mainChildren.length+1)] : path;
      } }];
      let recoveryError;
      try { native.install(state(proposed), steps, current, true); }
      catch (cause) { recoveryError = String(cause.cause?.message ?? cause.message); }
      const result = { rootGuarded, qualificationGuarded, recoveryError, sameOrder:editor.nextElementSibling === peer,
        connected:independent.isConnected && independent.parentNode === editor, contents:independent.textContent };
      unlinkNode(other);
      return result;
    };
  `,
}});
async function observe(detached, expected) {
  let observed;
  const browser = await withChrome(async c => {
    await c.command("Page.enable");
    await c.command("Runtime.enable");
    const body = '<!doctype html><html><head></head><body><main><div id="editor" contenteditable="true"></div><p id="peer">next</p></main></body></html>';
    await c.command("Page.navigate", { url: "data:text/html," + encodeURIComponent(body) });
    for (let i = 0; i < 100; i++) {
      if (await c.evaluate("Boolean(document.querySelector('#editor'))")) break;
      await new Promise(resolve => setTimeout(resolve, 20));
    }
    await c.evaluate(bundle.outputFiles[0].text + "\ntrue");
    observed = await c.evaluate("proveCustody(" + input + "," + detached + ")");
    assert.deepEqual(observed, expected);
  });
  return { ...observed, browser: browser.version };
}
const sharedMap = await observe(false, { rootGuarded:true, qualificationGuarded:true,
  recoveryError:"Native write lost its qualified predecessor.",
  sameOrder:true, connected:true, contents:"free" });
const adopted = await observe(true, { refused:true, remainedExternal:true, detached:true, inserted:false });
await writeFile(process.argv[2], JSON.stringify({ sharedMap, adopted }, null, 2) + "\n");
