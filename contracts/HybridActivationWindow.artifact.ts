/**
 * Compiled artifact for `contracts/HybridActivationWindow.sol`.
 *
 * Generated with solc 0.8.24 (`--optimize`) — the plain command the starter
 * README documents, no --via-ir:
 *   npx solc@0.8.24 --optimize --abi --bin -o out contracts/HybridActivationWindow.sol
 * To regenerate after editing the contract, re-run that command and then
 * re-run this generator (node /tmp/generate-fusion-artifact.mjs).
 * The ABI is exported as a `const` tuple so viem can infer fully-typed
 * read/write calls. Bytecode below is the real solc creation bytecode,
 * not a placeholder.
 */
import type { Hex } from "viem";

export const hybridActivationWindowAbi = [
  {
    "inputs": [],
    "name": "BlockNotFound",
    "type": "error"
  },
  {
    "inputs": [],
    "name": "BlockRevoked",
    "type": "error"
  },
  {
    "inputs": [],
    "name": "CapExceeded",
    "type": "error"
  },
  {
    "inputs": [],
    "name": "EpochConsumed",
    "type": "error"
  },
  {
    "inputs": [],
    "name": "FailClosed",
    "type": "error"
  },
  {
    "inputs": [],
    "name": "HybridConfirmationInvalid",
    "type": "error"
  },
  {
    "inputs": [],
    "name": "InvalidActionId",
    "type": "error"
  },
  {
    "inputs": [],
    "name": "InvalidBlock",
    "type": "error"
  },
  {
    "inputs": [],
    "name": "InvalidNonce",
    "type": "error"
  },
  {
    "inputs": [],
    "name": "NotConfirmer",
    "type": "error"
  },
  {
    "inputs": [],
    "name": "NotOperator",
    "type": "error"
  },
  {
    "inputs": [],
    "name": "NotOwner",
    "type": "error"
  },
  {
    "inputs": [],
    "name": "PossessionNotProven",
    "type": "error"
  },
  {
    "inputs": [],
    "name": "RecipientNotAllowed",
    "type": "error"
  },
  {
    "inputs": [],
    "name": "Replay",
    "type": "error"
  },
  {
    "inputs": [],
    "name": "SealedAlreadySettled",
    "type": "error"
  },
  {
    "inputs": [],
    "name": "SealedNotFound",
    "type": "error"
  },
  {
    "inputs": [],
    "name": "ThresholdApprovalMissing",
    "type": "error"
  },
  {
    "inputs": [],
    "name": "WindowNotOpen",
    "type": "error"
  },
  {
    "anonymous": false,
    "inputs": [
      {
        "indexed": true,
        "internalType": "bytes32",
        "name": "blockId",
        "type": "bytes32"
      },
      {
        "indexed": true,
        "internalType": "address",
        "name": "owner",
        "type": "address"
      },
      {
        "indexed": true,
        "internalType": "address",
        "name": "operator",
        "type": "address"
      },
      {
        "indexed": false,
        "internalType": "uint256",
        "name": "budget",
        "type": "uint256"
      },
      {
        "indexed": false,
        "internalType": "bytes32",
        "name": "policyHash",
        "type": "bytes32"
      }
    ],
    "name": "BlockCreated",
    "type": "event"
  },
  {
    "anonymous": false,
    "inputs": [
      {
        "indexed": true,
        "internalType": "bytes32",
        "name": "blockId",
        "type": "bytes32"
      },
      {
        "indexed": false,
        "internalType": "uint256",
        "name": "epochConsumed",
        "type": "uint256"
      }
    ],
    "name": "KeyRotated",
    "type": "event"
  },
  {
    "anonymous": false,
    "inputs": [
      {
        "indexed": true,
        "internalType": "bytes32",
        "name": "blockId",
        "type": "bytes32"
      }
    ],
    "name": "MandateRevoked",
    "type": "event"
  },
  {
    "anonymous": false,
    "inputs": [
      {
        "indexed": true,
        "internalType": "bytes32",
        "name": "sealedId",
        "type": "bytes32"
      },
      {
        "indexed": true,
        "internalType": "bytes32",
        "name": "blockId",
        "type": "bytes32"
      },
      {
        "indexed": false,
        "internalType": "bytes32",
        "name": "ctHash",
        "type": "bytes32"
      }
    ],
    "name": "ManifestSealed",
    "type": "event"
  },
  {
    "anonymous": false,
    "inputs": [
      {
        "indexed": true,
        "internalType": "bytes32",
        "name": "sealedId",
        "type": "bytes32"
      },
      {
        "indexed": true,
        "internalType": "bytes32",
        "name": "actionId",
        "type": "bytes32"
      },
      {
        "indexed": true,
        "internalType": "address",
        "name": "recipient",
        "type": "address"
      },
      {
        "indexed": false,
        "internalType": "uint256",
        "name": "amount",
        "type": "uint256"
      }
    ],
    "name": "SealedSettled",
    "type": "event"
  },
  {
    "anonymous": false,
    "inputs": [
      {
        "indexed": true,
        "internalType": "bytes32",
        "name": "actionId",
        "type": "bytes32"
      },
      {
        "indexed": true,
        "internalType": "bytes32",
        "name": "blockId",
        "type": "bytes32"
      },
      {
        "indexed": true,
        "internalType": "address",
        "name": "recipient",
        "type": "address"
      },
      {
        "indexed": false,
        "internalType": "uint256",
        "name": "amount",
        "type": "uint256"
      },
      {
        "indexed": false,
        "internalType": "uint256",
        "name": "epoch",
        "type": "uint256"
      }
    ],
    "name": "Spent",
    "type": "event"
  },
  {
    "anonymous": false,
    "inputs": [
      {
        "indexed": true,
        "internalType": "bytes32",
        "name": "blockId",
        "type": "bytes32"
      },
      {
        "indexed": true,
        "internalType": "address",
        "name": "confirmer",
        "type": "address"
      },
      {
        "indexed": false,
        "internalType": "uint256",
        "name": "epoch",
        "type": "uint256"
      },
      {
        "indexed": false,
        "internalType": "uint256",
        "name": "openUntil",
        "type": "uint256"
      }
    ],
    "name": "WindowActivated",
    "type": "event"
  },
  {
    "inputs": [
      {
        "internalType": "bytes32",
        "name": "blockId",
        "type": "bytes32"
      },
      {
        "internalType": "address",
        "name": "operator",
        "type": "address"
      },
      {
        "internalType": "uint256",
        "name": "epoch",
        "type": "uint256"
      },
      {
        "internalType": "uint256",
        "name": "nonce",
        "type": "uint256"
      }
    ],
    "name": "actionIdFor",
    "outputs": [
      {
        "internalType": "bytes32",
        "name": "",
        "type": "bytes32"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "bytes32",
        "name": "blockId",
        "type": "bytes32"
      },
      {
        "internalType": "address",
        "name": "confirmer",
        "type": "address"
      },
      {
        "internalType": "bytes",
        "name": "pubkey",
        "type": "bytes"
      },
      {
        "internalType": "bytes",
        "name": "signature",
        "type": "bytes"
      },
      {
        "internalType": "uint256",
        "name": "windowSeconds",
        "type": "uint256"
      },
      {
        "internalType": "uint256",
        "name": "nonce",
        "type": "uint256"
      }
    ],
    "name": "activateWindow",
    "outputs": [],
    "stateMutability": "nonpayable",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "bytes32",
        "name": "blockId",
        "type": "bytes32"
      },
      {
        "internalType": "uint256",
        "name": "epoch",
        "type": "uint256"
      },
      {
        "internalType": "uint256",
        "name": "nonce",
        "type": "uint256"
      }
    ],
    "name": "activationDigestFor",
    "outputs": [
      {
        "internalType": "bytes32",
        "name": "",
        "type": "bytes32"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "bytes32",
        "name": "blockId",
        "type": "bytes32"
      },
      {
        "internalType": "address",
        "name": "recipient",
        "type": "address"
      },
      {
        "internalType": "uint256",
        "name": "cap",
        "type": "uint256"
      }
    ],
    "name": "addRecipient",
    "outputs": [],
    "stateMutability": "nonpayable",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "bytes32",
        "name": "blockId",
        "type": "bytes32"
      },
      {
        "internalType": "bytes32",
        "name": "actionId",
        "type": "bytes32"
      }
    ],
    "name": "approveLargeSpend",
    "outputs": [],
    "stateMutability": "nonpayable",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "bytes32",
        "name": "blockId",
        "type": "bytes32"
      },
      {
        "internalType": "address",
        "name": "operator",
        "type": "address"
      },
      {
        "internalType": "uint256",
        "name": "budget",
        "type": "uint256"
      },
      {
        "internalType": "uint256",
        "name": "approvalThreshold",
        "type": "uint256"
      },
      {
        "internalType": "uint256",
        "name": "deadline",
        "type": "uint256"
      },
      {
        "internalType": "bytes32",
        "name": "policyHash",
        "type": "bytes32"
      }
    ],
    "name": "createBlock",
    "outputs": [],
    "stateMutability": "payable",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "bytes32",
        "name": "blockId",
        "type": "bytes32"
      }
    ],
    "name": "getBlock",
    "outputs": [
      {
        "components": [
          {
            "internalType": "address",
            "name": "owner",
            "type": "address"
          },
          {
            "internalType": "address",
            "name": "operator",
            "type": "address"
          },
          {
            "internalType": "uint256",
            "name": "budget",
            "type": "uint256"
          },
          {
            "internalType": "uint256",
            "name": "spent",
            "type": "uint256"
          },
          {
            "internalType": "uint256",
            "name": "approvalThreshold",
            "type": "uint256"
          },
          {
            "internalType": "uint256",
            "name": "deadline",
            "type": "uint256"
          },
          {
            "internalType": "bytes32",
            "name": "policyHash",
            "type": "bytes32"
          },
          {
            "internalType": "bool",
            "name": "revoked",
            "type": "bool"
          },
          {
            "internalType": "bool",
            "name": "exists",
            "type": "bool"
          },
          {
            "internalType": "uint256",
            "name": "epochConsumed",
            "type": "uint256"
          },
          {
            "internalType": "uint256",
            "name": "windowEpoch",
            "type": "uint256"
          },
          {
            "internalType": "uint256",
            "name": "windowOpenUntil",
            "type": "uint256"
          }
        ],
        "internalType": "struct HybridActivationWindow.Block",
        "name": "",
        "type": "tuple"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "bytes32",
        "name": "sealedId",
        "type": "bytes32"
      }
    ],
    "name": "getSealed",
    "outputs": [
      {
        "components": [
          {
            "internalType": "bytes32",
            "name": "blockId",
            "type": "bytes32"
          },
          {
            "internalType": "bytes32",
            "name": "ctHash",
            "type": "bytes32"
          },
          {
            "internalType": "bool",
            "name": "settled",
            "type": "bool"
          },
          {
            "internalType": "bool",
            "name": "exists",
            "type": "bool"
          }
        ],
        "internalType": "struct HybridActivationWindow.SealedManifest",
        "name": "",
        "type": "tuple"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [],
    "name": "inactivePrecompile",
    "outputs": [
      {
        "internalType": "address",
        "name": "",
        "type": "address"
      }
    ],
    "stateMutability": "pure",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "bytes32",
        "name": "actionId",
        "type": "bytes32"
      }
    ],
    "name": "isSettled",
    "outputs": [
      {
        "internalType": "bool",
        "name": "",
        "type": "bool"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "bytes32",
        "name": "blockId",
        "type": "bytes32"
      }
    ],
    "name": "nextNonce",
    "outputs": [
      {
        "internalType": "uint256",
        "name": "",
        "type": "uint256"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "address",
        "name": "account",
        "type": "address"
      }
    ],
    "name": "probeKeyStatus",
    "outputs": [
      {
        "internalType": "bool",
        "name": "ok",
        "type": "bool"
      },
      {
        "internalType": "uint256",
        "name": "len",
        "type": "uint256"
      },
      {
        "internalType": "bool",
        "name": "registered",
        "type": "bool"
      },
      {
        "internalType": "bool",
        "name": "possessionProven",
        "type": "bool"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "bytes",
        "name": "pubkey",
        "type": "bytes"
      },
      {
        "internalType": "bytes",
        "name": "signature",
        "type": "bytes"
      },
      {
        "internalType": "bytes",
        "name": "message",
        "type": "bytes"
      }
    ],
    "name": "probePqVerify",
    "outputs": [
      {
        "internalType": "bool",
        "name": "ok",
        "type": "bool"
      },
      {
        "internalType": "uint256",
        "name": "len",
        "type": "uint256"
      },
      {
        "internalType": "bool",
        "name": "verified",
        "type": "bool"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "address",
        "name": "target",
        "type": "address"
      },
      {
        "internalType": "bytes",
        "name": "input",
        "type": "bytes"
      }
    ],
    "name": "probePrecompile",
    "outputs": [
      {
        "internalType": "bool",
        "name": "ok",
        "type": "bool"
      },
      {
        "internalType": "uint256",
        "name": "len",
        "type": "uint256"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "bytes32",
        "name": "blockId",
        "type": "bytes32"
      }
    ],
    "name": "revokeMandate",
    "outputs": [],
    "stateMutability": "nonpayable",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "bytes32",
        "name": "blockId",
        "type": "bytes32"
      }
    ],
    "name": "rotateKey",
    "outputs": [],
    "stateMutability": "nonpayable",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "bytes32",
        "name": "sealedId",
        "type": "bytes32"
      },
      {
        "internalType": "bytes32",
        "name": "blockId",
        "type": "bytes32"
      },
      {
        "internalType": "bytes32",
        "name": "ctHash",
        "type": "bytes32"
      }
    ],
    "name": "sealManifest",
    "outputs": [],
    "stateMutability": "nonpayable",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "bytes32",
        "name": "blockId",
        "type": "bytes32"
      },
      {
        "internalType": "bytes32",
        "name": "ctHash",
        "type": "bytes32"
      }
    ],
    "name": "sealedCommitment",
    "outputs": [
      {
        "internalType": "bytes32",
        "name": "",
        "type": "bytes32"
      }
    ],
    "stateMutability": "pure",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "bytes32",
        "name": "sealedId",
        "type": "bytes32"
      },
      {
        "internalType": "bytes32",
        "name": "actionId",
        "type": "bytes32"
      },
      {
        "internalType": "address",
        "name": "recipient",
        "type": "address"
      },
      {
        "internalType": "uint256",
        "name": "amount",
        "type": "uint256"
      },
      {
        "internalType": "uint256",
        "name": "epoch",
        "type": "uint256"
      },
      {
        "internalType": "uint256",
        "name": "nonce",
        "type": "uint256"
      }
    ],
    "name": "settleSealed",
    "outputs": [],
    "stateMutability": "nonpayable",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "bytes32",
        "name": "actionId",
        "type": "bytes32"
      },
      {
        "internalType": "bytes32",
        "name": "blockId",
        "type": "bytes32"
      },
      {
        "internalType": "address",
        "name": "recipient",
        "type": "address"
      },
      {
        "internalType": "uint256",
        "name": "amount",
        "type": "uint256"
      },
      {
        "internalType": "uint256",
        "name": "epoch",
        "type": "uint256"
      },
      {
        "internalType": "uint256",
        "name": "nonce",
        "type": "uint256"
      }
    ],
    "name": "spend",
    "outputs": [],
    "stateMutability": "nonpayable",
    "type": "function"
  }
] as const;

/** Creation bytecode (`0x`-prefixed). */
export const hybridActivationWindowBytecode: Hex =
  "0x608060405234801561000f575f80fd5b506121598061001d5f395ff3fe60806040526004361061011b575f3560e01c80639bbe20fd1161009d578063e617a5aa11610062578063e617a5aa146103a9578063f605d759146103c8578063f746c461146103e7578063fc3fd08814610425578063fd07e26714610444575f80fd5b80639bbe20fd146102a1578063b06ad432146102d7578063bd07f3c91461032d578063ccef9ee11461036b578063d91ebc2a1461038a575f80fd5b806358b2c2c3116100e357806358b2c2c3146101f95780635e646b8c1461020c578063664a4a05146102375780636d23b1bf1461026357806397f555c914610282575f80fd5b80630e45df6a1461011f5780633019f9cc146101515780633e8e97241461017257806345314081146101915780634f30d0d3146101b0575b5f80fd5b34801561012a575f80fd5b5061013e610139366004611af9565b610460565b6040519081526020015b60405180910390f35b34801561015c575f80fd5b5061017061016b366004611b31565b6104b6565b005b34801561017d575f80fd5b5061017061018c366004611b63565b6105b6565b34801561019c575f80fd5b506101706101ab366004611b63565b610718565b3480156101bb575f80fd5b506101cf6101ca366004611bb0565b6108f9565b60408051941515855260208501939093529015159183019190915215156060820152608001610148565b610170610207366004611bc9565b6109d5565b348015610217575f80fd5b5061013e610226366004611c13565b5f9081526006602052604090205490565b348015610242575f80fd5b50610256610251366004611c13565b610c6a565b6040516101489190611c2a565b34801561026e575f80fd5b5061017061027d366004611d17565b610dbe565b34801561028d575f80fd5b5061017061029c366004611da9565b611042565b3480156102ac575f80fd5b506102c06102bb366004611dc9565b6110bf565b604080519215158352602083019190915201610148565b3480156102e2575f80fd5b506102f66102f1366004611c13565b61112a565b6040516101489190815181526020808301519082015260408083015115159082015260609182015115159181019190915260800190565b348015610338575f80fd5b5061035b610347366004611c13565b5f9081526004602052604090205460ff1690565b6040519015158152602001610148565b348015610376575f80fd5b5061013e610385366004611e18565b6111d1565b348015610395575f80fd5b506101706103a4366004611c13565b6111e8565b3480156103b4575f80fd5b5061013e6103c3366004611da9565b61128c565b3480156103d3575f80fd5b506101706103e2366004611c13565b6112bb565b3480156103f2575f80fd5b50610406610401366004611eff565b611379565b6040805193151584526020840192909252151590820152606001610148565b348015610430575f80fd5b5061017061043f366004611e18565b611451565b34801561044f575f80fd5b50604051610b018152602001610148565b6040805146602080830191909152308284015260608201969096526001600160a01b0394909416608085015260a084019290925260c0808401919091528151808403909101815260e09092019052805191012090565b5f8381526020819052604090206007810154610100900460ff166104ed5760405163feb32ebd60e01b815260040160405180910390fd5b80546001600160a01b03163314610517576040516330cd747160e01b815260040160405180910390fd5b600781015460ff161561053d57604051636bdae7bd60e01b815260040160405180910390fd5b6001600160a01b0383161580610551575081155b1561056f5760405163be5a36cf60e01b815260040160405180910390fd5b505f8381526001602081815260408084206001600160a01b03909616808552958252808420805460ff19169093179092559482526002855280822093825292909352912055565b6105c48686868686866115d3565b5f858152602081815260408083208984526004909252909120805460ff191660019081179091556105f6908390611f81565b5f8781526006602052604081209190915560038201805486929061061b908490611f81565b90915550505f8681526003602090815260408083206001600160a01b038916845290915281208054869290610651908490611f81565b909155505060408051858152602081018590526001600160a01b0387169188918a917f1639181c9f116e55dca9bc8ef877b45a07e87797b72e9e861eb5a0d2feda73e0910160405180910390a45f856001600160a01b0316856040515f6040518083038185875af1925050503d805f81146106e7576040519150601f19603f3d011682016040523d82523d5f602084013e6106ec565b606091505b505090508061070e57604051630fb2549760e31b815260040160405180910390fd5b5050505050505050565b5f8681526007602052604090206002810154610100900460ff1661074f57604051632a70adcd60e11b815260040160405180910390fd5b600281015460ff161561077557604051632429e62360e01b815260040160405180910390fd5b61077e33611887565b61078f86825f0154878787876115d3565b80545f90815260208181526040808320600285018054600160ff1991821681179092558b8652600490945291909320805490921681179091556107d3908490611f81565b82545f908152600660205260408120919091556003820180548792906107fa908490611f81565b909155505081545f9081526003602090815260408083206001600160a01b038a16845290915281208054879290610832908490611f81565b92505081905550856001600160a01b031687897f91853701ff35cd82c265744ce8ded74aae1707643c456e3f16fdd17e9d16d1118860405161087691815260200190565b60405180910390a45f866001600160a01b0316866040515f6040518083038185875af1925050503d805f81146108c7576040519150601f19603f3d011682016040523d82523d5f602084013e6108cc565b606091505b50509050806108ee57604051630fb2549760e31b815260040160405180910390fd5b505050505050505050565b6040516001600160a01b03821660248201525f9081908190819081908190610a029060440160408051601f198184030181529181526020820180516001600160e01b031663850dfe5160e01b179052516109539190611fc2565b5f60405180830381855afa9150503d805f811461098b576040519150601f19603f3d011682016040523d82523d5f602084013e610990565b606091505b5091509150819550805194508580156109aa575060a08510155b156109cc57808060200190518101906109c39190611fec565b92965091945050505b50509193509193565b5f86815260208190526040902060070154610100900460ff1615610a0c5760405163be5a36cf60e01b815260040160405180910390fd5b6001600160a01b038516610a335760405163be5a36cf60e01b815260040160405180910390fd5b336001600160a01b03861603610a5c5760405163be5a36cf60e01b815260040160405180910390fd5b831580610a6857508334105b15610a865760405163be5a36cf60e01b815260040160405180910390fd5b428211610aa65760405163be5a36cf60e01b815260040160405180910390fd5b604051806101800160405280336001600160a01b03168152602001866001600160a01b031681526020018581526020015f81526020018481526020018381526020018281526020015f151581526020016001151581526020015f81526020015f81526020015f8152505f808881526020019081526020015f205f820151815f015f6101000a8154816001600160a01b0302191690836001600160a01b031602179055506020820151816001015f6101000a8154816001600160a01b0302191690836001600160a01b0316021790555060408201518160020155606082015181600301556080820151816004015560a0820151816005015560c0820151816006015560e0820151816007015f6101000a81548160ff0219169083151502179055506101008201518160070160016101000a81548160ff0219169083151502179055506101208201518160080155610140820151816009015561016082015181600a0155905050846001600160a01b0316336001600160a01b0316877fada8b9767b9da2bd4df3657d8ef48835e9e20dcf99213d19adb7da6ac2b44fa98785604051610c5a929190918252602082015260400190565b60405180910390a4505050505050565b610cdb6040518061018001604052805f6001600160a01b031681526020015f6001600160a01b031681526020015f81526020015f81526020015f81526020015f81526020015f80191681526020015f151581526020015f151581526020015f81526020015f81526020015f81525090565b5f82815260208190526040902060070154610100900460ff16610d115760405163feb32ebd60e01b815260040160405180910390fd5b505f908152602081815260409182902082516101808101845281546001600160a01b039081168252600183015416928101929092526002810154928201929092526003820154606082015260048201546080820152600582015460a0820152600682015460c0820152600782015460ff808216151560e0840152610100918290041615159082015260088201546101208201526009820154610140820152600a9091015461016082015290565b5f8881526020819052604090206007810154610100900460ff16610df55760405163feb32ebd60e01b815260040160405180910390fd5b80546001600160a01b03163314610e1f576040516330cd747160e01b815260040160405180910390fd5b600781015460ff1615610e4557604051636bdae7bd60e01b815260040160405180910390fd5b8060050154421115610e6a576040516389de570360e01b815260040160405180910390fd5b6001600160a01b038816610e91576040516323b0553560e21b815260040160405180910390fd5b80546001600160a01b0389811691161480610ebb575060018101546001600160a01b038981169116145b15610ed9576040516323b0553560e21b815260040160405180910390fd5b825f03610ef95760405163be5a36cf60e01b815260040160405180910390fd5b610f0288611887565b5f81600801546001610f149190611f81565b90505f610f228b83866111d1565b9050610fb289898080601f0160208091040260200160405190810160405280939291908181526020018383808284375f92019190915250506040805160208101879052019150610f6f9050565b60408051601f198184030181526020601f8c018190048102840181019092528a835291908b908b90819084018382808284375f9201919091525061199392505050565b610fcf5760405163524a5fdd60e01b815260040160405180910390fd5b6008830182905560098301829055610fe78542611f81565b600a84018190556040805184815260208101929092526001600160a01b038c16918d917f563bad26be8ebdf80726d40fde3988bb4980ef7aaaeebbe7568cd6372d53509b910160405180910390a35050505050505050505050565b5f8281526020819052604090206007810154610100900460ff166110795760405163feb32ebd60e01b815260040160405180910390fd5b80546001600160a01b031633146110a3576040516330cd747160e01b815260040160405180910390fd5b505f908152600560205260409020805460ff1916600117905550565b5f805f80866001600160a01b031686866040516110dd929190612098565b5f60405180830381855afa9150503d805f8114611115576040519150601f19603f3d011682016040523d82523d5f602084013e61111a565b606091505b5051909890975095505050505050565b604080516080810182525f8082526020820181905291810182905260608101919091525f82815260076020526040902060020154610100900460ff1661118357604051632a70adcd60e11b815260040160405180910390fd5b505f908152600760209081526040918290208251608081018452815481526001820154928101929092526002015460ff80821615159383019390935261010090049091161515606082015290565b5f6111de845f8585610460565b90505b9392505050565b5f8181526020819052604090206007810154610100900460ff1661121f5760405163feb32ebd60e01b815260040160405180910390fd5b80546001600160a01b03163314611249576040516330cd747160e01b815260040160405180910390fd5b60078101805460ff191660011790555f600a820181905560405183917f31c289dd93001fcacb63a0874240a9d06870135458e9be63e0463f46edf663fa91a25050565b604080516020808201859052818301849052825180830384018152606090920190925280519101205b92915050565b5f8181526020819052604090206007810154610100900460ff166112f25760405163feb32ebd60e01b815260040160405180910390fd5b80546001600160a01b0316331461131c576040516330cd747160e01b815260040160405180910390fd5b6001816008015f8282546113309190611f81565b90915550505f600a820155600881015460405190815282907fb902680674928f099742e31ea2e1e61d5482e89940705689ad4565d8f6a9ddff9060200160405180910390a25050565b5f805f805f610a016001600160a01b031688888860405160240161139f939291906120d2565b60408051601f198184030181529181526020820180516001600160e01b0316637a95ef0560e11b179052516113d49190611fc2565b5f60405180830381855afa9150503d805f811461140c576040519150601f19603f3d011682016040523d82523d5f602084013e611411565b606091505b50915091508194508051935084801561142a5750836020145b156114465780806020019051810190611443919061210a565b92505b505093509350939050565b5f8281526020819052604090206007810154610100900460ff166114885760405163feb32ebd60e01b815260040160405180910390fd5b80546001600160a01b031633148015906114af575060018101546001600160a01b03163314155b156114cd57604051631f0853c160e21b815260040160405180910390fd5b600781015460ff16156114f357604051636bdae7bd60e01b815260040160405180910390fd5b5f84815260076020526040902060020154610100900460ff161561152a5760405163be5a36cf60e01b815260040160405180910390fd5b6040805160808101825284815260208082018581525f8385018181526001606086018181528b8452600790955291869020945185559151908401555160029092018054915115156101000261ff00199315159390931661ffff199092169190911791909117905551839085907f6712d20a516b2a71a9757c0ec666adc7c5f300eb67723ba2ce68c25128e7462b906115c59086815260200190565b60405180910390a350505050565b5f8581526020819052604090206007810154610100900460ff1661160a5760405163feb32ebd60e01b815260040160405180910390fd5b600781015460ff161561163057604051636bdae7bd60e01b815260040160405180910390fd5b60018101546001600160a01b0316331461165d57604051631f0853c160e21b815260040160405180910390fd5b8060050154421115611682576040516389de570360e01b815260040160405180910390fd5b806008015483146116a65760405163cac513a160e01b815260040160405180910390fd5b6116af81611a6a565b60018101546116ca9087906001600160a01b03168585610460565b87146116e95760405163703469d160e11b815260040160405180910390fd5b5f8781526004602052604090205460ff161561171857604051632d69e00160e21b815260040160405180910390fd5b5f86815260066020526040902054821461174557604051633ab3447f60e11b815260040160405180910390fd5b5f8681526001602090815260408083206001600160a01b038916845290915290205460ff166117875760405163133307bb60e21b815260040160405180910390fd5b835f036117a75760405163a4875a4960e01b815260040160405180910390fd5b80600201548482600301546117bc9190611f81565b11156117db5760405163a4875a4960e01b815260040160405180910390fd5b5f8681526002602090815260408083206001600160a01b038916808552908352818420548a85526003845282852091855292529091205461181d908690611f81565b111561183c5760405163a4875a4960e01b815260040160405180910390fd5b80600401548411801561185d57505f8781526005602052604090205460ff16155b1561187e5760405160016261cfa760e01b0319815260040160405180910390fd5b50505050505050565b6040516001600160a01b03821660248201525f908190610a029060440160408051601f198184030181529181526020820180516001600160e01b031663850dfe5160e01b179052516118d99190611fc2565b5f60405180830381855afa9150503d805f8114611911576040519150601f19603f3d011682016040523d82523d5f602084013e611916565b606091505b5091509150811580611929575060a08151105b1561194757604051630fb2549760e31b815260040160405180910390fd5b5f808280602001905181019061195d9190611fec565b93505050915081158061196e575080155b1561198c576040516328b6a94760e11b815260040160405180910390fd5b5050505050565b5f805f610a016001600160a01b03168685876040516024016119b7939291906120d2565b60408051601f198184030181529181526020820180516001600160e01b0316637a95ef0560e11b179052516119ec9190611fc2565b5f60405180830381855afa9150503d805f8114611a24576040519150601f19603f3d011682016040523d82523d5f602084013e611a29565b606091505b5091509150811580611a3d57508051602014155b15611a4c575f925050506111e1565b80806020019051810190611a60919061210a565b9695505050505050565b80600a01545f03611a8e576040516389de570360e01b815260040160405180910390fd5b80600a0154421115611ab3576040516389de570360e01b815260040160405180910390fd5b8060090154816008015414611adb5760405163cac513a160e01b815260040160405180910390fd5b50565b80356001600160a01b0381168114611af4575f80fd5b919050565b5f805f8060808587031215611b0c575f80fd5b84359350611b1c60208601611ade565b93969395505050506040820135916060013590565b5f805f60608486031215611b43575f80fd5b83359250611b5360208501611ade565b9150604084013590509250925092565b5f805f805f8060c08789031215611b78575f80fd5b8635955060208701359450611b8f60408801611ade565b9350606087013592506080870135915060a087013590509295509295509295565b5f60208284031215611bc0575f80fd5b6111e182611ade565b5f805f805f8060c08789031215611bde575f80fd5b86359550611bee60208801611ade565b95989597505050506040840135936060810135936080820135935060a0909101359150565b5f60208284031215611c23575f80fd5b5035919050565b81516001600160a01b0316815261018081016020830151611c5660208401826001600160a01b03169052565b5060408301516040830152606083015160608301526080830151608083015260a083015160a083015260c083015160c083015260e0830151611c9c60e084018215159052565b50610100838101511515908301526101208084015190830152610140808401519083015261016092830151929091019190915290565b5f8083601f840112611ce2575f80fd5b50813567ffffffffffffffff811115611cf9575f80fd5b602083019150836020828501011115611d10575f80fd5b9250929050565b5f805f805f805f8060c0898b031215611d2e575f80fd5b88359750611d3e60208a01611ade565b9650604089013567ffffffffffffffff80821115611d5a575f80fd5b611d668c838d01611cd2565b909850965060608b0135915080821115611d7e575f80fd5b50611d8b8b828c01611cd2565b999c989b5096999598969760808701359660a0013595509350505050565b5f8060408385031215611dba575f80fd5b50508035926020909101359150565b5f805f60408486031215611ddb575f80fd5b611de484611ade565b9250602084013567ffffffffffffffff811115611dff575f80fd5b611e0b86828701611cd2565b9497909650939450505050565b5f805f60608486031215611e2a575f80fd5b505081359360208301359350604090920135919050565b634e487b7160e01b5f52604160045260245ffd5b604051601f8201601f1916810167ffffffffffffffff81118282101715611e7e57611e7e611e41565b604052919050565b5f67ffffffffffffffff821115611e9f57611e9f611e41565b50601f01601f191660200190565b5f82601f830112611ebc575f80fd5b8135611ecf611eca82611e86565b611e55565b818152846020838601011115611ee3575f80fd5b816020850160208301375f918101602001919091529392505050565b5f805f60608486031215611f11575f80fd5b833567ffffffffffffffff80821115611f28575f80fd5b611f3487838801611ead565b94506020860135915080821115611f49575f80fd5b611f5587838801611ead565b93506040860135915080821115611f6a575f80fd5b50611f7786828701611ead565b9150509250925092565b808201808211156112b557634e487b7160e01b5f52601160045260245ffd5b5f5b83811015611fba578181015183820152602001611fa2565b50505f910152565b5f8251611fd3818460208701611fa0565b9190910192915050565b80518015158114611af4575f80fd5b5f805f8060808587031215611fff575f80fd5b61200885611fdd565b9350602085015160ff8116811461201d575f80fd5b604086015190935067ffffffffffffffff811115612039575f80fd5b8501601f81018713612049575f80fd5b8051612057611eca82611e86565b81815288602083850101111561206b575f80fd5b61207c826020830160208601611fa0565b935061208d91505060608601611fdd565b905092959194509250565b818382375f9101908152919050565b5f81518084526120be816020860160208601611fa0565b601f01601f19169290920160200192915050565b606081525f6120e460608301866120a7565b82810360208401526120f681866120a7565b90508281036040840152611a6081856120a7565b5f6020828403121561211a575f80fd5b6111e182611fdd56fea26469706673582212205c49fbf15423af973d04be799c07a26f3d5ffb802236997557e377a60e6fbce864736f6c63430008180033";
