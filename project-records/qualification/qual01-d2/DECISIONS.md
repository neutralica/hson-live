# QUAL01-D2 owner decisions

## Portable staged operand authority

A Part declares the receiving name and the local name separately. Given this definition as `components/card`,

```hson
<p hson:part data:model=%{incoming} "^{model.label}:^{model.count}"/>
```

these are three distinct authoring forms.

```hson
<hson-part at=components/card :incoming:data={<label "ready" count -0>}/>
<hson-part at=components/card :incoming:data="{\"label\":\"ready\",\"count\":-0}"/>
<hson-part at=components/card :incoming:data=^{selected}/>
```

The first is a bare Data construction. The second is quoted serialized Data. The third requires a caller-local binding and must remain bare. For the first form, `map.parts.components.card.write({ incoming: Hson.data.fromSource('<label "ready" count -0>') })` emits the equivalent authored connector with separate `lib="components"` and `at="card"` coordinates and the bare Data operand. A JavaScript string argument would instead be captured as string Data.

D2 compared the same emitted source on exact D1 through generic `hsonTransform.fromHson(source).toNode()`, public `Hson.document.toNode(source)` and the authored Document-library reader, using the same staged insertion slot. The public graph routes yielded attribute payloads without the private bare-operand marker and rejected the staged construction atomically. The rejected branches left revision 0 and published zero commits. The authored reader preserved the marker. Its branch reached revision 1, published once, and rendered `ready:-0`. Public Library admission accepts the authored source directly. The marker is a WeakMap entry keyed by the attribute record, so a detached graph cannot attest quotation or lexical origin merely by carrying the same attribute spelling. The distinction matters for references, structured operand slots and quoted literals. [D1 replay record](../qual01-d1/REPORT.md#supplemental-witnesses), [directional Part contract](../../../docs/contracts/part-argument-direction.md), [operand marker](../../../src/internal/part-scalar-source.ts), [Data construction reader](../../../src/internal/data-construction-source.ts).

| Contract | Practical consequence |
| --- | --- |
| Authored source owns operand intent. Generic graph transport keeps its existing structural contract. | Use the emitted source at authored Library admission. A staged authored insertion API, if needed, would explicitly parse and qualify the source in the candidate slot. Generic graph round trips cannot be used to promise executable or lexical connector equivalence. |
| A versioned portable Document representation carries operand intent explicitly. | Editors, storage and graph staging could move an uncomposed connector between processes with equivalent semantics. Every supported producer, serializer and admission boundary would need a governed representation, validation in the receiving context, quoted and legacy controls, and encode/decode tests. Existing detached graphs lack enough information for a transparent migration. |

**Recommendation.** Keep intent with the authored route. If transactional insertion of `.write()` output is a practical need, commission an explicit authored-source operation. Keep braces and sigils in detached attributes as representation data. The owner can instead approve a versioned portable contract and commission its end-to-end implementation. Closing the obligation requires the owner's chosen scope and reviewed evidence for that scope. Neither choice creates generated QUID, Session, or runtime authority across a portable boundary.

## ARCH02 recovery dependency

In `locus-hosted-cut-6e.test.mts`, the first recovery reconciles a selected Data write and takes the client LiveMap from revision 0 to 1. The second recovery follows a disconnected write only to authority-private Data. Reconciliation and the Echo authority cursor advance to the expected authority revision (`cut.libs.revision + 2`). The old assertion expects client revision 1. The current snapshot install advances it to 2. Keep independent checks on the recovered wire revision, exclusion of `PRIVATE_AFTER_DISCONNECT` and all private/unselected sentinels, selected state, client-local state, grant withdrawal and retirement. D2 ran a disposable diagnostic copy of the fixture to reach the masked controls. Recovery reported authority revision 5 and four downstream frames. The selected Data and HTML and the retained local Data facade read the same values. The recovered wire revision matched the cursor and the second-recovery frames excluded the private and unselected sentinels.

The diagnostic copy reached a second historical expectation during forced fallback with concurrent selected and private updates. The pre-fallback projected Document handle had retired. A fresh handle acquired from the current projected Library was active, the projected HTML matched, the retained client-local handle still read its updated value, and the permitted fallback/tail material arrived. A second diagnostic run recorded the two observed values and reached the positive terminal with the remaining wire, privacy, grant and topology checks. The committed fixture still fails first at the historical revision assertion. [Cut 6e witness](../../../tests/locus-hosted-cut-6e.test.mts), [D1 record](../qual01-d1/REPORT.md#supplemental-witnesses).

The qualification dependency is a disposition for an equal projected cut at a newer authority revision. ARCH02 owns whether installation publishes a local revision boundary, and whether a projected handle continues across fallback when the selected Document material is equal. Resolve both expected outcomes before changing the committed fixture. The observed client-local handle survived the replacement of the older projected handle. The advancing authority cursor serves transport catch-up regardless of what the local revision contract will be. Prospective policy covers whether already authorized local behavior can continue during a transport-only outage, when fresh hosted commands become eligible, and what evidence allows continuity through reconnection. Explicit access withdrawal, session revocation or expiry, and replacement need separate negative controls. The earlier same-authority prototype required an equal authority revision and therefore leaves this newer-revision case open. The production cut still needs the owner's policy and a reviewed successor oracle or implementation for the qualifying branch.
