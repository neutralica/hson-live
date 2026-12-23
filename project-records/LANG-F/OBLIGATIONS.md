# Qualification obligation reconciliation

The baseline contains 435 byte-pinned historical rows and 126 obligations, of which 102 are closed, 18 open and six deferred. LANG-F retains those historical rows, the exact ordinary receipt and all prior execution evidence. The closure candidate has 99 closed, 25 open and six deferred obligations. Three previously closed qualification rows are open on new exact evidence, and four named obligations register the current findings. The [cumulative ledger](../qualification/ledger.json) and all seven validator controls pass.

## Inherited open obligations

Each row remains open. The listed evidence IDs identify the exact cut or historical control in the cumulative ledger.

| Obligation and owner | Evidence and remaining disposition |
| --- | --- |
| `runtime.arch02-continuation` · ARCH02 | `ECO06.arch02-recovery` records positive recovery controls. Retain the original and masked cut-6e witnesses while the owner disposes of the current-cut and missed-publication policy. |
| `timing.broad-source` · QUAL | `D1-final.source`, `D1-final.source-tail`, `F2.broad-source`. Historical aggregate deadline and positive-terminal gap remain. Focused replay has its own scope. |
| `tk.build-provenance` · TK | `TK05.build-provenance`, `ECO01-A.inventory`. The stale-build control and actual locked input/output binding for designated npm and VSIX artifacts remain in custody. |
| `tk.artifact-designation` · TK | `tk.artifact-designation.initial`. Designation and matching installed evidence remain separate owner decisions. |
| `tk.vsix-payload-membership` · TK | `I.tk-vsix-payload`, `TK05-R1.production-inventory`, `ECO01-A.inventory`. Preserve the three private-sidecar failure and complete the designated archive inventories within TK. |
| `archive.installed-npm` · TK | `TK05-R1.installed-npm`, `ECO01-A.installed-npm`. Prior isolated candidates provide their own artifact evidence. The designated npm bytes need their own positive installation lane. |
| `archive.installed-vsix` · TK | `TK04.installed-strict`, `TK05.installed-vsix`, `ECO01-A.installed-vsix`. Designated bytes, signed host and private profiles remain with TK. |
| `graphical.scratchpad-restart` · TK, with ED | `F2.scratchpad-no-reservation`, `TK04.scratchpad-reservation`. Normal application startup with durable Memento and an eligible reserved workbench remains required. |
| `graphical.workbench` · TK, with ED | `TK04.local-app`, `TK04.house`, `TK04.event-recovery-matrix`, `TK04.shared-profile`. Prior Local App and headless results retain their scope. Remaining native editing, House, Event recovery and simultaneous isolation stay on the graphical schedule. |
| `resource.periodic` · TK, with ECO | `TK04.resource-schedule`, `LANG06-A1-R1.ssr-memory`. The six-family host/tool/browser matrix remains scheduled. Current memory evidence covers the reported individual profile. |
| `programme.ed10-c` · ED10 | `F2.programme-c`, `TK04.editing-authority`. Keep existing editing-recovery custody and the remaining native qualification. LANG05 fixture drift has a separate current witness. |
| `programme.ed10-d` · ED10 | `F2.programme-d-outstanding`, `TK04.compositor-programme`, `TK04.shared-profile-programme`. Remaining native compositor and profile qualification stays with ED10. |
| `programme.ed10-f` · ED10 | `F2.programme-f-outstanding`, `TK04.editor-cumulative`. Cumulative native editor cadence and integration custody remain. |
| `eco06.session-termination` · LiveHost | `ECO06.session-timeout`. Withdrawal reached zero admitted peers and the Session terminal timed out. |
| `eco06.packed-schema-diagnostic` · QUAL / Schema | `ECO06.packed-schema`. Reconcile retired authored `exact` and the older anchored `MissingExact [SCHEMA_LOWERING]` expectation on the packed witness. |
| `eco06.packed-livehost-diagnostic` · QUAL / LiveHost | `ECO06.packed-livehost`. The matched packed test reaches the multiple-primary-application diagnostic before the older outcome-member assertion. |
| `eco06.darwin-process-eperm` · TK | `ECO06.darwin-eperm`, `ECO06.final-local-app-pass`. Preserve the original group cleanup failure alongside later scoped passes. |
| `eco06.canon-hosted-size` · LiveHost / resource | `ECO06.canon-cap`. Ordinary hosted passed through 200 recipes and exceeded its encoded-size limit at 383. Full direct attachment and LANG-F Schema certification supply distinct positive evidence. |

## Current exact-baseline obligations

| Obligation and owner | Evidence and disposition |
| --- | --- |
| `extended.gate` · QUAL | Reopened with `LANG-F.extended`. The official fail-fast gate stopped at public types. A new full positive terminal remains due. |
| `tooling.entrypoints` · QUAL | Reopened with `LANG-F.entrypoints`. Reconcile the retired substitution-free Event TypeScript assertion with the supported whole slot and the retained partial-slot negative control. |
| `types.supplemental` · QUAL01-B, with LANG05 | Reopened with `LANG-F.supplemental-types`. Four harness call sites have an incompatible authored vs. portable stylesheet carrier shape. Preserve the existing scope of those harness assertions. |
| `langf.whole-declaration-editor` · LANG / ED10 | Open supported contract defect. `LANG-F.whole-declaration-editor` binds the runtime positive and editor false errors for whole Event and Query slots on exact main. |
| `langf.occurrence-continuity` · RC / LiveMap | Open supported contract failures. `LANG-F.pre-LANG05-occurrences` and `LANG-F.occurrences` retain matched failing runtime and native witnesses. Authority for diagnosis and any repair remains with the maintained layer's owner. |
| `langf.part-structural-fixtures` · LANG / ED10 | Open fixture qualification. `LANG-F.structural-editing` and `LANG-F.built-editor` retain the failed editing, source-role and House/Appearance expectations. |
| `langf.supplemental-authored-fixtures` · QUAL / LANG | Open inherited supplemental qualification. `LANG-F.pre-LANG05-supplemental-fixtures` and `LANG-F.supplemental-fixtures` retain the obsolete tagged Schema diagnostic and pointer fixture with quoted Data. |

## Deferred obligations

| Obligation and owner | Evidence and remaining boundary |
| --- | --- |
| `programme.lang01` · LANG01 | `programme.lang01.initial`. LANG01-A/B delivered and qualified their approved Schema slice. Remaining Schema work needs separate owner commissioning. |
| `programme.lang05-07` · LANG | `programme.lang05-07.initial`. First-class Parts and scoped inline CSS are delivered. Remaining declarative Library/Locus and related authoring work stay separate. |
| `programme.arch02` · ARCH02 | `programme.arch02.initial`. Continuation design and policy remain with ARCH02. |
| `programme.p13-observation` · P13 | `programme.p13-observation.initial`. The pre-existing observation work retains its owner and scope. |
| `programme.eco-lang-qual` · ECO | `programme.eco-lang-qual.initial`. Retain matched reader/completion costs and the D1 receiver timing signal as distinct workloads. |
| `lang06a2.dynamic-receiver-derived-kind` · LANG | `LANG06-A2.dynamic-transfer`. Keep whole typed lexical sends and explicit dynamic sends. A receiver-derived kind for a direct maintained operand at a dynamic destination remains deferred. |

## Owner disposition and scope boundary

`programme.lang05-portable-node` remains closed through `LANG05.owner-declarative-representation`. That explicit owner decision withdrew the proposed `LANG06-A2.portable-transfer`, which remains in the evidence chain. The supplemental Parts-members raw-graph fixture failed on both cuts and retains the baseline-failure status recorded in LANG05. The owner disposition governs the reconstruction boundary. Supported portable Data, Document and Schema operations keep their qualification evidence.

The planning owner retains DP09 Schema association/propagation, Schema registry and related definition transport, multiple Schema validation entry points and broader constraints, declarative Library/Locus configuration, LiveHost/Application API redesign, broader public TypeScript redesign and unrelated structural composition for separate decisions. Implementation authorization remains with the planning owner.
