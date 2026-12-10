# Saving Locus state

Use [Application saves and restoration](api-locus.md#application-saves-and-restoration)
to capture selected canonical state and restore it into a fresh Locus. The application
owns storage and publication. The [Locus overview](overview.md) describes the boundary
between installation, client delivery, and saving.

Maintained Queries and Part instructions come from trusted authority configuration.
A restore re-evaluates them against the resulting Data. A supplied maintained
Document must match its configured material. When a Document is omitted, trusted
authoring reconstructs it from the restored and configured Data.

A compatible in-place LiveMap restore can use an original same-map capture to
recover the maintained occurrence coordinates recorded at capture. A detached
snapshot has ordinary portable coordinates. Those coordinates must still match
the configured obligations when restoring it.

Portable saves carry completed canonical state. Applications that establish
maintained Parts at runtime must supply the corresponding authored definitions
when reconstructing from a detached save. An original in-process cut rejects
restoration if the trusted definitions would leave a captured obligation unowned.
