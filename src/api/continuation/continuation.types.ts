import type { Echo } from "../../types/locus.types.js";
import type { LiveMap } from "../../types/livemap.types.js";
import type { LiveTree } from "../livetree/livetree.js";

export type HostedDocumentContinuation = Readonly<{
  tree: LiveTree;
  echo: Echo<LiveMap>;
}>;
