# LANG03-A independent review

Candidate 5535d03a9618c77fcb62937cbc264033b3d6eaf7, tree
0041b9b48b7d42e50843667c455c8fdfc15851f1. Integrated baseline
81590d6ecc242e9e39f012589962ce40f5047923. Candidate checkout was clean at
entry and exit. Review used existing builds and source tests. No candidate
files were changed.

## Disposition

Withhold editor clearance pending two targeted corrections. The reviewed
runtime cases cleared. The findings below concern evidence and completion
emitted at predicate operand boundaries.

1. **Query completion masks a reached operator slot.** At the caret in
   `<hson:query arr:rows=?{x} <pick for:r=^{rows} where={true|`,
   invoke `complete_query_predicate` with the caret removed from the string.
   It offers the already complete `true` instead of the expected `IS`.
   The first inclusive range match in
   `src/internal/editor-introspection/predicate.ts` prefers the closed
   operand over the zero-width operator fact at the same boundary. With
   one separator space it offers `IS`. The Event counterpart offers
   ` IS ` at the original boundary. Give the reached operator fact
   priority at that offset and assert both the insertion and edit range.
2. **Immediate invalid scalar punctuation loses the reached operand fact.**
   Observe the prefixes `<hson:query arr:x=?{x} <pick for:r=^{x} where={true IS [`
   and `<hson:event on:key:down when={true IS [`. Both readers report open,
   left, and confirmed operator, then omit the occupied, unconfirmed right
   operand. The same omission occurs in the left position and at several
   immediate token barriers such as `]`. The bare scalar scanner throws
   before the predicate can report occupancy. The ED10-B producer seam
   should distinguish the reached malformed operand from an empty slot or
   an unreached role. Record the occupied point without granting an edit
   over competing punctuation. Runtime rejection already works.

## Evidence

- Direct cutover probe with a Boolean local named `true` and an iterator
  member named `null` rejected `true IS null` with the migration diagnostic.
  `true IS false` was accepted, and `^{true} IS true` parsed as explicitly
  distinct lexical and literal operands. The same probe rejected a Query
  `^{true?}` operand, an incoming `%{true}` operand, a former unwrapped
  binding, and a nonfinite numeric token. It preserved signed zero and
  literal reference-looking text.
- The source tests for LANG03-A, authored Queries, browser-maintained Queries
  and selective composition passed 35/35. That matrix exercises canonical
  order, quoted keys and numeric indexes, present scalar admission,
  rollback, identity continuity, optional Event paths, invalid receivers,
  descriptor round trip, and template-slot rejection.
- An independent closed continuation probe selected the second object from
  a compiled-style pick with literal `-0` and member path `["0"]` and
  rejected the same path encoded as `[0]`. The browser-maintained lane's
  test matrix additionally exercised both operand positions, path errors
  and literal scalar distinctions.
- Independent portable plan checks accepted a two-native-lookup guard in
  front of an ordered control and rejected withheld predicate capability,
  native reads after debounce, a conflicting native family, and a missing
  left lookup. The shipped source test exercised two-lookup extraction and
  static absent-right folding through a canonical descriptor.
- The separate structural-editing run passed 124/125 with the three focused
  source suites. The one failure reproduced on the integrated baseline
  with the same pre-existing mixed Scratchpad assertion for
  `<article title="?{store|}" hson:part broken= />`.
- The ED10-B closure record describes production reached-role evidence,
  explicit unknowns, separate recovered physical ownership and protected
  UTF-16 correspondence. Review compared the shared predicate producer
  and its consumers against those seams. The investigated regressions
  were reproducible without graphical VS Code. Full graphical and hosted
  transport qualification were outside this review.
