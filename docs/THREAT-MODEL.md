# THREAT MODEL — Hybrid Activation Window + Sealed Bounty Pocket

## Assets

- The block's funded reserve (native QOR, escrowed in the contract at
  `createBlock`).
- The operator's spending authority inside the block's caps.
- The sealed bounty payload (terms sealed off-chain; only `ctHash` and a
  `settledQoreSealId` oracle on-chain).

## Trust assumptions (what we rely on, stated plainly)

- QoreChain diana testnet admits an EVM tx only inside a window opened by
  the account's ML-DSA-87 key. The contract cannot create that window; the
  SDK/QoreX flow does. If no window is open, no spend lands at all.
- `pqcKeyStatus` (0x0A02) truthfully reports `registered` and
  `possessionProven`, and `pqcVerify` (0x0A01) truthfully verifies ML-DSA-87
  signatures. Both are chain precompiles, not contract code; the contract
  only fails closed when they misbehave (empty returndata, wrong length).
- The confirmer's ML-DSA-87 key is genuinely held by the confirmer. A
  leaked confirmer key opens windows the owner did not intend — rotate it
  (see below) and re-proof.
- ML-KEM-1024 sealing is done client-side with the recipient's registered
  key. The contract never sees plaintext and cannot verify decryption.

## Threats and how the contract answers them

| Threat | Answer in the contract |
| --- | --- |
| Replay a successful spend | `settled[action_id]` is marked **before** any transfer; a replay reverts `Replay()` from storage reads only. Verified live (block 11127881 spend, replay reverts). |
| Copy a public key onto a new address and spend | Possession is re-checked at activation/settlement via `pqcKeyStatus` (`registered && possessionProven`). A copied key registers without possession and the spend reverts `PossessionNotProven()`. Verified live. |
| Key rotation orphans the block's authority | Rotation bumps `epochConsumed`, which invalidates the old window in storage (replay reverts `EpochConsumed()`); re-proof with the new key opens a fresh window and the block spends again — not bricked. Verified live. |
| Downgrade to a classical-only confirmation | Activation requires the ML-DSA-87 signature over the epoch digest verified by 0x0A01; a classical-only confirmation fails `HybridConfirmationInvalid`. |
| Precompile returns empty data (inactive / fail-open) | Every precompile call asserts returndata length (`>= 160` for key status, `== 32` for verify) before decoding. Empty `0x` fails closed. Verified live with the inactive 0x0b01 control. |
| Operator spends outside the caps | Per-recipient caps, contract-level budget, and the approval threshold are enforced in the contract, not in the window: token transfers carry zero declared value, so the window never bounds amounts. |
| Owner loses control of the operator | `revokeMandate` (owner only) revokes the mandate; further spends revert `BlockRevoked()`. |
| Tampered sealed payload is claimed | Only `ctHash` is committed on-chain; a flipped ciphertext byte fails the off-chain AEAD/commitment check (`AUTH_FAIL`) and no acknowledgement is accepted. The claim settles at most once via `settledQoreSealId`. |
| Sealed payload contents leak on-chain | Nothing but `ctHash` goes on-chain. Envelope size leaks recipient count — that is accepted and documented, not hidden. |

## Out of scope (not threats this contract answers)

- The confirmer's key management (leak, theft, coercion) — rotation is
  the mitigation, not prevention.
- The ML-KEM recipient key registry — if the wrong key is registered for
  a recipient, the seal opens for the wrong party. Registration is an
  SDK/QoreX concern.
- Diana testnet itself: re-genesis, precompile changes, or a chain halt
  can invalidate the live deployment. See `docs/LIMITS.md`.
- The second-browser decryption path (locally verified only, not live).
- Front-running / MEV on the public testnet mempool.
