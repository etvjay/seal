// Read-only live probes against diana testnet — `make probe`.
// No key, no signing, no spend. NON-BLOCKING by design: diana is
// re-genesised without notice, so live state can vanish while the repo
// is still correct. A failed probe means "re-check the chain", not
// "the submission is broken" — the offline `make verify` is the gate.
// Exits 0 only if every check passes; exits 1 otherwise.
import { createPublicClient, http, keccak256 } from "viem";
import { readFileSync } from "node:fs";
import { hybridActivationWindowAbi } from "../contracts/HybridActivationWindow.artifact";

const RPC = process.env.QORE_EVM_RPC_URL ?? "https://evm-testnet.qore.host";
const CONTRACT = "0xae1896384be019c697cdc4d5b1d5569c642a2e57" as const;
const BLOCK_ID =
  "0xf068f04f413e5825be438b82b552bb3cfe04f595b97b182e79dd02e8ccb92781" as const;
const SEALED_ID =
  "0x1f114f5959f4906e3feb02901d188ed46c223d9c617302f51077bcfb47c60bb7" as const;
const ACTION_IDS = [
  "0x0092c4d1a9659f1823dbe138fcffa8a0cf5e34ad3bdbf8ede5b7a62c4b5a094d",
  "0xe4119f252b6d235d8591a35a0d56473e90257239c88fb31803f2d9c850686c35",
] as const;
const DEPLOYER = "0x837C7970F04E62b35021350a1C11f2782b7390bc" as const;

const client = createPublicClient({ transport: http(RPC) });
let fail = 0;
const check = (name: string, ok: boolean, detail = "") => {
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? ` — ${detail}` : ""}`);
  if (!ok) fail = 1;
};

const chainId = await client.getChainId();
check("chain id == 9800 (diana)", chainId === 9800, `got ${chainId}`);

const code = await client.getCode({ address: CONTRACT });
const manifest = readFileSync(
  new URL("../artifacts/MANIFEST.sha256", import.meta.url),
  "utf8",
);
check(
  "runtime code present on chain",
  !!code && code !== "0x",
  code ? `${(code.length - 2) / 2} bytes` : "empty",
);
if (code && code !== "0x") {
  check(
    "keccak256(code) == MANIFEST.sha256",
    manifest.includes(keccak256(code)),
    keccak256(code),
  );
}

const block = await client.readContract({
  address: CONTRACT,
  abi: hybridActivationWindowAbi,
  functionName: "getBlock",
  args: [BLOCK_ID],
});
check("block budget == 1000", block.budget === 1000n, `got ${block.budget}`);
check("block spent == 100", block.spent === 100n, `got ${block.spent}`);
check(
  "epochConsumed == 3",
  block.epochConsumed === 3n,
  `got ${block.epochConsumed}`,
);
check(
  "windowEpoch == 3",
  block.windowEpoch === 3n,
  `got ${block.windowEpoch}`,
);

const sealed = await client.readContract({
  address: CONTRACT,
  abi: hybridActivationWindowAbi,
  functionName: "getSealed",
  args: [SEALED_ID],
});
check("sealed manifest exists", sealed.exists, `ctHash ${sealed.ctHash}`);

for (const actionId of ACTION_IDS) {
  const settled = await client.readContract({
    address: CONTRACT,
    abi: hybridActivationWindowAbi,
    functionName: "isSettled",
    args: [actionId],
  });
  check(`action settled ${actionId.slice(0, 10)}…`, settled === true);
}

const probe = await client.readContract({
  address: CONTRACT,
  abi: hybridActivationWindowAbi,
  functionName: "probeKeyStatus",
  args: [DEPLOYER],
});
check(
  "deployer pqcKeyStatus registered && possessionProven",
  probe[0] && probe[2] && probe[3],
  `ok=${probe[0]} len=${probe[1]} registered=${probe[2]} possessionProven=${probe[3]}`,
);

if (fail) {
  console.log(
    "\nSome probes failed. Diana may have re-genesised — re-check deployments/9800.json " +
      "against the live chain before concluding anything about the repo.",
  );
}
process.exit(fail);
