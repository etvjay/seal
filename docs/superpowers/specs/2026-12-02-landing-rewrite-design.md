# Rewrite spec — landing page, unreasonably accurate (better-writing)

## Brief (better-writing step 1)

Reading this as: marketing copy for QoreChain fest judges and technical
readers, with a direct, plain voice, optimising for belief through
verifiable facts.

- Genre: product landing page. Audience: judges who check the repo and
  the chain. Purpose: say what the product does and prove it ran live.
- Dials: directness high, warmth low, personality low (one stance line,
  Jason's confirmer line, kept verbatim), density high, evidence high,
  polish high.
- Constraints: every hash, amount, block number, and date stays verbatim.
  No em dashes in new copy. No banned phrases anywhere on the page
  ("funds never trapped" except as a prohibition, "without revealing",
  "62× cheaper", "atomic", "trustless", "mainnet-ready"). No banned page
  strings ("make verify", "deployments/9800.json", "docs/LIMITS.md",
  "pqcKeyStatus", "pqcVerify", "0x0A01", "0x0A02", "settledQoreSealId").
  Noir design stays; this is copy only. CTA "Test it on this page"
  stays. The test panel stays on the Space only.

## Fact sheet (what the page may claim)

- Contract 0xae1896384be019c697cdc4d5b1d5569c642a2e57, diana chain 9800,
  deployed 2026-12-02, block 11127860. Runtime keccak256
  0xb4d549a592bffc72312d5eefc7df912c73670fd2417032ec95c6ec35b13d87f7.
- RAR run 2026-12-02, blocks 11131165–11131177, blockId
  0x1d5001547e6d559a7d54046eb14237fc212fa7fdd5ef73f8193e57bbf67f4389.
  Budget 1000 wei, threshold 100 wei, 50 wei per settlement, spent 100
  wei total, merchant +100 wei, epochConsumed 3, windowEpoch 3,
  revoked true, sealed settled true. Full tx hashes in the live table.
- The receipt payload "receipt: Ama fridge warranty 2026, Lagos" is an
  AUTHORED TEST payload, not a real sale. No trader named Ama sold a
  fridge; no customer holds a link. ctHash
  0x6f52f85b69412614adaa084ff0720e6d4a8ee6e574310808a0472e65c4a7b0c8,
  sealed commitment
  0x4888408c7d2c7f2383d6642a52c6353ad28173eec71cf7e78b87188c42015f07,
  sealedId 0x57fd4923f805edd9762145669ee916b293368f60c3cacb9af1fccae48fb0ab82.
  Only ctHash + sealedId are on-chain; payload, ciphertext, keys never
  touch the chain. A flipped byte fails the commitment check.
- Revert checks in the RAR run were SIMULATIONS (simulateContract,
  read-only calls against the deployed contract), not sent transactions.
  The first live run's three refusal-attempt tx hashes were never
  recorded and cannot be recovered.
- Activation needs the confirmer's confirmation: a third holder with a
  registered, possession-proven ML-DSA-87 key, whose signature is
  verified on-chain. The owner calls activateWindow; the confirmer's
  confirmation is what lets it open. Spending itself needs no further
  confirmation.
- Key rotation: re-settle reverts SealedAlreadySettled, old-epoch spend
  reverts EpochConsumed, re-proof restores spending. Rotation does NOT
  lock the reserve.
- Revocation: re-settle reverts SealedAlreadySettled, spend and new
  activation revert BlockRevoked. The settled payment stands. The
  owner's unspent reserve has NO reclaim path: 900 wei for the RAR
  block, 2,750 wei total across all blocks, sits locked forever.
  "Revocation is a stop, not a rollback" is the true claim.
- Decryption: the commitment and the at-most-once settlement ran live;
  the decryption path was checked only in the local mirror.
- The three confirmer models were never tested end-to-end against a
  real wallet, agent, or event. The mechanism was tested live with the
  CLI test wallet playing confirmer. The Witness never had a person.
  The Checker never checked a real tracking number. The Evidence
  receipt is an authored payload. The Checker is defined and named
  (tracking status lookup) and has never run.
- Verification checks that the receipt matches the sealed commitment.
  It does NOT check whether the claim inside the receipt is true; the
  issuer's claim stays the issuer's.
- Originality is DISPUTED (council Strategist 14/15 vs Skeptic max
  7/15, no consensus). The page claims no originality.
- Live state is a snapshot of 2 Dec 2026; diana re-genesis can
  invalidate it. The explorer has no source verification.

## Audit findings (what was wrong)

- The exhibit told a fictional trader's story as fact. Invented
  anecdote, cut and replaced with the test receipt's true status.
- "Works anywhere" (Witness) and "without trusting anyone's word"
  (Evidence) overclaim. Both cut.
- The Checker was written in the present tense as if it runs. It has
  never run; the page now says so.
- "In tune with an event outside it" and "three kinds of truth" are
  vague and slogan-like. The lede now names the actors and the rule.
- The Window cell hid the mechanism in nominalisations ("mutate that
  authority in storage"). Rewritten in plain verbs.
- 'No key, no spend' stays: in this section it reads as 'checking needs no
  key and no spend', which is true. The heading was not rewritten (an
  earlier draft of this spec claimed it was; corrected here).
- Kept verbatim: Jason's confirmer line, the live table, the four
  limits (numbers verbatim), the footer contract block, the hero
  receipt preview values.

## New structure (typical landing page)

1. Hero (lede rewritten; preview unchanged)
2. 01 Problem (tightened)
3. 02 Features (NEW): what the product does, one concrete claim each
4. 03 How it works (NEW): the sequence in plain steps
5. 04 The receipt (exhibit, rewritten as a test receipt)
6. 05 Confirmers (rewritten with tested status)
7. Manifesto (Jason's line, verbatim)
8. 06 Live receipts (table verbatim; intro kept)
9. 07 Verify (heading rewritten; commands kept)
10. 08 Limits (four one-liners, numbers verbatim)
11. Footer (unchanged)

## Verification

- npm test 48/48 (banned-phrase + banned-page-string + em-dash guards
  must pass), make verify OK, ui-ux-design-pro audit 0 critical.
- Fresh reviewer subagent reads the spec + the diff and checks every
  claim against the fact sheet above; any claim it cannot verify from
  the repo is cut or marked.
- The Verifier Space gets the same copy via artifact.edit (test panel
  kept). Both surfaces carry the rewrite; neither is canonical over
  the other.

## Fix wave (fresh reviewer, 2026-12-02)

The reviewer verified all 14 hashes, blocks, amounts, and dates, and
found two real contradictions plus four small fixes, all applied in
the repo page before the Space mirror:

1. Rotation card: "The operator proves the new key" was the wrong
   actor. It is the confirmer who signs a fresh confirmation and the
   owner who reopens the window.
2. How it works: the intro claimed the order "as it ran live", but the
   RAR run settled the receipt (R3) before the operator's plain spend
   (R5b). The intro now says "The sequence the contract enforces",
   and the live table carries the actual order.
3. Step 02: the confirmer did not check a real event live; the test
   wallet signed. The step now states the model and what ran live
   separately.
4. "Only the commitment is stored on-chain" was loose (the seal id is
   stored too). Now "Only the commitment hash and the seal id are
   stored for it", in Features and in the Pocket cell.
5. "The operator's word is the only check" was an unverifiable
   universal. Now "Nothing on-chain checks it."
6. Limit 3: "names exactly what it checked" became "names exactly
   what it would check", since the Checker never ran.
7. The spec's claim that the verify heading was rewritten was wrong;
   corrected above (heading deliberately kept).
