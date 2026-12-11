import { hmac_sha256_sync } from "../core/sha256-sync.js";

/** Process-local proof of issuance with no per-credential retirement records. */
export function make_session_credential_issuer() {
  let serial = 0;
  let issuer: Uint8Array | undefined;
  return Object.freeze({
    issue(scope: string): string {
      if (serial === Number.MAX_SAFE_INTEGER) throw new Error("Locus session credential space exhausted.");
      issuer ??= globalThis.crypto.getRandomValues(new Uint8Array(32));
      const id = (++serial).toString(36);
      return id + "." + hmac_sha256_sync(issuer, JSON.stringify([id, scope]));
    },
    issued(credential: string, scope: string): boolean {
      if (issuer === undefined || !/^([0-9a-z]{1,11})\.[a-f0-9]{64}$/u.test(credential)) return false;
      const separator = credential.indexOf(".");
      const id = credential.slice(0, separator);
      const value = parseInt(id, 36);
      if (value < 1 || value > serial || value.toString(36) !== id) return false;
      const mac = hmac_sha256_sync(issuer, JSON.stringify([id, scope]));
      let difference = 0;
      for (let index = 0; index < mac.length; index++) {
        difference |= mac.charCodeAt(index) ^ credential.charCodeAt(separator + index + 1);
      }
      return difference === 0;
    },
  });
}
