import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Worker } from "node:worker_threads";
import { SaxNamespaceParser } from "@federicocarboni/saxe";

// Run the same probe against the installed ES module in each runtime.
function qualify_reader(Parser) {
  const accepts = {
    "namespace-aware ordered events": '<_hson_root xmlns:meta="urn:meta"><Under __proto__="own" meta:s="-0"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"><linearGradient/></svg>🦊&amp;&#x1F984;<![CDATA[<bad/>]]><!--hson-text:--></Under><parsererror xmlns="http://www.mozilla.org/newlayout/xml/parsererror.xml"/></_hson_root>',
    "namespace reset": '<r xmlns="urn:a"><d xmlns=""><p a="b"/></d></r>',
    "attribute line endings": '<r x=" \n\t\r\n&#x9;&#xA;&#xD;"/>',
    "inert declaration spellings": '<r title="&lt;!DOCTYPE x&gt;">&lt;!ENTITY x&gt;<!-- <!DOCTYPE foo> --><?test <!DOCTYPE foo>?></r>',
    "prototype-like names": '<r xmlns:__proto__="urn:p" xmlns:constructor="urn:c" __proto__:x="b" constructor:x="c" __proto__="a"/>',
    "astral XML names": '<𐐀 𐐀="a"><𐐀/></𐐀>',
    "valid numeric boundaries": '<r>&#x9;&#xA;&#xD;&#x10FFFF;&#00000000000000065;&#x00000000000041;</r>',
  };
  const rejects = {
    mismatch: '<r><x></r>',
    "duplicate literal attribute": '<r a="1" a="2"/>',
    "duplicate expanded attribute": '<r xmlns:a="urn:x" xmlns:b="urn:x" a:v="1" b:v="2"/>',
    "undefined entity": '<r>&unknown;</r>',
    "unbound prefix": '<r><a:b/></r>',
    "double colon": '<r xmlns:a="urn:a"><a:b:c/></r>',
    DTD: '<!DOCTYPE x><x/>',
    "external DTD": '<!DOCTYPE x SYSTEM "file:///not-an-hson-source"><x/>',
    "decoded XML URI binding": '<r xmlns:a="http://www.w3.org/XML/1998/namespac&#x65;"/>',
    "XMLNS URI binding": '<r xmlns:a="http://www.w3.org/2000/xmlns/"/>',
    "xml prefix rebind": '<r xmlns:xml="urn:spoof"/>',
    "prefixed namespace undeclaration": '<r xmlns:a=""><a:x/></r>',
    "numeric null": '<r>&#0;</r>',
    "numeric C0": '<r>&#x1;</r>',
    "decimal C0": '<r>&#11;</r>',
    "numeric high surrogate": '<r>&#xD800;</r>',
    "numeric low surrogate": '<r>&#xDC00;</r>',
    "numeric U+FFFE": '<r>&#xFFFE;</r>',
    "numeric U+FFFF": '<r>&#xFFFF;</r>',
    "numeric U+110000": '<r>&#x110000;</r>',
    "decimal > U+10FFFF": '<r>&#1114112;</r>',
    "malformed numeric reference": '<r>&#X41;</r>',
    "literal null": '<r>\u0000</r>',
    "literal C0": '<r>\u0001</r>',
    "literal U+FFFE": '<r>\uFFFE</r>',
    "literal U+FFFF": '<r>\uFFFF</r>',
    "unexpected tail": '<r/>tail',
    "multiple roots": '<r/><s/>',
    "bad comment": '<r><!-- a--b --></r>',
    "depth limit": '<a><b><c><d><e/></d></c></b></a>',
    "text limit": '<r>' + 'a'.repeat(129) + '</r>',
    "attribute limit": '<r a="' + 'a'.repeat(129) + '"/>',
    "name limit": '<' + 'a'.repeat(65) + '/>',
    "namespace-prefix limit": '<r' + Array.from({length: 6}, (_, i) => ' xmlns:a' + i + '="urn:' + i + '"').join('') + '/>',
  };
  function read_events(source) {
    const events = [];
    new Parser({
      startTag(name, attrs) {
        events.push([name.name, name.namespace ?? null, [...attrs].map(([key, value]) => [key.name, key.namespace ?? null, value])]);
      },
      endTag(name) { events.push(['/' + name.name]); },
      text(data) { events.push(['text', data]); },
      comment(data) { events.push(['comment', data]); },
      startCDataSection() { events.push(['cdata+']); },
      endCDataSection() { events.push(['cdata-']); },
    }, {
      dtd: "prohibit", maxElementDepth: 4, maxTextLength: 128,
      maxNameLength: 64, maxAttributesLength: 128, maxNamespacePrefixes: 5,
    }).parse(source);
    return events;
  }
  function accepts_source(source) {
    try { read_events(source); return true; } catch { return false; }
  }
  const verdicts = [
    ...Object.entries(accepts).map(([test, source]) => ({ test, expected: true, accepted: accepts_source(source) })),
    ...Object.entries(rejects).map(([test, source]) => ({ test, expected: false, accepted: accepts_source(source) })),
  ];
  const gaps = {
    namespaceValueWhitespace: accepts_source('<r xmlns:a="urn: with space"><a:x/></r>'),
    unpairedHighSurrogate: accepts_source('<r>\uD800</r>'),
    unpairedLowSurrogate: accepts_source('<r>\uDC00</r>'),
  };
  const observed = {
    namespaceAwareEvents: read_events(accepts["namespace-aware ordered events"]),
    namespaceReset: read_events(accepts["namespace reset"]),
    attributeLineEndings: read_events(accepts["attribute line endings"]),
    numericBoundaries: read_events(accepts["valid numeric boundaries"]),
  };
  return { verdicts, gaps, observed, domParser: typeof DOMParser, workerScope: typeof WorkerGlobalScope };
}

const readerUrl = import.meta.resolve("@federicocarboni/saxe");

function worker_source(importUrl, run) {
  return "import { SaxNamespaceParser } from " + JSON.stringify(importUrl) + ";\n"
    + "const qualify_reader = " + qualify_reader.toString() + ";\n" + run;
}

async function browser_result(browser, executable, readerCode) {
  const profile = await mkdtemp(join(tmpdir(), "hson-iiid-reader-" + browser + "-"));
  let resolveResult;
  const result = new Promise((resolve) => { resolveResult = resolve; });
  const workerCode = worker_source("/saxe.mjs", "self.postMessage(qualify_reader(SaxNamespaceParser));");
  const page = '<script type="module">const worker = new Worker("/probe.mjs", {type:"module"});'
    + 'const report = data => fetch("/result",{method:"POST",body:JSON.stringify(data)});'
    + 'worker.onmessage = ({data}) => report(data); worker.onerror = ({message}) => report({error:message});</script>';
  const server = createServer(async (request, response) => {
    if (request.url === "/result" && request.method === "POST") {
      let raw = "";
      for await (const chunk of request) raw += chunk;
      response.writeHead(204).end();
      resolveResult(JSON.parse(raw));
      return;
    }
    const sources = {
      "/": ["text/html", page],
      "/probe.mjs": ["text/javascript", workerCode],
      "/saxe.mjs": ["text/javascript", readerCode],
    };
    const source = sources[request.url];
    if (source) response.writeHead(200, { "Content-Type": source[0] }).end(source[1]);
    else response.writeHead(404).end();
  });
  let child;
  let exited;
  let timer;
  try {
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const url = "http://127.0.0.1:" + server.address().port;
    const args = browser === "firefox" ? ["--headless", "--no-remote", "--profile", profile]
      : ["--headless=new", "--disable-gpu", "--no-first-run", "--no-default-browser-check",
        "--disable-background-networking", "--user-data-dir=" + profile];
    child = spawn(executable, [...args, url], {
      env: { ...process.env, MOZ_DISABLE_UPDATE_PROCESSING: "1" }, stdio: "ignore",
    });
    exited = once(child, "close");
    const timed = new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(browser + " reported no worker result")), 30_000);
    });
    return await Promise.race([result, timed, exited.then(([code]) => {
      throw new Error(browser + " exited before reporting worker results (" + code + ")");
    })]);
  } finally {
    clearTimeout(timer);
    if (child?.exitCode === null) child.kill("SIGTERM");
    if (exited) await exited.catch(() => {});
    server.closeAllConnections();
    server.close();
    await rm(profile, { recursive: true, force: true, maxRetries: 5 });
  }
}

const browserPaths = {
  chrome: process.env.HSON_CHROME_BIN ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  firefox: process.env.HSON_FIREFOX_BIN ?? "/Applications/Firefox.app/Contents/MacOS/firefox",
};
const selectedBrowsers = process.argv.slice(2);
for (const browser of selectedBrowsers) assert.ok(Object.hasOwn(browserPaths, browser), "unknown browser " + browser);
const workerCode = worker_source(readerUrl,
  'import { parentPort } from "node:worker_threads"; parentPort.postMessage(qualify_reader(SaxNamespaceParser));');
const nodeWorker = new Worker(new URL("data:text/javascript," + encodeURIComponent(workerCode)));
const cases = { node: qualify_reader(SaxNamespaceParser), nodeWorker: (await once(nodeWorker, "message"))[0] };
const runtimeVersions = { node: process.version };
const readerCode = await readFile(new URL(readerUrl), "utf8");
for (const browser of selectedBrowsers) {
  const executable = browserPaths[browser];
  runtimeVersions[browser] = spawnSync(executable, ["--version"], { encoding: "utf8" }).stdout.trim();
  cases[browser] = await browser_result(browser, executable, readerCode);
}

const { gaps, observed, verdicts } = cases.node;
for (const [runtime, entry] of Object.entries(cases)) {
  assert.equal(entry.error, undefined, runtime);
  assert.ok(entry.verdicts.every(({ expected, accepted }) => expected === accepted), runtime);
  assert.deepEqual(entry.verdicts, verdicts, runtime);
  assert.deepEqual(entry.gaps, gaps, runtime);
  assert.deepEqual(entry.observed, observed, runtime);
  assert.equal(entry.domParser, "undefined", runtime);
  assert.equal(entry.workerScope, runtime in browserPaths ? "function" : "undefined", runtime);
}
assert.deepEqual(gaps, { namespaceValueWhitespace: true, unpairedHighSurrogate: true, unpairedLowSurrogate: true });
assert.deepEqual(observed.attributeLineEndings[0][2][0], ["x", null, "    \t\n\r"]);
assert.deepEqual(observed.numericBoundaries.slice(1, -1).map((event) => event[1]).join(""), "\t\n\r\u{10FFFF}AA");
assert.deepEqual(observed.namespaceAwareEvents[1], ["Under", null, [
  ["__proto__", null, "own"], ["meta:s", "urn:meta", "-0"],
]]);
assert.deepEqual(observed.namespaceAwareEvents[3], ["linearGradient", "http://www.w3.org/2000/svg", []]);
assert.deepEqual(observed.namespaceAwareEvents.slice(6, 13), [
  ["text", "🦊"], ["text", "&"], ["text", "🦄"], ["cdata+"], ["text", "<bad/>"], ["cdata-"], ["comment", "hson-text:"],
]);
const receipt = {
  reader: "@federicocarboni/saxe@0.8.0",
  readerModuleBytes: Buffer.byteLength(readerCode),
  runtimeVersions,
  runtimeResults: Object.fromEntries(Object.entries(cases).map(([runtime, entry]) => [runtime, {
    passed: entry.verdicts.length,
    domParser: entry.domParser,
    workerScope: entry.workerScope,
  }])),
  accepted: verdicts.filter(({ accepted }) => accepted).map(({ test }) => test),
  refused: verdicts.filter(({ accepted }) => !accepted).map(({ test }) => test),
  requiresSharedAdmissionChecks: gaps,
  observed,
};
console.log(JSON.stringify(receipt, null, 2));
