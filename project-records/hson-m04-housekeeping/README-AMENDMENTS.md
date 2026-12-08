# Proposed README amendments for owner review

## Root README

In **LiveMap**, replace the two construction examples and their lead-ins with the following.

Create a standalone LiveMap with named Libraries. The `json` field takes ordinary Data and the `document` field takes authored Hson Document source. Select the named Library before addressing a path.

```ts
import { hsonLiveMap } from "hson-live/livemap";

const map = hsonLiveMap.create({
  state: { json: { count: 2, items: ["one", "two"] } },
  page: { document: '<main <section <p "Hello"/>/>/>' },
});

const state = map.data.must("state");
state.at(["count"]).update(value => Number(value) + 1);
state.at(["items"]).asArray()?.array.push("three");
console.log(state.snap());

const page = map.doc.must("page");
// Logical paths start at the completed page's html element.
const paragraph = page.at([1, 0, 0, 0]);
paragraph.asElement()?.attrs.set("id", "intro");
```

In the last sentence of that section, replace `map.at(...)` with `library.at(...)`. In **LiveMap - LiveTree Integration**, replace the `state` construction at the start of the example with the following.

```ts
import { hsonLiveMap } from "hson-live/livemap";

const map = hsonLiveMap.create({ state: { json: { count: 0 } } });
const state = map.data.must("state");
```

In **LiveHost**, add a third line to the route summary and replace the paragraph immediately after that diagram with the text and example below.

```text
managed Document:      request -> LiveHost Node -> authorized Locus Document and live browser bootstrap
```

Applications own their routes, domain topology, Action definitions, authorization policy and storage. For an ordinary managed Document route, pass a Locus Document to the route or return the selected handle from an authorized handler. LiveHost Node acquires the scoped Session, renders the HTML and serves the matched browser module and transport endpoints. Use the Document's `.render` callable on routes that serve HTML alone.

```ts
import { hsonLiveHost } from "hson-live/livehost";
import { hsonLiveMap } from "hson-live/livemap";

const locus = hsonLiveMap.locus.create({
  home: { document: '<main "Welcome"/>', access: "shared" },
}, {
  authorizeProjection: () => ({ libraries: ["home"] }),
});
const app = hsonLiveHost.create({ name: "welcome" });
app.GET("/", locus.doc.must("home"));
app.GET("/print", locus.doc.must("home").render);
```

Host `app` with `start_node_application_host`. Applications can also produce custom responses through the explicit SSR and continuation APIs. [Ordinary Document delivery](docs/livehost/overview.md#ordinary-document-delivery) · [Delivery and continuation](docs/document-continuation.md#delivery-and-continuation)

## Editor README

In the Schemas paragraph, replace the last sentence with the following.

Assign a Schema to a named Library in `hsonLiveMap.create({ state: { json: value, schema: StateSchema } })` to govern its contents. The `json` field accepts ordinary Data or a Data carrier. Use `hson` for authored Data source.

After the application-export paragraph in **Local applications**, insert the following.

A workspace application can serve a managed Document by registering `app.GET("/", locus.doc.must("home"))`. The Locus projection policy must grant access to `home`. LiveHost Node handles the scoped Session, rendered HTML, browser bootstrap and transport. To serve HTML without live browser attachment, register the Document's `.render` callable.

## Historical D3/D5 fixture README

Replace only the last sentence with “Current Schema admission uses named Libraries in `hsonLiveMap.create(...)`.”
