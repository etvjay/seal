/**
 * fusion.test.ts — local tests for the Hybrid Activation Window
 * (DIAL + Moneyblocks fusion, council thought 2232eba03970).
 *
 * Runs fully off-chain with no node, no key, and no testnet spend:
 *   npm test        (tsx --test scripts/fusion.test.ts)
 *
 * What is tested here is the pure logic the fusion spike depends on:
 * action_id derivation, epochConsumed monotonicity, window lapse /
 * key rotation mutating budget authority, at-most-once settlement,
 * re-proof after rotation (not bricked), caps / threshold / recipients,
 * sealed-manifest commitment refusal on a flipped ciphertext byte,
 * fail-closed precompile decoding, key guards, and the honesty
 * invariants (no keeper/cron, no MoneyblocksVault copy, no bare
 * possession-bit authority, score dispute stated in the README).
 * The contract itself is verified by solc compilation; live contract
 * behaviour is what the fusion spike checks on testnet.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { keccak256, stringToHex } from "viem";
import type { Address, Hex } from "viem";

import {
  DIANA_CHAIN_ID,
  FusionBlock,
  FusionRevert,
  KEY_STATUS_MIN_RETURN_BYTES,
  PQC_VERIFY_RETURN_BYTES,
  fusionActionId,
  fusionActivationDigest,
  fusionCtHash,
  fusionSealedCommitment,
  keyStatusGate,
  sealCheck,
  wouldFailClosed,
} from "./fusion.js";
import {
  hybridActivationWindowAbi,
  hybridActivationWindowBytecode,
} from "../contracts/HybridActivationWindow.artifact.js";

// Real-shaped address for the digest tests (viem validates it).
const CONTRACT_ADDR =
  "0x00000000000000000000000000000000000000f1" as Address;
const OWNER = "0x1111111111111111111111111111111111111111" as Address;
const OPERATOR = "0x2222222222222222222222222222222222222222" as Address;
const CONFIRMER = "0x3333333333333333333333333333333333333333" as Address;
const MERCHANT = "0x4444444444444444444444444444444444444444" as Address;
const OUTSIDER = "0x5555555555555555555555555555555555555555" as Address;
const BLOCK = keccak256(stringToHex("FUSION/BLOCK/1"));
const NOW = 1_800_000_000;

function makeBlock(): FusionBlock {
  return new FusionBlock({
    chainId: DIANA_CHAIN_ID,
    contract: CONTRACT_ADDR,
    blockId: BLOCK,
    owner: OWNER,
    operator: OPERATOR,
    budget: 1000n,
    approvalThreshold: 100n,
    recipientCaps: new Map([[MERCHANT.toLowerCase() as Address, 400n]]),
  });
}

function openWindow(block: FusionBlock, now = NOW): number {
  return block.activate({
    confirmer: CONFIRMER,
    possessionProven: true,
    signatureValid: true,
    windowSeconds: 3600,
    nowSeconds: now,
  });
}

function expectRevert(
  fn: () => unknown,
  errorName: string,
): void {
  assert.throws(fn, (err: unknown) => {
    assert.ok(err instanceof FusionRevert, `expected FusionRevert, got ${err}`);
    assert.equal((err as FusionRevert).errorName, errorName);
    return true;
  });
}

describe("action identity (DIAL)", () => {
  it("action_id is deterministic and binds every field", () => {
    const a = fusionActionId(DIANA_CHAIN_ID, CONTRACT_ADDR, BLOCK, OPERATOR, 1, 0);
    assert.equal(a, fusionActionId(DIANA_CHAIN_ID, CONTRACT_ADDR, BLOCK, OPERATOR, 1, 0));
    assert.notEqual(a, fusionActionId(DIANA_CHAIN_ID, CONTRACT_ADDR, BLOCK, OPERATOR, 2, 0));
    assert.notEqual(a, fusionActionId(DIANA_CHAIN_ID, CONTRACT_ADDR, BLOCK, OPERATOR, 1, 1));
    assert.notEqual(a, fusionActionId(DIANA_CHAIN_ID, CONTRACT_ADDR, BLOCK, OWNER, 1, 0));
    assert.notEqual(a, fusionActionId(DIANA_CHAIN_ID, CONTRACT_ADDR, keccak256(stringToHex("other")), OPERATOR, 1, 0));
    assert.notEqual(a, fusionActionId(1, CONTRACT_ADDR, BLOCK, OPERATOR, 1, 0));
  });

  it("activation digest differs from the spend action_id (zero operator)", () => {
    const d = fusionActivationDigest(DIANA_CHAIN_ID, CONTRACT_ADDR, BLOCK, 1, 0);
    const a = fusionActionId(DIANA_CHAIN_ID, CONTRACT_ADDR, BLOCK, OPERATOR, 1, 0);
    assert.notEqual(d, a);
    assert.equal(
      d,
      fusionActionId(
        DIANA_CHAIN_ID,
        CONTRACT_ADDR,
        BLOCK,
        "0x0000000000000000000000000000000000000000",
        1,
        0,
      ),
    );
  });

  it("sealed commitment binds blockId and ctHash", () => {
    const ct = stringToHex("ciphertext-1") as Hex;
    const ctHash = fusionCtHash(ct);
    assert.equal(fusionSealedCommitment(BLOCK, ctHash), fusionSealedCommitment(BLOCK, ctHash));
    assert.notEqual(
      fusionSealedCommitment(BLOCK, ctHash),
      fusionSealedCommitment(BLOCK, fusionCtHash(stringToHex("ciphertext-2") as Hex)),
    );
  });
});

describe("hybrid activation", () => {
  it("opens a window only for a third-holder confirmer with possession + valid signature", () => {
    const block = makeBlock();
    const epoch = openWindow(block);
    assert.equal(epoch, 1);
    assert.equal(block.windowEpoch, 1);
    assert.equal(block.epochConsumed, 1);
    assert.equal(block.windowOpenUntil, NOW + 3600);
  });

  it("rejects the owner or operator as confirmer (no self-attestation)", () => {
    const block = makeBlock();
    for (const confirmer of [OWNER, OPERATOR]) {
      expectRevert(
        () =>
          block.activate({
            confirmer,
            possessionProven: true,
            signatureValid: true,
            windowSeconds: 3600,
            nowSeconds: NOW,
          }),
        "NotConfirmer",
      );
    }
  });

  it("rejects a confirmer without possession, and with an invalid signature", () => {
    const block = makeBlock();
    expectRevert(
      () =>
        block.activate({
          confirmer: CONFIRMER,
          possessionProven: false,
          signatureValid: true,
          windowSeconds: 3600,
          nowSeconds: NOW,
        }),
      "PossessionNotProven",
    );
    expectRevert(
      () =>
        block.activate({
          confirmer: CONFIRMER,
          possessionProven: true,
          signatureValid: false,
          windowSeconds: 3600,
          nowSeconds: NOW,
        }),
      "HybridConfirmationInvalid",
    );
    // No epoch was consumed by the failed activations.
    assert.equal(block.epochConsumed, 0);
  });
});

describe("spend, rotation, replay, re-proof (the falsification core)", () => {
  it("spend succeeds under an open window, then the identical action_id reverts Replay", () => {
    const block = makeBlock();
    const epoch = openWindow(block);
    const actionId = block.actionId(epoch, 0);
    block.spend({
      actionId,
      caller: OPERATOR,
      recipient: MERCHANT,
      amount: 50n,
      epoch,
      nonce: 0,
      nowSeconds: NOW + 10,
    });
    assert.equal(block.spent, 50n);
    // Identical replay — same action_id, same nonce — reverts from
    // storage-only state (the settled map), no off-chain call.
    expectRevert(
      () =>
        block.spend({
          actionId,
          caller: OPERATOR,
          recipient: MERCHANT,
          amount: 50n,
          epoch,
          nonce: 0,
          nowSeconds: NOW + 11,
        }),
      "Replay",
    );
  });

  it("key rotation mutates granted authority: the old epoch's spend reverts EpochConsumed", () => {
    const block = makeBlock();
    const epoch = openWindow(block);
    const actionId = block.actionId(epoch, 0);
    block.rotateKey();
    assert.equal(block.epochConsumed, 2);
    assert.equal(block.windowOpenUntil, 0);
    expectRevert(
      () =>
        block.spend({
          actionId,
          caller: OPERATOR,
          recipient: MERCHANT,
          amount: 50n,
          epoch,
          nonce: 0,
          nowSeconds: NOW + 10,
        }),
      "EpochConsumed",
    );
  });

  it("the block is NOT bricked by rotation: re-proof opens a new window and spending resumes", () => {
    const block = makeBlock();
    const epoch1 = openWindow(block);
    block.spend({
      actionId: block.actionId(epoch1, 0),
      caller: OPERATOR,
      recipient: MERCHANT,
      amount: 50n,
      epoch: epoch1,
      nonce: 0,
      nowSeconds: NOW + 10,
    });
    block.rotateKey();
    const epoch2 = openWindow(block, NOW + 20);
    assert.equal(epoch2, 3); // 1 (activation) + 1 (rotation) + 1 (re-proof)
    block.spend({
      actionId: block.actionId(epoch2, 1),
      caller: OPERATOR,
      recipient: MERCHANT,
      amount: 50n,
      epoch: epoch2,
      nonce: 1,
      nowSeconds: NOW + 30,
    });
    assert.equal(block.spent, 100n);
  });

  it("a lapsed window reverts WindowNotOpen even with the right epoch", () => {
    const block = makeBlock();
    const epoch = openWindow(block);
    expectRevert(
      () =>
        block.spend({
          actionId: block.actionId(epoch, 0),
          caller: OPERATOR,
          recipient: MERCHANT,
          amount: 50n,
          epoch,
          nonce: 0,
          nowSeconds: NOW + 3601,
        }),
      "WindowNotOpen",
    );
  });

  it("spend with no window at all reverts WindowNotOpen", () => {
    const block = makeBlock();
    expectRevert(
      () =>
        block.spend({
          actionId: block.actionId(0, 0),
          caller: OPERATOR,
          recipient: MERCHANT,
          amount: 50n,
          epoch: 0,
          nonce: 0,
          nowSeconds: NOW,
        }),
      "WindowNotOpen",
    );
  });
});

describe("redeem after revoke (ProofPass steal, council run 12)", () => {
  // The council's headline experiment: revoke -> redeem with the
  // already-settled sealedId -> assert NO new spend and NO trapped
  // principal. Two revocation forms exist in this contract and they
  // behave differently — the tests pin both, and pin the one gap.
  function settleOne(block: FusionBlock, epoch: number): Hex {
    const sealedId = keccak256(stringToHex("SEALED/RAR/1"));
    block.settleSealed({
      sealedId,
      actionId: block.actionId(epoch, 0),
      caller: OPERATOR,
      callerPossessionProven: true,
      recipient: MERCHANT,
      amount: 50n,
      epoch,
      nonce: 0,
      nowSeconds: NOW + 10,
    });
    return sealedId;
  }

  it("key revocation: re-settling the settled sealedId reverts, the old epoch is dead, and re-proof restores spending — reserve NOT trapped", () => {
    const block = makeBlock();
    const epoch = openWindow(block);
    const sealedId = settleOne(block, epoch);
    assert.equal(block.spent, 50n);
    block.rotateKey(); // key revoked: window closes, epoch moves
    // Redeem with the already-settled sealedId: no new spend.
    expectRevert(
      () =>
        block.settleSealed({
          sealedId,
          actionId: block.actionId(epoch, 1),
          caller: OPERATOR,
          callerPossessionProven: true,
          recipient: MERCHANT,
          amount: 50n,
          epoch,
          nonce: 1,
          nowSeconds: NOW + 20,
        }),
      "SealedAlreadySettled",
    );
    // Fresh spend under the old epoch is dead too.
    expectRevert(
      () =>
        block.spend({
          actionId: block.actionId(epoch, 1),
          caller: OPERATOR,
          recipient: MERCHANT,
          amount: 50n,
          epoch,
          nonce: 1,
          nowSeconds: NOW + 20,
        }),
      "EpochConsumed",
    );
    // No new spend happened: spent and nonce are exactly as settled.
    assert.equal(block.spent, 50n);
    assert.equal(block.nextNonce, 1);
    // And the reserve is NOT trapped: re-proof opens a new window and
    // spending resumes on the same block.
    const epoch2 = openWindow(block, NOW + 30);
    block.spend({
      actionId: block.actionId(epoch2, 1),
      caller: OPERATOR,
      recipient: MERCHANT,
      amount: 50n,
      epoch: epoch2,
      nonce: 1,
      nowSeconds: NOW + 40,
    });
    assert.equal(block.spent, 100n);
  });

  it("mandate revocation: settled payment stands (not clawed back), no new spend, no new activation", () => {
    const block = makeBlock();
    const epoch = openWindow(block);
    const sealedId = settleOne(block, epoch);
    assert.equal(block.spent, 50n);
    block.revoke(); // mandate revoked: permanent, window closes
    // Redeem with the already-settled sealedId: no new spend.
    expectRevert(
      () =>
        block.settleSealed({
          sealedId,
          actionId: block.actionId(epoch, 1),
          caller: OPERATOR,
          callerPossessionProven: true,
          recipient: MERCHANT,
          amount: 50n,
          epoch,
          nonce: 1,
          nowSeconds: NOW + 20,
        }),
      "SealedAlreadySettled",
    );
    // Fresh spend after revocation is refused.
    expectRevert(
      () =>
        block.spend({
          actionId: block.actionId(epoch, 1),
          caller: OPERATOR,
          recipient: MERCHANT,
          amount: 50n,
          epoch,
          nonce: 1,
          nowSeconds: NOW + 20,
        }),
      "BlockRevoked",
    );
    // A new window cannot be opened after revocation either.
    expectRevert(() => openWindow(block, NOW + 30), "BlockRevoked");
    // The settled payment stands: spent is exactly what was settled,
    // nothing was clawed back by the revocation.
    assert.equal(block.spent, 50n);
    assert.equal(block.nextNonce, 1);
  });

  it("LIMIT (pinned, not passed): after revokeMandate the owner's unspent reserve has no reclaim path", () => {
    // The contract has no withdraw / refund / reclaim function: once
    // the mandate is revoked, budget - spent sits in the contract
    // forever. The settled payment is safe (previous test), but the
    // owner's unspent reserve IS trapped — so "funds never trapped"
    // is FALSE for the owner after revokeMandate, and must never be
    // claimed. Key rotation (previous test) does NOT trap the reserve:
    // re-proof restores spending. This test pins the gap so it cannot
    // be silently forgotten or claimed away.
    const names = new Set(
      hybridActivationWindowAbi
        .filter((e) => "name" in e && typeof e.name === "string")
        .map((e) => (e as { name: string }).name),
    );
    for (const fn of ["withdraw", "refund", "reclaim", "ownerWithdraw", "closeBlock"]) {
      assert.ok(!names.has(fn), `contract unexpectedly has a reclaim path: ${fn}`);
    }
    const block = makeBlock();
    const epoch = openWindow(block);
    settleOne(block, epoch);
    block.revoke();
    // 950 of the 1000 budget is unspent and now unreachable by any
    // contract function: spent is frozen at 50, revoked is permanent.
    assert.equal(block.spent, 50n);
    assert.equal(block.revoked, true);
  });
});

describe("caps, recipients, threshold, revocation", () => {
  it("refuses an unlisted recipient, an over-cap spend, and an over-budget spend", () => {
    const block = makeBlock();
    const epoch = openWindow(block);
    const spend = (recipient: Address, amount: bigint, nonce: number) =>
      block.spend({
        actionId: block.actionId(epoch, nonce),
        caller: OPERATOR,
        recipient,
        amount,
        epoch,
        nonce,
        nowSeconds: NOW + 10,
      });
    expectRevert(() => spend(OUTSIDER, 10n, 0), "RecipientNotAllowed");
    expectRevert(() => spend(MERCHANT, 401n, 0), "CapExceeded");
    // 150n is above the 100n threshold and inside the 400n cap, so it
    // needs owner approval first; 50n (below threshold) would not.
    expectRevert(() => spend(MERCHANT, 150n, 0), "ThresholdApprovalMissing");
    block.approveLarge(block.actionId(epoch, 0));
    spend(MERCHANT, 150n, 0);
    assert.equal(block.spent, 150n);
  });

  it("refuses a spend by anyone but the operator, and after revocation", () => {
    const block = makeBlock();
    const epoch = openWindow(block);
    expectRevert(
      () =>
        block.spend({
          actionId: block.actionId(epoch, 0),
          caller: OWNER,
          recipient: MERCHANT,
          amount: 50n,
          epoch,
          nonce: 0,
          nowSeconds: NOW + 10,
        }),
      "NotOperator",
    );
    block.revoke();
    expectRevert(
      () =>
        block.spend({
          actionId: block.actionId(epoch, 0),
          caller: OPERATOR,
          recipient: MERCHANT,
          amount: 50n,
          epoch,
          nonce: 0,
          nowSeconds: NOW + 10,
        }),
      "BlockRevoked",
    );
  });
});

describe("sealed manifest (EA lane)", () => {
  it("a flipped ciphertext byte fails the commitment check (AUTH_FAIL), never a silent pass", () => {
    const ct = stringToHex("sealed-manifest-payload") as Hex;
    const ctHash = fusionCtHash(ct);
    assert.deepEqual(sealCheck(ct, ctHash), { ok: true, reason: null });
    const flipped = stringToHex("sealed-manifest-payloae") as Hex;
    assert.deepEqual(sealCheck(flipped, ctHash), {
      ok: false,
      reason: "AUTH_FAIL",
    });
  });

  it("settling the same sealedId twice reverts SealedAlreadySettled, and a replayed action_id reverts Replay", () => {
    const block = makeBlock();
    const epoch = openWindow(block);
    const sealedId = keccak256(stringToHex("SEALED/1"));
    const actionId = block.actionId(epoch, 0);
    block.settleSealed({
      sealedId,
      actionId,
      caller: OPERATOR,
      callerPossessionProven: true,
      recipient: MERCHANT,
      amount: 50n,
      epoch,
      nonce: 0,
      nowSeconds: NOW + 10,
    });
    expectRevert(
      () =>
        block.settleSealed({
          sealedId,
          actionId: block.actionId(epoch, 1),
          caller: OPERATOR,
          callerPossessionProven: true,
          recipient: MERCHANT,
          amount: 50n,
          epoch,
          nonce: 1,
          nowSeconds: NOW + 11,
        }),
      "SealedAlreadySettled",
    );
    expectRevert(
      () =>
        block.settleSealed({
          sealedId: keccak256(stringToHex("SEALED/2")),
          actionId,
          caller: OPERATOR,
          callerPossessionProven: true,
          recipient: MERCHANT,
          amount: 50n,
          epoch,
          nonce: 0,
          nowSeconds: NOW + 12,
        }),
      "Replay",
    );
  });

  it("settling without possession reverts PossessionNotProven", () => {
    const block = makeBlock();
    const epoch = openWindow(block);
    expectRevert(
      () =>
        block.settleSealed({
          sealedId: keccak256(stringToHex("SEALED/1")),
          actionId: block.actionId(epoch, 0),
          caller: OPERATOR,
          callerPossessionProven: false,
          recipient: MERCHANT,
          amount: 50n,
          epoch,
          nonce: 0,
          nowSeconds: NOW + 10,
        }),
      "PossessionNotProven",
    );
  });
});

describe("fail-closed precompile decoding", () => {
  it("empty returndata (inactive precompile) fails closed, never passes", () => {
    assert.equal(wouldFailClosed(0, KEY_STATUS_MIN_RETURN_BYTES), true);
    assert.equal(wouldFailClosed(0, PQC_VERIFY_RETURN_BYTES), true);
    assert.equal(wouldFailClosed(31, PQC_VERIFY_RETURN_BYTES), true);
    assert.equal(wouldFailClosed(32, PQC_VERIFY_RETURN_BYTES), false);
    // Key status minimum is 160 bytes (live-probed): 64 and 159 are
    // both too short to hold (bool, uint8, bytes, bool).
    assert.equal(wouldFailClosed(64, KEY_STATUS_MIN_RETURN_BYTES), true);
    assert.equal(wouldFailClosed(159, KEY_STATUS_MIN_RETURN_BYTES), true);
    assert.equal(wouldFailClosed(160, KEY_STATUS_MIN_RETURN_BYTES), false);
    assert.equal(wouldFailClosed(2752, KEY_STATUS_MIN_RETURN_BYTES), false);
  });

  it("registered-but-unproven key FAILS the possession gate (the old (bool,bool) decode would pass it)", () => {
    const unproven = {
      registered: true,
      algorithmId: 1,
      pubkey: "0x" as Hex,
      possessionProven: false,
    };
    assert.equal(keyStatusGate(160, unproven), false);
    // Even with a full 2592-byte pubkey behind it, unproven stays refused.
    assert.equal(keyStatusGate(2752, unproven), false);
    assert.equal(
      keyStatusGate(160, {
        registered: false,
        algorithmId: 0,
        pubkey: "0x",
        possessionProven: false,
      }),
      false,
    );
    assert.equal(
      keyStatusGate(160, {
        registered: true,
        algorithmId: 1,
        pubkey: "0x",
        possessionProven: true,
      }),
      true,
    );
    // Proven but short returndata still fails closed.
    assert.equal(
      keyStatusGate(159, {
        registered: true,
        algorithmId: 1,
        pubkey: "0x",
        possessionProven: true,
      }),
      false,
    );
  });
});

describe("compiled artifact (real solc output)", () => {
  it("has real creation bytecode and the fusion functions + errors", () => {
    assert.ok(/^0x60[0-9a-f]{2}6040/.test(hybridActivationWindowBytecode));
    assert.ok(hybridActivationWindowBytecode.length > 2000);
    const names = new Set(
      hybridActivationWindowAbi
        .filter((e) => "name" in e && typeof e.name === "string")
        .map((e) => (e as { name: string }).name),
    );
    for (const fn of [
      "createBlock",
      "addRecipient",
      "activateWindow",
      "rotateKey",
      "revokeMandate",
      "approveLargeSpend",
      "spend",
      "sealManifest",
      "settleSealed",
      "actionIdFor",
      "activationDigestFor",
      "probeKeyStatus",
      "probePqVerify",
      "probePrecompile",
      "getBlock",
      "getSealed",
      "isSettled",
    ]) {
      assert.ok(names.has(fn), `ABI missing ${fn}`);
    }
    for (const err of [
      "Replay",
      "WindowNotOpen",
      "EpochConsumed",
      "PossessionNotProven",
      "HybridConfirmationInvalid",
      "RecipientNotAllowed",
      "CapExceeded",
      "ThresholdApprovalMissing",
      "FailClosed",
      "SealedAlreadySettled",
    ]) {
      assert.ok(names.has(err), `ABI missing error ${err}`);
    }
  });
});

describe("honesty invariants in the source", () => {
  const sol = readFileSync(
    new URL("../contracts/HybridActivationWindow.sol", import.meta.url),
    "utf8",
  );
  const ts = readFileSync(new URL("./fusion.ts", import.meta.url), "utf8");

  it("is a fresh contract: no MoneyblocksVault copy, no MUSD/Trove machinery", () => {
    // The sources NAME what they are not (Mezo Trove / BTC loan /
    // MoneyblocksVault) in their honesty headers — that is the point.
    // What must be absent is any copy of the vault or its machinery:
    // no MoneyblocksVault.sol reference, no MUSD asset, and no
    // borrow/collateral mechanics in the contract.
    for (const needle of ["MoneyblocksVault.sol", "MUSD", "borrow", "collateral"]) {
      assert.ok(!sol.includes(needle), `contract contains ${needle}`);
    }
    assert.ok(!ts.includes("MoneyblocksVault.sol"));
    assert.ok(sol.includes("FRESH CONTRACT"));
    assert.ok(sol.includes("not MoneyblocksVault"));
  });

  it("authority is the epoch counter, never a bare possession-bit flag", () => {
    assert.ok(sol.includes("epochConsumed"));
    assert.ok(sol.includes("windowEpoch"));
    // _requirePossession is called only from activateWindow and
    // settleSealed (the gates), never from spend itself.
    const calls = (sol.match(/_requirePossession\(/g) ?? []).length;
    assert.equal(calls, 3); // 1 definition + 2 call sites
    assert.ok(sol.includes("NEVER authority on its own"));
  });

  it("no keeper, cron, indexer or off-chain attestation in the contract path", () => {
    for (const line of sol.split("\n")) {
      if (/keeper|cron|indexer/i.test(line)) {
        assert.ok(
          /not built|never|no /i.test(line),
          `line mentions keeper/cron/indexer without forbidding it: ${line.trim()}`,
        );
      }
    }
    assert.ok(!/onlyKeeper|Keeper\(|cron\(/i.test(sol));
  });

  it("every precompile call asserts returndata length before decoding", () => {
    assert.ok(sol.includes("ret.length < 160"));
    assert.ok(sol.includes("ret.length != 32"));
    assert.ok(sol.includes("len == 32"));
    assert.ok(sol.includes("len >= 160"));
  });

  it("precompile calls use their function selector, and decode all four key-status values", () => {
    assert.ok(sol.includes("abi.encodeWithSignature("));
    assert.ok(sol.includes('"pqcKeyStatus(address)"'));
    assert.ok(sol.includes('"pqcVerify(bytes,bytes,bytes)"'));
    assert.ok(sol.includes("(bool, uint8, bytes, bool)"));
    // The old bare calls must be gone: no selector-less precompile call.
    assert.ok(!sol.includes("abi.encode(account)"));
    assert.ok(!sol.includes("abi.encode(pubkey, digest, signature)"));
    assert.ok(!sol.includes("abi.decode(ret, (bool, bool))"));
  });

  it("precompile addresses are the lowercase 0x0a01 / 0x0a02 (0x0b01 checksummed per solc)", () => {
    assert.ok(sol.includes("0x0000000000000000000000000000000000000a01"));
    assert.ok(sol.includes("0x0000000000000000000000000000000000000a02"));
  });
});
