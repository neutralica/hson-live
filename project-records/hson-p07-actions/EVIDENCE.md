# P07 readiness evidence

## Integrated source and package

| Identity | Value |
| --- | --- |
| Preparation commit | `4961cabf9ab48467d440bacce381af9ceca19b28` |
| Implementation commit | `96f25fc8e20a8f8570b4d701ceab4a9bcaaaa64f` |
| Implementation tree | `0a615a4311c57ef795478d08605c487cdc18217f` |
| Correctness and packaging parents | `018bbcb12552ec5c9f4ead17ab5b91797903aec8`, `6bbd4ed13c5db37406c965984de8b647e5209130` |
| Certified `hson-live@3.5.0` archive SHA-256 | `38062e246ef6b5385ca144971cb0cc74a994b29dc3978785997f3c8e9ff43bd0` |
| Root and editor lock SHA-256 | `d8e8f7ddf18f9cb7adf66fe3d88e32dafc53045c88958eb348732142b845b325`, `ecbc6ea920892de66647dbcb4eb4659323efc8be7e751501d0c63d35e48cd00c` |

The existing combined certificate at the implementation commit ended November 30 at 21:11 CST. It records exit 0, 72 of 72 passing phases, verified source and owned checkout removal. The current validator's read-only `promotionEligibility` returned `true` for local `main`. The archive digest matches the separately reviewed installed browser baseline. Relevant phases include public entrypoints and Worker consumers, packed declarations, scoped SSR, installed Chrome Scout and Hosted Continuation, native HTTP/1 and HTTP/2, Node hosting, WebSocket, the Echo packaging measurement, and installed VS Code/stock tsserver. [Exact certificate](/Users/philliphanson/Documents/Design/web/hson/hson-live/.git/validation-reports/2026-12-01T02-10-01.978Z-g1gaca/certification.json) · [Validation procedure](../../docs/tooling-validation.txt)

| Preparation dependency | Integrated evidence and P07 disposition |
| --- | --- |
| P02 | F2 and F8 were replayed. The combined commit includes J1 scalar SSR (`b7dc1347`), TODO 60 static Part CSS (`4f6999e6`), J3 child evidence (`66bbda50`), J7 bounded compiler traversal (`115a3196`) and J2 detached attribute validation (`018bbcb1`). Use current Schema and SSR regressions. |
| P03 | The integrated F3 structural JSON admission fix `c6f52dfd4e7ca40abddc54321e5a2e7e9e31f141` is an ancestor. Its malformed-envelope and valid text/native controls passed. |
| P04 | Independent review checked four paired exact-installed automatic/explicit Scout controls, cold bytes and gated native identity, plus modeled closures and installed finite transport. Both routes exercised two trusted native Actions, governed CSS, a connected move, physical stream close, offline mutation and reattachment. The fixtures correlate automatic browser publication through DOM witnesses; explicit additionally observes numeric Echo/Mirror revisions. Use this paired package baseline and the separate Deck preparation evidence for the downstream control. |
| P06 | Named finite Echo guidance, direct `domhandler` and obsolete DOMPurify type-stub removal are integrated. `htmlparser2` stays at `10.0.0`. The v11 trial changed HTML/structural XML ingress; its upstream parity failure is a separate parser issue. The graft and continuation removals were declined. |

`git diff` from the preparation SHA finds no changes in LiveHost, Locus, Echo, local Action executors, Action argument admission, continuation or Scout ownership code. Changes are limited to packaging, Schema/Part and local SSR correctness, their regressions and related records. The integrated Scout companion bytes changed with correctness, so use the exact package above for like-for-like P07 comparisons. [Integrated correctness and packaging evidence](../hson-browser-correctness/EVIDENCE.md) · [Final promotion disposition](/Users/philliphanson/.codex/visualizations/2026/11/30/01a22e06-c4af-7122-aa8a-bd102ea9db2a/hson-implementation-evidence/PROGRESS.md#final-project-disposition) · [Exact combined browser receipt](/Users/philliphanson/.codex/visualizations/2026/11/30/01a22e06-c4af-7122-aa8a-bd102ea9db2a/hson-implementation-evidence/browser/combined/receipt.md) · [Independent review](/Users/philliphanson/.codex/visualizations/2026/11/30/01a22e06-c4af-7122-aa8a-bd102ea9db2a/hson-implementation-evidence/browser/combined-review.md)

## Execution environment

- Host is macOS arm64, Node 22.20.0 and npm 11.7.0. Fresh root and editor `npm ci --offline` succeeded from the exact locks using a private cache copy. Both lock TypeScript 5.9.3. The normal root `npm run build` passed in the disposable source snapshot. The managed worktree is intentionally dependency- and build-free while awaiting authorization. Prepare its own outputs when work starts. Never point P07 builds at another checkout's installed or generated paths.
- Chrome 158.0.8127.38 and VS Code 1.148.0 are installed, with bundled TypeScript 6.0.3 available alongside the locked SDK. Native GUI success comes from the integrated certificate and P04 receipt. The readiness check did not launch either GUI or claim a validation slot. Read-only inspection found a logged-in physical console with no observed lock flag and no matching active certification, graphical acceptance, owned profiles or build/install process at that time. Recheck immediately before resource-sensitive work. Serialize browser performance and exact-certification build work, and reserve the physical console for strict native VS Code phases. Use the existing isolated profiles and host drivers.
- The default sandbox denied shared Git ref/workspace writes and IPv4 listening. Narrow scoped review allowed branch attachment and separately proved a `127.0.0.1` connection and read-only process/console inspection. Treat that as a demonstrated access path for later transport/GUI work. Future escalations should name the actual needed operation.
- Deck remains at `d933339c3294090b695becb8cf74688385dbfceb` with owner working changes. Its library link still points to `../../hson-live`. Later proof should use an isolated snapshot and a candidate tarball built from the reviewed Git identity. Preserve the real native input, one Action execution, governed visible update, original input and fresh SSR controls. [Deck preparation](/Users/philliphanson/.codex/visualizations/2026/12/01/01a22f49-fa13-7890-a05a-aef86d4189b3/hson-p07-preparation/02-deck-and-authoring.md)

## Smallest verified TypeScript configuration

Use an ordinary keyed object and a named generic entry type. Applying the entry type to `typeof Schema` contextually types the handler and operation policy. Pay the naming cost where the type is published across modules. A catalog can combine named groups with their `typeof` types and object spreads. This works with an eventual `LiveHostCreateInput` extension and needs only type declarations. The probe's names and signatures are illustrative.

```ts
type DataSchema = HsonSchema<unknown, "data">;
type Args<S extends DataSchema, Required extends boolean> =
  Required extends true ? HsonDataValue<S> : HsonDataValue<S> | undefined;

// FormArgs is a genuine Hson.schema declaration in a separate module.
export const FORM_INPUT: Definition<typeof FormArgs, true, "locus", string> = {
  target: "locus",
  args: { schema: FormArgs, required: true },
  authorize(args) { return args.materialize().name === "text"; },
  handler(_context, args) { return args.materialize().value; },
};

// In the Application configuration module, import the named entries.
const forms: Readonly<{ FORM_INPUT: typeof FORM_INPUT }> = { FORM_INPUT };
const host: Readonly<{ STATUS: typeof status }> = { STATUS: status };
type Catalog = typeof forms & typeof host;
const config: LiveHostCreateInput & { actions: Catalog } = {
  name: "typing-control", actions: { ...forms, ...host },
};
export const combined: Catalog = config.actions;
```

The test `Definition` used a Data-Schema parameter, a requiredness literal, a target discriminator and an output type. The Locus branch used the existing `LocusActionContext`. The host branch used a small placeholder context to prove discrimination. Shape and output choices remain provisional. The smallest passing variant used object literals and named type annotations throughout. A one-entry generic identity helper also inferred Schema and requiredness locally, but the test needed the same named publication boundaries for portable declaration emit. The helper is optional ergonomics.

- **Positive evidence.** On TypeScript 5.9.3, the normal HSON `generate` and `build` succeeded in the same strict NodeNext project with two actual authored Data Schemas and Action definitions in separate modules. A separate stock `tsc` consumer of the emitted declarations preserved `FORM_INPUT | STATUS`, the existing Locus context, the exact `HsonDataValue<typeof FormArgs>` input, and `HsonDataValue<typeof StatusArgs> | undefined` for the optional example. Negative controls rejected a cross-Schema carrier, a missing argument dereference, an undeclared field, an unknown Action name and a stage read on the host placeholder. The four type-only/action/catalog declaration files totalled 1,486 bytes. The runtime Schema control independently certified the same correct exact carrier and rejected an invalid one.
- **Demonstrated failure mode.** Blindly exporting the fully inferred generic entries/catalog in the same authored Schema project made its declaration build hit Node’s default heap limit. A separate stock TypeScript fixture importing compiled Schema declarations reported `TS2527` for inaccessible `unique symbol` types on unannotated exports. An inferred helper group also failed when an exported type alias referred to `typeof` that group. Explicit named Schema references on the declaration boundaries let both the separate compiled-Schema path and the unified authored path emit compact declarations under the default heap. Treat nameable declarations as an acceptance control for the eventual API.
- **Runtime boundary.** Derive callback types from the qualified Schema. The runtime must admit input and establish that proof before invoking typed code. Existing Schema certification demonstrates exact-carrier preservation. The implementation should supply one validation/proof path using existing machinery, with no second Schema registry or type-only claims about unchecked payloads.

The initial full-inference probe and the narrowed controls ran in disposable Git exports `/private/tmp/hson-p07-readiness.09EfaO` and `/private/tmp/hson-p07-readiness.q4zQjw`. The source snapshots, installs, private cache, generated declarations and examples were removed. This is targeted readiness evidence. The authoritative 72-phase report remains the existing integrated certificate.


## Implementation host gates

On December 1 the authorized exact-baseline build prepared root, editor and editor-test outputs from independent locked installs in the managed checkout. The focused installed Chrome test passed 37 native form-property cases and 868 assertions. Installed VS Code 1.148.0 passed its strict `typing` route with the bundled TypeScript 6.0.3 and verified the native new-pair, Backspace and undo/redo witnesses. The existing exploratory reused-closer lifecycle remained separately reported as unverified. Both host controls exited 0 and cleaned their private profiles. Production work began after both receipts.

The built-in veto audit found only synthetic command-specific restrictions in repository Action tests. Deck's hosted projections grant no writable Documents, so its `FORM_INPUT` policy had no built-in protection to preserve. Its `/change` remains a trusted server write. Replacement fixtures exercise real grant denial and execution-time grant checks.

## Isolated Deck browser acceptance

The test used Deck `d933339c3294090b695becb8cf74688385dbfceb` with the owner's working form source, including untracked Parts. The three original form-source hashes matched the recorded Scout inputs. The separate copy received the existing Scout output patch, SHA-256 `76d85d980cd05a6fde4fb7efc85b60fe9622be06ec97b0b854595ab5c314cb2b`. It moved `FORM_INPUT` into a named `LiveHostActionDefinition`, added a required exact `{ name: string, value: string }` Data Schema, kept the name-only operation decision on the definition, and bound the existing Locus. It used the standard Scout delivery overload, tested the existing projection and HTTP routes, and read the existing diagnostic counter to count executions. The ordinary Deck checkout, index and `node_modules/hson-live -> ../../hson-live` link retained their original state. [Scout source hashes and output patch](../scout-repair/DECK.md#application-changes)

The verified `hson-live` 3.5.0 archive at the pre-commit P07 gate had SHA-256 `f18de1ada39175e0ac39daeb1d57eac0e0bb09fe86f48d94955c0da879712c94` and SHA-512 integrity `sha512-bhFV///0+WPsTP3tHlwG2MDhCbDcBqwlDkiyL5A95JzFfJctvTJEh2iyRQTS4W9aQrDT0QB41r/l0XcTi6STPw==`. Vite 8.3.1 built Deck's SSR entry on Node 22.20.0. An ephemeral loopback Node LiveHost served both Scout assets byte-for-byte from the verified package. `scout-auto.js` was 4,975 bytes with SHA-256 `40892aa11c99e7e258f7b611c7b7e5f482a427a92dda750889b2d06fbca70044`. `scout-hosted.js` was 1,494,535 bytes with SHA-256 `fd34bd3b824ce7ffb93d8958db08abeb89cc1656a849ca562d7d24c5f4a19b6e`.

Chrome 158.0.8127.38 held the original SSR input reference and waited for Scout adoption and the native listener. DevTools `Input.insertText` produced one trusted native input, one `FORM_INPUT` HTTP request, and one handler execution. The response was `ack` with `ok: true`, `delivery: executed`, and `completionRev: 4`. The original input retained its identity and entered value. Both the live browser and fresh SSR showed `Received text (14 characters)`. The temporary Action Schema explicitly annotated its Data mode for Deck's stock `tsc` pipeline. The standalone check reported the four existing diagnostics for slide Schema mode, slide `.array`, and the two derived implicit-any parameters. The test profile, isolated checkout, installed package, dependencies and outputs were removed after this evidence was retained.
