import { test } from "node:test";
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { createServer } from 'node:http';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { WebSocket } from 'ws';
import { hsonLiveMap } from '../src/index.ts';
import { bind_locus_http } from '../src/api/locus/index.ts';
import { receiving_handoff_fixture } from '../tests/fixtures/echo-receiving-handoff-cases.mts';
import { node } from '../tests/fixtures/locus-scoped-ssr-cases.mts';
import { locus_map_internal } from '../src/internal/governor-maps.ts';
import { lookup_document_quad_internal } from '../src/api/livemap/livemap.document.quad.ts';
import { internal_livemap_aggregate_authority as owner } from '../src/api/livemap/livemap.internal.ts';
import { validate_document_path } from '../src/api/livemap/livemap.document.path.ts';
import { hosted_flat_subject_fixture } from '../tests/fixtures/hosted-styled-part-ssr-cases.mts';
import { structured_css_fixture } from '../tests/helpers/structured-css-fixture.mts';
import { chromeIsolationArgs } from "./validation-host-flags.mjs";

await test("Native Chrome hosted adoption, current cut replacement and revocation", async () => {
  // These cases exercise governed subject references, not opaque stylesheet text.
  const replaceSubjectCss = (document, text) => document.css({ domain: 'css', kind: 'replace', stylesheet: structured_css_fixture(text) });

  async function topology_fixture() {
    const locus = hsonLiveMap.locus.create({ "parts": { parts: { bare: { kind: 'document', document: '<aside hson:part "Bare"/>' } }, access: "private" }, "page": { document: '<html <head/> <body <hson-part lib="parts" at="bare"/>/>/>', access: "shared" }, "flat": { document: '<html <head/> <body <p "Flat"/>/>/>', access: "shared" }, "live": { document: '<main <hson-part lib="parts" at="bare"/>/>', access: "shared" } }, { authorizeProjection: ({ requested }) => ({ libraries: requested.libraries, writableDocuments: ['flat', 'page', 'live'] }) });
    await locus.stage(w => w.doc.must('page').at([1,0]).delete());
    const session = await locus.session.create({ libraries: ['page','flat','live'] });
    return { locus, session, cut: session.now({ html: 'page' }) };
  }
  async function flat_fixture(rollback = false) {
    const parents = ['p', 'q'].map(id => `<section id="rollback-${id}" <span id="${id}-one" "One"/> <span id="${id}-two" "Two"/> <span id="${id}-three" "Three"/>/>`).join(' ');
    const fixture = await hosted_flat_subject_fixture('<button @:a id="hosted-a" "Styled"/> <button @:b id="hosted-b" "Styled"/> <em id="hosted-disposable" "Disposable"/>' + (rollback ? parents : ''), !rollback);
    const aggregate = owner(locus_map_internal(fixture.locus)), identity = aggregate.libraries()[aggregate.hostedRegistry().libraries.findIndex(e => e.name === 'page')];
    aggregate.acquireLocalDocumentIdentity(identity, validate_document_path([0,0,1,0,2]), '123456789');
    await fixture.locus.stage(w => w.doc.must('page').css.sel('[hson\\:quid="123456789"]').setProp('color','rgb(90,80,70)'));
    return { ...fixture, cut: fixture.session.now({ html: 'page' }) };
  }
  async function cardinality_fixture() {
    const locus = hsonLiveMap.locus.create({ page: { document: `<html <head/> <body ${Array.from({ length: 65 }, (_, index) => `<p @:subject${index} id="subject${index}"/>`).join(' ')}/>/>`, access: 'shared' } },
      { authorizeProjection: () => ({ libraries: ['page'], writableDocuments: ['page'] }) });
    const session = await locus.session.create({ libraries: ['page'] });
    return { locus, session, cut: session.now({ html: 'page' }) };
  }
  const fixtures = [await receiving_handoff_fixture(), await flat_fixture(), await receiving_handoff_fixture(), await topology_fixture(), await flat_fixture(true), await cardinality_fixture()];
  const pages = await Promise.all(fixtures.map(async (fixture, i) => {
    const second = await fixture.locus.session.create({ libraries: fixture.session.now().libs.libraries.map(e => e.name) });
    const endpoint = `/echo-${i}`;
    return { ...fixture, path: `/page-${i}`, endpoint, binding: bind_locus_http(fixture.locus, { endpoint }),
      owners: [fixture.session, second], sessions: [fixture.session, second].map(session => ({ cut: session.now({ html: 'page' }), credential: session.credential })) };
  }));
  const bundle = await build({ entryPoints: ['tests/browser/hosted-continuation.entry.mjs'], bundle: true,
    write: false, platform: 'browser', format: 'iife', logLevel: 'silent' });
  const profile = await mkdtemp(join(tmpdir(), 'hson-hosted-continuation-chrome-'));
  let chrome, socket, server, stderr = '';
  try {
    server = createServer(async (req, res) => {
      try {
        if (req.url === "/harness") { res.writeHead(200, { "content-type": "text/html; charset=utf-8" }); res.end("<!doctype html><html><head></head><body></body></html>"); return; }
        const page = pages.find(p => p.path === req.url.split('?')[0]);
        if (page) { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
          const selected = new URL(req.url, 'http://fixture').searchParams.get('document');
          res.end(selected ? page.owners[0].now({ html: selected }).html : page.cut.html); return; }
        const binding = pages.find(p => req.url.startsWith(p.endpoint))?.binding;
        if (!binding) { res.writeHead(404); res.end(); return; }
        const chunks = []; for await (const chunk of req) chunks.push(chunk);
        const abort = new AbortController(); res.on('close', () => abort.abort());
        const result = await binding.handle(new Request(`http://127.0.0.1:${server.address().port}${req.url}`, {
          method: req.method, headers: req.headers, signal: abort.signal,
          ...(['GET', 'HEAD'].includes(req.method) ? {} : { body: Buffer.concat(chunks) }),
        }), {});
        res.writeHead(result.status, Object.fromEntries(result.headers));
        if (result.body) for await (const chunk of result.body) { if (res.destroyed) break; res.write(chunk); }
        res.end();
      } catch (error) { if (!res.destroyed) { res.writeHead(500); res.end(String(error)); } }
    });
    await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
    const base = `http://127.0.0.1:${server.address().port}`;
    chrome = spawn(process.env.HSON_CHROME_BIN ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      ['--headless=new', ...chromeIsolationArgs, '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank']);
    chrome.stderr.on('data', chunk => { stderr += chunk; });
    let port;
    for (let i = 0; i < 100; i++) {
      try { port = (await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]; break; }
      catch { if (chrome.exitCode !== null) throw Error(stderr); await delay(100); }
    }
    assert.ok(port, stderr);
    const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
    socket = new WebSocket(targets.find(t => t.type === 'page').webSocketDebuggerUrl);
    await new Promise((resolve, reject) => { socket.once('open', resolve); socket.once('error', reject); });
    let sequence = 0; const pending = new Map();
    socket.on('message', data => {
      const message = JSON.parse(String(data)), request = pending.get(message.id);
      if (request) { clearTimeout(request.timeout); pending.delete(message.id);
        if (message.error) request.reject(Error(JSON.stringify(message.error))); else request.resolve(message.result); }
    });
    const command = (method, params = {}) => new Promise((resolve, reject) => {
      const id = ++sequence, timeout = setTimeout(() => { pending.delete(id); reject(Error(`Chrome timeout: ${method}`)); }, 15000);
      pending.set(id, { resolve, reject, timeout }); socket.send(JSON.stringify({ id, method, params }));
    });
    const evaluate = async expression => {
      const label = /^hosted\w+(?=\()/u.exec(expression)?.[0] ?? 'harness evaluation';
      const result = await command('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })
        .catch(error => { throw new Error(`Chrome failed during ${label}`, { cause: error }); });
      assert.equal(result.exceptionDetails, undefined, JSON.stringify(result.exceptionDetails)); return result.result.value;
    };
    await command('Page.enable');
    const prepareHarness = async () => {
      await command('Page.navigate', { url: base + '/harness' });
      for (let attempt = 0; attempt < 100; attempt++) {
        if (await evaluate("location.pathname === '/harness' && document.readyState === 'complete'")) {
          await evaluate(bundle.outputFiles[0].text);
          return;
        }
        await delay(50);
      }
      throw Error('Hosted continuation browser harness did not load');
    };
    for (const [i, page] of pages.entries()) {
      if (i === 5) {
        await prepareHarness();
        const ownerQuid = lookup_document_quad_internal(locus_map_internal(page.locus).doc.must('page'), 'subject0').quid;
        const before = page.locus.rev;
        assert.deepEqual(await evaluate(`hostedCssAdmission(${JSON.stringify({ session: page.sessions[0], endpoint: base + page.endpoint, url: base + page.path, ownerQuid })})`), { rejected: 3, subjects: [19, 65], transitions: 2 });
        assert.equal(page.locus.rev, before + 2);
        continue;
      }
      if (i === 4) {
        await prepareHarness();
        const map = locus_map_internal(page.locus), aggregate = owner(map), identity = aggregate.libraries()[aggregate.hostedRegistry().libraries.findIndex(e => e.name === 'page')];
        aggregate.acquireLocalDocumentIdentity(identity, validate_document_path([0,0,1,0,5]), '444444444');
        await page.locus.stage(w => w.doc.must('page').at([1,0]).asElement().attrs.set('title', 'earlier-recovery'));
        await page.locus.stage(w => {
          w.doc.must('page').at([1,0]).asElement().attrs.set('title', 'replayed');
          w.doc.must('page').at([1,0]).asElement().flags.set('disabled');
          w.doc.must('page').at([1,0,0]).replace('Recovered text');
          w.doc.must('page').at([1,2]).delete();
          w.doc.must('page').at([1]).asElement().insert(2,node('<p id="recovery-insert" "Inserted during recovery"/>'));
          replaceSubjectCss(w.doc.must('page'), '[hson\\:quid="444444444"]{color:rgb(77,88,99)}');
        });
        await page.locus.stage(w => {
          for (const [index, id] of [[3, 'p'], [4, 'q']]) {
            for (let child = 2; child >= 0; child--) w.doc.must('page').at([1,index,child]).delete();
            for (let child = 0; child < 3; child++) w.doc.must('page').at([1,index]).asElement().insert(child,
              node(`<span id="recovery-${id}-${child}" "New child"/>`));
          }
          w.doc.must('page').at([1]).asElement().insert(3, node('<p id="recovery-extra-one" "Extra one"/>'));
          w.doc.must('page').at([1]).asElement().insert(4, node('<p id="recovery-extra-two" "Extra two"/>'));
        });
        const revision = page.locus.rev;
        for (const [nativeFaults, failures] of [[undefined, 4], ['transient', 8], ['persistent', 3]]) {
          const inputs = { session: page.sessions[0], endpoint: base + page.endpoint, url: base + page.path, recovered: true, flat: true, nativeFaults, revision };
          assert.deepEqual(await evaluate(`hostedFailures(${JSON.stringify(inputs)})`), { failures, recovered: true }, 'Incomplete hosted failure matrix');
        }
        assert.equal(page.locus.rev, revision, 'Failed browser takeover does not roll back accepted Locus revisions');
        continue;
      }
      if (i === 3) {
        await prepareHarness();
        for (const document of ['flat','live','page']) {
          const session = await page.locus.session.create({ libraries: ['page','flat','live'] });
          const variants = [{ cut: session.now({ html: document }), credential: session.credential,
            url: base + page.path + '?document=' + document, document }];
          assert.deepEqual(await evaluate(`hostedTopologies(${JSON.stringify({ variants, endpoint: base + page.endpoint })})`), { topologies: variants.length });
        }
        assert.match(page.locus.doc.must('flat').render(), /title="browser"/);
        continue;
      }
      await command('Emulation.setScriptExecutionDisabled', { value: true });
      await command('Page.navigate', { url: base + page.path });
      let ready;
      for (let j = 0; j < 100; j++) { ready = await evaluate(`document.readyState === 'complete' && location.pathname === '${page.path}' && !!document.querySelector('button')`); if (ready) break; await delay(50); }
      assert.ok(ready);
      const paint = await evaluate(`(() => {
      const css = selector => { const s = getComputedStyle(document.querySelector(selector)); return [s.color,s.marginLeft,s.paddingLeft,s.borderTopWidth]; };
      return { a:css(${JSON.stringify(i !== 1 ? '#left' : '#hosted-a')}), b:css(${JSON.stringify(i !== 1 ? '#right' : '#hosted-b')}),
        leaf:${i !== 1 ? "css('#left button span')" : 'null'}, outside:css(${JSON.stringify(i !== 1 ? '#outside' : '#hosted-outside')}),
        markers:[...document.querySelectorAll('*')].filter(e=>e.hasAttribute('hson:quad')).map(e=>e.getAttribute('hson:quad')), scripts:document.scripts.length, elements:document.querySelectorAll('*').length }; })()`);
      assert.equal(paint.scripts, 0);
      const source = page.cut.libs.libraries.find(e => e.name === 'page');
      assert.deepEqual(paint.markers.sort(), (source.scopes?.subjects ?? source.quads).map(s => s.name).sort());
      if (i !== 1) { assert.equal(paint.a[1], '11px'); assert.equal(paint.b[1], '13px'); assert.equal(paint.a[3], '3px'); assert.equal(paint.leaf[0], 'rgb(10, 20, 30)'); assert.equal(paint.outside[0], 'rgb(40, 50, 60)'); }
      else { assert.equal(paint.a[0], 'rgb(12, 34, 56)'); assert.equal(paint.b[0], 'rgb(12, 34, 56)'); assert.equal(paint.outside[0], 'rgb(0, 0, 0)'); }
      await command('Emulation.setScriptExecutionDisabled', { value: false });
      await prepareHarness();
      if (i === 2) {
        const args = { session: page.sessions[0], endpoint: base + page.endpoint, url: base + page.path };
        assert.deepEqual(await evaluate(`hostedFailures(${JSON.stringify(args)})`), { failures: 12, recovered: false }, 'Incomplete hosted failure matrix');
        await page.locus.stage(w => {
          w.doc.must('page').at([1,0]).asElement().attrs.set('title', 'replayed');
          w.doc.must('page').at([1,0,0]).asElement().flags.set('disabled');
          w.doc.must('page').at([1,0,0,0,0]).replace('Recovered text');
          w.doc.must('page').at([1,1]).delete();
          w.doc.must('page').at([1]).asElement().insert(1,node('<p id="recovery-insert" "Inserted during recovery"/>'));
          w.doc.must('page').css.sel('#left').setProp('color', 'rgb(77,88,99)');
        });
        assert.deepEqual(await evaluate(`hostedFailures(${JSON.stringify({ ...args, recovered: true })})`), { failures: 4, recovered: true }, 'Incomplete hosted failure matrix');
        continue;
      }
      if (i === 1) {
        const session = await page.locus.session.create({ libraries: ['page'] });
        const authorityRevisionBefore = page.locus.rev;
        const revoked = await evaluate(`hostedCssQueueRevocation(${JSON.stringify({ session: { cut: session.now({ html: 'page' }), credential: session.credential }, endpoint: base + page.endpoint, url: base + page.path })})`);
        assert.ok(Number.isSafeInteger(revoked?.browserRevisionBefore), 'Missing browser replica revision before revoked writes settle');
        assert.deepEqual(revoked, { rejected: 4, preparations: 0, dispatches: 0,
          browserRevisionBefore: revoked.browserRevisionBefore, browserRevisionAfter: revoked.browserRevisionBefore });
        const authorityRevisionAfter = page.locus.rev;
        assert.equal(authorityRevisionAfter, authorityRevisionBefore, 'Revoked browser CSS writes do not advance authority');
        console.log('Chrome hosted CSS queue revocation:', revoked, { authorityRevisionBefore, authorityRevisionAfter });
        session.revoke();
      }
      const result = await evaluate(`hostedContinuationStart(${JSON.stringify({ sessions: page.sessions, endpoint: base + page.endpoint, url: base + page.path, scoped: i !== 1 })})`);
      const receivers = page.sessions.length;
      assert.equal(result?.receivers, receivers, 'Hosted continuation did not establish both receivers');
      assert.equal(result.elements, paint.elements);
      assert.ok(Number.isSafeInteger(result.identities) && result.identities > 0 && result.identities <= result.elements);
      assert.deepEqual(await evaluate(`hostedCssMap(${i === 1})`), i === 1 ? { revisions: 4 } : { denied: true });
      if (i === 1) assert.deepEqual(await evaluate('hostedCssSubjects()'), { subjects: 2, receivers, revisions: 2 });
      const assertRevision = async revision => {
        const applied = await evaluate(`hostedRevision(${revision})`);
        assert.ok(Array.isArray(applied) && applied.length === receivers
          && applied.every(value => Number.isSafeInteger(value) && value >= revision), 'Missing hosted revision observations');
      };
      await assertRevision(page.locus.rev);
      const changed = async (phase, run) => {
        console.log(`Chrome ${i}: ${phase}`);
        await run(); await assertRevision(page.locus.rev);
        assert.equal(await evaluate(`hostedCheckLive(${JSON.stringify(phase)})`), phase);
      };
      await changed('attrs', () => page.locus.stage(w => {
        w.doc.must('page').at([1,0]).asElement().attrs.set('title','authoritative');
        w.doc.must('page').at(i !== 1 ? [1,0,0] : [1,0]).asElement().flags.set('disabled');
      }));
      let flatDemand = false;
      const subject = lookup_document_quad_internal(locus_map_internal(page.locus).doc.must('page'), i !== 1 ? 'left' : 'a');
      await changed('content', () => page.locus.stage(w => {
        w.doc.must('page').at(i !== 1 ? [1,0,0,0,0] : [1,0,0]).replace('Changed');
        w.doc.must('page').at([1]).asElement().insert(2, node('<p id="inserted" "Inserted"/>'));
        if (i === 1) replaceSubjectCss(w.doc.must('page'), `[hson\\:quid="${subject.quid}"]{color:rgb(21,43,65)}[hson\\:quid="${lookup_document_quad_internal(locus_map_internal(page.locus).doc.must('page'), 'b').quid}"]{color:rgb(12,34,56)}[hson\\:quid="123456789"]{color:rgb(90,80,70)}${flatDemand ? '[hson\\:quid="222222222"]{color:rgb(22,44,66)}' : ''}`);
        else w.doc.must('page').css.sel(`[hson\\:quid="${subject.quid}"]`).setProp('color','rgb(21,43,65)');
      }));
      if (i === 1) {
        const aggregate = owner(locus_map_internal(page.locus));
        const before = page.locus.rev;
        aggregate.acquireLocalDocumentIdentity(aggregate.libraries()[aggregate.hostedRegistry().libraries.findIndex(e => e.name === 'page')], validate_document_path([0,0,1,0,2]), '222222222');
        assert.equal(page.locus.rev, before);
        flatDemand = true;
        await changed('demand', () => page.locus.stage(w => w.doc.must('page').css.sel('[hson\\:quid="222222222"]').setProp('color','rgb(22,44,66)')));
      }
      await changed('move', () => page.locus.stage(w => w.doc.must('page').at([1]).asElement().move(0,1)));
      await changed('remove', () => page.locus.stage(w => {
        if (i === 1) replaceSubjectCss(w.doc.must('page'), `[hson\\:quid="${lookup_document_quad_internal(locus_map_internal(page.locus).doc.must('page'), 'b').quid}"]{color:rgb(12,34,56)}[hson\\:quid="123456789"]{color:rgb(90,80,70)}${flatDemand ? '[hson\\:quid="222222222"]{color:rgb(22,44,66)}' : ''}`);
        else w.doc.must('page').css.sel(`[hson\\:quid="${subject.quid}"]`).drop();
        w.doc.must('page').at([1,1]).delete();
      }));
      await changed('replace', () => page.locus.stage(w => w.doc.must('page').at([1]).asElement().insert(1,
        node(i !== 1 ? '<hson-part lib="parts" at="panel" id="replacement"/>' : '<button id="replacement" "New"/>'))));
      if (i === 1) {
        await changed('graph-first-cleanup', () => page.locus.stage(w => {
          w.doc.must('page').at([1,3]).delete();
          replaceSubjectCss(w.doc.must('page'), `[hson\\:quid="${lookup_document_quad_internal(locus_map_internal(page.locus).doc.must('page'), 'b').quid}"]{color:rgb(12,34,56)}[hson\\:quid="222222222"]{color:rgb(22,44,66)}`);
        }));
        assert.deepEqual(await evaluate('hostedArmRejection()'), [true, false]);
        await page.locus.stage(w => w.doc.must('page').at([1,0]).asElement().attrs.set('data-rejected', 'accepted-authority'));
        assert.equal(await evaluate('hostedRejected()'), receivers);
        console.log('Chrome rejected correspondence preserved DOM/CSS and ledger');
      }
      assert.deepEqual(await evaluate('hostedPause()'), page.sessions.map(() => true));
      await page.locus.stage(w => w.doc.must('page').at([1,0]).asElement().attrs.set('title', 'offline intermediate'));
      await page.locus.stage(w => w.doc.must('page').at([1,0]).asElement().attrs.set('title', 'missed'));
      const revision = page.locus.rev;
      assert.deepEqual(await evaluate(`hostedResume(${revision})`), page.sessions.map(() => revision));
      console.log("Chrome current-cut replacement passed");
      await page.owners[0].update({ libraries: [] });
      const refreshed = await evaluate('hostedRefresh()');
      assert.equal(refreshed?.length, receivers);
      const reduced = await evaluate('hostedReduced()');
      assert.ok(['failed', 'disposed'].includes(reduced?.[0]) && reduced?.[1] === 'active', 'Missing projection reduction observations');
      console.log('Chrome projection reduction passed');
      page.owners[1].revoke();
      assert.deepEqual(await evaluate('hostedRevoked()'), { clicks: 1, carriers: 0 });
      console.log('Chrome revocation passed');
      assert.equal(await evaluate("hostedContinuationDispose()"), receivers);
      console.log(`${i !== 1 ? 'Scoped' : 'Flat'} Chrome public continuation passed: ${JSON.stringify(result)}`);
    }
  } finally {
    socket?.close(); if (chrome && chrome.exitCode === null) { chrome.kill(); await new Promise(resolve => chrome.once('exit', resolve)); }
    pages.forEach(p => { p.binding.dispose(); p.locus.dispose(); });
    if (server) { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
    await rm(profile, { recursive: true, force: true });
  }
});
