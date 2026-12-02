/**
 * evidence-e2e.ts — fresh Evidence-model end-to-end run on diana (chain
 * 9800), against the ALREADY-DEPLOYED HybridActivationWindow contract.
 * No redeploy, no new contract.
 *
 * What this run proves that the earlier runs did not: the confirmer is
 * a FRESHLY GENERATED wallet (new 24-word mnemonic, never used before),
 * registered live with its own ML-DSA-87 key and proof of possession,
 * that confirms the Evidence receipt live — then genuinely ROTATES its
 * ML-DSA-87 key on-chain (MsgRotatePQCKey, dual-signed) and re-proves
 * with the new key.
 *
 * Treatments, on a fresh small block on the deployed contract:
 *   S0  generate fresh confirmer wallet (new mnemonic, index 0)
 *   S1  fund it with 5 QOR from the deployer
 *   S2  register its ML-DSA-87 key with proof of possession
 *   S3  open scoped EVM windows (confirmer + deployer + operator;
 *       deployer/operator windows had EXPIRED — live=false)
 *   S4  on-chain probeKeyStatus: registered && possessionProven
 *   E1  create block (budget 1000 wei, threshold 100) + recipient
 *       (outsider as merchant) + seal the Evidence receipt manifest
 *   E2  activate window with the fresh confirmer's live signature
 *       (epoch 1, nonce 0)
 *   E3  operator spends 50 wei to the merchant under the window
 *   E4  settle the sealed receipt (operator, 50 wei) — the settled
 *       payment; second settle must revert SealedAlreadySettled
 *   E5  GENUINE key rotation: fresh ML-DSA-87 keypair, dual-signed
 *       MsgRotatePQCKey, then contract rotateKey; re-settle must
 *       revert SealedAlreadySettled, old-epoch spend EpochConsumed
 *   E6  re-proof with the NEW keypair: activation + spend resume
 *       (reserve NOT trapped by rotation)
 *   E7  MANDATE revocation: revoke, then re-settle -> SealedAlready-
 *       Settled; spend -> BlockRevoked; activation -> BlockRevoked
 *   E8  read-back: spent 150, revoked, sealed settled, merchant +150
 *   E9  LIMIT (recorded, not passed): the 850 wei unspent reserve has
 *       NO reclaim path after revokeMandate — the contract has no
 *       withdraw/refund/reclaim function. Do not claim "funds never
 *       trapped".
 *
 * The Evidence payload is a TEST payload, recorded as such, never as
 * a real sale: "receipt: evidence confirmer e2e, 2 Dec 2026, Lagos".
 *
 * FAIL CLOSED: exit non-zero unless every treatment behaves exactly as
 * specified. A treatment whose prerequisites are not met is BLOCKED
 * (exit 2), never counted as a pass. A failed step is retried at most
 * once; a second identical failure stops the run with the exact error.
 *
 * SAFETY: testnet only. Keys come from .testnet-keys.json (test-only)
 * and the fresh .testnet-keys-evidence.json (chmod 600, gitignored).
 * Never prints a mnemonic, private key, secret key, or signature
 * value — only addresses, tx hashes, booleans, and key lengths.
 *
 * Run: npx tsx --env-file=.env.fusion scripts/evidence-e2e.ts
 */
import fs from "node:fs";
import { secp256k1 } from "@noble/curves/secp256k1";
import { StargateClient } from "@cosmjs/stargate";
import { createEvmClient, readContract, writeContract } from "@qorechain/evm";
import {
  CHAIN_UPGRADE_V3_2_3,
  EthNativeSigner,
  addressesFrom20,
  buildRegisterPqcKeyMsg,
  clearPqcStatusCache,
  derivePqcCanonical,
  fetchEvmWindow,
  fetchPqcStatus,
  generatePqcKeypair,
  isRegisteredPqcKey,
  isUpgradeApplied,
  openEvmWindowMsg,
  pqcSign,
  pqcVerify,
  recommendedGasPriceUqor,
  rotatePqcKeyMsg,
  rotationSignBytes,
  signProofOfPossession,
  toBase,
  toHex,
  type UnifiedAccount,
} from "@qorechain/sdk";
import { keccak256, stringToHex } from "viem";
import { english, generateMnemonic, mnemonicToAccount } from "viem/accounts";
import type { Address, Hex, WalletClient } from "viem";

import { hybridActivationWindowAbi } from "../contracts/HybridActivationWindow.artifact.js";
import {
  DIANA_CHAIN_ID,
  DIANA_EVM_RPC_URL,
  DIANA_REST_URL,
  fusionActionId,
  fusionActivationDigest,
  fusionCtHash,
  fusionSealedCommitment,
} from "./fusion.js";

const CONTRACT = "0xae1896384be019c697cdc4d5b1d5569c642a2e57" as Address;
const REST = DIANA_REST_URL;
const RPC = "https://rpc-testnet.qore.host";
const CHAIN_ID = "qorechain-diana";
const KEYS_FILE = new URL("../.testnet-keys.json", import.meta.url);
const EVIDENCE_KEYS_FILE = new URL("../.testnet-keys-evidence.json", import.meta.url);
// Resume mode: the first attempt was killed by a VM restart mid-S3
// (confirmer funded + registered + windowed, deployer windowed, operator
// window not yet opened, no EVM txs yet). With EVIDENCE_RESUME=1 the
// script reuses the existing fresh confirmer wallet instead of
// generating a new one, and only opens windows that are not already
// live. Run: EVIDENCE_RESUME=1 npx tsx --env-file=.env.fusion scripts/evidence-e2e.ts
const RESUME = process.env.EVIDENCE_RESUME === "1";
// Label: run 1 used the first fresh confirmer (0xe58D…). Its on-chain
// PQC key was genuinely rotated (tx 5681…, pqc_key_rotated event), but
// the rotated keypair's secret was never stored — the script wrote it
// to the keys file only AFTER a verification fetch that read a STALE
// SDK cache (fetchPqcStatus caches per address), so the check failed
// and the secret was lost with the process. That wallet's registered
// key is now unholdable. Run 2 (EVIDENCE_LABEL=2) uses a SECOND fresh
// confirmer on a new block, and stores the rotated keypair BEFORE
// broadcasting. The stale-cache bug is fixed with clearPqcStatusCache.
const LABEL = process.env.EVIDENCE_LABEL ?? "1";
const ACCOUNT_KEY = LABEL === "1" ? "confirmer" : `confirmer${LABEL}`;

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
function hexBytes(hex: string): Uint8Array {
  const h = hex.startsWith("0x") ? hex.slice(2) : hex;
  return new Uint8Array(Buffer.from(h, "hex"));
}

interface StoredAccount {
  index: number;
  address0x: string;
  qor1: string;
  privateKey: string;
}

async function restJson(path: string): Promise<unknown> {
  const res = await fetch(`${REST}${path}`);
  if (!res.ok) throw new Error(`REST ${path} -> HTTP ${res.status}`);
  return res.json();
}
async function uqorBalance(qor1: string): Promise<string> {
  const data = (await restJson(`/cosmos/bank/v1beta1/balances/${qor1}`)) as {
    balances: { denom: string; amount: string }[];
  };
  return data.balances.find((b) => b.denom === "uqor")?.amount ?? "0";
}

/** Expect a simulateContract call to revert with the named error. */
async function expectRevert(
  client: Awaited<ReturnType<typeof createEvmClient>>,
  fn: string,
  args: unknown[],
  account: Address,
  errorName: string,
): Promise<boolean> {
  try {
    await client.publicClient.simulateContract({
      address: CONTRACT,
      abi: hybridActivationWindowAbi,
      functionName: fn,
      args: args as never,
      account,
    } as never);
    return false;
  } catch (err) {
    return errorText(err).includes(errorName);
  }
}

async function main(): Promise<void> {
  console.log(`Evidence e2e — diana ${DIANA_CHAIN_ID} — LIVE — contract ${CONTRACT}`);
  const keys = JSON.parse(fs.readFileSync(KEYS_FILE, "utf8")) as {
    mnemonic: string;
    accounts: Record<string, StoredAccount>;
  };
  const deployer = keys.accounts.deployer;
  const operator = keys.accounts.operator;
  const merchant = keys.accounts.outsider.address0x as Address;
  const oldMnemonic = keys.mnemonic;

  const evmRpc = process.env.QORE_EVM_RPC_URL ?? DIANA_EVM_RPC_URL;
  const client = await createEvmClient({ endpoints: { evmRpc } });
  const chainId = await client.getChainId();
  if (chainId !== DIANA_CHAIN_ID) {
    record("0", "chain id == 0x2648 (9800)", "FAIL", `got chain id ${chainId}`);
    process.exitCode = 1;
    return;
  }
  record("0", "chain id == 0x2648 (9800)", "PASS", `chain id ${chainId}; contract ${CONTRACT}`);

  const { evmAccountFromPrivateKey } = await import("@qorechain/evm");
  const deployerEvmKey = (process.env.QORE_EVM_PRIVATE_KEY ?? deployer.privateKey) as Hex;
  const deployerEvm = evmAccountFromPrivateKey(deployerEvmKey);
  if (deployerEvm.address.toLowerCase() !== deployer.address0x.toLowerCase()) {
    throw new Error("deployer EVM key does not match the stored deployer address — refusing to run");
  }
  const deployerWallet = client.getWalletClient(deployerEvm);
  const operatorAcct = mnemonicToAccount(oldMnemonic, { accountIndex: 2 });
  if (operatorAcct.address.toLowerCase() !== operator.address0x.toLowerCase()) {
    throw new Error("operator account derivation mismatch — refusing to run");
  }
  const operatorWallet: WalletClient = client.getWalletClient(operatorAcct);

  // ---- S0: fresh confirmer wallet (new mnemonic, index 0). ----
  // In resume mode (label 1 only), reuse the wallet the interrupted
  // run generated. Any other label always generates a fresh wallet.
  let newMnemonic: string;
  let confirmerAcct: ReturnType<typeof mnemonicToAccount>;
  let confirmerQor1: string;
  let confirmerPrivateKey: string;
  let confirmerStored: StoredAccount;
  if (RESUME && LABEL === "1" && fs.existsSync(EVIDENCE_KEYS_FILE)) {
    const saved = JSON.parse(fs.readFileSync(EVIDENCE_KEYS_FILE, "utf8")) as {
      mnemonic: string;
      accounts: { confirmer: StoredAccount };
    };
    newMnemonic = saved.mnemonic;
    confirmerStored = saved.accounts.confirmer;
    confirmerAcct = mnemonicToAccount(newMnemonic, { accountIndex: 0 });
    confirmerQor1 = confirmerStored.qor1;
    confirmerPrivateKey = confirmerStored.privateKey;
    if (confirmerAcct.address.toLowerCase() !== confirmerStored.address0x.toLowerCase()) {
      throw new Error("saved confirmer address does not match its mnemonic — refusing to run");
    }
    console.log(`resuming with saved confirmer: ${confirmerAcct.address} / ${confirmerQor1}`);
    record("S0", "reuse fresh confirmer wallet from interrupted run (resume)", "PASS", `confirmer ${confirmerAcct.address} / ${confirmerQor1}`);
  } else {
    newMnemonic = generateMnemonic(english, 256);
    confirmerAcct = mnemonicToAccount(newMnemonic, { accountIndex: 0 });
    confirmerQor1 = addressesFrom20(hexBytes(confirmerAcct.address)).cosmos;
    confirmerPrivateKey = toHex(confirmerAcct.getHdKey().privateKey as Uint8Array);
    confirmerStored = {
      index: 0,
      address0x: confirmerAcct.address,
      qor1: confirmerQor1,
      privateKey: confirmerPrivateKey,
    };
    const existing = fs.existsSync(EVIDENCE_KEYS_FILE)
      ? (JSON.parse(fs.readFileSync(EVIDENCE_KEYS_FILE, "utf8")) as Record<string, unknown>)
      : {
          note: "TEST-ONLY fresh confirmer wallets for the Evidence e2e runs, 2026-12-02. Never commit. Never print a mnemonic or private key.",
          accounts: {},
        };
    const accounts = (existing.accounts ?? {}) as Record<string, unknown>;
    accounts[ACCOUNT_KEY] = { ...confirmerStored, mnemonic: newMnemonic };
    existing.accounts = accounts;
    if (LABEL === "1") existing.mnemonic = newMnemonic;
    fs.writeFileSync(EVIDENCE_KEYS_FILE, JSON.stringify(existing, null, 2), { mode: 0o600 });
    console.log(`fresh confirmer (${ACCOUNT_KEY}): ${confirmerAcct.address} / ${confirmerQor1} (keys in .testnet-keys-evidence.json, chmod 600)`);
    record("S0", "generate fresh confirmer wallet (new mnemonic)", "PASS", `confirmer ${confirmerAcct.address} / ${confirmerQor1}`);
  }

  // Build UnifiedAccounts (live-setup pattern: manual, NOT deriveUnifiedAccount).
  const unified = (acct: StoredAccount, mnemonic: string): UnifiedAccount => {
    const addrBytes = hexBytes(acct.address0x);
    const pubkey = secp256k1.getPublicKey(hexBytes(acct.privateKey), true);
    const addrs = addressesFrom20(addrBytes);
    if (addrs.cosmos !== acct.qor1 || addrs.evm.toLowerCase() !== acct.address0x.toLowerCase()) {
      throw new Error(`address mismatch for ${acct.qor1}`);
    }
    return {
      addressBytes: addrBytes,
      cosmos: acct.qor1,
      evm: acct.address0x,
      svm: addrs.svm,
      mnemonic,
      privateKey: acct.privateKey.startsWith("0x") ? acct.privateKey : `0x${acct.privateKey}`,
      publicKey: toHex(pubkey),
      pqc: derivePqcCanonical(acct.qor1, mnemonic),
    };
  };
  const deployerU = unified(deployer, oldMnemonic);
  const operatorU = unified(operator, oldMnemonic);
  const confirmerU = unified(confirmerStored, newMnemonic);

  const transport = await StargateClient.connect(RPC);
  let gasPrice = "1";
  try {
    gasPrice = await recommendedGasPriceUqor({ rest: REST });
  } catch {
    console.log("recommendedGasPriceUqor failed, using 1 uqor/gas");
  }
  const feeFor = (gas: number) => ({
    amount: [{ denom: "uqor", amount: String(BigInt(gas) * BigInt(Math.ceil(Number(gasPrice)))) }],
    gas: String(gas),
  });
  const seqOf = async (qor1: string): Promise<{ accountNumber: number; sequence: number }> => {
    const data = (await restJson(`/cosmos/auth/v1beta1/accounts/${qor1}`)) as {
      account: { account_number: string; sequence: string };
    };
    return { accountNumber: Number(data.account.account_number), sequence: Number(data.account.sequence) };
  };
  const sendNative = async (
    signer: EthNativeSigner,
    sender: string,
    messages: readonly { typeUrl: string; value: unknown }[],
    gas: number,
    label: string,
  ): Promise<string> => {
    const { accountNumber, sequence } = await seqOf(sender);
    const res = await signer.signAndBroadcast(transport as never, {
      chainId: CHAIN_ID,
      accountNumber,
      sequence,
      fee: feeFor(gas),
      messages: messages as never,
    });
    console.log(`${label}: tx ${res.transactionHash} (height ${res.height}, gasUsed ${res.gasUsed})`);
    return res.transactionHash;
  };

  // ---- S1: fund the fresh confirmer with 5 QOR from the deployer. ----
  // In resume mode the interrupted run already funded it; verify.
  try {
    if (RESUME) {
      const bal = await uqorBalance(confirmerQor1);
      if (Number(bal) >= 4_000_000) {
        record("S1", "fresh confirmer funded (resume: already funded)", "PASS", `confirmer uqor=${bal}`);
      } else {
        record("S1", "fresh confirmer funded (resume: balance too low)", "FAIL", `confirmer uqor=${bal}, expected >= 4000000`);
        process.exitCode = 1;
        return;
      }
    } else {
      const deployerHybrid = new EthNativeSigner(deployerU, { rest: REST });
      const { accountNumber, sequence } = await seqOf(deployer.qor1);
      const res = await deployerHybrid.bankSend(
        transport as never,
        confirmerQor1,
        [{ denom: "uqor", amount: toBase("5") }],
        { chainId: CHAIN_ID, accountNumber, sequence, fee: feeFor(400_000) },
      );
      const bal = await uqorBalance(confirmerQor1);
      record("S1", "fund fresh confirmer with 5 QOR", Number(bal) >= 4_000_000 ? "PASS" : "FAIL", `bankSend tx ${res.transactionHash}; confirmer uqor=${bal}`);
      if (Number(bal) < 4_000_000) {
        process.exitCode = 1;
        return;
      }
    }
  } catch (err) {
    record("S1", "fund fresh confirmer with 5 QOR", "FAIL", errorText(err));
    process.exitCode = 1;
    return;
  }

  // ---- S2: register the fresh confirmer's ML-DSA-87 key. ----
  // In resume mode the interrupted run already registered it; verify.
  let registerTx = "";
  try {
    const status = await fetchPqcStatus({ rest: REST, address: confirmerQor1 });
    if (RESUME && status.registered && status.possessionProven && isRegisteredPqcKey(status, confirmerU.pqc.publicKey)) {
      record("S2", "confirmer ML-DSA-87 key registered (resume: already registered)", "PASS", "registered=true possessionProven=true keyMatch=true");
    } else {
      if (status.registered) throw new Error("fresh confirmer already has a registered key — aborting, this wallet was not fresh");
      const applied = await isUpgradeApplied({ rest: REST, upgrade: CHAIN_UPGRADE_V3_2_3 });
      const proofOfPossession = applied
        ? signProofOfPossession({ chainId: CHAIN_ID, account: confirmerQor1, keypair: confirmerU.pqc })
        : undefined;
      const msg = buildRegisterPqcKeyMsg(confirmerQor1, { pqcKeypair: confirmerU.pqc, proofOfPossession });
      const signer = new EthNativeSigner(confirmerU, { signMode: "classical", rest: REST });
      registerTx = await sendNative(signer, confirmerQor1, [msg], 500_000, "confirmer key registration");
      clearPqcStatusCache();
      const after = await fetchPqcStatus({ rest: REST, address: confirmerQor1 });
      const match = isRegisteredPqcKey(after, confirmerU.pqc.publicKey);
      if (!after.registered || !after.possessionProven || !match) {
        record("S2", "register confirmer ML-DSA-87 key + proof of possession", "FAIL", `registered=${after.registered} possessionProven=${after.possessionProven} keyMatch=${match}`);
        process.exitCode = 1;
        return;
      }
      record("S2", "register confirmer ML-DSA-87 key + proof of possession", "PASS", `register tx ${registerTx}; registered=true possessionProven=true keyMatch=true`);
    }
  } catch (err) {
    record("S2", "register confirmer ML-DSA-87 key + proof of possession", "FAIL", errorText(err));
    process.exitCode = 1;
    return;
  }

  // ---- S3: scoped EVM windows (confirmer + deployer + operator). ----
  // Deployer/operator windows EXPIRED in the preflight (live=false).
  // Only windows that are not already live and scoped to the contract
  // are opened; live ones are verified and left alone.
  try {
    const openScoped = async (u: UnifiedAccount, sender: string, maxTxs: number, maxValue: string, name: string): Promise<string> => {
      const existing = await fetchEvmWindow({ rest: REST, address: sender });
      if (
        existing.live &&
        existing.allowedTargets.length === 1 &&
        existing.allowedTargets[0].toLowerCase() === CONTRACT.toLowerCase() &&
        Number(existing.remainingTxs) >= 10
      ) {
        console.log(`${name} window already live (remainingTxs=${existing.remainingTxs}) — skipping open`);
        return "already-live";
      }
      const signer = new EthNativeSigner(u, { rest: REST });
      const msg = openEvmWindowMsg({ sender, blocks: 17280, maxTxs, maxValue, allowedTargets: [CONTRACT] });
      const tx = await sendNative(signer, sender, [msg], 400_000, `${name} window (scoped)`);
      const w = await fetchEvmWindow({ rest: REST, address: sender });
      if (!w.live || w.allowedTargets.length !== 1 || w.allowedTargets[0].toLowerCase() !== CONTRACT.toLowerCase()) {
        throw new Error(`${name}: scoped window not live/scoped to contract (live=${w.live})`);
      }
      return tx;
    };
    const txC = await openScoped(confirmerU, confirmerQor1, 20, "1000000", "confirmer");
    const txD = await openScoped(deployerU, deployer.qor1, 50, "10000000", "deployer");
    const txO = await openScoped(operatorU, operator.qor1, 20, "1000000", "operator");
    record("S3", "open scoped EVM windows (confirmer, deployer, operator)", "PASS", `confirmer tx ${txC}; deployer tx ${txD}; operator tx ${txO}`);
  } catch (err) {
    record("S3", "open scoped EVM windows (confirmer, deployer, operator)", "FAIL", errorText(err));
    process.exitCode = 1;
    return;
  }

  // ---- S4: on-chain probeKeyStatus for the fresh confirmer. ----
  try {
    const probe = (await readContract(client.publicClient, {
      address: CONTRACT,
      abi: hybridActivationWindowAbi,
      functionName: "probeKeyStatus",
      args: [confirmerAcct.address],
    })) as unknown as [boolean, bigint, boolean, boolean];
    const [ok, len, registered, possessionProven] = probe;
    if (!ok || len < 160n || !registered || !possessionProven) {
      record("S4", "on-chain probeKeyStatus: registered && possessionProven", "FAIL", `ok=${ok} len=${len} registered=${registered} possessionProven=${possessionProven}`);
      process.exitCode = 1;
      return;
    }
    record("S4", "on-chain probeKeyStatus: registered && possessionProven", "PASS", `ok=${ok} len=${len} registered=true possessionProven=true`);
  } catch (err) {
    record("S4", "on-chain probeKeyStatus: registered && possessionProven", "FAIL", errorText(err));
    process.exitCode = 1;
    return;
  }

  // ---- EVM phase (mirrors redeem-after-revoke). ----
  const base = {
    address: CONTRACT,
    abi: hybridActivationWindowAbi,
    account: deployerWallet.account ?? null,
    chain: deployerWallet.chain,
  } as const;
  const blockId = keccak256(stringToHex(`EVIDENCE/BLOCK/${LABEL}`));
  const budget = 1000n;
  const threshold = 100n;
  const deadline = Math.floor(Date.now() / 1000) + 86_400;
  const policyHash = keccak256(stringToHex(`EVIDENCE/POLICY/${LABEL}`));
  const payload = "receipt: evidence confirmer e2e, 2 Dec 2026, Lagos";
  const ct = stringToHex(payload) as Hex;
  const ctHash = fusionCtHash(ct);
  const sealedId = keccak256(stringToHex(`EVIDENCE/SEALED/${LABEL}`));
  const sealedCommitment = fusionSealedCommitment(blockId, ctHash);

  const readBlock = async () =>
    (await readContract(client.publicClient, {
      address: CONTRACT,
      abi: hybridActivationWindowAbi,
      functionName: "getBlock",
      args: [blockId],
    })) as unknown as { spent: bigint; epochConsumed: bigint; windowEpoch: bigint; revoked: boolean };
  const readEpoch = async (): Promise<number> => Number((await readBlock()).epochConsumed);

  // The fresh confirmer's live confirmation signer. Signatures are
  // produced here from the key, never fabricated, and verified locally
  // with pqcVerify before use.
  let activeKeypair = confirmerU.pqc;
  const signActivation = (epoch: number, nonce: number): { sig: Hex } => {
    const digest = fusionActivationDigest(DIANA_CHAIN_ID, CONTRACT, blockId, epoch, nonce);
    const sig = pqcSign(activeKeypair.secretKey, hexBytes(digest));
    const ok = pqcVerify(activeKeypair.publicKey, hexBytes(digest), sig);
    if (!ok) throw new Error(`local pqcVerify failed for epoch ${epoch} nonce ${nonce} — refusing to proceed`);
    return { sig: toHex(sig) as Hex };
  };

  const merchantBefore = await client.publicClient.getBalance({ address: merchant });
  const contractBefore = await client.publicClient.getBalance({ address: CONTRACT });

  // ---- E1: create the block + recipient + seal the Evidence receipt. ----
  try {
    const createHash = await writeContract(deployerWallet, {
      ...base,
      functionName: "createBlock",
      args: [blockId, operatorAcct.address, budget, threshold, BigInt(deadline), policyHash],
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
      "E1",
      "create block (budget 1000) + merchant recipient + seal Evidence receipt",
      "PASS",
      `block ${blockId}; sealed ${sealedId} (commitment ${sealedCommitment}); create tx ${createHash}; addRecipient tx ${addHash}; seal tx ${sealHash}`,
    );
  } catch (err) {
    record("E1", "create block + merchant recipient + seal Evidence receipt", "FAIL", errorText(err));
    process.exitCode = 1;
    return;
  }

  // ---- E2: activate the window with the fresh confirmer (epoch 1, nonce 0). ----
  const epoch1 = (await readEpoch()) + 1;
  const { sig: sig1 } = signActivation(epoch1, 0);
  const pubkey1 = toHex(activeKeypair.publicKey) as Hex;
  let actHash1: Hex = "" as Hex;
  try {
    actHash1 = await writeContract(deployerWallet, {
      ...base,
      functionName: "activateWindow",
      args: [blockId, confirmerAcct.address, pubkey1, sig1, 3600n, 0n],
    });
    await client.publicClient.waitForTransactionReceipt({ hash: actHash1 });
    record("E2", "activate window with fresh confirmer (epoch 1)", "PASS", `activation tx ${actHash1}`);
  } catch (err) {
    record("E2", "activate window with fresh confirmer (epoch 1)", "FAIL", errorText(err));
    process.exitCode = 1;
    return;
  }

  // ---- E3: operator spends 50 wei to the merchant under the window. ----
  const actionId1 = fusionActionId(DIANA_CHAIN_ID, CONTRACT, blockId, operatorAcct.address, epoch1, 0);
  let spendHash1: Hex = "" as Hex;
  try {
    spendHash1 = await writeContract(operatorWallet, {
      address: CONTRACT,
      abi: hybridActivationWindowAbi,
      functionName: "spend",
      args: [actionId1, blockId, merchant, 50n, BigInt(epoch1), 0n],
      account: operatorWallet.account ?? null,
      chain: operatorWallet.chain,
    });
    await client.publicClient.waitForTransactionReceipt({ hash: spendHash1 });
    record("E3", "operator spends 50 wei to merchant (epoch 1, nonce 0)", "PASS", `spend tx ${spendHash1}; action_id ${actionId1}`);
  } catch (err) {
    record("E3", "operator spends 50 wei to merchant (epoch 1, nonce 0)", "FAIL", errorText(err));
    process.exitCode = 1;
    return;
  }

  // ---- E4: settle the sealed receipt (operator, 50 wei, epoch 1, nonce 1). ----
  const actionId2 = fusionActionId(DIANA_CHAIN_ID, CONTRACT, blockId, operatorAcct.address, epoch1, 1);
  let settleHash: Hex = "" as Hex;
  try {
    settleHash = await writeContract(operatorWallet, {
      address: CONTRACT,
      abi: hybridActivationWindowAbi,
      functionName: "settleSealed",
      args: [sealedId, actionId2, merchant, 50n, BigInt(epoch1), 1n],
      account: operatorWallet.account ?? null,
      chain: operatorWallet.chain,
    });
    await client.publicClient.waitForTransactionReceipt({ hash: settleHash });
    const reSettle = await expectRevert(client, "settleSealed", [sealedId, actionId2, merchant, 50n, BigInt(epoch1), 1n], operatorAcct.address, "SealedAlreadySettled");
    if (!reSettle) {
      record("E4", "settle sealed receipt (50 wei); second settle reverts", "FAIL", "second settle did NOT revert SealedAlreadySettled");
      process.exitCode = 1;
      return;
    }
    record("E4", "settle sealed receipt (50 wei); second settle reverts", "PASS", `settle tx ${settleHash}; action_id ${actionId2}; re-settle -> SealedAlreadySettled`);
  } catch (err) {
    record("E4", "settle sealed receipt (50 wei); second settle reverts", "FAIL", errorText(err));
    process.exitCode = 1;
    return;
  }

  // ---- E5: GENUINE ML-DSA-87 key rotation + contract rotateKey. ----
  // Fresh random keypair, dual-signed rotation bytes, MsgRotatePQCKey
  // broadcast hybrid-signed with the OLD key. Then contract rotateKey.
  let newKeypairHex: { publicKey: string; secretKey: string } | null = null;
  try {
    const newKeypair = generatePqcKeypair();
    // STORE FIRST: the rotated keypair's secret is unrecoverable if
    // this process dies. Run 1 lost it by storing only after a
    // verification fetch that read a stale SDK cache.
    newKeypairHex = { publicKey: toHex(newKeypair.publicKey), secretKey: toHex(newKeypair.secretKey) };
    const evidenceKeys = JSON.parse(fs.readFileSync(EVIDENCE_KEYS_FILE, "utf8")) as Record<string, unknown>;
    evidenceKeys[`rotation${LABEL}`] = { ...newKeypairHex, rotatedTx: null };
    fs.writeFileSync(EVIDENCE_KEYS_FILE, JSON.stringify(evidenceKeys, null, 2), { mode: 0o600 });
    const rotBytesStr = rotationSignBytes(CHAIN_ID, 1, confirmerQor1, activeKeypair.publicKey, newKeypair.publicKey);
    const rotBytes = new TextEncoder().encode(rotBytesStr);
    const oldSig = pqcSign(activeKeypair.secretKey, rotBytes);
    const newSig = pqcSign(newKeypair.secretKey, rotBytes);
    if (!pqcVerify(activeKeypair.publicKey, rotBytes, oldSig) || !pqcVerify(newKeypair.publicKey, rotBytes, newSig)) {
      throw new Error("local pqcVerify of rotation signatures failed — refusing to proceed");
    }
    const rotMsg = rotatePqcKeyMsg({
      sender: confirmerQor1,
      oldPublicKey: activeKeypair.publicKey,
      newPublicKey: newKeypair.publicKey,
      oldSignature: oldSig,
      newSignature: newSig,
    });
    const rotSigner = new EthNativeSigner(confirmerU, { rest: REST });
    const rotTx = await sendNative(rotSigner, confirmerQor1, [rotMsg], 500_000, "confirmer PQC key rotation");
    (evidenceKeys[`rotation${LABEL}`] as Record<string, unknown>).rotatedTx = rotTx;
    fs.writeFileSync(EVIDENCE_KEYS_FILE, JSON.stringify(evidenceKeys, null, 2), { mode: 0o600 });
    // fetchPqcStatus CACHES per address — clear it or the verification
    // below reads the pre-rotation key (run 1's exact failure).
    clearPqcStatusCache();
    const afterRot = await fetchPqcStatus({ rest: REST, address: confirmerQor1 });
    const newMatch = isRegisteredPqcKey(afterRot, newKeypair.publicKey);
    if (!afterRot.registered || !afterRot.possessionProven || !newMatch) {
      record(
        "E5",
        "genuine ML-DSA-87 key rotation (MsgRotatePQCKey) + contract rotateKey",
        "FAIL",
        `rotation tx ${rotTx} landed but status after: registered=${afterRot.registered} possessionProven=${afterRot.possessionProven} newKeyMatch=${newMatch}`,
      );
      process.exitCode = 1;
      return;
    }
    activeKeypair = newKeypair;
    const rotHash = await writeContract(deployerWallet, { ...base, functionName: "rotateKey", args: [blockId] });
    await client.publicClient.waitForTransactionReceipt({ hash: rotHash });
    const actionIdR = fusionActionId(DIANA_CHAIN_ID, CONTRACT, blockId, operatorAcct.address, epoch1 + 1, 2);
    const e5a = await expectRevert(client, "settleSealed", [sealedId, actionIdR, merchant, 50n, BigInt(epoch1 + 1), 2n], operatorAcct.address, "SealedAlreadySettled");
    const actionIdOld = fusionActionId(DIANA_CHAIN_ID, CONTRACT, blockId, operatorAcct.address, epoch1, 2);
    const e5b = await expectRevert(client, "spend", [actionIdOld, blockId, merchant, 50n, BigInt(epoch1), 2n], operatorAcct.address, "EpochConsumed");
    if (e5a && e5b) {
      record(
        "E5",
        "genuine ML-DSA-87 key rotation (MsgRotatePQCKey) + contract rotateKey",
        "PASS",
        `rotation tx ${rotTx} (new key registered + possessionProven); rotateKey tx ${rotHash}; re-settle -> SealedAlreadySettled; old-epoch spend -> EpochConsumed`,
      );
    } else {
      record("E5", "genuine ML-DSA-87 key rotation (MsgRotatePQCKey) + contract rotateKey", "FAIL", `re-settle SealedAlreadySettled=${e5a}, old-epoch EpochConsumed=${e5b}`);
      process.exitCode = 1;
      return;
    }
  } catch (err) {
    record("E5", "genuine ML-DSA-87 key rotation (MsgRotatePQCKey) + contract rotateKey", "FAIL", errorText(err));
    process.exitCode = 1;
    return;
  }

  // ---- E6: re-proof with the NEW keypair (epoch 3, nonce 2) + spend. ----
  const epoch3 = (await readEpoch()) + 1;
  const { sig: sig3 } = signActivation(epoch3, 2);
  const pubkey3 = toHex(activeKeypair.publicKey) as Hex;
  const actionId3 = fusionActionId(DIANA_CHAIN_ID, CONTRACT, blockId, operatorAcct.address, epoch3, 2);
  try {
    const actHash2 = await writeContract(deployerWallet, {
      ...base,
      functionName: "activateWindow",
      args: [blockId, confirmerAcct.address, pubkey3, sig3, 3600n, 2n],
    });
    await client.publicClient.waitForTransactionReceipt({ hash: actHash2 });
    const spendHash2 = await writeContract(operatorWallet, {
      address: CONTRACT,
      abi: hybridActivationWindowAbi,
      functionName: "spend",
      args: [actionId3, blockId, merchant, 50n, BigInt(epoch3), 2n],
      account: operatorWallet.account ?? null,
      chain: operatorWallet.chain,
    });
    await client.publicClient.waitForTransactionReceipt({ hash: spendHash2 });
    record("E6", "re-proof with NEW keypair: spending resumes (reserve NOT trapped)", "PASS", `re-proof activation tx ${actHash2}; spend tx ${spendHash2}; action_id ${actionId3}`);
  } catch (err) {
    record("E6", "re-proof with NEW keypair: spending resumes (reserve NOT trapped)", "FAIL", errorText(err));
    process.exitCode = 1;
    return;
  }

  // ---- E7: mandate revocation. ----
  const revHash = await writeContract(deployerWallet, { ...base, functionName: "revokeMandate", args: [blockId] });
  await client.publicClient.waitForTransactionReceipt({ hash: revHash });
  const actionIdR2 = fusionActionId(DIANA_CHAIN_ID, CONTRACT, blockId, operatorAcct.address, epoch3, 3);
  const e7a = await expectRevert(client, "settleSealed", [sealedId, actionIdR2, merchant, 50n, BigInt(epoch3), 3n], operatorAcct.address, "SealedAlreadySettled");
  const e7b = await expectRevert(client, "spend", [actionIdR2, blockId, merchant, 50n, BigInt(epoch3), 3n], operatorAcct.address, "BlockRevoked");
  const e7c = await expectRevert(client, "activateWindow", [blockId, confirmerAcct.address, pubkey3, sig3, 3600n, 3n], deployerEvm.address, "BlockRevoked");
  if (e7a && e7b && e7c) {
    record("E7", "after mandate revocation: redeem reverts, spend reverts, activation reverts", "PASS", `revoke tx ${revHash}; re-settle -> SealedAlreadySettled; spend -> BlockRevoked; activate -> BlockRevoked`);
  } else {
    record("E7", "after mandate revocation: redeem reverts, spend reverts, activation reverts", "FAIL", `re-settle=${e7a}, spend=${e7b}, activate=${e7c}`);
    process.exitCode = 1;
    return;
  }

  // ---- E8: read-back. ----
  const after = await readBlock();
  const sealed = (await readContract(client.publicClient, {
    address: CONTRACT,
    abi: hybridActivationWindowAbi,
    functionName: "getSealed",
    args: [sealedId],
  })) as unknown as { settled: boolean; blockId: Hex; ctHash: Hex };
  const settled1 = (await readContract(client.publicClient, {
    address: CONTRACT,
    abi: hybridActivationWindowAbi,
    functionName: "isSettled",
    args: [actionId1],
  })) as boolean;
  const settled2 = (await readContract(client.publicClient, {
    address: CONTRACT,
    abi: hybridActivationWindowAbi,
    functionName: "isSettled",
    args: [actionId2],
  })) as boolean;
  const settled3 = (await readContract(client.publicClient, {
    address: CONTRACT,
    abi: hybridActivationWindowAbi,
    functionName: "isSettled",
    args: [actionId3],
  })) as boolean;
  const merchantAfter = await client.publicClient.getBalance({ address: merchant });
  const contractAfter = await client.publicClient.getBalance({ address: CONTRACT });
  const readbackOk =
    after.spent === 150n &&
    after.revoked === true &&
    sealed.settled === true &&
    sealed.blockId.toLowerCase() === blockId.toLowerCase() &&
    sealed.ctHash.toLowerCase() === ctHash.toLowerCase() &&
    settled1 === true &&
    settled2 === true &&
    settled3 === true &&
    merchantAfter - merchantBefore === 150n;
  if (readbackOk) {
    record(
      "E8",
      "read-back: spent 150, revoked, sealed settled, merchant +150 wei",
      "PASS",
      `spent=${after.spent} epochConsumed=${after.epochConsumed} windowEpoch=${after.windowEpoch} revoked=${after.revoked}; sealed.settled=${sealed.settled}; merchant delta=${merchantAfter - merchantBefore} wei`,
    );
  } else {
    record(
      "E8",
      "read-back: spent 150, revoked, sealed settled, merchant +150 wei",
      "FAIL",
      `spent=${after.spent} revoked=${after.revoked} sealed.settled=${sealed.settled} settled1=${settled1} settled2=${settled2} settled3=${settled3} merchantDelta=${merchantAfter - merchantBefore}`,
    );
    process.exitCode = 1;
    return;
  }

  // ---- E9: LIMIT — the unspent reserve after revokeMandate. ----
  const abiNames = new Set(
    hybridActivationWindowAbi.filter((e) => "name" in e && typeof e.name === "string").map((e) => (e as { name: string }).name),
  );
  const hasReclaim = ["withdraw", "refund", "reclaim", "ownerWithdraw", "closeBlock"].some((n) => abiNames.has(n));
  record(
    "E9",
    "LIMIT: unspent reserve after revokeMandate has no reclaim path",
    "LIMIT",
    `contract balance ${contractAfter} wei total across all blocks (before this run ${contractBefore} wei; this block funded 1000, spent 150, unspent share 850 wei); ABI reclaim function present=${hasReclaim}. Settled payment safe (E8); owner's unspent reserve is trapped. Do not claim "funds never trapped".`,
  );

  // Machine-readable summary for the recorder (no secrets).
  console.log(
    JSON.stringify(
      {
        confirmer: confirmerAcct.address,
        confirmerQor1,
        blockId,
        sealedId,
        sealedCommitment,
        ctHash,
        payload,
        actionIds: [actionId1, actionId2, actionId3],
        merchant,
        merchantDeltaWei: (merchantAfter - merchantBefore).toString(),
        contractBalanceWei: contractAfter.toString(),
        results: results.map((r) => ({ id: r.id, verdict: r.verdict, detail: r.detail })),
      },
      null,
      2,
    ),
  );
  console.log(
    `\nEVIDENCE-E2E: ${results.filter((r) => r.verdict === "PASS").length} PASS, ${results.filter((r) => r.verdict === "FAIL").length} FAIL, ${results.filter((r) => r.verdict === "BLOCKED").length} BLOCKED, ${results.filter((r) => r.verdict === "LIMIT").length} LIMIT (documented)`,
  );
  if (results.some((r) => r.verdict === "FAIL")) process.exitCode = 1;
}

main().catch((err: unknown) => {
  console.error("\nEVIDENCE-E2E FAILED:", err instanceof Error ? err.message : String(err));
  if (err instanceof Error && err.cause) console.error("cause:", err.cause);
  process.exitCode = 1;
});
