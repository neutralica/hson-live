import { required_reads } from "../../internal/required-reads.js";
import { make_parts_facade } from "../../internal/parts-facade.js";
import { make_family_selectors } from "../../internal/library-selectors.js";
import { resolve_livemap_library_internal } from "../livemap/livemap.libraries.js";
import { read_document_quad } from "../../internal/governed-document.js";
import { document_css_reads } from "../../internal/document-css-commands.js";
import { live_observation, live_subscription, read_data_location, read_document_location, type DataLocationObservations } from "../../internal/library-observation.js";
import { mark_browser_html_producer } from "../../internal/browser-html-producer.js";
import type { LiveMap } from "../../types/livemap.types.js";
import type { LocusActionContext, LocusActionOrigin } from "../../types/locus.types.js";
import type { LocusHostedAggregateStageWriter } from "./locus.aggregate.js";

export function make_locus_action_context(map: LiveMap, assertReadable: () => void) {
  let actionSequence = 0;
  const observe = live_observation(assertReadable);
  const readFacades = new WeakMap<object, ReturnType<typeof readLib>>();
  const readLib = (selected: import("../../types/livemap.types.js").LiveMapDataLibrary | import("../../types/livemap.types.js").LiveMapDocumentLibrary, parts: boolean) => {
    if (selected.mode !== "document") {
      const handle = Object.freeze({
        mode: selected.mode, get rev() { assertReadable(); return selected.rev; }, root: observe(() => selected.root()),
        snap: observe((path?: import("../../types/livemap.types.js").LivePath) => path === undefined ? selected.snap() : selected.snap(path)),
        hson: observe(() => selected.hson()),
        must: required_reads(observe(() => selected.snap()), observe(() => selected.hson())), schema: Object.freeze({ get: observe(() => selected.schema.get()) }),
        at: observe((path: import("../../types/livemap.types.js").LivePath) => {
          const location: DataLocationObservations = selected.at(path);
          return read_data_location(location, assertReadable);
        }),
      });
      return parts ? make_parts_facade(handle, observe((key: string) => selected.snap([key]) !== undefined)) : handle;
    }
    return Object.freeze({
      mode: "document" as const, get rev() { assertReadable(); return selected.rev; }, root: observe(() => selected.root()),
      snap: observe(() => selected.snap()), hson: observe(() => selected.hson()),
      must: required_reads(observe(() => selected.snap()), observe(() => selected.hson())), watch: live_subscription(selected.watch.bind(selected), () => { assertReadable(); void selected.rev; }),
      render: mark_browser_html_producer(observe(() => selected.render())), commits: Object.freeze({ observe: live_subscription(selected.commits.observe, () => { assertReadable(); void selected.rev; }) }),
      schema: Object.freeze({ get: observe(() => selected.schema.get()) }),
      css: document_css_reads(selected.css, assertReadable),
      document: Object.freeze({ root: observe(() => selected.root()), content: observe(() => selected.document.content()),
        attrs: Object.freeze({ get: observe(selected.document.attrs.get), has: observe(selected.document.attrs.has),
          keys: observe(selected.document.attrs.keys), must: Object.freeze({ get: observe(selected.document.attrs.must.get) }) }),
        flags: Object.freeze({ has: observe(selected.document.flags.has) }),
      }),
      at: observe((path: readonly number[]) => read_document_location(selected.at(path), assertReadable)),
      q: observe((name: string) => { const subject = selected.q(name); return subject === undefined ? undefined : read_document_quad(subject, assertReadable); }),
    });
  };
  const readNamespaces = make_family_selectors(name => {
    assertReadable();
    const binding = resolve_livemap_library_internal(map, name);
    if (binding === undefined) return undefined;
    let handle = readFacades.get(binding.handle);
    if (handle === undefined) { handle = readLib(binding.handle, binding.family === "parts"); readFacades.set(binding.handle, handle); }
    return { ...binding, handle };
  });

  return (stage: LocusHostedAggregateStageWriter, origin: LocusActionOrigin): LocusActionContext =>
    Object.freeze({ ...readNamespaces, stage, seq: ++actionSequence, origin }) as unknown as LocusActionContext;
}
