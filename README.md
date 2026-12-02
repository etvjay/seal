# Seal a receipt. Verify it in 2040. — QoreChain Build Before Q-Day

**The confirmer is whoever brings the world in: a witness, or the evidence.**
A business delegates money to an operator — a person or an agent. The
operator cannot spend until a confirmer brings trusted information about
the real world into the system, so the spend is in tune with an event
outside it. One contract, three kinds of truth.

Two products, one shared contract, built and live-proven on QoreChain diana
testnet (chain 9800) for Build Before Q-Day (submission deadline 2 Dec 2026,
23:59 UTC):

- **Hybrid Activation Window** (Quantum Pass) — a spending block with a
  budget, per-recipient caps, an approval threshold and a revocable operator
  mandate, opened only by a second holder's live ML-DSA-87 confirmation.
- **Sealed Bounty Pocket** (Encrypted Apps, same contract) — a sealed
  payload whose terms are sealed off-chain; only its `ctHash` and a
  `settledQoreSealId` replay oracle live on-chain, and a claim settles
  at most once.

See the receipt and its confirmations on the verifier page,
[`verifier/index.html`](verifier/index.html), or re-verify the sealed
receipt yourself, offline, with no key and no spend:

```sh
npx tsx scripts/verify-receipt.ts   # recomputes the receipt's commitment and checks the live chain state
```

## Three confirmers, one product

The confirmer is a *role*, not a person: the contract only knows "a third
holder with a proven post-quantum key," and the sealed manifest is opaque
bytes, so all three models run on the deployed contract with zero code
change. The confirmer is needed only at activation, not at every spend.

1. **The Witness — a person who saw it happen.** A supervisor on site
   confirms the delivery arrived and the job was done. Works anywhere,
   even with no paperwork — and it trusts the person, who must be
   reachable at activation time.
2. **The Evidence — a proof that it happened.** A sealed receipt releases
   a payment. The confirmer brings the evidence and the chain checks the
   commitment — verifiable later by anyone who holds the receipt,
   without trusting anyone's word. The live settlement below is this
   model, run on diana: the receipt "Ama fridge warranty 2026, Lagos",
   sealed and settled, still checkable in 2040.
3. **The Checker — an agent that verified it.** An agent checks a
   shipment's tracking status. What it checked is exactly that: the
   tracking status lookup for the shipment — nothing more.

## Receipts — verify before you read further

| Item | Value |
| --- | --- |
| Contract | `0xae1896384be019c697cdc4d5b1d5569c642a2e57` |
| Deploy tx | `0xa6e27a4d5638e688e03ec88b6d6c75c9918565cc2c462f035d3152fae8753a14` |
| Chain | 9800 (qorechain-diana) |
| Deploy block | 11127860 |
| Deploy time (UTC) | 2026-12-02T04:55:14Z |
| Deployed by (qor1) | `qor1sd78ju8sfe3tx5ppx59pcy0j0q4h8y9u3fku07` |
| Runtime keccak256 | `0xb4d549a592bffc72312d5eefc7df912c73670fd2417032ec95c6ec35b13d87f7` (8,537 bytes) |
| Runtime sha256 | `1e7c0fedaebdd9a5ae2125f656ac928ae129fae9da8772d42f4daf55ff380e48` |

Full receipts, including every treatment tx, block height and timestamp, are
in [`deployments/9800.json`](deployments/9800.json). The one command:

```sh
make verify   # typecheck + 47/47 tests + artifact byte-identity + manifest check, offline
```

## Verify in 10 minutes (no keys, no signing, no spend)

```sh
git clone <this repo> && cd <repo> && npm ci
make verify   # ~15 s: typecheck clean, 47/47 tests, fresh solc 0.8.24 compile
              # reproduces the committed artifact and the manifest hashes
make probe    # OPTIONAL, live, non-blocking: chain id, on-chain code hash,
              # block read-back (budget 1000, spent 100, epochConsumed 3,
              # windowEpoch 3), both action_ids settled, deployer
              # pqcKeyStatus registered && possessionProven
```

QoreChain's explorer has **no source verification**, so the audit path is:
`contracts/compile-input.json` (canonical solc standard-json input, solc
0.8.24, optimizer on, runs 200, deterministic metadata hash — never
`bytecodeHash: none`, which breaks verification) + `artifacts/MANIFEST.sha256`
(keccak256/sha256 of the runtime bytecode) + the receipt above. A fresh
compile from `contracts/compile-input.json` reproduces the on-chain runtime
bytecode byte-for-byte — verified 2026-12-02, and re-checked by
`make verify` on every run. Diana is re-genesised without notice: if a
`make probe` check fails, re-check `deployments/9800.json` against the live
chain before concluding anything about the repo.

## QoreChain tech, verified in repo and on chain

- `pqcKeyStatus` (0x0A02) and `pqcVerify` (0x0A01) are called **with** their
  function selectors (`pqcKeyStatus(address)` 0x850dfe51,
  `pqcVerify(bytes,bytes,bytes)` 0xf52bde0a). Calling either without a
  selector fails on diana (`unknown method selector 00000000`) — this was
  the first build's bug, found by a live probe and fixed before any funded
  run.
- Key status decodes all four return values
  `(bool registered, uint8 algorithmId, bytes pubkey, bool possessionProven)`
  and gates on `registered && possessionProven`, with a 160-byte minimum
  returndata length. A registered-but-unproven key fails the gate.
- Every precompile call asserts returndata length before decoding
  (`>= 160` bytes for key status, `== 32` for verify). Empty `0x` from an
  inactive precompile is never treated as true.
- The live run's qor1 trail: faucet claim 100 QOR to the deployer,
  10 QOR splits to operator (tx `00492E27…284A765`, block 11127846) and
  confirmer (tx `35EF1274…4A915E`, block 11127848), ML-DSA-87 key
  registrations for operator (tx `2705F913…25685DAE`, block 11127851) and
  confirmer (tx `5EFCC0E8…A83AD28`, block 11127854), both
  `possessionProven=true`. Scoped EVM windows (`allowedTargets=[contract]`)
  opened for deployer and operator after the deploy.
- No keeper, no cron, no indexer, no off-chain attestation anywhere in the
  contract path. The contract is a fresh build written during the fest —
  not a MoneyblocksVault copy, not a Mezo Trove port; the reserve is
  native QOR.

## PQ correctness — the four falsifications (live, 2026-12-02)

Each was observed on diana with the tx hash, block and read-back command in
[`deployments/9800.json`](deployments/9800.json). Read-back:
`npx tsx scripts/probe.ts` (or `make probe`).

| # | Falsification | Result |
| --- | --- | --- |
| 1 | Spend succeeds under a fresh hybrid confirmation | PASS — activation `0xe0801a0c…0089b` (block 11127879), spend `0x605400ab…844` (block 11127881), `Spent` event, action `0x0092c4d1…094d` settled |
| 2 | Replay of the IDENTICAL `action_id` reverts | PASS — reverts `Replay()` from storage-only state |
| 3 | Rotate the key, replay again | PASS — rotation `0x9acadd6e…39ab4` (block 11127882), replay reverts `EpochConsumed()` from storage-only state |
| 4 | Re-proof restores spending (not bricked) | PASS — activation `0xb7c929ce…e318` (block 11127884), spend `0x331b81e0…3bda` (block 11127885), action `0xe4119f25…6c35` settled |
| + | Copied-key spend refused | PASS — reverts `PossessionNotProven()` |
| + | Fail-open control (inactive 0x0b01 returns empty `0x`) | PASS — gates fail closed |
| 5 | **Redeem after revoke** (ProofPass steal, council run 12) | PASS — key rotation: re-settle reverts `SealedAlreadySettled`, old-epoch spend reverts `EpochConsumed`; re-proof restores spending; mandate revocation: re-settle reverts `SealedAlreadySettled`, spend and activation revert `BlockRevoked`. Read-back: spent 100, revoked, sealed settled, merchant +100 wei. Blocks 11131165–11131177, script `scripts/redeem-after-revoke.ts` |

On-chain read-back after the run: budget 1000, spent 100, `epochConsumed` 3,
`windowEpoch` 3, both action_ids settled. The step the council once listed
as unresolved — whether 0x0A01 accepts a locally generated ML-DSA-87
signature — is **resolved**: the confirmer's locally generated keypair
(2,592-byte pubkey, 4,627-byte signatures) activated the window on-chain.

**The one limit the redeem-after-revoke run found:** revocation is a stop,
not a rollback — settled payments stand and no new spend happens. But the
owner's unspent reserve has **no reclaim path** after `revokeMandate` (the
contract has no withdraw/refund function; 900 wei for that block, 2,750 wei
total across all blocks on the contract, sits locked). So never claim
"funds never trapped" for the owner after mandate revocation. Key rotation
does not trap the reserve — re-proof restores spending. Full detail in
[`docs/LIMITS.md`](docs/LIMITS.md).

Honest gap, stated plainly: the three refusal attempts (replay,
rotation-replay, copied-key) were observed live with their revert
selectors, but their transaction hashes were **not recorded** by the
live-run script, and reverted transactions emit no event logs, so they
cannot be recovered from `eth_getLogs`. See `deployments/9800.json`.

## Originality — the mechanism, not adjectives

The reusable primitive is **possession-proof + epoch-bound second-party
activation**: a spending authority that is only live while a second
holder's ML-DSA-87 key is possession-proven *and* the epoch it confirmed
is still current. Lapsing or rotating the key mutates the authority in
contract storage (`epochConsumed`), so the same confirmation can never be
replayed and a copied public key alone can never spend. No self-score is
printed anywhere in this repo — the council's own scoring of this idea was
disputed (see [`docs/LIMITS.md`](docs/LIMITS.md)), and a number here
would be an assertion, not evidence.

## Clarity — how it fits together

```
                    ┌─────────────────────────────┐
                    │  HybridActivationWindow     │
                    │  0xae18…2e57 (diana 9800)   │
                    │                             │
  owner ──createBlock──▶  block: budget, caps,    │
  (funds reserve)         policyHash, threshold   │
                    │                             │
  confirmer ──activateWindow──▶  pqcKeyStatus    │
  (ML-DSA-87 sig)         (0x0A02) + pqcVerify   │
                    │     (0x0A01) → windowEpoch │
                    │                             │
  operator ──spend──▶  action_id = keccak256(    │
  (inside window)         chainId, contract,      │
                    │     blockId, operator,      │
                    │     epoch, nonce)           │
                    │     settled[action_id] ✓    │
                    │     (replay → Replay())     │
                    │                             │
  key rotation ──▶  epochConsumed += 1           │
                    │     old window dead in      │
                    │     storage (replay →       │
                    │     EpochConsumed());       │
                    │     re-proof re-opens it    │
                    │                             │
  sealed bounty ──▶  ctHash + settledQoreSealId  │
  (off-chain seal)        only; decrypt is        │
                    │     client-side (see LIMITS)│
                    └─────────────────────────────┘
```

Threat model: [`docs/THREAT-MODEL.md`](docs/THREAT-MODEL.md). Limits, in
falsifier phrasing: [`docs/LIMITS.md`](docs/LIMITS.md). Deployment record:
[`docs/DEPLOYMENTS.md`](docs/DEPLOYMENTS.md).

## Hybrid Activation Window — how it was built

**Source:** Reed Council deliberation run `a598f132137b419a`, thought
`2232eba03970` (1 Dec 2026), fusing DIAL v0.2 with the use case of Jason's
own `Jaydearcadian/blocks-and-pockets` (MoneyblocksVault). Full records:
`~/workspace/agent-reed-council/QORECHAIN_DIAL_FUSION.md`,
`QORECHAIN_USABLE_MONEYBLOCKS.md`. (The first fusion attempt, run
`c4368c6940cd453a`, failed in 16s — the facilitator hit its 8192-token
limit — and was retried shorter; that failed run produced no verdict
and must not be cited.) The submission-repo scaffold follows council
run 9 (run `da343e8bd8f54ad8`, thought `69afba5e6bdf`, 2 Dec 2026):
`~/workspace/agent-reed-council/QORECHAIN_SUBMISSION_REPO.md`.

**The fusion — which DIAL mechanism, which Moneyblocks mechanism:**
- DIAL: durable `action_id` (`keccak256(chainId, contract, blockId,
  operator, epoch, nonce)`), immutable `policyHash` per block, escrow
  reservation (the block is funded with native QOR at creation),
  hybrid activation (a second holder's confirmation opens the window;
  the window also lapses at its deadline), delivery-vs-execution
  recovery (a lost response is re-relayed, not re-executed — the
  `settled` map is the at-most-once guard), at-most-once settlement
  (`settled[action_id]` is marked before any transfer, so a replay
  reverts `Replay()` from storage reads only).
- Moneyblocks: blocks of spending money with per-block recipients and
  caps, an operator who spends only inside the owner's limits, an
  approval threshold for large spends, and owner revocation at any time.
- EA lane (same contract): a QoreSeal-style sealed manifest — only the
  `ctHash` and a `settledQoreSealId` replay oracle live on-chain.
  Decryption / AEAD checking is off-chain and client-side; the
  contract gates only on the commitment and on `pqcKeyStatus`.

**What this does and does not claim:**
- ✅ Window opens only on a second holder's live hybrid confirmation
  (possession-proven via 0x0A02, ML-DSA-87 signature verified via
  0x0A01); rotation bumps `epochConsumed` and invalidates the old
  window in storage; re-proof re-opens it — the block is not bricked.
- ✅ At-most-once settlement via the `settled` map and the
  `settledQoreSealId` oracle; replay reverts in-transaction from
  storage reads only — no keeper, no cron, no off-chain call.
- ✅ Every precompile call asserts returndata length before decoding
  (`>= 160` bytes for key status — the live-probed minimum for
  `(bool, uint8, bytes, bool)` — `== 32` for verify). Empty 0x from
  an inactive precompile is never treated as true. Both precompiles
  are called WITH their function selector (`pqcKeyStatus(address)`
  0x850dfe51, `pqcVerify(bytes,bytes,bytes)` 0xf52bde0a); calling
  either without a selector fails on diana.
- ❌ Never a bare possession bit as authority — possession is
  re-checked at activation/settlement time, and the epoch counter is
  what makes lapse/rotation mutate authority.
- ❌ Never "decryption failed" — ML-KEM implicit rejection returns
  garbage, not an error; refusal is claimed only via the ctHash
  commitment / AEAD-tag check.
- ❌ Never a MoneyblocksVault copy, never a Mezo Trove port — this is
  a fresh contract written during the fest; the reserve is native QOR.
- ❌ Never a keeper, cross-pocket dashboard, Sponsor Pass, Encrypted
  Invoice Rail, or the bare possession-bit pass — none of those are
  built, and the spike treats needing one as FAIL.
- ⚠️ Sealed Bounty Pocket wording: "sealed payload, at-most-once claim
  live; second-browser decrypt locally verified only". The Pocket's
  second-browser decryption was checked in the local mirror (flipped
  byte fails the AEAD/commitment check), not in the live spike — see
  [`docs/LIMITS.md`](docs/LIMITS.md).

**Fusion falsification spike (90-min timebox, before any UI work):**

```sh
npm run fusion -- --dry-run   # read-only first: chain id, probes, window status
npm run fusion                # live: deploys if needed, runs (a)-(f)
```

- (a) Deploy + pre-deployed reserve (funded `createBlock`).
- (b) Spend succeeds under an open window with a fresh hybrid confirmation.
- (c) Replay of the IDENTICAL `action_id` reverts `Replay()`; rotate the
  key and replay again — it must revert `EpochConsumed()` from
  storage-only state, with no off-chain call.
- (d) Re-proof opens a new window; the operator block spends again
  (not bricked).
- (e) Classical-only / copied-key spend is refused (`PossessionNotProven`
  or `FailClosed`).
- (f) Fail-open control: staticcall to the inactive 0x0b01 precompile
  returns empty 0x, and the gates still fail closed on it.

PASS = (a)–(f) all observed with tx hashes / revert strings captured.
FAIL = the replay lands, any gate fails open on empty returndata, a
copied-key spend succeeds, the block bricks after rotation, or any
treatment needs a keeper/cron/off-chain attestation. On FAIL: kill the
EA lane and ship Hybrid Activation Window alone; if the QP lane also
fails, fall back to Key-Rotation Kill Switch / Per-Counterparty Ceiling.
The script fails closed: it refuses to run with a missing/malformed/
placeholder key, exits non-zero on FAIL, exits 2 on BLOCKED, and never
prints a private key, mnemonic, signature, or public key value. The
confirmer's ML-DSA-87 signatures (`QORE_FUSION_CONFIRM_SIG` /
`_SIG_2`) cannot be fabricated by the script — they must come from the
confirmer's key; without them the activation treatments are
BLOCKED, not failed. **Live result (2 Dec 2026): PASS, all treatments,
see the falsifications table above and `deployments/9800.json`.**

**Regenerating the fusion artifact** (same plain command as Counter,
no `--via-ir`):

```sh
npx solc@0.8.24 --optimize --abi --bin -o out contracts/HybridActivationWindow.sol
```

The canonical, verifiable input is `contracts/compile-input.json`
(solc standard-json, 0.8.24, optimizer on, runs 200). `make verify`
recompiles from it and checks the artifact and manifest — regenerate
the artifact after ANY edit to the `.sol`, then re-run `make verify`.
Note: solc embeds a metadata hash of the source in the bytecode, so
even a comment edit changes the bytecode.

**Local checks (no node, no key, no spend):**

```sh
npm run typecheck   # tsc --noEmit
npm test            # tsx --test scripts/onrun.test.ts scripts/fusion.test.ts scripts/verify-receipt.test.ts (47 tests)
make verify         # typecheck + tests + artifact byte-identity + manifest check
make probe          # live read-only probes (optional, non-blocking)
```

**Submission checklist:**
- [ ] Public GitHub repo (this tree is the repo-to-be; not yet pushed)
- [x] Apache-2.0 LICENCE file in repo (`LICENSE`)
- [ ] README credits (create-qorechain-dapp folder + command, kits used)
- [ ] Featured image
- [ ] Video ≤ 3 minutes (the 3-minute demo: hybrid confirmation opens the
      window → spend lands → replay reverts → rotate → re-proof spends)
- [ ] ≥ 1 qor1 testnet address on the project page + "Check again"
- [x] Fusion spike green on testnet (tx hashes captured in
      `deployments/9800.json`)
- [ ] Deadline: 2 Dec 2026, 23:59 UTC — the deadline snapshot is judged;
      there is no submit button.

## Project layout

```
contracts/
  Counter.sol                  # the Solidity source (starter)
  Counter.artifact.ts          # compiled ABI + creation bytecode (committed)
  OneRunPayroll.sol            # C v3 OneRun Payroll (see below)
  OneRunPayroll.artifact.ts    # compiled ABI + creation bytecode (committed)
  HybridActivationWindow.sol   # DIAL + Moneyblocks fusion (submission contract)
  HybridActivationWindow.artifact.ts  # compiled ABI + creation bytecode (committed)
  compile-input.json           # canonical solc standard-json input (submission contract)
scripts/
  deploy.ts                    # viem deploy + interact script using @qorechain/evm
  onrun.ts                     # pure off-chain OneRun logic (Merkle, AAD, EIP-712, caps)
  onrun.test.ts                # local tests: npm test (no node, no key, no spend)
  x1-spike.ts                  # X1 refusal spike: npm run x1 [-- --dry-run]
  fusion.ts                    # pure off-chain fusion logic (action_id, epoch, sealed manifest)
  fusion.test.ts               # local fusion tests (no node, no key, no spend)
  fusion-spike.ts              # fusion falsification spike: npm run fusion [-- --dry-run]
  redeem-after-revoke.ts       # redeem-after-revoke live test (council run 12): npx tsx --env-file=.env.fusion scripts/redeem-after-revoke.ts
  live-setup.ts                # live setup: split funds, register ML-DSA keys, open windows, deploy
  probe.ts                     # read-only live probes: make probe (optional, non-blocking)
  verify-receipt.ts            # offline receipt re-verify: npx tsx scripts/verify-receipt.ts
  verify-receipt.test.ts       # offline receipt tests + banned-claim guard
  verify-artifact.mjs          # recompile + byte-identity + manifest check (make verify)
  make-manifest.mjs            # regenerate + drift-check artifacts/MANIFEST.sha256
artifacts/
  MANIFEST.sha256              # keccak256 + sha256 of the deployed runtime bytecode
verifier/
  index.html                   # verifier page: the sealed receipt + its three confirmers
deployments/
  9800.json                    # full receipts: deploy, splits, key regs, treatments
docs/
  DEPLOYMENTS.md  THREAT-MODEL.md  LIMITS.md
Makefile                       # make verify / make manifest / make probe
LICENSE                        # Apache-2.0, 2026 Jason
```

## Compiling the contract

To keep the toolchain light, this template ships a **pre-compiled artifact**
(`contracts/Counter.artifact.ts`) so `pnpm run deploy` works without a Solidity
build pipeline. If you edit `Counter.sol`, regenerate the artifact with `solc`:

```sh
# produces out/Counter_sol_Counter.abi and out/Counter_sol_Counter.bin
npx solc@0.8.24 --optimize --abi --bin -o out contracts/Counter.sol
```

Then copy the `.abi` JSON into `counterAbi` and the `.bin` hex (prefixed with
`0x`) into `counterBytecode` in `contracts/Counter.artifact.ts`. (You can also
wire in a fuller toolchain such as Foundry or Hardhat if you prefer.)

## OneRun Payroll (C v3) — Build Before Q-Day, Encrypted Apps

**Source:** Reed Council deliberation run `223764c895614589`, thought
`fc6983084eb1` (1 Dec 2026), building on C v2 QuorumSeal (thought
`6f3dc42334da`) and the original 5 ideas (thought `b508f0b9be2e`). Full
records: `~/workspace/agent-reed-council/QORECHAIN_C_V3_UNIQUE.md`,
`QORECHAIN_C_STRENGTHENED.md`, `QORECHAIN_5_IDEAS.md`.

**What it is, in one sentence:** one payroll run in which an approver's
ML-DSA-87 approval is a capability bounded by that run — usable only
inside the run's scope, only for the department the approver is rostered
for, and only until that sub-run's quorum releases its DEK.

**The mechanism:** `createRun` freezes a header (caps, deadline,
rosterRoot); `addSubRun` adds one sub-run commitment at a time (N
commitments under one run header, each with its own independent k_i);
`sealRun` freezes `headerCommit`. An approver proves, with a Merkle
proof of `(deptId, approver)` against the frozen rosterRoot, that they
are rostered for that sub-run's department. Cross-department approval
and creator self-approval revert `NotSegregated()`. Release needs k_i
distinct rostered approvals, each bound to an EIP-712 digest over
`(chainId, PURPOSE_DEK_RELEASE, runId, i, ctHash_i, nonce)` with a
used-nonce + deadline check. The DEK itself never goes on-chain — only
its commitment is emitted in `DekReleased`.

**The narrowed claim — what this does and does not claim:**
- ✅ Quorum-gated *release* + differential disclosure (per-scope
  envelopes, different plaintexts under different keys).
- ✅ Contract-level value/tx caps keyed by runId.
- ❌ Never "no single party can decrypt" — ML-KEM decapsulation is not
  shareable; only quorum-gated release may be claimed.
- ❌ Never "per-run window" — the EVM window is per-*account* and opening
  one replaces any open window. Per-run isolation needs a fresh
  HD-derived approver *account* per run. Say "per-run account".
- ❌ Never HKDF-derived department keys — k_i are independent, supplied
  per sub-run, never derived from a shared key.
- ❌ Never "the window bounds ERC-20 amounts" — token transfers carry
  zero declared value; caps live in the contract.
- ❌ Never shared decryption, never hidden amounts/headcount/recipient
  count (envelope size leaks recipient count), never revocation.
- ⚠️ Unresolved: whether `pqcVerify` (0x0A01) can verify a third party's
  ML-DSA-87 signature from inside EVM code. ML-DSA signatures are
  therefore NOT verified on-chain here; approvals are k distinct
  on-chain transactions from rostered addresses, admitted under each
  approver's hybrid-signed window (account-level ML-DSA binding).
- ⚠️ The council is split on whether this is a genuine standout. The
  Skeptic's line, recorded: it is an honest composition, not a standout
  today; its only route to standout is the X1 refusal test passing.
  Originality is capped 9–11/15 (Quaestor/Agama occupy scoped view).
  Per-department sub-runs are a data model (N commitments, one approval
  path), not n key ceremonies.

**60-second demo script:**
1. (0:00) Approver for ENG tries to approve the OPS sub-run → revert
   `NotSegregated()`.
2. (0:15) Same key tries a tx to a non-listed target → window refusal,
   pqc code 26/27/28.
3. (0:30) DEK release with k_i−1 approvals reverts (`QuorumNotReached`);
   with k_i it succeeds and the envelope decrypts.
4. (0:45) The OPS key tried against the ENG ciphertext → named
   `RECIPIENT_MISMATCH`, distinct from `PARSE_ERROR` / `AUTH_FAIL`,
   never plaintext.

**X1 refusal spike (150-min timebox, before any UI work):**

```sh
npm run x1 -- --dry-run   # read-only first: chain id, simulations, window status
npm run x1                # live: deploys if needed, creates R1/R2, runs all treatments
```

PASS = all four treatments + the negative control behave as specified,
with tx hashes / revert strings captured. FAIL = any cross-run or
cross-department decryption returns plaintext (even garbage that
parses), any self-approval path succeeds, or any refusal returns a
vacuous empty 0x. On FAIL, flip to B WindowBreak/BlastRadius intact.
The script fails closed: it refuses to run with a missing/malformed/
placeholder key, exits non-zero on FAIL, exits 2 on BLOCKED
(prerequisites not met — e.g. no scoped window open in QoreX), and
never prints a private key or mnemonic.

**Hour-6 gate:** if the DEK-gated release + raw-RPC SoD revert are not
green by hour 6, freeze the claim set to the three reverts + the
Unbacked receipt and ship that video rather than a wider demo.

**Regenerating the OneRun artifact** (same plain command as Counter,
no `--via-ir` — the contract is split into `createRun` / `addSubRun` /
`sealRun` precisely so it compiles under the plain optimizer build):

```sh
npx solc@0.8.24 --optimize --abi --bin -o out contracts/OneRunPayroll.sol
# then regenerate contracts/OneRunPayroll.artifact.ts from out/ in the
# same shape as Counter.artifact.ts (ABI as const, 0x-prefixed bytecode)
```

**Local checks (no node, no key, no spend):**

```sh
npm run typecheck   # tsc --noEmit
npm test            # tsx --test scripts/onrun.test.ts (16 tests)
```

**Submission checklist — all TODO, none claimed done:**
- [ ] Public GitHub repo, MIT or Apache-2.0 with LICENCE file in repo
- [ ] README credits (create-qorechain-dapp folder + command, kits used)
- [ ] Featured image
- [ ] Video ≤ 3 minutes (the 3-minute demo script in docs/DEMO-SCRIPT.md)
- [ ] ≥ 1 qor1 testnet address on the project page + "Check again"
- [ ] X1 spike green on testnet (tx hashes captured)
- [ ] Deadline: 2 Dec 2026, 23:59 UTC — the deadline snapshot is judged;
      there is no submit button.

## Using `@qorechain/evm` before it is published

`@qorechain/evm` is published to npm - once published, `pnpm install` just
works. Until then, scaffold with the CLI's `--local` flag to rewrite the
dependency to a `file:` link into the SDK monorepo, then build the workspace
packages first:

```sh
# at the qorechain-sdk monorepo root
pnpm -r build
# then scaffold with --local
npx create-qorechain-dapp my-dapp --template evm-solidity --local
```
