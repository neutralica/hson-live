import { create_locus_fixture } from "./locus-definition-fixture.mts";
import { authority_definitions_from_catalog_fixture, authority_definitions_from_map_fixture } from "./locus-definition-fixture.mts";
import { strict_tagged_receiver_controls } from "./strict-tagged-receivers.mts";
import { Hson, hsonLiveMap, encode_ssr_bootstrap, decode_ssr_bootstrap, type HsonSchema } from "../../src/index.ts";

const Page: HsonSchema = Hson.schema.fromHson(`<schema "hson:schema" type "document" tag "html" content <sequence [<tag "head" content "empty">, <tag "body" content <sequence [<tag "main" content <sequence [<tag "p" content "string">]>>]>>]>>` as Parameters<typeof Hson.schema.fromHson>[0]);
const Data: HsonSchema = Hson.schema`<hson:schema:data <object <'value' <string>>>>`;

/** Identical server-side SSR composition in Node and a Worker isolate. */
export async function hosted_cut_fixture() {
  const map = hsonLiveMap.fromLibraries({
    page: { document: '<main <p "WORKER_PERMITTED_SENTINEL"/>/>', schema: Page },
    data: { json: { value: "WORKER_DATA_SENTINEL" }, schema: Data },
    private: { json: { value: "WORKER_PRIVATE_SENTINEL" }, schema: Data },
  });
  const locus = create_locus_fixture({ ...authority_definitions_from_map_fixture(map, [{ name: "page", ownership: "shared" }, { name: "data", ownership: "shared" },
      { name: "private", ownership: "private" }]), logicalMapId: "worker-projection-map", incarnationId: "worker-projection-incarnation", authorizeProjection: () => ({ libraries: ["page", "data"] }) });
  const session = await locus.session.create({ libraries: ["data", "page"] });
  const cut = session.now({ html: "page" });
  const encoded = encode_ssr_bootstrap(cut);
  const decoded = decode_ssr_bootstrap(encoded);
  locus.dispose();
  return { cut, encoded, decoded, strictTagged: strict_tagged_receiver_controls(), hasDocument: "document" in globalThis };
}
