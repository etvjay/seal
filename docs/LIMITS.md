# LIMITS — what is NOT proven here

Every limit below is written in falsifier phrasing: what is unproven, the
test that would prove or kill it, what to expect, and what would make the
claim false. Nothing in this file is a score. No self-score appears anywhere
in this repo.

## Limit: originality

- **Unproven here:** that Hybrid Activation Window / Sealed Bounty Pocket is
  original. The Reed Council's own scoring of this idea was disputed: the
  Strategist's number was 14/15, the Skeptic's was a maximum of 7/15, and
  the run's verdict adopted the Strategist's number without consensus.
- **Test:** put the mechanism (possession-proof + epoch-bound second-party
  activation, `epochConsumed` mutating granted authority in storage) next
  to DIAL v0.2's hybrid activation and Blocks & Pockets' spending blocks
  and ask whether the combination does work neither part does alone.
- **Expected if the claim is true:** a judge who knows both sources still
  finds a mechanism neither source has — the storage-level authority
  mutation on lapse/rotation.
- **If instead:** a judge reads it as DIAL's activation bolted onto
  Moneyblocks' blocks, the claim is false, and the entry stands or falls
  on Works / QoreChain-tech / PQ-correctness, not on originality.

## Limit: Pocket second-browser decryption

- **Unproven here (live):** that the Sealed Bounty Pocket's sealed manifest
  decrypts in a second browser. The sealed-manifest commitment (`ctHash`)
  and the at-most-once settlement oracle (`settledQoreSealId`) were
  exercised live on diana; the decryption path was checked only in the
  local off-chain mirror (a flipped ciphertext byte fails the
  AEAD/commitment check, `AUTH_FAIL`, with no acknowledgement accepted).
- **Test:** seal a manifest client-side, decrypt it in a second browser
  profile with the recipient's ML-KEM key, claim it on-chain, then replay
  the claim.
- **Expected if the claim is true:** the second browser decrypts, the
  first claim settles, the replay reverts `SealedAlreadySettled`.
- **If instead:** the second browser cannot decrypt, or the replay lands,
  the Pocket claim is false. The Pocket is therefore worded everywhere as
  "sealed payload, at-most-once claim live; second-browser decrypt locally
  verified only" — never "encrypted" as a claim of on-chain encryption.

## Limit: redeem-after-revoke — owner's unspent reserve IS trapped after revokeMandate

- **Proven live (2026-12-02, diana, `scripts/redeem-after-revoke.ts`, R1–R7 all PASS):** revoke, then redeem with an already-settled sealedId — no new spend, no clawback of the settled payment. Key rotation: re-settle reverts `SealedAlreadySettled`, old-epoch spend reverts `EpochConsumed`, and re-proof restores spending (reserve NOT trapped by rotation). Mandate revocation: re-settle reverts `SealedAlreadySettled`, fresh spend reverts `BlockRevoked`, new activation reverts `BlockRevoked`. Read-back: spent 100 wei, revoked true, sealed settled, merchant +100 wei. Full tx hashes in `deployments/9800.json` (RAR block 2, blocks 11131165–11131177).
- **Unproven — and false as stated:** "funds never trapped" for the OWNER after `revokeMandate`. The contract has no withdraw / refund / reclaim function (pinned by a test in `scripts/fusion.test.ts`), so the unspent reserve — 900 wei for the RAR block 2, 2750 wei total across all blocks on the contract — sits in the contract forever once the mandate is revoked.
- **Test:** `npx tsx --env-file=.env.fusion scripts/redeem-after-revoke.ts` (R8) — records the contract balance and the absence of a reclaim function in the ABI.
- **Expected if the claim were true:** a reclaim path would exist. It does not.
- **So claim only this:** "revocation is a stop, not a rollback" — settled payments stand, no new spend. Never claim "funds never trapped" for the owner after mandate revocation. (Key rotation does not trap the reserve: re-proof restores spending — that part IS proven.)

## Limit: refusal-attempt transaction hashes

- **Unproven here:** the transaction hashes of the three refusal attempts
  (replay → `Replay()`, rotation replay → `EpochConsumed()`, copied-key
  spend → `PossessionNotProven()`). They were observed live with those
  revert selectors, but the live-run script did not record their hashes,
  and reverted transactions emit no event logs, so they cannot be
  recovered from `eth_getLogs`.
- **Test:** re-run `npm run fusion` against a fresh block and capture the
  reverting tx hashes from the script output.
- **Expected if the claim is true:** three reverting txs with the named
  selectors and `status: 0` receipts.
- **If instead:** a replay or copied-key spend lands with `status: 1`,
  the falsification claim is false. The successful treatments' hashes
  ARE recorded in `deployments/9800.json`.

## Limit: diana re-genesis

- **Unproven here:** that the live state cited in this repo still exists.
  Diana is re-genesised without notice; the contract address, the block
  heights and the read-back values in `deployments/9800.json` are a
  snapshot of 2026-12-02.
- **Test:** `make probe`.
- **Expected if the state is live:** all 11 checks pass, including
  `keccak256(code) == MANIFEST.sha256`.
- **If instead:** probes fail, the live state is gone — the repo's offline
  claims (`make verify`) still hold, but the live receipts must be
  re-established with a fresh deploy and a new `deployments/9800.json`.

## Limit: explorer source verification

- **Unproven here:** that a judge can verify the source on QoreChain's
  explorer. They cannot — the explorer has no source verification.
- **Test:** try to verify `0xae1896384be019c697cdc4d5b1d5569c642a2e57` on
  the explorer.
- **Expected:** no verification path exists; the audit path is instead
  `contracts/compile-input.json` + `artifacts/MANIFEST.sha256` +
  `deployments/9800.json`, and `make verify` reproduces the runtime
  bytecode byte-for-byte from the compile input.
- **If instead:** the fresh compile diverges from the manifest, the
  verifiability claim is false and `make verify` fails by design.

## Limit: licence consistency (resolved 2026-12-02)

- **Resolved:** `LICENSE` is now Apache License 2.0 (2026, Jason), matching all three contracts' `SPDX-License-Identifier: Apache-2.0`.
- **Test:** read `LICENSE` and the first line of `contracts/*.sol` — both Apache-2.0.
