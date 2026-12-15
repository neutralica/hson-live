// livemap-mutation.md

# LiveMap Mutation Contract
## Status
This document defines the normative mutation semantics of LiveMap.
It describes selected-Library mutation in one registry, not arbitrary physical graph surgery.
Method notation below is Library-relative: use `map.data.must(name).at(path)` for
endpoint writes, `.object` / `.array` for shape commands, `map.batch(writer => ...)`
for an atomic local group, and Locus `stage` / action `ctx.stage` for authority.
Conceptual operations are not map-root convenience APIs.
## Concepts
LiveMap exposes data JSON-like state backed by an Hson graph.
A data mutation:
1. receives a normalized path and operation;
2. clones independent graphs for the immutable preparation baseline and private mutable candidate;
3. applies ordered operations to that candidate, with later operations seeing earlier writes;
4. qualifies the complete graph and validates it against its governing Schema;
5. passes the single aggregate authority installation boundary;
6. installs the graph and identity state, advances the revision when changed, and publishes one normalized commit.
A mutation either commits completely or has no observable effect.

The canonical Hson graph is authoritative. An immutable ordered data value
carrier is private transient machinery used for admission, planning, equality,
schema validation, propagation, and exact transport; it is not stored as a
second synchronized state model. Application Data and interaction system Data
retain only their installed HsonNode graph as semantic storage.

The aggregate planner uses existing graph editors for endpoint writes and shallow
constructive sets. Rename, move, and splice project the selected container,
apply the established ordered mutation, and write its result into the private
graph. That physical replacement retains the original semantic operation in
identity reconciliation and replay evidence. A whole-Library ordered projection
is temporary final Schema input, never candidate or installed storage. Parts
remain preplanned before Document composition.

Ordinary equal assignments preserve identity. Explicit replacement of a Data
object or array retires the subject and its descendants even when the values
compare equal. A splice preserves the array and retires removed containers,
including when the inserted values equal the removed values. Equal primitive
replacement, an empty splice and a primitive-only equal splice are no-ops.
Actual moves carry the moved subjects even through equal content.

These effects depend on the operation and its staged predecessor. Acquiring
a handle only materializes local bookkeeping. Each effective operation keeps
its position in the accepted batch. An equal container replacement at the
root follows the same epoch rule as a changed root replacement and rejects
in a map with multiple application Libraries. Container edits preserve a
direct Data root's shape.

JavaScript values enter through one descriptor-aware snapshot pass. Supported
values are strings, booleans, `null`, finite primitive numbers, ordinary plain
or null-prototype objects, and dense ordinary arrays. Objects admit only
enumerable own string-keyed data properties. Arrays admit only a data property
for every index and their built-in `length`. Accessors, symbol/nonenumerable
properties, custom prototypes, boxed or exotic values, holes, explicit
`undefined`, array extras, and cycles reject. Repeated acyclic references copy
structurally. Arbitrary proxies are unsupported and reflective inspection may
execute traps.
## Mutation domain
Data mutations include:
- `set`
- `setMany`
- `replace`
- `delete`
- `splice`
- `batch`
- `apply`
- `replay`
Data mutations participate in:
- schema validation;
- editor preflight;
- commit generation;
- revision accounting;
- feeds and subscriptions;
- Locus synchronization.
Low-level physical node mutation is outside this contract unless it is explicitly converted into data operations and committed through LiveMap.
## Paths
Every operation targets a canonical `LivePath`.
A path identifies a data location, not a persistent identity.
Paths are arrays of valid path segments. String path syntaxes are not canonical mutation inputs.
The empty path `[]` identifies the data root.
## `set`
`library.at(path).set(value)` performs constructive assignment.
For primitive and array endpoints, `set` ordinarily assigns the supplied value at the path.
For object values, `set` may construct or update child state rather than requiring exact endpoint replacement.
Callers must not assume that an object-valued `set` always produces one public operation.
Use `replace` when exact endpoint replacement is required.
## `setMany`
`library.at(path).object.setMany(values)` performs explicit child assignments beneath a path.
Its meaning is equivalent to a batch of deliberate child writes.
It is not an alias for exact object replacement.
## `replace`
`library.at(path).replace(value)` performs exact assignment at the endpoint.
The previous endpoint value is replaced by the supplied value.
`library.at([]).replace(value)` replaces the data root.
Use `replace` when the complete endpoint value is authoritative.
## `delete`
`library.at(path).delete()` removes a non-root data value at the path.
A committed delete operation records:
- `kind: "delete"`
- `path`
- `prev`
- `next: undefined`
Deleting a value that does not produce a state change must result in a no-op commit.
Root deletion rejects rather than removing a Library; public Library removal is unsupported.
## `splice`
`library.at(path).array.splice(start, deleteCount, ...items)` performs a semantic array splice.
A committed splice operation records:
- `kind: "splice"`
- `path`
- `start`
- `removed`
- `inserted`
- `prev`
- `next`
Array helpers that are naturally splice operations should preserve splice semantics.
Examples include:
- push;
- unshift;
- pop;
- shift;
- insertion;
- removal;
- replacement of an array range.
Whole-array transformations may remain exact `set` or `replace` operations when no narrower semantic operation accurately represents them.
## `batch`
`batch(callback)` collects multiple writes into one atomic mutation.
A batch:
- validates the complete candidate state;
- mutates the live graph only after all operations pass;
- produces one commit;
- advances the revision at most once;
- emits subscriptions from the final committed state.
A failure in any operation invalidates the entire batch.
No earlier operation in the batch may remain applied after a later failure.
## Commits
The public aggregate `LiveMapCommit` has `kind: "map"`, `changed`, `prevRev`,
`rev`, and one ordered `operations` array. Ordinary entries are
`{ library, operation }`; topology `library-add` and `library-schema-use` entries
have their own tagged shapes. It is not the internal core `{ ops }` envelope.
Local admission returns `{ commit, libraries }`, not a bare commit. See the
[API reference](../livemap/api-livemap.md#local-runtime-admission).

A changed commit:

* has changed === true;
* has one or more normalized operations;
* has prevRev equal to the map revision before mutation;
* has rev === prevRev + 1.

A no-op commit:

* has changed === false;
* has no applied operations;
* has rev === prevRev;
* does not advance the map revision.

A rejected mutation produces no commit.

Revisions

A new map begins at revision 0.

The current revision is exposed as:

map.rev

Revision advancement is tied to committed state change, not method invocation.

The following do not consume a revision:

* no-op writes;
* malformed replay input;
* stale apply or replay attempts;
* replay conflicts;
* schema failures;
* editor failures;
* aborted batches.

A multi-operation batch or replay advances the revision once.

## Capture

`map.capture()` returns a detached `LiveMapSnapshot`: the ordered registry,
Schema sources/digests, encoded Library roots, document CSS, and a global revision.
It omits generated QUIDs, epochs, and issued ledgers. Public local capture/cut
support flat Documents. Authorized hosted cuts and Locus application saves
carry scoped Part Documents through their qualified admission paths. Internal
single-Library structural payloads are not the public registry snapshot format.
See [capture and replay](../livemap/capture-replay.md).

## Canonical document operations

Document-mode LiveMaps use a separate canonical path domain. `LiveMapDocumentPath` is a validated, detached, readonly numeric array of finite, non-negative safe-integer `$_content` indexes. It never admits data object keys.

Root interpretation is exact:

- document mode `[]` addresses the internal `_hson_root` content authority;
- `[i]` addresses top-level document node `i`;
- each later segment descends through the current Hson node's `$_content`; and
- descent through a primitive or beyond content is a structured conflict.

Canonical graph commits stage operations in ordinal order:

```text
ordinal 0 -> graph at commit.prevRev
ordinal i -> graph after ordinals 0..i-1
```

Paths and content indexes are interpreted at their own ordinal. They are never silently rebased against `prevRev`.

Live calls accept path-only `LiveMapDocumentRequestTarget` values. Current public replay is semantic: it rejects any supplied QUID witness, QUID-bearing graph content, or `ensure-quid` operation. Internal same-runtime history may retain a non-routing witness for stale-target diagnosis. Raw-QUID request targeting is rejected.

### Document operation matrix

| Operation | Path target and index domain | Staged structural effect | No-op and conflict rules |
|---|---|---|---|
| `set-attr` | Ordinary element path; canonical public name/value | No path changes | Exact existing value is a no-op; wrong node kind, protected name, invalid value, path, or witness conflicts. |
| `remove-attr` | Ordinary element path; canonical public name | No path changes | Missing attribute is a no-op; the same target/name conflicts apply. |
| `replace-attrs` | Ordinary element path; complete canonical public bag | No path changes | Exact bag equality is a no-op; malformed/protected bags and target conflicts reject. |
| `insert-content` | Hson-node parent path; index `0..length` at its ordinal | New subtree occupies `index`; siblings at and after it shift `+1` | Invalid insertion index/content, identity admission, mode change, path, or witness conflicts reject. |
| `replace-content` | Hson-node parent path; existing index | Old subtree at the slot is retired; siblings retain paths; replacement owns the slot | Equal content still retires ordinary elements outside verified lineage. Equal text alone is a no-op. Invalid slot/content, identity, mode, path, or witness conflicts reject. |
| `remove-content` | Hson-node parent path; existing index | Removed subtree retires; later siblings shift `-1` | A missing slot conflicts; a resulting document-mode change conflicts. |
| `move-content` | Hson-node parent path; existing `from` and `to` | Moved subtree and descendants move to final index `to`; intervening siblings shift once | `from === to` is a no-op; malformed/out-of-range indexes conflict. |
| legacy `ensure-quid` | Internal historical path and recorded QUID | Bounded same-runtime history handling only | Public replay rejects it before graph mutation or identity reservation. New demand does not produce this operation. |
| `replace-root` | No target; same document mode | Every old path retires and the supplied canonical root becomes authoritative | An explicit graph replacement retires the old elements even at equal content. Root admission and replay restrictions still apply. |

`move-content.to` is the final position after removal, not a pre-removal insertion boundary. Thus moving `1 -> 3` in `[a,b,c,d]` yields `[a,c,d,b]`, while `3 -> 1` yields `[a,d,b,c]`.

Mutation, replay, and reflection consume the same path-authoritative operation semantics. The neutral document-path module owns validation, resolution, ordering, equality, prefix, append/parent, deterministic encoding, and insertion/deletion/replacement/move/root path transforms. It contains no QUID behavior.

New generated identity acquisition is a map-owned runtime transaction. It
validates a path, stages the sparse overlay and issued ledger, preflights
attached LiveTree and DOM claims, and installs atomically. It does not
change the canonical application graph, advance `map.rev`, or publish an
application commit. No public LiveMap method requests it and callers cannot
select a QUID. Historical document and projected `ensure-quid` records remain
readable inside bounded internal history handling. Public replay rejects them,
including copied historical commits; it never allocates or installs a supplied
QUID.

Identity acquisition is package-internal and accepts a path-only target, as do
ordinary document mutations. This fence keeps raw QUID bytes from becoming
mutation addresses or handle constructors. Ineligible primitives and
structural carriers, malformed paths, and graph/overlay disagreement reject
before publication. Data eligibility is restricted to the semantic
`_hson_obj` or `_hson_arr` reached by the supplied user path; property and
array-item wrappers are never registration targets.

### Same-epoch identity non-reuse

Graph staging carries an immutable issued-QUID ledger alongside the sparse
active overlay. A successful local identity transaction enters both without
creating a graph revision; retirement changes only the active overlay. Each
later graph operation in a batch sees QUIDs issued by earlier ordinals even if
a later ordinal retires them. Allocation retries an issued candidate, while
legacy replay and incoming QUID-bearing content reject retired same-epoch
reuse without allocating. Active collision and retired issued reuse remain
distinct structured conflicts.

Failure publishes neither graph, revision, active overlay, issued ledger,
history, observation, nor handle state. Whole-root new-epoch admission instead
validates and seeds a fresh ledger from active metadata. Exact same-epoch
capture restoration retains the living monotonic ledger; it cannot roll state
back to the capture-time issued population.

### Data rename and move intent

Data object rename and array move are canonical semantic operations rather
than broad endpoint replacements:

| Operation | Domain | Exact effect | No-op and conflict rules |
|---|---|---|---|
| `rename` | Existing ordered object at `path`; own string `from`; string `to` | The source subtree is relabeled at its former position. An existing destination entry retires at its former position. Descendants retain their suffixes. | Missing source and invalid keys reject. `from === to` is a no-op only after source validation. |
| `move` | Existing dense array at `path`; nonnegative safe `from` and `to` valid in the staged array | The source subtree occupies final post-removal index `to`; intervening siblings shift once. Descendants retain their suffixes. | Invalid, negative, unsafe, or out-of-range indexes reject. `from === to` is a no-op. |

Both operations carry exact ordered `prev` and `next` witnesses in commits and
exact structural transport. Replay checks the staged `prev`, applies the semantic
operation directly in carrier space, and verifies `next`. Newly produced history
never collapses either operation to `set`, `replace`, or inferred structural
equality. No QUID is minted. Unit 11 transforms sparse identity paths directly
from `path`, `from`, and `to` without guessing from shape.

Rename rewrites the moved source prefix, preserves descendant suffixes, and
retires claims below a displaced destination. Move applies the final post-removal
index, follows descendants, and shifts intervening siblings exactly once.
Splice shifts surviving later claims and retires removed ranges. Delete, set,
and replace retire claims at or below the displaced target, including
structurally equal explicit replacement. Descendant leaf mutation does not
retire an identified ancestor container. These are metadata/path effects only;
ordinary mutation never allocates a QUID.

## Conditional application and replay

There is no public registry `apply({ prevRev, value })` convenience method. Use
selected endpoint replacement or `map.batch` for local writes. Locus admissions
and stages enter the authority queue; clients use configured actions or supported
governed document operations. Internal core conditional application does not add
a public mutation surface.

`map.replay(commit)` consumes a complete public aggregate commit at its recorded
base revision, with ordered named operations. The internal `{ prevRev, ops }`
form is not that public API. Public topology replay on Echo-composed maps is
fenced; Echo uses its managed replay path.

Replay validation occurs in this order:

1. validate the replay envelope;
2. validate every operation structurally;
3. validate the expected revision;
4. compare every declared prev with detached candidate state;
5. project every operation against the detached candidate;
6. compare every declared next with the computed result;
7. perform schema and graph preflight;
8. mutate once;
9. emit one commit.

Replay failure categories are distinct:

* INVALID_REPLAY
    * malformed envelope or operation record;
* STALE_REV
    * valid replay based on an old revision;
* REPLAY_CONFLICT
    * valid replay inconsistent with current or computed state;
* SCHEMA_VALIDATION
    * structurally valid replay rejected by schema.

Replay is atomic across all operations.

Equality

Generic data equality is ordered structural SameValue equality.

Object-property order and array order are semantic. Existing object properties
retain their position, new properties append in admitted order, and complete
replacement adopts the admitted order. `0` and `-0` are different. Missing is
different from every present value. Equality never normalizes or repairs a
candidate while comparing it.

Detached plain JavaScript objects follow the host language's integer-key
enumeration order. They are not used to reconstruct exact canonical order;
exact capture/replay uses the structural payload instead.

Defensive copying

Public commits, captures, and replay preparation must not retain mutable references supplied by callers.

Mutating an input path, object, array, prev, next, removed, or inserted value after a successful mutation must not alter:

* committed state;
* stored operation records;
* later feed events.

Data public objects are fresh ordinary objects built with own data
properties, including `__proto__`, `constructor`, and `prototype`. Mutating a
public result cannot alter canonical state, commits, later reads, or another
listener result.

Schema behavior

Schema validation examines the complete data candidate state.

Schema failure:

* occurs before live graph mutation;
* consumes no revision;
* emits no feed event;
* leaves the map unchanged.

Schema concerns shape and validity. It does not redefine mutation semantics.

Schema validates the same admitted data value domain. Optional means a
property may be missing; a present `undefined` value is invalid. Schema literals
are detached at definition and compared with ordered SameValue equality. Declarative refinements run in the canonical evaluator; executable callback
constraints are not part of the current public Hson Schema language.

Feed behavior

A changed commit may emit feed events after mutation.

A subscriber is notified at most once per commit.

For a subscriber path:

* event.op is the first overlapping operation;
* event.ops contains all overlapping operations;
* event.value is read from the final committed state;
* event.commit carries the complete revisioned commit.

No-op and rejected mutations emit no feed event.

Non-goals

This contract does not define:

* physical Hson node surgery;
* peer-to-peer merging;
* CRDT behavior;
* automatic stale-write rebasing;
* partial batch success;
* arbitrary distributed conflict resolution;
* DOM or LiveTree reconciliation.

Required invariants

Tests must continue to prove:

* schema preview and graph application remain equivalent;
* every failure mode is atomic;
* revisions advance only on changed commits;
* replay errors preserve their precedence;
* operation records are detached and transport-safe;
* semantic splice operations remain semantic;
* feed events reflect the final committed state.

---
