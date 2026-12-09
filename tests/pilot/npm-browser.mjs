import assert from "node:assert/strict";
import { fork } from "node:child_process";
import { once } from "node:events";
import { createHash } from "node:crypto";
import { withChrome } from "../../scripts/pilot/chrome.mjs";

export async function qualifyInstalledBrowser(cwd, env, bytes) {
  const child = fork("./npm-installed.mjs", { cwd, env, timeout: 60_000 });
  const closed = once(child, "close");
  void closed.catch(() => {});
  const message = () => Promise.race([once(child, "message").then(([value]) => value),
    closed.then(([code, signal]) => { throw Error("Installed server exited early: " + (signal ?? code)); })]);
  try {
    const { url } = await message();
    assert.match(url, /^http:\/\/127\.0\.0\.1:\d+$/);
    const page = await fetch(url, { signal: AbortSignal.timeout(5000) });
    assert.equal(page.status, 200);
    const html = await page.text();
    const match = html.match(/<script type="module" src="([^"]+)" data-hson-ignition=/);
    assert.ok(match, "installed host delivered a bootstrap");
    const state = await fetch(new URL(match[1], url), { signal: AbortSignal.timeout(5000) });
    assert.equal(state.status, 200);
    const served = Buffer.from(await state.arrayBuffer());
    assert.deepEqual(served, bytes, "served browser module differs from archive bytes");
    assert.ok(match[1].includes(createHash("sha256").update(bytes).digest("hex")), "asset URL omitted the shipped digest");
    return await withChrome(async ({ command, until }) => {
      await command("Page.navigate", { url });
      await until("document.querySelector('h1')?.textContent === 'Installed npm witness' && !document.querySelector('[data-hson-ignition]')",
        "installed continuation did not load");
      const published = message();
      child.send("publish");
      assert.equal(await published, "published");
      await until("document.documentElement.dataset.installed === 'active'", "installed browser did not receive authority publication");
    });
  } finally {
    if (child.connected) child.send("stop");
    const [code, signal] = await closed;
    assert.deepEqual([code, signal], [0, null], "installed host exited cleanly");
  }
}
