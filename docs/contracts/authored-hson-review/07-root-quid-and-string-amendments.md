# Root sequences, portable QUIDs and quoted-string whitespace

QUAL01-C reconciles the following active cases with the original worksheet under the owner's 20 December 2026 amendment authorization. The historical worksheet and its original verdicts are preserved.

| Disposition | Historical case suffix | Active case suffix | Approved contract and implementation |
| --- | --- | --- | --- |
| Replacement, unchanged verdict | `basis.root.element-fragment` | `basis.root.element-sequence` | `9576353fd4a1b7b63dbc09195da3986e0ff7634c` unified Document root handling. The active case keeps the same `<a/><b/>` and asserts the ordered sibling graph and canonical output. |
| Replacement with verdict change | `literal.element.quid` | `literal.element.runtime-quid` | `b64f3a166e6dfeadeefe95ff8b137f49615a2ce7` excludes generated QUIDs from portable admission and serialization. The current specimen asserts `PORTABLE_RUNTIME_QUID_FORBIDDEN` at the attribute marker. The historical element QUID approval remains in the original row. |
| Added case for admitted content | | `family.quoted-string.raw-carriage-return` | `2e38a66174ab8b2524ee38e386c5c0095a604bc5` began admitting physical whitespace in ordinary quoted values. Physical CR decodes to LF. |
| Added case for admitted content | | `family.quoted-string.raw-line-feed` | The same change admits physical LF and retains LF in the value. |
| Added case for admitted content | | `family.quoted-string.raw-tab` | The same change admits a physical tab and retains the tab in the value. |

The three added witnesses are ordinary quoted Data values. The multiline content reader in `2e38a661` admitted physical CR, LF and tab while the quoted attribute reader still rejected them. Then `bb42468564fce77d9c8a004d8874f8cea3a53a14` introduced the three positive scalar cases and retargeted the three same-ID `raw-u000d`, `raw-u000a` and `raw-u0009` rejection cases from scalar values to attributes. The original worksheet still shows the scalar sources and their historical rejection.

LANG00-A `79e9280e53fa02e605bde5e94c7794306bfb2eb0` later admitted the attribute values. The existing [attribute whitespace amendment](06-quoted-attribute-whitespace-amendment.md) carries those three historical IDs forward to the accepted attribute witnesses. This lineage includes a change of source carrier and then a verdict change. The three added scalar witnesses have amendment verdicts with no historical case ID. The old scalar verdicts and source spellings remain in the pinned worksheet.

The active descriptors and their exact source, graph or diagnostic witnesses are in [root completeness](../../../tests/certified-corpus/authored-completeness-basis.mts), [literal rejections](../../../tests/certified-corpus/authored-rejected.mts) and [quoted-string families](../../../tests/certified-corpus/authored-families.mts).
