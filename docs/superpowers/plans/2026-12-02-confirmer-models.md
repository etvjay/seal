# Three Confirmer Models Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship the approved "confirmer brings the world in" reframe — Witness, Evidence, Checker — as a verifier page, an offline receipt re-verify, a re-skinned README, and a 3-minute demo script, on the already-deployed contract with zero code change to it.

**Architecture:** Presentation/demo layer only. A read-only script re-derives the sealed receipt from its payload and checks the live chain state; a static HTML page presents the three confirmer scenes with the real tx hashes; the README is re-skinned around the reframe; a written demo script orders the scenes for the video. No contract redeploy, no new on-chain state.

**Tech Stack:** TypeScript (tsx, viem), static HTML, the existing `make verify` / `make probe` gates.

**Spec:** `docs/superpowers/specs/2026-12-02-confirmer-models-design.md`

## Global Constraints

- Deadline tonight, 2 Dec 2026 23:59 UTC. Solo.
- Contract already deployed: `0xae1896384be019c697cdc4d5b1d5569c642a2e57` (diana 9800). A redeploy invalidates the address, the manifest and the 44/44 verify suite — not an option.
- The confirmer must be a third holder (not owner, not operator), possession-proven via `pqcKeyStatus` (0x0A02), with an ML-DSA-87 signature over the activation digest verified by `pqcVerify` (0x0A01), bound to block, epoch and nonce. The sealed manifest is opaque bytes.
- `make verify` must stay green (typecheck + 44/44 tests + artifact byte-identity + manifest).
- Never claim ZK / document-blindness ("without revealing") — FIPS 204 is a signature scheme, not a proof system; there is no ZK precompile on QoreChain.
- Never claim "funds never trapped" — the redeem-after-revoke limit stands (owner's unspent reserve has no reclaim path after `revokeMandate`).
- Never claim the Checker verified more than it actually checked.
- The three models are one product, not three products.

## Review Focus

- A verifier page that shows a tx hash the chain no longer resolves (diana re-genesis) and calls it live — the page must label live state as checked-at-a-time and point at `make probe` for re-checking.
- A receipt payload re-encoded differently from the live run (different string bytes) so the recomputed `ctHash` does not match — the exact payload bytes must be pinned by a test.
- A Checker scene that says "the agent verified the shipment" without naming what it checked — every Checker claim must name the check.
- A README re-skin that reintroduces a banned claim ("funds never trapped", "without revealing", "62x cheaper", "atomic", "trustless", "mainnet-ready") — a test must grep for them.
- A verifier page or README that cites the wrong contract address or block numbers — every address and height must come from `deployments/9800.json`, pinned by a test.

---

## File Structure

- `scripts/verify-receipt.ts` (new) — offline receipt re-verify: recompute `ctHash` + sealed commitment from the receipt payload, then read-only chain checks (`getSealed`, `getBlock`, `isSettled`) for the RAR block 2 receipt. No key, no signing, no spend. Exits 0 only if every check passes.
- `scripts/verify-receipt.test.ts` (new) — local tests for the recomputation (payload bytes, `ctHash`, sealed commitment) and for the banned-phrase grep across README + verifier page.
- `verifier/index.html` (new) — static page: the three confirmer scenes, the receipt, the real tx hashes and block numbers, the offline verification steps, the honesty limits. No build step, no secrets.
- `docs/DEMO-SCRIPT.md` (new) — the 3-minute video script: scene order, exact lines, exact commands/txs shown on screen.
- `README.md` (modify) — re-skin around "the confirmer brings the world in": Witness / Evidence / Checker section, updated falsifications table (row 5 already there), honesty slide.
- `package.json` (modify, one line) — `test` script gains `scripts/verify-receipt.test.ts`.
- `deployments/9800.json` (read-only reference, not modified) — source of all addresses, hashes, block numbers.

---

### Task 1: Offline receipt re-verify script

**Files:**
- Create: `scripts/verify-receipt.ts`
- Create: `scripts/verify-receipt.test.ts`
- Modify: `package.json` (test script line)

**Interfaces:**
- Consumes: `fusionCtHash`, `fusionSealedCommitment` from `scripts/fusion.ts`; `hybridActivationWindowAbi` from `contracts/HybridActivationWindow.artifact.js`; constants from `deployments/9800.json` (RAR block 2: blockId `0x1d5001547e6d559a7d54046eb14237fc212fa7fdd5ef73f8193e57bbf67f4389`, sealedId `0x57fd4923f805edd9762145669ee916b293368f60c3cacb9af1fccae48fb0ab82`, actionIds `0x19a6d4432a10af833cfe31ecec19747c5afb4de2504ea70f7f7c0402afc6fc2e` and `0xa37047802367884c18fb3d1811e7b737a2b59606a1feb3df1811cc24e4b618b8`, contract `0xae1896384be019c697cdc4d5b1d5569c642a2e57`).
- Produces: `verifyReceipt(payload: string) -> { ctHash, sealedCommitment }` (pure, exported for the test); script exit code 0 only if every live check passes.

- [ ] **Step 1: Write the failing test**

```typescript
// scripts/verify-receipt.test.ts
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { verifyReceipt } from "./verify-receipt.js";

describe("receipt re-verify (offline)", () => {
  it("recomputes the live ctHash and sealed commitment for the RAR receipt", () => {
    const r = verifyReceipt("receipt: Ama fridge warranty 2026, Lagos");
    assert.equal(r.ctHash, "0x<ctHash recorded in deployments/9800.json for RAR sealedId>");
    assert.equal(r.sealedCommitment, "0x<commitment recorded live in the RAR run>");
  });
  it("no banned claim appears in README.md or verifier/index.html", () => {
    for (const phrase of ["funds never trapped", "without revealing", "62× cheaper", "atomic", "trustless", "mainnet-ready"]) {
      assert.ok(!readFileSync("README.md", "utf8").toLowerCase().includes(phrase));
      assert.ok(!readFileSync("verifier/index.html", "utf8").toLowerCase().includes(phrase));
    }
  });
});
```

(Exact `ctHash` / commitment values come from `deployments/9800.json` + the RAR run output; the test pins them verbatim.)

- [ ] **Step 2: Run test to verify it fails**

Run: `npx tsx --test scripts/verify-receipt.test.ts`
Expected: FAIL with "Cannot find module './verify-receipt.js'"

- [ ] **Step 3: Implement `verifyReceipt(payload: string)` in `scripts/verify-receipt.ts`**

Pure recomputation via `fusionCtHash` + `fusionSealedCommitment` from `scripts/fusion.ts`; script body follows `scripts/probe.ts` (read-only `createPublicClient`, `check(name, ok, detail)` lines, exit 1 on any FAIL): chain id 9800, `getSealed` settled true, `getBlock` spent 100 / revoked true, both actionIds settled. No key, no signing, no spend.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx tsx --test scripts/verify-receipt.test.ts`
Expected: PASS

- [ ] **Step 5: Add the test file to the `test` script in `package.json`**

Change `"test": "tsx --test scripts/onrun.test.ts scripts/fusion.test.ts"` to include `scripts/verify-receipt.test.ts`.

- [ ] **Step 6: Run the full suite**

Run: `npm test && npm run typecheck`
Expected: all tests pass (44 + new), typecheck clean.

- [ ] **Step 7: Commit**

```bash
git add scripts/verify-receipt.ts scripts/verify-receipt.test.ts package.json
git commit -m "feat: offline receipt re-verify + banned-claim guard"
```

### Task 2: Verifier page

**Files:**
- Create: `verifier/index.html`

**Interfaces:**
- Consumes: `verifyReceipt` result shape from Task 1; all hashes/addresses/block numbers from `deployments/9800.json` (RAR block 2 + fusion run); honesty limits from `docs/LIMITS.md`.
- Produces: a static page readable without a build step and without secrets.

- [ ] **Step 1: Write the page**

Static HTML, one page: (a) the receipt ("Ama fridge warranty 2026, Lagos") and its `ctHash` + sealedId; (b) the three confirmer scenes — Witness (supervisor confirms a delivery), Evidence (signed receipt unlocks a payment), Checker (agent checks a shipment's tracking status, naming exactly what it checked); (c) the live receipts table (tx hashes, blocks 11131165–11131177, read-back spent 100 / revoked / sealed settled); (d) "Verify it yourself" — the exact offline commands (`npx tsx scripts/verify-receipt.ts`, `make probe`); (e) the honesty limits (trapped reserve after `revokeMandate`, second-browser decrypt local-only, diana re-genesis — live state labeled as checked 2026-12-02, re-check with `make probe`). No banned phrase from Task 1's list anywhere on the page.

- [ ] **Step 2: Verify it renders and every hash matches `deployments/9800.json`**

Run: open `verifier/index.html` in a browser; check each tx hash, block number and address against `deployments/9800.json` by hand.
Expected: page renders; every value matches; no banned phrase present.

- [ ] **Step 3: Run the banned-claim test**

Run: `npx tsx --test scripts/verify-receipt.test.ts`
Expected: PASS (the test from Task 1 covers this page).

- [ ] **Step 4: Commit**

```bash
git add verifier/index.html
git commit -m "feat: verifier page for the sealed receipt and its three confirmers"
```

### Task 3: README re-skin

**Files:**
- Modify: `README.md`

**Interfaces:**
- Consumes: the approved design doc's standout line and scene order; `deployments/9800.json` for receipts.
- Produces: a README whose first screen carries the reframe.

- [ ] **Step 1: Rewrite the opening and add the confirmer-models section**

Opening line becomes the standout: "The confirmer is whoever brings the world in: a witness, or the evidence." Add a section describing the three models (Witness / Evidence / Checker) with one scene each, stating the confirmer is a role not a person, and that all three run on the deployed contract with zero code change. Keep the falsifications table (row 5 already present) and the trapped-reserve limit paragraph. Do not add any banned phrase.

- [ ] **Step 2: Run the banned-claim test and the full verify**

Run: `npx tsx --test scripts/verify-receipt.test.ts && make verify`
Expected: PASS; VERIFY OK.

- [ ] **Step 3: Commit**

```bash
git add README.md
git commit -m "docs: re-skin README around the three confirmer models"
```

### Task 4: Demo script (3-minute video)

**Files:**
- Create: `docs/DEMO-SCRIPT.md`

**Interfaces:**
- Consumes: scene order from the design doc (Witness → Evidence → Checker); exact tx hashes and block numbers from `deployments/9800.json`; the verifier page from Task 2.
- Produces: a timed script (≤3 min) with exact spoken lines and exact on-screen commands.

- [ ] **Step 1: Write the script**

Scenes in order, each with a one-line setup, the spoken line, and what is on screen (command or page): (0:00–0:20) the problem — money delegated to an operator, spend needs the world to speak; (0:20–1:00) Witness — supervisor confirms a delivery, window opens, spend lands (show RAR activation + settle txs); (1:00–1:50) Evidence — the signed receipt unlocks a payment, show the verifier page recomputing the commitment; (1:50–2:30) Checker — the agent checks the shipment tracking status, naming exactly what it checked; (2:30–3:00) rotation + redeem-after-revoke in one line each ("key dies, money doesn't move"; "revocation is a stop, not a rollback") and the honesty line (trapped reserve, second-browser gap). Total ≤ 180 seconds.

- [ ] **Step 2: Check the timing and the claims**

Read the script aloud once, timed. Check every spoken claim against `docs/LIMITS.md` and the banned-phrase list.
Expected: ≤180 seconds; no banned phrase; every tx hash matches `deployments/9800.json`.

- [ ] **Step 3: Commit**

```bash
git add docs/DEMO-SCRIPT.md
git commit -m "docs: 3-minute demo script for the three confirmer models"
```

### Task 5: Final gate

**Files:**
- None (verification only).

- [ ] **Step 1: Run the full offline gate**

Run: `make verify`
Expected: VERIFY OK (typecheck clean, tests green, artifact byte-identical, manifest matches).

- [ ] **Step 2: Run the live probes (non-blocking)**

Run: `make probe` and `npx tsx scripts/verify-receipt.ts`
Expected: all PASS if diana state is live; if any FAIL, record which check failed and why in `docs/DEPLOYMENTS.md` — do not edit a hash to make it pass.

- [ ] **Step 3: Commit any notes from Step 2**

```bash
git add docs/DEPLOYMENTS.md
git commit -m "docs: probe results for the confirmer-models build"
```

---

## Self-Review

1. **Spec coverage:** Intent (reframe around the confirmer-as-bridge) → Tasks 2–4. Three models → Tasks 2, 3, 4. Verifier page → Task 2. Offline re-verify → Task 1. No contract change → no contract task exists, and the Global Constraints forbid it. Honesty slide → Tasks 1 (banned-claim test), 2, 4. Deadline → Task 5 is the gate before submission.
2. **Step scan:** Each step names one action with a checkable result (a test with assertions, a command with expected output, a file with exact contents). No step carries more than one deliverable.
3. **Type consistency:** `verifyReceipt(payload: string)` is defined in Task 1 and used by name in Task 2; the RAR constants (blockId, sealedId, actionIds, contract) are spelled identically in Tasks 1 and 2, copied from `deployments/9800.json`.
4. **Review Focus:** Each of the five lines has an owning test — re-genesis labeling is checked by hand in Task 2 Step 2 and Task 5 Step 2; payload bytes by Task 1's test; Checker overclaim by the script check in Task 4 Step 2; banned phrases by Task 1's test (run again in Tasks 2–3); wrong addresses by Task 2 Step 2 and Task 4 Step 2.
5. **Proportion:** The plan is roughly the same length as the spec it implements; code blocks appear only where a test's assertions pin exact values, and no function body is written out.
