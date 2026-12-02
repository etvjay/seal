/**
 * onrun.ts — pure, off-chain logic for OneRun Payroll (C v3).
 *
 * Everything here is deterministic and testable without a node, a key, or
 * any testnet spend. It mirrors the on-chain rules in
 * contracts/OneRunPayroll.sol exactly where the two must agree (Merkle
 * leaves/proofs, ctHash, AAD, EIP-712 approval digest, envelope size).
 *
 * Honesty boundaries carried over from the council record:
 * - No HKDF anywhere. Per-sub-run thresholds k_i are supplied
 *   independently; there is no key derivation in this file.
 * - ML-KEM decapsulation under a wrong key returns pseudo-random garbage,
 *   not an error (FIPS 203 implicit rejection). A cross-department
 *   "refusal" is therefore only ever claimed via the AAD binding check
 *   (classifyDecryptError), never by trusting decaps output.
 * - The EVM window is per-ACCOUNT. This file says "per-run account",
 *   never "per-run window".
 * - The window does not bound ERC-20 amounts (token transfers carry zero
 *   declared value). Value caps are contract-level, keyed by runId.
 */
import { encodePacked, keccak256, stringToHex } from "viem";
import type { Address, Hex } from "viem";

export const DIANA_CHAIN_ID = 9800;
export const DIANA_CHAIN_ID_HEX = "0x2648" as const;
export const DIANA_EVM_RPC_URL = "https://evm-testnet.qore.host";
export const DIANA_REST_URL = "https://api-testnet.qore.host";

/** QoreSeal envelope size: 56 + n·W + len (W ≈ 1632 B ML-KEM, 1664 B hybrid). */
export const ENVELOPE_BASE_BYTES = 56;
export const ENVELOPE_W_ML_KEM_BYTES = 1632;
export const ENVELOPE_W_HYBRID_BYTES = 1664;
export const ENVELOPE_MAX_BYTES = 4096;

export function envelopeSize(
  nRecipients: number,
  payloadLenBytes: number,
  hybrid = false,
): number {
  const w = hybrid ? ENVELOPE_W_HYBRID_BYTES : ENVELOPE_W_ML_KEM_BYTES;
  return ENVELOPE_BASE_BYTES + nRecipients * w + payloadLenBytes;
}

/** Department id: keccak256 of the department label, e.g. "ENG" / "OPS". */
export function deptId(dept: string): Hex {
  return keccak256(stringToHex(dept));
}

/** ctHash_i = keccak256(runId || i || ct). Ciphertext stays off-chain. */
export function computeCtHash(runId: Hex, i: number, ct: Hex): Hex {
  return keccak256(
    encodePacked(["bytes32", "uint256", "bytes"], [runId, BigInt(i), ct]),
  );
}

/**
 * AAD = recipientKeyHash || runId || i || ctHash_i, hashed for on-chain use.
 * A wrong recipient key yields a different AAD — never a valid decryption.
 */
export function buildAad(
  recipientKeyHash: Hex,
  runId: Hex,
  i: number,
  ctHash: Hex,
): Hex {
  return keccak256(
    encodePacked(
      ["bytes32", "bytes32", "uint256", "bytes32"],
      [recipientKeyHash, runId, BigInt(i), ctHash],
    ),
  );
}

// ---- Merkle roster (sorted-pair, matching the contract) ----

export function merkleLeaf(dept: Hex, approver: Address): Hex {
  return keccak256(
    encodePacked(["bytes32", "address"], [dept, approver]),
  );
}

function sortPair(a: Hex, b: Hex): [Hex, Hex] {
  return a.toLowerCase() <= b.toLowerCase() ? [a, b] : [b, a];
}

/** Build a Merkle tree over (deptId, approver) leaves. Returns root + proofs. */
export function buildMerkleTree(
  leaves: Array<{ dept: Hex; approver: Address }>,
): { root: Hex; proofs: Map<string, Hex[]> } {
  if (leaves.length === 0) throw new Error("roster must not be empty");
  const leafHashes = leaves.map((l) => merkleLeaf(l.dept, l.approver));
  const proofs = new Map<string, Hex[]>();
  let level = leafHashes;
  const levels: Hex[][] = [level];
  while (level.length > 1) {
    const next: Hex[] = [];
    for (let j = 0; j < level.length; j += 2) {
      const left = level[j];
      const right = level[j + 1] ?? left;
      const [a, b] = sortPair(left, right);
      next.push(keccak256(encodePacked(["bytes32", "bytes32"], [a, b])));
    }
    levels.push(next);
    level = next;
  }
  const root = levels[levels.length - 1][0];
  leaves.forEach((leaf, idx) => {
    const proof: Hex[] = [];
    let pos = idx;
    for (let depth = 0; depth < levels.length - 1; depth++) {
      const lvl = levels[depth];
      const sibling = pos % 2 === 0 ? lvl[pos + 1] ?? lvl[pos] : lvl[pos - 1];
      proof.push(sibling);
      pos = Math.floor(pos / 2);
    }
    proofs.set(`${leaf.dept.toLowerCase()}:${leaf.approver.toLowerCase()}`, proof);
  });
  return { root, proofs };
}

export function verifyMerkleProof(
  proof: Hex[],
  root: Hex,
  dept: Hex,
  approver: Address,
): boolean {
  let computed = merkleLeaf(dept, approver);
  for (const el of proof) {
    const [a, b] = sortPair(computed, el);
    computed = keccak256(encodePacked(["bytes32", "bytes32"], [a, b]));
  }
  return computed.toLowerCase() === root.toLowerCase();
}

// ---- EIP-712 approval digest (mirrors the contract) ----

export function eip712DomainSeparator(
  chainId: number,
  verifyingContract: Address,
): Hex {
  const domainTypehash = keccak256(
    stringToHex(
      "EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)",
    ),
  );
  return keccak256(
    encodePacked(
      ["bytes32", "bytes32", "bytes32", "uint256", "address"],
      [
        domainTypehash,
        keccak256(stringToHex("OneRunPayroll")),
        keccak256(stringToHex("1")),
        BigInt(chainId),
        verifyingContract,
      ],
    ),
  );
}

export function approvalDigest(
  domainSeparator: Hex,
  runId: Hex,
  i: number,
  ctHash: Hex,
  nonce: number,
  deadline: number,
): Hex {
  const approvalTypehash = keccak256(
    stringToHex(
      "Approval(bytes32 purpose,bytes32 runId,uint256 i,bytes32 ctHash,uint256 nonce,uint256 deadline)",
    ),
  );
  const purpose = keccak256(stringToHex("PURPOSE_DEK_RELEASE"));
  const structHash = keccak256(
    encodePacked(
      ["bytes32", "bytes32", "bytes32", "uint256", "bytes32", "uint256", "uint256"],
      [
        approvalTypehash,
        purpose,
        runId,
        BigInt(i),
        ctHash,
        BigInt(nonce),
        BigInt(deadline),
      ],
    ),
  );
  return keccak256(
    encodePacked(
      ["bytes", "bytes32", "bytes32"],
      ["0x1901" as Hex, domainSeparator, structHash],
    ),
  );
}

// ---- Decryption error classification ----

export type DecryptErrorClass =
  | "RECIPIENT_MISMATCH"
  | "PARSE_ERROR"
  | "AUTH_FAIL";

/**
 * Classify a failed cross-department decrypt. Never trust decaps output:
 * a wrong ML-KEM key returns garbage, so the only honest refusal signal is
 * the AAD binding. Distinct classes, by design:
 * - PARSE_ERROR: the envelope itself does not parse.
 * - RECIPIENT_MISMATCH: the AAD binding (recipientKeyHash || runId || i ||
 *   ctHash_i) does not match — the wrong department's key was tried.
 * - AUTH_FAIL: the envelope parses and the AAD matches, but AEAD
 *   authentication fails (garbage from a wrong-key decaps).
 */
export function classifyDecryptError(args: {
  envelopeParses: boolean;
  aadMatches: boolean;
}): DecryptErrorClass {
  if (!args.envelopeParses) return "PARSE_ERROR";
  if (!args.aadMatches) return "RECIPIENT_MISMATCH";
  return "AUTH_FAIL";
}

// ---- Run caps (pure mirror of the contract's checks) ----

export function validateRunCaps(args: {
  values: bigint[];
  maxValueTotal: bigint;
  maxTxsTotal: bigint;
  thresholds: number[];
}): void {
  if (args.values.length === 0 || args.values.length > 16) {
    throw new Error("run must have 1-16 sub-runs");
  }
  if (args.values.some((v) => v <= 0n)) {
    throw new Error("every sub-run value must be > 0");
  }
  if (args.thresholds.some((k) => k < 1 || k > 16)) {
    throw new Error("every threshold k_i must be 1-16");
  }
  const total = args.values.reduce((a, b) => a + b, 0n);
  if (total > args.maxValueTotal) {
    throw new Error("sum of sub-run values exceeds maxValueTotal");
  }
  if (args.maxTxsTotal <= 0n) throw new Error("maxTxsTotal must be > 0");
}

/**
 * Validate per-sub-run thresholds k_i. They are supplied independently —
 * this function only checks the list; it derives nothing from a shared
 * key, and there is intentionally no HKDF (or any) derivation helper
 * in this codebase.
 */
export function validateIndependentThresholds(
  thresholds: number[],
  nSubRuns: number,
): void {
  if (thresholds.length !== nSubRuns) {
    throw new Error("one independent k_i per sub-run is required");
  }
  validateRunCaps({
    values: thresholds.map(() => 1n),
    maxValueTotal: 1n << 60n,
    maxTxsTotal: 1n << 60n,
    thresholds,
  });
}

// ---- Key guards (never print a key) ----

export const PLACEHOLDER_KEY =
  "0x0000000000000000000000000000000000000000000000000000000000000000";

/** True when the value is missing, malformed, or the 0x000... placeholder. */
export function isUnusableKey(value: string | undefined): boolean {
  if (!value) return true;
  if (value === PLACEHOLDER_KEY) return true;
  if (!/^0x[0-9a-fA-F]{64}$/.test(value)) return true;
  if (/^0x0+$/.test(value)) return true;
  return false;
}

/**
 * Throw without ever including the key value in the message. Call this
 * before any signing, deploying, or spending.
 */
export function assertUsableKey(
  value: string | undefined,
  envName: string,
): asserts value is string {
  if (isUnusableKey(value)) {
    throw new Error(
      `${envName} is missing, malformed, or the 0x000... placeholder. ` +
        `Provide a funded key via secure entry (never in chat). ` +
        `Refusing to run.`,
    );
  }
}
