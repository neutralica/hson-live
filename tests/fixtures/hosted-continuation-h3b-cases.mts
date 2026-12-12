import { flat_correspondence_cases } from "./flat-correspondence-cases.mts";
import { flat_transaction_cases } from "./flat-transaction-cases.mts";
import assert from "node:assert/strict";
import { hsonLiveMap, bind_locus_http, continue_hosted_document } from "../../src/index.ts";
import { FakeElement, FakeText, install_fake_document } from "../helpers/fake-document.mts";
import { runtime_for_tree } from "../../src/api/livetree/runtime/livetree-runtime.ts";
import { get_node_for_el } from "../../src/api/livetree/utils/node-map-helpers.ts";
import { set_hosted_startup_fault_hook_for_tests } from "../../src/api/continuation/continue-hosted-document.ts";
import { echo_receiving_document_handoff_internal } from "../../src/api/echo/echo.receiving-replica.ts";
import type { EchoReplicaTransport } from "../../src/types/echo.transport.types.ts";
import { node } from "./locus-scoped-ssr-cases.mts";

export async function hosted_h3b_cases(check: (name: string, run: () => Promise<void>) => Promise<void>) {
  await flat_correspondence_cases(check);
  await flat_transaction_cases(check);
  install_fake_document();
  for (const failure of ["none", "recovered", "publish", "cleanup"] as const) {
    await check(`scoped continuation, introduced identities and ${failure} startup rollback`, async () => {
      const locus = hsonLiveMap.locus.create({ "parts": { parts: { item: { document: '<b hson:part @:root <span @:label "Original"/>/>' } }, access: "private" }, "page": { document: '<main @:root <hson-part @:left lib="parts" at="item"/> <hson-part @:right lib="parts" at="item"/>/>', access: "shared" }, "flat": { document: '<main <i/>/>', access: "shared" } }, { authorizeProjection: ({ requested }) => ({ libraries: requested.libraries }) });
      const session = await locus.session.create({ libraries: ["page", "flat"] });
      const now = session.now({ html: "page" });
      const root = new FakeElement("main"), left = new FakeElement("b"), right = new FakeElement("b");
      const label = new FakeElement("span"), rightLabel = new FakeElement("span");
      const text = new FakeText("Original"), rightText = new FakeText("Original");
      label.appendChild(text); rightLabel.appendChild(rightText); left.appendChild(label); right.appendChild(rightLabel);
      root.appendChild(left); root.appendChild(right);
      const html = new FakeElement("html"), head = new FakeElement("head"), body = new FakeElement("body");
      html.appendChild(head); html.appendChild(body); body.appendChild(root);
      const currentMain = () => {
        const currentBody = html.childNodes[1];
        assert.ok(currentBody instanceof FakeElement && currentBody.localName === "body");
        const main = currentBody.childNodes[0];
        assert.ok(main instanceof FakeElement && main.localName === "main");
        return main;
      };
      const binding = bind_locus_http(locus, { endpoint: "/h3b" });
      const http = hsonLiveMap.echo.transport.http({ endpoint: "http://h3b.test/h3b",
        fetch: (input, init) => binding.handle(new Request(input, init), {}) });
      let subscriptions = 0, inject = failure !== "none", replaySeen = false;
      const transport: EchoReplicaTransport = { operations: http.operations, attachment: http.attachment,
        synchronization: { async open(request, observer, options) {
          subscriptions++; let active = true;
          const finish = () => { if (active) { active = false; subscriptions--; } };
          const subscription = await http.synchronization.open(request, {
            onOutput: observer.onOutput, onEnd(end) { finish(); observer.onEnd(end); },
          }, options);
          return { cancel() { finish(); subscription.cancel();
            if (inject && failure === "cleanup") throw Error("Injected cleanup failure"); } };
        } } };
      const options = { now, credential: session.credential!, root: html as unknown as Element, transport };
      try {
        await locus.stage(w => {
          w.doc.must("page").at([1,0,0]).asElement().attrs.set("title", "recovered");
          w.doc.must("page").at([1,0,0,0,0]).replace("Changed");
          w.doc.must("page").at([1,0,1]).delete();
          w.doc.must("page").at([1,0]).asElement().insert(1, node('<hson-part lib="parts" at="item"/>'));
        });
        set_hosted_startup_fault_hook_for_tests((point, echo) => {
          if (point === "recovered") {
            const current = currentMain().childNodes[0]; assert.ok(current instanceof FakeElement);
            assert.equal(current.getAttribute("title"), "recovered");
            const span = current.childNodes[0]; assert.ok(span instanceof FakeElement);
            const value = span.childNodes[0]; assert.ok(value instanceof FakeText);
            assert.equal(value.data, "Changed");
            assert.equal(html.contains(right), false, "removed occurrence is outside the adopted Document");
            assert.equal(echo.rev, locus.rev); replaySeen = true;
          }
          if (inject && (point === failure || failure === "cleanup" && point === "recovered")) throw Error("Injected late startup failure");
        });
        if (inject) {
          await assert.rejects(continue_hosted_document(options));
          assert.equal(replaySeen, true);
          assert.equal(left.getAttribute("title"), null); assert.equal(text.data, "Original");
          assert.equal(html.childNodes[1], body, "startup rollback restored the original body");
          assert.equal(body.childNodes[0], root);
          assert.equal(root.childNodes.length, 2); assert.equal(root.childNodes[0], left); assert.equal(root.childNodes[1], right);
          for (const element of [html,head,body,root,left,right,label,rightLabel]) {
            assert.equal(element.hasAttribute("hson:quid"), false);
            assert.equal(get_node_for_el(element as unknown as Element), undefined);
          }
          assert.equal(subscriptions, 0); inject = false;
        }
        set_hosted_startup_fault_hook_for_tests(undefined);
        const continuation = await continue_hosted_document(options);
        assert.equal(continuation.tree.currentRoot()!.dom.el(), html as unknown as Element);
        assert.equal(continuation.tree.realization!.status, "active");
        assert.equal(continuation.echo.rev, locus.rev);
        assert.throws(() => echo_receiving_document_handoff_internal(continuation.echo).prepare("page"), /expired|changed during capture/);
        assert.equal(continuation.echo.doc.must("page").q("left")?.active, true);
        const parent = continuation.echo.doc.must("page").q("left")!, quadChild = parent.at([999]).q("label")!;
        assert.equal(quadChild.active, true); assert.match(quadChild.snap()!, /Changed/);
        assert.equal("set" in parent.attrs, false); assert.equal("replace" in quadChild, false);
        parent.dispose(); assert.equal(quadChild.active, true);
        assert.equal(continuation.echo.doc.must("page").q("right"), undefined);
        const inserted = currentMain().childNodes[1]; assert.ok(inserted instanceof FakeElement && inserted.localName === "b");
        assert.notEqual(inserted, right);
        assert.equal(html.contains(right), false);
        assert.equal(get_node_for_el(right as unknown as Element), undefined);
        assert.ok(inserted.getAttribute("hson:quid"));
        const mounted = continuation.tree.currentRoot()!;
        const quid = inserted.getAttribute("hson:quid")!;
        const nativeSubject = get_node_for_el(inserted as unknown as Element);
        assert.ok(nativeSubject, "Inserted fixture element has its canonical native mapping");
        assert.ok(runtime_for_tree(mounted).quidToNode.get(quid) === nativeSubject, "By-QUID points to the exact newly inserted subject");
        assert.ok(mounted.find.byQuid(quid)?.dom.el() === inserted as unknown as Element, "Lookup retains inserted native correspondence");
        assert.equal(mounted.findAll.byTag("b").array()[1]?.dom.el(), inserted as unknown as Element);
        assert.equal(mounted.find.byQuid(quid)?.dom.el(), inserted as unknown as Element, "Traversal preserves inserted lookup");
        continuation.tree.disposeAttachment(); assert.equal(quadChild.active, true, "Continuation disposal leaves its Echo owner alive");
        continuation.echo.dispose(); assert.throws(() => quadChild.snap(), /Disposed Echo authority/);
        quadChild.dispose(); quadChild.dispose(); assert.equal(subscriptions, 0);
        // A selected flat document remains flat in a projection also containing scoped state.
        const flat = new FakeElement("html"), flatHead = new FakeElement("head"), flatBody = new FakeElement("body"), main = new FakeElement("main"), child = new FakeElement("i");
        flat.appendChild(flatHead); flat.appendChild(flatBody); flatBody.appendChild(main); main.appendChild(child);
        const flatSession = await locus.session.create({ libraries: ["page", "flat"] });
        const other = await continue_hosted_document({ ...options, now: flatSession.now({ html: "flat" }),
          credential: flatSession.credential!, root: flat as unknown as Element });
        assert.equal(other.tree.currentRoot()!.dom.el(), flat as unknown as Element);
        assert.equal(other.tree.realization!.status, "active"); other.tree.disposeAttachment(); other.echo.dispose();
      } finally { set_hosted_startup_fault_hook_for_tests(undefined); http.dispose(); binding.dispose(); locus.dispose(); }
    });
  }
}
