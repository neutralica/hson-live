import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join, normalize, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { COMPILER_REVISION } from "../../livemap/closed/canonical-profile.js";
import { admitRules, DOCUMENT_DEFINITION, INTERACTION_DEFINITION } from "../../livemap/closed/schema-rules.js";

export const hosted_digest = (bytes: string | Uint8Array): string => createHash("sha256").update(bytes).digest("hex");
export const is_hosted_digest = (value: unknown): value is string => typeof value === "string" && /^[a-f0-9]{64}$/u.test(value);
export function hosted_builtin_inventory() {
  return [
    [DOCUMENT_DEFINITION, admitRules(0, DOCUMENT_DEFINITION).rules],
    [INTERACTION_DEFINITION, admitRules(1, INTERACTION_DEFINITION).rules],
  ];
}

export type HostedReceiver = Readonly<{ bytes: Uint8Array<ArrayBuffer>; filename: string }>;
export type InstalledHostedGeneration = Readonly<{ id: string; ordinary: HostedReceiver; economical?: HostedReceiver }>;

export function hosted_runtime_digest(directory: URL): string {
  const root = normalize(join(fileURLToPath(directory), "."));
  const files: string[] = [];
  function visit(path: string): void {
    for (const entry of readdirSync(path, { withFileTypes: true })) {
      const resolved = join(path, entry.name);
      if (entry.isDirectory()) visit(resolved);
      else if (entry.isFile() && /\.(?:js|mjs)$/u.test(entry.name)
        && !(path === root && /^hosted-document(?:-ordinary|-closed)?\.js$/u.test(entry.name))) files.push(resolved);
    }
  }
  visit(root);
  return hosted_digest(JSON.stringify(files.sort().map(path =>
    [relative(root, path).split(sep).join("/"), hosted_digest(readFileSync(path))])));
}

export function load_installed_hosted_generation(): InstalledHostedGeneration {
  const entry = new URL(import.meta.resolve("hson-live/hosted-document/bootstrap"));
  const source = readFileSync(new URL("./hosted-document-generation.json", entry), "utf8");
  const manifest = JSON.parse(source);
  if (!is_hosted_digest(manifest?.ordinary)
    || (manifest.economical !== null && !is_hosted_digest(manifest.economical))) {
    throw new Error("Invalid installed hosted receiver digests.");
  }
  const expected = {
    format: 1, compiler: COMPILER_REVISION, runtime: hosted_runtime_digest(new URL("./", entry)),
    builtins: manifest.economical === null ? [] : hosted_builtin_inventory(),
    ordinary: manifest.ordinary, economical: manifest.economical,
  };
  if (source !== JSON.stringify(expected) + "\n") throw new Error("Invalid installed hosted receiver generation.");
  function receiver(name: string, digest: string): HostedReceiver {
    const bytes = readFileSync(new URL("./hosted-document-" + name + ".js", entry));
    if (hosted_digest(bytes) !== digest) throw new Error("Installed hosted receiver digest differs from its generation.");
    return Object.freeze({ bytes, filename: "bootstrap-" + digest + ".js" });
  }
  return Object.freeze({ id: hosted_digest(source), ordinary: receiver("ordinary", expected.ordinary),
    ...(expected.economical === null ? {} : { economical: receiver("closed", expected.economical) }) });
}
