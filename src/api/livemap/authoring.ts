import { register_live_map_authoring, type LiveMapAuthoring } from "./livemap.authoring-capability.js";
import { document_authoring } from "./livemap.document.authoring.js";

export const documentAuthoring: LiveMapAuthoring = /* @__PURE__ */ register_live_map_authoring(document_authoring);
export type { LiveMapAuthoring } from "./livemap.authoring-capability.js";
