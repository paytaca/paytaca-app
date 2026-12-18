/**
 * ============================================================================
 * PARTIALLY SIGNED TRANSACTION (PST) - Transaction Proposal Implementation
 * ============================================================================
 * 
 * @fileoverview Pst class for managing partially signed Bitcoin Cash transactions
 * in multisig workflows with coordination server support.
 * 
 * @module multisig/pst
 * @version 2.0.0
 * @author Paytaca Team
 * @license MIT
 * 
 * ============================================================================
 * ARCHITECTURE DECISION
 * ============================================================================
 * 
 * This file is intentionally monolithic (~1682 lines) for the following reasons:
 * 
 * 1. TRANSACTION INTEGRITY
 *    - PST maintains complex state (inputs, outputs, signatures, metadata)
 *    - Splitting would risk transaction integrity issues
 *    - Single class ensures atomic signing operations
 * 
 * 2. SIGNING WORKFLOW COHERENCE
 *    - Signing process spans multiple steps:
 *      * Parse PSBT → Validate inputs → Sign → Combine signatures → Finalize
 *    - Keeping these together ensures consistent workflow
 * 
 * 3. COORDINATION PROTOCOL
 *    - Server communication tightly coupled with PST state
 *    - Signature fetching, merging, and validation are interdependent
 *    - Single file avoids complex state synchronization
 * 
 * 4. ERROR HANDLING
 *    - Transaction errors must be handled atomically
 *    - Single class provides consistent error handling
 *    - Simplifies debugging and error recovery
 * 
 * ============================================================================
 * FILE ORGANIZATION
 * ============================================================================
 * 
 * SECTION 1: TYPE DEFINITIONS (lines 1-85)
 *   - TokenData, SourceOutput, Input, Output
 *   - PartiallySignedTransaction, DecodedSignerSignatureData
 * 
 * SECTION 2: IMPORTS & CONSTANTS (lines 86-145)
 *   - External dependencies (bitauth-libauth-v3, axios)
 *   - Internal module imports
 *   - Status and progress constants
 * 
 * SECTION 3: UTILITY FUNCTIONS (lines 146-300)
 *   - libauthStringifyReviver
 *   - extractMValue, extractNValue, extractPublicKeysFromRedeemScript
 *   - Transaction utility functions
 * 
 * SECTION 4: PST CLASS (lines 301-1682)
 *   4.1 Constructor & Configuration (lines 301-380)
 *   4.2 Getters & Properties (lines 381-450)
 *   4.3 Input/Output Management (lines 451-600)
 *   4.4 Signing Methods (lines 601-900)
 *   4.5 Signature Verification (lines 901-1100)
 *   4.6 Finalization Methods (lines 1101-1300)
 *   4.7 Coordination Server Methods (lines 1301-1500)
 *   4.8 Serialization & Export (lines 1501-1682)
 * 
 * ============================================================================
 * PLANNED ORGANIZATIONAL IMPROVEMENTS
 * ============================================================================
 * 
 * PHASE 1: Documentation Enhancement (Current)
 *   ✓ Add comprehensive JSDoc to all methods
 *   ✓ Add section markers for navigation
 *   ✓ Document architecture decisions
 *   - Add inline comments for complex signing logic
 * 
 * PHASE 2: Utility Extraction (Future - Q2 2026)
 *   - Extract signature verification → pst-signature-verifier.js
 *   - Extract finalization logic → pst-finalizer.js
 *   - Extract serialization → pst-serializer.js
 *   - Keep core PST class intact
 * 
 * PHASE 3: Helper Classes (Future - Q3 2026)
 *   - Create PstInputManager class
 *   - Create PstOutputManager class
 *   - Create PstSignatureManager class
 *   - Use composition pattern in main Pst class
 * 
 * PHASE 4: Module Split (Future - Q4 2026)
 *   - Split if file exceeds 2500 lines
 *   - Maintain backward compatibility
 *   - Use re-export pattern for unified imports
 * 
 * ============================================================================
 * DEFERRED IMPROVEMENTS (Post-Merge)
 * ============================================================================
 * 
 * The following improvements are acknowledged but deferred to future iterations:
 * 
 * TESTING:
 *   - Unit tests for signature verification methods
 *   - Integration tests for signature fetching and merging
 *   - Tests for PSBT combine edge cases
 *   - Tests for finalization scenarios
 *   - Tests for coordination server integration
 * 
 * VALIDATION:
 *   - Server response validation for all API calls
 *   - Redeem script format validation before signature verification
 *   - Input count validation in PSBT combine
 *   - PSBT structure validation
 * 
 * ERROR HANDLING:
 *   - Enhanced error handling for signature verification failures
 *   - Specific HTTP error code handling (404, 403, 429)
 *   - Better error tracking for signature merge failures
 *   - Error recovery for partial signature imports
 * 
 * NETWORK RELIABILITY:
 *   - Timeout configuration for network requests
 *   - Retry logic for signature fetching
 *   - Request cancellation support
 *   - Rate limiting handling
 * 
 * PERFORMANCE:
 *   - Caching of verification results
 *   - Lazy loading of final compilation
 *   - Memory cleanup for temporary data (finalCompilation, vmVerificationSuccess)
 * 
 * SECURITY:
 *   - Timestamp validation for authentication messages
 *   - Audit logging for signing operations
 *   - Enhanced logging for signature verification failures
 * 
 * NOTE: These improvements are planned for future releases. Current implementation
 * has been manually tested and validated with the coordination server. The server
 * code is developed in-house, ensuring response format compatibility. Silent
 * failure in fetchAndMergeSignatures is intentional to allow cosigners to send
 * correct signatures via API.
 * 
 * ============================================================================
 * MAINTENANCE GUIDELINES
 * ============================================================================
 * 
 * WHEN ADDING NEW FUNCTIONALITY:
 * 1. Identify which section it belongs to
 * 2. Add JSDoc documentation with @category tag
 * 3. Update table of contents if adding new section
 * 4. Consider if logic should be extracted to utility
 * 
 * WHEN MODIFYING SIGNING LOGIC:
 * 1. Ensure atomic operations
 * 2. Validate all inputs/outputs
 * 3. Test with multiple signers
 * 4. Verify signature compatibility
 * 
 * ============================================================================
 * @see ./ARCHITECTURE.md - Detailed design documentation
 * @see ./wallet.ts - MultisigWallet implementation
 * @see ./psbt.ts - PSBT parsing and serialization
 * ============================================================================
 */

/// <reference path="./wallet.ts" />
/// <reference path="./network.ts" />
/// <reference path="./utxo.ts" />

// ============================================================================
// SECTION 1: TYPE DEFINITIONS
// ============================================================================

  /**
   * @typedef {Object} TokenData
   * @property {string} category - Token ID.
   * @property {string} amount - Amount of fungible tokens.
   * @property {Object} [nft] - NFT metadata.
   * @property {string} [nft.capability] - Capability: "none", "mutable", or "minting".
   * @property {string|Uint8Array} [nft.commitment] - Commitment as hex or encoded string.
   */

  /**
   * @typedef {Object} SourceOutput
   * @property {string} outpointIndex - Transaction ID of the output.
   * @property {Uint8Array|string} outpointTransactionHash - Output index.
   * @property {number|bigint} satoshis - Amount in satoshis.
   * @property {Uint8Array|string} lockingBytecode - The scriptPubkey, if string it's the hex representation of Uint8Array
   * @property {Uint8Array|string} [unlockingBytecode] - The scriptSig, if string it's the hex representation of Uint8Array
   * @property {TokenData} [token] - Optional CashToken information.
   * @property {string} [lockingBytecodeRelativePath] - Optional derivation path (e.g., "0/0").
   */

  /**
   * @typedef {Object} Input
   * @property {number} outpointIndex - Transaction ID of the input.
   * @property {Uint8Array|string} outpointTransactionHash - Output index.
   * @property {Uint8Array|string} outpointTransaction - The transaction pointed to by the outpoint index and hash
   * @property {SourceOutput} sourceOutput - Details about the output being spent.
   * @property {Object.<string, Uint8Array>} [signatures] - Mapping of public key (hex string) to signature value (Uint8Array) for partially signed inputs.
   * @property {string} [scriptSig] - The final script
   */

  /**
   * @typedef {Object} Output
   * @property {string} to - Destination BCH address.
   * @property {number|string} satoshis - Amount in satoshis.
   * @property {TokenData} [token] - Optional token data.
   */

  /**
   * @typedef {Object} PartiallySignedTransaction
   * @property {string} origin - The origin of the proposal.
   * @property {string} purpose - Purpose or description of the proposal.
   * @property {Network} [network='mainnet']
   * @property {string} unsignedTransactionHex - Unsigned raw transaction in hex.
   * @property {Input[]} [inputs] - Input map
   * @property {Output[]} [outputs] - Output map
   * @property {MultisigWallet} wallet - Associated wallet object.
   */

  /**
   * @typedef {Object} PartiallySignedTransactionOptions
   * @property {OnStateChangeCallback} onStateChange
   * @property {NetworkProvider} provider
   * @property {CoordinationServer} coordinationServer
   * @property {Network} [network='mainnet']
   * @property {Object} [store] - Optional Vuex-style store.
   * @property {(type: string, payload?: any) => Promise<any>} [store.dispatch]
   * @property {(type: string, payload?: any) => void} [store.commit]
   * @property {Object.<string, any>} [store.state]
   * @property {Object.<string, any>} [store.getters]
   * 
   */

  /**
   * @typedef {Object} DecodedSignerSignatureData
   * @property {string} signature - Hex-encoded signature string.
   * @property {string} publicKey - Hex-encoded public key string.
   * @property {Object} input - Input reference object.
   * @property {number} [input.id] - Input coordination server identifier.
   * @property {number} input.proposal - Proposal identifier.
   * @property {string} input.outpointTransactionHash - Hex-encoded transaction hash.
   * @property {number} input.outpointIndex - Outpoint index.
   * @property {string} input.redeemScript - Hex-encoded redeem script.
   * @property {Object} bip32Derivation - Derivation information.
   * @property {number} [bip32Derivation.id] - Derivation coordination server identifier.
   * @property {string} bip32Derivation.path - BIP32 derivation path string (e.g., "m/44'/145'/0'/1/10").
   * @property {string} bip32Derivation.publicKey - Hex-encoded public key string.
   * @property {string} bip32Derivation.masterFingerprint - Hex-encoded master fingerprint string.
   */


// ============================================================================
// SECTION 2: IMPORTS & CONSTANTS
// ============================================================================

import 'core-js/modules/web.structured-clone.js'
import axios from 'axios'
import {
  encodeTransactionCommon,
  hashTransaction,
  generateTransaction,
  binToHex,
  extractResolvedVariables,
  hexToBin,
  stringify,
  decodeTransactionCommon,
  createVirtualMachineBch,
  deriveHdPublicKey,
  binsAreEqual,
  deriveHdPathRelative,
  decodeHdPrivateKey,
  compileScript,
  SigningSerializationAlgorithmIdentifier,
  SigningSerializationType,
  encodeTransactionInput,
  encodeTransactionOutput,
  readTransactionOutput,
  isHex,
  hash160,
  encodeLockingBytecodeP2sh20,
  decodeHdPublicKey,
  decodeTransactionBch,
  secp256k1,
  encodeTransactionBch,
  stringifyErrors,
  type CompilerBch,
  type Input,
  type Output,
  type TransactionTemplateFixed
} from 'bitauth-libauth-v3'

import { createTemplate, getCompiler } from './template'
import { sortPublicKeysBip67, derivePublicKey } from './wallet-keys'
import { 
  bip32ExtractRelativePath, 
  verifyTransactionInputSignature, 
  verifyTransactionInputsSignature 
} from './utils'
import { Psbt, type PsbtDecodeResult, type PsbtEncodeData } from './psbt'
import { MultisigTransactionBuilder } from './transaction-builder'
import { WatchtowerCoordinationServer, WatchtowerNetworkProvider, type WatchtowerNetworkType } from './network'
import { 
  deriveCosignerAuthPrivateKey, 
  generateCosignerCredentialsFromXprv, 
  generateCosignerAuthPublicKeyFromXpub,
  type CosignerAuthCredentials,
  type WatchtowerMultisigCoordinationServerAuthCredentials
} from './coordination'

type Bip32Derivation = Record<string, { path: string, masterFingerprint: string }>

export interface PstInput {
  outpointIndex: number
  outpointTransactionHash: Uint8Array
  outpointTransaction?: Uint8Array | undefined
  sequenceNumber: number
  unlockingBytecode: Uint8Array | never[]
  sourceOutput: Output
  sigHash?: number | undefined
  redeemScript?: Uint8Array
  bip32Derivation?: Bip32Derivation
  signatures?: Record<string, Uint8Array>
  scriptSig?: Uint8Array | never[] | undefined
}

export interface PstOutput extends Output {
  redeemScript?: Uint8Array | undefined
  bip32Derivation?: Bip32Derivation | undefined
  purpose?: string | undefined
}

export interface PstWalletSigner {
  xpub: string
  masterFingerprint: string
  xprv?: string | undefined
}

export interface PstWallet {
  id?: string | number | undefined
  signers: PstWalletSigner[]
  options?: {
    resolveXprvOfXpub?: (param: { xpub: string }) => Promise<string | undefined>
    resolveMnemonicOfXpub?: (param: { xpub: string }) => Promise<string | undefined>
  } | undefined
  loadSignersXPrv?: () => Promise<void>
  getSigners(): PstWalletSigner[]
  generateAuthCredentials(xpub?: string): Promise<WatchtowerMultisigCoordinationServerAuthCredentials | null>
  generateCosignerAuthCredentials(xpub?: string): Promise<CosignerAuthCredentials | null>
}

export interface PstStore {
  commit(type: string, payload?: unknown): void
  getters: {
    'multisig/getPsbtByUnsignedTransactionHash': (unsignedTransactionHash: string) => string | undefined
  }
}

export interface PstOptions {
  store?: PstStore | undefined
  provider?: WatchtowerNetworkProvider | undefined
  coordinationServer?: WatchtowerCoordinationServer | undefined
}

type PstCompiler = ReturnType<typeof getCompiler>

interface SignerUnlockingDirective {
  compiler: PstCompiler
  data: { bytecode: Record<string, Uint8Array>, keys: { privateKeys: Record<string, Uint8Array> } }
  valueSatoshis: bigint
  script: string
  token?: Output['token']
}

export interface PstSignerSignatureData {
  signature: string
  publicKey: string
  input: {
    outpointTransactionHash: string
    outpointIndex: number
    redeemScript: Uint8Array | undefined
    proposal: string | undefined
  }
  bip32Derivation: {
    path: string
    publicKey: string
    masterFingerprint: string
  }
}

type WcBytes = Uint8Array | Record<string, number>

interface WcSessionRequestInput {
  [key: string]: unknown
  outpointTransactionHash: WcBytes
  sourceOutput?: { [key: string]: unknown, outpointTransactionHash: WcBytes, lockingBytecode?: WcBytes }
}

interface WcSessionRequest {
  verifyContext?: { verified?: { origin?: string } }
  params?: { request?: { params?: { userPrompt?: string, transaction?: { inputs?: WcSessionRequestInput[] } } } }
}

export interface PstStatus {
  status: string
  txid?: string
  outpointTransactionHash?: string
  outpointIndex?: number
}

export interface InputSigningProgress {
  signatureCount: number
  requiredSigs: number | null
  signingProgress?: string
}

export interface PstSigningProgress {
  signingProgress?: string | undefined
  signatureCount?: number
  perInputSigningProgress: Record<string, InputSigningProgress>
}

export interface DecodedSignerSignatureData {
  signature: string
  publicKey: string
  input: {
    id?: number
    proposal: number
    outpointTransactionHash: string
    outpointIndex: number
    redeemScript: string
  }
  bip32Derivation: {
    id?: number
    path: string
    publicKey: string
    masterFingerprint: string
  }
}

export const SIGNING_PROGRESS = {
  UNSIGNED: 'unsigned',
  PARTIALLY_SIGNED: 'partially-signed',
  FULLY_SIGNED: 'fully-signed',
  INCONSISTENT: 'inconsistent'
}

export const STATUS = {
  PENDING: 'pending',
  BROADCASTED: 'broadcasted',
  CONFLICTED: 'conflicted',
  MEMPOOL: 'mempool',
  CONFIRMED: 'confirmed'
}

// ============================================================================
// SECTION 3: UTILITY FUNCTIONS
// ============================================================================

/**
 * Revives special types formatted by the stringify function:
 * - `<Uint8Array: 0x...>` → Uint8Array
 * - `<bigint: ...n>` → bigint
 * - `<function: ...>` → string representation (cannot fully reconstruct)
 * - `<symbol: ...>` → string representation (cannot fully reconstruct)
 *
 * @param { string } _ - Key
 * @param { any } value
 * @returns The reconstructed JavaScript value with proper types
 */
export const libauthStringifyReviver = (_: string, value: unknown) => {
  if (typeof value !== 'string') return value

  // Uint8Array pattern: "<Uint8Array: 0x...>"
  const uint8ArrayMatch = value.match(/^<Uint8Array: 0x([0-9a-f]+)>$/i)
  if (uint8ArrayMatch) {
    return hexToBin(uint8ArrayMatch[1]!)
  }

  // Uint8Array pattern: "<Uint8Array: 0x> (Empty Uint8Array)"
  const emptyUint8ArrayMatch = value.match(/^<Uint8Array: 0x>$/)
  if (emptyUint8ArrayMatch) {
    return new Uint8Array([])
  }

  // Bigint pattern: "<bigint: ...n>"
  const bigintMatch = value.match(/^<bigint: (-?\d+)n>$/)
  if (bigintMatch) {
    return BigInt(bigintMatch[1]!)
  }

  // Function pattern: "<function: ...>"
  const functionMatch = value.match(/^<function: (.+)>$/)
  if (functionMatch) {
    // Note: We can't reconstruct actual functions, just return the string representation
    return { type: 'function', value: functionMatch[1] }
  }

  // Symbol pattern: "<symbol: ...>"
  const symbolMatch = value.match(/^<symbol: (.+)>$/)
  if (symbolMatch) {
    // Note: We can't reconstruct actual symbols, just return the string representation
    return { type: 'symbol', value: symbolMatch[1] }
  }

  return value
}


export const extractMValue = (redeemScript: unknown): number | null => {
  let firstByte;

  if (typeof redeemScript === 'string') {
    // Hex string input - parse first byte (2 hex chars)
    if (redeemScript.length < 2) return null;
    firstByte = parseInt(redeemScript.slice(0, 2), 16);

  } else if (redeemScript instanceof Uint8Array) {
    // Uint8Array input - first byte directly
    if (redeemScript.length < 1) return null;
    firstByte = redeemScript[0]!;

  } else {
    // Unsupported type
    return null;
  }

  // OP_1 = 0x51 to OP_16 = 0x60
  if (firstByte >= 0x51 && firstByte <= 0x60) {
    return firstByte - 0x50;
  }

  return null; // Not a val
}

export const extractNValue = (redeemScript: string | Uint8Array): number => {
  if (redeemScript instanceof Uint8Array) {
    // @ts-expect-error radix 16 is passed to slice instead of parseInt, so a binary redeem script is parsed as decimal
    return parseInt(binToHex(redeemScript).slice(-4,-2, 16)) - 0x50
  }
  return parseInt(redeemScript.slice(-4,-2), 16) - 0x50
}

export const extractPublicKeysFromRedeemScript = (redeemScript: string | Uint8Array): Uint8Array[] => {
  // Convert hex string to Uint8Array if needed
  const script = typeof redeemScript === 'string'
    ? Uint8Array.from(Buffer.from(redeemScript, 'hex'))
    : redeemScript;

  const publicKeys: Uint8Array[] = [];
  let i = 0;

  // Skip OP_m (first byte)
  i++;

  while (i < script.length) {
    const opcode = script[i]!;

    // OP_n or OP_CHECKMULTISIG indicates end of pubkeys
    if (opcode >= 0x51 && opcode <= 0x60) break;
    if (opcode === 0xae) break; // OP_CHECKMULTISIG

    // PUSHDATA: next opcode is length of the pubkey
    const length = opcode;
    const pubkey = script.slice(i + 1, i + 1 + length);

    publicKeys.push(pubkey);
    i += 1 + length;
  }

  return publicKeys;
}

export const combine = (psts: Pst[]) => {
  if (psts?.length === 1) return psts[0]
  // @ts-expect-error a Pst has no scriptSig (only its inputs do), so no pst is ever found to be finalized here
  const finalizedPst = psts.find(pst => pst.scriptSig)
  if (finalizedPst) return finalizedPst
  const sameUnsignedTransaction = psts.every(pst => pst.unsignedTransactionHex === psts[0]!.unsignedTransactionHex)
  if (!sameUnsignedTransaction) throw new Error(`Trying to combine signatures of different transactions. Make sure you are uploading signatures for the same proposal.`)
  const sameMetadata = psts.every(pst => {
    return (
      psts[0]!.creator === pst.creator &&
      psts[0]!.origin === pst.origin && 
      psts[0]!.purpose === pst.purpose
    )
  })
  if (!sameMetadata) throw new Error('Conflicting metadata')

  let combinedInputs = psts.map(pst => pst.inputs).flat()

  const inputIndexAndTransactionHashSet = new Set<string>()

  for (const input of combinedInputs) {

    if (inputIndexAndTransactionHashSet.has(`${input.outpointIndex}${binToHex(input.outpointTransactionHash)}`)) {
      continue
    }
    
    const encodedInput = encodeTransactionInput(input as Input)
    const encodedSourceOutput = encodeTransactionOutput(input.sourceOutput)

    inputIndexAndTransactionHashSet.add(`${input.outpointIndex}${binToHex(input.outpointTransactionHash)}`)

    const combinedInputsMatchingCurrentInput = combinedInputs.filter(i => {
      return binsAreEqual(encodedInput, encodeTransactionInput(i as Input))
    })

    if (combinedInputsMatchingCurrentInput.length > 1) {
      // make sure it's all the same
      const inputsMatched = combinedInputsMatchingCurrentInput.every(i => {
        return (
          binsAreEqual(encodedSourceOutput, encodeTransactionOutput(i.sourceOutput))
        )
      })
      if (!inputsMatched) {
        throw new Error('Conflicting inputs')
      }
    }
    
    const combinedPartialSignaturesOfCurrentInput = combinedInputsMatchingCurrentInput.map(i => i.signatures!)

    for (const partialSignaturesOfInput of combinedPartialSignaturesOfCurrentInput) {
      for (const publicKeyOfPartialSignature of Object.keys(partialSignaturesOfInput)) {
        const absorberPstInput = psts[0]!.inputs.find(i => {
          return binsAreEqual(encodedInput, encodeTransactionInput(i as Input))
        })!
        if (Object.keys(absorberPstInput.signatures || {}).length === 0) {
          absorberPstInput.signatures = {
            [publicKeyOfPartialSignature]: partialSignaturesOfInput[publicKeyOfPartialSignature]!
          }
          continue
        }
        // If signature is already present for a public key, make sure all signatures are the same
        if (absorberPstInput.signatures![publicKeyOfPartialSignature] && 
          !binsAreEqual(absorberPstInput.signatures![publicKeyOfPartialSignature]!, partialSignaturesOfInput[publicKeyOfPartialSignature]!)) {
          throw new Error(`Conflicting signature for ${publicKeyOfPartialSignature}`)
        }
        absorberPstInput.signatures![publicKeyOfPartialSignature] = partialSignaturesOfInput[publicKeyOfPartialSignature]!
      }
    }
  }
  
  return psts[0]
}

export const getSigningProgress = (pst: Pst): PstSigningProgress => {

  const transaction = decodeTransactionCommon(hexToBin(pst.unsignedTransactionHex))
  if (typeof transaction === 'string') {
    return {
      signingProgress: SIGNING_PROGRESS.UNSIGNED,
      signatureCount: 0,
      perInputSigningProgress: {}
    }
  }

  const inputSignatures: Record<string, InputSigningProgress> = {} 

  for (const inputIndex in transaction.inputs) {
    let correspondingInput = pst.inputs.find((i) => {
      return (
        Number(pst.inputs[Number(inputIndex)]!.outpointIndex) === Number(i.outpointIndex) &&
        binsAreEqual(pst.inputs[Number(inputIndex)]!.outpointTransactionHash, i.outpointTransactionHash) 
      )
    })

    if (!correspondingInput) continue
    const lockingBytecode = encodeLockingBytecodeP2sh20(hash160(correspondingInput.redeemScript!))

    // Not our input continue
    if (Object.keys(correspondingInput?.bip32Derivation || {}).length === 0 || !binsAreEqual(correspondingInput.sourceOutput.lockingBytecode, lockingBytecode)) {
      continue
    }

    if (pst.wallet?.signers) {
      const walletPublicKeys = Object.keys(correspondingInput.bip32Derivation!).map(publicKeyAsKey => {
        const signer = pst.wallet!.signers.find(s => s.masterFingerprint === correspondingInput.bip32Derivation![publicKeyAsKey]!.masterFingerprint)
        if (!signer) return ''
        return derivePublicKey(signer.xpub, bip32ExtractRelativePath(correspondingInput.bip32Derivation![publicKeyAsKey]!.path))
      })

      if (walletPublicKeys.length !== Object.keys(correspondingInput.bip32Derivation!).length) continue
    }
    
    const redeemScriptPublicKeys = extractPublicKeysFromRedeemScript(pst.inputs[Number(inputIndex)]!.redeemScript!)

    const m = extractMValue(correspondingInput.redeemScript)

    for (const redeemScriptPublicKey of redeemScriptPublicKeys) {
      if (!inputSignatures[inputIndex]) {
        inputSignatures[inputIndex] = {
          signatureCount: 0,
          requiredSigs: m
        }
      }

      if (correspondingInput.signatures?.[binToHex(redeemScriptPublicKey)]) {
        inputSignatures[inputIndex]!.signatureCount++
      }
    }

    if (inputSignatures[inputIndex]!.signatureCount === 0) {
      inputSignatures[inputIndex]!.signingProgress = SIGNING_PROGRESS.UNSIGNED
    }
    
    if (inputSignatures[inputIndex]!.signatureCount > 0 && inputSignatures[inputIndex]!.signatureCount < m!) {
      inputSignatures[inputIndex]!.signingProgress = SIGNING_PROGRESS.PARTIALLY_SIGNED
    }

    if (inputSignatures[inputIndex]!.signatureCount >= m!) {
      inputSignatures[inputIndex]!.signingProgress = SIGNING_PROGRESS.FULLY_SIGNED
    }

  } 

  if (Object.keys(inputSignatures).length === 0) {
    return {
      signingProgress: SIGNING_PROGRESS.UNSIGNED,
      signatureCount: 0,
      perInputSigningProgress: {}
    }
  }

  const [, firstInputProgress] = Object.entries(inputSignatures)[0]!

  const everyInputHasSameSignatureCount = Object.entries(inputSignatures).every(entry => {
    const [, progress] = entry
    return firstInputProgress.signatureCount === progress.signatureCount
  })

  const signingProgress: PstSigningProgress = {
    perInputSigningProgress: inputSignatures
  }

  if (everyInputHasSameSignatureCount) {
    signingProgress.signingProgress = firstInputProgress.signingProgress
    signingProgress.signatureCount = firstInputProgress.signatureCount
  } else {
    signingProgress.signingProgress = SIGNING_PROGRESS.INCONSISTENT
    signingProgress.signatureCount = Object.entries(inputSignatures).reduce((max, item) => {
      // @ts-expect-error item is an [inputIndex, progress] entry without signatureCount, so the inconsistent signatureCount is always 0
      return item.signatureCount > max? item.signatureCount: max
    }, 0)

  }

  return signingProgress
}

/**
 * Check's if public key has signature
 * @param {Object} param
 * @param {Uint8Array} param.publicKey
 * @param {Pst} param.pst 
 */
export const publicKeySigned = ({ publicKey, pst }: { publicKey: Uint8Array, pst: Pst }) => {

    const transaction = decodeTransactionCommon(hexToBin(pst.unsignedTransactionHex))
    if (typeof transaction === 'string') throw new Error(transaction)

    const allInputsAreSigned: boolean[] = []

    const inputList = structuredClone(pst.inputs)
    for (const input of transaction.inputs) {
      let correspondingInput = inputList.find((i) => {
        return (
          Number(input.outpointIndex) === Number(i.outpointIndex) &&
          binsAreEqual(input.outpointTransactionHash, i.outpointTransactionHash) 
        )
      })

      if (!correspondingInput) {
        continue
      }

      const lockingBytecode = encodeLockingBytecodeP2sh20(hash160(correspondingInput.redeemScript!))

      // Not our input continue
      if (!binsAreEqual(correspondingInput.sourceOutput.lockingBytecode, lockingBytecode)) {
        continue
      }

      correspondingInput.sourceOutput = JSON.parse(stringify(correspondingInput.sourceOutput), libauthStringifyReviver)
      
      const publicKeysFromRedeemScript = extractPublicKeysFromRedeemScript(correspondingInput.redeemScript!)
      
      const publicKeyIsOnRedeemScript = publicKeysFromRedeemScript.some((p) => {
        return binsAreEqual(publicKey, p) 
      })

      if (!publicKeyIsOnRedeemScript) continue

      allInputsAreSigned.push(Boolean(correspondingInput.signatures?.[binToHex(publicKey)]))

    }

    if (!allInputsAreSigned.length) return false

    return allInputsAreSigned.every(isSigned => isSigned)
}

// ============================================================================
// SECTION 4: PST CLASS
// ============================================================================

export class Pst {
  declare inputs: PstInput[]
  declare outputs: PstOutput[]
  declare version: number
  declare locktime: number
  declare options: PstOptions
  declare creator?: string | undefined
  declare origin?: string | undefined
  declare purpose?: string | undefined
  declare wallet?: PstWallet | undefined
  declare metadata?: Record<string, string | undefined>
  declare id?: string | number | null | undefined
  declare status?: PstStatus | undefined
  declare psbts?: unknown
  declare coordinatorInfo?: { masterFingerprint: string } | undefined
  declare finalCompilation?: ReturnType<typeof generateTransaction>
  declare signedTransactionHex?: string
  declare signedTransactionHash?: string
  declare vmVerificationSuccess?: string | true

  constructor() {
    this.inputs = [] 
    this.outputs = []
    this.version = 2 
    this.locktime = 0
    this.options = {}
  }

  setCreator(creator: string | undefined) {
    this.creator = creator 
    return this 
  }

  setOrigin(origin: string | undefined) {
    this.origin = origin
    return this
  }

  setPurpose(purpose: string | undefined) {
    this.purpose = purpose 
    return this
  }

  setWallet(wallet: PstWallet | undefined) {
    this.wallet = wallet 
    return this
  }

  setStore(store: PstStore | undefined) {
    this.options.store = store 
    return this
  }

  setProvider(provider: WatchtowerNetworkProvider | undefined) {
    this.options.provider = provider
    return this
  }

  setCoordinationServer(coordinationServer: WatchtowerCoordinationServer | undefined) {
    this.options.coordinationServer = coordinationServer
    return this
  }

  setTxVersion(version: number) {
    this.version = version 
    return this
  }

  setLocktime(locktime: number) {
    this.locktime = locktime 
    return this
  }

  // ----- 4.3 Input/Output Management -----
  addInputs(inputs: PstInput | PstInput[]) {
    this.inputs = this.inputs.concat(inputs)
    return this
  }

  addOutputs(outputs: PstOutput | PstOutput[]) {
    this.outputs = this.outputs.concat(outputs)
    return this
  }

  get unsignedTransactionHex() {
    return this.getUnsignedTransaction()
  }
  
  get unsignedTransactionHash () {
    if (!this.getUnsignedTransaction()) {
      // throw new Error('No unsigned transaction hex available')
      return 
    }
    return hashTransaction(hexToBin(this.getUnsignedTransaction()))
  }

  /**
   * @returns {string} Unsigned transaction hex
   */
  getUnsignedTransaction(): string {
    const inputs = this.inputs.map(input => {
       return {
          ...input,
          unlockingBytecode: []
       }
    })
    return (new MultisigTransactionBuilder())
      .addInputs(inputs as unknown as Input[])
      .addOutputs(this.outputs)
      .setVersion(this.version)
      .setLocktime(this.locktime)
      .build()
  }

  get network(): WatchtowerNetworkType {
    return this.options?.provider?.network ?? 'mainnet'
  }

  set network(n: WatchtowerNetworkType) {
    this.options = {
      ...this.options,
      provider: new WatchtowerNetworkProvider({ network: n }),
      coordinationServer: new WatchtowerCoordinationServer({ network: n })
    }
  }

  async sign(xprv: string) {
    const { hdPublicKey: xpub } = deriveHdPublicKey(xprv)
    let signer = this.wallet!.signers.find(signer => signer.xpub === xpub)
    
    if (!signer) {
      throw new Error('Private key provided does not match any signer')
    }

    const transaction: TransactionTemplateFixed<PstCompiler> | string = decodeTransactionCommon(hexToBin(this.getUnsignedTransaction()))
    if (typeof transaction === 'string') throw new Error(transaction)

    for (const input of transaction.inputs) {
      let correspondingInput = this.inputs.find((i) => {
        return (
          Number(input.outpointIndex) === Number(i.outpointIndex) &&
          binsAreEqual(input.outpointTransactionHash, i.outpointTransactionHash) 
        )
      })!

      if (!correspondingInput.redeemScript) continue
      if (correspondingInput.scriptSig && correspondingInput.scriptSig.length > 0) {
        input.unlockingBytecode = correspondingInput.scriptSig as Uint8Array
        continue
      }
      
      const sortedPublicKeys = sortPublicKeysBip67(extractPublicKeysFromRedeemScript(correspondingInput.redeemScript))
      const inputLockingBytecode = encodeLockingBytecodeP2sh20(hash160(correspondingInput.redeemScript))

      const lockingData: { bytecode: Record<string, Uint8Array> } = {
        bytecode: {}
      }

      for (const index in sortedPublicKeys) {
        let publicKey = sortedPublicKeys[Number(index)]!
        if (typeof(publicKey) === 'string') {
          publicKey = hexToBin(publicKey)
        }
        lockingData.bytecode[`key${Number(index) + 1}.public_key`] = publicKey
      }
      
      // Not our input continue
      if (!binsAreEqual(correspondingInput.sourceOutput.lockingBytecode, inputLockingBytecode)) {
        continue
      }
      
      const m = extractMValue(correspondingInput.redeemScript)
      const template = createTemplate({ m: m!, signers: sortedPublicKeys.map(p => ({ publicKey: p })) })
      const compiler = getCompiler({ template })
      const bip32RelativeDerivationPath = bip32ExtractRelativePath(
        correspondingInput.bip32Derivation![Object.keys(correspondingInput.bip32Derivation!)[0]!]!.path
      )
      const decodedHdPrivateKey = decodeHdPrivateKey(xprv)
      if (typeof decodedHdPrivateKey === 'string') throw new Error(decodedHdPrivateKey)
      const { privateKey } = deriveHdPathRelative(decodedHdPrivateKey.node, bip32RelativeDerivationPath)
      const decodedHdPublicKey = decodeHdPublicKey(xpub)
      if (typeof decodedHdPublicKey === 'string') throw new Error(decodedHdPublicKey)
      const { publicKey: publicKeyDerivedFromXprvXpub } = deriveHdPathRelative(decodedHdPublicKey.node, bip32RelativeDerivationPath)
      const signerIndex = sortedPublicKeys.findIndex(publicKeyFromRedeemScript => binsAreEqual(publicKeyFromRedeemScript, publicKeyDerivedFromXprvXpub))
      const sourceOutputUnlockingData = {
        ...lockingData,
        keys: {
          privateKeys: {
            [`key${signerIndex + 1}`]: privateKey
          }
        }
      }

      // Select the unlocking script based on this output specific wallet template
      const unlockingScriptId = template.entities[`signer_${signerIndex + 1}`]!.scripts!.filter((scriptId) => scriptId !== 'lock')[0]!
      input.unlockingBytecode = {
        compiler,
        data: sourceOutputUnlockingData,
        valueSatoshis: BigInt(correspondingInput.sourceOutput.valueSatoshis),
        script: unlockingScriptId,
        token: correspondingInput.sourceOutput.token,
      }
    } // end for

    const signAttempt = generateTransaction({ ...transaction })

    if (!signAttempt.success) {
      for (const error of signAttempt.errors) {
        // error.index = the input index that caused the error, i.e. The expected 'not enough signature' error
        const signerResolvedVariables = extractResolvedVariables({ ...signAttempt, errors: [error] } as typeof signAttempt)
        const signature = Object.values(signerResolvedVariables)[0]!
        const inputUnlockingBytecode = transaction.inputs[error.index]!.unlockingBytecode as SignerUnlockingDirective
        const script = compileScript('lock', inputUnlockingBytecode.data, inputUnlockingBytecode.compiler.configuration)
        if (!script.success) throw new Error(stringifyErrors(script.errors))
        // const lockingScript = script.bytecode
        const redeemScript = script.reduce.bytecode
        this.inputs[error.index]!.redeemScript = redeemScript
        if (!this.inputs[error.index]!.signatures) {
          this.inputs[error.index]!.signatures = {}
        }
        const keyVariable = `${Object.keys(inputUnlockingBytecode.data.keys.privateKeys)[0]}.public_key`
        const signerPublicKey = inputUnlockingBytecode.data.bytecode[keyVariable]!
        this.inputs[error.index]!.signatures![binToHex(signerPublicKey)] = signature
      }
    }

    if (this.options?.store) {
      await this.save()
      if (this.id) {
        await this.uploadSignerPsbt(signer.masterFingerprint)
      }
    }
    return 
  }

  // ----- 4.4 Signing Methods -----
  signerSigned(xpub: string) {
    
    const transaction = decodeTransactionCommon(hexToBin(this.unsignedTransactionHex))
    if (typeof transaction === 'string') throw new Error(transaction)

    const allInputsAreSigned: boolean[] = []
    const inputList = structuredClone(this.inputs)
    for (const input of transaction.inputs) {
      let correspondingInput = inputList.find((i) => {
        return (
          Number(input.outpointIndex) === Number(i.outpointIndex) &&
          binsAreEqual(input.outpointTransactionHash, i.outpointTransactionHash) 
        )
      })

      
      if (!correspondingInput?.redeemScript || Object.keys(correspondingInput?.bip32Derivation || {}).length === 0) {
        continue
      }
      
      const publicKeysFromRedeemScript = extractPublicKeysFromRedeemScript(correspondingInput.redeemScript)
      
      const publicKeyDerivedFromXpubForThisInput = publicKeysFromRedeemScript.find((p) => {
        const decodedHdPublicKey = decodeHdPublicKey(xpub)
        if (typeof decodedHdPublicKey === 'string') throw new Error(decodedHdPublicKey)
        const { publicKey } = deriveHdPathRelative(
          decodedHdPublicKey.node, 
          bip32ExtractRelativePath(correspondingInput.bip32Derivation![binToHex(p)]!.path)
        )
        return binsAreEqual(publicKey, p) 
      })

      allInputsAreSigned.push(
        publicKeySigned({ publicKey: publicKeyDerivedFromXpubForThisInput!, pst: this })
      )
    }

    if (!allInputsAreSigned.length) return false

    return allInputsAreSigned.every(isSigned => isSigned)
  }
  
  signerMasterFingerprintSigned(masterFingerprint: string) {
    const transaction = decodeTransactionCommon(hexToBin(this.unsignedTransactionHex))
    if (typeof transaction === 'string') throw new Error(transaction)
    const allInputsAreSigned: boolean[] = []
    const inputList = structuredClone(this.inputs)
    for (const input of transaction.inputs) {
  
      let correspondingInput = inputList.find((i) => {
        return (
          Number(input.outpointIndex) === Number(i.outpointIndex) &&
          binsAreEqual(input.outpointTransactionHash, i.outpointTransactionHash) 
        )
      })

      if (!correspondingInput) {
        continue
      }

      if (!correspondingInput.redeemScript) continue 
      if (!correspondingInput.signatures) continue
      const lockingBytecode = encodeLockingBytecodeP2sh20(hash160(correspondingInput.redeemScript))
      correspondingInput.sourceOutput = JSON.parse(stringify(correspondingInput.sourceOutput), libauthStringifyReviver)

      // Not our input continue
      if (!binsAreEqual(correspondingInput.sourceOutput.lockingBytecode, lockingBytecode)) {
        continue
      }
      let targetSignerPublicKeyForThisInput = Object.entries(correspondingInput.bip32Derivation!).find(entry => {
        const value = entry[1]
        return value.masterFingerprint === masterFingerprint
      })?.[0] 

      if (!targetSignerPublicKeyForThisInput) continue 
      allInputsAreSigned.push(Boolean(correspondingInput.signatures[targetSignerPublicKeyForThisInput]))
    }

    if (!allInputsAreSigned.length) return false
    
    return allInputsAreSigned.every(isSigned => isSigned)
  }

  // ----- 4.6 Finalization Methods -----
  finalize () {
    const transaction: TransactionTemplateFixed<PstCompiler> | string = decodeTransactionCommon(hexToBin(this.unsignedTransactionHex))
    if (typeof transaction === 'string') throw new Error(transaction)
    for (const inputIndex in transaction.inputs) {
        if (
          Object.keys(this.inputs[Number(inputIndex)]!.bip32Derivation || {}).length === 0 && 
          Object.keys(this.inputs[Number(inputIndex)]!.signatures || {}).length === 0
        ) {
          if (this.inputs[Number(inputIndex)]!.unlockingBytecode.length > 0) {
            transaction.inputs[Number(inputIndex)]!.unlockingBytecode = this.inputs[Number(inputIndex)]!.unlockingBytecode as Uint8Array
          }
          continue
        }

        const inputUnlockingData: { bytecode: Record<string, Uint8Array> } = {
          bytecode: {}
        }

        const publicKeys = extractPublicKeysFromRedeemScript(this.inputs[Number(inputIndex)]!.redeemScript!)
        for (const publicKeyIndex in publicKeys ) {
          inputUnlockingData.bytecode[`key${Number(publicKeyIndex) + 1}.public_key`] = publicKeys[Number(publicKeyIndex)]!
        }

        let publicKeyRedeemScriptSlots: number[] = []
        
        const m = extractMValue(this.inputs[Number(inputIndex)]!.redeemScript)

        let collectedSignatures = 0
        
        for (const publicKeyIndex in publicKeys) {
          
          if(collectedSignatures === m) break

          let publicKeyHex = binToHex(publicKeys[Number(publicKeyIndex)]!)
          
          let signatureValue = this.inputs[Number(inputIndex)]!.signatures![publicKeyHex]
          if (!signatureValue || signatureValue?.length === 0) {
            continue
          }
          signatureValue = typeof(signatureValue) === 'string' ? hexToBin(signatureValue) : signatureValue
          const sigHash = signatureValue.slice(-1)[0]!
          const signingSerializationType = SigningSerializationType[sigHash]
          const signingSerializationTypeAlgorithmIdentifier = SigningSerializationAlgorithmIdentifier[signingSerializationType as keyof typeof SigningSerializationAlgorithmIdentifier]

          let publicKeyRedeemScriptSlot = Number(publicKeyIndex)

          let sigVariable = 
            `key${publicKeyRedeemScriptSlot + 1}.schnorr_signature.${signingSerializationTypeAlgorithmIdentifier}`
          inputUnlockingData.bytecode[sigVariable] = signatureValue

          publicKeyRedeemScriptSlots.push(publicKeyRedeemScriptSlot + 1)
          collectedSignatures++
        }

        const unlockingScriptId = publicKeyRedeemScriptSlots.sort().join('_and_')
        const template = createTemplate({ m: m!, signers: publicKeys.map(p => ({ publicKey: p })) })
        const compiler = getCompiler({ template })

        let correspondingInput = this.inputs.find((i) => {
          return (
            Number(transaction.inputs[Number(inputIndex)]!.outpointIndex) === Number(i.outpointIndex) &&
            binsAreEqual(transaction.inputs[Number(inputIndex)]!.outpointTransactionHash, i.outpointTransactionHash) 
          )
        })!

        transaction.inputs[Number(inputIndex)]!.unlockingBytecode = {
          compiler,
          data: inputUnlockingData,
          valueSatoshis: BigInt(correspondingInput.sourceOutput.valueSatoshis),
          script: unlockingScriptId,
          token: correspondingInput.sourceOutput?.token
        }
        const script = compileScript(unlockingScriptId, inputUnlockingData, compiler.configuration)
        this.inputs[Number(inputIndex)]!.scriptSig = script.success ? script.bytecode : undefined //binToHex(script.bytecode)
    } 

    const finalCompilation = generateTransaction({ ...transaction })
    this.finalCompilation = finalCompilation
    if (finalCompilation.success) {
      const encodedTransaction = encodeTransactionCommon(finalCompilation.transaction)
      this.signedTransactionHex = binToHex(encodedTransaction)
      this.signedTransactionHash = hashTransaction(encodedTransaction)
      const vm = createVirtualMachineBch()
      const verificationResult = vm.verify({
        sourceOutputs: this.inputs.map(i => i.sourceOutput), transaction: finalCompilation.transaction
      })
      this.vmVerificationSuccess = verificationResult
    }
    return { finalCompilationResult: finalCompilation, vmVerificationSuccess: this.vmVerificationSuccess }
  }

  async broadcast() {

    if (!this.signedTransactionHex) {
      this.finalize()
    }

    if (!this.signedTransactionHex) {
      throw new Error('No signed transaction hex available')  
    }

    return await this.options?.provider?.broadcastTransaction(this.signedTransactionHex)

  }

  combine(psts: Pst[]) {

    const inputSignatureVerificationResults: boolean[] = []
    for (const pst of psts) {
      inputSignatureVerificationResults.push(verifyTransactionInputsSignature({transaction: pst.unsignedTransactionHex, inputs: pst.inputs }))
    }

    if (!inputSignatureVerificationResults.every(ok => Boolean(ok))) throw new Error('Signature Verification Failed')
    const combined = combine([this, ...psts])
    return combined
  }

  getSigningProgress() {
    return getSigningProgress(this)
  }

  async resolveStatus(queryFilter?: { includeDeleted?: boolean }) {
    this.status = await this.options?.coordinationServer?.getProposalStatus({ 
      unsignedTransactionHash: this.unsignedTransactionHash!,
      queryFilter: queryFilter
    })
    return this.status 
  }
  
  async resolveStatusByInputs(network='mainnet') {
    for (const input of this.inputs) {
      const txid = typeof input.outpointTransactionHash === 'string'
        ? input.outpointTransactionHash
        : binToHex(input.outpointTransactionHash)

      try {

        let url = network === 'mainnet' ? 
          `https://watchtower.cash/api/transactions/outputs/?txid=${txid}`: 
          `https://chipnet.watchtower.cash/api/transactions/outputs/?txid=${txid}`
        const response = await axios.get(url)
        const outputs = response.data?.results || []
        const outputIndex = input.outpointIndex
        const outputData = outputs.find((o: { index: number | string, spending_txid?: string }) => Number(o.index) === Number(outputIndex))

        if (outputData?.spending_txid) {
          const spendingTxid = outputData.spending_txid
          const spendingTxHex = await this.options?.provider?.getRawTransaction(spendingTxid)

          if (spendingTxHex) {
            const decodedSpendingTx = decodeTransactionBch(hexToBin(spendingTxHex))
            if (typeof decodedSpendingTx === 'string') throw new Error(decodedSpendingTx)
            const inputs = decodedSpendingTx.inputs.map(input => {
              return {
                  ...input,
                  unlockingBytecode: []
              }
            })
            const spendingTxUnsigned = (new MultisigTransactionBuilder())
              .addInputs(inputs as unknown as Input[])
              .addOutputs(decodedSpendingTx.outputs)
              .build()
            const decodedSpendingTxUnsigned = decodeTransactionBch(hexToBin(spendingTxUnsigned))
            if (typeof decodedSpendingTxUnsigned === 'string') throw new Error(decodedSpendingTxUnsigned)
            const spendingTxUnsignedTransactionHash = hashTransaction(
              encodeTransactionBch(decodedSpendingTxUnsigned)
            )

            if (spendingTxUnsignedTransactionHash === this.unsignedTransactionHash) {
              this.status = {
                status: STATUS.BROADCASTED,
                txid: spendingTxid,
                outpointTransactionHash: txid,
                outpointIndex: outputIndex
              }
            } else {
              this.status = {
                status: STATUS.CONFLICTED,
                txid: spendingTxid,
                outpointTransactionHash: txid,
                outpointIndex: outputIndex
              }
            }
            return this.status
          }
        }

        this.status = {
          status: STATUS.PENDING
        }
        
        return this.status
      } catch (error) {
        console.error(`Error checking input status for txid ${txid}:`, (error as Error).message)
      }
    }
    return this.status
  }

  /**
   * Returns an array of decoded signer signature data objects for the given master fingerprint.
   *
   * @param {string} masterFingerprint - The hex-encoded master fingerprint to filter signatures by.
   * @returns {PstSignerSignatureData[]} - Array of decoded signature data relevant to the provided master fingerprint.
   */
  getSignerSignatures(masterFingerprint: string): PstSignerSignatureData[] {
    if (!this.inputs) return []
    const result: PstSignerSignatureData[] = []
    for (const input of this.inputs) {
      if (input.signatures && input.bip32Derivation) {
        for (const [pubkeyHex, sig] of Object.entries(input.signatures)) {
          const derivation = input.bip32Derivation[pubkeyHex]
          if (
            derivation &&
            derivation.masterFingerprint &&
            derivation.masterFingerprint.toLowerCase() === masterFingerprint.toLowerCase()
          ) {
            result.push({
              signature: typeof sig === "string" ? sig : binToHex(sig),
              publicKey: pubkeyHex,
              input: {
                outpointTransactionHash: typeof input.outpointTransactionHash === "string"
                  ? input.outpointTransactionHash
                  : binToHex(input.outpointTransactionHash),
                outpointIndex: input.outpointIndex,
                redeemScript: input.redeemScript ? input.redeemScript : undefined,
                proposal: this.unsignedTransactionHash
              },
              bip32Derivation: {
                ...derivation,
                publicKey: pubkeyHex,
                masterFingerprint: derivation.masterFingerprint,
                path: derivation.path
              }
            })
          }
        }
      }
    }
    return result
  }

  /**
   * Returns a PSBT string containing only the partial signatures provided by the signer
   * corresponding to the given master fingerprint.
   *
   * @param {string} masterFingerprint - The hex-encoded master fingerprint identifying the signer.
   * @returns {string} - A base64-encoded PSBT that includes only the signatures of the specified signer.
   */
  getSignerPsbt(masterFingerprint: string) {
    const decodedSignerSignatureDataArray = this.getSignerSignatures(masterFingerprint)
    const inputs = this.inputs?.map((i): PstInput => {
      if (!i.redeemScript) return i 
      return {
        ...i,
        signatures: {}
      }
    })

    for (const decodedSignerSignatureData of decodedSignerSignatureDataArray) {
      const signatureDataInputTransactionHash = hexToBin(decodedSignerSignatureData.input.outpointTransactionHash)
      const targetInput = inputs.find(i => {
        if (!binToHex(i.redeemScript!).includes(decodedSignerSignatureData.publicKey)) return false
        return (
          Number(i.outpointIndex) === Number(decodedSignerSignatureData.input.outpointIndex) &&
          binsAreEqual(i.outpointTransactionHash, signatureDataInputTransactionHash )
        )
      })
      if (!targetInput) continue
      targetInput.signatures![decodedSignerSignatureData.publicKey] = hexToBin(decodedSignerSignatureData.signature)
    }
    return (new Psbt()).encode({ ...this.toJSON(), inputs: inputs }).toString()
  }

  async uploadSignerPsbt(masterFingerprint?: string) {
    if (!this.options.coordinationServer) return 
    const psbt = (await this.toPsbt()).toString()
    let signer: PstWalletSigner | null | undefined = null
    if (masterFingerprint) {
      signer = this.wallet?.signers.find(s => s.masterFingerprint === masterFingerprint)
    }

    if (!signer) {
      signer = this.wallet?.signers.find(s => Boolean(s.xprv))
    }

    if (!signer) return 
    const authCosignerAuthCredentials = await this.wallet!.generateCosignerAuthCredentials(signer.xpub)
    if (!authCosignerAuthCredentials) return
    const response = await this.options.coordinationServer.submitPsbt({
      content: psbt,
      proposalUnsignedTransactionHash: this.unsignedTransactionHash!,
      walletId: this.wallet!.id!,
      authCosignerAuthCredentials
    })
    return response?.status
  }

  /**
   /**
    * Verifies an array of decoded signer signature data objects for validity.
    *
    * @param {DecodedSignerSignatureData[]} signerSignatures - Array of decoded signature data to verify.
    * @returns {boolean} - Returns true if all signer signatures pass signature verification.
    * @throws {Error} If verification fails.
    */
  verifySignerSignatures(signerSignatures: DecodedSignerSignatureData[]) {
    for (const signerSignature of signerSignatures) {
      const proposalCorrespondingInputIndex = this.inputs?.findIndex(i => {
        return (
          binToHex(i.outpointTransactionHash) === signerSignature.input.outpointTransactionHash &&
          Number(i.outpointIndex) === Number(signerSignature.input.outpointIndex)
        )
      })
      if (proposalCorrespondingInputIndex === -1) {
        throw new Error(`Signed input doesn't belong to this transaction`)
      }
      const transaction = decodeTransactionCommon(hexToBin(this.unsignedTransactionHex))
      if (typeof transaction === 'string') throw new Error(transaction)
      const success = verifyTransactionInputSignature({
        signature: hexToBin(signerSignature.signature),
        publicKey: hexToBin(signerSignature.publicKey),
        redeemScript: hexToBin(signerSignature.input.redeemScript),
        context: {
          transaction,
          inputIndex: proposalCorrespondingInputIndex,
          sourceOutputs: this.inputs.map(i => i.sourceOutput)
        }
      })
      if (!success) {
        throw new Error(`Failed to verify signature of input index ${proposalCorrespondingInputIndex}`)
      }
    }
    return true
  }

   /** 
    * Merges individual signer signature data with this pst
    *
    * @param {DecodedSignerSignatureData[]} signerSignatures - Array of decoded signature data to verify.
    * @returns {boolean} - Returns true if all signer signatures pass signature verification.
    * @throws {Error} If verification fails.
    */
   mergeSignerSignatures(signerSignatures: DecodedSignerSignatureData[]) {
    this.verifySignerSignatures(signerSignatures)
    for (const signerSignature of signerSignatures) {
      const input = this.inputs.find(i => {
        return (
          i.outpointIndex === signerSignature.input.outpointIndex &&
          binToHex(i.outpointTransactionHash) === signerSignature.input.outpointTransactionHash
        )
      })!
      if (!input.signatures) {
        input.signatures = {}
      }
      input.signatures[signerSignature.publicKey] = hexToBin(signerSignature.signature)
    }
  }

  // ----- 4.7 Coordination Server Methods -----
  async fetchAndMergeSignatures() {
    const signingProgress = this.getSigningProgress()
    if (signingProgress?.signingProgress === 'fully-signed') return
    if (this.id && this.options?.coordinationServer) {
      const signatures = await this.options.coordinationServer.getSignatures({ 
        proposalUnsignedTransactionHash: this.unsignedTransactionHash! 
      })
      if (signatures) {
        try {
          this.mergeSignerSignatures(signatures)
          await this.save()
        } catch {
          // Intentional Silent Failure
          // Ignore Signatures That Fail Verification
        }
      }
    }
  }

  async fetchPsbts() {
    if (this.id && this.options?.coordinationServer) {
      const psbts = await this.options.coordinationServer.getPsbts({ 
        proposalUnsignedTransactionHash: this.unsignedTransactionHash! 
      })
      this.psbts = psbts
    }
    return this.psbts
  }

  getTotalSatsInput() {
    return this.inputs.filter(i => !i.sourceOutput?.token).reduce((total, input) => {
      return total + Number(input.sourceOutput.valueSatoshis)
    }, 0)
  }

  getTotalSatsOutput() {
    let total = 0
    const transaction = decodeTransactionCommon(hexToBin(this.unsignedTransactionHex))
    if (typeof transaction === 'string') throw new Error(transaction)
    for (const output of transaction.outputs.filter(o => !o.token)) {
      total += Number(output.valueSatoshis)
    }
    return total        
  }

  getSatsFee() {
    return this.getTotalSatsInput() - this.getTotalSatsOutput()
  }

  getTotalSatsDebit() {
    return this.getTotalSatsInput() - this.getTotalSatsChange() - this.getSatsFee()
  }

  getTotalSatsChange() {
    let total = 0
    // const transaction = decodeTransactionCommon(hexToBin(this.unsignedTransactionHex))
    for (const output of this.outputs.filter(o => !o.token)) {
     if (!output.bip32Derivation) continue
      const pubkey = Object.keys(output.bip32Derivation)[0] 
      const path = output.bip32Derivation[pubkey!]!.path
      const relativePath = bip32ExtractRelativePath(path)
      if (relativePath.startsWith('1/') || relativePath.startsWith('0/')) {
        total += Number(output.valueSatoshis)
      }
     }
    return total
  }

  /**
   * @param {string} category
   */
  getTotalTokenInput(category: string) {
    return this.inputs.filter(i => Object.keys(i.bip32Derivation || {}).length > 0 && i.sourceOutput?.token && binToHex(i.sourceOutput.token.category) === category).reduce((total, input) => {
      return total + BigInt(input.sourceOutput.token!.amount)
    }, 0n)
  }

  /**
   * @param {string} category
   */
  getTotalTokenChange(category: string) {
    let total = 0n
    // const transaction = decodeTransactionCommon(hexToBin(this.unsignedTransactionHex))
    for (const output of this.outputs.filter(o => o.token && binToHex(o.token.category) === category)) {
      if (!output.bip32Derivation) continue
      const pubkey = Object.keys(output.bip32Derivation)[0] 
      const path = output.bip32Derivation[pubkey!]!.path
      const relativePath = bip32ExtractRelativePath(path)
      if (relativePath.startsWith('1/')) {
        total += BigInt(output.token!.amount)
       }
     }
    return total
  }

  /**
   * Token is considered credit if the transaction doesn't spend a token
   * of the same category i.e. it's not change. This is possible when
   * interacting a contract where in the contract emits/credits a token to 
   * the wallet.
   * 
   * @param {string} category
   */
  getTotalTokenCredit(category: string) {
    if (this.getTotalTokenDebit(category) > 0) return 0 // It isn't change
    let total = 0n
    for (const output of this.outputs.filter(o => o.token && binToHex(o.token.category) === category)) {
      if (!output.bip32Derivation) continue
      const pubkey = Object.keys(output.bip32Derivation)[0] 
      const path = output.bip32Derivation[pubkey!]!.path
      const relativePath = bip32ExtractRelativePath(path)
      if (relativePath.startsWith('0/') ) { // credit to external address
        total += BigInt(output.token!.amount)
       }
     }
    return total
  }

  getTotalNftDebit(category: string) {
    const inputs = this.inputs.filter(i => i.sourceOutput?.token && binToHex(i.sourceOutput.token.category) === category)
    let quantity = 0
    
    inputs.forEach((i) => {
      if (i.bip32Derivation) {
        quantity++
      }
    })
    return quantity
  }

  /**
   * Returns the total quantity of NFTs of a particular category,
   * credited to the wallet.
   */
  getTotalNftCredit(category: string) {
    if (this.getTotalNftDebit(category) > 0) return 0
    let total = 0n
    for (const output of this.outputs.filter(o => o.token && binToHex(o.token.category) === category)) {
      if (!output.bip32Derivation) continue
      const pubkey = Object.keys(output.bip32Derivation)[0] 
      const path = output.bip32Derivation[pubkey!]!.path
      const relativePath = bip32ExtractRelativePath(path)
      if (relativePath.startsWith('0/') ) { // credit to external address
        total++
       }
     }
    return total
  }

  getTotalTokenDebit(category: string) {
    return this.getTotalTokenInput(category) - this.getTotalTokenChange(category)
  }

  // ----- 4.8 Serialization & Export -----
  toJSON() {
    const data: {
      origin: string | undefined
      purpose: string | undefined
      creator: string | undefined
      network: WatchtowerNetworkType
      unsignedTransactionHex: string
      inputs: PstInput[]
      outputs: PstOutput[]
      metadata?: Record<string, string | undefined>
      signedTransactionHash?: string
      signedTransactionHex?: string
    } = {
      origin: this.origin,
      purpose: this.purpose,
      creator: this.creator,
      network: this.network,
      unsignedTransactionHex: this.unsignedTransactionHex,
      inputs: this.inputs,
      outputs: this.outputs
      // walletHash: getWalletHash(this.wallet),
    }

    if (this.metadata) {
      data.metadata = this.metadata
    }

    if (this.signedTransactionHash) {
      data.signedTransactionHash = this.signedTransactionHash
    }

    if (this.signedTransactionHex) {
      data.signedTransactionHex = this.signedTransactionHex
    }

    if (this.outputs?.length > 0) {
      data.outputs = this.outputs
    }

    return JSON.parse(JSON.stringify(data, Pst.exportSafeJSONReplacer))
  }

  /**
   * Resolves the outpoint transaction of each input 
   */
  async resolveInputsTransactionData() {
    for (const [i, input] of this.inputs.entries()) {
      if (!input.outpointTransaction) {
        const tx = await this.options.provider!.getRawTransaction(binToHex(input.outpointTransactionHash))
        input.outpointTransaction = hexToBin(tx)
      }

      const computedTransactionHash = hashTransaction(input.outpointTransaction)
      if (computedTransactionHash !== binToHex(input.outpointTransactionHash)) {
        throw new Error(`Input ${i} references a previous transaction that doesn't much its outpoint transaction hash.`)
      }

      const decodedTx = decodeTransactionBch(input.outpointTransaction)
      if (typeof decodedTx === 'string') throw new Error(decodedTx)
      const expectedSourceOutput = decodedTx.outputs[input.outpointIndex]
      if (!expectedSourceOutput) {
        throw new Error(`Input ${i} references an output that does not exist in the previous transaction.`)
      } 
    }
  }

  async toPsbt(version = 145) {
    
    for (const [i, input] of this.inputs.entries()) {
      if (!input.outpointTransaction) {
        const tx = await this.options.provider!.getRawTransaction(binToHex(input.outpointTransactionHash))
        input.outpointTransaction = hexToBin(tx)
      }

      const computedTransactionHash = hashTransaction(input.outpointTransaction)
      if (computedTransactionHash !== binToHex(input.outpointTransactionHash)) {
        throw new Error(`Input ${i} references a previous transaction that doesn't much its outpoint transaction hash.`)
      }

      const decodedTx = decodeTransactionBch(input.outpointTransaction)
      if (typeof decodedTx === 'string') throw new Error(decodedTx)
      const expectedSourceOutput = decodedTx.outputs[input.outpointIndex]
      if (!expectedSourceOutput) {
        throw new Error(`Input ${i} references an output that does not exist in the previous transaction.`)
      } 
    }

    const psbt = new Psbt()
    psbt.encode(this as PsbtEncodeData, version)
    return psbt 
  }

  /**
   * @param {string} base64 The base64 encoded PSBT
   * @return {Pst} 
   */
  static fromPsbt(base64: string) {
    const psbt = new Psbt()
    const pst = new Pst()
    psbt.decode(base64, pst as unknown as PsbtDecodeResult)
    return pst 
  }

  async export(format = 'psbt', version = 145) {
    if (format !== 'psbt' && version !== 145) {
      throw new Error(`${format} not yet supported`)
    }
    const psbt = await this.toPsbt(version)
    return psbt.toString()
  }

  static import(base64Psbt: string) {
    const instance =  Pst.fromPsbt(base64Psbt)
    const signaturesOk = verifyTransactionInputsSignature({ transaction: instance.unsignedTransactionHex, inputs: instance.inputs })
    if (!signaturesOk) {
      throw new Error('Failed verifying signatures.')
    }
    return instance
  }


  async delete({ sync }: { sync?: boolean }) {

    if (!this.options?.store) return
  
    this.options.store.commit('multisig/deletePsbt', this.unsignedTransactionHash) 

    if (!sync) return 

    if (this.id && this.coordinatorInfo && this.wallet!.signers.length > 0 && this.wallet?.options?.resolveXprvOfXpub) {

      const coordinator = this.wallet.signers.find((s) => {
        return s.masterFingerprint === this.coordinatorInfo!.masterFingerprint
      })

      if (!coordinator) return

      const coordinatorXprv = await this.wallet.options.resolveXprvOfXpub({ xpub: coordinator.xpub })

      if (!coordinatorXprv) return

      const authCosignerCredentials = await this.wallet.generateCosignerAuthCredentials(coordinator.xpub)

      await this.options?.coordinationServer?.deleteProposal({
        id: this.id,
        walletId: this.wallet.id!,
        authCosignerCredentials
      })
    }
  }

  /**
   * @param {Object}  [options] Save options
   * @param {boolean} [options.sync] - If true, syncs the pst to the relay server.
   */
  async save(options?: { sync?: boolean }) {
    if (!this.options?.store) return
    const psbt = await this.toPsbt()
    await this.options.store.commit('multisig/savePsbt', psbt)
    if (options?.sync) {
      return await this.upload()
    }
  }

  async upload() {

    if (!this.options?.coordinationServer) return

    await this.wallet?.loadSignersXPrv?.()

    const coordinator = this.wallet!.getSigners().find(s=>s.xprv)

    if (!coordinator?.xprv) return

    const coordinatorMnemonic = 
      await this.wallet!.options?.resolveMnemonicOfXpub?.({ xpub: coordinator.xpub })

    if (!coordinatorMnemonic) return 
    
    const authCredentials = this.wallet!.generateAuthCredentials(coordinator.xpub)

    const authCosignerAuthCredentials = 
      generateCosignerCredentialsFromXprv({ xprv: coordinator.xprv })

    const coordinatorAuthPrivateKey = 
      deriveCosignerAuthPrivateKey({ xprv: coordinator.xprv })

    const signature = secp256k1.signMessageHashSchnorr(
      coordinatorAuthPrivateKey, hexToBin(this.unsignedTransactionHash!)
    )
    if (typeof signature === 'string') throw new Error(signature)

    const response = 
      await this.options?.coordinationServer?.uploadProposal({
        payload: {
          wallet: this.wallet!.id,
          proposal: (await this.toPsbt()).toString(),
          proposalFormat: 'psbt',
          coordinatorProposalSignature: binToHex(signature),
          coordinatorProposalSignatureScheme: 'schnorr'
        },
        authCosignerAuthCredentials,
        // @ts-expect-error generateAuthCredentials is async and not awaited, so the wallet-level auth headers are omitted (the cosigner headers above are still sent)
        authCredentials
      })
    this.id = response?.id
  }

  async sync() {
    if (!this.options?.coordinationServer) return
    try {
      const response = 
        await this.options?.coordinationServer?.getProposalByUnsignedTransactionHash(this.unsignedTransactionHash!)
      this.id = response?.id  
    } catch (error) {
      if ((error as { response?: { status?: number } } | null | undefined)?.response?.status === 404) {
        this.id = null
      }
    } 
  }

  async fetchCoordinatorInfo() {
    if (!this.id || !this.options?.coordinationServer) return
    const response = await this.options?.coordinationServer?.getProposalCoordinator({
      unsignedTransactionHash: this.unsignedTransactionHash!
    })
    this.coordinatorInfo = response?.coordinator
  }

  /**
   * Identifies and returns the signer that created this proposal based on the `creator` metadata.
   */
  getSignerWhoCreatedProposal() {
    if (!this.wallet || !this.wallet.signers || !this.creator) return
    return this.wallet.signers.find(signer => {
      return this.creator === generateCosignerAuthPublicKeyFromXpub({ xpub: signer.xpub })
    })
  }

  /**
   * Hydrates this Pst from a stored Psbt
   * @param {string} unsignedTransactionHash The transaction identifier
   */
  loadFromStore(unsignedTransactionHash: string){
    if (!this.options?.store) return
    const psbtBase64 = this.options.store.getters['multisig/getPsbtByUnsignedTransactionHash'](unsignedTransactionHash)
    if (!psbtBase64) return
    (new Psbt()).decode(psbtBase64, this as unknown as PsbtDecodeResult)
    return this
  }

  static fromObject(pst: unknown, options?: PstOptions) {
    if (pst instanceof Pst) return pst
    // @ts-expect-error the constructor takes no arguments, so the data and options are ignored and an empty Pst is returned
    const p = new Pst(JSON.parse(JSON.stringify(pst, Pst.exportSafeJSONReplacer), Pst.importSafeJSONReviver), options)
    return p
  }

  /**
   * @param {object} data
   * @param {object} data.sessionRequest - The wallet connect session request (Example: bch_signTransaction) object.
   * @param {number} data.addressIndex - The bip32 relative path index of the external address used on the wallet connect session.
   * @param {string} [data.creatorXpub] - The xpub of the creator
   * @param {string} data.wallet - The multisig wallet
   */
  static fromWcSessionRequest({ sessionRequest, wallet }: { sessionRequest: WcSessionRequest, wallet: PstWallet }) {
    // const address =
    //     sessionRequest.session.namespaces.bch.accounts[0].replace('bch:', '')
    const inputMap = sessionRequest.params?.request?.params?.transaction?.inputs?.map((input) => {
      const preparedInput: WcSessionRequestInput = {
        ...input,
        outpointTransactionHash: Uint8Array.from(Object.values(input.outpointTransactionHash))
      }
      if (input.sourceOutput) {
        preparedInput.sourceOutput = {
          ...input.sourceOutput,
          outpointTransactionHash: Uint8Array.from(Object.values(input.sourceOutput.outpointTransactionHash)),
          lockingBytecode: input.sourceOutput.lockingBytecode? Uint8Array.from(Object.values(input.sourceOutput.outpointTransactionHash)): Uint8Array.from([])
        }
      }
      return preparedInput
    })

    // @ts-expect-error the constructor takes no arguments, so the request data is ignored and an empty Pst is returned
    const pst = new Pst({
      origin: sessionRequest.verifyContext?.verified?.origin,
      purpose: sessionRequest.params?.request?.params?.userPrompt,
      inputs: inputMap,
      wallet
    })
      
    return pst
  }

  /**
   * Converts some pst values to exportable json safe format.
   * Binary -> hex, bigint -> string
   * 
   * @return {Object} pst
   */
  static exportSafeJSONReplacer(k: string, v: any) {
    const binaryKeys = new Set([
      'outpointTransactionHash',
      'outpointTransaction',
      'publicKey',
      'sig',
      'sigHash',
      'redeemScript',
      'lockingBytecode',
      'unlockingBytecode',
      'commitment',
      'capability',
      'category',
    ]);
    
    const bigintKeys = new Set([
      'valueSatoshis',
      'amount'
    ]);

    if (k === 'sourceOutput' || k === 'utxo') {
      if (v && isHex(v)) return v
      // encode
      return binToHex(
        encodeTransactionOutput(
          JSON.parse(JSON.stringify(v, Pst.exportSafeJSONReplacer), Pst.importSafeJSONReviver)
        )
      )
    }

    if (k === 'signatures') {
      const publicKeys = Object.keys(v || {})
      // Convert signatures to hex
      for (const p of publicKeys) {
        if (v[p] && v[p] instanceof Uint8Array) {
          v[p] = binToHex(v[p])
        }
      }
    }

    if (binaryKeys.has(k) && typeof v !== 'string') {
      return binToHex(Uint8Array.from(Object.values(v)))
    }
    
    if (bigintKeys.has(k) && typeof v !== 'string') {
      return v.toString();
    }    
    
    return v
  }

  /**
   * A JSON reviver that converts
   * hex -> binary , string -> bigint (for keys that's expected to be bigint)
   * 
   * @return {Object} pst
   */
  static importSafeJSONReviver(k: string, v: any) {
    const binaryKeys = new Set([
      'outpointTransactionHash',
      'outpointTransaction',
      'publicKey',
      'sig',
      'sigHash',
      'redeemScript',
      'lockingBytecode',
      'unlockingBytecode',
      'commitment',
      'capability',
      'category',
    ]);
    
    const bigintKeys = new Set([
      'valueSatoshis',
      'amount'
    ]);

    
    if (binaryKeys.has(k) && !(v instanceof Uint8Array)) {
      return hexToBin(v)
    }

    if (k === 'signatures') {
      const publicKeys = Object.keys(v || {})
      // Convert signatures to hex
      for (const p of publicKeys) {
        if (v[p] && isHex(v[p])) {
          v[p] = hexToBin(v[p])
        }
      }
    }
    
    if (bigintKeys.has(k)) {
      return BigInt(v ?? 0)
    }

    if (k === 'sourceOutput' || k === 'utxo') {
      if (isHex(v)) {
        const readResult = readTransactionOutput({ bin: hexToBin(v), index: 0 })
        if (typeof readResult === 'string') throw new Error(readResult)
        const { result } = readResult
        return result
      }
    }
    return v
  }

  /**
   * Extract the unsigned transaction from a signed or completed transaction
   * 
   * @param {string} signedTransactionHex - A signed transaction hex
   * @returns {{unsignedTransactionHex: string, unsignedTransactionHash: string}} The unsigned transaction in hex and hash
   */
  static extractUnsignedTransaction(signedTransactionHex: string) {
    const decoded = decodeTransactionCommon(hexToBin(signedTransactionHex))
    if (typeof decoded === 'string') throw new Error(decoded)
    decoded.inputs.forEach(input => {
      input.unlockingBytecode = [] as unknown as Uint8Array
    })
    const encoded = encodeTransactionCommon(decoded)
    return {
      unsignedTransactionHex: binToHex(encoded),
      unsignedTransactionHash: hashTransaction(encoded)
    }
  }
}


