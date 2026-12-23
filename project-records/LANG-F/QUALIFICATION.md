# Exact cumulative qualification evidence

## Identity and execution

The tested commit and tree match the [completion report](REPORT.md). The ordinary receipt and local integration record are under `.git/integration-reports/ac206d35df4d4880a53c099991c1ff952d447890/attempt-IhQ6n3/`. The receipt has six successful preparation commands, seven successful grouped witnesses and positive process and checkout completion. The integration record points to the exact ledger blob `8087df19013e3ca2aade1ad2f7b9c29b53ae4db7`. LANG-F reused the exact ordinary receipt.

The fresh checkout used private root and editor dependencies from their lockfiles, Node 22.20.0 and npm 11.7.0 on Darwin arm64. Browser tests used isolated headless Chrome profiles. Read-only sibling captures were copied before qualification. The historical byte-pinned worksheet verified 269 authored blocks and nine groups, with all 13 verdict-ledger controls passing. The historical qualification inventory verified all 435 rows. The receipt and original local integration record retain their original hashes.

`npm run check:extended` passed the root, editor and editor-test builds, then stopped at `check:entrypoints` with exit 2. All other stages were unreached by that invocation. LANG-F executed the same remaining stage inputs separately with the repository process-group supervisor and positive native file terminals. [Recorded independent stages](terminals.json). The seven non-public entrypoint projects passed independently.

## Correspondence

| Scope | Fresh and retained evidence |
| --- | --- |
| Grammar and structural invariants | All LANG00, LANG01-A/B, LANG02, LANG03 and LANG05 focused files passed, together with the LANG06 operand/coordinate/outgoing sets. The active authored corpus, Binary positive and rejection cases, and Node ingress QUID boundaries passed in the separate extended tail. The broader tagged-template file has an inherited diagnostic expectation described below. |
| Schema composition and interpolation | The production Schema suite passed 42 and the cutover passed 13. The focussed LANG01-B file passed 12 and covers ordered product, narrowing, nominal independent imports, recursion, limits and portable round trips. Packed compiler project passed all 28 declared checks with TypeScript 5.9.3. Compiler watch passed 30 native results including current proof withdrawal and recovery. The independent analyzer and editor-view files passed 26 and 45 declared checks respectively. |
| Typed binding, Query and Event semantics | Shared predicate, scope, optionality, explicit or inferred sends, structured Data, currency and stale-result controls passed in the focused LANG02/03/06 files. The exact ordinary receipt covers native LiveHost and Window/Worker trust. The independent extended tail passed native placement, executable Queries, hosted continuation, ordinary/standing/visitor execution, Part-result and Deck browser tests. The supplemental native canonical Events aggregate passed the Programme B prefix and later stopped at a quoted-Data pointer fixture, detailed below. |
| First-class Parts, inline HsonCss and Document | The LANG05, structured Part CSS and Part CSS evidence suites passed. Document composition completed 109 groups each in Node and an actual Worker. Native scoped CSS, JavaScript-disabled styled first paint, selector restore/move/retire and 21 JavaScript-enabled portable graft assertions passed in `scripts/run-document-ssr-subjects-browser.mjs`. The qualified Locus restoration of an actual LANG01-B save remains in the LANG05 review record. |
| Maintained composition and portable contracts | The independent library stage recorded 23/25 file passes, including scoped/selective composition, maintained text/Data, receiving Data, passive observation, replay and identity/effects. The native selected tests passed CSS reconciliation, continuation/recovery and Deck. Three continuing-occurrence checks remain failing, with matched pre-LANG05 results. Portable Event outcome controls passed 13, including historical identity and detached-versus-hosted admission. |
| Production-backed editor and compiler | Exact ordinary Restricted Mode adapter, stock tsserver, compiler watch and independent full stock-tsserver acceptance passed. The separate full source editor run passed 8/9 files, the built editor run passed 8/12 files and Local App passed 2/2. Structural editing, built fixtures and whole-declaration diagnostics limit cumulative editor correspondence. |
| Application specimens | Full Canon certification by migrated authored and reconstructed portable Schemas passed on 109 prep, 223 import and 51 cocktail records, also one record at a time. The migrated existing definition emitted the same 6,317 portable bytes in length as LANG01-B. Three negative mutations rejected in both validators. Deck passed the complete 18-slide, 72-block sample and five negative controls. The Deck definition digest remains `883b4ca8d8b5258e2512c8e8497ae9ec97136a8d07167989764416b6c51a10d7`. The four captured input hashes match [LANG01-B](../LANG01-B/REPORT.md#migration-and-application-replay). Its independent-import and manually distributed comparisons and LANG01-A's expanded/composed DAW Schema comparison remain historical evidence. |
| ARCH/ECO and TK | The exact dependency and graph control suite passed 13. Exact built bundle sizes and emitted receiver exclusions reproduced. HTTP completion/HTTP2, compiler watch, Local App and stock closed runtime controls passed in the separate extended tail. SSR memory evidence carries over from the byte-identical LANG05 production and qualification inputs. Designated archive, installation, graphical and periodic obligations remain with TK. |

The focused replay passed 26 files with 279 native results in those files. One additional file failed. The focused runner selected `tests/lang*.test.mts`, the two LANG06-A1 browser-optional and execution-currency source files, production and cutover Schema, tagged templates, Data, portable Event outcomes, Document composition, and the two Part CSS suites. The independent tail retains the ordered stage arguments and terminal counts in `terminals.json`. All overlapping suites describe their own denominators.

## Failure witnesses

### Extended public entrypoint and tagged-template expectations

`tests/entrypoints/public/public-entrypoints.ts:655` reports `TS2578: Unused '@ts-expect-error' directive.` The next line is `Hson.event` with a partial `local:${"RUN"}` substitution. The public tag accepts a substitution parameter so a whole Event can be supplied under LANG05. The partial form still fails in the runtime and Hson diagnostics with `HSON_TAGGED_TEMPLATE_REQUIRED`. The TypeScript directive explicitly expected the retired substitution-free signature. The unchanged `@hson-expect-error` separately asserts Hson rejection of the partial slot.

The tagged-template suite, `tests/hson-tagged-template.full.test.mts:215–230`, reports 22 passing native results and two failing entries, one of which is the enclosing test. It reproduced on `76193385a295acb4e069d06ef1f2ce21810ad065`. The loop applies Event and Schema tags to the complete JavaScript template segments for `"${"x"}"` and expects the old tag-admission error for both. A direct check on both cuts confirms that Event returns the expected tagged-template code while Schema refuses with `Invalid Hson Schema` and the underlying “Expected a literal <hson:schema:data declaration” diagnostic. The protected Schema admission path introduced in LANG01-B routes the inappropriate slot onward to Schema qualification. Preserve the current refusal and the malformed-segment controls during any fixture adjudication.

### Supported whole-declaration interpolation receives false editor errors

The built runtime returns the same authored value when a complete Event or Query occupies its whole slot. The production-backed editor diagnostic entry point reports `HSON_TAGGED_TEMPLATE_REQUIRED` over `${event}` and `${query}`, with the messages “Hson.event requires a substitution-free tagged template.” and “Hson.query requires a substitution-free tagged template.” The corresponding whole Part and Document cases in the same fixture admit without editor diagnostics. Partial Event and Query substitutions still refuse in both lanes. The false reports come from `editors/vscode-hson/src/tag-admission.ts:187–194`, which rejects either family before checking the slot.

Replay from the built checkout with `node --import=tsx --input-type=module`:

~~~js
import { resolve } from "node:path";
import { Hson } from "./dist/hson-authoring.js";
import { produce_document_diagnostics } from "./editors/vscode-hson/src/document-diagnostics.ts";

const event = Hson.event`<hson:event on:click {local:RUN()}>`;
const query = Hson.query`<hson:query ?{state «title» OR "Fallback"}>`;
console.log(Hson.event`${event}` === event, Hson.query`${query}` === query);
const text = [
  'import { Hson } from "hson-live";',
  'const event = Hson.event`<hson:event on:click {local:RUN()}>`;',
  'const query = Hson.query`<hson:query ?{state «title» OR "Fallback"}>`;',
  'Hson.event`${event}`;',
  'Hson.query`${query}`;',
].join("\n");
const diagnostics = produce_document_diagnostics({
  fileName: resolve("tests/lang-f-witness.ts"), languageId: "typescript", text,
});
for (const issue of diagnostics) {
  console.log(issue.code, text.slice(issue.range.start, issue.range.end), issue.message);
}
~~~

### Maintained occurrence continuity on supported paths

The same three witnesses failed on exact main and on the nearest integrated pre-LANG05 cut `76193385a295acb4e069d06ef1f2ce21810ad065`, tree `6f28e0ea72fa711cc80e894645d995ef7cb7fc7f`. Each ran with its own cut's authoritative authored spelling. These failures were already present before first-class Part declarations. They affect cumulative qualification of the maintained layer. LANG01-B is the earliest failing cut established by this comparison. ECO06 retained a positive full extended result at its earlier cut.

| Exact main witness | Expected / observed |
| --- | --- |
| `tests/livemap-maintained-deck.test.mts:798` | After compound moves and writes across transparent Query and nested forwarding origins, the first adjacent row should reuse `bRow`'s lifetime. The actual lifetime is a different object. The file passed 17/18. |
| `tests/livemap-complete-iterator.test.mts:774` | Moving equal-valued outer rows with nested scalar ordinals should publish a `move-content` operation. The operation list is empty. The file passed 36/37. |
| `scripts/run-livemap-occurrence-data-browser.mjs` with `tests/browser/livemap-occurrence-data.entry.mjs:153` | The iterated one-owner display should retain its native text and output peers across Event updates. The assertion fails with `display continuity iterated`. The earlier flat, nested and pair branches reached their correspondence checks. |

### Structural editing fixture correspondence

The pre-LANG05 comparison passed all 121 structural editing checks. Exact main passed 117 of 121 in the full editor source run. The following four implemented test expectations still address retired Part source spellings or a retired Part head extraction.

| Test in `editors/vscode-hson/tests/structural-editing.test.ts` | First nonpassing expectation |
| --- | --- |
| Line 80 · maintained reference navigation pairs | Line 93 expects guillemet pairing in an incomplete legacy `p hson:part` header. |
| Line 1436 · twelve ED10-C1 recovery witnesses | The `part bare same line` case uses a legacy flagged root. It reaches the new Part head diagnostic before its original protected-slot expectation. |
| Line 1494 · interrupted element endings | The failed Part fixture uses `<main hson:part …` and expects the original tentative closer roles. |
| Line 1716 · Part layout and forwarded operands | Formatting reaches the assertions for expected children and indentation. The fixture then searches for `<'section'` at line 1737 in formatted first-class source, takes an empty slice and fails admission with `HSON_DOCUMENT_EMPTY`. |

Keep the earlier ED10-C recovery evidence and the four nonpassing current terminals. This run has no positive terminal for those four checks on current valid syntax.

### Built editor fixture correspondence

The exact pre-LANG05 run of `npm run test:editor-node-built` passed all 12 files. Exact main passed eight files. Four files report ten failed native assertions after LANG05 introduced the first-class Part head.

| File in `editors/vscode-hson/tests` | Failed assertions |
| --- | --- |
| `ed01-constructs.built.test.ts` | One construct test searches for the declaration prefix after the native element suffix. It reaches the following connector's `part.invocation` span. |
| `ed10-d2-appearance.built.test.ts` | One AP-07/AP-09 sample still expects quotes around the now unquoted `section` suffix. |
| `house.built.test.ts` | One scope assertion selects the first `part:` in the new declaration and expects the directive color role. The observed role is `hsonDeclaration`. |
| `source-revision.built.test.ts` | Seven cases fail. The cases cover quoted-root ownership, Event Data closing and insertion ranges, attached operands, protected literal recovery, CRLF presentation and unfinished literal ranges. The first failures arise at legacy flagged Part bodies or offsets based on the former native opener, including `<main` and `<div` in first-class authored source. |

The affected checks remain open in cumulative built-editor qualification. The independently reproduced false whole-Event and Query diagnostics involve supported complete input and have their own defect record.

### Supplemental types

`npm run build:schema-fixtures` passed on both cuts. `npm run check:tests` passed on the pre-LANG05 cut and returned exit 2 on exact main. The new `parse_authored_document_library` result can carry an authored `CssMap`. The existing composition harness inputs expect the portable `hson-document-css-2` ordered entry record, so treating the full authored result as a composition input now fails TypeScript checking.

| Exact call site | TypeScript diagnostic |
| --- | --- |
| `tests/browser-maintained-query.test.mts:173` | TS2345 when supplying the parsed Part to `document_authoring.compose`. |
| `tests/part-optional-parameters.full.test.mts:123` | TS2322 when returning the authored connector from the parse callback. |
| `tests/part-optional-parameters.full.test.mts:205` | TS2322 at the Event-attachment composition callback. |
| `tests/part-optional-parameters.full.test.mts:257` | TS2322 at the final optional-parameter composition callback. |

The four diagnostics concern the private authored/portable stylesheet boundary exercised by test helpers. The exact production and editor builds passed. No public API redesign follows from this harness failure.

### Supplemental structured carriers

The native canonical interactions script first completed the called Programme B check and later stopped in `checkPointerEvents` at `tests/browser/canonical-interactions.acceptance.html:436–440`. The connector supplies `:slide:data="<index -0>"`. The receiving Event reads `^{slide.note?}` from that string and reports `Invalid Part path ^{slide.note?} in "parts/control" at [0,0,0]`. The retired quoted structured fixture cannot supply an object under LANG06's adopted transport. The native script has an overall failing terminal. The exact pre-LANG05 comparison reproduced the same exception on the same quoted Data operand.

The supplemental Parts-members raw-graph test reports `Invalid Part path ^{d.title} in "parts/optional" at [0]` before the Worker lane. Fresh execution reproduced the same error on exact main and LANG01-B. The earlier LANG05 comparison retains the original disposition. It exercises detached raw-graph reconstruction with missing source evidence. The owner's review accepts that architectural boundary, leaves the raw fixture nonpassing and withdraws the LANG06-A2 implementation transfer.

## Economy evidence

The exact production test `tests/production-dependency-boundary.editor-dist.test.mts` emitted Endpoint Echo 303,355 raw / 89,977 gzip B and strict Locus 1,195,421 raw / 362,132 gzip B. Direct `build_hosted_bootstrap` builds reproduced ordinary 866,124 raw / 259,531 gzip-9 B, public 1,215,075 raw / 367,480 gzip-9 B and stock closed 324,953 raw / 102,929 gzip-9 / 88,327 Brotli B. The closed profile assertions omit unneeded execution paths. Input checks use positive bytes-in-output in the build metafile.

The final [LANG05 candidate](../LANG05/REPORT.md#economy) and integrated main differ only in the LANG05 report and ledger. Its four-scale and near-limit SSR memory results apply unchanged. [LANG06-A1](../LANG06-A1/R1.md#resource-measurements), [LANG06-A2](../LANG06-A2/REPORT.md#economy) and [LANG01-B](../LANG01-B/REPORT.md#economy) supply the comparable late-stage distribution series. [ECO06](../ECO06/MEASUREMENTS.md) retains the preceding ARCH/ECO capability-specific links and memory controls.

Earlier distributions used different implementation cuts and in some cases different link profiles. LANG00 remediation records the original-to-cleared change for the then economical receiver (100,541 B gzip-9 in both), ordinary hosted (247,762 → 249,812) and full browser (352,257 → 354,111). LANG02 keeps the receiver at 100,541 B and moves ordinary/full hosting to 250,297 and 354,693 B. Earlier reader signals stay with ECO, including LANG02's matched 9–10% sample increase, LANG03's 22.82 → 25.47 ms workload and LANG04's 397.14 → 422.57 ms workload with unchanged tokenizer consumption. These are distinct workloads. LANG01-A measured built editor and plugin contributions of +8,221 and +8,562 gzip-9 B for its own cut. Those are built JavaScript increments. Existing npm and VSIX historical measurements and their respective scopes remain in the older records.

## Prior exact evidence

| Delivered increment | Retained source and evidence |
| --- | --- |
| LANG00 | Integrated `748b6e151352eb411afb9d60fea5bd45a9a318b0`, `attempt-EYWPOz`. Shared grammar record on `codex/lang00-a-records:project-records/LANG00-A/REPORT.md` and consolidated clearance at `audit-reports/lang00-a-remediation-2026-12-20/REPORT.md`. |
| LANG02 and LANG03 | Integrated `81590d6e` and `a48b6f9f`, `attempt-KaAJCE` and `attempt-GaC9uW`. Independent and economy evidence on `records/LANG02-A:project-records/LANG02-A` and `records/LANG03-A:project-records/LANG03-A`. |
| LANG04 | Integrated `e8d9c906`, `attempt-zNDGEc`. Reviewed fixed-receiver behavior, paired native witnesses and reader costs at `audit-reports/lang04-a-2026-12-20/REPORT.md`. Reuse is scoped to the recorded placement and continuity profiles. |
| LANG01-A | Integrated `1fa7eeec`, `attempt-UC9RGW`. Active corpus migration and historical evidence boundary in [SCHEMA-CORPUS](../LANG01-A/SCHEMA-CORPUS.md). Independent and application qualification at `audit-reports/lang01-a-2026-12-21.md`. |
| LANG06-A1 and A2 | Integrated `f070d744` and `0db7177c`, `attempt-5UwocD` and `attempt-rtSfJ6`. [LANG06-A1-R1](../LANG06-A1/R1.md) supersedes intermediate open implementation results. [LANG06-A2](../LANG06-A2/REPORT.md) preserves the original transfer history. |
| LANG01-B and LANG05 | Integrated `76193385` and `ac206d35`, `attempt-1FKbsb` and `attempt-IhQ6n3`. [LANG01-B](../LANG01-B/REPORT.md) retains the review and late fixture successor. [LANG05](../LANG05/REPORT.md) identifies the production cut preceding the records-only delta. The exact LANG05 integration receipt records the final owner disposition. |
