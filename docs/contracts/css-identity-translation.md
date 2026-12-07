# Document CSS subject correspondence

The Document stylesheet consists of one ordered list of structured rules,
property registrations, keyframes, and opaque text contributions. A rule
contains a selector, a rule key, the containing CSS preludes, and ordered
declarations. Rules generated for a styled Part also contain the subject
reference of the owning occurrence.

Ordinary authored selectors remain CSS text. Structured HSON authoring
represents a graph target explicitly by its subject space and name, followed
by any authored root, descendant, child, or pseudo steps. The CSS compiler
generates native selectors directly from these relationships. An opaque
contribution remains literal text, including native at-rules.

## Graph and transport

Graph admission and projection qualify every typed subject and occurrence owner
against the current Document Library. Projection maps eligible runtime
identities to authored or disposable QUAD associations. Receivers resolve those
associations through the accepted graph and use receiving identities. HSON never
derives a receiving identity from a portable name. Drawing subjects from another
Library or unauthorized occurrence fails the complete candidate.

A final candidate with a surviving independent rule that references a retired
subject is incoherent. A stylesheet edit and graph change can jointly retire
the rule and its subject. Rules owned by a retiring Part occurrence retire with
that occurrence. Movement can retain the same graph subject and native element.

The portable companion is `hson-document-css-2`. Hosted confirmation,
connected effects and restoration use the same entry representation and
ordered declarations. Commit acceptance validates the graph, stylesheet and
Event effects before publishing the transition. See
[Document continuation](../document-continuation.md) and
[portable subject SSR](document-ssr-subjects.md).

## Native realization

Startup SSR may derive an eligible portable anchor in emitted HTML. Bound DOM
realization derives its native anchors from the current owned graph mapping
and preserves surviving element identity. Generated anchors are internal
realization state. Structured selector and condition slots reject attempts to
address reserved native attributes directly. Opaque text is subject to its
admission and authorization boundary and HTML raw-text safety checks.

The browser owns CSS parsing, selector matching and cascade. Structured
entries preserve their contribution order, and opaque text keeps its own
carrier boundary. The resulting native selectors and their specificity govern
any overlap across occurrence roots and descendants.
