import { spawnSync } from "node:child_process";
import { lstatSync, mkdirSync, readFileSync, readlinkSync, rmdirSync, unlinkSync, writeFileSync } from "node:fs";
import { hostname } from "node:os";
import { join } from "node:path";

export class OperationLockError extends Error {
  constructor(code, detail) {
    super(`[${code}] ${detail}`);
    this.code = code;
  }
}

function bootSession() {
  try {
    if (process.platform === "linux") {
      const boot = readFileSync("/proc/sys/kernel/random/boot_id", "utf8").trim();
      const namespace = readlinkSync("/proc/self/ns/pid");
      if (boot && namespace) return `${boot}/${namespace}`;
    }
    if (process.platform === "darwin") {
      const result = spawnSync("/usr/sbin/sysctl", ["-n", "kern.bootsessionuuid"], { encoding: "utf8", timeout: 2000 });
      if (result.status === 0) return result.stdout.trim();
    }
  } catch { /* This host cannot attest the boot session. */ }
}

function processIdentity(pid) {
  const result = spawnSync("/bin/ps", ["-p", String(pid), "-o", "pgid=,lstart="], {
    encoding: "utf8", timeout: 2000, env: { ...process.env, LC_ALL: "C", TZ: "UTC" },
  });
  const match = result.status === 0 && /^(\d+)\s+(\S.*)$/.exec(result.stdout.trim());
  if (match) return { group: Number(match[1]), started: match[2] };
}

function describeLock(active, ownerPath, purpose) {
  const uncertain = reason => new OperationLockError("uncertain lock ownership",
    `${purpose} cannot use ${active}: ${reason}. Keep the marker until ownership and writers are resolved.`);
  let owner;
  try {
    if (!lstatSync(active).isDirectory() || !lstatSync(ownerPath).isFile()) return uncertain("unexpected marker type");
    owner = JSON.parse(readFileSync(ownerPath, "utf8"));
  } catch (error) {
    return uncertain(`owner record unavailable (${error.code ?? "invalid JSON"}); the marker may be initializing`);
  }
  if (owner?.format !== 1 || !Number.isSafeInteger(owner.pid) || owner.pid <= 0 ||
      typeof owner.operation !== "string" || typeof owner.started !== "string" || !owner.boot) {
    return uncertain("legacy, incomplete or invalid owner record");
  }
  const label = `${owner.operation}, PID ${owner.pid}, started ${owner.started} UTC`;
  if (owner.host !== hostname() || owner.boot !== bootSession()) {
    return uncertain(`${label} belongs to a different or unverifiable host boot`);
  }
  const abandoned = reason => new OperationLockError("abandoned lock owner",
    `${label} at ${active}: ${reason}. Verify that the full invocation and its writers stopped before recovery.`);
  try { process.kill(owner.pid, 0); }
  catch (error) {
    return error.code === "ESRCH" ? abandoned("owner has exited") : uncertain(`${label}: ${error.code ?? error.message}`);
  }
  const identity = processIdentity(owner.pid);
  if (!identity) return uncertain(`${label}: process start identity could not be verified`);
  if (identity.started !== owner.started || identity.group !== owner.group) return uncertain(`${label}: PID or group identity changed`);
  return new OperationLockError("lock contention", `${purpose} is blocked by active ownership at ${active} (${label}). Retry after it exits.`);
}

// The mkdir is the exclusion boundary. The record is for inspection only.
// An interrupted acquisition, invalidation or release fails closed.
export async function withOperationLock(active, operation, action, { before } = {}) {
  const ownerPath = join(active, "owner.json");
  try { mkdirSync(active, { mode: 0o700 }); }
  catch (error) {
    if (error.code !== "EEXIST") throw error;
    throw describeLock(active, ownerPath, operation);
  }
  const marker = lstatSync(active, { bigint: true });
  const owner = JSON.stringify({
    format: 1, operation, pid: process.pid, host: hostname(), boot: bootSession(), ...processIdentity(process.pid),
  }) + "\n";
  writeFileSync(ownerPath, owner, { flag: "wx", mode: 0o600 });
  // A failed invalidation leaves the marker in place.
  before?.();
  try { return await action(); }
  finally {
    try {
      const current = lstatSync(active, { bigint: true });
      if (marker.dev !== current.dev || marker.ino !== current.ino || !current.isDirectory() ||
          !lstatSync(ownerPath).isFile() || readFileSync(ownerPath, "utf8") !== owner) {
        throw Error("marker or owner record changed");
      }
      unlinkSync(ownerPath);
      rmdirSync(active);
    } catch (error) {
      throw new OperationLockError("lock cleanup incomplete", `${operation} at ${active}: ${error.message}`);
    }
  }
}
