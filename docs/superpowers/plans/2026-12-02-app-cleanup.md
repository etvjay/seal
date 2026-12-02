# App cleanup Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Strip everything that is not app function out of Seal Test and the verifier landing page, so both read as a tool, not a README.

**Architecture:** Content-only cleanup on two surfaces plus the Verifier Space. No contract work, no redeploy, no new on-chain state. The repo file `verifier/index.html` is edited directly; Seal Test and the Verifier Space change through `artifact.edit` on their slugs.

**Tech Stack:** Seal Test (web_fullstack artifact, slug `seal-test`), verifier page (single self-contained HTML, `verifier/index.html`), Verifier Space (web_static artifact, slug `verifier`).

**Spec:** `docs/superpowers/specs/2026-12-02-app-cleanup-design.md`

## Global Constraints

- Every hash, tx hash, block number, amount, and epoch stays verbatim — no re-typing, no rounding.
- The Noir direction, tokens, and the ink fix stay. No restyle.
- `verifier/index.html` stays a single self-contained HTML file.
- `README.md` and `docs/` are untouched and remain the documentation home.
- No contract work, no redeploy, no new on-chain state.
- The rule for every element: if a visitor cannot use it to connect, seal, verify, or check a result, it goes.
- Honest limits stay, as one-liners — the cleanup never removes a limit to make the page prettier.
- `make verify` stays green after every task; the banned-content grep (Task 3) stays clean.

## Review Focus

- A cut that removes a hash, tx hash, or block number the verify lane or the receipts table needs — the page would still look fine but a check would break. Pinned by Task 3's verbatim-hash test and Task 5's live probe.
- A cut that removes an honest limit (trapped reserve, Checker never run by an agent, decryption locally verified only) — the page would read cleaner but lie by omission. Pinned by Task 3's limits test and Task 5's limits check.
- Seal Test content the audit misses because it lives in a data file or a helper, not in the visible page — the app would still carry conversation/test content after the cleanup. Pinned by Task 1's rule (audit covers every user-visible string, including data files and empty-state copy) and Task 5's final sweep.
- The Verifier Space drifting from the repo page again after this cleanup — the two copies already diverged once. Pinned by Task 4 (Space edited to match the cleaned repo page) and Task 5 (both checked against the same stay/go list).
- Copy that gets shorter but vaguer — a one-liner that drops the named check ("tracking status lookup") or the named amount (900 wei). Pinned by Task 3's copy test: every kept claim still names its check, amount, or date.

---

## File structure

- Modify: `verifier/index.html` (Task 3 — the only repo-file edit)
- Modify via artifact.edit: `seal-test` (Tasks 1–2), `verifier` (Task 4)
- Create: `docs/superpowers/plans/2026-12-02-app-cleanup.md` (this plan)
- Test (new): a banned-content grep over `verifier/index.html` (Task 3, added to `scripts/verify-receipt.test.ts` as a fourth test — the file already greps README.md + verifier/index.html for banned phrases)

---

### Task 1: Audit Seal Test — inventory every non-app element

**Files:**
- Read (via the artifact's own source, through `artifact.edit`'s builder — do not read artifact files directly): the `seal-test` artifact

**Interfaces:**
- Consumes: the stay/go lists in the spec (`docs/superpowers/specs/2026-12-02-app-cleanup-design.md`)
- Produces: a cut list — every section/string to remove, grouped by (a) build/conversation content, (b) GitHub/test-suite content, (c) README-style prose — handed to Task 2 as its `verbatim_request`

- [ ] **Step 1: Inventory every user-visible section and string in Seal Test** — all headings, paragraphs, labels, helper text, empty-state copy, footers, and any string in data files that renders in the UI. Cover the six-step bench, the three confirmer lanes, the verify lane, the recorded run replay, "Your test runs", "Confirmer tests on record", and the limits.
- [ ] **Step 2: Classify each item against the spec's rule** — keep only what serves connect / seal / verify / check-a-result. Flag build history, conversation excerpts, assistant responses, test counts, `make verify`, CI, repo structure, and "about this project" prose.
- [ ] **Step 3: Write the cut list** — one line per item: the exact current text (or its location) and why it goes under the spec. Items that are receipts (tx hashes, block numbers, the user's own test runs) are marked KEEP with the reason "receipt".
- [ ] **Step 4: Commit the cut list to the task report** — no code change in this task; the report is the deliverable, and Task 2 consumes it verbatim.

### Task 2: Cut Seal Test to app function only

**Files:**
- Modify via `artifact.edit`: slug `seal-test`

**Interfaces:**
- Consumes: Task 1's cut list (verbatim)
- Produces: a Seal Test with no non-app content; every kept hash/tx/amount unchanged

- [ ] **Step 1: Dispatch `artifact.edit` on `seal-test`** with the cut list as `verbatim_request` (edit_complexity `medium`): remove every listed item, keep every receipt and every functional element, keep the Noir styling and the honest limits as one-liners.
- [ ] **Step 2: Verify from the build handoff** — the builder's verification must confirm: no listed item remains, all six bench steps still run, the three confirmer lanes still present with honest test status, the verify lane still passes on the recorded receipt, the recorded run replay still shows its tx hashes.
- [ ] **Step 3: Report** — list anything the builder refused or could not remove, with the reason; do not silently leave a listed item in place.

### Task 3: Rewrite the verifier landing page — cut the README out of it

**Files:**
- Modify: `verifier/index.html`
- Test: `scripts/verify-receipt.test.ts` (add a fourth test)

**Interfaces:**
- Consumes: the spec's landing-page stay/go lists (exact cut targets named there)
- Produces: a landing page with the same hashes and the same sections, minus the README content; a banned-content test that pins the cuts

- [ ] **Step 1: Write the failing test** — add a fourth test to `scripts/verify-receipt.test.ts` that greps `verifier/index.html` for the banned strings `["make verify", "deployments/9800.json", "docs/LIMITS.md", "pqcKeyStatus", "pqcVerify", "0x0A01", "0x0A02", "settledQoreSealId"]` and asserts none appear. (The existing third test already greps README.md + verifier/index.html for the banned phrases ["funds never trapped", "without revealing", "62× cheaper", "atomic", "trustless", "mainnet-ready"] — do not weaken it.)
- [ ] **Step 2: Run the test to verify it fails**

  Run: `npm test`
  Expected: FAIL on the new fourth test (the strings are still in the page)

- [ ] **Step 3: Cut the page per the spec** — delete the fineprint paragraph; delete the "Or run the full offline gate…" paragraph and its `make verify` code block; replace the Pocket cell's mechanism paragraph with the spec's one plain line ("What is being paid for stays private. Only the commitment hash is on-chain; the sealed manifest settles at most once."); replace the footer "Records" column with a single link to `https://github.com/etvjay/seal`; tighten each of the four limits to one bold line + at most one short sentence, keeping every named check, amount, and date (900 wei / 2,750 wei, "tracking status lookup", "2 Dec 2026"). Keep the hero, problem, exhibit, confirmer cards, live table, verify commands, and footer contract block untouched, hashes verbatim.
- [ ] **Step 4: Run the tests to verify they pass**

  Run: `npm test`
  Expected: PASS (47/47 becomes 48/48 with the new test; the banned-phrase test still passes)

- [ ] **Step 5: Run `make verify` and the design-pro audit**

  Run: `make verify`, then from `.agents/skills/ui-ux-design-pro/` run `bun run cli/index.ts audit ../../../verifier/index.html`
  Expected: `make verify` OK; audit 0 critical (the known false-positive A009 on decorative elements is acceptable; any new critical fails the task)

- [ ] **Step 6: Commit**

  ```bash
  git add verifier/index.html scripts/verify-receipt.test.ts
  git commit -m "verifier: cut README content out of the landing page"
  ```

### Task 4: Bring the Verifier Space in line with the cleaned page

**Files:**
- Modify via `artifact.edit`: slug `verifier`

**Interfaces:**
- Consumes: the cleaned `verifier/index.html` (Task 3) as the reference for what the Space must match
- Produces: a Verifier Space with the same cuts applied, its in-app "Test it in the app" panel intact

- [ ] **Step 1: Dispatch `artifact.edit` on `verifier`** (edit_complexity `medium`): apply the same cut list as Task 3 — remove the fineprint, the offline-gate block, the mechanism paragraph, the repo-file pointers, and tighten the limits to one-liners; keep the hero, exhibit, confirmer cards, live table, verify commands, and the in-app test panel (payload check + flip-one-character) exactly as they are.
- [ ] **Step 2: Verify from the build handoff** — the builder's verification must confirm: the test panel still works (payload matches, flipped payload mismatches), no banned string from Task 3's list remains in the Space, the page still has no console errors and no mobile overflow.
- [ ] **Step 3: Report** — list anything that differs from the repo page and why; the two copies must not drift again without a stated reason.

### Task 5: Final gate — both surfaces, same rule

**Files:**
- Read: `verifier/index.html`, the two artifact handoffs (Tasks 2 and 4)

**Interfaces:**
- Consumes: the spec's stay/go lists, Task 1's cut list, Task 3's banned-content test
- Produces: a pass/fail gate for the whole cleanup

- [ ] **Step 1: Run the full gate** — `make verify`, `make probe`, `npx tsx scripts/verify-receipt.ts`

  Expected: `make verify` OK; `make probe` 11/11 PASS; verify-receipt 7/7 PASS. If a probe FAILs, record which and why in `docs/DEPLOYMENTS.md` — never edit a hash to make it pass.

- [ ] **Step 2: Sweep both surfaces against the spec's rule** — for Seal Test (from the Task 2 handoff) and the Verifier Space (from the Task 4 handoff) and the repo page (direct grep): every remaining element must serve connect / seal / verify / check-a-result, and every honest limit from the spec must still be present as a one-liner.
- [ ] **Step 3: Run the design-pro audit on the repo page once more** — 0 critical.
- [ ] **Step 4: Report DONE or DONE_WITH_CONCERNS** — with the per-surface result; no commit needed (tree must be clean apart from Task 3's commit).
