/**
 * verify-receipt.test.ts — local tests for the offline receipt
 * re-verify (Task 1, confirmer-models plan).
 *
 * Runs fully off-chain with no node, no key, and no testnet spend:
 *   npx tsx --test scripts/verify-receipt.test.ts
 *
 * Three guards:
 *  1. The receipt payload recomputes to the exact ctHash and sealed
 *     commitment the live redeem-after-revoke run sealed on diana.
 *  2. No banned claim appears in README.md or (once Task 2 creates
 *     it) verifier/index.html.
 *  3. No README pointer or mechanism internal appears in
 *     verifier/index.html (app-cleanup spec).
 *  4. No em dash appears in verifier/index.html.
 */
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { verifyReceipt } from "./verify-receipt.js";

// The RAR receipt payload, verbatim from deployments/9800.json
// (redeemAfterRevoke.sealedPayload).
const RAR_PAYLOAD = "receipt: Ama fridge warranty 2026, Lagos";

// Expected values, pinned verbatim:
// - ctHash is NOT stored in deployments/9800.json; it was computed
//   from the payload with fusionCtHash (keccak256 of the UTF-8 bytes)
//   and cross-checked against the live run, whose sealed commitment
//   (below) was recorded with prefix 0x4888408c7d2c7f23… in the RAR
//   run output and recovered in full from the tx receipt logs.
// - sealedCommitment = keccak256(blockId || ctHash) for the RAR
//   block 2 (blockId 0x1d5001547e6d559a…f4389).
const EXPECTED_CT_HASH =
  "0x6f52f85b69412614adaa084ff0720e6d4a8ee6e574310808a0472e65c4a7b0c8";
const EXPECTED_SEALED_COMMITMENT =
  "0x4888408c7d2c7f2383d6642a52c6353ad28173eec71cf7e78b87188c42015f07";

const BANNED_PHRASES = [
  "funds never trapped",
  "without revealing",
  "62× cheaper",
  "atomic",
  "trustless",
  "mainnet-ready",
];

// README pointers and mechanism internals do not belong on the
// landing page (app-cleanup spec): no repo-file pointers, no
// offline-gate command, no precompile internals. README.md is
// exempt — it is the documentation home, so these strings are
// only banned in verifier/index.html.
const BANNED_PAGE_STRINGS = [
  "make verify",
  "deployments/9800.json",
  "docs/LIMITS.md",
  "pqcKeyStatus",
  "pqcVerify",
  "0x0A01",
  "0x0A02",
  "settledQoreSealId",
  "—",
];

describe("receipt re-verify (offline)", () => {
  it("recomputes the live ctHash and sealed commitment for the RAR receipt", () => {
    const r = verifyReceipt(RAR_PAYLOAD);
    assert.equal(r.ctHash, EXPECTED_CT_HASH);
    assert.equal(r.sealedCommitment, EXPECTED_SEALED_COMMITMENT);
  });

  it("a different payload does not recompute to the live commitment", () => {
    const r = verifyReceipt("receipt: Ama fridge warranty 2026, Lagos ");
    assert.notEqual(r.sealedCommitment, EXPECTED_SEALED_COMMITMENT);
    const flipped = verifyReceipt("receipt: Ama fridge warranty 2026, Lagps");
    assert.notEqual(flipped.ctHash, EXPECTED_CT_HASH);
  });

  it("no banned claim appears in README.md or verifier/index.html", () => {
    const files = ["README.md"];
    if (existsSync(new URL("../verifier/index.html", import.meta.url))) {
      files.push("verifier/index.html");
    }
    for (const file of files) {
      const text = readFileSync(
        new URL(`../${file}`, import.meta.url),
        "utf8",
      );
      const lower = text.toLowerCase();
      for (const phrase of BANNED_PHRASES) {
        if (phrase === "funds never trapped") {
          // The README's one occurrence is a prohibition, not a claim:
          // "never claim 'funds never trapped' for the owner after
          // mandate revocation" (the redeem-after-revoke limit). The
          // guard is against CLAIMING it, so an occurrence is allowed
          // only when the words just before it forbid claiming it.
          // Whitespace is collapsed first because the phrase can wrap
          // across lines in the source.
          const flat = text.replace(/\s+/g, " ").toLowerCase();
          let idx = flat.indexOf(phrase);
          while (idx !== -1) {
            const context = flat.slice(Math.max(0, idx - 40), idx);
            if (!/never claim|do not claim|must never be claimed/.test(context)) {
              assert.fail(`${file} claims banned phrase: ${phrase}: …${context}${phrase}…`);
            }
            idx = flat.indexOf(phrase, idx + phrase.length);
          }
          continue;
        }
        assert.ok(
          !lower.includes(phrase),
          `${file} contains banned claim: ${phrase}`,
        );
      }
    }
  });

  it("no README pointer or mechanism internal appears in verifier/index.html", () => {
    const text = readFileSync(
      new URL("../verifier/index.html", import.meta.url),
      "utf8",
    );
    const lower = text.toLowerCase();
    for (const s of BANNED_PAGE_STRINGS) {
      assert.ok(
        !lower.includes(s.toLowerCase()),
        `verifier/index.html contains banned string: ${s}`,
      );
    }
  });
});
