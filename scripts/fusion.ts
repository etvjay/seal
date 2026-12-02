/**
 * fusion.ts — pure, off-chain logic for the Hybrid Activation Window
 * (DIAL + Moneyblocks fusion, Reed Council thought 2232eba03970).
 *
 * Everything here is deterministic and testable without a node, a key, or
 * any testnet spend. It mirrors the on-chain rules in
 * contracts/HybridActivationWindow.sol exactly where the two must agree
 * (action_id derivation, activation digest, sealed-manifest commitment,
 * epochConsumed monotonicity, at-most-once settled map, window lapse).
 *
 * Honesty boundaries carried over from the council records:
 * - The 14/15, 86/100 score for Hybrid Activation Window is the
 *   STRATEGIST's number, adopted by the Facilitator. The Skeptic
 *   disputes it: nothing on the raw list cleared 8/15, max observed 7.
 *   This file states no score as consensus.
 * - A bare possession bit is NEVER authority. Possession is re-checked
 *   at activation / settlement time, and the epochConsumed counter is
 *   what makes a window lapse or a key rotation mutate budget authority.
 *   There is intentionally no "possession grants budget" helper here.
 * - ML-KEM decapsulation uses implicit rejection: a wrong key returns
 *   pseudo-random garbage, not an error. A sealed-manifest refusal is
 *   therefore only ever claimed via the ctHash commitment / AEAD-tag
 *   check (sealCheck), never by trusting decaps output.
 * - Precompile return layouts are LIVE-PROBED on diana (1 Dec 2026,
 *   read-only eth_call): pqcKeyStatus(address) ->
 *   (bool registered, uint8 algorithmId, bytes pubkey,
 *   bool possessionProven), 160 bytes minimum for an unregistered
 *   account; pqcVerify(bytes,bytes,bytes) -> bool, argument order
 *   (pubkey, signature, message). Both are called WITH their
 *   function selector — calling either without one fails on diana
 *   ("unknown method selector 00000000"). Every gate must assert
 *   returndata length before decoding; empty 0x is never treated
 *   as true (wouldFailClosed). Whether 0x0A01 accepts a locally
 *   generated ML-DSA-87 signature is still unresolved (X-KILL /
 *   X-COPY) and needs the funded spike run.
 * - No keeper, no cron, no indexer, no off-chain plaintext attestation
 *   anywhere in this codebase. If a treatment needs one, it FAILS.
 * - This is a FRESH contract. It is not MoneyblocksVault and it does
 *   not port the Mezo Trove. There is no Trove, no BTC collateral, no
 *   MUSD here — the reserve is native QOR funded at block creation.
 */
import { encodeAbiParameters, encodePacked, keccak256 } from "viem";
import type { Address, Hex } from "viem";

export {
  DIANA_CHAIN_ID,
  DIANA_CHAIN_ID_HEX,
  DIANA_EVM_RPC_URL,
  DIANA_REST_URL,
  PLACEHOLDER_KEY,
  assertUsableKey,
  classifyDecryptError,
  envelopeSize,
  isUnusableKey,
} from "./onrun.js";
export type { DecryptErrorClass } from "./onrun.js";

/** pqcKeyStatus returndata must be at least this long to decode: 160 bytes
 *  minimum (5 words: registered, algorithmId, bytes offset,
 *  possessionProven, pubkey length) for an unregistered account with an
 *  empty pubkey — live-probed on diana 1 Dec 2026. Longer once a key is
 *  registered (the 2592-byte ML-DSA-87 pubkey follows). */
export const KEY_STATUS_MIN_RETURN_BYTES = 160;
/** pqcVerify returndata must be exactly this long to decode. */
export const PQC_VERIFY_RETURN_BYTES = 32;

/**
 * action_id = keccak256(abi.encode(chainId, contract, blockId,
 * operator, epoch, nonce)) — identical to the contract's actionIdFor.
 */
export function fusionActionId(
  chainId: number,
  contract: Address,
  blockId: Hex,
  operator: Address,
  epoch: number,
  nonce: number,
): Hex {
  return keccak256(
    encodeAbiParameters(
      [
        { type: "uint256" },
        { type: "address" },
        { type: "bytes32" },
        { type: "address" },
        { type: "uint256" },
        { type: "uint256" },
      ],
      [
        BigInt(chainId),
        contract,
        blockId,
        operator,
        BigInt(epoch),
        BigInt(nonce),
      ],
    ),
  );
}

/** Activation digest: same shape, operator field is the zero address. */
export function fusionActivationDigest(
  chainId: number,
  contract: Address,
  blockId: Hex,
  epoch: number,
  nonce: number,
): Hex {
  return fusionActionId(
    chainId,
    contract,
    blockId,
    "0x0000000000000000000000000000000000000000",
    epoch,
    nonce,
  );
}

/** Sealed-manifest commitment: keccak256(blockId || ctHash). */
export function fusionSealedCommitment(blockId: Hex, ctHash: Hex): Hex {
  return keccak256(encodePacked(["bytes32", "bytes32"], [blockId, ctHash]));
}

/** ctHash = keccak256(ciphertext). The ciphertext itself never goes on-chain. */
export function fusionCtHash(ct: Hex): Hex {
  return keccak256(ct);
}

/**
 * Sealed-manifest check (off-chain, client-side). A flipped ciphertext
 * byte changes the ctHash, so the commitment mismatch is the refusal —
 * classified AUTH_FAIL (AEAD-tag / commitment mismatch), never
 * "decryption failed", because ML-KEM implicit rejection returns garbage
 * instead of an error.
 */
export function sealCheck(
  ct: Hex,
  expectedCtHash: Hex,
): { ok: boolean; reason: "AUTH_FAIL" | null } {
  if (fusionCtHash(ct) !== expectedCtHash.toLowerCase()) {
    return { ok: false, reason: "AUTH_FAIL" };
  }
  return { ok: true, reason: null };
}

/**
 * Fail-closed precompile decoding: true only when the returndata is
 * long enough to decode. Empty 0x (an inactive precompile's success)
 * is NEVER a pass.
 */
export function wouldFailClosed(retLenBytes: number, minLenBytes: number): boolean {
  return retLenBytes < minLenBytes;
}

/** Decoded pqcKeyStatus return: (registered, algorithmId, pubkey, possessionProven). */
export interface KeyStatus {
  registered: boolean;
  algorithmId: number;
  pubkey: Hex;
  possessionProven: boolean;
}

/**
 * The possession gate, mirrored off-chain: passes ONLY when the
 * returndata is long enough to decode AND registered AND
 * possessionProven. A registered-but-unproven key FAILS — the old
 * (bool,bool) decode read algorithmId (second word) as
 * possessionProven, so it would wrongly pass such a key.
 */
export function keyStatusGate(retLenBytes: number, status: KeyStatus): boolean {
  if (retLenBytes < KEY_STATUS_MIN_RETURN_BYTES) return false;
  return status.registered && status.possessionProven;
}

/** Named on-chain errors, as strings, for the off-chain state model. */
export type FusionErrorName =
  | "Replay"
  | "WindowNotOpen"
  | "EpochConsumed"
  | "PossessionNotProven"
  | "HybridConfirmationInvalid"
  | "RecipientNotAllowed"
  | "CapExceeded"
  | "ThresholdApprovalMissing"
  | "BlockRevoked"
  | "FailClosed"
  | "InvalidActionId"
  | "NotOperator"
  | "NotConfirmer"
  | "InvalidNonce"
  | "SealedAlreadySettled";

export class FusionRevert extends Error {
  readonly errorName: FusionErrorName;
  constructor(errorName: FusionErrorName) {
    super(errorName);
    this.errorName = errorName;
  }
}

export interface FusionBlockParams {
  chainId: number;
  contract: Address;
  blockId: Hex;
  owner: Address;
  operator: Address;
  budget: bigint;
  approvalThreshold: bigint;
  recipientCaps: Map<Address, bigint>;
}

/**
 * Off-chain mirror of one HybridActivationWindow block. Every method
 * throws FusionRevert with the contract's named error on the same
 * condition the contract reverts — this is what the falsification
 * treatments (spend → rotate → replay → re-proof) are checked against
 * locally before any testnet run.
 */
export class FusionBlock {
  readonly params: FusionBlockParams;
  epochConsumed = 0;
  windowEpoch = 0;
  windowOpenUntil = 0; // 0 = no live window; timestamps are seconds
  spent = 0n;
  revoked = false;
  readonly settled = new Set<string>();
  readonly settledSealed = new Set<string>();
  readonly approvedLarge = new Set<string>();
  nextNonce = 0;
  readonly spentPerRecipient = new Map<string, bigint>();

  constructor(params: FusionBlockParams) {
    this.params = params;
  }

  private assertWindowOpen(nowSeconds: number): void {
    if (this.windowOpenUntil === 0) throw new FusionRevert("WindowNotOpen");
    if (nowSeconds > this.windowOpenUntil) {
      throw new FusionRevert("WindowNotOpen");
    }
    if (this.epochConsumed !== this.windowEpoch) {
      throw new FusionRevert("EpochConsumed");
    }
  }

  /**
   * Open a window. The confirmer must be a third holder (not owner,
   * not operator), possession-proven, with a valid ML-DSA signature
   * over the activation digest. Activation CONSUMES one epoch.
   */
  activate(args: {
    confirmer: Address;
    possessionProven: boolean;
    signatureValid: boolean;
    windowSeconds: number;
    nowSeconds: number;
  }): number {
    if (this.revoked) throw new FusionRevert("BlockRevoked");
    const { owner, operator } = this.params;
    if (args.confirmer === owner || args.confirmer === operator) {
      throw new FusionRevert("NotConfirmer");
    }
    if (!args.possessionProven) {
      throw new FusionRevert("PossessionNotProven");
    }
    if (!args.signatureValid) {
      throw new FusionRevert("HybridConfirmationInvalid");
    }
    this.epochConsumed += 1;
    this.windowEpoch = this.epochConsumed;
    this.windowOpenUntil = args.nowSeconds + args.windowSeconds;
    return this.epochConsumed;
  }

  /** Rotate the key: bumps epochConsumed, closes the window. */
  rotateKey(): number {
    this.epochConsumed += 1;
    this.windowOpenUntil = 0;
    return this.epochConsumed;
  }

  revoke(): void {
    this.revoked = true;
    this.windowOpenUntil = 0;
  }

  approveLarge(actionId: Hex): void {
    this.approvedLarge.add(actionId.toLowerCase());
  }

  actionId(epoch: number, nonce: number): Hex {
    return fusionActionId(
      this.params.chainId,
      this.params.contract,
      this.params.blockId,
      this.params.operator,
      epoch,
      nonce,
    );
  }

  private validateSpend(args: {
    actionId: Hex;
    caller: Address;
    recipient: Address;
    amount: bigint;
    epoch: number;
    nonce: number;
    nowSeconds: number;
  }): void {
    if (this.revoked) throw new FusionRevert("BlockRevoked");
    if (args.caller !== this.params.operator) {
      throw new FusionRevert("NotOperator");
    }
    if (args.epoch !== this.epochConsumed) {
      throw new FusionRevert("EpochConsumed");
    }
    this.assertWindowOpen(args.nowSeconds);
    if (args.actionId.toLowerCase() !== this.actionId(args.epoch, args.nonce).toLowerCase()) {
      throw new FusionRevert("InvalidActionId");
    }
    if (this.settled.has(args.actionId.toLowerCase())) {
      throw new FusionRevert("Replay");
    }
    if (args.nonce !== this.nextNonce) {
      throw new FusionRevert("InvalidNonce");
    }
    const cap = this.params.recipientCaps.get(args.recipient.toLowerCase() as Address);
    if (cap === undefined) throw new FusionRevert("RecipientNotAllowed");
    if (args.amount === 0n) throw new FusionRevert("CapExceeded");
    if (this.spent + args.amount > this.params.budget) {
      throw new FusionRevert("CapExceeded");
    }
    const spentHere =
      this.spentPerRecipient.get(args.recipient.toLowerCase()) ?? 0n;
    if (spentHere + args.amount > cap) {
      throw new FusionRevert("CapExceeded");
    }
    if (
      args.amount > this.params.approvalThreshold &&
      !this.approvedLarge.has(args.actionId.toLowerCase())
    ) {
      throw new FusionRevert("ThresholdApprovalMissing");
    }
  }

  /** Spend under the open window. Marks the action_id settled FIRST. */
  spend(args: {
    actionId: Hex;
    caller: Address;
    recipient: Address;
    amount: bigint;
    epoch: number;
    nonce: number;
    nowSeconds: number;
  }): void {
    this.validateSpend(args);
    this.settled.add(args.actionId.toLowerCase());
    this.nextNonce = args.nonce + 1;
    this.spent += args.amount;
    const key = args.recipient.toLowerCase();
    this.spentPerRecipient.set(
      key,
      (this.spentPerRecipient.get(key) ?? 0n) + args.amount,
    );
  }

  /**
   * Settle a sealed manifest. Same spend validation, plus the sealedId
   * replay oracle: settling the same sealedId twice reverts.
   */
  settleSealed(args: {
    sealedId: Hex;
    actionId: Hex;
    caller: Address;
    callerPossessionProven: boolean;
    recipient: Address;
    amount: bigint;
    epoch: number;
    nonce: number;
    nowSeconds: number;
  }): void {
    if (this.settledSealed.has(args.sealedId.toLowerCase())) {
      throw new FusionRevert("SealedAlreadySettled");
    }
    if (!args.callerPossessionProven) {
      throw new FusionRevert("PossessionNotProven");
    }
    this.validateSpend(args);
    this.settledSealed.add(args.sealedId.toLowerCase());
    this.settled.add(args.actionId.toLowerCase());
    this.nextNonce = args.nonce + 1;
    this.spent += args.amount;
    const key = args.recipient.toLowerCase();
    this.spentPerRecipient.set(
      key,
      (this.spentPerRecipient.get(key) ?? 0n) + args.amount,
    );
  }
}
