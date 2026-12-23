import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import { add_interaction, bind_locus_http, Hson, hsonLiveMap } from "../../src/index.ts";
import { is_Node } from "../../src/core/node-guards.ts";
import type { ReadonlyHsonNode } from "../../src/core/types.ts";
import { locus_map_internal } from "../../src/internal/governor-maps.ts";
import type { InteractionDescriptor } from "../../src/types/interaction.descriptor.types.ts";
import type { open_test_projected_replica } from "../helpers/authority-current.mts";

type Commit = Parameters<ReturnType<typeof open_test_projected_replica>["replayHosted"]>[0];

function find(root: ReadonlyHsonNode, tag: string, path: number[] = []): number[] | undefined {
  if (root.$_tag === tag) return path;
  for (const [index, child] of root.$_content.entries()) {
    const found = is_Node(child) ? find(child, tag, [...path, index]) : undefined;
    if (found !== undefined) return found;
  }
}

export function registration(id: string, library: string, root: ReadonlyHsonNode): InteractionDescriptor {
  const path = find(root, "button");
  assert.ok(path);
  return { id, subject: { library, path }, kind: "browser", key: id, listener: {
    event: "click", target: "element", capture: false, once: true, passive: false, missingTarget: "ignore",
    preventDefault: false, stopPropagation: false, stopImmediatePropagation: false,
  } };
}

async function until(ready: () => boolean) {
  const deadline = Date.now() + 5_000;
  while (!ready()) {
    assert.ok(Date.now() < deadline, "Expected ordered HTTP delivery");
    await delay(5);
  }
}

export async function mixed_publications() {
  const locus = hsonLiveMap.locus.create({
    page: { access: "shared", document: "<main <section <button/> <span/>/> <hson-part lib:at=parts/anchor/>/>" },
    parts: { access: "private", parts: { anchor: { document: Hson.document`<i hson:part/>` } } },
  }, { authorizeProjection: ({ requested }) => requested });
  const binding = bind_locus_http(locus, { endpoint: "/mixed" });
  const http = hsonLiveMap.echo.transport.http({ endpoint: "http://witness.test/mixed",
    fetch: (url, options) => binding.handle(new Request(url, options), {}) });
  const commits: Commit[] = [];
  let echo: Awaited<ReturnType<typeof hsonLiveMap.echo.create>> | undefined;
  try {
    const shared = registration("SHARED", "page", locus_map_internal(locus).doc.must("page").root());
    await locus.stage(writer => { add_interaction(writer, shared); });
    const session = await locus.session.create({ libraries: ["page"], systemFeatures: ["interactions"] });
    const now = session.now();
    echo = await hsonLiveMap.echo.create({ now: structuredClone(now), credential: session.credential!,
      transport: { ...http, synchronization: { open: (request, observer, options) =>
        http.synchronization.open(request, { ...observer, onOutput(frame) {
          if (frame.type === "commit") commits.push({ ...frame.commit.commit, format: "hson-portable-aggregate-commit" });
          return observer.onOutput(frame);
        } }, options) } },
    });
    const receiving = echo;
    await until(() => receiving.sync.status === "caught_up");
    const cuts = [];
    for (const from of [0, 1]) {
      await locus.stage(writer => { writer.doc.must("page").at([1, 0, 0]).asElement().move(from, 1 - from); });
      cuts.push(session.now().libs);
      await until(() => receiving.sync.appliedRev === locus.rev && commits.length === cuts.length);
    }
    return { first: commits[0]!, next: commits[1]!, cut: cuts[0]!, nextCut: cuts[1]!, start: now.libs };
  } finally {
    echo?.dispose();
    http.dispose();
    binding.dispose();
    locus.dispose();
  }
}
