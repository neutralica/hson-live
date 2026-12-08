# LiveHost Stage I evidence

## Baseline

The Git common directory receipt `validation-reports/2026-12-07T23-03-35.851Z-vK6ybW/certification.json` records 72/72 and a removed certification checkout. The repository's promotion verifier accepted it for main. Preflight confirmed Darwin arm64, Node 22.20.0, npm 11.7.0, installed Chrome and VS Code with its TypeScript SDK, a loopback listener and npm registry access.

The reused executable probes are in the December 7 **Investigate LiveHost Architecture** thread (`01a252fe-9558-7191-bbf9-315874b3d6c4`), in its authority/session and Application/resource investigations. On the exact baseline:

- After lease release, eviction succeeded with admission queued. Admission rejected and revision stayed at 0. The equivalent stage was blocked on mutation, completed and reached revision 1.
- Stop during pending creation disposed the returned Locus once. The acquisition reported `LIVEHOST_LOCUS_CREATION_FAILED` and shutdown reported an aggregate failure containing the orderly stop.
- Invalid timeout rejected before disposing the supplied Application. Duplicate registration disposed both Applications. Headless Action invocation, concurrent same-key acquisition and mutation of a borrowed Locus after Application disposal succeeded.

## Candidate controls

- Library admission and stage share a mutation hold. The authority FIFO receives the operation before the first activity notification can reenter, and the hold remains visible to eviction during installation. A reentrant stage can edit the newly admitted Library and the two commits advance the revision to 2. Duplicate admission preserves that revision. Rejection and direct disposal cancel or release the hold, and ordinary eviction succeeds after settlement.
- A stopped registry cancels both waiters for one pending creation, disposes the late resource once and finishes with zero entries and acquisitions. Real creation, disposal and observation failures remain observable. Controls exercise interruption during observation installation, failed snapshot initialization followed by retry, capacity admission interrupted by shutdown, and shutdown reentry from an active eviction.
- Invalid configuration or an already aborted signal preserves caller custody and headless Actions. Acceptance covers the supplied batch before registration and transport setup. Route conflicts, partial registration, TLS setup and listen failure unwind the accepted batch. Cancellation while binding or immediately before publication closes the listener and preserves the original abort reason. Shutdown reentry joins one cleanup operation. Application rollback releases bindings, and a borrowed Locus remains writable. The editor releases direct exports arriving after stop and valid members of malformed batches. A workspace Node host can receive the editor's startup signal and own the cancellation cleanup.

Independent implementation review cleared FIFO, registry and editor ownership regressions after `78a6a355`. Independent security review cleared the final production checkpoint `ef4d209ae3e64b5b1da23638e9dca97b7d49fb53`, tree `8f2277773f40da8ccad0bcbe433484bc902fe457`. It independently replayed cancellation at publication, listener release after the name getter finding, and cleanup with concurrent observation and disposal failures.

Production TypeScript totals from the integrated baseline are 301 insertions and 236 deletions across four files, 537 changed lines and a net increase of 65. There are no dependency changes.

## Remaining lifecycle concerns

- Server-created Session admission awaiting asynchronous authorization can appear idle before it establishes a Session. The investigation demonstrated this separately from Library accounting.
- The security reviewer reproduced the existing HTTP shutdown race on both source revisions. A request already awaiting authorization can reach its handler after Application disposal. This needs its own request-admission lifecycle repair.
- An Application factory or cleanup callback that never settles still relies on the editor's existing forced-stop deadline.

## Certification

The retained run under the Git common directory's `validation-reports` identifies the exact candidate commit and tree. Use that receipt with `promotionEligibility` from `scripts/certify.mjs` to check the complete required schedule. The candidate is offered for separate owner approval to integrate.
