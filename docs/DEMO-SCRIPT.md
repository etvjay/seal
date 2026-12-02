# Demo script — "The confirmer brings the world in" (≤ 180 s)

Video for the QoreChain Build Before Q-Day submission: Hybrid Activation
Window + Sealed Bounty Pocket. One contract, three confirmer models.

- **Total budget:** 180 s. **Spoken word count:** 361 words, counted from
  the quoted lines only. At a presentation pace of 150 words per minute
  this reads in ~144 s (155 s at a slow 140 wpm), leaving ~25–36 s of
  breathing room for pauses and shot changes.
- **How to read it:** read only the quoted lines aloud. Lines in brackets
  `[like this]` are shot directions and claim sources — they are NOT spoken.
- **Claim sources:** every factual claim carries its source in brackets
  `[file, section/line]` right after the line, so a judge can check it
  against `docs/LIMITS.md` or `deployments/9800.json`.

---

## 0:00–0:20 — The problem (~20 s, 51 words)

> "A business hands money to an operator — a person, or an agent — and the
> operator is supposed to spend it on something real. A delivery. A job.
> A warranty. But the spend happens before anyone proves the
> thing happened. The money moves on a promise, not on the world."

[Claim: the spend is justified by a real-world event, not a second key —
`docs/superpowers/specs/2026-12-02-confirmer-models-design.md`, Intent.
Shot: title card — "Seal a receipt. Verify it in 2040."]

## 0:20–1:00 — The Witness (~38 s, 94 words)

> "So we changed who opens the window. The confirmer is whoever brings the
> world in: a witness, or the evidence."

[Claim: the standout line — `README.md`, opening; design doc, "The parts
decided". Shot: the verifier page, `verifier/index.html`.]

> "One contract, three kinds of truth. First, the Witness. A supervisor on
> site confirms the delivery arrived and the job was done."

[Claim: the Witness scene — `verifier/index.html`, scene 1. Shot: verifier
page, scene 1.]

> "The confirmer here is a person who was there. It works anywhere, even
> where there is no paperwork — and it trusts the person, who has to be
> reachable at activation time."

[Claim: Witness trade-offs — design doc, Approach 1. Shot: stay on the
verifier page, scene 1.]

> "The confirmer must be a third holder — not the owner, not the operator
> — with a proven post-quantum key."

[Claim: confirmer must be a third holder, possession-proven — design doc,
Constraints; `docs/LIMITS.md`, redeem-after-revoke section, L45. Shot:
verifier page, the confirmer-as-role paragraph — then the live receipts
table, rows R2–R3: the activation and the settle that the window opened.]

## 1:00–1:50 — The Evidence (~38 s, 94 words)

> "Second, the Evidence. A sealed receipt releases a payment. This is Ama, a
> market trader in Lagos. She sells a fridge with a two-year warranty, and
> she seals the receipt: 'receipt: Ama fridge warranty 2026, Lagos'."

[Claim: the receipt payload, verbatim —
`deployments/9800.json`, `redeemAfterRevoke.sealedPayload`. Shot: verifier
page, the receipt card.]

> "That receipt was sealed and settled live on diana, in blocks 11131165 to
> 11131177. The chain never sees the receipt itself — only its commitment —
> and a flipped byte fails the check."

[Claim: live blocks — `deployments/9800.json`,
`redeemAfterRevoke.treatments` R1–R6; flipped byte fails the commitment
check — `docs/LIMITS.md`, "Pocket second-browser decryption", L31, and
`scripts/fusion.test.ts`, L506. Shot: verifier page, live receipts table.]

> "You can check it yourself, with no key and no spend. Run:
> npx tsx scripts/verify-receipt.ts. It recomputes the commitment and
> checks the live chain state."

[Claim: the offline re-verify command — `verifier/index.html`, "Verify it
yourself"; `scripts/verify-receipt.ts`. Shot: terminal, the command running
and all seven checks passing.]

## 1:50–2:30 — The Checker (~20 s, 50 words)

> "Third, the Checker. An agent checks a shipment's tracking status. What
> it checked is exactly this: the tracking status lookup for the shipment —
> nothing more."

[Claim: the Checker names exactly what it checked —
`verifier/index.html`, scene 3 and "Honesty limits". Shot: verifier page,
scene 3.]

> "No broader verification is claimed. The trust moves to what the agent
> actually checked — named here, so a judge can ask for it."

[Claim: same source as above. Shot: verifier page, the honesty-limits list.]

## 2:30–3:00 — Rotation, revocation, and the honest limit (~29 s, 72 words)

> "One: the key rotates, and the money doesn't move — re-proof opens a new
> window and spending resumes."

[Claim: re-proof restores spending, reserve not locked by rotation —
`docs/LIMITS.md`, redeem-after-revoke section, L45;
`deployments/9800.json`, `redeemAfterRevoke.treatments` R4–R5b. Shot:
verifier page, live receipts table, rows R4–R5b.]

> "Two: revocation is a stop, not a rollback — no new spend, and the settled
> payment stands."

[Claim: "revocation is a stop, not a rollback" — `docs/LIMITS.md`, L49;
`deployments/9800.json`, `redeemAfterRevoke.treatments` R6. Shot: verifier
page, row R6.]

> "And the honest limit: the owner's unspent reserve has no reclaim path
> after revocation — 900 wei for that block."

[Claim: 900 wei unspent for the RAR block, no reclaim path —
`docs/LIMITS.md`, L46; `deployments/9800.json`,
`redeemAfterRevoke.limitR8`. Shot: verifier page, "Honesty limits".]

> "That is the whole product: the confirmer brings the world in, and the
> chain keeps the receipt."

[Shot: title card — contract `0xae1896384be019c697cdc4d5b1d5569c642a2e57`,
diana 9800, `verifier/index.html`.]

---

## Timing check

| Section | Words | At 150 wpm |
|---|---|---|
| 0:00–0:20 problem | 51 | ~20 s |
| 0:20–1:00 Witness | 94 | ~38 s |
| 1:00–1:50 Evidence | 94 | ~38 s |
| 1:50–2:30 Checker | 50 | ~20 s |
| 2:30–3:00 close | 72 | ~29 s |
| **Total** | **361** | **~144 s** |

Budget is 180 s; ~36 s of slack for pauses and shot changes (25 s even at
a slow 140 wpm). Word counts were measured from the quoted lines only.
Timing method: word count at 150 wpm presentation pace — no TTS binary
exists on this VM to do a literal spoken timing, so rehearse aloud once
before recording. If the read runs over in rehearsal, cut words from the
Witness trade-offs paragraph first — never cut a claim or a source.
