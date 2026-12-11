import type { HsonNode } from "../core/types.js";
import type { AuthorityProjectionSnapshot } from "../types/locus.projection.types.js";
import type { BrowserRealizationHtml } from "../api/ssr/ssr.types.js";
import { plan_browser_realization } from "./browser-realization/browser-realization-plan.js";
import { plan_managed_document_css } from "./browser-realization/managed-document-css.js";
import { decode_portable_document_stylesheet, render_portable_document_stylesheet_carriers } from "./css/portable-document-stylesheet.js";
import { serialize_browser_realization, type ObserveRealizedElement } from "./browser-realization/browser-realization-serialize.js";
import { DocumentSsrError } from "./document-cut.error.js";
import { HOSTED_IGNITION_ATTRIBUTE } from "./hosted-ignition-attribute.js";
import type { PortableDocumentQuads } from "../types/livemap.types.js";
import { plan_portable_document_subjects } from "./browser-realization/portable-document-subjects.js";
import { decode_hosted_root, HOSTED_MAX_SNAPSHOT_BYTES } from "../api/livemap/livemap.hosted.js";
import { document_css_subject_identities } from "./css/css-identity-translation.js";

/** Realize the same captured graph, managed CSS and correspondence for local and hosted HTML. */
export function realize_captured_document(library: Readonly<{
  root: AuthorityProjectionSnapshot["libraries"][number]["root"];
  css?: AuthorityProjectionSnapshot["libraries"][number]["css"];
  quads?: PortableDocumentQuads;
  scopes?: AuthorityProjectionSnapshot["libraries"][number]["scopes"];
}>, observe?: ObserveRealizedElement): BrowserRealizationHtml {
  let root: HsonNode;
  try {
    root = decode_hosted_root(library.root, HOSTED_MAX_SNAPSHOT_BYTES);
  } catch (cause) {
    throw new DocumentSsrError("bootstrap", "The session document could not be decoded.", cause);
  }
  const { css, quads } = captured_document_presentation(library);
  return realize_document(root, css, quads === undefined ? undefined : { quads }, observe);
}

/** Derive the exact managed styles and portable carriers emitted by Document rendering. @internal */
export function captured_document_presentation(library: Readonly<{
  css?: AuthorityProjectionSnapshot["libraries"][number]["css"];
  quads?: PortableDocumentQuads;
  scopes?: AuthorityProjectionSnapshot["libraries"][number]["scopes"];
}>): Readonly<{ css: readonly string[]; quads?: PortableDocumentQuads }> {
  const stylesheet = library.css;
  const css = render_portable_document_stylesheet_carriers(decode_portable_document_stylesheet(stylesheet));
  if (stylesheet === undefined || document_css_subject_identities(stylesheet, "inbound").length === 0) return { css };
  const quads = library.scopes === undefined ? library.quads
    : [...library.scopes.subjects].sort((left, right) => left.name < right.name ? -1 : left.name > right.name ? 1 : 0);
  return { css, quads };
}

export function realize_document(root: HsonNode, css: readonly string[] = [],
  subjects?: Readonly<{ quads?: PortableDocumentQuads }>, observe?: ObserveRealizedElement): BrowserRealizationHtml {
  try {
    const browser = plan_browser_realization(root);
    const addressed = subjects === undefined ? browser : plan_portable_document_subjects(browser, root, subjects.quads);
    const plan = plan_managed_document_css(addressed, css);
    if (plan.roots.length !== 1 || plan.roots[0]?.kind !== "element") {
      throw new Error("Document SSR requires exactly one ordinary canonical document root.");
    }
    return serialize_browser_realization(plan, observe) as BrowserRealizationHtml;
  } catch (cause) {
    throw new DocumentSsrError(
      "realize",
      "The captured canonical document is not compatible with browser-parser realization.",
      cause,
    );
  }
}

/** Hosted client egress: both siblings are derived from the admitted session snapshot. */
export function cut_hosted_projection(
  snapshot: AuthorityProjectionSnapshot,
  selected: string,
): Readonly<{
  capture: Readonly<{ html: BrowserRealizationHtml; libs: AuthorityProjectionSnapshot; document: string }>;
  baseVerified: boolean;
  hasIgnition: boolean;
}> {
  if (typeof selected !== "string") {
    throw new DocumentSsrError("select", "A session HTML document selection is required.");
  }
  const library = snapshot.libraries.find((entry) => entry.name === selected && entry.mode === "document");
  if (library === undefined) {
    throw new DocumentSsrError("select", "The requested session HTML document is unavailable.");
  }
  let baseVerified = true;
  let hasIgnition = false;
  const html = realize_captured_document(library, element => {
    hasIgnition ||= element.attrs.some(attr => attr.name.toLowerCase() === HOSTED_IGNITION_ATTRIBUTE);
    if (!baseVerified || element.localName.toLowerCase() !== "base") return;
    const href = element.attrs.find(attr => attr.name.toLowerCase() === "href")?.value;
    if (href !== undefined) baseVerified = base_preserves_origin(href);
  });
  return Object.freeze({ capture: Object.freeze({ html, libs: snapshot, document: selected }), baseVerified, hasIgnition });
}

// The response origin is unknown at capture. Verify that the origin-relative
// loader and endpoint remain same-origin for each lowered base in the final plan.
function base_preserves_origin(href: string): boolean {
  if (href.startsWith("//") || /[^A-Za-z0-9_./?#=&%\-]/.test(href)) return false;
  const origin = "https://hson.invalid";
  try { return new URL(href, origin).origin === origin; }
  catch { return false; }
}
