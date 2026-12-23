# Hson Language for VS Code

The Hson extension recognizes official `Hson.canonical`, `Hson.data`, `Hson.document`, and `Hson.schema` tagged templates by TypeScript import binding, including aliases. It uses the existing Hson grammar for highlighting and syntax diagnostics, and preserves the established formatter, structural editing, format-on-save, Markdown `hson` fences, and local application runner.

Intentional negative fixtures in `.ts` and `.tsx` can assert a normal Hson document diagnostic with a standalone host comment:

```ts
// @ts-expect-error Tagged substitutions exclude objects.
// @hson-expect-error HSON_INTERPOLATION_CANONICAL_STATIC_TYPE
Hson.canonical`${{}}`;
```

The exact code is required, with no trailing explanation. The comment targets the unique discovered Hson member template in the immediately following variable, expression, return, or throw statement; whitespace and comments may intervene. Function/class bodies are excluded from target selection; multiple regions reachable in ordinary expression structure fail the expectation. Each directive consumes one matching diagnostic owned by that template, leaving diagnostics owned by nested authored regions and other diagnostics visible. Repeated directives require distinct occurrences. Missing expectations report `HSON_EXPECT_ERROR_UNUSED`; malformed directives report `HSON_EXPECT_ERROR_INVALID`, both as Errors on the comment, including orphan comments before closing tokens. Uncoded and generic `TRANSFORM_ERROR` diagnostics remain visible. Whole-file diagnostic ignore does not disable expectation failures. This mechanism does not cover either separate Schema diagnostic pipeline, other host languages, or command-line checks.

Schema authoring is centered on a direct `Hson.schema` tagged declaration with optional genuine Schema handles at whole definition expressions. The packaged `hson-schema` tool keeps private compiler evidence in the current `.hson/` project; the extension uses an equivalent in-memory view for unsaved text. Application code uses `HsonFromSchema<typeof Schema>` for proven Data carriers or canonical Document text, and `JsonFromSchema<typeof DataSchema>` for a data Schema's readonly JS/JSON-shaped value projection. The lower-level `HsonDataValue<S>` and `HsonDocument<S>` remain available. The Schema analyzer can validate direct Data assignments. Value positions treat ordinary strings as literal Data; the official `Hson.data.fromSource()` binding explicitly admits JSON/Hson. Part `.write()` receives values directly; authored template attributes use `value.toHson()` to serialize a carrier. Unknown expressions supply advisory evidence. `Hson.document` returns `HsonAuthored`; direct authored-to-`HsonDocument<S>` assignment is not proved. Use `schema.certify(candidate)` for canonical Document admission and Schema proof.

Schema-aware diagnostics, completion, definitions, references, rename, and hover use the shared Schema compiler and local source facts. Schema Watch and Check call the workspace's installed `hson-schema` executable; they do not execute application code in the extension host. Dynamic certification is `schema.certify(candidate)`. A LiveMap library may establish its governing Schema at construction or tighten a family-top contract with a direct `map.data.must("name").schema.use(Schema)` or `map.doc.must("name").schema.use(Schema)` statement. The shared compiler/editor view inserts a type-only flow proof after supported direct calls, so subsequent getter, path, endpoint, and mutation types update immediately without changing emitted JavaScript.

Part authoring uses compiler-owned static source facts from supported official
`create`, Locus `create`/`resume`/`admit`, and local `admit` calls.
Contextual completion suggests collection/member coordinates, connector argument
names, and `%{name}` spellings using the production grammar's source ranges.
Structured receiving declarations use `data:local` / `doc:local`; argument
completion emits `parameter:data` / `parameter:doc`. Navigation targets the local
name after the receiving colon, and legacy directionality gets migration diagnostics.
Suggestions from imported/aliased inventories can be possible rather than certain.
Static reference diagnostics require a sufficiently complete, eligible receiving
candidate; unknown or dynamic inventories are not treated as missing definitions.
These tools neither execute application code nor prove future runtime registry
membership. See the [Part contract](contracts/styled-part-composition.md) for the
actual receiving grammar, deferred invocation, and namespace rules.

See the [extension README](../editors/vscode-hson/README.md) for commands and setup, and the [Schema contract](contracts/hson-schema-mvp.md) for authoring and proof.
