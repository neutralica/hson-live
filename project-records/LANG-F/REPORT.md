# LANG-F programme completion report

**Closure candidate for owner decision.** LANG00–06 implementation is integrated. The exact ordinary receipt passed. Cumulative qualification found open failures in editor correspondence and maintained occurrence continuity, and the extended gate stopped at a stale public type assertion. Formal closure remains pending.

| Integrated identity | Value |
| --- | --- |
| Local main commit | `ac206d35df4d4880a53c099991c1ff952d447890` |
| Tree | `607c87a68c657caca34f541447f6907a62f4f5bf` |
| Ordinary certification | `attempt-IhQ6n3`, scope `hson-integration-v1`, 13 successful commands, exact-tree verification and checkout removal |
| Exact receipt SHA-256 | `5538733e149fa0902fb44f58f89cf14a213b025260117bfa08c6d010095a2f10` |
| Integration record SHA-256 | `e675374ff7e7ea33aa46c711b4e91505e62162a9b3c70f9fc60bb7c10332ce58` |

The original cross-family investigation aimed to share grammar and operand evidence, retain each consumer's ownership and evaluation phase, make Data Schema composition practical for real applications, align authoring tools with production and preserve portable representations and maintained lifetimes. The integrated increments deliver the decisions below. The initial investigation is retained at `audit-reports/lang-cross-family-2026-12-19.md`.

## Final authored language and migration

| Objective | Integrated decision and migration |
| --- | --- |
| Shared grammar and structure · LANG00 | Readers share lexical framing, quotation, delimiters and source spans while each family qualifies its own operands. The contentless `..` terminator preserves existing required-body and ownership rules. Quoted attribute whitespace admits physical tab and line endings, with physical CR and CRLF normalized to LF. Preserve the single-content and reserved-name rules and use a complete authored declaration. |
| Data Schema expressions · LANG01-A/B | A group has one explicit validating `root`. Use `def:Name`, `^Name` or `^{Name}`, implied closed objects, exact literals and `oneof` in place of the former authored wrappers. `join` lays out ordered members, distributes through distinguishable object alternatives and checks every branch for collisions and expansion limits. Replace `def:Name ref=^Base …` with `def:Name <ref ^Base …>`. Refinement retains omitted constraints and original recursive targets, rejects weakening and checks supplied and inherited ranges. A genuine independently authored Data Schema may occupy a whole definition-expression slot in a tagged template. The compiler proves imports through immutable source bindings. Portable Schema definitions keep their normalized vocabulary and existing reconstruction contract. [Schema authoring](../../docs/contracts/hson-schema-authoring.md) · [LANG01-B](../LANG01-B/REPORT.md) |
| Scalars, predicates and direction · LANG02/03 | Use bare finite numbers and Booleans in governed types, including the decimal timing form where applicable. Quoted text produces strings and bare whole references preserve kind, including signed zero. Quote native attribute strings as usual. Query `where` and Event `when` take scalar literals or explicit reads around `IS`. Spell former lexical names explicitly. Query takes the first eligible candidate and retains rollback on a rejected pick. Event guards act in source order and preserve earlier native operations, information publication and executable applications. [Declarative language](../../docs/hson-declarative.md) |
| Maintained operands and presence · LANG04/06 | Fixed receiving interfaces qualify lexical, maintained, Event and executable-result operands where the receiving family permits them. Optional absence, fallback, incompatible data and current or stale settlement keep their distinct outcomes. Use `type:local` for declarations and `:parameter:type=value` for explicit sends. Use bare whole typed locals for inference and keep explicit kinds for direct maintained sends to a dynamically chosen receiver. Use braced HsonData or a whole typed reference for structure. Quoted JSON is string Data. [LANG06-A1](../LANG06-A1/R1.md) · [LANG06-A2](../LANG06-A2/REPORT.md) |
| Coordinates and shorthand · LANG06-A2 | Use bare `lib:at=member` with optional `lib=library`, or `lib:at=library/member`, and preserve ordinary native `at`. Standalone `^name` and `%name` may omit braces in eligible slots. Keep braces inside strings and for complex paths, exact quoted keys and fallback. Dot indices are numeric where admitted. Keep the existing maintained and executable frames. Regenerate authored source with current producers before restoring stored cuts that use retired operand syntax. [Part argument direction](../../docs/contracts/part-argument-direction.md) |
| First-class Parts, inline style and contextual interpolation · LANG05 | Use `<hson:part:element …/>` for a Part definition, with a quoted suffix where its native name needs one. Keep existing connector, typed receiving and `.write()` behavior. A direct `<hson:style {<…>}/>` or `<hson:style {${data}}/>` contributes qualified scoped CSS before native child indexing. A whole declaration or an explicit attachment or Data slot uses the appropriate family reader. Preserve authored source boundaries around interpolated values. A whole established string binding forwards equivalently as a bare reference or a whole quoted presentation. Persisted legacy flagged Part state has a specifically qualified Locus save-restoration path. Fresh definitions use the new head. [LANG05](../LANG05/REPORT.md) |

Portable Data, plain Document interchange and portable Schema reconstruction retain their existing admission and identity contracts. Generated QUIDs remain runtime-local. The owner explicitly ruled generic Transform Node and structural JSON reconstruction of **declarative source** out of scope and withdrew the LANG06-A2 transfer. Use authored Parts, Documents and their supported producers where receiving semantics depend on operand provenance. The detached raw-graph Parts-members witness remains a recorded baseline failure under the LANG05 disposition.

## Cumulative qualification

[Exact evidence and failure witnesses](QUALIFICATION.md) records the fail-fast gate, separately executed stages and independent historical evidence. The focused grammar, Schema, binding, Part/CSS and portable Data/Document tests establish substantial current correspondence. The Canon and Deck Schema replay used input bytes matching LANG01-B, including 383 recipes and 18 slides with 72 blocks. The DAW two-branch qualification is retained from LANG01-A.

The ordinary receipt remains valid evidence for its four groups. The extended replay stopped at `TS2578` in the public entrypoint fixture. Standalone Event and Query whole-declaration interpolation succeeds through the built runtime and receives an incorrect substitution-forbidden editor diagnostic. The independent extended tail exposed occurrence lifetime, move replay and native peer continuity failures on supported authored paths. These checks prevent an unqualified completion claim. See [exact evidence and dispositions](QUALIFICATION.md#failure-witnesses).

## Production and distribution economy

The source census uses tracked line additions/removals across each increment's implementation window. It counts `src` and editor `src` and `syntaxes`. Tests, scripts, records, generated files and documentation are outside this count. The chronological full-tree interval includes other programmes.

| Increment and Git range | Runtime +/− | Editor source and grammar +/− | Net |
| --- | ---: | ---: | ---: |
| LANG00 `52c35fad..748b6e15` | 780 / 205 | 197 / 73 | +699 |
| LANG02 `748b6e15..81590d6e` | 249 / 169 | 22 / 11 | +91 |
| LANG03 `81590d6e..a48b6f9f` | 478 / 172 | 104 / 11 | +399 |
| LANG04 `a48b6f9f..e8d9c906` | 817 / 198 | 0 / 0 | +619 |
| LANG01-A `6368d371..1fa7eeec` | 945 / 140 | 40 / 17 | +828 |
| LANG06-A1 `3fb50b74..f070d744` | 979 / 240 | 0 / 0 | +739 |
| LANG06-A2 `f070d744..0db7177c` | 479 / 193 | 53 / 97 | +242 |
| LANG01-B `0db7177c..76193385` | 477 / 151 | 128 / 50 | +404 |
| LANG05 `76193385..ac206d35` | 384 / 247 | 20 / 16 | +141 |
| Sum of implementation windows | | | **+4,162** |
| Full interval `52c35fad..ac206d35`, including intervening work | 14,586 / 7,610 | 3,637 / 1,820 | **+8,793** |

| Linked distribution, bytes | Before LANG06-A1 | After A1 | After A2 | After LANG01-B | Exact integrated |
| --- | ---: | ---: | ---: | ---: | ---: |
| Endpoint Echo, default gzip | 86,680 | 88,726 | 89,823 | 89,824 | **89,977** |
| Strict Locus, default gzip | 355,386 | 359,016 | 360,880 | 360,878 | **362,132** |
| Stock closed hosted, gzip-9 | 102,715 | 102,778 | 102,930 | 102,930 | **102,929** |
| Ordinary hosted, gzip-9 | 255,526 | 257,136 | 258,480 | 258,480 | **259,531** |
| Public hosted, gzip-9 | 362,073 | 364,952 | 366,485 | 366,485 | **367,480** |

Endpoint Echo is **23 bytes below** the strict 90,000 B ceiling. Under the strict inequality only 22 additional bytes fit. That margin is a constraint for future development. Strict Locus is 6,508 B below 368,640 B. Stock closed hosting retains its existing profile. The exact production dependency suite passed and emitted-input inspection confirms that ordinary receiving omits the authored serializer and Document adapter, and stock closed hosting omits Part execution, executable graph, Query-result and visitor machinery.

The final LANG05 four-scale and near-limit SSR memory evidence applies to the integrated tree. Moderate RSS growth was 70.09 MiB at 6,290,754 encoded bytes against 190 MiB. Near-limit growth was 481.94 MiB at 62,915,858 bytes against 725 MiB. The historical paired reader and completion costs remain with ECO. [Economy evidence and comparability](QUALIFICATION.md#economy-evidence)

## Remaining scope and ownership

[Obligation reconciliation](OBLIGATIONS.md) accounts for each inherited open or deferred item and the new exact-baseline findings. Existing ownership remains with QUAL, TK, ED10, ARCH02, LiveHost, ECO and the respective language or planning owners.

Owner decisions reserve DP09 Schema association and propagation, Schema registries and related definition transport, multiple Schema validation entry points, broader Schema expressiveness, declarative Library and Locus configuration, LiveHost and Application API redesign, broader public TypeScript API redesign, and unrelated maintained structural composition for separately commissioned work. Dynamic receiving-interface-derived kinds also remain deferred. Existing typed lexical and explicit dynamic sends remain supported.

The candidate contains only programme and qualification records. Acceptance of formal closure and disposition of the open LANG findings rest with the owner.
