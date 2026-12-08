# LiveHost Stage II progress

The managed branch started at main `4e2705109218f18226628acdbf8caed6329f33a2`. The December 7 implicit-delivery investigation, Scout report and Stage I records supplied the implementation baseline.

Checkpoint `dd655032` accounts for pending Session authorization and closes request admission across asynchronous and reentrant disposal.

Checkpoint `f41f6aa8` added ordinary authoring, Document provenance, a fixed Application authority, creation-time Session scope, attach-only transport and matched module delivery. The preliminary controls run before this checkpoint passed.

Independent review found reentrant cancellation before attachment, stale authentication on graph egress, missing production policy fallback, and teardown that could interrupt admitted Actions or strand unrelated resources after a scheduler error. Review also found a callable-handler compatibility fault and a mount directory unsupported by the existing ignition grammar. Checkpoint `b02b93e8` repairs these paths and adds executable controls.

The installed consumer passed with the repaired production source. The first exact certification began at checkpoint `f260b657`. The main branch awaits separate owner approval.

The owner specified producer-side exclusion of unsupported application-local Events while that checkpoint was certifying. Its certification continued. Follow-up checkpoint `3a972103` applies the restriction to the lifetime of ordinary Sessions, preserves explicit continuation and reports omissions through existing host diagnostics. The installed consumer and browser controls cover native behavior and the subsequent feed.
