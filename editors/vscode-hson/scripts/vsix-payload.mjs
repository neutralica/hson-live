import { readFile } from "node:fs/promises";
import { posix } from "node:path";
import JSZip from "jszip";
import yauzl from "yauzl";
import { assertInventory, GenerationError, sha256 } from "../../../scripts/build-generation.mjs";

const vsixManifest = "extension.vsixmanifest";
const containerFiles = ["[Content_Types].xml", vsixManifest];

export function payloadDirectories(paths) {
  const directories = new Set();
  for (const path of paths) {
    for (let dir = posix.dirname(path); dir !== "."; dir = posix.dirname(dir)) directories.add(dir);
  }
  return directories;
}

// Read the central directory before JSZip can merge duplicate names or
// normalize traversal components. Both readers must agree on file membership.
async function zipNames(bytes, directories) {
  return await new Promise((accept, reject) => {
    yauzl.fromBuffer(bytes, { lazyEntries: true, strictFileNames: true }, (error, zip) => {
      if (error) return reject(error);
      const files = new Set(), seen = new Set();
      zip.on("error", reject);
      zip.on("end", () => accept(files));
      zip.on("entry", entry => {
        const name = entry.fileName;
        const folded = name.normalize("NFC").toLowerCase();
        const mode = (entry.externalFileAttributes >>> 16) & 0o170000;
        const directory = name.endsWith("/");
        const regular = directory ? mode === 0 || mode === 0o040000 : mode === 0 || mode === 0o100000;
        if (!regular || seen.has(folded) || (directory ? name.slice(0, -1) : name).split("/")
          .some(segment => !segment || segment === "." || segment === "..") ||
          (directory && !directories.has(name.slice(0, -1)))) {
          zip.close();
          reject(new GenerationError("unexpected artifact member", name));
          return;
        }
        seen.add(folded);
        if (!directory) files.add(name);
        zip.readEntry();
      });
      zip.readEntry();
    });
  });
}

export async function readVerifiedVsix(vsixPath, plan) {
  const expected = Object.fromEntries([...plan].map(([path, { digest }]) => [`extension/${path}`, digest]));
  const allowed = [...containerFiles, ...Object.keys(expected)];
  let bytes, archive, zipFiles;
  try {
    bytes = await readFile(vsixPath);
    zipFiles = await zipNames(bytes, payloadDirectories(allowed));
    assertInventory(Object.fromEntries(allowed.map(path => [path, true])),
      Object.fromEntries([...zipFiles].map(path => [path, true])), "VSIX");
    archive = await JSZip.loadAsync(bytes, { checkCRC32: true });
  } catch (error) {
    if (error instanceof GenerationError) throw error;
    throw new GenerationError("artifact validation failure", `malformed or unreadable VSIX: ${vsixPath} (${error.message})`);
  }
  const hashes = {};
  let vsixManifestSha256;
  for (const [name, entry] of Object.entries(archive.files)) {
    if (entry.dir) continue;
    if (!zipFiles.delete(name) || entry.unsafeOriginalName !== name) {
      throw new GenerationError("unexpected artifact member", `VSIX/${name}`);
    }
    const content = await entry.async("nodebuffer");
    if (Object.hasOwn(expected, name)) hashes[name] = sha256(content);
    else if (content.length === 0) throw new GenerationError("incomplete generation", `empty VSIX metadata ${name}`);
    else if (name === vsixManifest) vsixManifestSha256 = sha256(content);
  }
  if (zipFiles.size) throw new GenerationError("unexpected artifact member", `inconsistent ZIP name: ${[...zipFiles][0]}`);
  assertInventory(expected, hashes, "VSIX");
  return {
    archive,
    manifest: JSON.parse(await archive.file("extension/package.json").async("string")),
    payloadHashes: Object.fromEntries(Object.entries(hashes).map(([path, hash]) => [path.slice("extension/".length), hash])),
    vsixManifestSha256,
    vsixSha256: sha256(bytes),
  };
}
