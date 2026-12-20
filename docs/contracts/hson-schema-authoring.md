# Authoring a Schema 2.0 Data definition

These examples use the public Data Schema declaration. The compiler lowers declarations to an ordered definition for certification and transport.

## Objects and names

A bare operation selects a Schema expression. Inside an `object`, one pair of angle brackets encloses all the application members in encounter order. Each single-quoted name starts a member. The next sibling name or the map’s closing `>` ends it. Double quotes enclose string operands and text constraints. Write numeric constraints as bare finite Hson numbers.

```hson
<hson:schema:data <object <
  'name' <string>
  'age' optional <number int min=0>
  'active' <boolean>
>>>
```

This closed object requires a string `name` and a boolean `active`. An `age`, when present, must be a nonnegative integer. The member owns `optional`. The `number` expression owns the ordered headers `int` and `min=0`. Put headers before their owner’s expression or literal. The reader records a name standing alone as a distinct member with an absent body. Schema lowering requires each object member and definition to have one type expression.

Nested objects use the same production.

```hson
<hson:schema:data <object <
  'address' <object <
    'city' <string>
    'state' <string>
  >>
>>>
```

Names such as `'content'`, `'ref'`, `'object'`, `'members'` and `'defs'` all declare application properties. HSON name escapes are decoded before checking for duplicate names within each map. A duplicate is reported at its second occurrence. An unquoted `any` inside an object map admits unmatched keys. Follow it with a type expression to constrain their values. For example, `<object <'title' <string> any <number>>>` requires a string `title` and accepts other keys with numeric values.

## Root composition and references

A `data` declaration may contain one `defs` clause followed by one root expression. Both are optional. Write the clauses directly in that order. A single clause is the direct structural body. When both are present, the root owns their ordered sequence. The definitions use the same open-object boundaries as properties.

```hson
<hson:schema:data
  <defs <
    'Score' <number int min=0 max=100>
  >>
  <ref "Score">
>
```

Here the bare `ref` selects the definition named by its string operand. Every Data expression can also appear directly at the root, for example `<hson:schema:data <number int min=0>>` or `<hson:schema:data <array <string>>>`. Only a named object member can be optional. `<hson:schema:data>` and `<hson:schema:data <any>>` both describe any Data value. `<hson:schema:data <object <>>>` describes an empty closed object.

The portable definition returned by `toHson()` starts with `schema "hson:schema"`, then `type`, optional `defs`, and `root`. An omitted authored root emits `root "any"`. For example, `<schema "hson:schema" type "data" root <array "string">>` certifies arrays of strings. The expression `<schema "hson:schema" type "data" root <object <array "string">>>` certifies objects with a required string member named `array`. Each `object` operation takes an ordered member map and preserves application keys and their authored source ranges.

## Expressions and operands

| Expression | Body | Headers |
| --- | --- | --- |
| `any`, `null`, `boolean` | Absent | None |
| `number` | Absent | `int`, `min`, `max`, `over`, `under` |
| `string` | Absent | `len`, `minlen`, `maxlen`, `prefix`, `suffix`, `contains`, `alphabet` |
| `exact` | One finite Data primitive, including null | None |
| `ref` | A definition-name string | None |
| `object` | Ordered named members and an optional wildcard | Members may carry the bare `optional` flag |
| `array` | One expression | `len`, `minlen`, `maxlen`, bare or configured `unique` |
| `tuple` | An HSON array of positional expressions | `len`, `minlen`, `maxlen` |
| `union` | An HSON array of branches | None |

Tuple positions and union alternatives are ordered expression groups. Both HSON array spellings, `[...]` and `«...»`, take comma-separated items and allow a trailing comma. This declaration uses both operations.

```hson
<hson:schema:data <object <
  'position' <tuple [<number>, <number>]>
  'label' <union [<string>, <number>, <null>]>
>>>
```

`exact` accepts a finite primitive Data value such as `<exact -0>`, `<exact null>` or `<exact "">`. A bare `null` is a literal operand. The reader distinguishes absent content from null, the empty Data object `<>`, the empty array `[]` and the empty string `""`. In an `object` or `defs` map position, `<>` supplies a present empty member map.

A braced header operand contains one ordinary HSON Data value. For example, `unique={<by "slot" cases [["A", ["left"]]]>}` configures array uniqueness. HSON whitespace, `//` comments, quoted-name escapes and source coordinates follow the existing scanner. Quoted numeric headers preserve the sign of zero when lowered. The compiler checks operand domains, references and union distinguishability. The fixtures include complete [configured uniqueness](../../tests/fixtures/schema-2.0/authored/D11.hson) and [Deck](../../tests/fixtures/schema-2.0/authored/D10.hson) declarations.

## Using a declaration

```ts
import { Hson, hsonLiveMap } from "hson-live";

const Counters = Hson.schema`<hson:schema:data <object <
  'title' <string>
  any <number int min=0>
>>>`;
const Page = Hson.schema`<hson:schema:document any>`;

const app = hsonLiveMap.create({
  counters: { json: { title: "Today", visits: 3 }, schema: Counters },
  page: { document: Hson.document`<main "Today"/>`, schema: Page },
});
const title = app.data.must("counters").at(["title"]).snap();
```

The tag takes a substitution-free declaration. Compiler diagnostics identify half-open UTF-16 ranges in the authored source. Use `Hson.schema.fromHson(schema.toHson())` to reconstruct a serialized portable definition. The public Document declaration is permissive. Rich Document authoring is deferred.
