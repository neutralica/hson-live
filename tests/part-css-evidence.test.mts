import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";
import ts from "typescript";
import { hsonLiveMap } from "../src/index.ts";
import { HsonSchema } from "../src/api/schema/hson-schema.ts";
import { static_part_inventory, collect_part_source_facts } from "../src/internal/hson-schema/part-source.ts";
import { static_source_candidates } from "../src/internal/hson-schema/source-candidates.ts";
import { static_part_reference_diagnostics } from "../src/internal/hson-schema/candidate-diagnostics.ts";
import { compile_portable_schema_definition } from "../src/internal/hson-schema/portable-definition.ts";
import { evaluate_static_schema_candidate } from "../src/internal/hson-schema/candidate-evaluation.ts";

await test("Part CSS evidence agrees with runtime and retains missing-member diagnostics", () => {
  const root = resolve(import.meta.dirname, "..");
  const directory = mkdtempSync(join(tmpdir(), "part-css-evidence-"));
  try {
    writeFileSync(join(directory, "package.json"), '{"type":"module"}');
    const variants = ["", ", css: undefined", ", css: { color: undefined }", ', css: { color: "blue" }',
      ' , css: { "--probe": Hson.document`<p/>` }'];
    const lines = ['import { Hson, hsonLiveMap } from "hson-live";', 'declare const opaque: any;'];
    for (const tag of ["p", "h1"]) for (const [index, css] of variants.entries()) {
      lines.push(`const ${tag}${index} = {page:{document:Hson.document\`<hson-part lib="bits" at="title"/>\`}, bits:{parts:{title:{kind:"document",document:Hson.document\`<${tag} hson:part/>\`${css}}}}};`);
    }
    for (const css of variants) lines.push(`hsonLiveMap.fromLibraries({page:{document:Hson.document\`<hson-part lib="bits" at="missing"/>\`},bits:{parts:{title:{kind:"document",document:Hson.document\`<p hson:part/>\`${css}}}}});`);
    lines.push('hsonLiveMap.fromLibraries({page:{document:Hson.document`<hson-part lib="bits" at="title"/>`},bits:{parts:{title:{kind:"document",document:Hson.document`<p hson:part/>`,css:undefined}}}});');
    lines.push('const opaqueParts = {bits:{parts:opaque}};');
    lines.push('const opaqueCss = {bits:{parts:{title:{kind:"document",document:"<p hson:part/>",css:opaque}}}};');
    lines.push('const invalidCss = {bits:{parts:{title:{kind:"document",document:"<p hson:part/>",css:{color:false}}}}};');
    lines.push('const nonCss = {bits:{parts:{title:{kind:"document",document:"<p hson:part/>",extra:undefined}}}};');
    lines.push('const invalidMember = {bits:{parts:{title:{kind:"document",document:"<p hson:part/>",css:undefined},bad:{kind:"document",document:"<p"}}}};');
    lines.push('function shadow(undefined: unknown) { const shadowed = {bits:{parts:{title:{kind:"document",document:"<p hson:part/>",css:undefined}}}}; return shadowed; }');
    const source = lines.join("\n");
    const file = join(directory, "input.ts");
    writeFileSync(file, source);
    const program = ts.createProgram([file], { strict: true, target: ts.ScriptTarget.ESNext, module: ts.ModuleKind.NodeNext,
      moduleResolution: ts.ModuleResolutionKind.NodeNext, skipLibCheck: true, noEmit: true, types: [], baseUrl: root,
      paths: { "hson-live": ["src/index.ts"] } });
    const checker = program.getTypeChecker();
    const inputs = new Map<string, ts.ObjectLiteralExpression>();
    const visit = (node: ts.Node): void => {
      if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer && ts.isObjectLiteralExpression(node.initializer)) inputs.set(node.name.text, node.initializer);
      ts.forEachChild(node, visit);
    };
    visit(program.getSourceFile(file)!);
    const definition = '<schema "hson:schema" type "document" tag "html" content <sequence [<tag "head">, <tag "body" content <sequence [<tag "h1">]>>]>>';
    const compiled = compile_portable_schema_definition(definition);
    assert.equal(compiled.ok, true);
    if (!compiled.ok) throw new Error("Schema compilation failed");
    const schema = HsonSchema.fromHson(definition);
    for (const tag of ["p", "h1"]) for (const [index, css] of variants.entries()) {
      const inventory = static_part_inventory(ts, checker, inputs.get(`${tag}${index}`)!, static_source_candidates(ts, checker, program));
      assert.deepEqual([...inventory.keys()], ["bits"]);
      const actual = evaluate_static_schema_candidate(compiled.value, { family: "document", source: '<hson-part lib="bits" at="title"/>' },
        { kind: "document-library", name: "page", parts: inventory });
      assert.equal(actual.kind, tag === "p" ? "invalid" : "valid", `${tag}: ${css}`);
      if (actual.kind === "invalid") assert.equal(actual.issue.code, "INVALID_LITERAL");
      const authoredCss = index === 0 ? {} : index === 1 ? { css: undefined } : index === 2 ? { css: { color: undefined } } : index === 3 ? { css: { color: "blue" } } : { css: { "--probe": "<p/>" } };
      const runtime = () => hsonLiveMap.fromLibraries({page:{document:'<hson-part lib="bits" at="title"/>',schema}, bits:{parts:{title:{kind:"document",document:`<${tag} hson:part/>`,...authoredCss}}}});
      if (tag === "p") assert.throws(runtime, (error: unknown) => typeof error === "object" && error !== null && "issues" in error && Array.isArray(error.issues) && error.issues[0]?.code === "INVALID_LITERAL");
      else assert.doesNotThrow(runtime);
    }
    for (const name of ["opaqueParts", "opaqueCss", "invalidCss", "nonCss", "invalidMember", "shadowed"]) {
      assert.equal(static_part_inventory(ts, checker, inputs.get(name)!, static_source_candidates(ts, checker, program)).size, 0, name);
    }
    const diagnostics = static_part_reference_diagnostics(collect_part_source_facts(ts, program));
    assert.deepEqual(diagnostics.map(issue => [issue.code, source.slice(issue.start, issue.end)]),
      Array.from({ length: variants.length }, () => ["HSON_PART_MEMBER_UNKNOWN", '"missing"']));
  } finally { rmSync(directory, { recursive: true, force: true }); }
});
