import { encode_qualified_document_fingerprint_graph } from "../livemap.document.view-state-codec.js";
import { canonical_flat_correspondence } from "../livemap.document.flat-effects.js";
import { remap_portable_document_css_identities } from "../../../internal/css/css-identity-translation.js";
import { sha256_sync } from "../../../core/sha256-sync.js";
const key=JSON.stringify;
const bytes=new TextEncoder();
const label=i=>"_"+i.toString(36).padStart(9,"0");
export function existingFingerprint(state,m={},graph=encode_qualified_document_fingerprint_graph(state.root)) {
  const {scopes,css} = state;
  const payload = scopes ? {graph,document:scopes.document,occurrences:scopes.occurrences,
    subjects:scopes.subjects.map(s => s.path),
    css:remap_portable_document_css_identities(css,new Map(scopes.subjects.map((s,i) => [s.name,label(i)])))} :
    {graph,...canonical_flat_correspondence(state.root,css,state.subjects)};
  const encoded = key(payload);
  m.fingerprintCalls=(m.fingerprintCalls??0)+1; m.fingerprintUtf8Bytes=(m.fingerprintUtf8Bytes??0)+bytes.encode(encoded).length;
  return sha256_sync(encoded);
}
