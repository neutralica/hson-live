import { build } from "esbuild";
import { readFile } from "node:fs/promises";
import { basename } from "node:path";

function ordinary_hosted_profile() {
  // Specialize the lexical selectors before esbuild links the modules.
  // Standalone ESM, the public browser profile and editor consumers keep false.
  const selector = "const ordinaryHostedBuild = false;";
  const files = new Set(["livemap.core.js", "hson-schema.js", "ssr-bootstrap.js"]);
  const selected = new Set();
  return {
    name: "ordinary-hosted-profile",
    setup(builder) {
      builder.onLoad({ filter: /\/(?:livemap\.core|hson-schema|ssr-bootstrap)\.js$/ }, async ({ path }) => {
        const contents = await readFile(path, "utf8");
        if (contents.split(selector).length !== 2) throw new Error(`Missing or repeated ordinary hosted selector in ${path}.`);
        selected.add(basename(path));
        const specialized = contents.replace(selector, "").replace(/\bordinaryHostedBuild\b/g, "true");
        return { contents: specialized, loader: "js" };
      });
      builder.onEnd(result => {
        if (result.errors.length === 0 && [...files].some(file => !selected.has(file))) {
          throw new Error("The ordinary hosted build did not specialize all receiving selectors.");
        }
      });
    },
  };
}

/** Build a self-contained matched hosted Document module. */
export async function build_hosted_bootstrap(profile = "public") {
  const ordinary = profile === "ordinary";
  const asset = await build({ bundle: true, format: "esm", platform: "browser", target: "es2022",
    plugins: ordinary ? [ordinary_hosted_profile()] : [],
    minify: true, write: false, metafile: true, legalComments: "none",
    entryPoints: [ordinary ? "dist/api/continuation/hosted-bootstrap.ordinary.js" : "dist/api/continuation/hosted-bootstrap.js"],
    outfile: ordinary ? "dist/hosted-document-ordinary.js" : "dist/hosted-document.js" });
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
    && /livemap\.document\.(?:composition|authoring)\.js$/.test(path))) {
    throw new Error("Document composition entered the hosted receiving asset.");
  }
  if (Object.entries(output.inputs).some(([path, input]) => input.bytesInOutput > 0
    && /\/api\/mirror\//.test(path))) {
    throw new Error("Projected Document realization entered the hosted receiving asset.");
  }
  if (ordinary && Object.entries(output.inputs).some(([path, input]) => input.bytesInOutput > 0
    && /\/(?:livetree\/livetree|livetree\/lifecycle\/document-bound-edits|echo\/echo\.governed|livemap\/livemap\.collection-command)\.js$/.test(path))) {
    throw new Error("An editable public facade entered the ordinary hosted receiving asset.");
  }
  if (ordinary && Object.entries(output.inputs).some(([path, input]) => input.bytesInOutput > 0
    && /\/(?:schema\/hson-schema|livemap\/livemap\.queries)\.js$/.test(path))) {
    throw new Error("Nominal Schema or maintained Query authoring entered the ordinary hosted receiving asset.");
  }
  return asset;
}
