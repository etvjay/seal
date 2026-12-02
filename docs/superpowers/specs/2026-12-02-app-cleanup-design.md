# App cleanup — design (2026-12-02)

## The complaint, in the user's words

"The whole thing is a mess. Why are you bringing our conversations, your responses, GitHub tests, etcetera into the app. It should only contain what an app needs. Same problem with the landing page. It reads more like a readme."

## Intent (ui-ux-design-pro: intent first)

- **Who:** a hackathon judge, and Jason himself, opening the app to run something — not to read about how it was built.
- **Seal Test:** connect QoreX, run the sealing bench, check the three confirmer lanes, verify the recorded seal. Every element must serve one of those verbs.
- **Landing page (verifier):** understand in seconds what this is, see the receipt is real, verify it. A landing page, not documentation.
- **Feel:** a tool, not a document. The Noir evidence-locker world already established (black steel, paper files, stamped exhibits, mono case numbers) stays; this cleanup is content, not restyle.

## Domain, color world, signature, defaults to reject

- **Domain:** evidence locker, case file, seal, stamp, receipt, ledger, witness, attestation.
- **Color world:** black steel, paper, ink, one green for verified, one red for failed. Color means something; it never decorates.
- **Signature:** case-file numbering ("01 — The problem"), mono hashes, the receipt as the hero exhibit, "Sealed · Settled · Still checkable".
- **Defaults to reject:** README-style prose sections; documentation tables inside an app; chat/conversation content; test-suite counts as UI; "how this was built" narration; pointers to repo files (`deployments/9800.json`, `docs/LIMITS.md`, `make verify`) on a user-facing page.

## The rule

If a visitor cannot use an element to connect, seal, verify, or check a result, it does not belong on the page. Build history, conversation, and repo test results live in the README, not the app. Nothing is deleted from the repo — cut content stays in `README.md` / `docs/`, which is the documentation home.

## Seal Test — stays

- Connect QoreX (window.qorex, EIP-6963, never window.ethereum)
- Six-step bench (create block, add recipient, seal payload, read back + verify live, rotate / revoke)
- Three confirmer lanes (Witness / Evidence / Checker) with honest test status
- Verify lane (recorded 2 Dec seal + tamper test)
- Recorded live run replay — tx hashes are receipts, keep them
- "Your test runs" and "Confirmer tests on record" — the user's own runs, keep them
- Honest limits, as one-liners

## Seal Test — goes

- Any prose explaining how the app was built, who built it, or what was said in chat
- Conversation excerpts, assistant responses, build narration
- GitHub / test-suite details (test counts, `make verify`, CI, repo structure)
- README-style "about this project" sections
- Any section that does not serve connect / seal / verify / check-a-result

## Landing page (verifier/index.html) — stays

- Hero + receipt preview (payload, ctHash, commitment, sealedId)
- Problem, short (the promise, not the world)
- Exhibit (hash grid, verbatim)
- Three confirmer cards, short
- Live receipts table, compact (R1–R6, blocks, tx hashes)
- Verify commands (`npx tsx scripts/verify-receipt.ts`, `make probe`)
- Limits as one-liners
- Footer: contract address + runtime hash, one link to the repo

## Landing page — goes

- The Pocket cell's mechanism paragraph (precompile addresses `0x0A01` / `0x0A02`, `pqcKeyStatus`, `pqcVerify`, `settledQoreSealId`, epoch/nonce binding) → one plain line: "What is being paid for stays private. Only the commitment hash is on-chain; the sealed manifest settles at most once."
- The "Or run the full offline gate…" paragraph and `make verify` code block (repo/CI concern)
- The fineprint paragraph ("The same contract's first live run… Full record: deployments/9800.json") — delete entirely
- The footer "Records" column pointing at repo files → replaced by a single link to the repo
- Limits prose → one bold line + at most one short sentence each
- Any other "how this was built" narration

## Constraints

- Every hash, tx hash, block number, amount, and epoch stays verbatim. No re-typing, no rounding.
- The Noir direction, tokens, and the ink fix stay. No restyle.
- `verifier/index.html` stays a single self-contained HTML file.
- The Verifier Space (slug `verifier`) gets the same cleanup, keeping its in-app "Test it in the app" panel — that panel is app function, not README content.
- `README.md` and `docs/` are untouched and remain the documentation home.
- No contract work, no redeploy, no new on-chain state.
