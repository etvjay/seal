/**
 * live-setup.ts — one-shot setup for the funded Hybrid Activation Window
 * falsification run on diana testnet. TESTNET ONLY (chain 9800).
 *
 * Does, in order:
 *  1. Register ML-DSA-87 keys (canonical, mnemonic-derived) for deployer,
 *     operator, confirmer — deployer first (it holds the funds), then split
 *     10 QOR each to operator/confirmer, then register theirs.
 *  2. Open an UNSCOPED EVM window for the deployer, deploy
 *     HybridActivationWindow, then open SCOPED windows
 *     (allowedTargets=[contract]) for deployer + operator.
 *  3. Sign the confirmer's ML-DSA-87 confirmations over the epoch-1
 *     activation digest (nonce 0) and the re-proof digest (epoch 3,
 *     nonce 1 — the exact sequence the fusion spike runs), verify them
 *     locally with pqcVerify, and write .env.fusion (chmod 600) for the
 *     spike.
 *
 * NATIVE-LANE SIGNING — read before changing:
 * - Unified accounts are eth-native: the native address is the bech32
 *   form of the 20-byte EVM address, and the signer-info pubkey type is
 *   /cosmos.evm.crypto.v1.ethsecp256k1.PubKey. Two SDK paths get this
 *   WRONG and must NOT be used here:
 *   (a) directSignerFromPrivateKey = DirectSecp256k1Wallet: derives the
 *       standard cosmos ripemd160 address (qor1xcst...), which does not
 *       exist on chain.
 *   (b) TxClient (connectTx) hybrid builder: encodes the signer pubkey
 *       as /cosmos.crypto.secp256k1.PubKey, so the chain derives the
 *       ripemd160 address and refuses the tx with "pubKey does not
 *       match signer address". (The classical registration tx happened
 *       to work through it; the first hybrid bankSend did not.)
 * - The correct path is EthNativeSigner over a manually built
 *   UnifiedAccount (deriveUnifiedAccount uses a different HD path for
 *   index > 0 than the viem derivation the wallet set was created with),
 *   broadcasting via a StargateClient transport.
 *
 * NEVER prints a private key, mnemonic, or signature/pubkey VALUE — only
 * addresses, tx hashes, and booleans. Keys are read from
 * .testnet-keys.json (chmod 600, test-only fresh mnemonic).
 *
 * Run: npx tsx scripts/live-setup.ts
 */
import fs from "node:fs";
import { secp256k1 } from "@noble/curves/secp256k1";
import { StargateClient } from "@cosmjs/stargate";
import { keccak256, stringToHex } from "viem";
import {
  CHAIN_UPGRADE_V3_2_3,
  EthNativeSigner,
  addressesFrom20,
  buildRegisterPqcKeyMsg,
  derivePqcCanonical,
  fetchEvmWindow,
  fetchPqcStatus,
  isRegisteredPqcKey,
  isUpgradeApplied,
  openEvmWindowMsg,
  pqcSign,
  pqcVerify,
  recommendedGasPriceUqor,
  signProofOfPossession,
  toBase,
  toHex,
  type UnifiedAccount,
} from "@qorechain/sdk";
import { createEvmClient, deployContract, evmAccountFromPrivateKey } from "@qorechain/evm";
import { DIANA_CHAIN_ID, DIANA_EVM_RPC_URL, DIANA_REST_URL, fusionActivationDigest } from "./fusion.js";
import {
  hybridActivationWindowAbi,
  hybridActivationWindowBytecode,
} from "../contracts/HybridActivationWindow.artifact.js";

const REST = DIANA_REST_URL;
const RPC = "https://rpc-testnet.qore.host";
const CHAIN_ID = "qorechain-diana";
const KEYS_FILE = new URL("../.testnet-keys.json", import.meta.url);

function hexBytes(hex: string): Uint8Array {
  const h = hex.startsWith("0x") ? hex.slice(2) : hex;
  return new Uint8Array(Buffer.from(h, "hex"));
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

interface StoredAccount {
  index: number;
  address0x: string;
  qor1: string;
  privateKey: string;
}

async function main(): Promise<void> {
  const keys = JSON.parse(fs.readFileSync(KEYS_FILE, "utf8")) as {
    mnemonic: string;
    accounts: Record<string, StoredAccount>;
  };
  const mnemonic = keys.mnemonic;
  const deployer = keys.accounts.deployer;
  const operator = keys.accounts.operator;
  const confirmer = keys.accounts.confirmer;

  // Build UnifiedAccounts from the stored viem-derived wallet set.
  // deriveUnifiedAccount is NOT used: for index > 0 its HD path differs
  // from viem's m/44'/60'/0'/0/{index}, which is how these keys were made
  // and how the fusion spike derives them.
  const unified = (acct: StoredAccount): UnifiedAccount => {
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
  const deployerU = unified(deployer);
  const operatorU = unified(operator);
  const confirmerU = unified(confirmer);
  for (const [name, u] of Object.entries({ deployer: deployerU, operator: operatorU, confirmer: confirmerU })) {
    console.log(`${name}: ${u.evm} / ${u.cosmos}`);
  }

  const transport = await StargateClient.connect(RPC);
  console.log(`transport: connected to ${RPC}`);

  let gasPrice = "1";
  try {
    gasPrice = await recommendedGasPriceUqor({ rest: REST });
  } catch (err) {
    console.log(`recommendedGasPriceUqor failed (${(err as Error).message}), using 1 uqor/gas`);
  }
  console.log(`gas price: ${gasPrice} uqor/gas`);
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
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ): Promise<string> => {
    const { accountNumber, sequence } = await seqOf(sender);
    const res = await signer.signAndBroadcast(transport as never, {
      chainId: CHAIN_ID,
      accountNumber,
      sequence,
      fee: feeFor(gas),
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      messages: messages as any,
    });
    console.log(`${label}: tx ${res.transactionHash} (height ${res.height}, gasUsed ${res.gasUsed})`);
    return res.transactionHash;
  };

  // 1. Register keys (idempotent: skip if already registered with this key).
  const register = async (acct: StoredAccount, u: UnifiedAccount, name: string): Promise<void> => {
    const status = await fetchPqcStatus({ rest: REST, address: acct.qor1 });
    if (status.registered) {
      const match = isRegisteredPqcKey(status, u.pqc.publicKey);
      console.log(`${name} key: already registered (keyVerified=${match}) possessionProven=${status.possessionProven}`);
      if (match !== true || !status.possessionProven) {
        throw new Error(`${name}: registered key does not match the canonical key or possession not proven`);
      }
      return;
    }
    const applied = await isUpgradeApplied({ rest: REST, upgrade: CHAIN_UPGRADE_V3_2_3 });
    const proofOfPossession = applied
      ? signProofOfPossession({ chainId: CHAIN_ID, account: acct.qor1, keypair: u.pqc })
      : undefined;
    const msg = buildRegisterPqcKeyMsg(acct.qor1, { pqcKeypair: u.pqc, proofOfPossession });
    const signer = new EthNativeSigner(u, { signMode: "classical", rest: REST });
    await sendNative(signer, acct.qor1, [msg], 500_000, `${name} key registration`);
    const after = await fetchPqcStatus({ rest: REST, address: acct.qor1 });
    console.log(`${name} key: registered=${after.registered} possessionProven=${after.possessionProven}`);
    if (!after.registered || !after.possessionProven) {
      throw new Error(`${name}: pqc status not registered+possessionProven after registration`);
    }
  };

  console.log("\n-- register deployer key --");
  await register(deployer, deployerU, "deployer");

  // 2. Split 10 QOR each to operator + confirmer (hybrid-signed).
  console.log("\n-- split 10 QOR to operator + confirmer --");
  const deployerHybrid = new EthNativeSigner(deployerU, { rest: REST });
  for (const [name, acct] of Object.entries({ operator, confirmer })) {
    const { accountNumber, sequence } = await seqOf(deployer.qor1);
    const res = await deployerHybrid.bankSend(
      transport as never,
      acct.qor1,
      [{ denom: "uqor", amount: toBase("10") }],
      { chainId: CHAIN_ID, accountNumber, sequence, fee: feeFor(400_000) },
    );
    console.log(`split -> ${name}: tx ${res.transactionHash}`);
  }
  for (const [name, acct] of Object.entries({ deployer, operator, confirmer })) {
    console.log(`${name} uqor balance: ${await uqorBalance(acct.qor1)}`);
  }

  // 3. Register operator + confirmer keys (now funded).
  console.log("\n-- register operator + confirmer keys --");
  await register(operator, operatorU, "operator");
  await register(confirmer, confirmerU, "confirmer");

  // 4. Unscoped window for the deployer, then deploy.
  console.log("\n-- open UNSCOPED window for deployer --");
  const winMsg = openEvmWindowMsg({ sender: deployer.qor1, blocks: 17280, maxTxs: 50, maxValue: "10000000" });
  await sendNative(deployerHybrid, deployer.qor1, [winMsg], 400_000, "deployer window (unscoped)");
  const dw = await fetchEvmWindow({ rest: REST, address: deployer.qor1 });
  console.log(`deployer window: live=${dw.live} remainingTxs=${dw.remainingTxs} remainingValue=${dw.remainingValue}`);
  if (!dw.live) throw new Error("deployer window not live after opening");

  console.log("\n-- deploy HybridActivationWindow --");
  const evmClient = await createEvmClient({ endpoints: { evmRpc: DIANA_EVM_RPC_URL } });
  const deployerEvm = evmAccountFromPrivateKey(deployer.privateKey as `0x${string}`);
  const deployerWallet = evmClient.getWalletClient(deployerEvm);
  const deployHash = await deployContract(deployerWallet, {
    abi: hybridActivationWindowAbi,
    bytecode: hybridActivationWindowBytecode,
    args: [],
  });
  const receipt = await evmClient.publicClient.waitForTransactionReceipt({ hash: deployHash });
  const contract = receipt.contractAddress;
  if (!contract) throw new Error("deploy receipt has no contract address");
  console.log(`contract deployed: ${contract} (tx ${deployHash})`);

  // 5. Confirmer signatures over the exact digests the spike will use.
  const blockId = keccak256(stringToHex("FUSION/BLOCK/1"));
  const digest1 = fusionActivationDigest(DIANA_CHAIN_ID, contract, blockId, 1, 0);
  const digest2 = fusionActivationDigest(DIANA_CHAIN_ID, contract, blockId, 3, 1);
  const sig1 = pqcSign(confirmerU.pqc.secretKey, hexBytes(digest1));
  const sig2 = pqcSign(confirmerU.pqc.secretKey, hexBytes(digest2));
  const ok1 = pqcVerify(confirmerU.pqc.publicKey, hexBytes(digest1), sig1);
  const ok2 = pqcVerify(confirmerU.pqc.publicKey, hexBytes(digest2), sig2);
  console.log(
    `confirmer signatures: local pqcVerify epoch1=${ok1} epoch3=${ok2} (pubkey ${confirmerU.pqc.publicKey.length} bytes, sig ${sig1.length}/${sig2.length} bytes)`,
  );
  if (!ok1 || !ok2) throw new Error("local pqcVerify of confirmer signatures failed — do not proceed");

  // 6. Write .env.fusion (chmod 600) for the spike.
  const envFusion = [
    `QORE_EVM_RPC_URL=${DIANA_EVM_RPC_URL}`,
    `QORE_EVM_PRIVATE_KEY=${deployer.privateKey}`,
    `QORE_FUSION_MNEMONIC=${mnemonic}`,
    `QORE_FUSION_ADDRESS=${contract}`,
    `QORE_FUSION_CONFIRM_PUBKEY=${toHex(confirmerU.pqc.publicKey)}`,
    `QORE_FUSION_CONFIRM_SIG=${toHex(sig1)}`,
    `QORE_FUSION_CONFIRM_SIG_2=${toHex(sig2)}`,
    "",
  ].join("\n");
  const envPath = new URL("../.env.fusion", import.meta.url);
  fs.writeFileSync(envPath, envFusion, { mode: 0o600 });
  console.log(".env.fusion written (chmod 600)");

  // 7. Scoped windows for deployer + operator (deploy first, then scope).
  console.log("\n-- open SCOPED windows (allowedTargets=[contract]) --");
  const openScoped = async (u: UnifiedAccount, sender: string, maxTxs: number, maxValue: string, name: string) => {
    const signer = new EthNativeSigner(u, { rest: REST });
    const msg = openEvmWindowMsg({ sender, blocks: 17280, maxTxs, maxValue, allowedTargets: [contract] });
    await sendNative(signer, sender, [msg], 400_000, `${name} window (scoped)`);
    const w = await fetchEvmWindow({ rest: REST, address: sender });
    console.log(
      `${name} scoped window: live=${w.live} remainingTxs=${w.remainingTxs} allowedTargets=[${w.allowedTargets.join(", ")}]`,
    );
    if (!w.live || w.allowedTargets.length !== 1 || w.allowedTargets[0].toLowerCase() !== contract.toLowerCase()) {
      throw new Error(`${name}: scoped window not live/scoped to contract`);
    }
  };
  await openScoped(deployerU, deployer.qor1, 50, "10000000", "deployer");
  await openScoped(operatorU, operator.qor1, 20, "1000000", "operator");

  console.log("\nSETUP COMPLETE — ready to run: npx tsx --env-file=.env.fusion scripts/fusion-spike.ts");
  console.log(`contract: ${contract}`);
  console.log(`deployer: ${deployer.address0x} | operator: ${operator.address0x} | confirmer: ${confirmer.address0x}`);
}

main().catch((err: unknown) => {
  console.error("\nLIVE SETUP FAILED:", err instanceof Error ? err.message : String(err));
  if (err instanceof Error && err.cause) console.error("cause:", err.cause);
  process.exitCode = 1;
});
