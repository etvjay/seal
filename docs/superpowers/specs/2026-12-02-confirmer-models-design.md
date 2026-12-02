# Design: Three Confirmer Models — "The Confirmer Brings the World In"

- **Date:** 2026-12-02
- **Status:** draft, awaiting Jason's approval (brainstorming, superpowers)
- **Decided by:** Jason, in conversation 2026-12-02 — picked models 1–3

## Intent and the why

The Hybrid Activation Window's confirmer felt too strict as "a second
person approves." Jason's reframing: a business delegates money to an
operator (a person or an agent); the confirmer approves before the
operator can spend. That is a limiter for most setups — except
contribution-toward-a-goal and co-owner models — but it is a real
business model. The deeper idea: **the confirmer is whoever brings
trusted real-world information into the system**, so the operator's
spending is trusted, verifiable, and in tune with events in the outside
world. A spend is justified by a real-world event, not by a second key.

## Goals

- Reframe the submission around the confirmer-as-bridge, with three
  confirmer models on the one deployed contract.
- Demo one scene per model, each ending in a real on-chain spend or
  settlement from the live spine.
- Verifier page showing the receipt and its confirmations.
- README re-skinned around the reframe; the "Seal a receipt. Verify
  it in 2040" direction and the rotation-continuity story stay as the
  second scene.
- Submission-ready tonight, 2 Dec 2026 23:59 UTC.

## Non-goals

- No contract changes. No new confirmer types in code.
- No claiming ZK / document-blindness ("without revealing") — FIPS 204
  is a signature scheme, not a proof system; there is no ZK precompile
  on QoreChain.
- No claiming the Checker verifies more than it actually checked.
- No claiming "funds never trapped" — the redeem-after-revoke limit
  stands (owner's unspent reserve has no reclaim path after
  `revokeMandate`).

## Anti-goals (what would make this a failure even if it works)

- Presenting the three models as three separate products.
- Faking a live evidence check (e.g. pretending a receipt was verified
  when only its hash was committed).
- Hiding that the confirmer must be a registered, possession-proven
  PQ key holder — the strictness is the product, not a footnote.

## Constraints

- Deadline tonight, 2 Dec 2026 23:59 UTC. Solo.
- Contract already deployed: `0xae1896384be019c697cdc4d5b1d5569c642a2e57`
  (diana 9800). A redeploy invalidates the address, the manifest and
  the 44/44 verify suite — not an option.
- Contract-enforced facts the design cannot change: the confirmer must
  be a third holder (not owner, not operator), possession-proven via
  `pqcKeyStatus` (0x0A02), with an ML-DSA-87 signature over the
  activation digest verified by `pqcVerify` (0x0A01), bound to block,
  epoch and nonce. The sealed manifest is opaque bytes.
- `make verify` must stay green (typecheck + 44/44 + artifact
  byte-identity + manifest).

## Approaches considered

1. **The Witness — a person who saw it happen.** A supervisor, field
   officer, co-owner on site. Confirms the delivery arrived, the job
   was done. Works anywhere, even with no paperwork; trusts the person;
   they must be reachable at activation time. **Picked.**
2. **The Evidence — a proof that it happened.** A delivery scan, a
   signed receipt, a sensor reading, another system's record. The
   evidence (or its hash, in the sealed manifest) is what the confirmer
   brings; the chain checks the commitment. Verifiable without trusting
   anyone's word; leaves a record a judge can check later; only works
   where evidence exists in checkable form. **Picked.**
3. **The Checker — an agent that verified it.** An agent that checked
   the tracking API, verified a document, confirmed shipment status.
   Same shape as the witness, but the seer is software. Fast, always
   available; the trust moves to what the agent actually checked.
   **Picked.**
4. **The Co-owner — approval toward a shared goal.** The confirmer is
   also putting money or stake in; the gate is a contribution gate, not
   a limiter. The most natural business fit, but a narrower story, only
   true for shared-goal setups. **Deferred, not dropped** — it is the
   frame for the business story itself, not a third demo scene.
- **Dropped:** owner-only activation with no confirmer. Simpler, but it
  throws away the whole idea — the spend would have no connection to
  the outside world at all.

## The parts decided (as Jason decided them)

- Lead with models 1–3: Witness, Evidence, Checker.
- The standout line: **"The confirmer is whoever brings the world in:
  a witness, or the evidence."** One contract, three kinds of truth.
- Demo scenes, in order: (a) a supervisor confirms a delivery
  (Witness); (b) a signed receipt unlocks a payment (Evidence — reuse
  the redeem-after-revoke receipt payload, "Ama fridge warranty 2026,
  Lagos"); (c) an agent checks a shipment's tracking status (Checker —
  show exactly what it checked, nothing more).
- The confirmer is a *role*, not a person: the contract only knows "a
  third holder with a proven PQ key," and the manifest is opaque, so
  all three models run on the deployed contract with zero code change.
- The confirmer is needed only at activation, not at every spend.

## What's left to the builder

- Exact demo scripts and the order of the three scenes in the video
  (≤3 min).
- Verifier page implementation (receipt + confirmations, offline
  re-verify path).
- README re-skin wording and the honesty slide (non-stealables, the
  trapped-reserve limit, the second-browser-decrypt gap).
- Whether the Checker scene uses a live tracking lookup or a recorded
  check — whichever is honestly demonstrable tonight.
