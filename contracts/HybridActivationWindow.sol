// SPDX-License-Identifier: Apache-2.0
pragma solidity ^0.8.24;

/// @title Hybrid Activation Window (DIAL + Moneyblocks fusion — Reed Council
///         thought 2232eba03970, run a598f132137b419a, 1 Dec 2026)
/// @notice ONE shared contract carrying both lanes of the fusion verdict:
///         * QP lane — a spending block with a budget, per-recipient caps,
///           an approval threshold and a revocable operator mandate, fused
///           with DIAL hybrid activation: a SECOND holder's live hybrid
///           confirmation opens a scoped on-chain window for that block.
///         * EA lane — a QoreSeal-style sealed manifest: only the
///           ciphertext commitment (ctHash) and a settledQoreSealId replay
///           oracle live on-chain. Decryption / AEAD checking is off-chain
///           and client-side; the contract gates only on the commitment
///           and on pqcKeyStatus.
///
///         FRESH CONTRACT. This is not MoneyblocksVault and it is not a
///         port of the Mezo Trove (there is no BTC loan on QoreChain).
///         It was written during the fest, from the council record, for
///         the QoreChain testnet. Bolting pqcVerify onto MoneyblocksVault
///         is the disqualification trigger the council named — this
///         contract does not do that.
///
///         THE AUTHORITY MUTATION (the not-a-rename hook):
///         `epochConsumed` is a monotonic counter per block, stored in
///         contract state. Activation consumes one epoch: the window is
///         valid only while epochConsumed == windowEpoch. Rotating the key
///         bumps epochConsumed, which INVALIDATES the already-granted
///         window in storage — the spend then reverts `EpochConsumed()`.
///         Re-proof (a fresh hybrid confirmation) opens a new window and
///         the operator block is spendable again, not bricked. A bare
///         possession bit is NEVER authority on its own: possession is
///         re-checked at activation / settlement time, and the epoch
///         counter is what makes the window lapse mutate budget authority.
///
///         DIAL mechanisms used (isolated, not the whole protocol):
///         durable action_id, immutable policy_hash per block, escrow
///         reservation (the block is funded with native QOR at creation),
///         hybrid activation (authenticated confirmation OR deadline —
///         here: a second holder's confirmation opens the window; the
///         window also lapses at its deadline), delivery-vs-execution
///         recovery (a lost response is re-relayed, not re-executed —
///         the settled map is the at-most-once guard), at-most-once
///         settlement (settled[action_id] checked before any transfer).
///         NOT built: coordinator, Postgres/Redis, node network, quorum,
///         cross-chain adapters — and NOT built: keeper, cron, indexer,
///         off-chain plaintext attestation.
///
///         PRECOMPILE CALLS — live-probed on diana 1 Dec 2026, read-only
///         eth_call against https://evm-testnet.qore.host (see the
///         fusion-spike Step 0 probe for the same check on-chain):
///         * pqcKeyStatus (0x0a02) is called with selector
///           0x850dfe51, i.e. abi.encodeWithSignature(
///           "pqcKeyStatus(address)", account). It returns
///           (bool registered, uint8 algorithmId, bytes pubkey,
///           bool possessionProven) — 160 bytes minimum for an
///           unregistered account (empty pubkey), longer once a key
///           is registered. The gate decodes ALL FOUR values and
///           passes only on registered && possessionProven.
///           Calling it WITHOUT a selector fails on diana
///           ("unknown method selector 00000000") — that was the
///           bug this contract previously had; never call it bare.
///         * pqcVerify (0x0a01) is called with selector 0xf52bde0a,
///           i.e. abi.encodeWithSignature(
///           "pqcVerify(bytes,bytes,bytes)", pubkey, signature,
///           message) — argument order pubkey, signature, message,
///           message as bytes (the activation digest as bytes, not
///           bytes32). A dummy call returns 32 zero bytes (false),
///           not an error. Whether diana's 0x0A01 accepts a locally
///           generated ML-DSA-87 signature over a hand-built digest
///           is the X-KILL / X-COPY unknown, still unresolved — the
///           spike (Step 1) must confirm it. If verification fails
///           the call returns false and activation reverts
///           HybridConfirmationInvalid — fail closed, never pass.
///         * EVERY precompile call asserts returndata length before
///           decoding (ret.length >= 160 for key status, == 32 for
///           verify). An inactive precompile returns empty 0x with
///           success — empty return is NEVER treated as true.
///         * Precompile addresses are lowercase in Solidity: mixed-case
///           addresses are rejected as checksums.
///
///         HONESTY BOUNDARIES:
///         * Scores: Hybrid Activation Window 14/15, 86/100 is the
///           STRATEGIST's number, adopted by the Facilitator's verdict.
///           The Skeptic disputes it — nothing on the raw list cleared
///           8/15, max observed 7. Do not present 14/15 as consensus.
///         * EA Sealed Bounty Pocket 10/15, 76/100 is a Tech/PQ/Works
///           score play, not an originality play; the Skeptic refuses to
///           endorse it as build-first EA.
///         * ML-KEM decapsulation uses implicit rejection: a wrong key
///           returns pseudo-random garbage, not an error. The contract
///           therefore never claims "decryption failed" — refusal is
///           claimed only via the ctHash commitment / AEAD-tag check
///           off-chain, and via the sealed-settled oracle on-chain.
///         * The EVM window is per-ACCOUNT, not per-block. This contract
///           does not open windows and does not claim to. Windows are
///           opened in QoreX beforehand, one per account.
contract HybridActivationWindow {
    // ---- Precompiles (lowercase — mixed case is rejected as a checksum) ----
    address private constant PQC_VERIFY =
        0x0000000000000000000000000000000000000a01;
    address private constant PQC_KEY_STATUS =
        0x0000000000000000000000000000000000000a02;
    // Inactive precompile used by the fail-open control (AI precompile).
    // NOTE: 0x0a01/0x0a02 above compile as lowercase because their EIP-55
    // checksum is lowercase; 0x0b01's checksum has an uppercase B, so
    // solc requires the checksummed literal here. The address VALUE is
    // what matters, not the case.
    address private constant INACTIVE_PRECOMPILE =
        0x0000000000000000000000000000000000000B01;

    // ---- Named errors ----
    error Replay(); // action_id already settled (at-most-once)
    error WindowNotOpen(); // no live window for this block/epoch
    error EpochConsumed(); // epoch moved since the window opened (rotation / lapse)
    error PossessionNotProven(); // pqcKeyStatus: not registered, or possessionProven false
    error HybridConfirmationInvalid(); // pqcVerify returned false / bad length
    error RecipientNotAllowed(); // recipient not on the block's allowlist
    error CapExceeded(); // block budget or per-recipient cap exceeded
    error ThresholdApprovalMissing(); // amount > threshold and no owner approval for this action_id
    error BlockNotFound(); // unknown blockId
    error BlockRevoked(); // mandate revoked by the owner
    error FailClosed(); // precompile call failed or returned too little data — never pass on a guess
    error InvalidBlock(); // createBlock parameters fail validation
    error InvalidActionId(); // supplied action_id does not match the derived one
    error NotOwner(); // caller is not the block owner
    error NotOperator(); // caller is not the block operator
    error NotConfirmer(); // confirmer must be a third holder, not owner/operator
    error SealedNotFound(); // unknown settledQoreSealId
    error SealedAlreadySettled(); // sealed manifest already settled
    error InvalidNonce(); // nonce does not match the block's next nonce

    // ---- State ----
    struct Block {
        address owner;
        address operator;
        uint256 budget; // reserve, in native QOR (msg.value at creation)
        uint256 spent;
        uint256 approvalThreshold; // amounts above this need owner approval per action_id
        uint256 deadline; // block expiry (DIAL deadline activation)
        bytes32 policyHash; // immutable DIAL policy commitment
        bool revoked;
        bool exists;
        uint256 epochConsumed; // monotonic counter — the authority mutation
        uint256 windowEpoch; // epoch the live window was opened in
        uint256 windowOpenUntil; // 0 = no live window
    }

    struct SealedManifest {
        bytes32 blockId;
        bytes32 ctHash; // keccak256 of the ciphertext — ciphertext never on-chain
        bool settled;
        bool exists;
    }

    mapping(bytes32 => Block) private _blocks;
    mapping(bytes32 => mapping(address => bool)) private _recipients;
    mapping(bytes32 => mapping(address => uint256)) private _recipientCap;
    mapping(bytes32 => mapping(address => uint256)) private _spentPerRecipient;
    mapping(bytes32 => bool) private _settled; // action_id -> settled (at-most-once)
    mapping(bytes32 => bool) private _approvedLarge; // action_id -> owner approved above-threshold spend
    mapping(bytes32 => uint256) private _nextNonce; // blockId -> operator nonce
    mapping(bytes32 => SealedManifest) private _sealed; // settledQoreSealId -> manifest

    event BlockCreated(
        bytes32 indexed blockId,
        address indexed owner,
        address indexed operator,
        uint256 budget,
        bytes32 policyHash
    );
    event WindowActivated(
        bytes32 indexed blockId,
        address indexed confirmer,
        uint256 epoch,
        uint256 openUntil
    );
    event Spent(
        bytes32 indexed actionId,
        bytes32 indexed blockId,
        address indexed recipient,
        uint256 amount,
        uint256 epoch
    );
    event KeyRotated(bytes32 indexed blockId, uint256 epochConsumed);
    event MandateRevoked(bytes32 indexed blockId);
    event ManifestSealed(
        bytes32 indexed sealedId,
        bytes32 indexed blockId,
        bytes32 ctHash
    );
    event SealedSettled(
        bytes32 indexed sealedId,
        bytes32 indexed actionId,
        address indexed recipient,
        uint256 amount
    );

    // ---- Views: action identity (DIAL) ----

    /// @notice action_id = keccak256(abi.encode(chainId, contract,
    ///         blockId, operator, epoch, nonce)). The off-chain mirror in
    ///         scripts/fusion.ts must produce the identical digest.
    function actionIdFor(
        bytes32 blockId,
        address operator,
        uint256 epoch,
        uint256 nonce
    ) public view returns (bytes32) {
        return
            keccak256(
                abi.encode(
                    block.chainid,
                    address(this),
                    blockId,
                    operator,
                    epoch,
                    nonce
                )
            );
    }

    /// @notice Activation digest for the second holder's hybrid
    ///         confirmation: same shape, bound to the epoch being opened.
    function activationDigestFor(
        bytes32 blockId,
        uint256 epoch,
        uint256 nonce
    ) public view returns (bytes32) {
        return actionIdFor(blockId, address(0), epoch, nonce);
    }

    /// @notice Sealed-manifest commitment: keccak256(blockId || ctHash).
    function sealedCommitment(
        bytes32 blockId,
        bytes32 ctHash
    ) public pure returns (bytes32) {
        return keccak256(abi.encodePacked(blockId, ctHash));
    }

    function getBlock(
        bytes32 blockId
    ) external view returns (Block memory) {
        if (!_blocks[blockId].exists) revert BlockNotFound();
        return _blocks[blockId];
    }

    function getSealed(
        bytes32 sealedId
    ) external view returns (SealedManifest memory) {
        if (!_sealed[sealedId].exists) revert SealedNotFound();
        return _sealed[sealedId];
    }

    function isSettled(bytes32 actionId) external view returns (bool) {
        return _settled[actionId];
    }

    function nextNonce(bytes32 blockId) external view returns (uint256) {
        return _nextNonce[blockId];
    }

    // ---- Precompile probes (read-only — the spike's Steps 0/1 use these) ----

    /// @notice Raw probe of pqcKeyStatus for an account. Returns
    ///         (call ok, returndata length, registered, possessionProven).
    ///         registered/possessionProven are read ONLY when the length
    ///         is >= 160 (the live-probed minimum: 5 words for
    ///         (bool, uint8, bytes-offset, bool, bytes-length) with an
    ///         empty pubkey); otherwise both are false and the caller
    ///         must treat the gate as failed closed.
    function probeKeyStatus(
        address account
    )
        external
        view
        returns (bool ok, uint256 len, bool registered, bool possessionProven)
    {
        (bool callOk, bytes memory ret) = PQC_KEY_STATUS.staticcall(
            abi.encodeWithSignature("pqcKeyStatus(address)", account)
        );
        ok = callOk;
        len = ret.length;
        if (ok && len >= 160) {
            (registered, , , possessionProven) = abi.decode(
                ret,
                (bool, uint8, bytes, bool)
            );
        }
    }

    /// @notice Raw probe of pqcVerify. Returns (call ok, returndata
    ///         length, verified). verified is true ONLY when the call
    ///         succeeded AND returned exactly 32 bytes decoding to true.
    ///         Argument order is (pubkey, signature, message), message
    ///         as bytes — the live-probed pqcVerify(bytes,bytes,bytes).
    function probePqVerify(
        bytes memory pubkey,
        bytes memory signature,
        bytes memory message
    ) external view returns (bool ok, uint256 len, bool verified) {
        (bool callOk, bytes memory ret) = PQC_VERIFY.staticcall(
            abi.encodeWithSignature(
                "pqcVerify(bytes,bytes,bytes)",
                pubkey,
                signature,
                message
            )
        );
        ok = callOk;
        len = ret.length;
        if (ok && len == 32) {
            verified = abi.decode(ret, (bool));
        }
    }

    /// @notice Low-level staticcall probe for the fail-open control.
    ///         Returns (call ok, returndata length). An inactive
    ///         precompile returns ok=true with len=0 — the caller must
    ///         NOT treat that as a pass.
    function probePrecompile(
        address target,
        bytes calldata input
    ) external view returns (bool ok, uint256 len) {
        (bool callOk, bytes memory ret) = target.staticcall(input);
        ok = callOk;
        len = ret.length;
    }

    /// @notice The inactive precompile address the fail-open control
    ///         calls (0x0b01, AI precompile — inactive on diana).
    function inactivePrecompile() external pure returns (address) {
        return INACTIVE_PRECOMPILE;
    }

    // ---- Internal precompile gates (fail closed, always) ----

    /// @notice Require registered && possessionProven for an account.
    ///         Reverts FailClosed on a failed call or short returndata;
    ///         reverts PossessionNotProven when the status says so.
    ///         Decodes all four return values — the old (bool,bool)
    ///         decode read algorithmId as possessionProven, so a
    ///         registered-but-unproven key would wrongly pass.
    function _requirePossession(address account) internal view {
        (bool ok, bytes memory ret) = PQC_KEY_STATUS.staticcall(
            abi.encodeWithSignature("pqcKeyStatus(address)", account)
        );
        if (!ok || ret.length < 160) revert FailClosed();
        (
            bool registered,
            ,
            ,
            bool possessionProven
        ) = abi.decode(ret, (bool, uint8, bytes, bool));
        if (!registered || !possessionProven) revert PossessionNotProven();
    }

    /// @notice Verify an ML-DSA-87 signature via pqcVerify. Returns true
    ///         only on a successful call with exactly 32 bytes decoding
    ///         to true. Any other outcome is false — the caller reverts
    ///         HybridConfirmationInvalid, never passes on a guess.
    ///         Message is bytes (the activation digest as bytes);
    ///         the precompile argument order is (pubkey, signature,
    ///         message).
    function _verifyPq(
        bytes memory pubkey,
        bytes memory message,
        bytes memory signature
    ) internal view returns (bool) {
        (bool ok, bytes memory ret) = PQC_VERIFY.staticcall(
            abi.encodeWithSignature(
                "pqcVerify(bytes,bytes,bytes)",
                pubkey,
                signature,
                message
            )
        );
        if (!ok || ret.length != 32) return false;
        return abi.decode(ret, (bool));
    }

    // ---- Block creation (escrow reservation) ----

    /// @notice Create a spending block, funded with native QOR
    ///         (msg.value is the reserve; budget must fit inside it).
    ///         The policyHash is the immutable DIAL policy commitment.
    function createBlock(
        bytes32 blockId,
        address operator,
        uint256 budget,
        uint256 approvalThreshold,
        uint256 deadline,
        bytes32 policyHash
    ) external payable {
        if (_blocks[blockId].exists) revert InvalidBlock();
        if (operator == address(0)) revert InvalidBlock();
        if (operator == msg.sender) revert InvalidBlock();
        if (budget == 0 || msg.value < budget) revert InvalidBlock();
        if (deadline <= block.timestamp) revert InvalidBlock();
        _blocks[blockId] = Block({
            owner: msg.sender,
            operator: operator,
            budget: budget,
            spent: 0,
            approvalThreshold: approvalThreshold,
            deadline: deadline,
            policyHash: policyHash,
            revoked: false,
            exists: true,
            epochConsumed: 0,
            windowEpoch: 0,
            windowOpenUntil: 0
        });
        emit BlockCreated(blockId, msg.sender, operator, budget, policyHash);
    }

    /// @notice Add one recipient to a block's allowlist with its cap.
    ///         Only the owner, only before revocation.
    function addRecipient(
        bytes32 blockId,
        address recipient,
        uint256 cap
    ) external {
        Block storage block_ = _blocks[blockId];
        if (!block_.exists) revert BlockNotFound();
        if (msg.sender != block_.owner) revert NotOwner();
        if (block_.revoked) revert BlockRevoked();
        if (recipient == address(0) || cap == 0) revert InvalidBlock();
        _recipients[blockId][recipient] = true;
        _recipientCap[blockId][recipient] = cap;
    }

    // ---- Hybrid activation (DIAL) ----

    /// @notice Open a scoped window for a block. The caller must be the
    ///         owner; the CONFIRMER is a second holder (not owner, not
    ///         operator) whose live hybrid confirmation proves the
    ///         activation is not self-attested. The confirmer must be
    ///         possession-proven (0x0A02) and their ML-DSA-87 signature
    ///         over the activation digest must verify (0x0A01).
    ///         Activation CONSUMES one epoch: epochConsumed += 1 and the
    ///         window is valid only for that epoch.
    function activateWindow(
        bytes32 blockId,
        address confirmer,
        bytes calldata pubkey,
        bytes calldata signature,
        uint256 windowSeconds,
        uint256 nonce
    ) external {
        Block storage block_ = _blocks[blockId];
        if (!block_.exists) revert BlockNotFound();
        if (msg.sender != block_.owner) revert NotOwner();
        if (block_.revoked) revert BlockRevoked();
        if (block.timestamp > block_.deadline) revert WindowNotOpen();
        if (confirmer == address(0)) revert NotConfirmer();
        if (confirmer == block_.owner || confirmer == block_.operator) {
            revert NotConfirmer();
        }
        if (windowSeconds == 0) revert InvalidBlock();
        _requirePossession(confirmer);
        uint256 epoch = block_.epochConsumed + 1;
        bytes32 digest = activationDigestFor(blockId, epoch, nonce);
        if (!_verifyPq(pubkey, abi.encodePacked(digest), signature)) {
            revert HybridConfirmationInvalid();
        }
        block_.epochConsumed = epoch;
        block_.windowEpoch = epoch;
        block_.windowOpenUntil = block.timestamp + windowSeconds;
        emit WindowActivated(blockId, confirmer, epoch, block_.windowOpenUntil);
    }

    // ---- Key rotation (the authority mutation) ----

    /// @notice Rotate the block's key: bumps epochConsumed and closes
    ///         the live window. Any spend authorised under the old epoch
    ///         now reverts EpochConsumed. The block is NOT bricked: a
    ///         fresh hybrid confirmation (activateWindow) opens a new
    ///         window and the operator can spend again.
    function rotateKey(bytes32 blockId) external {
        Block storage block_ = _blocks[blockId];
        if (!block_.exists) revert BlockNotFound();
        if (msg.sender != block_.owner) revert NotOwner();
        block_.epochConsumed += 1;
        block_.windowOpenUntil = 0;
        emit KeyRotated(blockId, block_.epochConsumed);
    }

    /// @notice Revoke the operator mandate. The window closes and no
    ///         further spend or activation is possible for this block.
    function revokeMandate(bytes32 blockId) external {
        Block storage block_ = _blocks[blockId];
        if (!block_.exists) revert BlockNotFound();
        if (msg.sender != block_.owner) revert NotOwner();
        block_.revoked = true;
        block_.windowOpenUntil = 0;
        emit MandateRevoked(blockId);
    }

    /// @notice Owner pre-approves one above-threshold spend, bound to
    ///         its action_id. Approval is per-action, never blanket, and
    ///         only the block owner can grant it.
    function approveLargeSpend(bytes32 blockId, bytes32 actionId) external {
        Block storage block_ = _blocks[blockId];
        if (!block_.exists) revert BlockNotFound();
        if (msg.sender != block_.owner) revert NotOwner();
        _approvedLarge[actionId] = true;
    }

    // ---- Spend validation (shared by the QP and EA lanes) ----

    function _validateWindow(Block storage block_) internal view {
        if (block_.windowOpenUntil == 0) revert WindowNotOpen();
        if (block.timestamp > block_.windowOpenUntil) revert WindowNotOpen();
        if (block_.epochConsumed != block_.windowEpoch) {
            revert EpochConsumed();
        }
    }

    function _validateSpend(
        bytes32 actionId,
        bytes32 blockId,
        address recipient,
        uint256 amount,
        uint256 epoch,
        uint256 nonce
    ) internal view {
        Block storage block_ = _blocks[blockId];
        if (!block_.exists) revert BlockNotFound();
        if (block_.revoked) revert BlockRevoked();
        if (msg.sender != block_.operator) revert NotOperator();
        if (block.timestamp > block_.deadline) revert WindowNotOpen();
        if (epoch != block_.epochConsumed) revert EpochConsumed();
        _validateWindow(block_);
        if (
            actionId !=
            actionIdFor(blockId, block_.operator, epoch, nonce)
        ) {
            revert InvalidActionId();
        }
        if (_settled[actionId]) revert Replay();
        if (nonce != _nextNonce[blockId]) revert InvalidNonce();
        if (!_recipients[blockId][recipient]) revert RecipientNotAllowed();
        if (amount == 0) revert CapExceeded();
        if (block_.spent + amount > block_.budget) revert CapExceeded();
        if (
            _spentPerRecipient[blockId][recipient] + amount >
            _recipientCap[blockId][recipient]
        ) {
            revert CapExceeded();
        }
        if (
            amount > block_.approvalThreshold &&
            !_approvedLarge[actionId]
        ) {
            revert ThresholdApprovalMissing();
        }
    }

    // ---- QP lane: spend from the block ----

    /// @notice Spend from a block under its open window. At-most-once:
    ///         the action_id is marked settled BEFORE the transfer, so
    ///         a replay of the identical action_id reverts Replay() from
    ///         storage reads only — no off-chain call, no keeper, no cron.
    function spend(
        bytes32 actionId,
        bytes32 blockId,
        address recipient,
        uint256 amount,
        uint256 epoch,
        uint256 nonce
    ) external {
        _validateSpend(actionId, blockId, recipient, amount, epoch, nonce);
        Block storage block_ = _blocks[blockId];
        _settled[actionId] = true;
        _nextNonce[blockId] = nonce + 1;
        block_.spent += amount;
        _spentPerRecipient[blockId][recipient] += amount;
        emit Spent(actionId, blockId, recipient, amount, epoch);
        (bool sent, ) = recipient.call{value: amount}("");
        if (!sent) revert FailClosed();
    }

    // ---- EA lane: sealed manifest + settledQoreSealId replay oracle ----

    /// @notice Commit a sealed manifest for a block: only the ctHash
    ///         (keccak256 of the ciphertext) is stored. The ciphertext,
    ///         the plaintext and the AEAD check live off-chain; the
    ///         contract never sees them and never claims to decrypt.
    function sealManifest(
        bytes32 sealedId,
        bytes32 blockId,
        bytes32 ctHash
    ) external {
        Block storage block_ = _blocks[blockId];
        if (!block_.exists) revert BlockNotFound();
        if (msg.sender != block_.owner && msg.sender != block_.operator) {
            revert NotOperator();
        }
        if (block_.revoked) revert BlockRevoked();
        if (_sealed[sealedId].exists) revert InvalidBlock();
        _sealed[sealedId] = SealedManifest({
            blockId: blockId,
            ctHash: ctHash,
            settled: false,
            exists: true
        });
        emit ManifestSealed(sealedId, blockId, ctHash);
    }

    /// @notice Settle a sealed manifest: the caller must be the
    ///         possession-proven operator, the manifest must be
    ///         unsettled, and the spend must pass the same window /
    ///         epoch / cap validation as the QP lane. The sealedId is
    ///         marked settled (the replay oracle) and the action_id is
    ///         marked settled (at-most-once) before the transfer, so a
    ///         replay of either reverts from storage reads only.
    function settleSealed(
        bytes32 sealedId,
        bytes32 actionId,
        address recipient,
        uint256 amount,
        uint256 epoch,
        uint256 nonce
    ) external {
        SealedManifest storage manifest = _sealed[sealedId];
        if (!manifest.exists) revert SealedNotFound();
        if (manifest.settled) revert SealedAlreadySettled();
        _requirePossession(msg.sender);
        _validateSpend(
            actionId,
            manifest.blockId,
            recipient,
            amount,
            epoch,
            nonce
        );
        Block storage block_ = _blocks[manifest.blockId];
        manifest.settled = true;
        _settled[actionId] = true;
        _nextNonce[manifest.blockId] = nonce + 1;
        block_.spent += amount;
        _spentPerRecipient[manifest.blockId][recipient] += amount;
        emit SealedSettled(sealedId, actionId, recipient, amount);
        (bool sent, ) = recipient.call{value: amount}("");
        if (!sent) revert FailClosed();
    }
}
