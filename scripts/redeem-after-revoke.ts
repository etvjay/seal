/**
 * redeem-after-revoke.ts — the council run 12 headline experiment, live
 * on diana (chain 9800), against the ALREADY-DEPLOYED
 * HybridActivationWindow contract. No redeploy, no new contract.
 *
 * ProofPass steal under test (council thought 0afe79516fa9): invert
 * expires_at into a no-expiry self-verifying receipt. The falsifiable
 * form of that claim is redeem-after-revoke: revoke, then redeem with
 * an already-settled sealedId, and assert NO new spend and NO trapped
 * principal.
 *
 * Treatments, on a fresh small block on the deployed contract:
 *   R1  create block (budget 1000 wei, threshold 100) + recipient
 *   R2  activate window (confirmer ML-DSA-87 signature, fresh-signed
 *       from the test mnemonic via derivePqcCanonical — same pattern
 *       as live-setup step 5; never fabricated, verified locally
 *       with pqcVerify first)
 *   R3  seal a receipt manifest (the 2040-receipt payload) + settle it
 *       (operator, 50 wei) — the settled payment
 *   R4  KEY revocation: rotateKey, then re-settle the same sealedId
 *       -> must revert SealedAlreadySettled (no new spend); fresh
 *       spend under the old epoch -> must revert EpochConsumed
 *   R5  re-proof opens a new window and spending resumes (reserve
 *       NOT trapped by key revocation)
 *   R6  MANDATE revocation: revokeMandate, then re-settle the same
 *       sealedId -> must revert SealedAlreadySettled; fresh spend ->
 *       must revert BlockRevoked; new activation -> BlockRevoked
 *   R7  read-back: spent == 100, both action_ids settled, sealed
 *       settled == true, revoked == true, merchant received 100 wei,
 *       contract balance == 900 wei
 *   R8  LIMIT (recorded, not passed): the 900 wei unspent reserve has
 *       NO reclaim path after revokeMandate — the contract has no
 *       withdraw/refund/reclaim function. The settled payment is safe,
 *       but the owner's unspent reserve IS trapped. "Funds never
 *       trapped" is FALSE for the owner after revokeMandate and must
 *       never be claimed. Key rotation (R4/R5) does NOT trap it.
 *
 * Amounts are wei-scale (budget 1000, spends 50+50), exactly like the
 * fusion spike — the block is a test vehicle, not a real reserve.
 *
 * FAIL CLOSED: exit non-zero unless every treatment behaves exactly as
 * specified. A treatment whose prerequisites are not met is BLOCKED
 * (exit 2), never counted as a pass.
 *
 * SAFETY: testnet only. Keys come from the environment / the test-only
 * .testnet-keys.json via the mnemonic in .env.fusion (never in chat,
 * never committed, never printed). Requires QORE_EVM_PRIVATE_KEY,
 * QORE_FUSION_MNEMONIC, QORE_FUSION_ADDRESS.
 *
 * Run: npx tsx --env-file=.env.fusion scripts/redeem-after-revoke.ts
 */
import { createEvmClient, readContract, writeContract } from "@qorechain/evm";
import { derivePqcCanonical, pqcSign, pqcVerify, toHex } from "@qorechain/sdk";
import { keccak256, stringToHex } from "viem";
import { mnemonicToAccount } from "viem/accounts";
import type { Address, Hex, WalletClient } from "viem";

import {
  hybridActivationWindowAbi,
} from "../contracts/HybridActivationWindow.artifact.js";
import {
  DIANA_CHAIN_ID,
  DIANA_EVM_RPC_URL,
  assertUsableKey,
  fusionActionId,
  fusionActivationDigest,
  fusionCtHash,
  fusionSealedCommitment,
} from "./fusion.js";

type Verdict = "PASS" | "FAIL" | "BLOCKED" | "LIMIT";

interface Treatment {
  id: string;
  name: string;
  verdict: Verdict;
  detail: string;
}

const results: Treatment[] = [];

function record(id: string, name: string, verdict: Verdict, detail: string): void {
  results.push({ id, name, verdict, detail });
  console.log(`[${verdict}] ${id} ${name}\n      ${detail}`);
}

function errorText(err: unknown): string {
  if (err instanceof Error) {
    const cause = err.cause instanceof Error ? ` | cause: ${err.cause.message}` : "";
    return `${err.message}${cause}`.slice(0, 600);
  }
  return String(err).slice(0, 600);
}

function env(name: string): string | undefined {
  const v = process.env[name];
  return v && v.length > 0 ? v : undefined;
}

function hexBytes(hex: string): Uint8Array {
  const h = hex.startsWith("0x") ? hex.slice(2) : hex;
  return new Uint8Array(Buffer.from(h, "hex"));
}

function blockIdFor(label: string): Hex {
  return keccak256(stringToHex(`RAR/BLOCK/${label}`));
}

/** Expect a simulateContract call to revert with the named error. */
async function expectRevert(
  client: Awaited<ReturnType<typeof createEvmClient>>,
  contract: Address,
  fn: string,
  args: unknown[],
  account: Address,
  errorName: string,
): Promise<boolean> {
  try {
    await client.publicClient.simulateContract({
      address: contract,
      abi: hybridActivationWindowAbi,
      functionName: fn,
      args: args as never,
      account,
    } as never);
    return false; // simulation succeeded — the guard did NOT enforce
  } catch (err) {
    return errorText(err).includes(errorName);
  }
}

async function main(): Promise<void> {
  console.log(`Redeem-after-revoke — diana ${DIANA_CHAIN_ID} — LIVE`);
  assertUsableKey(env("QORE_EVM_PRIVATE_KEY"), "QORE_EVM_PRIVATE_KEY");
  const mnemonic = env("QORE_FUSION_MNEMONIC");
  if (!mnemonic || mnemonic.trim().split(/\s+/).length < 12) {
    throw new Error("QORE_FUSION_MNEMONIC is missing or too short. Refusing to run.");
  }
  const contract = env("QORE_FUSION_ADDRESS") as Address | undefined;
  if (!contract || !/^0x[0-9a-fA-F]{40}$/.test(contract)) {
    throw new Error("QORE_FUSION_ADDRESS is missing or malformed. Refusing to run.");
  }

  const evmRpc = env("QORE_EVM_RPC_URL") ?? DIANA_EVM_RPC_URL;
  const client = await createEvmClient({ endpoints: { evmRpc } });
  const chainId = await client.getChainId();
  if (chainId !== DIANA_CHAIN_ID) {
    record("0", "chain id == 0x2648 (9800)", "FAIL", `got chain id ${chainId}`);
    process.exitCode = 1;
    return;
  }
  record("0", "chain id == 0x2648 (9800)", "PASS", `chain id ${chainId}; contract ${contract}`);

  const deployerKey = env("QORE_EVM_PRIVATE_KEY") as Hex;
  const { evmAccountFromPrivateKey } = await import("@qorechain/evm");
  const deployer = evmAccountFromPrivateKey(deployerKey);
  const deployerWallet = client.getWalletClient(deployer);
  const operator = mnemonicToAccount(mnemonic, { accountIndex: 2 });
  const confirmer = mnemonicToAccount(mnemonic, { accountIndex: 3 });
  const operatorWallet: WalletClient = client.getWalletClient(operator);
  console.log(`deployer (owner): ${deployer.address} | operator: ${operator.address} | confirmer: ${confirmer.address}`);

  const base = {
    address: contract,
    abi: hybridActivationWindowAbi,
    account: deployerWallet.account ?? null,
    chain: deployerWallet.chain,
  } as const;

  const merchant = "0x4444444444444444444444444444444444444444" as Address;
  const blockId = blockIdFor("2");
  const budget = 1000n;
  const threshold = 100n;
  const deadline = Math.floor(Date.now() / 1000) + 86_400;
  const policyHash = keccak256(stringToHex("RAR/POLICY/2"));
  const ct = stringToHex("receipt: Ama fridge warranty 2026, Lagos") as Hex;
  const ctHash = fusionCtHash(ct);
  const sealedId = keccak256(stringToHex("RAR/SEALED/2"));
  const sealedCommitment = fusionSealedCommitment(blockId, ctHash);

  const readBlock = async () =>
    (await readContract(client.publicClient, {
      address: contract,
      abi: hybridActivationWindowAbi,
      functionName: "getBlock",
      args: [blockId],
    })) as unknown as {
      spent: bigint;
      epochConsumed: bigint;
      windowEpoch: bigint;
      revoked: boolean;
    };
  const readEpoch = async (): Promise<number> => Number((await readBlock()).epochConsumed);

  // Confirmer ML-DSA keypair, derived from the test mnemonic exactly as
  // live-setup does. Signatures are produced here from the key, never
  // fabricated, and verified locally before use.
  const confirmerQor1 = "qor1cdka6uu4meawvp244cuxqpuq06p9dhwe8z5t66";
  const confirmerPqc = derivePqcCanonical(confirmerQor1, mnemonic);
  const signActivation = (epoch: number, nonce: number): { digest: Hex; sig: Hex } => {
    const digest = fusionActivationDigest(DIANA_CHAIN_ID, contract, blockId, epoch, nonce);
    const sig = pqcSign(confirmerPqc.secretKey, hexBytes(digest));
    const ok = pqcVerify(confirmerPqc.publicKey, hexBytes(digest), sig);
    if (!ok) throw new Error(`local pqcVerify failed for epoch ${epoch} nonce ${nonce} — refusing to proceed`);
    return { digest, sig: toHex(sig) as Hex };
  };

  const merchantBefore = await client.publicClient.getBalance({ address: merchant });

  // ---- R1: create the block + recipient + seal the receipt manifest. ----
  try {
    const createHash = await writeContract(deployerWallet, {
      ...base,
      functionName: "createBlock",
      args: [blockId, operator.address, budget, threshold, BigInt(deadline), policyHash],
      value: budget,
    } as never);
    await client.publicClient.waitForTransactionReceipt({ hash: createHash });
    const addHash = await writeContract(deployerWallet, {
      ...base,
      functionName: "addRecipient",
      args: [blockId, merchant, 400n],
    });
    await client.publicClient.waitForTransactionReceipt({ hash: addHash });
    const sealHash = await writeContract(deployerWallet, {
      ...base,
      functionName: "sealManifest",
      args: [sealedId, blockId, ctHash],
    });
    await client.publicClient.waitForTransactionReceipt({ hash: sealHash });
    record(
      "R1",
      "create block (budget 1000) + recipient + seal receipt manifest",
      "PASS",
      `block ${blockId.slice(0, 18)}…; sealed ${sealedId.slice(0, 18)}… (commitment ${sealedCommitment.slice(0, 18)}…); create tx ${createHash}`,
    );
  } catch (err) {
    record("R1", "create block + recipient + seal receipt manifest", "FAIL", errorText(err));
    process.exitCode = 1;
    return;
  }

  // ---- R2: activate the window (epoch 1, nonce 0). ----
  const epoch1 = (await readEpoch()) + 1;
  const { sig: sig1 } = signActivation(epoch1, 0);
  const pubkey = toHex(confirmerPqc.publicKey) as Hex;
  try {
    const actHash = await writeContract(deployerWallet, {
      ...base,
      functionName: "activateWindow",
      args: [blockId, confirmer.address, pubkey, sig1, 3600n, 0n],
    });
    await client.publicClient.waitForTransactionReceipt({ hash: actHash });
    record("R2", "activate window (epoch 1)", "PASS", `activation tx ${actHash}`);
  } catch (err) {
    record("R2", "activate window (epoch 1)", "FAIL", errorText(err));
    process.exitCode = 1;
    return;
  }

  // ---- R3: settle the sealed receipt (operator, 50 wei). ----
  const actionId1 = fusionActionId(DIANA_CHAIN_ID, contract, blockId, operator.address, epoch1, 0);
  try {
    const settleHash = await writeContract(operatorWallet, {
      address: contract,
      abi: hybridActivationWindowAbi,
      functionName: "settleSealed",
      args: [sealedId, actionId1, merchant, 50n, BigInt(epoch1), 0n],
      account: operatorWallet.account ?? null,
      chain: operatorWallet.chain,
    });
    await client.publicClient.waitForTransactionReceipt({ hash: settleHash });
    record("R3", "settle sealed receipt (50 wei)", "PASS", `settle tx ${settleHash}; action_id ${actionId1.slice(0, 18)}…`);
  } catch (err) {
    record("R3", "settle sealed receipt (50 wei)", "FAIL", errorText(err));
    process.exitCode = 1;
    return;
  }

  // ---- R4: KEY revocation — rotate, then redeem with the settled sealedId. ----
  const rotHash = await writeContract(deployerWallet, { ...base, functionName: "rotateKey", args: [blockId] });
  await client.publicClient.waitForTransactionReceipt({ hash: rotHash });
  const actionIdR = fusionActionId(DIANA_CHAIN_ID, contract, blockId, operator.address, epoch1 + 1, 1);
  const r4a = await expectRevert(client, contract, "settleSealed", [sealedId, actionIdR, merchant, 50n, BigInt(epoch1 + 1), 1n], operator.address, "SealedAlreadySettled");
  // Fresh spend under the OLD epoch: epoch (1) != epochConsumed (2)
  // after rotation, so it must revert EpochConsumed. (A spend under
  // the NEW epoch would revert WindowNotOpen instead — no live window
  // — which is a different, weaker claim; the old-epoch spend is the
  // falsification that rotation kills granted authority.)
  const actionIdOld = fusionActionId(DIANA_CHAIN_ID, contract, blockId, operator.address, epoch1, 1);
  const r4b = await expectRevert(client, contract, "spend", [actionIdOld, blockId, merchant, 50n, BigInt(epoch1), 1n], operator.address, "EpochConsumed");
  if (r4a && r4b) {
    record("R4", "after key rotation: redeem with settled sealedId reverts, old-epoch spend reverts", "PASS", `rotate tx ${rotHash}; re-settle -> SealedAlreadySettled; fresh spend -> EpochConsumed; no new spend`);
  } else {
    record("R4", "after key rotation: redeem with settled sealedId reverts, old-epoch spend reverts", "FAIL", `re-settle SealedAlreadySettled=${r4a}, old-epoch EpochConsumed=${r4b}`);
    process.exitCode = 1;
    return;
  }

  // ---- R5: re-proof restores spending (reserve NOT trapped by rotation). ----
  const epoch3 = (await readEpoch()) + 1;
  const { sig: sig3 } = signActivation(epoch3, 1);
  const actionId3 = fusionActionId(DIANA_CHAIN_ID, contract, blockId, operator.address, epoch3, 1);
  try {
    const actHash2 = await writeContract(deployerWallet, {
      ...base,
      functionName: "activateWindow",
      args: [blockId, confirmer.address, pubkey, sig3, 3600n, 1n],
    });
    await client.publicClient.waitForTransactionReceipt({ hash: actHash2 });
    const spendHash = await writeContract(operatorWallet, {
      address: contract,
      abi: hybridActivationWindowAbi,
      functionName: "spend",
      args: [actionId3, blockId, merchant, 50n, BigInt(epoch3), 1n],
      account: operatorWallet.account ?? null,
      chain: operatorWallet.chain,
    });
    await client.publicClient.waitForTransactionReceipt({ hash: spendHash });
    record("R5", "re-proof after rotation: spending resumes (reserve NOT trapped)", "PASS", `re-proof activation tx ${actHash2}; spend tx ${spendHash}; action_id ${actionId3.slice(0, 18)}…`);
  } catch (err) {
    record("R5", "re-proof after rotation: spending resumes (reserve NOT trapped)", "FAIL", errorText(err));
    process.exitCode = 1;
    return;
  }

  // ---- R6: MANDATE revocation — revoke, then redeem with the settled sealedId. ----
  const revHash = await writeContract(deployerWallet, { ...base, functionName: "revokeMandate", args: [blockId] });
  await client.publicClient.waitForTransactionReceipt({ hash: revHash });
  const actionIdR2 = fusionActionId(DIANA_CHAIN_ID, contract, blockId, operator.address, epoch3, 2);
  const r6a = await expectRevert(client, contract, "settleSealed", [sealedId, actionIdR2, merchant, 50n, BigInt(epoch3), 2n], operator.address, "SealedAlreadySettled");
  const r6b = await expectRevert(client, contract, "spend", [actionIdR2, blockId, merchant, 50n, BigInt(epoch3), 2n], operator.address, "BlockRevoked");
  const r6c = await expectRevert(client, contract, "activateWindow", [blockId, confirmer.address, pubkey, sig3, 3600n, 2n], deployer.address, "BlockRevoked");
  if (r6a && r6b && r6c) {
    record("R6", "after mandate revocation: redeem reverts, spend reverts, activation reverts", "PASS", `revoke tx ${revHash}; re-settle -> SealedAlreadySettled; spend -> BlockRevoked; activate -> BlockRevoked`);
  } else {
    record("R6", "after mandate revocation: redeem reverts, spend reverts, activation reverts", "FAIL", `re-settle=${r6a}, spend=${r6b}, activate=${r6c}`);
    process.exitCode = 1;
    return;
  }

  // ---- R7: read-back. ----
  const after = await readBlock();
  const sealed = (await readContract(client.publicClient, {
    address: contract,
    abi: hybridActivationWindowAbi,
    functionName: "getSealed",
    args: [sealedId],
  })) as unknown as { settled: boolean };
  const settled1 = (await readContract(client.publicClient, {
    address: contract,
    abi: hybridActivationWindowAbi,
    functionName: "isSettled",
    args: [actionId1],
  })) as boolean;
  const settled3 = (await readContract(client.publicClient, {
    address: contract,
    abi: hybridActivationWindowAbi,
    functionName: "isSettled",
    args: [actionId3],
  })) as boolean;
  const merchantAfter = await client.publicClient.getBalance({ address: merchant });
  const contractBalance = await client.publicClient.getBalance({ address: contract });
  const readbackOk =
    after.spent === 100n &&
    after.revoked === true &&
    sealed.settled === true &&
    settled1 === true &&
    settled3 === true &&
    merchantAfter - merchantBefore === 100n;
  if (readbackOk) {
    record(
      "R7",
      "read-back: spent 100, revoked, sealed settled, merchant +100 wei",
      "PASS",
      `spent=${after.spent} epochConsumed=${after.epochConsumed} windowEpoch=${after.windowEpoch} revoked=${after.revoked}; sealed.settled=${sealed.settled}; merchant delta=${merchantAfter - merchantBefore} wei`,
    );
  } else {
    record(
      "R7",
      "read-back: spent 100, revoked, sealed settled, merchant +100 wei",
      "FAIL",
      `spent=${after.spent} revoked=${after.revoked} sealed.settled=${sealed.settled} settled1=${settled1} settled3=${settled3} merchantDelta=${merchantAfter - merchantBefore}`,
    );
    process.exitCode = 1;
    return;
  }

  // ---- R8: LIMIT — the unspent reserve after revokeMandate. ----
  // The contract balance below is the TOTAL across every block ever
  // created on this contract (fusion block 900 wei unspent + aborted
  // RAR block 1 950 wei + this block 900 wei = 2750 wei). This
  // block's unspent share is budget 1000 - spent 100 = 900 wei. The
  // ABI has no withdraw/refund/reclaim function, so after
  // revokeMandate that reserve is unreachable. The settled payment is
  // safe (R7), but "funds never trapped" is FALSE for the owner's
  // unspent reserve after mandate revocation. Recorded as LIMIT.
  const abiNames = new Set(
    hybridActivationWindowAbi.filter((e) => "name" in e && typeof e.name === "string").map((e) => (e as { name: string }).name),
  );
  const hasReclaim = ["withdraw", "refund", "reclaim", "ownerWithdraw", "closeBlock"].some((n) => abiNames.has(n));
  record(
    "R8",
    "LIMIT: unspent reserve after revokeMandate has no reclaim path",
    "LIMIT",
    `contract balance ${contractBalance} wei total across all blocks on this contract (this block's unspent share: budget 1000 - spent 100 = 900 wei); ABI reclaim function present=${hasReclaim}. Settled payment safe (R7); owner's unspent reserve is trapped. Do not claim "funds never trapped".`,
  );

  console.log(`\nREDEEM-AFTER-REVOKE: ${results.filter((r) => r.verdict === "PASS").length} PASS, ${results.filter((r) => r.verdict === "FAIL").length} FAIL, ${results.filter((r) => r.verdict === "BLOCKED").length} BLOCKED, ${results.filter((r) => r.verdict === "LIMIT").length} LIMIT (documented)`);
  if (results.some((r) => r.verdict === "FAIL")) process.exitCode = 1;
}

main().catch((err: unknown) => {
  console.error("\nREDEEM-AFTER-REVOKE FAILED:", err instanceof Error ? err.message : String(err));
  if (err instanceof Error && err.cause) console.error("cause:", err.cause);
  process.exitCode = 1;
});
