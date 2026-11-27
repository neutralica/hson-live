import { parentPort, workerData } from "node:worker_threads";
import { Hson } from "../../../src/hson-authoring.js";
import { admit_authored_hson_schema, hson_schema_digest, compiled_hson_schema_of } from "../../../src/api/schema/hson-schema.js";
import type { HsonSchemaData } from "../../../src/api/transform/transform.types.js";
import { HsonSchemaError } from "../../../src/api/livemap/livemap.error.js";

export type TransportCase = { authored: string; portable: HsonSchemaData; candidates: readonly string[] };

export function reconstruct({ authored, portable, candidates }: TransportCase) {
  if (admit_authored_hson_schema(authored).toHson() !== portable) throw Error("Transported definition differs from independent compilation");
  const handle = Hson.schema.fromHson(portable);
  return {
    portable: handle.toHson(), digest: hson_schema_digest(handle), graph: compiled_hson_schema_of(handle).graph,
    outcomes: candidates.map(source => {
      const value = Hson.data.fromSource(source);
      try { handle.certify(value); return value.toHson(); }
      catch (error) { if (error instanceof HsonSchemaError) return error.issues; throw error; }
    }),
  };
}

if (parentPort) {
  const fixtures: TransportCase[] = workerData;
  parentPort.postMessage(fixtures.map(reconstruct));
}
