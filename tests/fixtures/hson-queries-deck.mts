import { Hson } from "../../src/index.ts";

// Deck's slide and column definitions with representative slides from its authored data.
const slide = Hson.document`
<section hson:part data:slide=%{slide} class="slide"
  <hson-part @:title part:optional at=components/title title=^{slide.title}/>
  <hson-part @:subtitle part:optional at=components/subtitle subtitle=^{slide.subtitle}/>
  <div class="columns"
    <hson-part @:column1 at=components/column blocks:data=^{slide.column1}/>
    <hson-part @:column2 part:optional at=components/column blocks:data=^{slide.column2}/>
    <hson-part @:column3 part:optional at=components/column blocks:data=^{slide.column3}/>
  />
  <hson-part @:footer part:optional at=components/footer footer=^{slide.footer}/>
/>`;

const column = Hson.document`
<div @:column hson:part part:optional data:blocks=%{blocks} class="column"
  <hson-part for:each=^{blocks} at=^{each.kind} block:data=^{each}/>
/>`;

const activeSlide = Hson.query`
<hson:query
  data:slides=?{deckData «slides»}
  num:current=?{deckState «currentSlide»}
  <pick for::ix=^{slides} where={ix IS current}>
>`;

export const deck = {
  deckData: { access: "private", json: { secret: "PRIVATE_DECK_DATA", slides: [
    { id: "title", title: "view == state", footer: "title", internal: "PRIVATE_SLIDE_FIELD", column1: [
      { kind: "heading", content: "An introduction to Hson, hson-live, and related subsystems" },
      { kind: "paragraph", content: "Pip Hanson, October 2026" },
    ] },
    { id: "intro", title: "Hson", footer: "intro", column1: [
      { kind: "heading", content: "Hson" },
      { kind: "paragraph", content: "### Hypercontent Structured Object Notation" },
      { kind: "heading", content: "hson-live" },
      { kind: "paragraph", content: "a full-stack 'live' web authoring environment built on Hson" },
    ] },
    { id: "hson", title: "H.S.O.N", footer: "hson", column1: [
      { kind: "paragraph", content: "Hson is a notation that expresses both JSON and HTML" },
    ] },
    { id: "html-syntax", title: "HTML <=> Hson", footer: "hson : html", column1: [
      { kind: "heading", content: "HTML <=> Hson" },
      { kind: "paragraph", content: "Hson resembles pared-down HTML." },
    ], column2: [
      { kind: "paragraph", content: "HTML:" },
      { kind: "code", language: "html", content: "<parent>child</parent>" },
      { kind: "paragraph", content: "Hson:" },
      { kind: "code", language: "hson", content: '<parent "child"/>' },
    ] },
  ] } },
  deckState: { access: "private", json: { currentSlide: 0 } },
  components: { access: "private", parts: {
    slide: { kind: "document", document: slide },
    column: { kind: "document", document: column },
    title: { kind: "document", document: Hson.document`<h1 @:title hson:part "%{title}"/>` },
    subtitle: { kind: "document", document: Hson.document`<h2 @:sub hson:part "%{subtitle}"/>` },
    heading: { kind: "document", document: Hson.document`<h1 @:heading hson:part data:block=%{block} event:click "^{block.content}"/>`,
      css: { color: "navy" }, events: { click: Hson.event`<hson:event on:click host:READ_BLOCK <>>` } },
    paragraph: { kind: "document", document: Hson.document`<p @:paragraph hson:part data:block=%{block} "^{block.content}"/>` },
    code: { kind: "document", document: Hson.document`<pre @:code hson:part data:block=%{block} <code language=^{block.language} "^{block.content}"/>/>` },
    footer: { kind: "document", document: Hson.document`<footer @:footer hson:part "%{footer}"/>` },
    navigation: { kind: "document", document: Hson.document`<nav @:nav hson:part id="navigation"
      <button id="next" event:click "Next"/>
      <button id="invalid" event:click-invalid "Invalid"/>
      <button id="denied" event:click-denied "Denied"/>
    />`, css: { margin: "7px" }, events: {
      click: Hson.event`<hson:event on:click host:NEXT_SLIDE <>>`,
      "click-invalid": Hson.event`<hson:event on:click host:INVALID_SLIDE <>>`,
      "click-denied": Hson.event`<hson:event on:click host:DENIED_SLIDE <>>`,
    } },
  } },
  presentation: { queries: { activeSlide } },
  page: { access: "shared", document: Hson.document`
    <html <head <title "Deck"/>/> <body <main @:page id="page"
      <hson-part @:current at=components/slide slide:data=?{presentation/activeSlide}/>
      <hson-part @:navigation at=components/navigation/>
    />/>/>` },
} as const;
