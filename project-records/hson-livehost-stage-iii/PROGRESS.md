# LiveHost Stage III progress

The isolated Codex-managed checkout started at `8dfd4a177086c0c8c5557784aee9ed5c18798761`, tree `0887c4942a81418128e00ad1b484503e79f88301`. Its certification receipt `2026-12-08T02-39-36.847Z-VyKaP4` passed 72 phases and the promotion verifier.

Local main had already integrated the dependency remediation at `3af8f49910604b189705d35c7829302add40b70d`, tree `3dfaebb1bbc954dd410d7f86bdf1b5e8272d9790`. Receipt `2026-12-08T04-08-46.336Z-Z4WrLo` passed 72 phases and the promotion verifier. Its diff from the baseline covers the root manifest and the root and editor lockfiles. No production implementation overlaps the approved Stage III changes. The dependency checkout was left untouched.

The baseline installed locked dependencies and built successfully in the isolated checkout on Darwin arm64 with Node 22.20.0 and npm 11.7.0.

## Checkpoints and reconciliation

- III-A `3714ff53` replaced synthetic first attachment and terminal registries. Repairs `026cada9` and `4da3c76c` completed exceptional teardown, removed scheduler callback retention, and propagated qualified terminal evidence through hosted HTTP and Echo. The final combined boundary repair `a79f9155` covers revocation between semantic success and HTTP capability egress.
- III-B `02b29cc1` consolidated construction and deferred Session, receipt and recipient publication resources. Repairs `193bb391` and `4bda99bd` capture observable input before management and preserve canonical interaction initialization for local Data initializers.
- III-C `95feabe2` consolidated action custody, late Document selection and hosted registration. Repair `37bec5b1` releases disposed route bindings and preserves iteration of explicit authored arrays.
- Merge `09f73a69f92885e8e6f97ef912f1124af1df77df` has independent dependency parent `3af8f49910604b189705d35c7829302add40b70d`. The combined manifest and lockfiles match that parent exactly. The Stage III checkpoints remain in the merge ancestry.

The prepared test TypeScript project passed. Focused acceptance covered authority limits, settlement receipts, Session activity and eviction, continuation and Echo, Application authorization and borrowed-resource cleanup. The dedicated ordinary HTTP suite passed 14 tests, including revocation at all three independently reproduced establishment boundaries.

Before full certification, the local package registry responded, no competing repository certification process or outstanding certification checkout was observed, and the environment matched the prior certification host. Superseded certification attempts were stopped to repair qualified custom credential retirement after Session closure and preserve the exact identity of custom JavaScript strings containing unpaired UTF-16 code units. The certifier removed each checkout before the combined candidate was restarted. Exact final certification and promotion evidence live in the Git common directory under `validation-reports`.

The first candidate to reach native Chrome exposed two stale Stage II test assumptions after its source, distribution, packed and HTTP phases passed. Checkpoints `96dfae56` and `ae23cb4e` update the native gates to distinguish first attachment from reattachment, detect competing startup at the wire boundary, and use the internal acquisition result correctly. Independent rereview verified that the tests still require the real epoch-1 attachment before cancelling startup and require a reconnect after persisted page restoration. Both repaired Chrome gates passed using the combined commit's built package. Document adoption reported 184 passing checks. The previous certifier cleaned up before the repaired native gates and final exact-commit run.
