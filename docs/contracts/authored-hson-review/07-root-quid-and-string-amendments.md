# Root sequences, portable QUIDs and quoted-string whitespace

QUAL01-C reconciles the following active cases with the original worksheet under the owner's 20 December 2026 amendment authorization. The historical worksheet and its original verdicts are preserved.

| Disposition | Historical case suffix | Active case suffix | Approved contract and implementation |
| --- | --- | --- | --- |
| Replacement, unchanged verdict | `basis.root.element-fragment` | `basis.root.element-sequence` | `9576353fd4a1b7b63dbc09195da3986e0ff7634c` unified Document root handling. The active case keeps the same `<a/><b/>` and asserts the ordered sibling graph and canonical output. |
| Replacement with verdict change | `literal.element.quid` | `literal.element.runtime-quid` | `b64f3a166e6dfeadeefe95ff8b137f49615a2ce7` excludes generated QUIDs from portable admission and serialization. The current specimen asserts `PORTABLE_RUNTIME_QUID_FORBIDDEN` at the attribute marker. The historical element QUID approval remains in the original row. |
| Newly admitted capability | | `family.quoted-string.raw-carriage-return` | `bb42468564fce77d9c8a004d8874f8cea3a53a14` began admitting physical whitespace in ordinary quoted values. Physical CR decodes to LF. |
| Newly admitted capability | | `family.quoted-string.raw-line-feed` | The same change admits physical LF and retains LF in the value. |
| Newly admitted capability | | `family.quoted-string.raw-tab` | The same change admits a physical tab and retains the tab in the value. |

The three new witnesses are ordinary quoted Data values. The existing [attribute whitespace amendment](06-quoted-attribute-whitespace-amendment.md) covers the separate LANG00-A historical attribute cases. Each superseded historical ID above has exactly one successor. The three new witnesses have amendment verdicts with no historical case ID.

The active descriptors and their exact source, graph or diagnostic witnesses are in [root completeness](../../../tests/certified-corpus/authored-completeness-basis.mts), [literal rejections](../../../tests/certified-corpus/authored-rejected.mts) and [quoted-string families](../../../tests/certified-corpus/authored-families.mts).
