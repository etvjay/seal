# DEPLOYMENTS — diana testnet (chain 9800)

The machine-readable record is [`deployments/9800.json`](../deployments/9800.json).
This file is the human-readable summary. Every value below was fetched
read-only on 2026-12-02; nothing here was copied from memory without a
live check.

## Contract

| Item | Value |
| --- | --- |
| Contract | `0xae1896384be019c697cdc4d5b1d5569c642a2e57` |
| Deploy tx | `0xa6e27a4d5638e688e03ec88b6d6c75c9918565cc2c462f035d3152fae8753a14` |
| Block | 11127860 |
| Time (UTC) | 2026-12-02T04:55:14Z |
| From | `0x837c7970f04e62b35021350a1c11f2782b7390bc` (`qor1sd78ju8sfe3tx5ppx59pcy0j0q4h8y9u3fku07`) |
| Runtime | 8,537 bytes, keccak256 `0xb4d549a592bffc72312d5eefc7df912c73670fd2417032ec95c6ec35b13d87f7` |

Note: the deploy tx is an EVM transaction and is **not** indexed by the
Cosmos `/cosmos/tx/v1beta1/txs/<hash>` endpoint (it returns "tx not found").
It was verified via `eth_getTransactionReceipt` on
`https://evm-testnet.qore.host`, which returns this contract address and
sender. The same applies to the activation/spend/rotation txs — they were
recovered from `eth_getLogs` on the contract address and their event
topics matched to the ABI by keccak256 of the canonical event signatures.

## Funding and keys

- Faucet: 100 QOR to the deployer, claimed by Jason at
  `dashboard.qorechain.io/faucet`, 2026-12-02.
- Split to operator, 10 QOR: tx `00492E27A82D2E477DD7CA9C58202689037D4B2E6B8DB7C9AF9FC54FC284A765`,
  block 11127846, 2026-12-02T04:54:54Z.
- Split to confirmer, 10 QOR: tx `35EF1274B4B745F01BCAF2DB80CA1E6319C2730B8FC11F193BBCE5E8534A915E`,
  block 11127848, 2026-12-02T04:54:57Z.
- ML-DSA-87 key, operator: tx `2705F91356F171BE967C853935AF8757AE6DA3075261E1EC12800D2D25685DAE`,
  block 11127851, 2026-12-02T04:55:01Z, `possessionProven=true`.
- ML-DSA-87 key, confirmer: tx `5EFCC0E8DD0EFCA224D828253CB363C0442016743B502A6C167D78CB3A83AD28`,
  block 11127854, 2026-12-02T04:55:05Z, `possessionProven=true`.
- Scoped EVM windows (`allowedTargets=[contract]`) opened for deployer and
  operator after the deploy.

## Falsification run (2 Dec 2026, all PASS)

| Step | Tx | Block | Time (UTC) |
| --- | --- | --- | --- |
| BlockCreated | `0x774ea839642c7d238d8c9cda1abdccdcc844956c94224175e9683b5e29822f26` | 11127874 | 04:55:35 |
| ManifestSealed | `0x34ea3f7f3ad5f63bd661087564aa1d4526bd913e443fad08de46f67a6951ddc9` | 11127877 | 04:55:39 |
| WindowActivated | `0xe0801a0c3691a5065cdef8c480dda613d05f8db39d39537d9c773fcb07f0089b` | 11127879 | 04:55:42 |
| Spent (action `0x0092c4d1…094d`) | `0x605400abc4806cacdd7660a414a9c663ffeb46039d7d896128869519ad9a4844` | 11127881 | 04:55:45 |
| KeyRotated | `0x9acadd6efee1eaa13426d14b7a0828b909500d232da5f6b0549c57a200039ab4` | 11127882 | 04:55:46 |
| WindowActivated (re-proof) | `0xb7c929ce836ea51955651ba4350e3d370bb0682a9f25f19ecdb1b9914e7fe318` | 11127884 | 04:55:49 |
| Spent (action `0xe4119f25…6c35`) | `0x331b81e0718d2b89388141d58c4ae36ab2583b84ae5a1fed78e0692de5553bda` | 11127885 | 04:55:51 |

Refusals observed live (revert selectors, hashes not recorded — see
`docs/LIMITS.md`): replay → `Replay()`, rotation replay →
`EpochConsumed()`, copied-key spend → `PossessionNotProven()`, inactive
0x0b01 control → fail closed.

Read-back after the run (`make probe`): budget 1000, spent 100,
`epochConsumed` 3, `windowEpoch` 3, both action_ids settled. Deployer
balance after the run: 78.008 QOR.

## How to re-verify

```sh
make verify   # offline: typecheck + 44/44 tests + artifact byte-identity + manifest
make probe    # live, non-blocking: chain id, code hash, block + sealed read-back
```

If `make probe` fails, diana may have re-genesised — re-run the live
setup (`scripts/live-setup.ts` + `npm run fusion`) and update
`deployments/9800.json`; never edit a hash by hand.
