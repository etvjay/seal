// Regenerate artifacts/MANIFEST.sha256 from a fresh solc compile and compare
// it with the committed file. Exits 1 on drift (do not hand-edit the manifest:
// fix the source or the compile input, recompile, and commit the new manifest
// deliberately). Used by `make manifest` and `make verify`.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const root = new URL("..", import.meta.url).pathname;
const input = readFileSync(`${root}contracts/compile-input.json`, "utf8");

// NOTE: solcjs calls process.exit() after writing its large standard-JSON
// output, which races the pipe drain and truncates the output when captured
// via execFileSync. Redirecting to a file avoids the race entirely.
const tmp = mkdtempSync(join(tmpdir(), "solc-manifest-"));
const outFile = join(tmp, "out.json");
const errFile = join(tmp, "err.txt");
let raw;
try {
  execFileSync(
    "sh",
    [
      "-c",
      `npx --yes solc@0.8.24 --standard-json < contracts/compile-input.json > ${outFile} 2> ${errFile}`,
    ],
    { cwd: root, encoding: "utf8" },
  );
  raw = readFileSync(outFile, "utf8");
} catch (e) {
  console.error("solc run failed:", e.message);
  try {
    console.error(readFileSync(errFile, "utf8"));
  } catch {}
  process.exit(1);
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
const json = JSON.parse(raw.slice(raw.indexOf("{")));
const c =
  json.contracts["contracts/HybridActivationWindow.sol"][
    "HybridActivationWindow"
  ];
const runtime = Buffer.from(c.evm.deployedBytecode.object, "hex");
const keccak = (await import("viem")).keccak256(runtime);
const sha = createHash("sha256").update(runtime).digest("hex");

const committed = readFileSync(`${root}artifacts/MANIFEST.sha256`, "utf8");
const ok = committed.includes(keccak) && committed.includes(sha);
console.log(`fresh runtime: ${runtime.length} bytes`);
console.log(`keccak256 ${keccak}`);
console.log(`sha256    ${sha}`);
if (ok) {
  console.log("PASS manifest matches committed MANIFEST.sha256 (no drift)");
  process.exit(0);
} else {
  console.error(
    "FAIL manifest drift: fresh compile does not match committed MANIFEST.sha256. " +
      "Do not hand-edit the manifest — fix the source/compile input and regenerate it deliberately.",
  );
  process.exit(1);
}
