# Document Schema authoring and proof

The Schema 2.0 public Document declaration uses the bare **any** marker. The compiler and editor generate Document mode and declaration-specific evidence.

```ts
import { Hson, type HsonDocument } from "hson-live";

export const PageSchema = Hson.schema`<hson:schema:document any>`;
const page: HsonDocument<typeof PageSchema> =
  PageSchema.certify(Hson.document`<main id="hero" <section "body"/>/>`);
```

**Hson.document** produces authored source. Use **PageSchema.certify(candidate)** to qualify it as canonical Document with Schema proof. **HsonFromSchema<typeof PageSchema>** selects the same Document representation. The proof records the Schema declaration identity, and Document locations use the broad Document path contract.

The portable definition is **<schema "hson:schema" type "document">**. Existing internal graph contracts continue to cover exact tags, attributes, sequences, repetition, and references. Rich public Document authoring is deferred. A governed Document Library validates the [completed html/head/body page](../livemap/api-livemap.md#complete-governed-documents).
