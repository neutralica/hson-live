import type { IGrammar } from 'vscode-textmate';
import { produce_document_diagnostics } from './document-diagnostics.js';
import { AppearanceSpanCache, type ConstructSpan } from './appearance-spans.js';
import { allowsOverride, type Construct, type Context } from './appearance-constructs.js';

export type AppearanceExample = { text: string; context: Context; authoringMode?: "data"; spans: readonly ConstructSpan[] };

const sources = [
  '<article "Hello"/>',
  '<a meta:title="Intro" disabled/>',
  '<article hson:part num:x=%{amount} --scale=?{state «scale» OR 0} <hson-part lib:at=lib/card :scale:num=^{x}/>/>',
  "<hson:schema:data <def:Id <'id' <number min=0>> def:Strict ref=^{Id} <'id' <number min=1>> root <join [^{Strict}, ^{Id}]>>>",
  '<catalog <title "Book" colors «1,2» enabled true nothing null>>',
  '<hson:event on:click :qty:num=42 {local:save()}>',
  '<hson:event on:pointer:down once :x:num=^{pointer.clientX} :y:str=%{label} :z:data={<label null>} {local:deck-move()}>',
  '<hson:event on:click :arg:str=^{row.0?} {host:go()}>',
  '<hson:event on:formdata :field:str=^{formdata:get("email")} {host:save()}>',
  `<hson:schema:data <def:Age <number int min=0> def:User <'age' ^{Age}> root ^{User}>>`,
  '<hson:schema:document any ..>',
  '<hson:schema:data <root ^{Missing}>>',
  '<p hson:part data:r=%{r} "^{r.\"exact key\"}"/>',
  '<p hson:part num:d=?{local:measure() OR 0} "^{d}"/>',
  '<p hson:part event:go={<hson:event on:key:down {local:go()}>}/>',
  '<hson:query data:slides=?{deckData «slides»} num:current=?{deckState «currentSlide»} <pick for::ix=^{slides} where={^{ix} IS ^{current}}>>',
  '<section @:deck hson:part part:optional data:user=%{who} "^{user.title?}"/>',
  '<section <hson-part lib:at=cards/slide :id:num=?{state «ix»}/>/>',
  '<a "^{row.0}"/>',
  '<ul hson:part data:items=%{items} <li for:item=^{items} "^{item}"/>/>',
  '<a "one\\ntwo"/>',
  '<a "one\\qtwo"/>',
  '<a hson:part "one\\qtwo"/>',
  '// A note',
  '<a title="one\\ntwo"/>',
  '<a title="one\\qtwo"/>',
  '<entry "one\\ntwo">',
  '<entry "one\\qtwo">',
  '<article // A note\n "Hello"/>',
  '<catalog < // A note\n title "Book">>',
].sort((left, right) => left.length - right.length);

/** Each sample and its highlight come from the same raw editor classifier. */
export function buildAppearanceExamples(grammar: IGrammar) {
  const cache = new AppearanceSpanCache();
  const examples = new Map<string, AppearanceExample>();
  const dataRecovery = '<entry "one\\qtwo">';
  for (const [text, authoringMode] of [...sources.map(text => [text, undefined] as const), [dataRecovery, 'data'] as const]) {
    const uri = 'untitled:Hson Appearance Example.hson';
    const document = {text, fileName: 'sample.hson', languageId: 'hson', authoringMode,
      mixedScratchpad: authoringMode === undefined ? true as const : undefined};
    const invalid = produce_document_diagnostics(document).length > 0;
    const spans = cache.getConstructs(grammar, {...document, languageId: 'hson', uri, fileName: 'sample.hson', version: 1}, authoringMode ?? 'all');
    cache.clear();
    for (const span of spans) {
      const context = span.foregroundContext ?? span.context;
      const construct = span.foregroundFrom ?? span.construct;
      const recovery = construct === 'invalid.character' || construct === 'schema.reference';
      if (invalid !== recovery || authoringMode && context !== authoringMode) continue;
      const example = {text, context, authoringMode, spans};
      if (span.foregroundFrom !== undefined) continue;
      const key = construct + '/' + (allowsOverride(construct, context) ? context : 'base');
      if (!examples.has(key)) examples.set(key, example);
      const fallback = construct + '/fallback';
      if (!examples.has(fallback)) examples.set(fallback, example);
    }
  }
  return (id: Construct, context: Context) => examples.get(id + '/' + context) ?? (context === 'base' ? examples.get(id + '/fallback') : undefined);
}
