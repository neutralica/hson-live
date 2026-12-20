# GFX01 maintained HTML and SVG attributes

## Baseline

The review base is `dcf08b58e2fbb10320b3d5587cad3a2a2714f7ae`, the integrated local and remote-tracking main at assignment start. The foreground checkout had an owner edit to `agents.md` and an untracked `docs/hson-events-reference.md`. The installed foreground distribution identified compiler input `5627ea6e92b0ca9a2cb747b77609c414f2541`. Receiver size comparisons use a clean build of the review base.

| Source | Parser and composition | Subsequent realization |
| --- | --- | --- |
| `title=?{settings «value»}` | Parser rejected the bare ordinary operand. | No consequence. |
| `title="Value ?{settings «value»}"` | Composed from authority Data. | Authority update changed the realized Document attribute. |
| `title="X: ^{n}, Y: ^{m}"` | Composed from maintained authority-backed locals. | Both positions updated on an authority edit. The ordinary browser had no matching attribute result receiver. |
| `"X: ^{roundedX}, Y: ^{roundedY}"` | Composed with both executable fallbacks. | The ordinary browser's executable output was linked only when every fragment used one result path. Independent executable producers were left unlinked for this slot. |
| `style="--intensity: ?{settings «value» OR 0}"` | Parsed as a quoted field, then rejected at Part admission. | No style consequence. |
| A reference in a `<style/>` body | Parsed as text, then rejected at Part admission. | No style consequence. |
| `css:--intensity=?{settings «value» OR 0}` | Rejected as a bare operand in the baseline. | No CSS association. |

The relevant retained work includes the BL completion record at `6c896135:project-records/BL-COMPLETION/REPORT.md`, the implementation of reviewed passive visitor attributes at `88457aba`, and the first lexical result interpolation at `7dd9ecf4`. The CSS contracts derive from the [structured Part stylesheet contract](../../docs/contracts/styled-part-composition.md), the [LiveTree CSS reference](../../docs/livetree/api-css-manager.md), and the retained P11 III-B owner decisions. The working-tree gate, broader coverage, and exact certification are distinct under [the qualification policy](../../docs/tooling-validation.txt).

## CSS investigation and owner decisions

- Quoted inline style is one opaque attribute. Static and imperatively managed structured inline bags are the other existing representation of that same node-owned attribute. Exact HSON preserves the representation. HTML serializes either to native CSS text. Structured operations already support individually named ordinary and custom properties. They validate declarations before canonical storage and need an editable bag. Opaque text requires an explicit clear or replacement before using structured property operations. [Inline CSS contract](../../docs/livetree/api-css-manager.md)
- `CssMap` and raw Part `stylesheet` contributions already provide scoped native rules. Structured contributions have an authored owner and eligible subject paths. Raw contributions are ordered opaque text. They flow through the existing stylesheet companion, static rendering, scoped receiving, and retirement. A browser-time scalar should use existing ownership and selective realization instead of rewriting a raw sheet. [Part stylesheet contract](../../docs/contracts/styled-part-composition.md)
- Native inheritance is enough for a custom property on the graphical Part root to drive descendants. The ordinary hosted witness maintains `data-intensity` on the occurrence and uses static `--intensity: attr(data-intensity type(<number>), 0)` on that element. An SVG descendant consumes it in the ordinary `opacity` declaration. The custom property and the ordinary declaration remain browser CSS. The fallback is native CSS, independently of HSON source selection. [CSS Values and Units](https://www.w3.org/TR/css-values-5/#attr-notation), [CSS custom properties](https://www.w3.org/TR/css-variables-1/)
- Maintained whole-style interpolation would give the single style attribute to one recipe. Its updates would replace the declaration text, with effects on any declarations sharing that attribute. It is adequate for deliberate whole-attribute ownership after an explicit language decision. A structured association provides additional value when a specific property must be independently owned, updated or retired. CSSOM `setProperty` and `removeProperty` already supply native mutation primitives, including custom property case sensitivity. They can also reserialize the declaration block. [CSSOM declaration APIs](https://www.w3.org/TR/cssom/#the-cssstyledeclaration-interface)
- For a property-level design, use the existing structured declaration model and maintained scalar evaluation. Qualify one normalized property slot, value and optional priority. Decide what happens when a property is already supplied by an authored declaration, two maintained uses collide, an opaque inline style is present, or an external writer edits the same property. Explicitly define aliases and shorthand overlap, then test removal, cascade fallback, rollback, scoped retirement, and snapshots. Browser CSS determines whether an admitted token sequence computes. For custom properties, inherited and registered behavior remains with the native cascade.
- Keep the typed attribute bridge available today where engine support is sufficient. Prefer a property-level association in a later language decision if independently maintainable declarations are an authoring requirement. The exploratory `css:--intensity=…` spelling has no style semantics in this candidate. No maintained declaration grammar or ownership contract was added.

A whole attribute write, CSSOM mutation, and scoped rule replacement have different invalidation ranges. The witness confirms visual computation and retention of the original stylesheet and subjects. It does not supply controlled comparative CSSOM latency or CPU figures. Such a comparison needs matched browser profiles and representative selector, inheritance, and frame workloads before making a performance claim.

## Implementation

- Bare maintained and lexical operands supply content attribute values inside a governed Part. Quoted values can mix literals, maintained choices, and several lexical references. Typed Part Event bindings retain their occurrence source. A scalar executable result can feed several consumers, including a receiving binding in a nested Part.
- Bare false and null omit the attribute. Bare true uses the HSON flag spelling. Quoted false stays text. An optional lexical path can remove one attribute and restore it on a later sample. Invalid present values reject before publication. An attribute name remains fixed by the authored receiver.
- The authority uses existing maintained recipes, scoped graph operations, and occurrence restoration. Ordinary Local App delivery sends qualified scalar destinations through its existing Query layout and Part execution permits. Independent executable results can now contribute to the same text slot.
- The existing native receiving planner writes only changed values. Fresh realization and incremental mutation share the foreign-attribute mapping used by HTML parsing in SVG. DOM properties keep their native reflection semantics. [HTML foreign attributes](https://html.spec.whatwg.org/multipage/parsing.html#adjust-foreign-attributes), [HTML form controls](https://html.spec.whatwg.org/multipage/input.html#the-input-element)

Examples and attribute conversion rules are in [the declarative reference](../../docs/hson-declarative.md#121-maintained-html-and-svg-attributes).

## Qualification

The [hosted Chrome test](../../tests/maintained-graphics.dist.test.mjs) uses an ordinary Local App definition and direct GET route. Loopback provisioning links the application's already registered browser Actions. Stock receiver measurements below are independent of this linked application.

- Script-disabled first paint has two complete SVG subjects and the fallback HTML, SVG, and CSS values. In the connected visit, a trusted ArrowRight on the range changes both a direct and a lexical button attribute. Moving the pointer over each SVG changes its circle geometry and the two-result text slot. A nested Part, a flag, a composed title, and the inherited CSS lighting effect also respond.
- Both Part occurrences, their HTML/SVG elements, text identity, and the stylesheet survive an authority transition. The transition changes radius, fill, transform, caption, and the default range value. The visitor-edited range keeps its native current value. The `xml:lang` attribute disappears and returns under its XML namespace. An invalid authority value rejects the transition.
- A real pointer move removes a flag and an optional attribute while the subject remains. Replacing the first Part retires its native subtree and restores its defaults. The second Part keeps its accepted position and its element. A fresh visit starts both at fallback values.
- A fault after a title write exercises compensation for that write and the earlier attribute write in the same native submission. Chrome observes both prior strings together. A real recovery request reopens the feed and subsequent trusted input publishes normally. The existing hard recovery path can construct fresh native peers after a realization fault.
- The [authority tests](../../tests/livemap-maintained-attributes.test.mts) cover signed zero, exact strings, appearance and removal, fault rejection, restoration from direct and serialized cuts, and ordinary attribute effects without content replacement.
- Existing Local App execution and reviewed styled visitor region tests passed. The source qualification batch covered maintained text and optional Part parameters, Query evaluation, Part source facts, Document attributes, and semantic cuts. The editor structural editing suite passed 101 checks. The native inline-style and Document CSS reconciliation controls passed, including 147 reconciliation checks.
- The supplemental headless Node inline-style fixture failed identically on the integrated and candidate source because its Mirror case requires a native Document. Its Chrome control passes.

The local measurement interval begins after both Parts are ready. It includes one keyboard change and one pointer position on each SVG. It observes no new HTTP requests or WebSocket frames, no authority revision or receiving authority update, and no native placement or allocation. The browser's internal local publication counter tracks accepted information and rendering. The application performs no visitor Data writes during this interval. The timing values below are one trace on one Chrome host.

## Boundaries

- Browser-local executable outputs in this assignment require existing scalar receivers. Local computation does not create a new element or alter stylesheet ownership. Independently reviewed visitor branches retain their existing passive attribute and execution-plan contracts.
- Mixed local and authority output uses the ordinary receiving grant for its linked source inputs. Unavailable input permissions can withhold execution. Browser CSS properties and custom properties use static or imperatively managed CSS plus the native attribute bridge until the owner chooses a maintained declaration contract.
- Foreign attribute behavior follows the supported HTML/SVG Document plan. This includes SVG case adjustment and the parser's XML, XMLNS, and XLink mappings. Property mutation and arbitrary XML namespace binding remain separate.

## Candidate and measurements

Implementation `54bbbd97050eeb86c1277834df07ace71cba8def`, tree `da1c86573a4d58ad08b8654f42eeb28822214b7b`, on `candidate/GFX01` in `/private/tmp/hson-gfx01`. The report is in a subsequent records-only commit. The ordinary four-part `npm run check` gate passed from the installed root and editor lockfiles. Exact certification and integration are reserved for independent review.

The implementation diff adds 398 and removes 145 production lines under `src`. The editor changes add 3 and remove 2 source lines. Tests add 306 lines including the editor test case and the hosted fixtures. Browser Local App linking adds 6 and removes 3 tooling lines. The declarative reference adds 48 lines.

Matched complete-module builds use Node 22.20.0, gzip level 9, and default Brotli. The baseline is a fresh build of `dcf08b58`. The candidate hosted generation record digest is `10483f00aab4291370ed2041cdea12b00b362b1e9c1b7557f0c440c7e0efcb61`.

| Receiver | Raw bytes | Gzip bytes | Brotli bytes |
| --- | ---: | ---: | ---: |
| Public | 1,140,655 → 1,143,180 (+2,525) | 343,734 → 344,451 (+717) | 282,316 → 282,880 (+564) |
| Ordinary | 809,805 → 810,885 (+1,080) | 241,780 → 242,116 (+336) | 202,143 → 202,344 (+201) |
| Stock closed | 317,275 → 317,987 (+712) | 100,102 → 100,301 (+199) | 86,141 → 86,430 (+289) |

Chrome 159.0.8154.112 recorded 22 graph operations, 16 attribute writes, 6 character writes, zero native placements and allocations, and zero authority updates during the local interval. The receiver measured 8.3 ms preparing the local composition, 0.2 ms in its local Query timing counter, and 2.9 ms in native realization over the interval. This sample characterizes the witness. A property-level CSS comparison needs a matched workload.

The foreground index, working edits and untracked owner documentation were preserved. The candidate's installed dependencies, build products and browser profiles were disposable. The tracked source and this record remain in the dedicated candidate.
