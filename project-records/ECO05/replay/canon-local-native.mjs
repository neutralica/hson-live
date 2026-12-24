import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import { createHash } from "node:crypto";
import { readFile, existsSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
const [arm, checkout] = process.argv.slice(2);
const root = resolve(checkout ?? arm);
const {withChrome} = await import(pathToFileURL(resolve(root,"scripts/pilot/chrome.mjs")));
const esbuild = createRequire(resolve(root,"editors/vscode-hson/package.json"))("esbuild");
const result = await esbuild.build({absWorkingDir:process.cwd(),
  entryPoints:["hson-canon/native-local.ts"],bundle:true,format:"esm",platform:"browser",target:"es2022",write:false,
  plugins:[{name:"public-canon-fixtures",setup(build) {
    build.onResolve({filter:/\.hson\?raw$/}, args => ({path:resolve(args.resolveDir,args.path.slice(0,-4)),namespace:"canon-recipes"}));
    build.onLoad({filter:/.*/,namespace:"canon-recipes"}, args => new Promise((done,fail)=>
      readFile(args.path,"utf8",(error,contents)=>error?fail(error):done({contents,loader:"text"}))));
    build.onResolve({filter:/^hson-live$/}, () => ({path:resolve(root,"dist/index.js")}));
  }}]});
const server = createServer((request,response) => {
  if (request.url === "/probe.js") {
    response.setHeader("Content-Type","text/javascript; charset=utf-8");
    response.end(result.outputFiles[0].contents);
  } else {
    response.setHeader("Content-Type","text/html; charset=utf-8");
    response.end('<!doctype html><html><head></head><body><div id="mount"></div><script type="module" src="/probe.js"></script></body></html>');
  }
});
server.listen(0,"127.0.0.1");
await once(server,"listening");
try {
  const rows=[];
  const chrome = await withChrome(async browser => {
    await browser.command("Page.enable");
    await browser.command("Page.navigate", {url:"http://127.0.0.1:" + server.address().port});
    await browser.until('typeof globalThis.canonLocal === "function"', "full Canon Document attached in Chrome");
    for (const episode of ["scalar","nested","unrelated","unchanged","rejected"]) {
      const sample = await browser.evaluate("canonLocal(" + JSON.stringify(episode) + ")");
      assert.equal(sample.accepted, episode!=="rejected", JSON.stringify(sample.error));
      assert.equal(sample.realized.status, "active");
      const digest = createHash("sha256").update(sample.content).digest("hex");
      delete sample.content;
      rows.push({...sample,digest});
    }
  });
  console.log(JSON.stringify({arm,count:383,profile:"direct-local-attachment",chrome:chrome.version,rows}));
} finally { server.close(); await once(server,"close"); }
