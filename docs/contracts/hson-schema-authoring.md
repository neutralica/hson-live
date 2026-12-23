# Authoring a Data Schema

A Data Schema has one declaration object with exactly one `root` expression. Write reusable definitions as `def:Name Expression` and refer to them as `^{Name}`. Names are case-sensitive governed identifiers. A reference resolves anywhere in the same declaration, including forward and productive recursive references. Write the root last for readability.

~~~hson
<hson:schema:data <
  def:Name <string>
  root <
    'name' ^{Name}
    'country' "US"
    'age' optional <number int min=0>
  >
>>
~~~

Single-quoted member names decode to ordinary Data keys. Definition names and member keys have independent roles. Duplicate keys after decoding are errors. Members retain their authored order in the definition. Validation accepts instance keys in any order. A member is required unless it has the `optional` flag. An exact literal constrains a value and supplies no default.

## Objects and expressions

An expression beginning with an angle and a single-quoted name is an object. `<>` is the empty closed object. Objects reject unmatched keys unless they declare a wildcard `any Expression`. The wildcard can occur before or after named members. `<'any' <string> any <number>>` has a required string key named `any` and permits numeric extras. `<any <any>>` accepts any object and `<any>` accepts any Data value. Even an unrestricted root must be written explicitly.

| Expression | Meaning |
| --- | --- |
| `<any>`, `<null>`, `<boolean>` | Primitive domain or unrestricted Data |
| `<number int min=0>` | Numeric constraints `int`, `min`, `max`, `over`, `under` |
| `<string minlen=1>` | Text constraints `len`, `minlen`, `maxlen`, `prefix`, `suffix`, `contains`, `alphabet` |
| `"ready"`, `-0`, `true`, `null` | Exact finite primitive values |
| `^Name`, `^{Name}` | Lexical Schema reference |
| `<array minlen=1 ^{Name}>` | Repeated item, with optional length and bare or configured `unique` constraints |
| `<tuple [<string>, <number>]>` | Ordered positional items, with optional length constraints |
| `<oneof [<number>, "auto"]>` | At least two distinguishable alternatives |
| `<join [^Named, <'other' <boolean>>]>` | At least two object contributions |
| `<ref ^Base 'kind' "slider">` | Narrow a named Schema with one constraint body |

Use `[...]` or `«...»` for expression lists, with commas and an optional trailing comma. Alternatives use the existing conservative distinguishability proof. Overlapping primitives, overlapping exact alternatives and object variants without a required distinguishing string tag can fail that proof. Numeric constraint values are bare Hson numbers. A braced operand contains one Hson Data value, for example `unique={<by "slot" cases [["A", ["left"]]]>}`.

## Composition and refinement

~~~hson
<hson:schema:data <
  def:Identity <'id' <string>>
  def:Settings <'kind' <oneof ["slider", "knob"]> 'value' <number>>
  def:Control <join [^{Identity}, ^{Settings}]>
  def:Slider <ref ^Control 'kind' "slider" 'value' <number min=0 max=100>>
  root <array ^{Slider}>
>>
~~~

Join lays out members in contributor order and closes the result unless a contributor supplies one wildcard. It rejects conflicting names, including identical contributions and diamonds. A single wildcard governs every final unmatched key. Composition retains value-level recursive references and rejects eager shape cycles. A `oneof` contribution distributes the join across its object alternatives. Multiple `oneof` contributions form an ordered product, with the rightmost contribution varying fastest. Every branch must satisfy the join rules, and the resulting alternatives must pass the usual distinguishability proof. The reader and compiler bound expansion before verifying the result.

A `ref` expression specializes its named subject. It takes one subject reference followed by one constraint body. Single-quoted members can form that body directly, as in the example. A scalar or nested Schema expression also works. Use the expression under a definition or root, in a member, or as an item, alternative or join contribution. Keep omitted constraints. Supply equal or stronger constraints and reject explicitly weaker constraints or contradictions. The Schema diagnostic relates a rejected constraint to its inherited source. A mentioned optional member can become required. Required members stay required, and refinement cannot add named members or open a closed object. Nested objects, collection rules and item Schemas narrow under the same rule. Inherited recursive references keep their original targets, and refining across alternatives requires explicit branches. Independent conjunctions that exceed the normalized model, including incompatible uniqueness and independent `contains` predicates, require a different design.

## Independent Schemas

Interpolate a Data Schema handle into a complete definition expression in a tagged template.

```ts
const RecipeSchema = Hson.schema`
  <hson:schema:data <
    def:Prep ${PrepSchema}
    def:Cocktail ${CocktailSchema}
    def:Import ${ImportSchema}
    root <oneof «^Prep, ^Cocktail, ^Import»>
  >>
`;

const ProductSchema = Hson.schema`
  <hson:schema:data <
    def:Base ${BaseSchema}
    def:Vendor ${VendorSchema}
    root <join «^Base, ^Vendor»>
  >>
`;
```

The tag receives the Schema handles directly. Each alias contributes its validating expression and reachable private definitions. Private names cannot capture or be captured by local names, and internal recursion keeps its original targets. The original handles still certify independently. Importing the same portable definition reuses its relocated private definitions. The compiler can generate proof when it establishes each supplied Schema through immutable source bindings.

## Portable definitions and migration

Migrate `def:Slider ref=^Control <'kind' "slider">` to `def:Slider <ref ^Control 'kind' "slider">`. Lexical references use `^Name` or `^{Name}`. Use definition clauses, implied objects, scalar literals, and `oneof` in place of the former `defs`, `object`, `exact`, and `union` operations. An old Data declaration with an omitted root needs an explicit intended expression. Query `pick` and the Document Schema `<hson:schema:document any>` keep their own contracts.

`Hson.schema.fromHson(schema.toHson())` reconstructs the verified portable definition. Portable text retains `type`, optional `defs`, and `root` in order, with the existing normalized descriptors. Equivalent complete ordered definitions share identity. Reordering members or changing unused definitions can change identity. Authoring positions and expansion provenance are separate from the portable definition.
