import { execFileSync } from "node:child_process";

for (const command of ["generate", "check"]) {
  execFileSync(process.execPath, ["dist/hson-schema.mjs", command, "--project", "tests/pilot/tsconfig.json"], {
    stdio: "inherit", timeout: 60_000,
  });
}
