# Evidence e2e — fresh confirmer, full lifecycle, live on Diana

**Run:** 2026-12-02, 21:51:55–21:52:30 UTC (blocks 11169574–11169598).
**Script:** `scripts/evidence-e2e.ts` (run 2, `EVIDENCE_LABEL=2`).
**Contract:** HybridActivationWindow `0xae1896384be019c697cdc4d5b1d5569c642a2e57`, diana, chain 9800. No redeploy.
**Result: 14 PASS, 0 FAIL, 0 BLOCKED, 1 LIMIT (documented).**

## What this run is

The first Evidence-model test with a confirmer that was generated
fresh for the run — a new 24-word mnemonic, never used before — that
registered its own ML-DSA-87 key with proof of possession, confirmed
the Evidence receipt live, genuinely rotated its ML-DSA-87 key
on-chain, and re-proved with the new key. This is the run the
submission's "the confirmer brings the world in" claim rests on: the
confirmer is no longer the test wallet that played the part in every
earlier run.

The Evidence payload is a TEST payload, recorded as such, never as a
real sale: **"receipt: evidence confirmer e2e, 2 Dec 2026, Lagos"**.

## The fresh confirmer

- EVM: `0x563458038E3309CB0D83f05D749a402569aa287d`
- qor1: `qor12c69squwxvyukrvr7pwhfxjqy45652raqh54rr`
- Keys in `.testnet-keys-evidence.json` (chmod 600, gitignored).
  NOT the earlier confirmer `0xc36D…`, NOT Jason's QoreX wallet.
- Funded with 5 QOR from the deployer (bankSend `DC51FE86…`, height
  11169574). Key registered with proof of possession
  (`3D0BA4A8…`, height 11169577). Scoped EVM window opened
  (`F9AE2FE1…`, height 11169580). On-chain `probeKeyStatus`:
  registered, possessionProven, 2752 return bytes.

## Values

- Block: `0xe01422b209b95c2336338170b41b34a6a149471612a53b3b12c9eb73cb55e390`
- Sealed receipt: `0x817551c201bc90cea5abd2b695a6a72166bad76f726e52a58a196947546a8767`
- ctHash: `0xd78ad5191c6ac71247e567d4e8c1cb972a94c4d5a1612be7b1150c99eb400cc3`
- Sealed commitment: `0x2027bed72c96b73bf6e14b34772896c7914eae88af854ac709bc2ea53e5124ba`
  (keccak256(blockId || ctHash) — a DIFFERENT value from sealedId,
  which is caller-chosen.)
- Operator: `0x11bF9347dD4cF6492Ae17414545ED16f96526B32`.
  Merchant: `0x10C33AE8fa2298feE86125430B5ba2a39EeCe783` (the outsider).

## Steps

| Step | What | Result |
| --- | --- | --- |
| S0 | Generate fresh confirmer wallet (new mnemonic) | PASS |
| S1 | Fund with 5 QOR (confirmer uqor 5,000,000) | PASS |
| S2 | Register ML-DSA-87 key + proof of possession | PASS |
| S3 | Scoped EVM windows (confirmer; deployer/operator already live) | PASS |
| S4 | On-chain probeKeyStatus: registered && possessionProven | PASS |
| E1 | Create block (budget 1000, threshold 100) + merchant + seal receipt | PASS — create `0xc7b15f45…` block 11169584; addRecipient `0x2cf475e0…` 11169585; seal `0x9882fbd0…` 11169586 |
| E2 | Activate window with the fresh confirmer (epoch 1) | PASS — `0x9f5c4109…` block 11169588 |
| E3 | Operator spends 50 wei to merchant (epoch 1, nonce 0) | PASS — `0xd9d946ce…` block 11169589; action `0xa7e2efd4…` |
| E4 | Settle sealed receipt (50 wei); second settle reverts | PASS — `0x4edd9889…` block 11169590; action `0x27629516…`; re-settle → SealedAlreadySettled (simulated) |
| E5 | Genuine ML-DSA-87 key rotation + contract rotateKey | PASS — rotation `71FE9DAF…` height 11169592 (new key registered + possessionProven); rotateKey `0x445e2d1e…` block 11169594; re-settle → SealedAlreadySettled; old-epoch spend → EpochConsumed (both simulated) |
| E6 | Re-proof with the NEW keypair: spending resumes | PASS — activation `0x7b4c18d0…` block 11169596; spend `0xe8ac1cb1…` block 11169597; action `0x647998e3…` |
| E7 | Revoke mandate; redeem/spend/activate revert | PASS — revoke `0x0739bfea…` block 11169598; re-settle → SealedAlreadySettled; spend → BlockRevoked; activate → BlockRevoked (all simulated) |
| E8 | Read-back | PASS — spent 150, epochConsumed 3, windowEpoch 3, revoked true, sealed settled, merchant +150 wei |
| E9 | LIMIT | See below |

## The rotation, exactly

The confirmer's ML-DSA-87 key was rotated on-chain with
`MsgRotatePQCKey`: a fresh random keypair, dual-signed rotation
bytes (`rotationSignBytes`), broadcast hybrid-signed with the old
key. The chain emitted `pqc_key_rotated` and the new key is
registered with possessionProven. The re-proof (E6) was signed with
the NEW keypair's secret key and verified locally with `pqcVerify`
before submission, then accepted by the contract's `pqcVerify`
precompile (0x0A01). Rotation also closed the confirmer's EVM window
(`pqc_evm_window_closed`, reason `key_change`) — expected, and
irrelevant: the confirmer sends no EVM transactions in this flow.

## LIMIT (E9) — the trapped reserve

The contract balance is **4500 wei total** across all blocks on the
contract (fusion 900 unspent + aborted RAR block 1 950 + RAR block 2
900 + evidence block 1 900 + this block 850). This block's unspent
share is **850 wei** (budget 1000 − spent 150) and has NO reclaim
path: the ABI has no withdraw/refund/reclaim function. The settled
payment is safe (E8). The owner's unspent reserve IS trapped after
`revokeMandate`. **Do not claim "funds never trapped".**
Key rotation (E5/E6) does NOT trap the reserve — spending resumed
after re-proof.

## The aborted first attempt (run 1)

A first Evidence attempt ran 21:49:41–21:49:53 UTC with a different
fresh confirmer (`0xe58DbE279E37bb99946C5A07bAba8e10937B676a` /
`qor1ukxmufu7x7aen9rvtgrm4w5wzzfhkem2lz52vd`). S0–S4 and E1–E4 all
passed (block `0xc57c9506…`, blocks 11169483–11169488), then E5
failed on a **tooling bug, not the contract**: the script stored the
rotated keypair only AFTER a verification fetch, and `fetchPqcStatus`
caches per address, so the check read the pre-rotation key and
failed — and the rotated keypair's secret was never stored, so that
wallet's registered ML-DSA-87 key is now unholdable. The rotation
itself SUCCEEDED on-chain (tx
`56818352B69CE039F01E3DE62BA76536B084925EC325D1DCB9FA20EB4BD5CA56`,
height 11169491, code 0, `pqc_key_rotated` event). The script was
fixed (store-before-broadcast + `clearPqcStatusCache`) and rerun on
a fresh block with a second fresh confirmer — this record. The
aborted block was left with spent 100, epochConsumed 1, not revoked,
sealed settled; its 900 wei unspent reserve sits in the contract.

## Notes

- The deployer and operator EVM windows had EXPIRED before this run
  (live=false, expiry heights 11145141/11145144). The script
  re-opened them scoped to the contract; the operator window was the
  one still to open when the first attempt was killed by a VM
  restart mid-S3. The run was resumed with `EVIDENCE_RESUME=1`.
- Revert checks were SIMULATIONS (`simulateContract`, read-only),
  not sent transactions. Reverted transactions emit no hash; revert
  selectors only.
- Full values in `deployments/9800.json` under `evidenceE2E`.
