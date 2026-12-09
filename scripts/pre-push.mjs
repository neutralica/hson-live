import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import { checkExtended } from "./check-extended.mjs";
import { promotionEligibility } from "./certify.mjs";
import { git, identity, prepareCommit } from "./validation-certification.mjs";

function outgoingMain(input) {
  let main;
  for (const line of input.trim().split("\n").filter(Boolean)) {
    const parts = line.trim().split(/\s+/u);
    const [, local, remoteRef, remote] = parts;
    const objectId = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/u;
    if (parts.length !== 4 || !objectId.test(local) || !objectId.test(remote) || local.length !== remote.length) {
      throw Error("Invalid Git pre-push ref update: " + line);
    }
    if (remoteRef !== "refs/heads/main") continue;
    if (main || /^0+$/u.test(local)) throw Error("Expected one non-deletion update of remote main");
    main = local;
  }
  return main;
}

async function verifyMain(commit) {
  const root = git(process.cwd(), "rev-parse", "--show-toplevel");
  const candidate = identity(root, commit);
  if (candidate.commit !== commit) throw Error("Outgoing main object must be a commit");
  const temporary = mkdtempSync("/tmp/hson-push-");
  let interrupted;
  const onInterrupt = () => { interrupted = true; };
  process.on("SIGINT", onInterrupt);
  process.on("SIGTERM", onInterrupt);
  try {
    const checkout = resolve(temporary, "src");
    const checked = prepareCommit(root, commit, checkout);
    if (checked.tree !== candidate.tree) throw Error("Outgoing main tree changed before verification");
    const verify = () => {
      if (interrupted) throw Error("Outgoing main verification interrupted");
      checked.verify();
    };
    const requireOrdinary = async () => {
      if (!await promotionEligibility(commit, commit, { cwd: root })) {
        throw Error("Outgoing main commit lacks eligible ordinary certification: " + commit);
      }
    };
    await requireOrdinary();
    verify();
    if (!readFileSync(new URL("./check-extended.mjs", import.meta.url))
        .equals(readFileSync(resolve(checkout, "scripts/check-extended.mjs")))) {
      throw Error("Outgoing extended policy differs from the installed hook policy");
    }
    console.log("Checking outgoing main", commit, candidate.tree);
    if (await checkExtended(checkout, { temporary, offlineCache: process.env.HSON_PUSH_OFFLINE_CACHE,
      verify }) !== true) throw Error("Extended verification did not complete");
    verify();
    await requireOrdinary();
    verify();
  } finally {
    process.off("SIGINT", onInterrupt);
    process.off("SIGTERM", onInterrupt);
    rmSync(temporary, { recursive: true, force: true, maxRetries: 4 });
  }
  console.log("Outgoing main verified", commit);
}

try {
  const commit = outgoingMain(readFileSync(0, "utf8"));
  if (commit) await verifyMain(commit);
} catch (error) {
  console.error("Pre-push blocked:", error.message);
  process.exitCode = 1;
}
