import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import "../hson-p14-m8a/prepare-witnesses.mjs";

const file = "project-records/hson-p14-m7c/deployments.mjs";
const source = readFileSync(file, "utf8");
const build = '  const built = await build_hosted_bootstrap("closed", expected);';
assert.equal(source.split(build).length, 2);
writeFileSync(file, source.replace(build, `  const offers = process.argv[2] === "generated"
    ? await (await import("../../scripts/closed-schema-images.mjs")).offersFromDefinitions(
      "project-records/hson-p14-m8a/definitions.mjs", { forImages: true })
    : undefined;
  const built = await build_hosted_bootstrap("closed", expected, offers);
  if (offers !== undefined) {
    const [output] = Object.values(built.metafile.outputs);
    const paths = Object.entries(output.inputs).filter(([, input]) => input.bytesInOutput > 0).map(([path]) => path);
    assert(paths.some(path => path.endsWith("evaluate.js?deployed-schema")));
    assert(!paths.some(path => /(?:schema-terms|canonical-schema\\/verify)\\.js$/.test(path)));
  }`));

const qualification = "project-records/hson-p14-m7/qualification.mjs";
const receiver = 'import { openCanonical } from "../../src/api/livemap/closed/canonical-receiver.js";';
const checks = readFileSync(qualification, "utf8");
assert.equal(checks.split(receiver).length, 2);
writeFileSync(qualification, checks.replace(receiver, `import { build } from "esbuild";
import { closedSchemaImageProfile, offersFromDefinitions } from "../../scripts/closed-schema-images.mjs";
const offers = await offersFromDefinitions("project-records/hson-p14-m8a/definitions.mjs", { forImages: true });
const pinsForImages = offers.map(({ document, pin }) => ({ document, ...pin }));
const checked = await build({
  stdin: { contents: 'export { openCanonical } from "./dist/api/livemap/closed/canonical-receiver.js";', resolveDir: process.cwd() },
  bundle: true, format: "esm", write: false,
  plugins: [closedSchemaImageProfile(pinsForImages, offers)],
});
const { openCanonical } = await import("data:text/javascript;base64," + Buffer.from(checked.outputFiles[0].contents).toString("base64"));`));
