import assert from "node:assert/strict";
import { recoveryReporterModes, verify_recovery_reporter } from "./locus-recovery-integrity-cases.mts";

const mode = recoveryReporterModes.find(candidate => candidate === process.argv[2]);
assert.ok(mode, "Expected a recovery reporter witness");
await verify_recovery_reporter(mode);
process.stdout.write(mode + "\n");
