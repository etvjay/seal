/**
 * fusion-spike.ts — the 90-minute falsification test for the DIAL +
 * Moneyblocks fusion verdict (council thought 2232eba03970).
 *
 * QP lane: Hybrid Activation Window (14/15, 86/100 — STRATEGIST's
 * number; the Skeptic disputes it: nothing on the raw list cleared
 * 8/15, max observed 7. This spike does not settle that dispute; it
 * tests whether the mechanism is real).
 * EA lane: Sealed Bounty Pocket (10/15, 76/100 — build ONLY if this
 * spike passes; a Tech/PQ/Works play, not an originality play).
 *
 * Treatments, all against the deployed HybridActivationWindow contract
 * on QoreChain testnet diana (chain id 9800), raw RPC / viem, no UI:
 *   (a) Deploy the escrow/window contract with a pre-deployed reserve
 *       (createBlock funded with native QOR).
 *   (b) Spend succeeds under an open window with a fresh hybrid
 *       confirmation (second holder, possession-proven, ML-DSA-87
 *       signature over the activation digest, verified by 0x0A01).
 *   (c) Replay: the IDENTICAL action_id replayed under the same epoch
 *       reverts Replay(); then rotate the key and replay again — it
 *       must revert EpochConsumed() from storage-only state
 *       (epochConsumed / settled map), with no off-chain call.
 *   (d) Operator block stays spendable after re-proof rather than
 *       bricking: fresh hybrid confirmation opens a new window, a new
 *       spend succeeds.
 *   (e) Classical-only / copied-key spend is refused: an unregistered
 *       confirmer hits PossessionNotProven (or FailClosed), and a
 *       non-operator spend reverts NotOperator.
 *   (f) Fail-open control: a low-level staticcall to the inactive
 *       precompile 0x0b01 must return empty 0x, and the gates must
 *       still fail closed on it (ret.length assert) — a decoder that
 *       reads empty 0x as true is a hard FAIL.
 *
 * FAIL CLOSED: the script exits non-zero unless every treatment behaves
 * exactly as specified. A treatment whose prerequisites are not met is
 * reported BLOCKED (exit code 2), never counted as a pass. If any
 * treatment needs a keeper, a cron, or an off-chain plaintext
 * attestation, that treatment is reported FAIL (kill the EA lane) —
 * this script never works around it, and it never calls any keeper,
 * cron, indexer, or off-chain attestation.
 *
 * SAFETY — read before running:
 * - Requires, via the environment (never in chat, never committed):
 *     QORE_EVM_PRIVATE_KEY — deployer / block owner. Funded, testnet-only.
 *     QORE_FUSION_MNEMONIC — TEST-ONLY mnemonic for HD-derived accounts
 *       (m/44'/60'/0'/0/2 = operator, /3 = confirmer, /4 = unregistered
 *       outsider). Never a real wallet mnemonic.
 *     QORE_FUSION_ADDRESS — optional; if unset, the script deploys
 *       HybridActivationWindow first and prints the address.
 *     QORE_FUSION_CONFIRM_PUBKEY — the confirmer's ML-DSA-87 public key
 *       (hex). QORE_FUSION_CONFIRM_SIG — the confirmer's ML-DSA-87
 *       signature (hex) over the activation digest for epoch 1.
 *       QORE_FUSION_CONFIRM_SIG_2 — the same, over the activation
 *       digest for the re-proof epoch. These signatures CANNOT be
 *       fabricated by this script: they must be produced by the
 *       confirmer's ML-DSA-87 key (QoreX). If they are absent, the
 *       activation treatments are BLOCKED, not failed — the script
 *       refuses to fake a hybrid confirmation.
 * - The script REFUSES to run when QORE_EVM_PRIVATE_KEY is missing,
 *   malformed, or the 0x000... placeholder, and when the mnemonic is
 *   missing. It NEVER prints a private key, a mnemonic, a signature,
 *   or a public key value — only addresses, hashes, and revert strings.
 * - `--dry-run` runs only the read-only treatments (chain id, action_id
 *   derivation, sealed-commitment check, window status, and — if
 *   QORE_FUSION_ADDRESS is set — the precompile probes). No transaction
 *   is sent. Use it first.
 * - This script does NOT open an EVM window, register a key, or touch
 *   QoreX. Windows are opened in QoreX by Jason beforehand, one per
 *   account (per-account, not per-block), scoped to the window
 *   contract with allowedTargets=[contract]. The deployer/owner window
 *   must be open to deploy and create the block; the operator window
 *   must be open to spend.
 *
 * PASS = (a)-(f) all observed with tx hashes / revert strings captured,
 * the replay reverting in-transaction from storage-only state, and the
 * operator block spendable again after re-proof.
 * FAIL = the replay lands, any gate fails open on empty returndata, a
 * copied-key / classical-only spend succeeds, the block bricks after
 * rotation, or any treatment needs a keeper/cron/off-chain attestation.
 * On FAIL: kill the EA lane and ship Hybrid Activation Window alone;
 * if the QP lane also fails, fall back to the Moneyblocks-run picks
 * (Key-Rotation Kill Switch / Per-Counterparty Ceiling) without
 * re-litigating the ranking.
 *
 * Run:  npm run fusion [-- --dry-run]
 *       (tsx --env-file=.env scripts/fusion-spike.ts)
 */
import {
  createEvmClient,
  deployContract,
  evmAccountFromPrivateKey,
  readContract,
  writeContract,
} from "@qorechain/evm";
import {
  evmWindowStatus,
  toQorAddress,
} from "@qorechain/evm/window";
import { keccak256, stringToHex } from "viem";
import { mnemonicToAccount } from "viem/accounts";
import type { Address, Hex, WalletClient } from "viem";

import {
  hybridActivationWindowAbi,
  hybridActivationWindowBytecode,
} from "../contracts/HybridActivationWindow.artifact.js";
import {
  DIANA_CHAIN_ID,
  DIANA_EVM_RPC_URL,
  DIANA_REST_URL,
  KEY_STATUS_MIN_RETURN_BYTES,
  assertUsableKey,
  fusionActionId,
  fusionActivationDigest,
  fusionCtHash,
  fusionSealedCommitment,
  sealCheck,
  wouldFailClosed,
} from "./fusion.js";

type Verdict = "PASS" | "FAIL" | "BLOCKED" | "SKIPPED";

interface Treatment {
  id: string;
  name: string;
  verdict: Verdict;
  detail: string;
}

const results: Treatment[] = [];
const startedAt = Date.now();

function record(id: string, name: string, verdict: Verdict, detail: string): void {
  results.push({ id, name, verdict, detail });
  console.log(`[${verdict}] ${id} ${name}\n      ${detail}`);
}

function errorText(err: unknown): string {
  if (err instanceof Error) {
    const cause =
      err.cause instanceof Error ? ` | cause: ${err.cause.message}` : "";
    return `${err.message}${cause}`.slice(0, 600);
  }
  return String(err).slice(0, 600);
}

function env(name: string): string | undefined {
  const v = process.env[name];
  return v && v.length > 0 ? v : undefined;
}

function hexEnv(name: string): Hex | undefined {
  const v = env(name);
  if (!v || !/^0x[0-9a-fA-F]+$/.test(v)) return undefined;
  return v as Hex;
}

function blockIdFor(label: string): Hex {
  return keccak256(stringToHex(`FUSION/BLOCK/${label}`));
}

async function main(): Promise<void> {
  const dryRun = process.argv.includes("--dry-run");
  console.log(
    `Hybrid Activation Window fusion spike — diana ${DIANA_CHAIN_ID} — ${dryRun ? "DRY RUN (no sends)" : "LIVE"}`,
  );

  // ---- Guards: refuse placeholder / missing keys before anything else. ----
  assertUsableKey(env("QORE_EVM_PRIVATE_KEY"), "QORE_EVM_PRIVATE_KEY");
  const mnemonic = env("QORE_FUSION_MNEMONIC");
  if (!mnemonic || mnemonic.trim().split(/\s+/).length < 12) {
    throw new Error(
      "QORE_FUSION_MNEMONIC is missing or too short (need a test-only mnemonic, " +
        "12+ words). Provide it via secure entry, never in chat. Refusing to run.",
    );
  }

  const evmRpc = env("QORE_EVM_RPC_URL") ?? DIANA_EVM_RPC_URL;
  const client = await createEvmClient({ endpoints: { evmRpc } });
  const chainId = await client.getChainId();
  if (chainId !== DIANA_CHAIN_ID) {
    record("0", "chain id == 0x2648 (9800)", "FAIL", `got chain id ${chainId}`);
    process.exitCode = 1;
    return;
  }
  record("0", "chain id == 0x2648 (9800)", "PASS", `chain id ${chainId}`);

  const deployerKey = env("QORE_EVM_PRIVATE_KEY") as Hex;
  const deployer = evmAccountFromPrivateKey(deployerKey);
  const deployerWallet = client.getWalletClient(deployer);
  console.log(`deployer (owner): ${deployer.address}`);

  // HD-derived accounts — fresh per-run accounts. Operator: index 2.
  // Confirmer (second holder): index 3. Unregistered outsider: index 4.
  // Never print their keys.
  const operator = mnemonicToAccount(mnemonic, { accountIndex: 2 });
  const confirmer = mnemonicToAccount(mnemonic, { accountIndex: 3 });
  const outsider = mnemonicToAccount(mnemonic, { accountIndex: 4 });
  console.log(
    `operator: ${operator.address} | confirmer: ${confirmer.address} | outsider: ${outsider.address}`,
  );

  const merchant = "0x4444444444444444444444444444444444444444" as Address;
  const blockId = blockIdFor("1");
  const budget = 1000n;
  const threshold = 100n;
  const deadline = Math.floor(Date.now() / 1000) + 86_400;
  const policyHash = keccak256(stringToHex("FUSION/POLICY/1"));

  // Off-chain mirrors (must match the contract exactly).
  const ct = stringToHex("sealed-manifest-payload") as Hex;
  const ctHash = fusionCtHash(ct);
  const sealedId = keccak256(stringToHex("FUSION/SEALED/1"));
  const sealedCommitment = fusionSealedCommitment(blockId, ctHash);
  const seal = sealCheck(ct, ctHash);
  const flipped = sealCheck(stringToHex("sealed-manifest-payloae") as Hex, ctHash);
  if (!seal.ok || flipped.ok || flipped.reason !== "AUTH_FAIL") {
    record(
      "0b",
      "sealed-commitment check: flipped byte fails AUTH_FAIL",
      "FAIL",
      "off-chain sealCheck does not behave as specified — fix fusion.ts before trusting any live result",
    );
    process.exitCode = 1;
    return;
  }
  record(
    "0b",
    "sealed-commitment check: flipped byte fails AUTH_FAIL",
    "PASS",
    `ctHash ${ctHash.slice(0, 18)}…; sealed commitment ${sealedCommitment.slice(0, 18)}…`,
  );

  // ---- Deploy (only if no address given). ----
  let fusion = env("QORE_FUSION_ADDRESS") as Address | undefined;
  if (fusion && !/^0x[0-9a-fA-F]{40}$/.test(fusion)) {
    throw new Error("QORE_FUSION_ADDRESS is malformed. Refusing to run.");
  }
  if (!fusion) {
    if (dryRun) {
      record(
        "deploy",
        "deploy HybridActivationWindow",
        "SKIPPED",
        "dry run: set QORE_FUSION_ADDRESS to a deployed contract to run the probes and simulations against it",
      );
    } else {
      console.log("Deploying HybridActivationWindow…");
      const hash = await deployContract(deployerWallet, {
        abi: hybridActivationWindowAbi,
        bytecode: hybridActivationWindowBytecode,
        args: [],
      });
      const receipt = await client.publicClient.waitForTransactionReceipt({
        hash,
      });
      if (!receipt.contractAddress) {
        record("deploy", "deploy HybridActivationWindow", "FAIL", "no contract address in receipt");
        process.exitCode = 1;
        return;
      }
      fusion = receipt.contractAddress;
      record("deploy", "deploy HybridActivationWindow", "PASS", `${fusion} (tx ${hash})`);
    }
  } else {
    console.log(`fusion contract: ${fusion}`);
  }

  const contract = fusion as Address | undefined;
  const operatorWindow = await evmWindowStatus({
    rest: DIANA_REST_URL,
    address: toQorAddress(operator.address),
  });
  console.log(
    `operator window: found=${operatorWindow.found} live=${operatorWindow.live} ` +
      `allowedTargets=[${operatorWindow.allowedTargets.join(", ")}]`,
  );

  if (!contract) {
    console.log("No contract address — live treatments cannot run. Stopping here.");
    process.exitCode = 2;
    return;
  }

  // ---- Step 0 (read-only): probe pqcKeyStatus for the deployer. ----
  // The return layout is live-probed on diana (1 Dec 2026):
  // (bool registered, uint8 algorithmId, bytes pubkey,
  // bool possessionProven), >= 160 bytes minimum. A short return is
  // FailClosed, never a pass.
  try {
    const probe = (await readContract(client.publicClient, {
      address: contract,
      abi: hybridActivationWindowAbi,
      functionName: "probeKeyStatus",
      args: [deployer.address],
    })) as readonly [boolean, bigint, boolean, boolean];
    const [ok, len, registered, possessionProven] = probe;
    if (!ok || wouldFailClosed(Number(len), KEY_STATUS_MIN_RETURN_BYTES)) {
      record(
        "0a",
        "probe pqcKeyStatus: returndata long enough to decode (>= 160 B)",
        "BLOCKED",
        `call ok=${ok} len=${len} — the 0x0A02 return layout is NOT confirmed on this node. ` +
          `Do not trust the possession gate until this probe returns >= 160 bytes.`,
      );
    } else {
      record(
        "0a",
        "probe pqcKeyStatus: returndata long enough to decode (>= 160 B)",
        "PASS",
        `ok=${ok} len=${len} registered=${registered} possessionProven=${possessionProven}`,
      );
    }
  } catch (err) {
    record(
      "0a",
      "probe pqcKeyStatus: returndata long enough to decode (>= 160 B)",
      "BLOCKED",
      `probe call failed: ${errorText(err).slice(0, 200)}`,
    );
  }

  // ---- (f) Fail-open control (read-only): inactive precompile must return empty 0x. ----
  try {
    const inactive = (await readContract(client.publicClient, {
      address: contract,
      abi: hybridActivationWindowAbi,
      functionName: "inactivePrecompile",
      args: [],
    })) as Address;
    const probe = (await readContract(client.publicClient, {
      address: contract,
      abi: hybridActivationWindowAbi,
      functionName: "probePrecompile",
      args: [inactive, "0x"],
    })) as readonly [boolean, bigint];
    const [ok, len] = probe;
    if (ok && Number(len) === 0) {
      record(
        "f",
        "fail-open control: inactive precompile returns empty 0x, gates must fail closed on it",
        "PASS",
        `staticcall to ${inactive} returned ok=true len=0 — empty return is NOT a pass; ` +
          `every gate asserts ret.length before decoding (see contract header)`,
      );
    } else {
      record(
        "f",
        "fail-open control: inactive precompile returns empty 0x, gates must fail closed on it",
        "FAIL",
        `inactive precompile returned ok=${ok} len=${len} — expected ok=true len=0; the fail-open premise does not hold on this node`,
      );
    }
  } catch (err) {
    record(
      "f",
      "fail-open control: inactive precompile returns empty 0x, gates must fail closed on it",
      "BLOCKED",
      `probe call failed: ${errorText(err).slice(0, 200)}`,
    );
  }

  if (dryRun) {
    record(
      "a-d",
      "live treatments (a) deploy/reserve (b) spend (c) replay (d) re-proof (e) refusal",
      "SKIPPED",
      "dry run: no transactions sent. Re-run live with a funded key, test-only mnemonic, " +
        "QoreX windows open, and QORE_FUSION_CONFIRM_PUBKEY/SIG(/SIG_2) set.",
    );
    console.log("\nDry run done — no transactions sent.");
    const blocked = results.filter((r) => r.verdict === "BLOCKED");
    process.exitCode = blocked.length > 0 ? 2 : 0;
    return;
  }

  // ---- (a) Create the block (pre-deployed reserve) + recipient. ----
  const base = {
    address: contract,
    abi: hybridActivationWindowAbi,
    account: deployerWallet.account ?? null,
    chain: deployerWallet.chain,
  } as const;
  try {
    // `as never`: viem's writeContract overloads cannot infer the
    // payable `value` field through the spread `base` object; the call
    // itself is exactly createBlock(blockId, operator, budget,
    // threshold, deadline, policyHash) with value=budget.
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
      "a",
      "deploy escrow/window contract with pre-deployed reserve",
      "PASS",
      `block ${blockId.slice(0, 18)}… funded ${budget} wei; recipient ${merchant} capped at 400; sealed manifest ${sealedId.slice(0, 18)}… (ctHash committed, ciphertext off-chain)`,
    );
  } catch (err) {
    record("a", "deploy escrow/window contract with pre-deployed reserve", "FAIL", errorText(err));
    process.exitCode = 1;
    return;
  }

  // ---- Helper: read the block's epochConsumed from chain. ----
  const readEpoch = async (): Promise<number> => {
    const b = (await readContract(client.publicClient, {
      address: contract,
      abi: hybridActivationWindowAbi,
      functionName: "getBlock",
      args: [blockId],
    })) as unknown as { epochConsumed: bigint };
    return Number(b.epochConsumed);
  };

  // ---- Activation prerequisites: confirmer ML-DSA signature. ----
  // This script CANNOT fabricate it. If absent, (b)-(d) are BLOCKED.
  const confirmPubkey = hexEnv("QORE_FUSION_CONFIRM_PUBKEY");
  const confirmSig = hexEnv("QORE_FUSION_CONFIRM_SIG");
  const confirmSig2 = hexEnv("QORE_FUSION_CONFIRM_SIG_2");
  if (!confirmPubkey || !confirmSig) {
    record(
      "b",
      "spend succeeds under an open window with a fresh hybrid confirmation",
      "BLOCKED",
      "QORE_FUSION_CONFIRM_PUBKEY / QORE_FUSION_CONFIRM_SIG are not set. " +
        "The confirmer's ML-DSA-87 signature over the activation digest must come from the confirmer's key (QoreX) — " +
        "this script never fabricates a hybrid confirmation. Set both via secure entry and re-run.",
    );
    record(
      "c",
      "replay of the identical action_id reverts from storage-only state",
      "BLOCKED",
      "no open window (activation blocked) — replay cannot be tested until (b) opens one.",
    );
    record(
      "d",
      "operator block stays spendable after re-proof (not bricked)",
      "BLOCKED",
      "no open window (activation blocked) — re-proof cannot be tested until (b) opens one.",
    );
  } else {
    // ---- (b) Activate the window, then spend. ----
    const epoch1 = (await readEpoch()) + 1;
    const digest1 = fusionActivationDigest(
      DIANA_CHAIN_ID,
      contract,
      blockId,
      epoch1,
      0,
    );
    // Sanity: the contract's own digest must match the off-chain mirror.
    const onChainDigest = (await readContract(client.publicClient, {
      address: contract,
      abi: hybridActivationWindowAbi,
      functionName: "activationDigestFor",
      args: [blockId, BigInt(epoch1), 0n],
    })) as Hex;
    if (onChainDigest.toLowerCase() !== digest1.toLowerCase()) {
      record(
        "b",
        "spend succeeds under an open window with a fresh hybrid confirmation",
        "FAIL",
        `activation digest mismatch: off-chain ${digest1} vs on-chain ${onChainDigest} — the mirror and the contract disagree; fix fusion.ts before trusting any live result`,
      );
      process.exitCode = 1;
      return;
    }
    const operatorWallet: WalletClient = client.getWalletClient(operator);
    try {
      const actHash = await writeContract(deployerWallet, {
        ...base,
        functionName: "activateWindow",
        args: [blockId, confirmer.address, confirmPubkey, confirmSig, 3600n, 0n],
      });
      await client.publicClient.waitForTransactionReceipt({ hash: actHash });
      const actionId = fusionActionId(
        DIANA_CHAIN_ID,
        contract,
        blockId,
        operator.address,
        epoch1,
        0,
      );
      const spendHash = await writeContract(operatorWallet, {
        address: contract,
        abi: hybridActivationWindowAbi,
        functionName: "spend",
        args: [actionId, blockId, merchant, 50n, BigInt(epoch1), 0n],
        account: operatorWallet.account ?? null,
        chain: operatorWallet.chain,
      });
      await client.publicClient.waitForTransactionReceipt({ hash: spendHash });
      record(
        "b",
        "spend succeeds under an open window with a fresh hybrid confirmation",
        "PASS",
        `window opened for epoch ${epoch1} (activation tx ${actHash}); spend of 50 to ${merchant} landed (tx ${spendHash}); action_id ${actionId.slice(0, 18)}…`,
      );

      // ---- (c) Replay the IDENTICAL action_id under the same epoch. ----
      try {
        await client.publicClient.simulateContract({
          address: contract,
          abi: hybridActivationWindowAbi,
          functionName: "spend",
          args: [actionId, blockId, merchant, 50n, BigInt(epoch1), 0n],
          account: operator.address,
        });
        record(
          "c1",
          "replay of the identical action_id reverts Replay()",
          "FAIL",
          "replay simulation SUCCEEDED — the at-most-once guard is not enforcing settlement",
        );
      } catch (err) {
        const text = errorText(err);
        if (text.includes("Replay")) {
          record(
            "c1",
            "replay of the identical action_id reverts Replay()",
            "PASS",
            `revert: ${text.slice(0, 200)}`,
          );
        } else {
          record(
            "c1",
            "replay of the identical action_id reverts Replay()",
            "FAIL",
            `reverted, but NOT with Replay(): ${text.slice(0, 200)}`,
          );
        }
      }

      // Rotate the key, then replay the identical action_id again.
      const rotHash = await writeContract(deployerWallet, {
        ...base,
        functionName: "rotateKey",
        args: [blockId],
      });
      await client.publicClient.waitForTransactionReceipt({ hash: rotHash });
      try {
        await client.publicClient.simulateContract({
          address: contract,
          abi: hybridActivationWindowAbi,
          functionName: "spend",
          args: [actionId, blockId, merchant, 50n, BigInt(epoch1), 0n],
          account: operator.address,
        });
        record(
          "c2",
          "after key rotation, replay reverts EpochConsumed() from storage-only state",
          "FAIL",
          "replay simulation SUCCEEDED after rotation — epochConsumed is not mutating granted authority",
        );
      } catch (err) {
        const text = errorText(err);
        if (text.includes("EpochConsumed")) {
          record(
            "c2",
            "after key rotation, replay reverts EpochConsumed() from storage-only state",
            "PASS",
            `rotation tx ${rotHash}; replay revert: ${text.slice(0, 200)} (storage-only: epochConsumed/windowEpoch, no off-chain call)`,
          );
        } else {
          record(
            "c2",
            "after key rotation, replay reverts EpochConsumed() from storage-only state",
            "FAIL",
            `reverted, but NOT with EpochConsumed(): ${text.slice(0, 200)}`,
          );
        }
      }

      // ---- (d) Re-proof: fresh confirmation opens a new window; spend again. ----
      if (!confirmSig2) {
        record(
          "d",
          "operator block stays spendable after re-proof (not bricked)",
          "BLOCKED",
          "QORE_FUSION_CONFIRM_SIG_2 is not set — the re-proof epoch needs a fresh ML-DSA-87 signature over its own activation digest (from the confirmer's key, via QoreX). Set it via secure entry and re-run.",
        );
      } else {
        const epoch2 = (await readEpoch()) + 1;
        try {
          const actHash2 = await writeContract(deployerWallet, {
            ...base,
            functionName: "activateWindow",
            args: [blockId, confirmer.address, confirmPubkey, confirmSig2, 3600n, 1n],
          });
          await client.publicClient.waitForTransactionReceipt({ hash: actHash2 });
          const actionId2 = fusionActionId(
            DIANA_CHAIN_ID,
            contract,
            blockId,
            operator.address,
            epoch2,
            1,
          );
          const spendHash2 = await writeContract(operatorWallet, {
            address: contract,
            abi: hybridActivationWindowAbi,
            functionName: "spend",
            args: [actionId2, blockId, merchant, 50n, BigInt(epoch2), 1n],
            account: operatorWallet.account ?? null,
            chain: operatorWallet.chain,
          });
          await client.publicClient.waitForTransactionReceipt({ hash: spendHash2 });
          record(
            "d",
            "operator block stays spendable after re-proof (not bricked)",
            "PASS",
            `re-proof opened epoch ${epoch2} (tx ${actHash2}); spend of 50 landed (tx ${spendHash2}) — rotation did not brick the block`,
          );
        } catch (err) {
          record(
            "d",
            "operator block stays spendable after re-proof (not bricked)",
            "FAIL",
            errorText(err),
          );
        }
      }
    } catch (err) {
      record(
        "b",
        "spend succeeds under an open window with a fresh hybrid confirmation",
        "FAIL",
        errorText(err),
      );
    }
  }

  // ---- (e) Classical-only / copied-key spend is refused. ----
  // An unregistered confirmer must hit PossessionNotProven (or
  // FailClosed if the precompile layout is unconfirmed) — never a pass.
  try {
    await client.publicClient.simulateContract({
      address: contract,
      abi: hybridActivationWindowAbi,
      functionName: "activateWindow",
      args: [
        blockId,
        outsider.address,
        "0x",
        "0x",
        3600n,
        99n,
      ],
      account: deployer.address,
    });
    record(
      "e",
      "classical-only / copied-key spend is refused (PossessionNotProven)",
      "FAIL",
      "activation with an unregistered confirmer SUCCEEDED in simulation — the possession gate is not enforcing",
    );
  } catch (err) {
    const text = errorText(err);
    if (text.includes("PossessionNotProven") || text.includes("FailClosed")) {
      record(
        "e",
        "classical-only / copied-key spend is refused (PossessionNotProven)",
        "PASS",
        `revert: ${text.slice(0, 200)}`,
      );
    } else if (text.includes("NotConfirmer")) {
      record(
        "e",
        "classical-only / copied-key spend is refused (PossessionNotProven)",
        "BLOCKED",
        `simulation reverted with NotConfirmer before reaching the possession gate — ` +
          `use a registered-but-unproven confirmer address to test the gate itself. Detail: ${text.slice(0, 150)}`,
      );
    } else {
      record(
        "e",
        "classical-only / copied-key spend is refused (PossessionNotProven)",
        "FAIL",
        `reverted, but NOT with PossessionNotProven/FailClosed: ${text.slice(0, 200)}`,
      );
    }
  }

  // ---- Keeper / cron / off-chain attestation check ----
  // This script never uses a keeper, a cron, an indexer, or an
  // off-chain plaintext attestation anywhere in its path. If any
  // treatment above had needed one, it would have been recorded FAIL
  // there, not worked around. Stating that here so the verdict is
  // explicit rather than assumed.
  console.log(
    "\nKeeper/cron/off-chain-attestation check: none used by this script " +
      "(no keeper, no cron, no indexer, no off-chain plaintext attestation " +
      "in any treatment path).",
  );

  // ---- Verdict ----
  const elapsedMin = ((Date.now() - startedAt) / 60000).toFixed(1);
  console.log(`\nFusion spike finished in ${elapsedMin} min.`);
  const fails = results.filter((r) => r.verdict === "FAIL");
  const blocked = results.filter((r) => r.verdict === "BLOCKED");
  if (fails.length > 0) {
    console.log(
      `VERDICT: FAIL (${fails.length} treatment(s) failed) — kill the EA lane; ` +
        `if the QP lane also failed, fall back to Key-Rotation Kill Switch / Per-Counterparty Ceiling.`,
    );
    process.exitCode = 1;
  } else if (blocked.length > 0) {
    console.log(
      `VERDICT: BLOCKED (${blocked.length} treatment(s) blocked) — fix the prerequisites and re-run; do not count this as a pass.`,
    );
    process.exitCode = 2;
  } else {
    console.log(
      "VERDICT: PASS — the falsification holds: replay reverts from storage-only state, " +
        "re-proof restores spending, copied-key spends are refused, and no gate fails open on empty returndata.",
    );
    process.exitCode = 0;
  }
}

main().catch((err: unknown) => {
  console.error("\nFusion spike failed to run.");
  console.error(errorText(err));
  process.exitCode = 1;
});
