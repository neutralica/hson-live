// Internal rich graph controls exercise the portable semantic contract.
import { Hson, type HsonNode, type HsonSchema, type HsonSchemaData } from "hson-live/hson";

declare const proof: unique symbol;
type Proven<T, Name extends string> = Readonly<T> & { readonly [proof]: Name };
type OpenAttrs = Readonly<Record<string, unknown>>;
type Cluster<Children extends readonly unknown[]> = { readonly $_tag: "_hson_elem"; readonly $_content: Children };
type Root<Child> = { readonly $_tag: "_hson_root"; readonly $_content: readonly [Child] };
type Element<Tag extends string, Content = readonly HsonNode[]> = {
  readonly $_tag: Tag;
  readonly $_attrs?: OpenAttrs;
  readonly $_content: Content;
};
type Text = Proven<{ readonly $_tag: "_hson_str"; readonly $_content: readonly [string] }, "text">;
type Section = Proven<Element<"section", readonly [Cluster<readonly [Text]>]>, "section">;
type Main = Proven<{
  readonly $_tag: "main";
  readonly $_attrs: OpenAttrs & {
    readonly id: string;
    readonly hidden?: "hidden";
  };
  readonly $_content: readonly [Cluster<readonly [Section]>];
}, "main">;
type Html = Proven<Element<"html", readonly [Cluster<readonly [
  Proven<Element<"head">, "head">, Proven<Element<"body">, "body">,
]>]>, "html">;

declare const pageIdentity: unique symbol;
declare const mainIdentity: unique symbol;
declare const htmlIdentity: unique symbol;
export type PageEvidence = { value: Proven<Root<Main>, "page document">; mode: "document"; identity: typeof pageIdentity };
export type MainDocumentEvidence = { value: Proven<Root<Proven<Element<"main">, "main element">>, "main document">; mode: "document"; identity: typeof mainIdentity };

export const PageSchema = Hson.schema.fromHson(
  '<schema "hson:schema" type "document" tag "main" attrs <props <id "string" hidden <optional "flag">>> content <sequence [<tag "section" content "string">]>>' as HsonSchemaData,
) as HsonSchema<PageEvidence["value"], "document", typeof pageIdentity>;

export const firstSchema = Hson.schema.fromHson(
  '<schema "hson:schema" type "document" tag "html" content <sequence [<tag "head">, <tag "body">]>>' as HsonSchemaData,
) as HsonSchema<Proven<Root<Html>, "html document">, "document", typeof htmlIdentity>;
