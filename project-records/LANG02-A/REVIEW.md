# LANG02-A independent review

The owner requested a fresh Sol reviewer and independent re-review of confirmed failures. The following is the review disposition retained with the exact identities.

| Cut | Commit | Tree | Disposition |
| --- | --- | --- | --- |
| Initial candidate | `1cf9bee8e36b75c67b9f56c862c5ce1d696bdf53` | `6ed48e665d151af5a885f0f9cc0751794f37a09f` | Clearance withheld |
| Remediation | `73f99be77ca603da4bb043524e02da7ab6ab68df` | `4028e2face774c23c34fc0072ebe8e9159f1bde2` | Cleared after independent replay |
| Final candidate | `81590d6ecc242e9e39f012589962ce40f5047923` | `26f01718047e3af0ae45c12586b5335683a8a242` | Cleared after review of the two fixture edits |

## Findings and resolution

1. A generated Part document re-quoted bare `:in:data=^{in}` and equivalent `obj`, `arr` and `doc` forwarding. The authored reader rejected its own producer output. The serializer now preserves the reader's bare evidence across all connector qualifiers. The successor replayed all seven scalar and structured forwarding kinds through tag creation, serialization and re-admission, and exercised real nested composition.
2. With `:x:num=1//note >` or a quote inside that adjacent comment, closer discovery could consume the comment opener as operand text. The shared operand reader now bounds adjacent comment trivia while framing. The independent replay compared LF and CRLF for finite integers, exponents and Booleans with quotes and delimiter-looking comment contents.
3. A damaged `:bad:bool="tr` could suppress subsequent `:n:num=7`, `:flag:bool=false`, `throttle=16` and later valid native reads. Recovery now calls the shared scalar and timing recognizers in each header's role. Independent same-line and multiline controls recovered the later spans without admitting the damaged declaration.
4. Retired quoted numeric and Boolean operands could produce confirmed terminator evidence. Re-review verified that Event and Schema reject that authority, while Event observation retains bounded physical quote evidence and grammar can still recognize the terminator after an admitted numeric token.

The first exact source export passed the 20 focused tests selected by the reviewer and exposed the findings above in independent probes. The repaired export passed 23 selected focused tests and 71 independent boundary comparisons. Those comparisons also exercised retired versus valid endings and host substitutions crossing scalar boundaries. The reviewer found no additional admission regressions in the repaired paths.

The final cut changed only two test files. Review confirmed that the native fixture still asserts exact signed zero and native brand, once, propagation and lifetime behavior. The editor fixtures keep the malformed receiving case, the related declaration on a typed mismatch, and exact forwarding positions. Production and editor sources match the cleared remediation commit. Both independent exports were removed.
