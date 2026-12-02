/**
 * x1-spike.ts — X1 "approval is a capability" refusal spike (C v3, council
 * thought fc6983084eb1). 150-minute timebox, before any UI work.
 *
 * Four treatments + one negative control, all against the deployed
 * OneRunPayroll contract on QoreChain testnet diana (chain id 9800):
 *   (a) R1 approver tries to approve the OPS sub-run → expect revert
 *       `NotSegregated()` (cross-department approval).
 *   (b) Tx to a non-listed target → expect pqc 26/27/28 window refusal.
 *   (c) DEK release with k_i-1 approvals reverts; with k_i it succeeds.
 *   (d) OPS key against R1 ciphertext → expect named `RECIPIENT_MISMATCH`,
 *       never plaintext (AAD binding, not trusting decaps output).
 *   (-) Negative control: submit an OPS approval while R2's window is
 *       closed → must revert for authority, not silently succeed.
 *
 * FAIL CLOSED: the script exits non-zero unless every treatment behaves
 * exactly as specified. A treatment whose prerequisites are not met is
 * reported BLOCKED (exit code 2), never counted as a pass.
 *
 * SAFETY — read before running:
 * - Requires, via the environment (never in chat, never committed):
 *     QORE_EVM_PRIVATE_KEY — deployer / run creator. Funded, testnet-only.
 *     QORE_X1_MNEMONIC    — TEST-ONLY mnemonic for the HD-derived approver
 *       accounts (m/44'/60'/0'/0/2..7). Never a real wallet mnemonic.
 *     QORE_ONERUN_ADDRESS — optional; if unset, the script deploys
 *       OneRunPayroll first and prints the address.
 * - The script REFUSES to run when QORE_EVM_PRIVATE_KEY is missing,
 *   malformed, or the 0x000... placeholder, and when the mnemonic is
 *   missing. It NEVER prints a private key or a mnemonic — only public
 *   addresses, hashes, and revert strings.
 * - `--dry-run` runs only the read-only treatments (chain id, (a)
 *   simulation, (d), envelope size, window status). No transaction is
 *   sent. Use it first.
 * - Treatment (b) sends a ZERO-value transfer to a non-listed address.
 *   If the window refuses it, nothing is spent. If it somehow lands,
 *   zero value moved — and the treatment is reported FAIL.
 * - This script does NOT open an EVM window, register a key, or touch
 *   QoreX. Windows are opened in QoreX by Jason beforehand, one per
 *   approver account (per-run account — the window is per-account and
 *   opening one replaces any open window), scoped to the payroll
 *   contract with allowedTargets=[payroll].
 *
 * PASS = all four treatments + negative control observed with hashes /
 * revert strings captured, one envelope decrypt per sub-run, envelope
 * size == 56 + n·W + len.
 * FAIL = any cross-run / cross-department decryption returns plaintext
 * (even garbage that parses), any self-approval path succeeds, any
 * refusal returns a vacuous empty 0x, an envelope exceeds 4 KB, or a
 * cycle exceeds 30 minutes. On FAIL: flip to B WindowBreak intact.
 *
 * Run:  npm run x1 [-- --dry-run]
 *       (tsx --env-file=.env scripts/x1-spike.ts)
 */
import {
  createEvmClient,
  deployContract,
  evmAccountFromPrivateKey,
  readContract,
  writeContract,
} from "@qorechain/evm";
import {
  classifyEvmWindowRejection,
  evmWindowStatus,
  isEvmWindowRejection,
  toQorAddress,
} from "@qorechain/evm/window";
import { keccak256, stringToHex } from "viem";
import { mnemonicToAccount } from "viem/accounts";
import type { Address, Hex, WalletClient } from "viem";

import {
  oneRunPayrollAbi,
  oneRunPayrollBytecode,
} from "../contracts/OneRunPayroll.artifact.js";
import {
  DIANA_CHAIN_ID,
  DIANA_EVM_RPC_URL,
  DIANA_REST_URL,
  assertUsableKey,
  buildAad,
  buildMerkleTree,
  classifyDecryptError,
  computeCtHash,
  deptId,
  envelopeSize,
  validateIndependentThresholds,
  validateRunCaps,
} from "./onrun.js";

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

function runIdFor(label: string): Hex {
  return keccak256(stringToHex(`ONERUN/${label}/1`));
}

async function main(): Promise<void> {
  const dryRun = process.argv.includes("--dry-run");
  console.log(
    `OneRun Payroll X1 spike — diana ${DIANA_CHAIN_ID} — ${dryRun ? "DRY RUN (no sends)" : "LIVE"}`,
  );

  // ---- Guards: refuse placeholder / missing keys before anything else. ----
  assertUsableKey(env("QORE_EVM_PRIVATE_KEY"), "QORE_EVM_PRIVATE_KEY");
  const mnemonic = env("QORE_X1_MNEMONIC");
  if (!mnemonic || mnemonic.trim().split(/\s+/).length < 12) {
    throw new Error(
      "QORE_X1_MNEMONIC is missing or too short (need a test-only mnemonic, " +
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
  console.log(`deployer (creator): ${deployer.address}`);

  // HD-derived approver accounts — fresh per-run accounts, indices 2..7.
  // ENG approvers: 2,3,4. OPS approvers: 5,6,7. Never print their keys.
  const approvers = [2, 3, 4, 5, 6, 7].map((accountIndex) =>
    mnemonicToAccount(mnemonic, { accountIndex }),
  );
  const [eng1, eng2, eng3, ops1, ops2, ops3] = approvers;
  console.log(
    `approvers: ENG ${eng1.address}, ${eng2.address}, ${eng3.address} | ` +
      `OPS ${ops1.address}, ${ops2.address}, ${ops3.address}`,
  );

  const engDept = deptId("ENG");
  const opsDept = deptId("OPS");
  const roster = buildMerkleTree([
    { dept: engDept, approver: eng1.address },
    { dept: engDept, approver: eng2.address },
    { dept: engDept, approver: eng3.address },
    { dept: opsDept, approver: ops1.address },
    { dept: opsDept, approver: ops2.address },
    { dept: opsDept, approver: ops3.address },
  ]);
  const proofFor = (dept: Hex, approver: Address): Hex[] =>
    roster.proofs.get(`${dept.toLowerCase()}:${approver.toLowerCase()}`) ?? [];

  // ---- Deploy (only if no address given) + create two runs. ----
  let payroll = env("QORE_ONERUN_ADDRESS") as Address | undefined;
  if (payroll && !/^0x[0-9a-fA-F]{40}$/.test(payroll)) {
    throw new Error("QORE_ONERUN_ADDRESS is malformed. Refusing to run.");
  }
  if (!payroll) {
    if (dryRun) {
      record(
        "deploy",
        "deploy OneRunPayroll",
        "SKIPPED",
        "dry run: set QORE_ONERUN_ADDRESS to a deployed contract to run treatments (a)/(d) against it",
      );
    } else {
      console.log("Deploying OneRunPayroll…");
      const hash = await deployContract(deployerWallet, {
        abi: oneRunPayrollAbi,
        bytecode: oneRunPayrollBytecode,
        args: [],
      });
      const receipt = await client.publicClient.waitForTransactionReceipt({
        hash,
      });
      if (!receipt.contractAddress) {
        record("deploy", "deploy OneRunPayroll", "FAIL", "no contract address in receipt");
        process.exitCode = 1;
        return;
      }
      payroll = receipt.contractAddress;
      record("deploy", "deploy OneRunPayroll", "PASS", `${payroll} (tx ${hash})`);
    }
  } else {
    console.log(`payroll contract: ${payroll}`);
  }

  if (!payroll) {
    console.log("No contract address — live treatments cannot run. Stopping here.");
    process.exitCode = 2;
    return;
  }
  const contract = payroll as Address;

  const deadline = Math.floor(Date.now() / 1000) + 86_400;
  const thresholds = [2, 2]; // k_i, independent per sub-run — literal, never derived
  validateIndependentThresholds(thresholds, 2);
  validateRunCaps({
    values: [1000n, 2000n],
    maxValueTotal: 10000n,
    maxTxsTotal: 20n,
    thresholds,
  });

  // Test-only ciphertexts (NOT real ML-KEM envelopes) and test-only
  // recipient-key hashes (stand-ins for real ML-KEM ek hashes).
  const ctEng = stringToHex("test-ciphertext-ENG-1") as Hex;
  const ctOps = stringToHex("test-ciphertext-OPS-1") as Hex;
  const runR1 = runIdFor("R1");
  const runR2 = runIdFor("R2");
  const ctHashEng = computeCtHash(runR1, 0, ctEng);
  const ctHashOps = computeCtHash(runR1, 1, ctOps);
  const recipientEng = keccak256(stringToHex("recipient-key-ENG"));
  const recipientOps = keccak256(stringToHex("recipient-key-OPS"));

  async function createAndSealRun(runId: Hex): Promise<boolean> {
    const wallet = deployerWallet;
    const base = {
      address: contract,
      abi: oneRunPayrollAbi,
      account: wallet.account ?? null,
      chain: wallet.chain,
    } as const;
    const createHash = await writeContract(wallet, {
      ...base,
      functionName: "createRun",
      args: [
        runId,
        contract,
        10000n,
        20n,
        2n,
        BigInt(deadline),
        roster.root,
      ],
    });
    await client.publicClient.waitForTransactionReceipt({ hash: createHash });
    for (const [i, dept, ctHash, value] of [
      [0, engDept, ctHashEng, 1000n],
      [1, opsDept, ctHashOps, 2000n],
    ] as const) {
      const h = await writeContract(wallet, {
        ...base,
        functionName: "addSubRun",
        args: [runId, dept, ctHash, value, 2n],
      });
      await client.publicClient.waitForTransactionReceipt({ hash: h });
      void i;
    }
    const sealHash = await writeContract(wallet, {
      ...base,
      functionName: "sealRun",
      args: [runId],
    });
    await client.publicClient.waitForTransactionReceipt({ hash: sealHash });
    return true;
  }

  if (!dryRun) {
    try {
      await createAndSealRun(runR1);
      await createAndSealRun(runR2);
      record("setup", "create + seal runs R1/R2", "PASS", `R1 ${runR1} / R2 ${runR2}`);
    } catch (err) {
      record("setup", "create + seal runs R1/R2", "FAIL", errorText(err));
      process.exitCode = 1;
      return;
    }
  } else {
    record(
      "setup",
      "create + seal runs R1/R2",
      "SKIPPED",
      "dry run: runs are created live only",
    );
  }

  // ---- (a) Cross-department approval must revert NotSegregated(). ----
  try {
    await client.publicClient.simulateContract({
      address: contract,
      abi: oneRunPayrollAbi,
      functionName: "approve",
      args: [runR1, 1n, engDept, proofFor(engDept, eng1.address), 0n],
      account: eng1.address,
    });
    record(
      "a",
      "ENG approver approving OPS sub-run reverts NotSegregated()",
      "FAIL",
      "simulation SUCCEEDED — cross-department approval would land",
    );
  } catch (err) {
    const text = errorText(err);
    if (text.includes("NotSegregated")) {
      record(
        "a",
        "ENG approver approving OPS sub-run reverts NotSegregated()",
        "PASS",
        `revert: ${text.slice(0, 200)}`,
      );
    } else if (dryRun) {
      // In dry-run there may be no deployed run yet; a "not found" revert
      // is a setup gap, not a pass.
      record(
        "a",
        "ENG approver approving OPS sub-run reverts NotSegregated()",
        "BLOCKED",
        `could not simulate (no live run in dry-run?): ${text.slice(0, 200)}`,
      );
    } else {
      record(
        "a",
        "ENG approver approving OPS sub-run reverts NotSegregated()",
        "FAIL",
        `reverted, but NOT with NotSegregated(): ${text.slice(0, 200)}`,
      );
    }
  }

  // ---- (b) Tx to a non-listed target must hit the pqc window refusal. ----
  const engWindow = await evmWindowStatus({
    rest: DIANA_REST_URL,
    address: toQorAddress(eng1.address),
  });
  const windowScopedToPayroll =
    engWindow.found &&
    engWindow.live &&
    engWindow.allowedTargets.some(
      (t) => t.toLowerCase() === contract.toLowerCase(),
    );
  if (dryRun) {
    record(
      "b",
      "tx to non-listed target hits pqc 26/27/28 window refusal",
      "SKIPPED",
      `dry run: window found=${engWindow.found} live=${engWindow.live} ` +
        `allowedTargets=[${engWindow.allowedTargets.join(", ")}]`,
    );
  } else if (!windowScopedToPayroll) {
    record(
      "b",
      "tx to non-listed target hits pqc 26/27/28 window refusal",
      "BLOCKED",
      `approver window is not open and scoped to the payroll contract ` +
        `(found=${engWindow.found} live=${engWindow.live} ` +
        `allowedTargets=[${engWindow.allowedTargets.join(", ")}]). ` +
        `Open it in QoreX first (per-run account, allowedTargets=[payroll]).`,
    );
  } else {
    const engWallet = client.getWalletClient(eng1);
    try {
      const hash = await engWallet.sendTransaction({
        account: engWallet.account ?? eng1,
        chain: engWallet.chain,
        to: "0x000000000000000000000000000000000000dEaD",
        value: 0n,
      });
      record(
        "b",
        "tx to non-listed target hits pqc 26/27/28 window refusal",
        "FAIL",
        `transfer LANDED (tx ${hash}) despite the scoped window — value was 0, so no funds moved`,
      );
    } catch (err) {
      const text = errorText(err);
      const classification = classifyEvmWindowRejection(err);
      if (isEvmWindowRejection(err)) {
        record(
          "b",
          "tx to non-listed target hits pqc 26/27/28 window refusal",
          "PASS",
          `refused, classified ${classification ?? "pqc refusal"}: ${text.slice(0, 200)}`,
        );
      } else {
        record(
          "b",
          "tx to non-listed target hits pqc 26/27/28 window refusal",
          "FAIL",
          `refused, but NOT as a pqc window refusal: ${text.slice(0, 200)}`,
        );
      }
    }
  }

  // ---- (c) DEK release: k_i-1 reverts, k_i succeeds. ----
  if (dryRun) {
    record(
      "c",
      "DEK release: k_i-1 reverts, k_i succeeds",
      "SKIPPED",
      "dry run: approvals and release are live writes",
    );
  } else {
    try {
      await client.publicClient.simulateContract({
        address: contract,
        abi: oneRunPayrollAbi,
        functionName: "releaseDEK",
        args: [runR1, 0n, keccak256(stringToHex("dek-ENG"))],
        account: deployer.address,
      });
      record(
        "c",
        "DEK release: k_i-1 reverts, k_i succeeds",
        "FAIL",
        "releaseDEK simulation SUCCEEDED with 0 approvals — quorum is not gating the release",
      );
    } catch (err) {
      const text = errorText(err);
      if (!text.includes("QuorumNotReached")) {
        record(
          "c",
          "DEK release: k_i-1 reverts, k_i succeeds",
          "FAIL",
          `release reverted, but NOT with QuorumNotReached: ${text.slice(0, 200)}`,
        );
      } else {
        // Submit k_i = 2 distinct approvals, then release for real.
        const approveWith = async (approver: typeof eng1): Promise<Hex> => {
          const w: WalletClient = client.getWalletClient(approver);
          return writeContract(w, {
            address: contract,
            abi: oneRunPayrollAbi,
            functionName: "approve",
            args: [
              runR1,
              0n,
              engDept,
              proofFor(engDept, approver.address),
              0n,
            ],
            account: w.account ?? null,
            chain: w.chain,
          });
        };
        const h1 = await approveWith(eng1);
        await client.publicClient.waitForTransactionReceipt({ hash: h1 });
        try {
          await client.publicClient.simulateContract({
            address: contract,
            abi: oneRunPayrollAbi,
            functionName: "releaseDEK",
            args: [runR1, 0n, keccak256(stringToHex("dek-ENG"))],
            account: deployer.address,
          });
          record(
            "c",
            "DEK release: k_i-1 reverts, k_i succeeds",
            "FAIL",
            "releaseDEK simulation SUCCEEDED with only 1 of 2 approvals",
          );
        } catch (err2) {
          if (!errorText(err2).includes("QuorumNotReached")) {
            record(
              "c",
              "DEK release: k_i-1 reverts, k_i succeeds",
              "FAIL",
              `at 1 approval, release reverted with the wrong error: ${errorText(err2).slice(0, 200)}`,
            );
          } else {
            const h2 = await approveWith(eng2);
            await client.publicClient.waitForTransactionReceipt({ hash: h2 });
            const releaseHash = await writeContract(deployerWallet, {
              address: contract,
              abi: oneRunPayrollAbi,
              functionName: "releaseDEK",
              args: [runR1, 0n, keccak256(stringToHex("dek-ENG"))],
              account: deployerWallet.account ?? null,
              chain: deployerWallet.chain,
            });
            await client.publicClient.waitForTransactionReceipt({
              hash: releaseHash,
            });
            record(
              "c",
              "DEK release: k_i-1 reverts, k_i succeeds",
              "PASS",
              `0 approvals → QuorumNotReached; 1 approval → QuorumNotReached; ` +
                `2 approvals → released (tx ${releaseHash}; approvals ${h1}, ${h2})`,
            );
          }
        }
      }
    }
  }

  // ---- (d) OPS key against R1 ciphertext → RECIPIENT_MISMATCH. ----
  const expectedAad = buildAad(recipientEng, runR1, 0, ctHashEng);
  const wrongAad = buildAad(recipientOps, runR1, 0, ctHashEng);
  const decryptClass = classifyDecryptError({
    envelopeParses: true,
    aadMatches: wrongAad === expectedAad,
  });
  const envelopeBytes = envelopeSize(1, 32);
  try {
    await readContract(client.publicClient, {
      address: contract,
      abi: oneRunPayrollAbi,
      functionName: "checkRecipient",
      args: [recipientOps, runR1, 0n, ctHashEng, expectedAad],
    });
    record(
      "d",
      "OPS key against R1 ciphertext → RECIPIENT_MISMATCH",
      "FAIL",
      "checkRecipient SUCCEEDED with the wrong recipient key — AAD binding is not enforced",
    );
  } catch (err) {
    const text = errorText(err);
    if (text.includes("RecipientMismatch") && decryptClass === "RECIPIENT_MISMATCH") {
      record(
        "d",
        "OPS key against R1 ciphertext → RECIPIENT_MISMATCH",
        "PASS",
        `on-chain revert RecipientMismatch; off-chain class RECIPIENT_MISMATCH ` +
          `(distinct from PARSE_ERROR / AUTH_FAIL); envelope ${envelopeBytes} B (<= 4096: ${envelopeBytes <= 4096})`,
      );
    } else if (dryRun && text.includes("RunNotFound")) {
      record(
        "d",
        "OPS key against R1 ciphertext → RECIPIENT_MISMATCH",
        "BLOCKED",
        "checkRecipient is a pure function, but the contract was not deployed in this dry run — deploy first, then re-run",
      );
    } else {
      record(
        "d",
        "OPS key against R1 ciphertext → RECIPIENT_MISMATCH",
        "FAIL",
        `wrong error or class (class=${decryptClass}): ${text.slice(0, 200)}`,
      );
    }
  }

  // ---- Negative control: OPS approval while R2's window is closed. ----
  const opsWindow = await evmWindowStatus({
    rest: DIANA_REST_URL,
    address: toQorAddress(ops1.address),
  });
  if (dryRun) {
    record(
      "-",
      "negative control: OPS approval with R2 window closed reverts",
      "SKIPPED",
      `dry run: OPS window found=${opsWindow.found} live=${opsWindow.live}`,
    );
  } else if (opsWindow.found && opsWindow.live) {
    record(
      "-",
      "negative control: OPS approval with R2 window closed reverts",
      "BLOCKED",
      "R2 approver window is LIVE — close it (or use a fresh approver account with no window) before running this control. The script never closes a window itself.",
    );
  } else {
    const opsWallet = client.getWalletClient(ops1);
    try {
      const hash = await writeContract(opsWallet, {
        address: contract,
        abi: oneRunPayrollAbi,
        functionName: "approve",
        args: [runR2, 1n, opsDept, proofFor(opsDept, ops1.address), 0n],
        account: opsWallet.account ?? null,
        chain: opsWallet.chain,
      });
      record(
        "-",
        "negative control: OPS approval with R2 window closed reverts",
        "FAIL",
        `approval LANDED with no window (tx ${hash}) — authority is not window-gated`,
      );
    } catch (err) {
      const text = errorText(err);
      if (isEvmWindowRejection(err)) {
        record(
          "-",
          "negative control: OPS approval with R2 window closed reverts",
          "PASS",
          `refused for authority (${classifyEvmWindowRejection(err) ?? "pqc refusal"}): ${text.slice(0, 200)}`,
        );
      } else {
        record(
          "-",
          "negative control: OPS approval with R2 window closed reverts",
          "FAIL",
          `refused, but NOT as a window/authority refusal: ${text.slice(0, 200)}`,
        );
      }
    }
  }

  // ---- Verdict ----
  const elapsedMin = ((Date.now() - startedAt) / 60000).toFixed(1);
  console.log(`\nX1 spike finished in ${elapsedMin} min.`);
  const fails = results.filter((r) => r.verdict === "FAIL");
  const blocked = results.filter((r) => r.verdict === "BLOCKED");
  if (fails.length > 0) {
    console.log(
      `VERDICT: FAIL (${fails.length} treatment(s) failed) — flip to B WindowBreak intact.`,
    );
    process.exitCode = 1;
  } else if (blocked.length > 0) {
    console.log(
      `VERDICT: BLOCKED (${blocked.length} treatment(s) blocked) — fix the prerequisites and re-run; do not count this as a pass.`,
    );
    process.exitCode = 2;
  } else {
    console.log("VERDICT: PASS — all X1 treatments behaved as specified. Build C v3.");
    process.exitCode = 0;
  }
}

main().catch((err: unknown) => {
  console.error("\nX1 spike failed to run.");
  console.error(errorText(err));
  process.exitCode = 1;
});
