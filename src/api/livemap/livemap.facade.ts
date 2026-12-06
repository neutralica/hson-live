import { live_map_creation } from "./livemap.creation.js";
import { document_authoring } from "./livemap.document.authoring.js";

export const hsonLiveMap = /* @__PURE__ */ Object.freeze({
  create: /* @__PURE__ */ live_map_creation(document_authoring),
});
