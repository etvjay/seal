/**
 * onrun.test.ts — local tests for OneRun Payroll (C v3).
 *
 * Runs fully off-chain with no node, no key, and no testnet spend:
 *   npm test        (tsx --test scripts/onrun.test.ts)
 *
 * What is tested here is the pure logic the X1 spike depends on
 * (Merkle roster, ctHash, AAD, EIP-712 digest, envelope size, error
 * classification, key guards, run caps) plus the honesty invariants
 * (no HKDF derivation anywhere, "per-run account" language only).
 * The contract itself is verified by solc compilation (see README);
 * live contract behaviour is what the X1 spike checks on testnet.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { keccak256, stringToHex } from "viem";
import type { Hex } from "viem";

import {
  DIANA_CHAIN_ID,
  PLACEHOLDER_KEY,
  approvalDigest,
  assertUsableKey,
  buildAad,
  buildMerkleTree,
  classifyDecryptError,
  computeCtHash,
  deptId,
  eip712DomainSeparator,
  envelopeSize,
  isUnusableKey,
  validateIndependentThresholds,
  validateRunCaps,
  verifyMerkleProof,
} from "./onrun.js";
import {
  oneRunPayrollAbi,
  oneRunPayrollBytecode,
} from "../contracts/OneRunPayroll.artifact.js";

const ENG = deptId("ENG");
const OPS = deptId("OPS");
const RUN = keccak256(stringToHex("ONERUN/R1/1"));
const CT = stringToHex("test-ciphertext-ENG-1") as Hex;
const RECIPIENT_ENG = keccak256(stringToHex("recipient-key-ENG"));
const RECIPIENT_OPS = keccak256(stringToHex("recipient-key-OPS"));
const APPROVER_A = "0x1111111111111111111111111111111111111111" as const;
const APPROVER_B = "0x2222222222222222222222222222222222222222" as const;

describe("departments and commitments", () => {
  it("dept ids are deterministic and distinct", () => {
    assert.equal(deptId("ENG"), ENG);
    assert.notEqual(ENG, OPS);
  });

  it("ctHash binds runId, index and ciphertext", () => {
    const a = computeCtHash(RUN, 0, CT);
    assert.notEqual(a, computeCtHash(RUN, 1, CT));
    assert.notEqual(a, computeCtHash(RUN, 0, stringToHex("other") as Hex));
    assert.equal(a, computeCtHash(RUN, 0, CT));
  });

  it("AAD differs for the wrong recipient key", () => {
    const ctHash = computeCtHash(RUN, 0, CT);
    const good = buildAad(RECIPIENT_ENG, RUN, 0, ctHash);
    const wrong = buildAad(RECIPIENT_OPS, RUN, 0, ctHash);
    assert.notEqual(good, wrong);
    assert.equal(good, buildAad(RECIPIENT_ENG, RUN, 0, ctHash));
  });
});

describe("Merkle roster", () => {
  const tree = buildMerkleTree([
    { dept: ENG, approver: APPROVER_A },
    { dept: ENG, approver: APPROVER_B },
    { dept: OPS, approver: APPROVER_A },
  ]);

  it("proves every rostered (dept, approver) pair", () => {
    for (const [dept, approver] of [
      [ENG, APPROVER_A],
      [ENG, APPROVER_B],
      [OPS, APPROVER_A],
    ] as const) {
      const proof =
        tree.proofs.get(`${dept.toLowerCase()}:${approver.toLowerCase()}`) ?? [];
      assert.ok(verifyMerkleProof(proof, tree.root, dept, approver));
    }
  });

  it("fails for the wrong department (cross-department approval)", () => {
    const proof =
      tree.proofs.get(`${ENG.toLowerCase()}:${APPROVER_A.toLowerCase()}`) ?? [];
    // ENG approver's proof does not authorise the OPS sub-run.
    assert.equal(verifyMerkleProof(proof, tree.root, OPS, APPROVER_A), false);
  });

  it("fails for an unrostered approver and for a tampered proof", () => {
    const proof =
      tree.proofs.get(`${ENG.toLowerCase()}:${APPROVER_A.toLowerCase()}`) ?? [];
    assert.equal(
      verifyMerkleProof(
        proof,
        tree.root,
        ENG,
        "0x3333333333333333333333333333333333333333",
      ),
      false,
    );
    const tampered = [...proof];
    tampered[0] = keccak256(stringToHex("tampered"));
    assert.equal(verifyMerkleProof(tampered, tree.root, ENG, APPROVER_A), false);
  });
});

describe("EIP-712 approval digest", () => {
  const domain = eip712DomainSeparator(
    DIANA_CHAIN_ID,
    "0x0000000000000000000000000000000000000001",
  );
  const ctHash = computeCtHash(RUN, 0, CT);

  it("is deterministic and binds nonce, run and deadline", () => {
    const d = approvalDigest(domain, RUN, 0, ctHash, 0, 1_800_000_000);
    assert.equal(d, approvalDigest(domain, RUN, 0, ctHash, 0, 1_800_000_000));
    assert.notEqual(d, approvalDigest(domain, RUN, 0, ctHash, 1, 1_800_000_000));
    assert.notEqual(d, approvalDigest(domain, RUN, 1, ctHash, 0, 1_800_000_000));
    assert.notEqual(
      d,
      approvalDigest(domain, RUN, 0, ctHash, 0, 1_800_000_001),
    );
  });
});

describe("envelopes and decryption classification", () => {
  it("envelope size follows 56 + n·W + len and stays under 4 KB", () => {
    assert.equal(envelopeSize(1, 32), 56 + 1632 + 32);
    assert.equal(envelopeSize(1, 32, true), 56 + 1664 + 32);
    assert.ok(envelopeSize(1, 32) <= 4096);
    assert.ok(envelopeSize(2, 100) <= 4096);
  });

  it("classifies wrong-key decrypts as RECIPIENT_MISMATCH, never plaintext", () => {
    // Wrong ML-KEM key returns garbage, not an error — the refusal is
    // only ever claimed via the AAD binding.
    assert.equal(
      classifyDecryptError({ envelopeParses: true, aadMatches: false }),
      "RECIPIENT_MISMATCH",
    );
    assert.equal(
      classifyDecryptError({ envelopeParses: false, aadMatches: false }),
      "PARSE_ERROR",
    );
    assert.equal(
      classifyDecryptError({ envelopeParses: true, aadMatches: true }),
      "AUTH_FAIL",
    );
  });
});

describe("run caps and independent thresholds", () => {
  it("rejects a value sum over the contract-level cap", () => {
    assert.throws(() =>
      validateRunCaps({
        values: [6000n, 6000n],
        maxValueTotal: 10000n,
        maxTxsTotal: 20n,
        thresholds: [2, 2],
      }),
    );
    assert.doesNotThrow(() =>
      validateRunCaps({
        values: [1000n, 2000n],
        maxValueTotal: 10000n,
        maxTxsTotal: 20n,
        thresholds: [2, 2],
      }),
    );
  });

  it("requires one independent k_i per sub-run, each 1-16", () => {
    assert.doesNotThrow(() => validateIndependentThresholds([2, 2], 2));
    assert.throws(() => validateIndependentThresholds([2], 2));
    assert.throws(() => validateIndependentThresholds([0, 2], 2));
  });
});

describe("key guards", () => {
  it("treats missing, malformed and placeholder keys as unusable", () => {
    assert.equal(isUnusableKey(undefined), true);
    assert.equal(isUnusableKey(PLACEHOLDER_KEY), true);
    assert.equal(isUnusableKey("0x1234"), true);
    assert.equal(
      isUnusableKey(
        "0x1111111111111111111111111111111111111111111111111111111111111111",
      ),
      false,
    );
  });

  it("assertUsableKey throws without ever including the key value", () => {
    assert.throws(
      () => assertUsableKey(PLACEHOLDER_KEY, "QORE_EVM_PRIVATE_KEY"),
      (err: unknown) => {
        assert.ok(err instanceof Error);
        assert.ok(!err.message.includes("00000000000000000000"));
        return true;
      },
    );
  });
});

describe("compiled artifact (real solc output)", () => {
  it("has real creation bytecode and the OneRun functions", () => {
    assert.ok(/^0x60[0-9a-f]{2}6040/.test(oneRunPayrollBytecode));
    assert.ok(oneRunPayrollBytecode.length > 2000);
    const names = new Set(
      oneRunPayrollAbi
        .filter((e) => "name" in e && typeof e.name === "string")
        .map((e) => (e as { name: string }).name),
    );
    for (const fn of [
      "createRun",
      "addSubRun",
      "sealRun",
      "approve",
      "releaseDEK",
      "checkRecipient",
      "getRun",
      "getSubRun",
    ]) {
      assert.ok(names.has(fn), `ABI missing ${fn}`);
    }
    for (const err of ["NotSegregated", "RecipientMismatch", "QuorumNotReached"]) {
      assert.ok(names.has(err), `ABI missing error ${err}`);
    }
  });
});

describe("honesty invariants in the source", () => {
  const sol = readFileSync(
    new URL("../contracts/OneRunPayroll.sol", import.meta.url),
    "utf8",
  );

  it("contains no HKDF derivation (k_i are independent, never derived)", () => {
    assert.ok(!/\bhkdf\s*\(/i.test(sol), "HKDF call found in the contract");
    assert.ok(!/import.*hkdf/i.test(sol), "HKDF import found in the contract");
    assert.ok(sol.includes("never HKDF-derived"));
  });

  it("says per-run account, and only ever mentions per-run window to forbid it", () => {
    assert.ok(sol.includes("per-run account"));
    for (const line of sol.split("\n")) {
      if (/per-run window/i.test(line)) {
        assert.ok(
          /never/i.test(line),
          `line mentions "per-run window" without forbidding it: ${line.trim()}`,
        );
      }
    }
  });
});
