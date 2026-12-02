// Recompile HybridActivationWindow from contracts/compile-input.json and
// verify the result against the committed artifact and manifest — fully
// offline except for the one-time solc download (npx caches solc@0.8.24
// under ~/.npm/_npx after the first run; no key, no chain, no secrets).
// Exits non-zero on ANY mismatch. Used by `make verify`.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const root = new URL("..", import.meta.url).pathname;
const input = readFileSync(`${root}contracts/compile-input.json`, "utf8");

// NOTE: solcjs calls process.exit() after writing its large standard-JSON
// output, which races the pipe drain and truncates the output when captured
// via execFileSync (observed: output cut at varying lengths, JSON.parse
// then fails). Redirecting to a file avoids the race entirely.
const tmp = mkdtempSync(join(tmpdir(), "solc-verify-"));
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
// solcjs prints a warning line before the JSON; strip everything before the first '{'.
const json = JSON.parse(raw.slice(raw.indexOf("{")));
if (json.errors) {
  for (const e of json.errors) {
    if (e.severity === "error") {
      console.error("solc error:", e.message);
      process.exit(1);
    }
  }
}
const c =
  json.contracts["contracts/HybridActivationWindow.sol"][
    "HybridActivationWindow"
  ];
const creation = "0x" + c.evm.bytecode.object;
const runtime = Buffer.from(c.evm.deployedBytecode.object, "hex");
const keccak = (await import("viem")).keccak256(runtime);
const sha = createHash("sha256").update(runtime).digest("hex");

let fail = 0;
const check = (name, ok, detail) => {
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? ` — ${detail}` : ""}`);
  if (!ok) fail = 1;
};

// 1. Creation bytecode must match the committed artifact.
const artifact = readFileSync(
  `${root}contracts/HybridActivationWindow.artifact.ts`,
  "utf8",
);
check(
  "creation bytecode == committed artifact",
  artifact.includes(c.evm.bytecode.object),
  `${c.evm.bytecode.object.length / 2} bytes`,
);

// 2. Runtime keccak256 + sha256 must match the committed manifest.
const manifest = readFileSync(`${root}artifacts/MANIFEST.sha256`, "utf8");
check(
  "runtime keccak256 == MANIFEST.sha256",
  manifest.includes(keccak),
  keccak,
);
check("runtime sha256 == MANIFEST.sha256", manifest.includes(sha), sha);
check("runtime length == 8537 bytes", runtime.length === 8537, `${runtime.length} bytes`);
check("abi entries == 46", c.abi.length === 46, `${c.abi.length}`);

process.exit(fail);
