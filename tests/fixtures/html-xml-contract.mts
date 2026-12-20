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
  ['<svg xmlns:x="urn:x"><x:g x:data="valid"/></svg><article>suffix</article>',
    root(elem(
      { ...named("svg", elem({ ...named("x:g"), $_attrs: { "x:data": "valid" } })), $_attrs: { "xmlns:x": "urn:x" } },
      named("article", elem(str("suffix"))),
    ))],
  ['<parsererror xmlns="http://www.w3.org/1999/xhtml">authored</parsererror>',
    root(elem({ ...named("parsererror", elem(str("authored"))), $_attrs: { xmlns: "http://www.w3.org/1999/xhtml" } }))],
  ['<parsererror xmlns="http://www.mozilla.org/newlayout/xml/parsererror.xml">authored</parsererror><article>suffix</article>',
    root(elem(
      { ...named("parsererror", elem(str("authored"))), $_attrs: { xmlns: "http://www.mozilla.org/newlayout/xml/parsererror.xml" } },
      named("article", elem(str("suffix"))),
    ))],
];

export const htmlXmlRejected = [
  "<p><b>crossed</p>",
  "<ul><li>one<li>two</ul>",
  "<p/><!-- dangling",
  "<p/><!-- invalid -- comment -->",
  "<p>&unknownEntity;</p>",
  "<p>&#0;</p>",
  "<svg><x:g/></svg>",
  "<svg><x:g/></svg><article>suffix</article>",
  '<svg><g x:id="unbound"/></svg><article>suffix</article>',
  '<svg><g xmlns:x="urn:x"><x:path/></g><x:circle/></svg><article>suffix</article>',
  '<svg xmlns:x="urn:x"><x:g:child/></svg><article>suffix</article>',
  '<svg xmlns:x="urn:x"><x:g></x:g extra></svg><article>suffix</article>',
  '<svg xmlns:x="urn:x"><x:g></x:g/></svg><article>suffix</article>',
  '<svg xmlns:x=""><x:g/></svg><article>suffix</article>',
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
  ['<svg xmlns:x="urn:x"><x:g x:data="valid"/></svg><article>suffix</article>',
    root(elem(named("article", elem(str("suffix")))))],
  ['<parsererror xmlns="http://www.mozilla.org/newlayout/xml/parsererror.xml">authored</parsererror><article>suffix</article>',
    root(elem(named("article", elem(str("suffix")))))],
  ['<p><div id="kept">kept</div></p>',
    root(elem(named("p", elem({ ...named("div", elem(str("kept"))), $_attrs: { id: "kept" } }))))],
  ['<svg><g/></svg><article id="safe"><a href="java&#x73;cript:unsafe" target="_blank">kept</a></article>',
    root(elem({ ...named("article", elem({
      ...named("a", elem(str("kept"))), $_attrs: { rel: "noopener noreferrer", target: "_blank" },
    })), $_attrs: { id: "safe" } }))],
  ['<button title="  two  spaces " class=" a  a " data-ws=" &#9;&#10;&#13; " onclick="removed"/>',
    root(elem({ ...named("button"), $_attrs: { title: "  two  spaces ", class: " a  a ", "data-ws": " \t\n\r " } }))],
  ['<a href=" &#9;https://example.test/path " target="_SELF" rel="  alternate  "/>',
    root(elem({ ...named("a"), $_attrs: { href: " \thttps://example.test/path ", target: "_SELF", rel: "  alternate  " } }))],
  ['<a target="_blank" rel="  NOOPENER&#9;noreferrer  "/>',
    root(elem({ ...named("a"), $_attrs: { target: "_blank", rel: "  NOOPENER\tnoreferrer  " } }))],
  ['<a href="&nbsp;https://example.test/path" target=" _self " rel="noopener&nbsp;noreferrer opener"/>',
    root(elem({ ...named("a"), $_attrs: { target: " _self ", rel: "noopener\u00a0noreferrer noopener noreferrer" } }))],
  ['<img src=" https://example.test/a.png " srcset=" https://example.test/a.png 1x,&#9;https://example.test/b.png 2x "/>',
    root(elem({ ...named("img"), $_attrs: {
      src: " https://example.test/a.png ", srcset: " https://example.test/a.png 1x,\thttps://example.test/b.png 2x ",
    } }))],
  ['<img alt="kept" src="&nbsp;https://example.test/a.png" srcset="https://example.test/a.png 1x,&nbsp;https://example.test/b.png 2x"/>',
    root(elem({ ...named("img"), $_attrs: { alt: "kept" } }))],
];

export const htmlAttributeRoundTrips: readonly (readonly [sourceType: "hson" | "html", source: string, complete: HsonNode])[] = [
  ["hson", '<svg title=" a\r\n  b\t " viewBox="0\r 0 12 16"/>',
    elem({ ...named("svg"), $_attrs: { title: " a\n  b\t ", viewBox: "0\n 0 12 16" } })],
  ["html", '<button title="  two  spaces " class=" a  a " data-ws=" &#9;&#10;&#13; "/>',
    elem({ ...named("button"), $_attrs: { title: "  two  spaces ", class: " a  a ", "data-ws": " \t\n\r " } })],
  ["html", '<button title="a\r\nb\rc\td" disabled=""/>',
    elem({ ...named("button"), $_attrs: { title: "a\nb\nc\td", disabled: "" } })],
  ["hson", '<button title="  two  spaces " class=" a  a " data-ws=" \\t\\n\\r "/>',
    elem({ ...named("button"), $_attrs: { title: "  two  spaces ", class: " a  a ", "data-ws": " \t\n\r " } })],
  ["html", '<button xmlns:p="urn:p" p:X xml:SPace DISABLED/>',
    elem({ ...named("button"), $_attrs: { "xmlns:p": "urn:p", "p:X": "p:X", "xml:SPace": "xml:SPace", disabled: "disabled" } })],
  ["hson", '<button title="" class="" data-status="ready"/>',
    elem({ ...named("button"), $_attrs: { title: "", class: "", "data-status": "ready" } })],
  ["hson", '<input disabled="" value=""/>',
    elem({ ...named("input"), $_attrs: { disabled: "", value: "" } })],
  ["html", '<input value=" " disabled/>',
    elem({ ...named("input"), $_attrs: { value: " ", disabled: "disabled" } })],
  ["html", '<button title="" data-empty="" disabled/>',
    elem({ ...named("button"), $_attrs: { title: "", "data-empty": "", disabled: "disabled" } })],
  ["html", '<article a:b=" " style=""/>',
    elem({ ...named("article"), $_attrs: { "a:b": " ", style: "" } })],
  ["html", '<svg><g title=""/></svg>',
    elem(named("svg", elem({ ...named("g"), $_attrs: { title: "" } })))],
  ["html", '<svg><foreignObject><p title=" "/></foreignObject></svg>',
    elem(named("svg", elem(named("foreignObject", elem({ ...named("p"), $_attrs: { title: " " } })))))],
  ["html", '<g xmlns="http://www.w3.org/2000/svg"><path title=""/><foreignObject><p title=" " disabled/></foreignObject></g>',
    elem({ ...named("g", elem(
      { ...named("path"), $_attrs: { title: "" } },
      named("foreignObject", elem({ ...named("p"), $_attrs: { title: " ", disabled: "disabled" } })),
    )), $_attrs: { xmlns: "http://www.w3.org/2000/svg" } })],
  ["html", '<s:g xmlns:s="http://www.w3.org/2000/svg"><path title="" class=""/></s:g>',
    elem({ ...named("s:g", elem({ ...named("path"), $_attrs: { title: "", class: "" } })),
      $_attrs: { "xmlns:s": "http://www.w3.org/2000/svg" } })],
  ["html", '<main xmlns:p="urn:p"><p:node title="" p:value=""/><p p:value="" title=" "/></main>',
    elem({ ...named("main", elem(
      { ...named("p:node"), $_attrs: { title: "", "p:value": "" } },
      { ...named("p"), $_attrs: { title: " ", "p:value": "" } },
    )), $_attrs: { "xmlns:p": "urn:p" } })],
];
