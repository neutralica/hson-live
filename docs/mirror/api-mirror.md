# Document attachment after Mirror retirement

The Mirror entrypoint was retired. Attach a local Document Library directly
with the public LiveTree API.

```ts
import { hsonLiveMap, hsonLiveTree } from "hson-live";

const map = hsonLiveMap.create({ page: { document: '<main "Hello"/>' } });
const page = map.doc.must("page");
const tree = hsonLiveTree.attach(page, { mount: document.body });
console.log(tree.find.must.byTag("main").dom.el());
tree.disposeAttachment();
```

For hosted continuation, use `continue_hosted_document` and release the
returned tree attachment and Echo owner. See the [LiveTree reference](../livetree/api-livetree.md)
and [document continuation guide](../document-continuation.md).
