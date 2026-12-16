import { build } from 'esbuild';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { WebSocket } from 'ws';
import { test } from 'node:test';
import { hsonLiveHost } from 'hson-live/livehost';
import { hsonLiveMap } from '../dist/api/livemap/index.js';
import { bind_locus_http } from '../dist/api/locus/index.js';
import { decode_ignition } from '../dist/api/continuation/hosted-ignition.js';
import { deliver_hosted_document } from '../dist/api/ssr/index.js';

import { chromeIsolationArgs } from './validation-host-flags.mjs';
import { captured, exerciseHostedActions, privateFailure, hostedActionPage, hostedActionPart } from '../tests/browser/hosted-bootstrap-actions.mjs';
import { exerciseOrdinaryEvents } from '../tests/browser/livehost-ordinary-document.mjs';

export async function runHostedBootstrapBrowser() {
  // Ordinary journeys use the published bytes unchanged.
  const asset = await readFile(new URL(import.meta.resolve('hson-live/hosted-document/bootstrap')));
  const deployment = '/releases/v3.5.0';
  const faultDeployment = '/startup-fault';
  const faultRuntime = await build({ stdin: { contents: `
import { set_interaction_activation_initialization_materialization_hook_for_tests } from './dist/api/interactions/interactions.js';
import { set_hosted_startup_fault_hook_for_tests } from './dist/api/continuation/continue-hosted-document.js';
if (location.pathname === '/action-fatal') {
  set_interaction_activation_initialization_materialization_hook_for_tests(() => globalThis.abortHostedStartup());
} else {
  set_hosted_startup_fault_hook_for_tests(point => {
    if (point !== 'publish') return;
    const event = new Event('click', { cancelable: true });
    document.getElementById('scout-once').dispatchEvent(event);
    globalThis.beforeReadyPrevented = event.defaultPrevented;
  });
}
await import('./dist/api/continuation/hosted-bootstrap.js');
`, resolveDir: process.cwd(), sourcefile: 'hosted-fatal-startup.mjs' },
    bundle: true, format: 'esm', platform: 'browser', target: 'es2022', minify: true, write: false });
  const manual = await build({ stdin: { contents: `
import { continue_hosted_document } from 'hson-live';
import { create_echo_http_transport } from './dist/api/echo/echo.http.js';
export async function start(root, gate) {
 const setup = await fetch(location.pathname === '/action-manual' ? '/action-manual-setup' : '/manual-setup').then(r => r.json());
 const transport = create_echo_http_transport({endpoint:location.origin+'/_hson', fetch:async(input,init)=>{ if(gate) await gate; return fetch(input,init); }});
 if (setup.interactions) setup.interactions.registerActions = actions => {
   globalThis.explicitOutcomes = [];
   actions.define('SCOUT_OBSERVE', (context, data) => {
     globalThis.explicitOutcomes.push({ ...data.materialize(), native: context.event !== undefined });
   });
 };
 try { const result = await continue_hosted_document({...setup,root,transport});
 return { tree:result.tree, dispose(){try{result.tree.disposeAttachment();}finally{try{result.echo.dispose();}finally{transport.dispose();}}} };
 } catch(error) {transport.dispose();throw error;}
}`, resolveDir:process.cwd(), sourcefile:'scout-manual-consumer.mjs' }, bundle:true, format:'esm', platform:'browser', target:'es2022', minify:true, write:false });
  const sessionsByPage = new Map();
  const locus = hsonLiveMap.locus.create({
    page: { document: '<html title="R" <head <base href="/assets/"/> <script src="/canonical.js"/>/> <body <main <p "Useful SSR"/> <i @:message id="message" "Styled subject"/>/>/>/>', access: 'shared' },
    manual: { document: '<html <head/> <body <p "Manual SSR"/>/>/>', access: 'shared' },
    action: hostedActionPage,
    actionDenied: hostedActionPage,
    secrets: { json: { secret: 'private-data-sentinel' }, access: 'private' },
    withdraw: { json: 'withdrawn-data', access: 'shared' },
    literal: { json: '<aside hson:part/>', access: 'shared' },
    governedParts: { parts: { card: { document: '<aside hson:part/>' } }, access: 'shared' },
    ui: { parts: { form: hostedActionPart }, access: 'private' },
  }, { authorizeProjection: ({ requested }) => ({
    libraries: requested.libraries.filter(name => ['page', 'manual', 'action', 'actionDenied', 'withdraw', 'literal', 'governedParts', 'laterParts'].includes(name)),
    systemFeatures: requested.libraries.includes('action') ? requested.systemFeatures : [],
  }), sessions: {graceMs:500} });
  const actionRequests = [], actionExecutions = [], actionResponses = [];
  let dropNextActionResponse = false;
  const authorizeScoutAction = (_, payload) => payload?.materialize().value !== 'denied';
  const application = hsonLiveHost.create({
    name: 'scout-auto-browser',
    actions: {
      SCOUT_FORM_INPUT: {
        target: 'host', authority: 'locus',
        authorize: authorizeScoutAction,
        handler({ stage }, args) {
          const { value, marker } = args.materialize();
          assert.equal(marker, captured);
          if (value === 'fail') throw new Error(privateFailure);
          actionExecutions.push(value);
          stage.doc.action.at([]).asElement().attrs.set('data-form-value', value);
          return { message: 'accepted:' + value };
        },
      },
      SCOUT_NEEDS_ARGS: {
        target: 'host', authority: 'locus',
        args: { required: true },
        authorize: authorizeScoutAction,
        handler: () => assert.fail('Unadmitted handler executed'),
      },
      SCOUT_ONCE: {
        target: 'host', authority: 'locus',
        authorize: () => true,
        handler({ stage }) { stage.doc.action.at([]).asElement().attrs.set('data-once', 'invoked'); },
      },
    },
  });
  application.bind(locus);
  await locus.stage(w => w.doc.page.css.sel("body").setMany({ "@:message": { color: "rgb(10, 20, 30)" } }));
  const binding = bind_locus_http(locus, { endpoint: '/_hson' });
  const recoveryResponses = new Set();
  const pages = new Map();
  const feedOutput = [];
  for (const name of ['one', 'two', 'blocked', 'nojs', 'invalid', 'mismatch', 'credential', 'association', 'destination', 'bfcache', 'ambiguous', 'asset-failure', 'pending-hide', 'styled-dispose', 'withdrawing', 'revoked-away']) {
    const session = await locus.session.create({ libraries: name === 'one' ? ['page', 'withdraw'] : ['page'] });
    sessionsByPage.set(name, session);
    const now = session.now({ html: 'page' });
    if (name === 'one') await session.update({ libraries: ['page', 'withdraw', 'governedParts'] });
    let html = await deliver_hosted_document(session, now, { endpoint: '/_hson', module: deployment + '/hosted-document.js' }).text();
    if (name === 'one') {
      const decoded = decode_ignition(html.match(/data-hson-ignition="([^"]+)"/)[1]);
      assert.deepEqual(decoded.now.libs.libraries.map(entry => entry.name), ['page', 'withdraw']);
    }
    if (['credential', 'association', 'destination'].includes(name)) {
      const payload = html.match(/data-hson-ignition="([^"]+)"/)[1];
      decode_ignition(payload);
      const record = JSON.parse(Buffer.from(payload, 'base64url').toString());
      if (name === 'credential') record.credential = '0'.repeat(64);
      if (name === 'association') {
        const other = await locus.session.create({ libraries: ['page'] });
        record.credential = other.credential;
      }
      if (name === 'destination') record.endpoint = '//foreign.invalid/path';
      html = html.replace(payload, Buffer.from(JSON.stringify(record)).toString('base64url'));
    }
    if (name === 'invalid') html = html.replace(/data-hson-ignition="[^"]+"/, 'data-hson-ignition="A"');
    if (name === 'ambiguous') html = html.replace('</body>', '<script type="application/json" data-hson-ignition="A"></script></body>');
    if (name === 'mismatch') html = html.replace('Useful SSR', 'Wrong correspondence');
    pages.set('/' + name, html);
  }
  const pendingCredential = sessionsByPage.get('pending-hide').credential;
  const profile = await mkdtemp(join(tmpdir(), 'hson-hosted-browser-'));
  let chrome, socket, server, releaseAsset, requests = 0, assets = 0, failAsset = false, stderr = '';
  const gate = new Promise(resolve => { releaseAsset = resolve; });
  let releaseAttach;
  const attachGate = new Promise(resolve => { releaseAttach = resolve; });
  let pendingAttachment;
  let attachmentRequests = 0;
  const pending = new Map();
  let cacheExclusions = [];
  try {
    server = createServer(async (req, res) => {
      try {
        if (req.url === deployment + '/hosted-document.js') {
          assets++;
          await gate;
          res.writeHead(failAsset ? 503 : 200, { 'content-type': 'text/javascript', 'cache-control': 'no-store' });
          res.end(failAsset ? undefined : asset);
          return;
        }
        if (req.url.startsWith('/manual.js')) {res.writeHead(200,{'content-type':'text/javascript'});res.end(manual.outputFiles[0].text);return;}
        if (req.url === faultDeployment + '/hosted-document.js') {
          res.writeHead(200, { 'content-type': 'text/javascript', 'cache-control': 'no-store' });
          res.end(faultRuntime.outputFiles[0].text);
          return;
        }
        if (['/action-authorized', '/action-no-grant', '/action-no-request', '/action-fatal', '/action-once'].includes(req.url)) {
          const doc = req.url === '/action-no-grant' ? 'actionDenied' : 'action';
          const features = req.url === '/action-no-request' ? [] : ['interactions'];
          const session = await locus.session.create({ libraries: [doc], systemFeatures: features });
          const now = session.now({ html: doc });
          const fatal = req.url === '/action-fatal';
          const once = req.url === '/action-once';
          const response = deliver_hosted_document(session, now, { endpoint: '/_hson', module: (fatal || once ? faultDeployment : deployment) + '/hosted-document.js' });
          const html = await response.text();
          const payload = html.match(/data-hson-ignition="([^"]+)"/)[1];
          const { now: { libs } } = decode_ignition(payload);
          const authorized = req.url === '/action-authorized' || fatal || once;
          assert.deepEqual(libs.systemFeatures, authorized ? ['interactions'] : []);
          if (authorized) assert.ok(libs.system?.interactions, 'Authorized capture contains Event descriptors');
          else assert.equal(libs.system, null, 'Unadmitted descriptors are absent from the browser ignition');
          assert.ok(!html.includes(captured));
          assert.doesNotMatch(JSON.stringify(libs.system), /SCOUT_OBSERVE|eventOutcomes/);
          res.writeHead(response.status, Object.fromEntries(response.headers));
          res.end(html);
          return;
        }
        if (req.url === '/action-manual' || req.url === '/action-manual-setup') {
          const session = await locus.session.create({ libraries: ['action'], systemFeatures: ['interactions'] });
          const now = session.now({ html: 'action' });
          const page = req.url === '/action-manual';
          res.writeHead(200, { 'content-type': page ? 'text/html' : 'application/json', 'cache-control': 'no-store' });
          res.end(page ? now.html : JSON.stringify({ now, credential: session.credential, interactions: {} }));
          return;
        }
        if (req.url === '/manual-setup' || req.url === '/manual-page') {
          const session=await locus.session.create({libraries:['manual']}); const now=session.now({html:'manual'});
          res.writeHead(200,{'content-type':req.url === '/manual-page'?'text/html':'application/json','cache-control':'no-store'});
          res.end(req.url === '/manual-page'?now.html:JSON.stringify({now,credential:session.credential,document:'manual'})); return;
        }
        if (req.url === '/canonical.js') { res.writeHead(200, { 'content-type': 'text/javascript' }); res.end(`globalThis.canonicalScriptRuns = (globalThis.canonicalScriptRuns || 0) + 1;
if (location.pathname === '/withdrawing') {
  const fetcher = fetch;
  globalThis.fetch = (input, init) => {
    if (globalThis.holdFreshCut && new URL(input, location.href).pathname === '/_hson/sync'
      && JSON.parse(init.body).type === 'recover') {
      globalThis.freshCutHeld = true;
      return new Promise((_, reject) => init.signal.addEventListener('abort', () => reject(init.signal.reason), { once: true }));
    }
    return fetcher(input, init);
  };
}
if (!globalThis.scoutLifecycleListeners) {
 globalThis.scoutOrdering = [];
 let removed = false, yielded = false, linked = false, subjectLinked = false;
 const removeElement = Element.prototype.remove, setWeak = WeakMap.prototype.set;
 Element.prototype.remove = function() {
   if (this.hasAttribute('data-hson-ignition')) {
     removed = true; queueMicrotask(() => { yielded = true; });
   }
   return removeElement.call(this);
 };
 WeakMap.prototype.set = function(key, value) {
   if (key === document.documentElement && value === 'preparing') scoutOrdering.push(removed && !yielded && !document.querySelector('[data-hson-ignition]'));
   if (!linked && key === document.documentElement && value && typeof value === 'object' && value.$_tag) {
     linked = true; globalThis.rootMapping = this; scoutOrdering.push(removed && !yielded && !document.querySelector('[data-hson-ignition]'));
   }
   if (!subjectLinked && key?.id === 'message' && value && typeof value === 'object' && value.$_tag) {
     subjectLinked = true; globalThis.scoutSubjectAdopted = key === globalThis.scoutOriginalSubject && !yielded;
   }
   return setWeak.call(this, key, value);
 };

 globalThis.scoutLifecycleListeners = new Set();
 const add=window.addEventListener, remove=window.removeEventListener;
 window.addEventListener=function(type,listener,options){if(type==='pagehide'||type==='pageshow')scoutLifecycleListeners.add(listener);return add.call(this,type,listener,options)};
 window.removeEventListener=function(type,listener,options){scoutLifecycleListeners.delete(listener);return remove.call(this,type,listener,options)};
}`); return; }
        if (req.url === '/harness') { res.writeHead(200, { 'content-type': 'text/html' }); res.end('<!doctype html><html><head></head><body></body></html>'); return; }
        if (pages.has(req.url)) { res.writeHead(200, { 'content-type': 'text/html', 'cache-control': 'private, no-store' }); res.end(pages.get(req.url)); return; }
        if (!req.url.startsWith('/_hson')) { res.writeHead(404); res.end(); return; }
        requests++;
        const chunks = []; for await (const chunk of req) chunks.push(chunk);
        const request = JSON.parse(Buffer.concat(chunks).toString());
        if (request.type === 'session-attach') attachmentRequests++;
        if (request.type === 'action') actionRequests.push(request.name);
        const abort = new AbortController(); res.on('close', () => abort.abort());
        if (req.url === '/_hson/sync' && request.type === 'recover') { recoveryResponses.add(res); res.on('close', () => recoveryResponses.delete(res)); }
        const response = await binding.handle(new Request(`http://127.0.0.1:${server.address().port}${req.url}`, {
          method: req.method, headers: req.headers, body: Buffer.concat(chunks), signal: abort.signal,
        }), {});
        if (request.type === 'session-attach' && request.credential === pendingCredential) {
          pendingAttachment = await response.clone().json();
          await attachGate;
          if (res.destroyed) { await response.body?.cancel(); return; }
        }
        if (request.type === 'action') {
          actionResponses.push(await response.clone().json());
          if (dropNextActionResponse) {
            dropNextActionResponse = false;
            await response.body?.cancel();
            res.writeHead(503).end();
            return;
          }
        }
        res.writeHead(response.status, Object.fromEntries(response.headers));
        if (response.body) for await (const chunk of response.body) {
          if (res.destroyed) break;
          if (req.url === '/_hson/sync') feedOutput.push(Buffer.from(chunk).toString('utf8'));
          res.write(chunk);
        }
        res.end();
      } catch { if (!res.destroyed) { res.writeHead(500); res.end(); } }
    });
    await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
    const base = `http://127.0.0.1:${server.address().port}`;
    chrome = spawn(process.env.HSON_CHROME_BIN ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      ['--headless=new', ...chromeIsolationArgs, '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank']);
    chrome.stderr.on('data', chunk => { stderr += chunk; });
    let port;
    for (let i = 0; i < 400; i++) { try { const candidate = (await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]; if (/^[0-9]+$/.test(candidate)) { port = candidate; break; } } catch { if (chrome.exitCode !== null) throw Error(stderr); } await delay(50); }
    assert.ok(port, 'Chrome did not initialize: ' + stderr);
    const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
    socket = new WebSocket(targets.find(t => t.type === 'page').webSocketDebuggerUrl);
    await new Promise(resolve => socket.once('open', resolve));
    let sequence = 0;
    const diagnostics = [], exceptions = [];
    socket.on('message', data => {
      const message = JSON.parse(String(data));
      if (message.method === 'Page.backForwardCacheNotUsed') cacheExclusions = message.params.notRestoredExplanations;
      if (message.method === 'Runtime.consoleAPICalled') {
        const args = message.params.args.map(arg => arg.value);
        if (typeof args[0] === 'string' && /^\[HSON hosted (?:Document|Action)\]/.test(args[0])) diagnostics.push(args);
      }
      if (message.method === 'Runtime.exceptionThrown') exceptions.push(message.params.exceptionDetails.text);
      const task = pending.get(message.id);
      if (task) { clearTimeout(task.timeout); pending.delete(message.id); if (message.error) task.reject(Error(message.error.message)); else task.resolve(message.result); } });
    const command = (method, params = {}) => new Promise((resolve, reject) => {
      const id = ++sequence, timeout = setTimeout(() => { pending.delete(id); reject(Error(`Chrome timeout: ${method}`)); }, 10000);
      pending.set(id, { resolve, reject, timeout }); socket.send(JSON.stringify({ id, method, params }));
    });
    const evaluate = async expression => {
      const result = await command('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
      assert.equal(result.exceptionDetails, undefined, 'Browser evaluation failed'); return result.result.value;
    };
    const until = async (expression, name) => { for (let i = 0; i < 150; i++) { if (await evaluate(expression)) return; await delay(50); } throw Error(name); };
    await command('Page.enable');
    await command('Runtime.enable');
    await command('Network.enable');
    await command('Network.setCacheDisabled', { cacheDisabled: true });
    await command('Page.navigate', { url: base + '/harness' });
    await until("location.pathname === '/harness' && document.readyState === 'complete'", 'harness');
    await evaluate(`globalThis.framesUnderTest = ['one','two'].map(name => { const f = document.createElement('iframe'); f.src = '/' + name; document.body.append(f); return f; }); true`);
    await until("framesUnderTest.every(f => f.contentDocument?.querySelector('[data-hson-ignition]'))", 'SSR frames');
    for (let i = 0; i < 100 && assets < 2; i++) await delay(20);
    assert.equal(assets, 2, 'One matched module was requested per frame');
    assert.equal(requests, 0, 'Static delivery cannot attach before the module executes');
    await evaluate("globalThis.originals = framesUnderTest.map(f => { const d = f.contentDocument; f.contentWindow.scoutOriginalSubject=d.getElementById('message'); return [d.documentElement, d.body, d.querySelector('p'), d.querySelector('script'), d.querySelector('style')]; }); true");
    await locus.stage(w => w.doc.page.at([]).asElement().attrs.set('title', 'R+1'));
    releaseAsset();
    await until("framesUnderTest.every(f => f.contentDocument.documentElement.title === 'R+1')", 'automatic synchronization');
    const identities = "framesUnderTest.every((f,i) => { const d = f.contentDocument, o = originals[i]; return d.documentElement === o[0] && d.body === o[1] && d.querySelector('p') === o[2] && d.querySelector('script') === o[3] && !d.querySelector('[data-hson-ignition]') && d.body.childNodes.length === 1 && d.documentElement.childNodes.length === 2 && f.contentWindow.canonicalScriptRuns === 1 && d.querySelector('style') === o[4] && f.contentWindow.scoutSubjectAdopted && !!d.getElementById('message').getAttribute('hson:quid') && f.contentWindow.getComputedStyle(d.getElementById('message')).color === 'rgb(10, 20, 30)' && f.contentWindow.scoutOrdering?.length === 2 && f.contentWindow.scoutOrdering.every(Boolean); })";
    assert.equal(await evaluate(identities), true, JSON.stringify(await evaluate("framesUnderTest.map((f,i) => ({same:[f.contentDocument.documentElement,f.contentDocument.body,f.contentDocument.querySelector('p'),f.contentDocument.querySelector('script')].map((n,j)=>n===originals[i][j]), counts:[f.contentDocument.body.childNodes.length,f.contentDocument.documentElement.childNodes.length,f.contentWindow.canonicalScriptRuns], ordering:f.contentWindow.scoutOrdering, styleSame:f.contentDocument.querySelector('style') === originals[i][4], quid:f.contentDocument.querySelector('p').getAttribute('hson:quid'), color:f.contentWindow.getComputedStyle(f.contentDocument.getElementById('message')).color, subjectAdopted:f.contentWindow.scoutSubjectAdopted}))")));
    await locus.stage(w => w.doc.page.at([]).asElement().attrs.set('title', 'later'));
    await until("framesUnderTest.every(f => f.contentDocument.documentElement.title === 'later')", 'two-session update');
    assert.equal(await evaluate(identities), true);
    assert.equal(locus.session.debug().reattachmentCount, 0, 'First attachments are not reattachments');
    assert.equal(locus.session.debug().fencingCount, 0, 'No synthetic attachment was fenced');
    // The same lifecycle signals used by BFCache suspend/resume the existing owner.
    await evaluate("framesUnderTest.forEach(f => f.contentWindow.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }))); true");
    await locus.stage(w => w.doc.page.at([]).asElement().attrs.set('title', 'restored'));
    await evaluate("framesUnderTest.forEach(f => f.contentWindow.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }))); true");
    await until("framesUnderTest.every(f => f.contentDocument.documentElement.title === 'restored')", 'BFCache lifecycle recovery');
    assert.equal(await evaluate(identities), true);
    assert.equal(locus.session.debug().reattachmentCount, 2, 'Exactly one reattachment per restored session');
    const ordinary = sessionsByPage.get('one');
    await ordinary.update({ libraries: ['page', 'withdraw', 'literal', 'governedParts', 'laterParts'] });
    assert.deepEqual(ordinary.now().libs.libraries.map(entry => entry.name), ['literal', 'page', 'withdraw']);
    await locus.admit({ laterParts: { parts: { card: { document: '<i hson:part/>' } }, access: 'shared' } });
    await ordinary.update({ libraries: ['page', 'literal', 'governedParts', 'laterParts'] });
    assert.deepEqual(ordinary.now().libs.libraries.map(entry => entry.name), ['literal', 'page']);
    console.log('Hosted bootstrap: unchanged published module, exact DOM identity, R to R+1, two live sessions, loader removal, canonical script and BFCache lifecycle passed.');
    for (const response of recoveryResponses) response.destroy();
    await locus.stage(w => w.doc.page.at([]).asElement().attrs.set('title', 'after-interruption'));
    await until("framesUnderTest.every(f => f.contentDocument.documentElement.title === 'after-interruption')", 'transient HTTP interruption recovery');
    assert.match(feedOutput.join(''), /"literal"/, 'Eligible ordinary Data reached the wire');
    assert.doesNotMatch(feedOutput.join(''), /governedParts|laterParts|hson-part-collection-v1/u);
    assert.equal(await evaluate("framesUnderTest.every(f=>f.contentWindow.scoutLifecycleListeners.size === 2)"),true);
    await locus.stage(w => w.doc.page.at([]).asElement().attrs.set('title', 'restored'));
    await until("framesUnderTest.every(f => f.contentDocument.documentElement.title === 'restored')",'restored after interruption');
    const beforeConflict = attachmentRequests;
    // Independently bundled public continuation must see the automatic root claim.
    assert.equal(await evaluate(`(async()=>{const w=framesUnderTest[0].contentWindow;
    const api=await w.eval("import('/manual.js')");
    try{await api.start(w.document.documentElement);return false}catch(error){return /already has/.test(error.message)}})()`),true);
    assert.equal(attachmentRequests, beforeConflict, 'Competing runtime must reject before any attachment request');
    sessionsByPage.get('one').revoke();
    await until("framesUnderTest[0].contentWindow.scoutLifecycleListeners.size === 0", 'terminal owner cleanup');
    assert.equal(await evaluate("framesUnderTest[0].contentDocument.querySelector('p') === null"), true,
      'Disposal cannot leave a retired authority Document as static state');
    // Preparation in a separate bundle excludes another copy, and disposal releases it.
    await evaluate(`globalThis.manualFrame=document.createElement('iframe');manualFrame.src='/manual-page';document.body.append(manualFrame);true`);
    await until("manualFrame.contentDocument?.querySelector('p') && manualFrame.contentDocument.readyState === 'complete'",'manual fixture');
    assert.equal(await evaluate(`(async()=>{const w=manualFrame.contentWindow;
    const a=await w.eval("import('/manual.js')"), b=await w.eval("import('/manual.js?copy')");
    let release;const gate=new w.Promise(r=>release=r);const pending=a.start(w.document.documentElement,gate);
    await new Promise(r=>setTimeout(r,150));
    let excluded=false;try{await b.start(w.document.documentElement)}catch(error){excluded=/already has/.test(error.message)}
    release();const owner=await pending;const active=owner.tree.realization.status==='active';owner.dispose();
    const next=await b.start(w.document.documentElement);const released=next.tree.realization.status==='active';next.dispose();
    return excluded&&active&&released;})()`),true);
    await evaluate("framesUnderTest[1].contentWindow.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true}));true");
    await delay(800);
    assert.ok(locus.session.debug().expiredSessionCount >= 1, 'Suspended session did not expire');
    await evaluate("framesUnderTest[1].contentWindow.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}));true");
    await until("framesUnderTest[1].contentWindow.scoutLifecycleListeners.size === 0", 'expired-session owner cleanup');
    console.log('Hosted bootstrap: cross-bundle active/preparing exclusion, release and terminal revocation/expiry cleanup passed.');
    await command('Page.navigate', { url: base + '/styled-dispose' });
    await until("location.pathname === '/styled-dispose' && document.documentElement.title === 'restored'", 'styled startup');
    assert.equal(await evaluate(`(async () => {
      const root = document.documentElement, subject = document.getElementById('message');
      const style = document.querySelector('[data-hson-managed-document-css]');
      dispatchEvent(new PageTransitionEvent('pagehide', { persisted: false }));
      await Promise.resolve();
      return root === document.documentElement && subject === document.getElementById('message')
        && style === document.querySelector('style') && !style.hasAttribute('data-hson-managed-document-css')
        && getComputedStyle(subject).color === 'rgb(10, 20, 30)' && !subject.hasAttribute('hson:quid')
        && !rootMapping.has(root) && scoutLifecycleListeners.size === 0;
    })()`), true, 'Permanent disposal releases live management and preserves styled native presentation');
    await command('Page.navigate', { url: base + '/withdrawing' });
    await until("location.pathname === '/withdrawing' && document.documentElement.title === 'restored'", 'withdrawing mount');
    await evaluate("globalThis.holdFreshCut = true; true");
    await sessionsByPage.get('withdrawing').update({ libraries: [] });
    await until("globalThis.freshCutHeld === true", 'grant invalidation triggered fresh-cut recovery');
    assert.equal(await evaluate("document.getElementById('message') !== null"), true);
    await evaluate("dispatchEvent(new PageTransitionEvent('pagehide', { persisted: false })); true");
    assert.equal(await evaluate("document.getElementById('message') === null && !document.querySelector('style')"), true,
      'Disposal during a known grant invalidation cannot freeze the previous presentation');
    await command('Page.navigate', { url: base + '/revoked-away' });
    await until("location.pathname === '/revoked-away' && document.documentElement.title === 'restored'", 'revoked-away mount');
    await evaluate("dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true })); true");
    sessionsByPage.get('revoked-away').revoke();
    await evaluate("dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })); true");
    await until("scoutLifecycleListeners.size === 0", 'terminal suspension disposal');
    assert.equal(await evaluate("document.getElementById('message') === null"), true);
    await command('Page.addScriptToEvaluateOnNewDocument', { source: "addEventListener('pageshow', e => { globalThis.wasRestored = e.persisted; });" });
    await command('Page.navigate', { url: base + '/bfcache' });
    await until("location.pathname === '/bfcache' && document.documentElement.title === 'restored'", 'BFCache initial continuation');
    await evaluate("globalThis.beforeCache = [document.documentElement, document.body, document.querySelector('p')]; true");
    await command('Page.navigate', { url: base + '/harness' });
    await until("location.pathname === '/harness' && document.readyState === 'complete'", 'navigation away');
    await locus.stage(w => w.doc.page.at([]).asElement().attrs.set('title', 'back'));
    await evaluate("history.back(); true");
    await until("location.pathname === '/bfcache' && document.documentElement.title === 'back'", 'real BFCache restore');
    if (await evaluate("wasRestored")) {
      assert.equal(await evaluate("beforeCache[0] === document.documentElement && beforeCache[1] === document.body && beforeCache[2] === document.querySelector('p')"), true);
      console.log('Hosted bootstrap: actual BFCache restoration retained DOM identity.');
    } else {
      assert.ok(cacheExclusions.some(reason => reason.reason.includes('CacheControlNoStore')));
      assert.equal(await evaluate("!document.querySelector('[data-hson-ignition]')"), true);
      console.log('Hosted bootstrap: Chrome excludes credential-bearing no-store responses from BFCache; history reload recovered one owner. Persisted lifecycle recovery tested separately.');
    }
    let foreignExecutions=0;
    const foreign=createServer((_req,res)=>{foreignExecutions++;res.writeHead(200,{'content-type':'text/javascript','access-control-allow-origin':'*'});res.end('globalThis.foreignModuleRan=true;');});
    await new Promise(resolve=>foreign.listen(0,'127.0.0.1',resolve));
    try {
      const hostile=hsonLiveMap.locus.create({page:{document:`<html <head <base href="http://127.0.0.1:${foreign.address().port}/"/>/> <body <p "Safe fallback"/>/>/>`,access:'shared'}},{authorizeProjection:()=>({libraries:['page']})});
      try {const session=await hostile.session.create({libraries:['page']});
        assert.throws(()=>deliver_hosted_document(session,session.now({html:'page'}),{endpoint:'/_hson',module:'/hosted-document.js'}),/relative base/);
        pages.set('/hostile-base','<!doctype html><html><head></head><body><p>Safe fallback</p></body></html>');
        await command('Page.navigate',{url:base+'/hostile-base'});
        await until("location.pathname === '/hostile-base' && document.readyState === 'complete'",'hostile-base fallback');
        assert.equal(await evaluate("!globalThis.foreignModuleRan && document.querySelector('p').textContent === 'Safe fallback'"),true);
        assert.equal(foreignExecutions,0);
      } finally {hostile.dispose();}
    } finally {foreign.closeAllConnections();await new Promise(resolve=>foreign.close(resolve));}
    console.log('Hosted bootstrap: hostile-base delivery rejected before any foreign module request; no credentials delivered.');
    const pendingBefore = locus.session.debug().reattachmentCount;
    await command('Page.navigate', { url: base + '/pending-hide' });
    await until("location.pathname === '/pending-hide' && scoutLifecycleListeners.size === 2", 'startup waiting for attachment');
    for (let i = 0; i < 100 && pendingAttachment === undefined; i++) await delay(20);
    assert.equal(pendingAttachment?.type, 'session-attached');
    assert.equal(pendingAttachment.epoch, 1);
    await evaluate("globalThis.cancelledParagraph = document.querySelector('p'); dispatchEvent(new PageTransitionEvent('pagehide', {persisted:true})); true");
    await until("scoutLifecycleListeners.size === 0", 'cancelled startup cleanup');
    releaseAttach();
    await evaluate("dispatchEvent(new PageTransitionEvent('pageshow', {persisted:true})); true");
    await locus.stage(w => w.doc.page.at([]).asElement().attrs.set('title', 'after-cancellation'));
    await delay(250);
    assert.equal(locus.session.debug().reattachmentCount, pendingBefore, 'A cancelled first startup did not reattach');
    assert.equal(await evaluate("document.querySelector('p') === cancelledParagraph && document.documentElement.title === 'R'"), true);

    failAsset = true;
    const failedBefore = requests;
    await command('Page.navigate', { url: base + '/asset-failure' });
    await until("location.pathname === '/asset-failure' && document.readyState === 'complete'", 'asset failure');
    assert.equal(await evaluate("document.querySelector('p').textContent === 'Useful SSR' && scoutLifecycleListeners.size === 0"), true);
    failAsset = false;
    await command('Network.setBlockedURLs', { urls: ['*hosted-document.js'] });
    await command('Page.navigate', { url: base + '/blocked' });
    await until("location.pathname === '/blocked' && document.readyState === 'complete'", 'blocked module');
    assert.equal(await evaluate("document.querySelector('p').textContent === 'Useful SSR' && scoutLifecycleListeners.size === 0"), true);
    assert.equal(requests, failedBefore);
    await command('Network.setBlockedURLs', { urls: [] });
    await command('Emulation.setScriptExecutionDisabled', { value: true });
    const before = requests;
    await command('Page.navigate', { url: base + '/nojs' });
    await until("location.pathname === '/nojs' && document.readyState === 'complete'", 'no JS');
    assert.equal(await evaluate("document.querySelector('p').textContent === 'Useful SSR' && !!document.querySelector('[data-hson-ignition]')"), true);
    assert.equal(requests, before);
    await command('Emulation.setScriptExecutionDisabled', { value: false });
    for (const name of ['invalid', 'ambiguous', 'mismatch', 'destination', 'credential', 'association']) {
      const count = requests, warningCount = diagnostics.length;
      await command('Page.navigate', { url: base + '/' + name });
      await until(`location.pathname === '/${name}' && document.readyState === 'complete'`, name);
      await delay(250);
      if (['invalid', 'ambiguous', 'mismatch', 'destination'].includes(name)) assert.equal(requests, count, 'Malformed startup must fail before attachment');
      else assert.ok(requests > count, 'Credential/association rejection must reach Locus');
      assert.equal(await evaluate("document.querySelector('p') !== null && document.documentElement.title === 'R'"), true);
      if (name === 'mismatch') assert.deepEqual(diagnostics.slice(warningCount),
        [['[HSON hosted Document] [startup] Could not start the hosted Document.']]);
    }
    await exerciseHostedActions({
      locus, base, command, evaluate, until, requests: actionRequests, executions: actionExecutions,
      responses: actionResponses, diagnostics, dropNextResponse() { dropNextActionResponse = true; },
    });
    const beforeOnce = actionRequests.length;
    await command('Page.navigate', { url: base + '/action-once' });
    await until("location.pathname === '/action-once' && globalThis.beforeReadyPrevented === false", 'startup Event is inert');
    assert.equal(actionRequests.length, beforeOnce);
    assert.deepEqual(await evaluate(`[1, 2].map(() => {
      const event = new Event('click', { cancelable: true });
      document.getElementById('scout-once').dispatchEvent(event);
      return event.defaultPrevented;
    })`), [true, false]);
    await until("document.documentElement.getAttribute('data-once') === 'invoked'", 'ready once Event invoked');
    assert.deepEqual(actionRequests.slice(beforeOnce), ['SCOUT_ONCE']);
    assert.deepEqual(exceptions, [], 'Hosted failures must not produce unhandled rejections');
    await exerciseOrdinaryEvents({ command, evaluate, until });
    assert.ok(assets >= 1);
    console.log('Hosted bootstrap: blocked module, disabled JavaScript, invalid ignition and correspondence failure preserve SSR; no unauthorized attachment.');
    return assets;
  } finally {
    releaseAsset();
    releaseAttach();
    for (const task of pending.values()) clearTimeout(task.timeout);
    socket?.close();
    if (chrome && chrome.exitCode === null) { const closed = new Promise(resolve => chrome.once('close', resolve)); chrome.kill('SIGTERM'); await closed; }
    binding.dispose(); await application.dispose(); locus.dispose();
    server?.closeAllConnections(); if (server) await new Promise(resolve => server.close(resolve));
    await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) await test('Hosted bootstrap lifecycle in native Chrome', runHostedBootstrapBrowser);
