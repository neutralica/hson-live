import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

export const THIRD_PARTY_NOTICE_PATH = "dist/THIRD-PARTY-NOTICES.txt";

const materials = [
  {
    name: "typescript",
    root: "node_modules/typescript",
    files: ["LICENSE.txt", "ThirdPartyNoticeText.txt"],
    description: "Compiler code in the extension and TypeScript server plugin, and copied standard library declarations.",
  },
  {
    name: "vscode-textmate",
    root: "node_modules/vscode-textmate",
    files: ["LICENSE.md"],
    description: "TextMate library code in the extension.",
  },
  {
    name: "vscode-oniguruma",
    root: "node_modules/vscode-oniguruma",
    files: ["LICENSE.txt", "NOTICES.txt"],
    description: "Oniguruma JavaScript bindings and the copied Oniguruma WASM binary.",
  },
  {
    name: "@federicocarboni/saxe",
    root: "../../node_modules/@federicocarboni/saxe",
    files: ["LICENSE"],
    description: "SAX parser code in the extension.",
  },
  {
    name: "dompurify",
    root: "../../node_modules/dompurify",
    files: ["LICENSE"],
    description: "DOMPurify code in the extension. Copyright (c) Cure53 and other contributors. Distributed under the Apache License 2.0 option.",
  },
];

export const noticeSourcePaths = materials.flatMap(({ root, files }) =>
  ["package.json", ...files].map(file => `${root}/${file}`));

const coveredPackages = new Set(materials.map(({ name }) => name));

export function uncoveredBundlePackages(sources) {
  const uncovered = new Set();
  for (const source of sources) {
    const segments = source.split(/(?:^|\/)node_modules\//);
    if (segments.length === 1) continue;
    const [scopeOrName, scopedName] = segments.at(-1).split("/");
    const name = scopeOrName.startsWith("@") ? `${scopeOrName}/${scopedName}` : scopeOrName;
    if (!coveredPackages.has(name)) uncovered.add(name);
  }
  return [...uncovered].sort();
}

export async function readThirdPartyNotices(extensionRoot, readText = path => readFile(path, "utf8")) {
  const sections = [
    "HSON for VS Code — Third-party notices",
    "HSON transforms the JavaScript listed below by bundling it for the extension. The source maps include upstream source material. TypeScript standard library declarations and the Oniguruma WASM file are copied unchanged.",
  ];
  for (const { name, root, files, description } of materials) {
    const installed = resolve(extensionRoot, root);
    const manifest = JSON.parse(await readText(resolve(installed, "package.json")));
    if (manifest.name !== name || typeof manifest.version !== "string") {
      throw new Error(`Cannot identify the installed notice source for ${name}`);
    }
    sections.push(`${name} ${manifest.version}\n${description}`);
    for (const file of files) {
      const content = await readText(resolve(installed, file));
      if (!content.trim()) throw new Error(`Upstream notice is empty: ${name}/${file}`);
      sections.push(`--- ${name}/${file} ---\n${content}`);
    }
  }
  return `${sections.join("\n\n")}\n`;
}
