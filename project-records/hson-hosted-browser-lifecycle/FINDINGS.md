# Hosted browser lifecycle findings

The Stage 1 delivery claim selects the ordinary browser’s eligible subset of authorized Libraries and local seeds. The existing initial capture validation diagnoses explicit requests for unsupported source. General Sessions remain available to explicit Echo callers. Session creation and acquisition through the hosting pipeline remain deployment responsibilities.

## Production footprint

Git line counts from the authorized baseline give 605 insertions and 690 deletions in `src/`, a net reduction of 85 lines. Including the package manifest and distribution writer gives 636 insertions and 748 deletions, a net reduction of 112. Runtime and build dependencies are unchanged.

The published browser path goes from two assets to one. Using gzip level 9, the P11 baseline recorded 300,385 bytes across both assets. The reviewed module measures 300,492 bytes. The main gains are one fewer asset request and the removal of the ongoing bootstrap machinery.

The custom-element registry entry, provider rendezvous, waiting set, readiness observation and bootstrap claim records are retired. The established browser mount has two Window navigation listeners and observes terminal Session state and retirement of its selected Library. Its startup loss observation ends at publication. It skips the explicit retained-root cache’s two observations. Permanent release stops the navigation and authority observations, Echo, transport work, Event bindings, Mirror and CSS management. A suspended page stops the feed, heartbeat and retry work, with a bounded finite detach notice to start the server’s existing disconnection grace period.

## Consumer migration

- Replace `deliver_scout(session, now, paths)` with `deliver_hosted_document(session, now, paths)` from `hson-live/ssr`. At the selected JavaScript route, serve the asset resolved from `hson-live/hosted-document/bootstrap` in the same installed package as the response producer.
- Replace configured Scout providers with an application-controlled call to `continue_hosted_document` using the admitted cut, retained credential, selected root and transport. The application controls when it calls and when it releases those resources.
- In Deck’s `src/app.ts`, replace the two asset reads and request handlers with one, update both live response routes, and remove the `loc.parts.components.scout` argument. Retain its existing authenticated Locus HTTP endpoint and sync routes. This project inspected the independent Deck checkout read-only.

## Provisioning boundary

LiveHost provisioning still needs to settle route and asset installation, attach-only transport, request cancellation and Session acquisition before the first fallible capture, and deployment-level resource initialization. The current response helper protects the Session it has claimed for delivery and does not revoke caller-owned Sessions on pre-claim validation failure.
