# C06a · XML readers and empty HTML attributes

The shared source pass now checks XML qualified names, decoded namespace declarations, in-scope prefix bindings and duplicate expanded attribute names before the platform decoder. Chrome can omit a valid explicit `xmlns:xml` declaration as well as recovering an invalid empty prefix declaration. The common pass validates the declaration first and uses the existing private ordinary-attribute transit for the valid built-in case. The XML reader can use its built-in binding for `xml:lang` and other qualified attributes. The converter retains the explicit declaration in the canonical graph. Authored diagnostic-named elements are admitted under the same rules as other elements.

Serializer-owned ordinary HTML represents a true empty string with the character reference `&#32;`. The decoded space follows the existing value normalization to an empty string. Bare presence and explicit empty ingress keep their existing meanings. XML-context and style strings already retain literal empties. Their spelling is preserved. The narrow reference is part of Transform HTML transport. Browser realization and rendering use their existing separate path.

## Verification

| Run | Result |
| --- | --- |
| `node --import=tsx --test --test-concurrency=1 tests/html-source-producer.full.test.mts tests/hson-attribute-transport.full.test.mts` | Passed both files. 13 source producer and 29 attribute cases. The targeted matrix starts with authored Hson or supported HTML. JSON and Binary controls retain their actual producer wrappers. |
| Headless Chrome with the existing Window and real DedicatedWorker modules | Passed the isolated HTML/trust and attribute scope. 82 shared-contract Worker checks. The existing bundle assertion verified that only the Worker used the bundled headless XML reader. The source cases include active rejection on both trust paths, a valid suffix after a declared prefix, and an authored element in the diagnostic namespace. |
| Full `npm run test:transform-trust-ingress-browser` | Reached and completed the XML/Worker stage. It still fails in the inherited graft reentrancy family. The private driver used a JSON POST for large diagnostics. The standard driver's result URL exceeded its request bound, producing an apparent timeout. |
| Isolated inherited graft family in Chrome | Ran 114 cases with the five native lifecycle files at their pin, then at the C04a candidate. The same 73 IDs failed in both. Messages changed for some cases. Unmanaged graft cases still observed a nested operation completing. The candidate reported independent mapping overlap for some managed cleanup cases. These results remain scoped separately from C06. |

Private browser qualification used the compiled worktree assembled before the final combined build, with the affected Transform modules emitted from the measured source and the already configured Window bundle. It did not write an exact candidate certificate. The bounded browser results and the paired inherited graft outcomes are retained in [C06A-BROWSER.json](./C06A-BROWSER.json) and [C07-GRAFT-COMPARISON.json](./C07-GRAFT-COMPARISON.json). The full pin comparison with the corrected Transform files reached a stale native-predecessor failure during graft text editing before the isolated reentrancy block.

## Owner decision on other nonempty whitespace

The empty-string fix leaves arbitrary nonempty whitespace under the existing source normalization. Each row below starts with the actual Hson producer and uses its emitted markup. JSON and Binary preserve every admitted value.

| Admitted `title` | After HTML re-entry |
| --- | --- |
| `""` | `""` |
| `" "` | `""` |
| `" title "` | `"title"` |
| `"two  spaces"` | `"two spaces"` |

Run from an assembled checkout for a minimal executable comparison.

```js
import { hsonTransform } from "hson-live/transform";

function title(transform) {
  const graph = transform.toNode();
  const content = graph.$_tag === "_hson_root" ? graph.$_content[0] : graph;
  return content.$_content[0].$_attrs.title;
}

for (const value of ["", " ", " title ", "two  spaces"]) {
  const source = hsonTransform.fromHson("<button title=" + JSON.stringify(value) + "/>");
  const emitted = source.toHtml().serialize();
  console.log({ admitted: title(source), emitted,
    reentered: title(hsonTransform.fromTrustedHtml(emitted)),
    json: title(hsonTransform.fromJson(source.toJson().serialize())),
    binary: title(hsonTransform.fromBinary(source.toBinary().serialize())) });
}
```

The existing lexical normalization assigns the same result to multiple distinct decoded strings. Exact support for nonempty strings that change under normalization would need a distinct lexical spelling or a changed reader rule. The owner can preserve such strings through a narrowly scoped attribute transport rule, or explicitly delimit exact HTML transport to values preserved by the agreed ingress normalization. The known empty case uses the existing rule. This correction introduces no generalized attribute encoding or new metadata.
