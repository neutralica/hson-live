import type { LiveMapLibraryIdentity } from "../../src/api/livemap/livemap.library.ts";
import type { InternalLiveMapAggregateAuthority } from "../../src/api/livemap/livemap.internal.ts";
import type { LiveMapGraphOp } from "../../src/types/livemap.types.ts";
import type { DocumentCompositionSource } from "../../src/api/livemap/livemap.document.composition.ts";
import { document_authoring } from "../../src/api/livemap/livemap.document.authoring.ts";
import {
  prepare_document_scoped_composition, prepare_document_scoped_operations, prepare_document_scoped_reconstruction,
} from "../../src/api/livemap/livemap.document.scoped-composition.ts";
import { prepare_document_scoped_library_styles, type PreparedDocumentScopedLibrary } from "../../src/api/livemap/livemap.document.scoped-library.ts";
import {
  capture_document_scoped_library, decode_document_scoped_library, restore_document_scoped_library_styles,
} from "../../src/api/livemap/livemap.document.scoped-portable.ts";
import { decode_document_scoped_effects, encode_document_scoped_effects, replay_document_scoped_effects } from "../../src/api/livemap/livemap.document.scoped-effects.ts";
import { read_admitted_part_member } from "../../src/api/livemap/livemap.parts.ts";
import { prepare_livemap_root } from "../../src/api/livemap/livemap.document.ts";
import { canonical_hson_graph_equal } from "../../src/core/canonical-hson-equal.ts";
import { validate_hson_schema_graph } from "../../src/internal/schema-hson-validation/validate-canonical-hson.ts";
import { assert_complete_document } from "../../src/internal/complete-document-validation.ts";
import { render_portable_document_stylesheet_carriers } from "../../src/internal/css/portable-document-stylesheet.ts";

/** Build explicit test operands for the shared scoped codec and planner. Installation belongs to the registry or Echo. */
export function scoped_candidate_fixture(graph: InternalLiveMapAggregateAuthority) {
  function validate(library: LiveMapLibraryIdentity, candidate: PreparedDocumentScopedLibrary) {
    const schema = graph.librarySchema(library);
    if (schema !== undefined) validate_hson_schema_graph(schema, candidate.root);
    assert_complete_document(candidate.root, render_portable_document_stylesheet_carriers(candidate.stylesheet));
    candidate.assertCurrent();
    return candidate;
  }
  function context(library: LiveMapLibraryIdentity, root: DocumentCompositionSource["root"]) {
    const binding = graph.libraryBinding(library);
    if (binding === undefined) throw new Error("Scoped fixture belongs to another map authority.");
    if (binding.mode !== "document") throw new Error("Expected installed document Library.");
    const prepared = prepare_livemap_root(root, "document");
    if (!canonical_hson_graph_equal(root, prepared.root)) throw new Error("Expected canonical graph coordinates.");
    return { owner: library, root: prepared.root, overlay: prepared.documentOverlay!, issued: graph.identityEpoch().issued() };
  }
  function authority(check = graph.captureFence()) {
    check();
    const pending = graph.prepare([]);
    try { graph.assertPrepared(pending); } finally { graph.discard(pending); }
    return {
      identityOwner: graph.identityEpoch().owner,
      assertCurrent: () => { check(); graph.assertPublicMutationAllowed(); },
      lowerAuthored: document_authoring.lower,
      readPart(collection: string, member: string) {
        const binding = graph.libraryBindings().find(binding => binding.name === collection);
        if (binding?.validation !== "hson-part-collection-v1") throw new Error(`Unknown governed Part collection ${collection}.`);
        const part = read_admitted_part_member(graph.projectData(binding.identity, [member]), member);
        if (part === undefined) throw new Error(`Unknown Part member ${collection}/${member}.`);
        return part;
      },
    };
  }
  function check_owner(candidate: PreparedDocumentScopedLibrary) {
    if (graph.libraryBinding(candidate.owner)?.mode !== "document") throw new Error("Scoped fixture is for another Library.");
    candidate.assertCurrent();
  }
  return {
    author(library: LiveMapLibraryIdentity, source: DocumentCompositionSource) {
      const owner = authority();
      const composition = document_authoring.compose("candidate", source, owner.readPart);
      owner.assertCurrent();
      return validate(library, prepare_document_scoped_library_styles(
        prepare_document_scoped_composition({ ...context(library, composition.root), root: composition.root }, composition, owner), graph.stylesheet(library)));
    },
    edit(before: PreparedDocumentScopedLibrary, operations: readonly LiveMapGraphOp[]) {
      check_owner(before);
      return validate(before.owner, prepare_document_scoped_library_styles(
        prepare_document_scoped_operations(before, before.scopes, operations, authority(before.assertCurrent)),
        before.stylesheet, before, true));
    },
    serializeEffects(candidate: PreparedDocumentScopedLibrary) {
      check_owner(candidate);
      if (candidate.effects === undefined) throw new Error("Scoped candidate has no incremental operation evidence.");
      return encode_document_scoped_effects(candidate.effects);
    },
    capture(candidate: PreparedDocumentScopedLibrary) {
      check_owner(candidate);
      return capture_document_scoped_library(candidate);
    },
    receive(before: PreparedDocumentScopedLibrary, input: unknown) {
      check_owner(before);
      const schema = graph.librarySchema(before.owner);
      const owner = authority(before.assertCurrent);
      return validate(before.owner, replay_document_scoped_effects(before, decode_document_scoped_effects(input), owner, undefined,
        root => { if (schema !== undefined) validate_hson_schema_graph(schema, root); }));
    },
    restore(library: LiveMapLibraryIdentity, input: unknown) {
      const owner = authority();
      const portable = decode_document_scoped_library(input);
      return validate(library, restore_document_scoped_library_styles(
        prepare_document_scoped_reconstruction(context(library, portable.root), portable.scopes, owner), portable));
    },
  };
}
