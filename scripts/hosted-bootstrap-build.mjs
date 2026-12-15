import { build } from "esbuild";
import { readFile } from "node:fs/promises";
import { basename } from "node:path";

function hosted_receiver_profile(ordinary) {
  // Specialize the lexical selectors before esbuild links the modules.
  // The public receiver keeps its full transport but omits server-side iterator planning.
  const selector = "const ordinaryHostedBuild = false;";
  const ordinaryFiles = new Set(["livemap.core.js", "hson-schema.js", "ssr-bootstrap.js", "receiving-document-attachment.js", "authored-events.js"]);
  const files = ordinary ? ordinaryFiles : new Set(["livemap.core.js"]);
  const selected = new Set();
  return {
    name: "hosted-receiver-profile",
    setup(builder) {
      builder.onLoad({ filter: /\/(?:livemap\.core|hson-schema|ssr-bootstrap|receiving-document-attachment|authored-events)\.js$/ }, async ({ path }) => {
        const name = basename(path);
        if (!files.has(name)) return;
        let specialized = await readFile(path, "utf8");
        if (ordinary) {
          if (specialized.split(selector).length !== 2) throw new Error(`Missing or repeated ordinary hosted selector in ${path}.`);
          specialized = specialized.replace(selector, "").replace(/\bordinaryHostedBuild\b/g, "true");
        }
        if (name === "livemap.core.js") {
          const authority = "const hostedReceiverBuild = false;";
          if (specialized.split(authority).length !== 2) throw new Error(`Missing or repeated hosted receiver selector in ${path}.`);
          specialized = specialized.replace(authority, "").replace(/\bhostedReceiverBuild\b/g, "true");
        }
        selected.add(name);
        return { contents: specialized, loader: "js" };
      });
      builder.onEnd(result => {
        if (result.errors.length === 0 && [...files].some(file => !selected.has(file))) {
          throw new Error("The hosted build did not specialize all receiving selectors.");
        }
      });
    },
  };
}

function closed_hosted_profile() {
  // Exact wire Data uses the same carrier. Only the private receiving asset
  // omits its source-facing conversion module.
  return {
    name: "closed-hosted-profile",
    setup(builder) {
      builder.onLoad({ filter: /\/api\/data\/hson-data-hson\.js$/ }, () => ({
        contents: `
          function sourceUnavailable() { throw new TypeError("Hson source conversion requires the authoring entry."); }
          export { sourceUnavailable as admit_hson_data_source, sourceUnavailable as hson_data_value_to_hson };
        `,
        loader: "js",
      }));
    },
  };
}

/** Build a self-contained matched hosted Document module. */
export async function build_hosted_bootstrap(profile = "public") {
  const ordinary = profile === "ordinary";
  const closed = profile === "closed";
  const plugins = closed ? [closed_hosted_profile()] : [hosted_receiver_profile(ordinary)];
  if (closed) {
    const { closedSchemaImageProfile } = await import("./closed-schema-images.mjs");
    plugins.push(closedSchemaImageProfile());
  }
  const asset = await build({ bundle: true, format: "esm", platform: "browser", target: "es2022",
    plugins,
    minify: true, write: false, metafile: true, legalComments: "none",
    entryPoints: [closed ? "dist/api/continuation/closed/browser-canonical.js"
      : ordinary ? "dist/api/continuation/hosted-bootstrap.ordinary.js" : "dist/api/continuation/hosted-bootstrap.js"],
    outfile: closed ? "dist/hosted-document-closed.js" : ordinary ? "dist/hosted-document-ordinary.js" : "dist/hosted-document.js" });
  const [output] = Object.values(asset.metafile.outputs);
  if (asset.outputFiles.length !== 1 || output.imports.length || Object.values(asset.metafile.outputs).length !== 1) {
    throw new Error("Hosted bootstrap must be a self-contained browser module.");
  }
  if (Object.keys(asset.metafile.inputs).some(path => /(?:node:|api\/livehost\/node|node_modules\/ws\/)/.test(path))) {
    throw new Error("Server dependencies entered the hosted browser asset.");
  }
  // This file is independently served without its npm package's notice files.
  for (const [path, input] of Object.entries(output.inputs)) {
    if (input.bytesInOutput > 0 && (!path.startsWith("dist/") || path.includes("/node_modules/"))) {
      throw new Error(`Review redistribution notices before including ${path} in the hosted browser asset.`);
    }
  }
  if (Object.entries(output.inputs).some(([path, input]) => input.bytesInOutput > 0
    && /livemap\.document\.(?:composition|authoring|iterator)\.js$/.test(path))) {
    throw new Error("Document composition entered the hosted receiving asset.");
  }
  if (Object.entries(output.inputs).some(([path, input]) => input.bytesInOutput > 0
    && /\/api\/mirror\//.test(path))) {
    throw new Error("Projected Document realization entered the hosted receiving asset.");
  }
  if ((ordinary || closed) && Object.entries(output.inputs).some(([path, input]) => input.bytesInOutput > 0
    && /\/(?:livetree\/livetree|livetree\/lifecycle\/document-bound-edits|echo\/echo\.governed|livemap\/livemap\.collection-command)\.js$/.test(path))) {
    throw new Error("An editable public facade entered the ordinary hosted receiving asset.");
  }
  if ((ordinary || closed) && Object.entries(output.inputs).some(([path, input]) => input.bytesInOutput > 0
    && /\/(?:schema\/hson-schema|livemap\/livemap\.queries)\.js$/.test(path))) {
    throw new Error("Nominal Schema or maintained Query authoring entered the ordinary hosted receiving asset.");
  }
  if ((ordinary || closed) && Object.entries(output.inputs).some(([path, input]) => input.bytesInOutput > 0
    && /\/internal\/authored-event-selectors\.js$/.test(path))) {
    throw new Error("Event source vocabulary entered a private receiving asset.");
  }
  if (closed && Object.entries(output.inputs).some(([path, input]) => input.bytesInOutput > 0
    && /\/(?:tokenize-hson|assemble-hson-tokens)\.js$/.test(path))) {
    throw new Error("Source parsing entered the closed receiving asset.");
  }
  if (closed && Object.entries(output.inputs).some(([path, input]) => input.bytesInOutput > 0
    && /\/(?:schema-terms|canonical-schema\/verify)\.js$/.test(path))) {
    throw new Error("Generic Schema program qualification entered the deployment image asset.");
  }
  return asset;
}
