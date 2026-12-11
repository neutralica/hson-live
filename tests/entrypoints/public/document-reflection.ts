import {
  ANY_DOCUMENT, Hson, hsonLiveMap, hsonLiveTree,
  type HsonDocument, type HsonSchema,
} from "hson-live";
import type {
  LiveMapDocumentBindingSource, LiveMapDocumentLibrary,
} from "hson-live/livemap";
import type { LiveTree } from "hson-live/livetree";
import type { LocusDocumentLibrary } from "hson-live/locus";
import type { EchoLocalDocumentLibrary, EchoProjectedDocumentLibrary } from "hson-live/echo";

// The original consumer failure: inferred, Schema-free, public construction/selection.
const libraries = hsonLiveMap.create({
  page: { document: '<main "Ready"/>' },
  authored: { document: Hson.document`<main "Ready"/>` },
  state: { json: { count: 0 } },
  components: { parts: { button: { document: "<button hson:part />" } } },
});
const page = libraries.doc.must("page");
hsonLiveTree.attach(page) satisfies LiveTree;
hsonLiveTree.attach(libraries.doc.page);
hsonLiveTree.attach(libraries.doc.must("authored"));
const optional = libraries.doc("page");
if (optional !== undefined) hsonLiveTree.attach(optional);
hsonLiveTree.attach(page);

// Preserve the previously passing Schema-backed and explicitly annotated forms.
const schematized = hsonLiveMap.create({
  page: { document: '<main "Ready"/>', schema: Hson.schema.fromHson(`<schema "hson:schema" type "document" tag "main" content "string">` as Parameters<typeof Hson.schema.fromHson>[0]) },
});
hsonLiveTree.attach(schematized.doc.must("page"));
declare const legacy: LiveMapDocumentLibrary;
declare const unknownEvidence: LiveMapDocumentLibrary<unknown, "page">;
type DocumentNode = ReturnType<LiveMapDocumentLibrary["root"]>;
declare const broadEvidence: LiveMapDocumentLibrary<DocumentNode, "page", typeof ANY_DOCUMENT>;
hsonLiveTree.attach(legacy);
hsonLiveTree.attach(unknownEvidence);
hsonLiveTree.attach(broadEvidence);

// A precise materialized graph and independent Schema identity, as supplied by
// the Schema compiler. Reflection must neither demand nor manufacture this proof.
type PageGraph = Readonly<{
  $_tag: "_hson_root";
  $_content: readonly [Readonly<{
    $_tag: "main";
    $_content: readonly [Readonly<{ $_tag: "_hson_str"; $_content: readonly [string] }>];
  }>];
}>;
declare const pageIdentity: unique symbol;
declare const otherIdentity: unique symbol;
declare const Page: HsonSchema<PageGraph, "document", typeof pageIdentity>;
declare const Other: HsonSchema<PageGraph, "document", typeof otherIdentity>;
const preciseLibraries = hsonLiveMap.create({
  page: { document: '<main "Ready"/>', schema: Page },
});
const precise = preciseLibraries.doc.must("page");
hsonLiveTree.attach(precise);
hsonLiveTree.attach(precise);
precise.schema.get() satisfies typeof Page;
const certified: HsonDocument<typeof Page> = Page.certify(Hson.document`<main "Ready"/>`);
void certified;

function reflect<TDocument extends LiveMapDocumentBindingSource>(document: TDocument): TDocument {
  hsonLiveTree.attach(document);
  return document;
}
reflect(page) satisfies typeof page;
reflect<typeof precise>(precise) satisfies typeof precise;

// All placement modes produce the same LiveTree.
declare const root: Element;
const continued = hsonLiveTree.attach(page, { adopt: root });
continued satisfies LiveTree;
continued.currentRoot() satisfies LiveTree | undefined;
continued.realization?.realizedRevision;
continued.disposeAttachment();
hsonLiveTree.attach(precise, { mount: root }) satisfies LiveTree;
// @ts-expect-error Mount and exact SSR adoption are mutually exclusive.
hsonLiveTree.attach(page, { mount: root, adopt: root });
// @ts-expect-error The selected Document remains subject to its Schema.
precise.at([0]).replace(false);

// Reflection leaves logical endpoint/refinement and mutation constraints intact.
page.at([]).asElement()?.attrs.set("title", "next");
precise.at([]).asElement()?.insert(0, "next");
precise.at([0]).replace("next");
precise.proxy([0]).$_.replace("next");
// @ts-expect-error A text endpoint cannot be replaced with an element.
precise.at([0]).replace({ $_tag: "p", $_content: [] });
// @ts-expect-error An element's text insertion does not accept an object.
precise.at([]).asElement()?.insert(0, {});
// @ts-expect-error A known text endpoint has no element attributes.
precise.at([0]).attrs.set("title", "next");
// @ts-expect-error Broad logical descendants retain their narrower replacement domain.
page.at([0]).at([0]).replace(null);
// @ts-expect-error Broad logical descendants do not accept numeric replacements.
page.at([0]).replace(123);
// @ts-expect-error Attribute values must be supported public attribute values.
page.at([]).asElement()?.attrs.set("title", []);
// @ts-expect-error Precise paths still reject an impossible child.
precise.at([1]);
// @ts-expect-error Reflection cannot widen the governing Schema.
precise.schema.use(ANY_DOCUMENT);
// @ts-expect-error Matching graph shapes do not establish Schema identity.
precise.schema.use(Other);
// @ts-expect-error A broad handle does not prove this exact Schema.
const forged: typeof precise = page;
const ordinaryAuthored = Hson.document`<main "Ready"/>`;
// @ts-expect-error Ordinary authored text lacks certification by Page.
const unproved: HsonDocument<typeof Page> = ordinaryAuthored;
// @ts-expect-error Certification for another identity does not prove Page.
const wrongProof: HsonDocument<typeof Page> = Other.certify(Hson.document`<main "Ready"/>`);

// Incompatible families, locations, and incomplete structural lookalikes reject.
// @ts-expect-error Data is not a Document Library.
hsonLiveTree.attach(libraries.data.must("state"));
// @ts-expect-error Parts is not a Document Library.
hsonLiveTree.attach(libraries.parts.must("components"));
// @ts-expect-error A document location is not a selected Document Library.
hsonLiveTree.attach(page.at([]));
// @ts-expect-error Reflection requires canonical document edits and observations.
hsonLiveTree.attach({ mode: "document", root: page.root });
// @ts-expect-error Primitive values lack Document capabilities.
hsonLiveTree.attach("page");
// @ts-expect-error An aggregate is not a selected Document Library.
hsonLiveTree.attach(libraries);
// @ts-expect-error Data cannot be passed to the Mirror facade.
hsonLiveTree.attach(libraries.data.must("state"));
// @ts-expect-error Parts cannot be continued as a Document.
hsonLiveTree.attach(libraries.parts.must("components"), { adopt: root });

// Governed handles must still go through the facade's authority-aware selection.
declare const locus: LocusDocumentLibrary;
declare const projected: EchoProjectedDocumentLibrary;
declare const local: EchoLocalDocumentLibrary;
hsonLiveTree.attach(locus);
hsonLiveTree.attach(projected);
hsonLiveTree.attach(local);
declare const preciseLocus: LocusDocumentLibrary<PageGraph, typeof Page>;
declare const preciseProjected: EchoProjectedDocumentLibrary<PageGraph, typeof Page>;
declare const preciseLocal: EchoLocalDocumentLibrary<PageGraph, typeof Page>;
hsonLiveTree.attach(preciseLocus);
hsonLiveTree.attach(preciseProjected);
hsonLiveTree.attach(preciseLocal);
preciseProjected.schema.get() satisfies typeof Page;
preciseLocal.schema.get() satisfies typeof Page;
// @ts-expect-error Projected Schema access remains read-only after reflection.
preciseProjected.schema.use(Page);
// @ts-expect-error Local Echo Schema identity remains precise after reflection.
preciseLocal.schema.use(Other);
// @ts-expect-error Read-only Schema access cannot gain mutation authority.
locus.schema.use(Page);

void [forged, unproved, wrongProof];
