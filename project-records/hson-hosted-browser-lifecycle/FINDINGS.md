# Hosted browser lifecycle findings

The Stage 1 delivery claim selects the ordinary browser’s eligible subset of authorized Libraries and local seeds. The existing initial capture validation diagnoses explicit requests for unsupported source. General Sessions remain available to explicit Echo callers. Session creation and acquisition through the hosting pipeline remain deployment responsibilities.

## Consumer migration

- Replace `deliver_scout(session, now, paths)` with `deliver_hosted_document(session, now, paths)` from `hson-live/ssr`. At the selected JavaScript route, serve the asset resolved from `hson-live/hosted-document/bootstrap` in the same installed package as the response producer.
- Replace configured Scout providers with an application-controlled call to `continue_hosted_document` using the admitted cut, retained credential, selected root and transport. The application controls when it calls and when it releases those resources.
- In Deck’s `src/app.ts`, replace the two asset reads and request handlers with one, update both live response routes, and remove the `loc.parts.components.scout` argument. Retain its existing authenticated Locus HTTP endpoint and sync routes. This project inspected the independent Deck checkout read-only.

## Provisioning boundary

LiveHost provisioning still needs to settle route and asset installation, attach-only transport, request cancellation and Session acquisition before the first fallible capture, and deployment-level resource initialization. The current response helper protects the Session it has claimed for delivery and does not revoke caller-owned Sessions on pre-claim validation failure.
