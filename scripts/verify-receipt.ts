// Offline receipt re-verify — `npx tsx scripts/verify-receipt.ts`.
// Recomputes the sealed receipt from its payload and checks the live
// chain state, read-only. No key, no signing, no spend.
// Exits 0 only if every check passes; exits 1 otherwise.
//
// The receipt is the redeem-after-revoke run's sealed manifest
// (deployments/9800.json, redeemAfterRevoke): the payload
// "receipt: Ama fridge warranty 2026, Lagos", sealed on diana in
// blocks 11131165–11131177. The script recomputes ctHash +
// sealed commitment from the payload bytes and verifies the on-chain
// read-back: sealed settled, block spent 100 / revoked, both
// action_ids settled.
//
// Like `make probe`, this is NON-BLOCKING by design: diana is
// re-genesised without notice, so live state can vanish while the
// repo is still correct. A failed check means "re-check the chain",
// not "the submission is broken" — the offline `make verify` is
// the gate.
import { createPublicClient, http, stringToHex } from "viem";
import type { Hex } from "viem";
import { pathToFileURL } from "node:url";
import { hybridActivationWindowAbi } from "../contracts/HybridActivationWindow.artifact";
import { fusionCtHash, fusionSealedCommitment } from "./fusion.js";

const RPC = process.env.QORE_EVM_RPC_URL ?? "https://evm-testnet.qore.host";
const CONTRACT = "0xae1896384be019c697cdc4d5b1d5569c642a2e57" as const;
// RAR block 2, deployments/9800.json (redeemAfterRevoke.blockId).
const BLOCK_ID =
  "0x1d5001547e6d559a7d54046eb14237fc212fa7fdd5ef73f8193e57bbf67f4389" as const;
const SEALED_ID =
  "0x57fd4923f805edd9762145669ee916b293368f60c3cacb9af1fccae48fb0ab82" as const;
const ACTION_IDS = [
  "0x19a6d4432a10af833cfe31ecec19747c5afb4de2504ea70f7f7c0402afc6fc2e",
  "0xa37047802367884c18fb3d1811e7b737a2b59606a1feb3df1811cc24e4b618b8",
] as const;
const RECEIPT_PAYLOAD = "receipt: Ama fridge warranty 2026, Lagos";

/**
 * Pure recomputation of a sealed receipt from its payload bytes.
 * ctHash = keccak256(payload as UTF-8 bytes); sealedCommitment =
 * keccak256(blockId || ctHash) for the RAR block 2. No chain access.
 */
export function verifyReceipt(payload: string): {
  ctHash: Hex;
  sealedCommitment: Hex;
} {
  const ctHash = fusionCtHash(stringToHex(payload));
  const sealedCommitment = fusionSealedCommitment(BLOCK_ID, ctHash);
  return { ctHash, sealedCommitment };
}

const client = createPublicClient({ transport: http(RPC) });

/**
 * Live read-only checks, run only when this file is executed
 * directly (not when imported for its pure function — see the
 * guard at the bottom).
 */
async function main(): Promise<number> {
  let fail = 0;
  const check = (name: string, ok: boolean, detail = "") => {
    console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? ` — ${detail}` : ""}`);
    if (!ok) fail = 1;
  };

  // ---- Offline recomputation (no chain) ----
  const recomputed = verifyReceipt(RECEIPT_PAYLOAD);
  console.log(`receipt payload: ${RECEIPT_PAYLOAD}`);
  console.log(`recomputed ctHash: ${recomputed.ctHash}`);
  console.log(`recomputed sealed commitment: ${recomputed.sealedCommitment}`);

  // ---- Live read-only checks ----
  const chainId = await client.getChainId();
  check("chain id == 9800 (diana)", chainId === 9800, `got ${chainId}`);

  const sealed = await client.readContract({
    address: CONTRACT,
    abi: hybridActivationWindowAbi,
    functionName: "getSealed",
    args: [SEALED_ID],
  });
  check(
    "sealed manifest ctHash matches recomputed ctHash",
    sealed.ctHash.toLowerCase() === recomputed.ctHash.toLowerCase(),
    `on-chain ${sealed.ctHash}`,
  );
  check("sealed manifest settled", sealed.settled === true);

  const block = await client.readContract({
    address: CONTRACT,
    abi: hybridActivationWindowAbi,
    functionName: "getBlock",
    args: [BLOCK_ID],
  });
  check("block spent == 100", block.spent === 100n, `got ${block.spent}`);
  check("block revoked == true", block.revoked === true);

  for (const actionId of ACTION_IDS) {
    const settled = await client.readContract({
      address: CONTRACT,
      abi: hybridActivationWindowAbi,
      functionName: "isSettled",
      args: [actionId],
    });
    check(`action settled ${actionId.slice(0, 10)}…`, settled === true);
  }

  if (fail) {
    console.log(
      "\nSome checks failed. Diana may have re-genesised — re-check deployments/9800.json " +
        "against the live chain before concluding anything about the repo.",
    );
  }
  return fail;
}

// Run the live checks only when executed directly. Importing this
// file (e.g. from its test) must expose only the pure verifyReceipt
// function — no RPC calls, no process.exit.
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  process.exit(await main());
}
