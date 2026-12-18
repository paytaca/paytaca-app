// import { WalletConnectionManager } from '@wizardconnect/wallet'
import { mnemonicToSeedSync } from 'bip39'
import { toUint8Array, toBigInt } from '@wizardconnect/core'
import {
  deriveHdPrivateNodeFromSeed,
  deriveHdPrivateNodeChild,
  deriveHdPath,
  deriveHdPublicNode,
  encodeHdPublicKey,
  secp256k1,
  hmacSha256,
  hexToBin,
  assertSuccess,
  decodeTransaction,
} from 'bitauth-libauth-v3'
import type { HdPrivateNodeValid, Output } from 'bitauth-libauth-v3'
import type { WalletAdapter, WalletConnectionManager as WalletConnectionManagerClass } from '@wizardconnect/wallet'
import { getMnemonic } from 'src/wallet/index'
import { signBchTransaction } from 'src/wallet/bch-sign'

export interface WizardConnectHdNodes {
  hdMaster: HdPrivateNodeValid
  hdMain: HdPrivateNodeValid
  hdChange: HdPrivateNodeValid
  hdDefi: HdPrivateNodeValid
  derivation: string
}

type WireBytes = string | Uint8Array

interface WireNft {
  capability?: 'none' | 'mutable' | 'minting'
  commitment?: WireBytes
}

interface WireToken {
  category: WireBytes
  amount: string | number | bigint
  nft?: WireNft | null
}

interface WireContract {
  abiFunction?: { name?: unknown, inputs?: Array<{ type?: string } | null | undefined> } | null
  redeemScript?: WireBytes
  artifact?: { contractName?: string } | null
}

interface WireSourceOutput {
  outpointTransactionHash: WireBytes
  outpointIndex: number
  sequenceNumber: number
  valueSatoshis: string | number | bigint
  lockingBytecode: WireBytes
  unlockingBytecode?: WireBytes
  token?: WireToken | null
  contract?: WireContract | null
}

export interface WizardConnectSignRequest {
  transaction: {
    transaction: string
    sourceOutputs: WireSourceOutput[]
  }
  inputPaths?: [number, string, number][] | null
}

const seedCache = new Map<string, Uint8Array>()
const relayKeyCache = new Map<string, Uint8Array>()

const PATH_NAME_TO_CHILD: Record<string, number> = { receive: 0, change: 1, defi: 7 }

let _manager: WalletConnectionManagerClass | null = null
let _hdNodes: WizardConnectHdNodes | null = null
let _walletIndex = 0
let _isChipnet = false
let _walletHash: string | null = null

function getPrefix() {
  return _isChipnet ? 'bchtest' : 'bitcoincash'
}

export async function ensureHdNodes(): Promise<WizardConnectHdNodes> {
  if (_hdNodes) return _hdNodes

  const mnemonic = await getMnemonic(_walletIndex).catch(() => null)
  if (!mnemonic) throw new Error('No mnemonic available')

  const seedKey = mnemonic
  if (!seedCache.has(seedKey)) {
    seedCache.set(seedKey, new Uint8Array(mnemonicToSeedSync(mnemonic)))
  }
  const seed = seedCache.get(seedKey)

  const derivation = "m/44'/145'/0'"
  const hdMaster = deriveHdPrivateNodeFromSeed(seed!)
  const hdMain = deriveHdPath(hdMaster, `${derivation}/0`)
  const hdChange = deriveHdPath(hdMaster, `${derivation}/1`)
  const hdDefi = deriveHdPath(hdMaster, `${derivation}/7`)

  _hdNodes = { hdMaster, hdMain, hdChange, hdDefi, derivation }
  return _hdNodes
}

function getHdChainForIndex(nodes: WizardConnectHdNodes, childIndex: number) {
  if (childIndex === 1) return nodes.hdChange
  if (childIndex === 7) return nodes.hdDefi
  return nodes.hdMain
}

function createAdapter(nodes: WizardConnectHdNodes): WalletAdapter {
  return {
    walletName: 'Paytaca',
    walletIcon: 'https://www.paytaca.com/favicon.png',

    getRelayPrivateKey(uri) {
      const cacheKey = uri
      if (!relayKeyCache.has(cacheKey)) {
        const hdRelay = deriveHdPath(nodes.hdMaster, `${nodes.derivation}/8`)
        const relaySecret = deriveHdPrivateNodeChild(hdRelay, 0).privateKey
        const uriBytes = new TextEncoder().encode(uri)
        relayKeyCache.set(cacheKey, hmacSha256(relaySecret, uriBytes))
      }
      return relayKeyCache.get(cacheKey)!
    },

    getPublicKey(path, index) {
      const hdChain = getHdChainForIndex(nodes, Number(path))
      const child = deriveHdPrivateNodeChild(hdChain, Number(index))
      const pubKey = secp256k1.derivePublicKeyCompressed(child.privateKey)
      if (typeof pubKey === 'string') throw new Error(pubKey)
      return pubKey
    },

    getXpub(path) {
      const hdChain = getHdChainForIndex(nodes, Number(path))
      const hdPublic = deriveHdPublicNode(hdChain)
      const network = _isChipnet ? 'testnet' : 'mainnet'
      const result = encodeHdPublicKey({ node: hdPublic, network })
      if (typeof result === 'string') throw new Error(result)
      return result.hdPublicKey
    },

    async signTransaction() {
      throw new Error('signTransaction should not be called directly - use signRequest()')
    }
  }
}

/** @type {typeof import('@wizardconnect/wallet').WalletConnectionManager} */
let WalletConnectionManager: typeof WalletConnectionManagerClass | undefined;
/**
 * @returns {Promise<import('@wizardconnect/wallet').WalletConnectionManager>}
 */
export async function getManager(): Promise<WalletConnectionManagerClass> {
  if (_manager) return _manager

  // Lazy load WalletConnectionManager since it's not supported in ios 16.3 and older
  // This will allow the most of the app to be usable for ios 16.3 and older
  if (!WalletConnectionManager) {
    const _wizardConnectModule = await import('@wizardconnect/wallet')
    WalletConnectionManager = _wizardConnectModule.WalletConnectionManager
  }
  const nodes = await ensureHdNodes()
  const adapter = createAdapter(nodes)
  _manager = new WalletConnectionManager(adapter)
  return _manager
}

export function setWalletConfig(walletIndex: number, isChipnet: boolean, walletHash: string | null = null) {
  const walletChanged = _walletHash !== null && _walletHash !== walletHash && walletHash !== null
  
  _walletIndex = walletIndex
  _isChipnet = isChipnet
  
  if (walletHash) {
    _walletHash = walletHash
  }
  
  // If wallet changed and manager exists, clear it so it will be reinitialized
  if (walletChanged && _manager) {
    _manager.disconnectAll()
    _manager = null
    _hdNodes = null
    seedCache.clear()
    relayKeyCache.clear()
  }
}

export function getWalletHash() {
  return _walletHash
}

export function reset() {
  if (_manager) {
    _manager.disconnectAll()
  }
  _walletHash = null;
  _manager = null
  _hdNodes = null
  // Clear unbounded module caches so they don't grow across wallet lifetimes
  // or leak cached seeds between wallet switches.
  seedCache.clear()
  relayKeyCache.clear()
}

export async function connect(uri: string) {
  const manager = await getManager()
  return manager.connect(uri)
}

export function disconnect(connectionId: string) {
  if (!_manager) return
  _manager.disconnect(connectionId)
}

export function disconnectAll() {
  if (_manager) {
    _manager.disconnectAll()
  }
  _manager = null
  _hdNodes = null
  seedCache.clear()
  relayKeyCache.clear()
}

export async function sendSignResponse(connectionId: string, sequence: number, signedTxHex: string) {
  const manager = await getManager()
  await manager.sendSignResponse(connectionId, sequence, signedTxHex)
}

export async function sendSignError(connectionId: string, sequence: number, errorMessage: string) {
  const manager = await getManager()
  await manager.sendSignError(connectionId, sequence, errorMessage)
}

/**
 * Hydrate a source output from the wire per the hdwalletv1 spec.
 *
 * Uint8Array fields may arrive as plain hex strings (emitted by the reference
 * sourceOutputToRelay serializer) or as extended JSON (`<Uint8Array: 0x...>`).
 * BigInts arrive as extended JSON (`<bigint: Xn>`). The toUint8Array
 * helper from @wizardconnect/core handles Uint8Array deserialization.
 * BigInt values are parsed using toBigInt from @wizardconnect/core.
 *
 * Zero-length placeholder unlockingBytecode is dropped — downstream compiler
 * logic treats an absent property as a placeholder.
 */
function hydrateSourceOutput(so: WireSourceOutput) {
  const hasUnlocking =
    so.unlockingBytecode !== undefined &&
    so.unlockingBytecode !== '' &&
    so.unlockingBytecode?.length !== 0
  return {
    outpointTransactionHash: toUint8Array(so.outpointTransactionHash),
    outpointIndex: so.outpointIndex,
    sequenceNumber: so.sequenceNumber,
    valueSatoshis: toBigInt(so.valueSatoshis),
    lockingBytecode: toUint8Array(so.lockingBytecode),
    ...(hasUnlocking && { unlockingBytecode: toUint8Array(so.unlockingBytecode!) }),
    ...(so.token && { token: hydrateToken(so.token) }),
    ...(so.contract && { contract: hydrateContract(so.contract)! }),
  }
}

function hydrateToken(token: WireToken) {
  return {
    category: toUint8Array(token.category),
    amount: toBigInt(token.amount),
    ...(token.nft && { nft: hydrateNft(token.nft) as NonNullable<NonNullable<Output['token']>['nft']> }),
  }
}

function hydrateNft(nft: WireNft) {
  return {
    ...(nft.capability !== undefined && { capability: nft.capability }),
    ...(nft.commitment !== undefined && { commitment: toUint8Array(nft.commitment) }),
  }
}

/**
 * Hydrate a raw contract field from a sign request source output.
 *
 * Part of WcSignTransactionRequest (@bch-wc2/interfaces), carried inside the
 * WizardConnect sign_transaction_request message.
 * Protocol: https://gitlab.com/riftenlabs/lib/wizardconnect/-/blob/master/docs/protocol.md
 *
 * Present on source outputs that are contract UTXOs (e.g. a Cauldron pool) rather
 * than plain P2PKH outputs. The libauth transaction compiler needs all three fields
 * to reconstruct and sign contract input, a partial or invalid object throws.
 * Returns undefined when absent so callers can spread the result conditionally.
 *
 * abiFunction: { name: string, inputs: AbiInput[] } is passed through as-is.
 * redeemScript: hex string or Uint8Array (extended JSON `<Uint8Array: 0x...>` also accepted).
 * artifact: plain object is passed through as-is.
 */
function hydrateContract(contract: WireContract | null | undefined) {
  if (!contract) return undefined
  if (typeof contract !== 'object' || Array.isArray(contract)) {
    throw new Error(`hydrateContract: expected plain object, got ${Array.isArray(contract) ? 'array' : typeof contract}`)
  }

  const { abiFunction, redeemScript, artifact } = contract

  if (typeof abiFunction !== 'object' || Array.isArray(abiFunction) || abiFunction === null || typeof abiFunction.name !== 'string' || !abiFunction.name.trim()) {
    throw new Error(`hydrateContract: abiFunction must be an object with a non-empty name string`)
  }
  if ((typeof redeemScript !== 'string' && !(redeemScript instanceof Uint8Array)) || redeemScript.length === 0) {
    throw new Error(`hydrateContract: redeemScript must be a non-empty string or Uint8Array, got ${
      typeof redeemScript === 'string' || redeemScript instanceof Uint8Array ? 'empty' : typeof redeemScript
    }`)
  }
  if (typeof artifact !== 'object' || Array.isArray(artifact) || artifact === null) {
    throw new Error(`hydrateContract: artifact must be a plain object`)
  }

  return { abiFunction, redeemScript: toUint8Array(redeemScript), artifact }
}

/**
 * Sign a transaction request from a dApp.
 * Uses inputPaths from the request to derive exactly the keys needed for each input.
 */
export async function signRequest(request: WizardConnectSignRequest) {
  const nodes = await ensureHdNodes()
  const txHex = request.transaction.transaction
  const transaction = decodeTransaction(hexToBin(txHex))
  if (typeof transaction === 'string') throw new Error('Failed to decode transaction: ' + transaction)

  const sourceOutputs = request.transaction.sourceOutputs.map(hydrateSourceOutput)

  const prefix = getPrefix()

  if (!request.inputPaths || !Array.isArray(request.inputPaths)) {
    throw new Error('Sign request missing inputPaths')
  }

  // Derive keys directly from inputPaths — no address scanning needed
  const inputKeyMap = new Map<number, { privateKey: Uint8Array, publicKey: Uint8Array }>()
  for (const [inputIndex, pathName, addressIndex] of request.inputPaths) {
    const childIndex = PATH_NAME_TO_CHILD[pathName]
    if (childIndex === undefined) {
      throw new Error(`Unknown path name: ${pathName}`)
    }
    const hdChain = getHdChainForIndex(nodes, childIndex)
    const child = deriveHdPrivateNodeChild(hdChain, addressIndex)
    const pubKey = assertSuccess(secp256k1.derivePublicKeyCompressed(child.privateKey))
    inputKeyMap.set(inputIndex, { privateKey: child.privateKey, publicKey: pubKey })
  }

  function resolveKey(_lockingBytecode: Uint8Array, inputIndex: number) {
    return inputKeyMap.get(inputIndex) || null
  }

  const { signedTransaction } = signBchTransaction({
    transaction,
    sourceOutputs,
    resolveKey,
    prefix,
  })
  return signedTransaction
}
