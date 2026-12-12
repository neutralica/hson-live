import assert from "node:assert/strict";
import { HsonDataValue } from "../../src/index.ts";
import { deferred, hosted_css_authority_fixture } from "../helpers/hosted-css-authority-fixture.mts";

export async function hosted_css_queue_revocation_cases() {
  // Original reproducer: enqueue on the real authority, then revoke in the same turn.
  {
    const f = await hosted_css_authority_fixture();
    try {
      const css = f.continuation.tree.currentRoot()!.css.global, asyncCss = f.continuation.tree.currentRoot()!.async.css.global;
      const retained = asyncCss.sel(".revoked");
      let prepared = 0;
      const pending = Array.from({ length: 3 }, (_, index) => asyncCss.edit(handle => {
        prepared++; handle.sel(".revoked").setMany(index === 2 ? { "@:label": { color: "blue" } } : { color: "red" });
      }));
      const settled = Promise.allSettled(pending);
      f.continuation.tree.disposeAttachment();
      const before = f.state(), native = f.native();
      for (const result of await settled) {
        assert.equal(result.status, "rejected");
        if (result.status === "rejected") assert.match(String(result.reason), /disposed|active bound/);
      }
      assert.equal(prepared, 0); assert.equal(f.actions.length, 0);
      f.unchanged(before); assert.deepEqual(f.native(), native);
      await assert.rejects(retained.setMany({ color: "purple" }), /LiveTree handle has no runtime subject/);
      assert.throws(() => css.sel(".retained").setMany({ color: "purple" }));
      f.unchanged(before); assert.equal(f.actions.length, 0);
    } finally { f.close(); }
  }

  // Disposal while an earlier dispatched request is awaited revokes only pending work.
  {
    const f = await hosted_css_authority_fixture();
    const entered = deferred(), release = deferred();
    try {
      let held = true;
      f.beforeAction(async () => { if (held) { held = false; entered.resolve(); await release.promise; } });
      const css = f.continuation.tree.currentRoot()!.async.css.global;
      const revision = f.locus.rev;
      const first = css.sel(".accepted").setMany({ color: "green", _hover: { color: "blue" } });
      await entered.promise;
      let prepared = 0;
      const pending = Promise.allSettled(Array.from({ length: 3 }, () => css.edit(handle => {
        prepared++; handle.sel(".pending").setMany({ "@:label": { color: "red" } });
      })));
      f.continuation.tree.disposeAttachment();
      const native = f.native(), issued = f.state();
      release.resolve(); await first;
      assert.ok((await pending).every(result => result.status === "rejected"));
      assert.equal(prepared, 0); assert.equal(f.actions.length, 1); assert.equal(f.locus.rev, revision + 1);
      assert.match(f.continuation.echo.doc.must("page").css.snapshot(), /\.accepted/);
      assert.doesNotMatch(f.continuation.echo.doc.must("page").css.snapshot(), /\.pending/);
      assert.deepEqual(f.native(), native);
      const after = f.state();
      for (const key of ["ownerIssued", "receiverIssued", "runtimeIssued", "claims", "pending"] as const) assert.deepEqual(after[key], issued[key]);
      const page = f.continuation.echo.doc.must("page");
      assert.equal(page.mode, "document");
      if (page.mode !== "document") throw Error("Expected document");
      await page.at([1, 0]).asElement()!.attrs.set("title", "queue remains usable");
      assert.equal(f.locus.rev, revision + 2); assert.equal(f.actions.length, 2);
      assert.deepEqual(f.native(), native);
    } finally { release.resolve(); f.close(); }
  }

  // Valid recursive batches preserve order, one transition each and stable rule identity.
  {
    const f = await hosted_css_authority_fixture();
    try {
      const revision = f.locus.rev, issued = f.state();
      const rule = f.continuation.tree.currentRoot()!.async.css.global.sel(".ordered");
      const values = (color: string) => ({ color, _hover: { "& > p": { color } }, $media: { screen: { color } } });
      await Promise.all([rule.setMany(values("red")), rule.setMany(values("blue"))]);
      assert.equal(f.locus.rev, revision + 2); assert.equal(f.actions.length, 2);
      for (const [index, color] of ["red", "blue"].entries()) {
        const action = f.actions[index];
        assert.ok(action?.type === "action" && action.payload instanceof HsonDataValue);
        const payload = action.payload.materialize();
        assert.deepEqual(payload, { library: "page", operation: { domain: "css", kind: "batch", operations: [
          { domain: "css", kind: "rule", ruleKey: "sel:.ordered", scopes: [], rule: {
            ruleKey: "sel:.ordered", selector: ".ordered", scopes: [], declarations: [["color", color]],
          } },
          { domain: "css", kind: "rule", ruleKey: "sel::is(:is(.ordered):hover) > :is(p)", scopes: [], rule: {
            ruleKey: "sel::is(:is(.ordered):hover) > :is(p)", selector: ":is(:is(.ordered):hover) > :is(p)", scopes: [], declarations: [["color", color]],
          } },
          { domain: "css", kind: "rule", ruleKey: "sel:.ordered", scopes: ["@media screen"], rule: {
            ruleKey: "sel:.ordered", selector: ".ordered", scopes: ["@media screen"], declarations: [["color", color]],
          } },
        ] } });
      }
      const state = f.owner.capture().libraries.find(entry => entry.name === "page")!.css!;
      assert.equal(state.entries.filter(entry => entry.kind === "rule").length, 3);
      assert.ok(state.entries.filter(entry => entry.kind === "rule").every(rule => rule.declarations.some(([name, value]) => name === "color" && value === "blue")));
      const keys = state.entries.filter(entry => entry.kind === "rule").map(rule => rule.ruleKey);
      await rule.setMany(values("blue"));
      assert.equal(f.locus.rev, revision + 2);
      assert.deepEqual(f.owner.capture().libraries.find(entry => entry.name === "page")!.css!.entries.filter(entry => entry.kind === "rule").map(rule => rule.ruleKey), keys);
      assert.ok(f.head.childNodes.length > 0);
      assert.match(f.continuation.echo.doc.must("page").css.snapshot(), /color:blue/);
      const after = f.state();
      assert.deepEqual(after.ownerIssued, issued.ownerIssued); assert.deepEqual(after.receiverIssued, issued.receiverIssued);
    } finally { f.close(); }
  }

  // A synchronous author callback may revoke its own binding before dispatch.
  {
    const f = await hosted_css_authority_fixture();
    try {
      const { runtimeIssued: priorRuntimeIssued, claims: priorClaims, ...beforeAuthority } = f.state();
      assert.ok(priorRuntimeIssued.length > 0 && priorClaims.length > 0);
      await assert.rejects(f.continuation.tree.currentRoot()!.async.css.global.edit(css => {
        f.continuation.tree.disposeAttachment(); css.sel(".reentrant").setMany({ color: "red" });
      }), /disposed|active bound/);
      const { runtimeIssued, claims, ...afterAuthority } = f.state();
      assert.deepEqual(afterAuthority, beforeAuthority);
      assert.deepEqual(runtimeIssued, []);
      assert.deepEqual(claims, []);
      assert.equal(f.actions.length, 0);
    } finally { f.close(); }
  }
  console.log("Hosted CSS queue revocation, in-flight completion and ordered publication passed.");
}
