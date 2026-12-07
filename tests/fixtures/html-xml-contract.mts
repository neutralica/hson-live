import type { HsonNode } from "../../src/core/types.ts";
import { elem, named, obj, root, str, val } from "./html-source-producer-fixtures.mts";

const script = 'const x = "<b/> &amp; <!DOCTYPE html> <p hson:quid=1>";';

export const structuralHtmlHostNames = ["br", "input", "script", "style", "svg", "textarea", "title"] as const;

export const htmlXmlTrusted: ReadonlyArray<readonly [string, HsonNode]> = [
  ...structuralHtmlHostNames.map(name => [
    `<_hson_obj><${name}><_hson_val>-0</_hson_val></${name}></_hson_obj>`,
    root(obj(named(name, obj(val(-0))))),
  ] as const),
  ['<svg/><input disabled>', root(elem(named("svg"), {
    ...named("input"), $_attrs: { disabled: "disabled" },
  }))],
  ['<main><svg><linearGradient viewBox="0 0 10 10"/><foreignObject><DIV DATA-ID="kept"/></foreignObject></svg><b/></main>',
    root(elem(named("main", elem(named("svg", elem(
      { ...named("linearGradient"), $_attrs: { viewBox: "0 0 10 10" } },
      named("foreignObject", elem({ ...named("div"), $_attrs: { "data-id": "kept" } })),
    )), named("b")))))],
  ['<script>' + script + '</script>', root(elem(named("script", elem(str(script)))))],
  ['<style>.a::before { content: "<b/> &amp;"; }</style>',
    root(elem(named("style", elem(str('.a::before { content: "<b/> &amp;"; }')))))],
  ['<textarea><b hson:quid="literal"/>&amp;copy; &copy; &#x1F642;</textarea>',
    root(elem(named("textarea", elem(str('<b hson:quid="literal"/>&copy; © 🙂')))))],
  ['<title>&lt;b&gt; &eacute;</title>', root(elem(named("title", elem(str("<b> é")))))],
  ['<main data-note="<!DOCTYPE html> hson:quid">ok</main><!-- <!ENTITY x "unused"> -->',
    root(elem({ ...named("main", elem(str("ok"))), $_attrs: { "data-note": "<!DOCTYPE html> hson:quid" } }))],
  ['<main><![CDATA[<p hson:quid="literal"/> <!DOCTYPE html>]]></main>',
    root(elem(named("main", elem(str('<p hson:quid="literal"/> <!DOCTYPE html>')))))],
  ['<parsererror xmlns="http://www.w3.org/1999/xhtml">authored</parsererror>',
    root(elem({ ...named("parsererror", elem(str("authored"))), $_attrs: { xmlns: "http://www.w3.org/1999/xhtml" } }))],
];

export const htmlXmlRejected = [
  "<p><b>crossed</p>",
  "<ul><li>one<li>two</ul>",
  "<p/><!-- dangling",
  "<p/><!-- invalid -- comment -->",
  "<p>&unknownEntity;</p>",
  "<p>&#0;</p>",
  "<svg><x:g/></svg>",
  '<svg xmlns:x="urn:x" xmlns:y="urn:x" x:id="a" y:id="b"/>',
  '<svg xmlns="urn:one" xmlns="urn:two"/>',
  '<svg xmlns:bad="http://www.w3.org/XML/1998/namespac&#101;"/>',
  "<!DOCTYPE p SYSTEM 'urn:unused'><p/>",
  "<!DOCTYPE p [<!ENTITY x 'data'>]><p>&x;</p>",
  "<p/><?xml?>",
  "<?hson-source-complete?><?hson-source-complete-0?><p><i></p>",
  "<main><script>/*hson-raw:zz*/</script><p>visible</p></main>",
  "<main><svg><!--hson-text:zz--></svg><p>visible</p></main>",
] as const;

export const htmlXmlRejectedIdentity = [
  '<p/><script hson:quid="000000001">removed</script>',
  '<p/><svg><title><g hson:quid="000000001"/></title></svg>',
  '<p/><svg HSON:QUID="000000001"/>',
] as const;

export const htmlXmlUntrusted: ReadonlyArray<readonly [string, HsonNode]> = [
  ['<p><div id="kept">kept</div></p>',
    root(elem(named("p", elem({ ...named("div", elem(str("kept"))), $_attrs: { id: "kept" } }))))],
  ['<svg><g/></svg><article id="safe"><a href="java&#x73;cript:unsafe" target="_blank">kept</a></article>',
    root(elem({ ...named("article", elem({
      ...named("a", elem(str("kept"))), $_attrs: { rel: "noopener noreferrer", target: "_blank" },
    })), $_attrs: { id: "safe" } }))],
];
