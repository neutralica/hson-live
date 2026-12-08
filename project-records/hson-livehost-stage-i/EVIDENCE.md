# LiveHost Stage I evidence

## Baseline

The Git common directory receipt `validation-reports/2026-12-07T23-03-35.851Z-vK6ybW/certification.json` records 72/72 and a removed certification checkout. The repository's promotion verifier accepted it for main. Preflight confirmed Darwin arm64, Node 22.20.0, npm 11.7.0, installed Chrome and VS Code with its TypeScript SDK, a loopback listener and npm registry access.

The reused executable probes are in the December 7 **Investigate LiveHost Architecture** thread (`01a252fe-9558-7191-bbf9-315874b3d6c4`), in its authority/session and Application/resource investigations. On the exact baseline:

- After lease release, eviction succeeded with admission queued. Admission rejected and revision stayed at 0. The equivalent stage was blocked on mutation, completed and reached revision 1.
- Stop during pending creation disposed the returned Locus once. The acquisition reported `LIVEHOST_LOCUS_CREATION_FAILED` and shutdown reported an aggregate failure containing the orderly stop.
- Invalid timeout rejected before disposing the supplied Application. Duplicate registration disposed both Applications. Headless Action invocation, concurrent same-key acquisition and mutation of a borrowed Locus after Application disposal succeeded.
