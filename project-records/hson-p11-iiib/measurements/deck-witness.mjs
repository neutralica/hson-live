import assert from 'node:assert/strict';
import { build, version as esbuildVersion } from 'esbuild';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { gzipSync } from 'node:zlib';
import { WebSocket } from 'ws';
import { Hson, hsonLiveMap, hsonLiveHost } from 'hson-live';
import { bind_locus_http } from 'hson-live/locus';

const privateSource = 'PHASE_III_PRIVATE_SOURCE_ONLY';
const profileCalls = process.env.HSON_WITNESS_COVERAGE === '1';
const firefoxBin = process.env.HSON_FIREFOX_BIN;
const overlap = process.env.HSON_WITNESS_CASCADE === '1';
assert.ok(!firefoxBin || !profileCalls);
const schemaDraft = process.env.HSON_WITNESS_SCHEMA === '1' ? Hson.schema`<hson:schema:data <object <'value' <number>>>>` : undefined;
const action = 'DECK_FORM_INPUT';
const mode = process.env.HSON_CSS_MODE ?? 'opaque';
const generatedSelector = anchor => {
  assert.match(anchor, /^[a-z][a-z0-9-]*$/);
  return '[data-p11-anchor="' + anchor + '"] > span';
};
const firstCss = generatedSelector('left') + '{color:rgb(10,20,30)} ' +
  generatedSelector('right') + '{color:rgb(40,50,60)}';
const movedCss = firstCss + ' ' + generatedSelector('left') + '{color:rgb(70,80,90)}';
const resetCss = firstCss + ' ' + generatedSelector('right') + '{color:rgb(100,110,120)}';
const appCss = '#left{--slide-color:rgb(10,20,30)} #right{--slide-color:rgb(40,50,60)}';
const slide = Hson.data.parse`<title "Prepared on the server" private "${privateSource}">`;
const locus = hsonLiveMap.locus.create({
  source: { json: { private: privateSource }, access: 'private' },
  templates: { access: 'private', parts: { panel: {
    kind: 'document',
    document: '<section hson:part id="%{id}" data-p11-anchor="%{id}" data:slide="%{slide}" <input event:input/> <span @:label "^{slide.title}"/>/>',
    ...(mode === 'managed' ? {
      stylesheet: ':scope { border: 3px solid black }',
      css: { '@:label': { color: 'var(--slide-color)' } },
    } : {}),
    events: { input: '<hson:event on:input host:DECK_FORM_INPUT value:str=^{input.target.value} <> >' },
  } } },
  page: { document: Hson.document`<html title="Initial" <head/> <body <hson-part @:left lib="templates" at="panel" id="left" slide:data="${slide.toHson()}"/> <hson-part @:right lib="templates" at="panel" id="right" slide:data="${slide.toHson()}"/>/>/> `, stylesheet: mode === 'managed' ? appCss : firstCss, access: 'shared' },
}, {
  local: [{ name: 'draft', initializer: { json: { value: 0 }, ...(schemaDraft === undefined ? {} : { schema: schemaDraft }) } }],
  authorizeProjection: ({ requested }) => ({
    libraries: requested.libraries.filter(name => name === 'page' || name === 'draft'),
    systemFeatures: requested.systemFeatures.filter(name => name === 'interactions'),
  }),
  sessions: { graceMs: 15000 },
});
if (overlap) await locus.stage(stage => {
  const css = stage.doc.must('page').css;
  css.rule('p11-overlap-first', '#left').setProp('--slide-color', 'rgb(9, 8, 7)');
  css.rule('p11-overlap-last', '#left').setProp('--slide-color', 'rgb(10, 20, 30)');
});
const authored = hsonLiveMap.create({ example: { document: '<nav "headless"/>' } }).doc.must('example');
authored.css.sel('nav').setProp('background-color', 'red');
authored.css.sel('nav').set.backgroundColor('blue');
assert.match(authored.css.snapshot(), /background-color:blue/);
const executions = [];
const application = hsonLiveHost.create({
  name: 'p11-deck-receiving-witness',
  actions: { [action]: {
    target: 'locus',
    authorize: (_, args) => ['next', 'after-reset'].includes(args?.materialize().value),
    handler({ stage }, args) {
      const { value } = args.materialize();
      executions.push(value);
      const page = stage.doc.must('page');
      page.at([]).asElement().attrs.set('data-value', value);
      if (value === 'next') {
        page.at([1]).asElement().move(0, 1);
        if (mode === 'opaque') page.css.stylesheet(movedCss);
      }
    },
  } },
});
application.bind(locus);
const session = await locus.session.create({ libraries: ['page','draft'], systemFeatures: ['interactions'] });
const now = session.now({ html: 'page' });
const setup = JSON.stringify({ now, credential: session.credential });
assert.deepEqual(now.libs.libraries.map(item => item.name), ['page']);
assert.deepEqual(now.local.map(item => item.name), ['draft']);
assert.doesNotMatch(setup, new RegExp(privateSource));
assert.match(now.html, /Prepared on the server/);
assert.doesNotMatch(now.html, /<hson-part|%\{id\}|<script/);
const binding = bind_locus_http(locus, { endpoint: '/_hson' });

const bundle = await build({
  entryPoints: ['deck-client.mjs'], entryNames: '[name]', bundle: true, format: 'esm',
  platform: 'browser', target: 'es2022', minifySyntax: true, minifyWhitespace: true, minifyIdentifiers: !profileCalls, splitting: true, write: false,
  outdir: 'witness-dist', metafile: true, legalComments: 'none', preserveSymlinks: true,

});
const assets = new Map(bundle.outputFiles.map(file => ['/' + basename(file.path), gzipSync(file.contents, { level: 9 })]));
const selected = [...new Set(Object.values(bundle.metafile.outputs).flatMap(output =>
  Object.entries(output.inputs).filter(([, input]) => input.bytesInOutput > 0).map(([path]) => path)))]
  .filter(path => /(?:css-tree\/|tokenize-hson|hson-schema\/(?:compiler|portable-definition|authored\/compile-source)|typescript\/lib|authored-events|part-definition|livemap\.document\.composition)/.test(path));
const protocol = [];
const errors = [];
let base;
const server = createServer(async (req, res) => {
  try {
    if (assets.has(req.url)) {
      res.writeHead(200, { 'content-type': 'text/javascript', 'content-encoding': 'gzip', 'cache-control': 'no-store' });
      res.end(assets.get(req.url));
      return;
    }
    if (req.url === '/deck' || req.url === '/setup') {
      const html = req.url === '/deck';
      res.writeHead(200, { 'content-type': html ? 'text/html; charset=utf-8' : 'application/json', 'cache-control': 'no-store' });
      res.end(html ? now.html : setup);
      return;
    }
    if (!req.url.startsWith('/_hson')) { res.writeHead(404); res.end(); return; }
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const record = { path: req.url.split('?')[0], requestBytes: Buffer.concat(chunks).length, responseBytes: 0 };
    protocol.push(record);
    const abort = new AbortController();
    res.on('close', () => abort.abort());
    const response = await binding.handle(new Request(base + req.url, {
      method: req.method, headers: req.headers, signal: abort.signal,
      ...(['GET', 'HEAD'].includes(req.method) ? {} : { body: Buffer.concat(chunks) }),
    }), {});
    record.status = response.status;
    res.writeHead(response.status, Object.fromEntries(response.headers));
    const decoder = new TextDecoder();
    let tail = '';
    if (response.body) for await (const chunk of response.body) {
      if (res.destroyed) break;
      record.responseBytes += chunk.byteLength;
      const text = tail + decoder.decode(chunk, { stream: true });
      if (text.includes(privateSource)) errors.push('Private source marker in protocol response');
      tail = text.slice(-privateSource.length);
      res.write(chunk);
    }
    res.end();
  } catch (error) {
    if (!res.destroyed) { errors.push(String(error)); res.writeHead(500); res.end(); }
  }
});

const profile = await mkdtemp(join(tmpdir(), 'p11-deck-chrome-'));
let chrome, socket, stderr = '';
function childExited(child) {
  return child.exitCode !== null || child.signalCode !== null;
}
try {
  await new Promise((done, fail) => { server.once('error', fail); server.listen(0, '127.0.0.1', done); });
  base = 'http://127.0.0.1:' + server.address().port;
  const chromeBin = process.env.HSON_CHROME_BIN ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
  const chromeArgs = ['--headless=new', '--use-mock-keychain', '--disable-updater-scheduler',
    '--disable-background-networking', '--disable-component-update', '--remote-debugging-port=0',
    '--no-first-run', '--no-default-browser-check', '--user-data-dir=' + profile, 'about:blank'];
  const firefoxArgs = ['--headless', '--no-remote', '--profile', profile, '--remote-debugging-port', '0', 'about:blank'];
  chrome = spawn(firefoxBin ?? chromeBin, firefoxBin ? firefoxArgs : chromeArgs);
  chrome.stderr.on('data', chunk => { stderr += chunk; });
  let endpoint;
  for (let attempt = 0; attempt < 150 && !endpoint; attempt++) {
    if (firefoxBin) {
      const origin = /WebDriver BiDi listening on (ws:\/\/[^\s]+)/.exec(stderr)?.[1];
      if (origin) endpoint = new URL('/session', origin).href;
    } else {
      try {
        const port = (await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0];
        const targets = await fetch('http://127.0.0.1:' + port + '/json/list').then(response => response.json());
        endpoint = targets.find(target => target.type === 'page')?.webSocketDebuggerUrl;
      } catch { /* Browser startup may still be creating its debugging endpoint. */ }
    }
    assert.ok(!childExited(chrome), stderr);
    if (!endpoint) await delay(100);
  }
  assert.ok(endpoint, stderr);
  socket = new WebSocket(endpoint);
  await new Promise((done, fail) => { socket.once('open', done); socket.once('error', fail); });
  let sequence = 0;
  const pending = new Map();
  socket.on('message', bytes => {
    const message = JSON.parse(String(bytes)), call = pending.get(message.id);
    if (!call) return;
    clearTimeout(call.timer);
    pending.delete(message.id);
    if (message.error) call.reject(Error(JSON.stringify(message.error)));
    else call.resolve(message.result);
  });
  const command = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++sequence;
    const timer = setTimeout(() => { pending.delete(id); reject(Error('CDP timeout: ' + method)); }, 20000);
    pending.set(id, { resolve, reject, timer });
    socket.send(JSON.stringify({ id, method, params }));
  });
  let context, browser;
  if (firefoxBin) {
    const { capabilities } = await command('session.new', { capabilities: { alwaysMatch: {} } });
    browser = capabilities.browserName + '/' + capabilities.browserVersion;
    const { contexts } = await command('browsingContext.getTree');
    context = contexts[0].context;
  } else browser = (await command('Browser.getVersion')).product;
  const evaluate = async expression => {
    if (firefoxBin) {
      const wrapped = '(async () => JSON.stringify(await eval(' + JSON.stringify(expression) + ')))()';
      const result = await command('script.evaluate', { expression: wrapped, target: { context }, awaitPromise: true });
      assert.equal(result.type, 'success', result.exceptionDetails?.text);
      return result.result.type === 'undefined' ? undefined : JSON.parse(result.result.value);
    }
    const result = await command('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    assert.equal(result.exceptionDetails, undefined, result.result?.description);
    return result.result.value;
  };
  const until = async (expression, stage) => {
    for (let attempt = 0; attempt < 200; attempt++) {
      const result = await evaluate(expression);
      if (result) return result;
      await delay(25);
    }
    throw Error('Timed out: ' + stage + ' ' + JSON.stringify(await evaluate('globalThis.witness?.snapshot()')));
  };
  const enter = async value => {
    if (firefoxBin) {
      // Send one real keyboard input per Action, as Chrome's insertText does.
      await evaluate("(() => { const input = document.querySelector('#left input'); input.focus(); input.value = " +
        JSON.stringify(value.slice(0, -1)) + "; input.setSelectionRange(input.value.length, input.value.length); })()");
      const key = value.at(-1);
      await command('input.performActions', { context, actions: [{ type: 'key', id: 'keyboard',
        actions: [{ type: 'keyDown', value: key }, { type: 'keyUp', value: key }] }] });
    } else {
      await evaluate("document.querySelector('#left input').focus(); document.querySelector('#left input').select(); true");
      await command('Input.insertText', { text: value });
    }
  };
  const coverage = {};
  const watchedFunctions = [
    'activate_document_interactions_internal', 'compose_client_projection_internal',
    'compile_hson_schema_declaration', 'compile_portable_schema_definition',
    'decode_exact_hson_value', 'decode_portable_document_stylesheet',
    'expand_document_composition', 'extract_event_arguments',
    'parse_authored_event', 'tokenize_authored_document_library',
    'tokenize_authored_event', 'tokenize_hson', 'validate_data_library',
    'plan_managed_document_css', 'render_css_selector', 'translate_document_css_identities',
    'reconcile_managed_document_css', 'document_css_subject_identities',
  ];
  const resourceSnapshots = {};
  async function record(stage) {
    const resources = await evaluate("performance.getEntriesByType('resource').filter(r => new URL(r.name).pathname.endsWith('.js')).map(r => ({ path: new URL(r.name).pathname, encoded: r.encodedBodySize, decoded: r.decodedBodySize })).sort((a,b) => a.path.localeCompare(b.path))");
    resourceSnapshots[stage] = resources;
    if (!profileCalls) return resources;
    const { result } = await command('Profiler.takePreciseCoverage');
    const counts = Object.fromEntries(watchedFunctions.map(name => [name, { calls: 0, ranges: 0 }]));
    for (const script of result.filter(entry => entry.url.startsWith(base + '/'))) {
      for (const fn of script.functions) {
        const name = fn.functionName.replace(/\d+$/, ''), count = counts[name];
        if (count) { count.calls += fn.ranges[0].count; count.ranges++; }
      }
    }
    coverage[stage] = counts;
    return resources;
  }
  if (firefoxBin) await command('browsingContext.navigate', { context, url: base + '/deck', wait: 'complete' });
  else {
    await command('Page.enable');
    await command('Network.enable');
    await command('Network.setCacheDisabled', { cacheDisabled: true });
    await command('Page.navigate', { url: base + '/deck' });
  }
  await until("location.pathname === '/deck' && document.readyState === 'complete'", 'unmodified SSR first paint');
  assert.equal(await evaluate("document.scripts.length"), 0);
  if (profileCalls) {
    await command('Profiler.enable');
    await command('Profiler.startPreciseCoverage', { callCount: true, detailed: true });
  }
  const first = await evaluate("import('/deck-client.js').then(client => { globalThis.witness = client; return client.snapshot(); }, error => ({ failed: error.message }))");
  assert.equal(first.failed, undefined, first.failed);
  assert.deepEqual(first.order, ['left', 'right']);
  assert.deepEqual(first.colors, ['rgb(10, 20, 30)', 'rgb(40, 50, 60)']);
  assert.deepEqual(first.colors, first.beforeColors);
  if (overlap) assert.match(first.styleTexts.join('\n'), /--slide-color:rgb\(9, 8, 7\)[^]*--slide-color:rgb\(10, 20, 30\)/);
  assert.equal(first.draftSource, 'client-local');
  assert.equal(first.draft, 23);
  assert.ok(first.rootRetained && first.originalStyleOrder && first.firstSubjectActive);
  assert.ok(first.feeds[0].includes('recovery-caught-up') && !first.feeds[0].includes('recovery-snapshot'));

  await record('confirmed');
  await enter('next');
  await until("document.documentElement.getAttribute('data-value') === 'next'", 'authorized Action and move');
  const moved = await evaluate('witness.snapshot()');
  assert.equal(moved.trusted, true);
  assert.deepEqual(executions, ['next']);
  assert.equal(moved.revision, locus.rev);
  assert.deepEqual(moved.order, ['right', 'left']);
  assert.deepEqual(moved.colors, mode === 'managed' ? first.colors : ['rgb(70, 80, 90)', 'rgb(40, 50, 60)']);
  assert.ok(moved.originalLeft && moved.originalInput && moved.stylePlacement);
  assert.equal(moved.styleCount, first.styleCount);
  assert.equal(moved.originalStyleOrder, true);
  if (mode === 'opaque') assert.deepEqual(moved.styleTexts, [movedCss]);

  await record('connected-move');
  assert.equal((await evaluate('witness.disconnect()')).connected, 'detached');
  await locus.stage(stage => {
    const page = stage.doc.must('page');
    page.at([]).asElement().attrs.set('title', 'Current cut');
    if (mode === 'opaque') page.css.stylesheet(resetCss);
  });
  const recovered = await evaluate('witness.reconnect()');
  assert.equal(recovered.connected, 'attached');
  assert.equal(recovered.revision, locus.rev);
  assert.equal(recovered.title, 'Current cut');
  assert.deepEqual(recovered.feeds.at(-1), ['recovery-plan', 'recovery-snapshot', 'recovery-caught-up']);
  assert.deepEqual(recovered.order, moved.order);
  assert.deepEqual(recovered.colors, mode === 'managed' ? first.colors : ['rgb(10, 20, 30)', 'rgb(100, 110, 120)']);
  assert.ok(recovered.localStillIndependent && recovered.rootRetained && recovered.currentSubjectActive && recovered.stylePlacement);
  assert.equal(recovered.firstSubjectActive, false);
  if (mode === 'opaque') assert.deepEqual(recovered.styleTexts, [resetCss]);
  assert.equal(recovered.draft, 23);
  assert.equal(session.now().local[0].root.payload, now.local[0].root.payload);

  await record('replacement');
  await enter('after-reset');
  await until("document.documentElement.getAttribute('data-value') === 'after-reset'", 'Action after replacement');
  assert.deepEqual(executions, ['next', 'after-reset']);
  await enter('denied');
  await until("witness.snapshot().failures.length === 1", 'independent Action authorization');
  assert.deepEqual(executions, ['next', 'after-reset']);
  assert.equal(await evaluate('witness.snapshot().value'), 'after-reset');
  assert.deepEqual(await evaluate('witness.snapshot().failures'), ['locus-invocation']);
  const resources = await record('after-replacement-actions');
  for (const asset of resources) assert.equal(asset.encoded, assets.get(asset.path).length);
  assert.equal(new Set(resources.map(resource => resource.path)).size, resources.length);
  const beforeDispose = await evaluate('witness.snapshot()');
  const disposed = await evaluate('witness.dispose()');
  assert.deepEqual(disposed, { mirror: 'disposed', managedStyles: 0 });
  await enter('next');
  await delay(100);
  assert.deepEqual(executions, ['next', 'after-reset']);
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({
    mode,
    browser, overlap,
    node: process.version, esbuild: esbuildVersion,
    serverAuthored: true, privateSourceAbsent: true, executions,
    first, moved, recovered, beforeDispose, disposed, resources,
    transfers: { javascriptGzipBytes: resources.reduce((sum, asset) => sum + asset.encoded, 0),
      javascriptChunks: resources.length, ssrHtmlBytes: Buffer.byteLength(now.html), setupBytes: Buffer.byteLength(setup) },
    protocol, selectedPositiveBundleInputs: selected, resourceSnapshots,
    profiling: profileCalls ? { schemaDraft: schemaDraft !== undefined, coverage } : undefined,
  }, null, 2));
} finally {
  socket?.terminate();
  if (chrome && !childExited(chrome)) {
    const exit = new Promise(done => chrome.once('exit', done));
    chrome.kill();
    const timedOut = await Promise.race([exit.then(() => false), delay(3000).then(() => true)]);
    if (timedOut) { chrome.kill('SIGKILL'); await exit; }
  }
  binding.dispose();
  session.revoke();
  locus.dispose();
  server.closeAllConnections();
  if (server.listening) await new Promise(done => server.close(done));
  await rm(profile, { recursive: true, force: true });
}
