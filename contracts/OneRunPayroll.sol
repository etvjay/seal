// SPDX-License-Identifier: Apache-2.0
pragma solidity ^0.8.24;

/// @title OneRun Payroll (C v3 — Reed Council thought fc6983084eb1)
/// @notice One payroll run in which an approver's ML-DSA-87 approval is a
///         capability bounded by that run: usable only inside the run's
///         scope, only for the department the approver is rostered for, and
///         only until that sub-run's quorum releases its DEK.
///
///         NARROWED CLAIM — read this before using the contract:
///         * The contract gates the DEK *release* (quorum-gated release)
///           and differential disclosure (per-scope envelopes). It does NOT
///           prove "no single party can decrypt" — ML-KEM decapsulation is
///           not shareable, so only quorum-gated release plus differential
///           disclosure may be claimed.
///         * The EVM authorisation window is per-ACCOUNT, not per-run, and
///           opening one replaces any open window. Per-run isolation
///           therefore needs a fresh HD-derived approver account per run.
///           Say "per-run account", never "per-run window".
///         * Token transfers carry zero declared value, so the window does
///           NOT bound ERC-20 amounts. Value caps live in this contract,
///           keyed by runId (maxValueTotal / maxTxsTotal).
///         * Per-sub-run thresholds k_i are generated independently
///           off-chain. They are NEVER derived with HKDF from a run key and
///           NEVER stored in the header or on-chain.
///         * ML-DSA-87 signatures are NOT verified on-chain here. Whether
///           pqcVerify (0x0000000000000000000000000000000000000A01) can
///           verify a third party's ML-DSA-87 signature from inside EVM
///           code is unresolved; the EVM transaction itself is admitted
///           only under the approver's hybrid-signed window (account-level
///           ML-DSA binding). Approvals are therefore k distinct on-chain
///           transactions from rostered addresses, each bound to an
///           EIP-712 digest over (chainId, PURPOSE_DEK_RELEASE, runId, i,
///           ctHash_i, nonce) with a used-nonce + deadline check. A log
///           line is not a gate; the release function is the gate.
///
///         Segregation of duties, as enforced here (see `approve`):
///         (1) the caller must be rostered for the sub-run's department
///         (Merkle proof of (deptId, caller) against the rosterRoot frozen
///         at createRun) — a cross-department approval reverts
///         `NotSegregated()`; (2) the run creator cannot approve at all —
///         creator self-approval reverts `NotSegregated()`; (3) release
///         needs k_i distinct rostered approvers. The council record also
///         phrases this as "no one approves their own department's
///         sub-run"; the testable on-chain reading adopted here is the one
///         X1 specifies: an approver rostered for ENG approving the OPS
///         sub-run reverts. A department head approving their own
///         department's sub-run is the intended workflow — the control is
///         that no single approver can release alone.
contract OneRunPayroll {
    // ---- Named errors (decryption classes are distinct on purpose) ----
    error NotSegregated(); // cross-department approval, or creator self-approval
    error NotRostered(); // caller is not in the run's roster for that dept
    error AlreadyApproved(); // this approver already approved this sub-run
    error QuorumNotReached(); // approvals < k_i at release time
    error RunExpired(); // past the run deadline
    error RunNotFound(); // unknown runId
    error SubRunAlreadyReleased(); // DEK already released for this sub-run
    error CapExceeded(); // contract-level run cap (value or tx count) hit
    error RecipientMismatch(); // AAD / recipient-key binding does not match
    error InvalidRun(); // createRun parameters fail validation

    // ---- EIP-712 ----
    bytes32 public constant PURPOSE_DEK_RELEASE =
        keccak256("PURPOSE_DEK_RELEASE");
    bytes32 private constant EIP712_DOMAIN_TYPEHASH =
        keccak256(
            "EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)"
        );
    bytes32 private constant APPROVAL_TYPEHASH =
        keccak256(
            "Approval(bytes32 purpose,bytes32 runId,uint256 i,bytes32 ctHash,uint256 nonce,uint256 deadline)"
        );
    bytes32 private immutable _domainSeparator;

    // ---- Run state ----
    struct RunHeader {
        bytes32 runId;
        address creator;
        address payrollTarget;
        uint256 maxValueTotal;
        uint256 maxTxsTotal;
        uint256 nSubRuns;
        uint256 deadline;
        bytes32 rosterRoot;
        bytes32 headerCommit;
        uint256 txCount;
        uint256 releasedValue;
        uint256 subRunCount;
        uint256 totalValue;
        bytes32 ctAccumulator;
        bool frozen;
        bool exists;
    }

    struct SubRun {
        uint256 index;
        bytes32 deptId;
        bytes32 ctHash; // keccak256(runId || i || ct) — ciphertext stays off-chain
        uint256 value;
        uint256 threshold; // k_i, independent per sub-run, never HKDF-derived
        uint256 approvals;
        bool released;
    }

    mapping(bytes32 => RunHeader) private _runs;
    mapping(bytes32 => mapping(uint256 => SubRun)) private _subRuns;
    mapping(bytes32 => mapping(uint256 => mapping(address => bool)))
        private _hasApproved;
    mapping(bytes32 => mapping(address => uint256)) private _nextNonce;

    event RunCreated(
        bytes32 indexed runId,
        address indexed creator,
        bytes32 headerCommit,
        uint256 nSubRuns
    );
    event SubRunApproved(
        bytes32 indexed runId,
        uint256 indexed index,
        address indexed approver,
        bytes32 approvalDigest,
        uint256 approvals
    );
    event DekReleased(
        bytes32 indexed runId,
        uint256 indexed index,
        bytes32 ctHash,
        bytes32 dekCommitment
    );

    constructor() {
        _domainSeparator = keccak256(
            abi.encode(
                EIP712_DOMAIN_TYPEHASH,
                keccak256(bytes("OneRunPayroll")),
                keccak256(bytes("1")),
                block.chainid,
                address(this)
            )
        );
    }

    // ---- Views ----

    function domainSeparator() external view returns (bytes32) {
        return _domainSeparator;
    }

    function getRun(
        bytes32 runId
    ) external view returns (RunHeader memory) {
        if (!_runs[runId].exists) revert RunNotFound();
        return _runs[runId];
    }

    function getSubRun(
        bytes32 runId,
        uint256 i
    ) external view returns (SubRun memory) {
        if (!_runs[runId].exists) revert RunNotFound();
        return _subRuns[runId][i];
    }

    /// @notice EIP-712 digest binding one approval to this run, sub-run,
    ///         ciphertext commitment, nonce and deadline.
    function approvalDigest(
        bytes32 runId,
        uint256 i,
        bytes32 ctHash,
        uint256 nonce,
        uint256 deadline
    ) public view returns (bytes32) {
        return
            keccak256(
                abi.encodePacked(
                    "\x19\x01",
                    _domainSeparator,
                    keccak256(
                        abi.encode(
                            APPROVAL_TYPEHASH,
                            PURPOSE_DEK_RELEASE,
                            runId,
                            i,
                            ctHash,
                            nonce,
                            deadline
                        )
                    )
                )
            );
    }

    /// @notice AAD for a sealed projection, per the council record:
    ///         recipientKeyHash || runId || i || ctHash_i (hashed for
    ///         on-chain use). A wrong recipient key yields a different AAD,
    ///         never a valid decryption.
    function aadHash(
        bytes32 recipientKeyHash,
        bytes32 runId,
        uint256 i,
        bytes32 ctHash
    ) public pure returns (bytes32) {
        return
            keccak256(
                abi.encodePacked(recipientKeyHash, runId, i, ctHash)
            );
    }

    /// @notice Named-error AAD check. Reverts `RecipientMismatch()` when
    ///         the supplied AAD hash does not match the expected binding —
    ///         distinct from a parse failure or an authentication failure.
    function checkRecipient(
        bytes32 recipientKeyHash,
        bytes32 runId,
        uint256 i,
        bytes32 ctHash,
        bytes32 expectedAadHash
    ) external pure {
        if (
            aadHash(recipientKeyHash, runId, i, ctHash) != expectedAadHash
        ) {
            revert RecipientMismatch();
        }
    }

    // ---- Run creation ----
    //
    // Split into three small calls so no function exceeds solc's stack
    // limit with the plain `--optimize` build the starter README documents:
    //   createRun  — freeze the header (rosterRoot, caps, deadline)
    //   addSubRun  — add one sub-run commitment at a time (N commitments
    //                under one run header, per the council record)
    //   sealRun    — freeze headerCommit once all sub-runs are in.
    // No approval or release is possible before sealRun.

    /// @notice Freeze a run header. k_i (thresholds) are supplied per
    ///         sub-run in addSubRun and are independent; they are NOT
    ///         derived from a shared key.
    function createRun(
        bytes32 runId,
        address payrollTarget,
        uint256 maxValueTotal,
        uint256 maxTxsTotal,
        uint256 nSubRuns,
        uint256 deadline,
        bytes32 rosterRoot
    ) external {
        if (_runs[runId].exists) revert InvalidRun();
        if (payrollTarget == address(0)) revert InvalidRun();
        if (deadline <= block.timestamp) revert InvalidRun();
        if (nSubRuns == 0 || nSubRuns > 16) revert InvalidRun();
        if (maxValueTotal == 0 || maxTxsTotal == 0) revert InvalidRun();
        _runs[runId] = RunHeader({
            runId: runId,
            creator: msg.sender,
            payrollTarget: payrollTarget,
            maxValueTotal: maxValueTotal,
            maxTxsTotal: maxTxsTotal,
            nSubRuns: nSubRuns,
            deadline: deadline,
            rosterRoot: rosterRoot,
            headerCommit: bytes32(0),
            txCount: 0,
            releasedValue: 0,
            subRunCount: 0,
            totalValue: 0,
            ctAccumulator: bytes32(0),
            frozen: false,
            exists: true
        });
    }

    /// @notice Add one sub-run commitment. Only the creator, only before
    ///         sealing. The sum of sub-run values must fit maxValueTotal —
    ///         the contract-level cap, keyed by runId, because the EVM
    ///         window does not bound ERC-20 amounts.
    function addSubRun(
        bytes32 runId,
        bytes32 deptId,
        bytes32 ctHash,
        uint256 value,
        uint256 threshold
    ) external {
        RunHeader storage run = _runs[runId];
        if (!run.exists) revert RunNotFound();
        if (msg.sender != run.creator) revert NotSegregated();
        if (run.frozen) revert InvalidRun();
        if (run.subRunCount >= run.nSubRuns) revert InvalidRun();
        if (value == 0) revert InvalidRun();
        if (threshold == 0 || threshold > 16) revert InvalidRun();
        if (run.totalValue + value > run.maxValueTotal) {
            revert CapExceeded();
        }
        uint256 j = run.subRunCount;
        _subRuns[runId][j] = SubRun({
            index: j,
            deptId: deptId,
            ctHash: ctHash,
            value: value,
            threshold: threshold,
            approvals: 0,
            released: false
        });
        run.subRunCount += 1;
        run.totalValue += value;
        run.ctAccumulator = keccak256(
            abi.encodePacked(run.ctAccumulator, ctHash)
        );
    }

    /// @notice Freeze headerCommit once all sub-runs are added. Returns
    ///         the commitment; approvals and releases require sealed runs.
    function sealRun(bytes32 runId) external returns (bytes32) {
        RunHeader storage run = _runs[runId];
        if (!run.exists) revert RunNotFound();
        if (msg.sender != run.creator) revert NotSegregated();
        if (run.frozen) revert InvalidRun();
        if (run.subRunCount != run.nSubRuns) revert InvalidRun();
        run.headerCommit = keccak256(
            abi.encode(
                run.runId,
                run.creator,
                run.payrollTarget,
                run.maxValueTotal,
                run.maxTxsTotal,
                run.nSubRuns,
                run.deadline,
                run.rosterRoot,
                run.ctAccumulator
            )
        );
        run.frozen = true;
        emit RunCreated(runId, msg.sender, run.headerCommit, run.nSubRuns);
        return run.headerCommit;
    }

    // ---- Approval (the bounded capability) ----

    /// @notice Approve one sub-run. The caller must prove, with a Merkle
    ///         proof against the frozen rosterRoot, that (deptId, caller)
    ///         is rostered for this sub-run's department. Cross-department
    ///         approval and creator self-approval both revert
    ///         `NotSegregated()`. Each approval binds an EIP-712 digest and
    ///         consumes the caller's next nonce for this run.
    function approve(
        bytes32 runId,
        uint256 i,
        bytes32 deptId,
        bytes32[] calldata proof,
        uint256 nonce
    ) external returns (bytes32 digest) {
        RunHeader storage run = _runs[runId];
        if (!run.exists) revert RunNotFound();
        if (!run.frozen) revert InvalidRun();
        if (block.timestamp > run.deadline) revert RunExpired();
        if (i >= run.nSubRuns) revert InvalidRun();
        SubRun storage sub = _subRuns[runId][i];
        if (sub.released) revert SubRunAlreadyReleased();
        if (msg.sender == run.creator) revert NotSegregated();
        if (sub.deptId != deptId) revert NotSegregated();
        if (_hasApproved[runId][i][msg.sender]) revert AlreadyApproved();
        if (nonce != _nextNonce[runId][msg.sender]) revert InvalidRun();
        if (!_verifyProof(proof, run.rosterRoot, deptId, msg.sender)) {
            revert NotRostered();
        }
        if (run.txCount + 1 > run.maxTxsTotal) revert CapExceeded();

        digest = approvalDigest(
            runId,
            i,
            sub.ctHash,
            nonce,
            run.deadline
        );
        _hasApproved[runId][i][msg.sender] = true;
        _nextNonce[runId][msg.sender] = nonce + 1;
        sub.approvals += 1;
        run.txCount += 1;

        emit SubRunApproved(runId, i, msg.sender, digest, sub.approvals);
    }

    // ---- DEK release (the gate, not a log line) ----

    /// @notice Release a sub-run's DEK once k_i distinct rostered
    ///         approvals are recorded. `dekCommitment` is keccak256 of the
    ///         DEK — the DEK itself never goes on-chain. Reverts
    ///         `QuorumNotReached()` at k_i - 1 approvals.
    function releaseDEK(
        bytes32 runId,
        uint256 i,
        bytes32 dekCommitment
    ) external {
        RunHeader storage run = _runs[runId];
        if (!run.exists) revert RunNotFound();
        if (!run.frozen) revert InvalidRun();
        if (block.timestamp > run.deadline) revert RunExpired();
        if (i >= run.nSubRuns) revert InvalidRun();
        SubRun storage sub = _subRuns[runId][i];
        if (sub.released) revert SubRunAlreadyReleased();
        if (sub.approvals < sub.threshold) revert QuorumNotReached();
        if (run.releasedValue + sub.value > run.maxValueTotal) {
            revert CapExceeded();
        }
        if (run.txCount + 1 > run.maxTxsTotal) revert CapExceeded();

        sub.released = true;
        run.releasedValue += sub.value;
        run.txCount += 1;

        emit DekReleased(runId, i, sub.ctHash, dekCommitment);
    }

    // ---- Merkle proof (sorted-pair, OpenZeppelin-style, no imports) ----

    function _leaf(
        bytes32 deptId,
        address approver
    ) internal pure returns (bytes32) {
        return keccak256(abi.encodePacked(deptId, approver));
    }

    function _verifyProof(
        bytes32[] calldata proof,
        bytes32 root,
        bytes32 deptId,
        address approver
    ) internal pure returns (bool) {
        bytes32 computed = _leaf(deptId, approver);
        for (uint256 j = 0; j < proof.length; j++) {
            bytes32 proofElement = proof[j];
            if (computed <= proofElement) {
                computed = keccak256(
                    abi.encodePacked(computed, proofElement)
                );
            } else {
                computed = keccak256(
                    abi.encodePacked(proofElement, computed)
                );
            }
        }
        return computed == root;
    }
}
