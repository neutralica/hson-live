import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
// Replay the listed source assertions with a real Document. Use an exact
// checkout with both the runtime build and root lockfile dependencies present.
const [checkout, ...files] = process.argv.slice(2);
assert.ok(checkout && files.length, 'Provide an exact checkout and test filenames.');
const root = resolve(checkout);
const { build } = await import(pathToFileURL(root + '/node_modules/esbuild/lib/main.js'));
const { withChrome } = await import(pathToFileURL(root + '/scripts/pilot/chrome.mjs'));
const assertSource = `
function detail(v) { try { return JSON.stringify(v) } catch { return String(v) } }
function eq(a, b, seen = new Map()) {
  if (Object.is(a, b)) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Object.getPrototypeOf(a) !== Object.getPrototypeOf(b)) return false;
  if (seen.get(a) === b) return true;
  seen.set(a,b);
  if (a instanceof Map) return b.size===a.size && Array.from(a).every(([k,v]) => b.has(k) && eq(v,b.get(k),seen));
  if (a instanceof Set) return b.size===a.size && Array.from(a).every(k => b.has(k));
  const keys = Reflect.ownKeys(a), other = Reflect.ownKeys(b);
  return keys.length === other.length && keys.every(k => other.includes(k) && eq(a[k], b[k], seen));
}
function ok(value, message) { if (!value) throw Error(message ?? 'assertion failed ' + detail(value)); }
function err(e, wanted) { if (wanted instanceof RegExp) ok(wanted.test(String(e)), String(e));
else if (typeof wanted==='function') ok(wanted.prototype instanceof Error ? e instanceof wanted : wanted(e), String(e));
else if (wanted && typeof wanted==='object') for (const k of Object.keys(wanted)) ok(wanted[k] instanceof RegExp ? wanted[k].test(e[k]) : Object.is(wanted[k], e[k]), String(e)); }
const a = Object.assign(ok, {
 ok, equal(a,b,m){ok(Object.is(a,b),m??detail(a)+' !== '+detail(b))}, notEqual(a,b,m){ok(!Object.is(a,b),m??'expected distinct values')},
 deepEqual(a,b,m){ok(eq(a,b),m??detail(a)+' differs from '+detail(b))},
 match(a,b,m){ok(b.test(a),m??detail(a)+' should match '+b)}, doesNotMatch(a,b,m){ok(!b.test(a),m??detail(a)+' should not match '+b)},
 fail(m){throw Error(m??'assert.fail')}, throws(fn,w){try{fn()}catch(e){err(e,w);return}throw Error('missing expected throw')},
 async rejects(fn,w){try{await(typeof fn==='function'?fn():fn)}catch(e){err(e,w);return}throw Error('missing expected rejection')},
});
export default a;`;
const testSource = `
export async function test(name, opts, body) {
  const f = typeof opts === 'function' ? opts : body;
  try { await f(); globalThis.rows.push([name, 'pass']); }
  catch(e) { globalThis.rows.push([name, 'fail', String(e), e.stack]); }
}
export default test;`;
const markerSource = `export function create_test_event_emitter(){return {case_begin(){}, case_end(name,state){globalThis.rows.push([name,state]);}, diagnostic(name,kind,why){globalThis.notes.push([name,kind,why]);}, terminal(result){if(result!=='pass')globalThis.notes.push(['terminal',result]);}}}`;
const shims = {'node:assert/strict':assertSource,'node:test':testSource,
  'node:perf_hooks':'export const performance=globalThis.performance;',
  'fake-document': 'export function install_fake_document(){if(!(document instanceof Document)) throw Error("A real Document is required");}',
  'test-events': markerSource};
const wire = (url, script, response) => {
  if (url === '/entry.js') { response.setHeader('content-type', 'text/javascript'); response.end(script); }
  else { response.setHeader('content-type', 'text/html'); response.end('<!doctype html><html><head><meta charset=utf-8></head><body><script type=module src="/entry.js"></script></body></html>'); }
};
for (const name of files) {
  const file = resolve(root, 'tests', name);
  const original = await readFile(file, 'utf8');
  const entry = original.replaceAll(/\btest\("/g, 'await test("').replaceAll('await await ', 'await ');
  const prefix = `globalThis.rows=[];globalThis.notes=[];globalThis.process={env:{},stdout:{write(s){globalThis.notes.push(s)}},stderr:{write(s){globalThis.notes.push(s)}}};globalThis.setImmediate ??= f=>setTimeout(f,0);globalThis.reportError ??= e=>globalThis.notes.push(String(e));\n`;
  const suffix = `\n await new Promise(r=>setTimeout(r,0));globalThis.done=true;`;
  const built = await build({
    stdin:{contents:prefix+entry+suffix,resolveDir:resolve(root,'tests'),sourcefile:name,loader:'ts'},
    bundle:true,platform:'browser',format:'esm',target:'es2022',write:false,
    plugins:[{name:'native-oracle',setup(b){
      b.onResolve({filter:/^(node:(assert\/strict|test|perf_hooks))$|\/(fake-document\.mts|test-events\.mjs)$/}, ({path}) =>
        ({path:path.includes('fake-document')?'fake-document':path.includes('test-events')?'test-events':path,namespace:'probe'}));
      b.onLoad({filter:/.*/, namespace:'probe'}, ({path})=>({contents:shims[path],loader:'js'}));
    }}],
  });
  const server = createServer((req,res)=>wire(req.url,built.outputFiles[0].contents,res));
  await new Promise((yes,no)=>{server.once('error',no);server.listen(0,'127.0.0.1',yes)});
  try {
    let outcome; await withChrome(async ({command,evaluate,until,events})=>{
      await command('Runtime.enable');
      events.set('Runtime.exceptionThrown',[]);
      await command('Page.navigate',{url:'http://127.0.0.1:'+server.address().port});
      try { await until('globalThis.done === true','native terminal',12000); }
      catch { outcome = {incomplete:true,rows:await evaluate('globalThis.rows??[]'),notes:await evaluate('globalThis.notes??[]'),exception:events.get('Runtime.exceptionThrown')}; return; }
      outcome = {rows:await evaluate('rows'),notes:await evaluate('notes')};
    });
    console.log(JSON.stringify({name,...outcome}));
    if (outcome.incomplete || !outcome.rows.length || outcome.rows.some(row => row[1] !== 'pass')) process.exitCode = 1;
  } finally { await new Promise(r=>server.close(r)); }
}
