/**
 * ============================================================================
 * READ-ONLY WALLET - Single-sig watch-only wallet (XPub)
 * ============================================================================
 *
 * A ReadOnlyWallet watches a single extended public key (xpub) so the owner
 * can build unsigned transactions (PSBTs) and track balances/history without
 * ever holding the private key material.
 *
 * Design notes:
 *  - It mirrors the MultisigWallet surface (address/utxo/balance/history/
 *    subscribe/proposal) but is single-sig (one signer, m = 1).
 *  - All key derivation and scripting uses @bitauth/libauth (bitauth-libauth-v3).
 *    No @psf/bch-js dependency.
 *  - Transactions are BUILD-ONLY: createProposal() returns an unsigned PSBT
 *    (base64) encoded with src/lib/multisig/psbt.js. Nothing is signed or
 *    broadcast from here.
 *  - Storage differs from mnemonic wallets: only { name, xpub, networks,
 *    settings } is persisted (see toJSON/export/import).
 */

import Big from 'big.js'
import {
  decodeHdPublicKey,
  encodeHdPublicKey,
  deriveHdPathRelative,
  binToHex,
  hexToBin,
  utf8ToBin,
  cashAddressToLockingBytecode,
  sha256,
  encodeTransactionCommon,
  encodeTransactionOutput,
  getMinimumFee,
  getDustThreshold,
  hashTransaction,
  binToBase64,
  CashAddressNetworkPrefix,
} from 'bitauth-libauth-v3'
import Watchtower from 'watchtower-cash-js'
import { ElectrumNetworkProvider } from 'cashscript'
import { pubkeyToAddress } from 'src/utils/crypto'
import { Psbt, PsbtInput, PsbtOutput, ProprietaryFields } from 'src/lib/multisig/psbt'
import {
  selectUtxos,
  commonUtxoToLibauthInput,
  commonUtxoToLibauthOutput,
  watchtowerWalletHashUtxoToCommonUtxo
} from 'src/lib/multisig/utxo'

export const BCH_DERIVATION_PATH = "m/44'/145'/0'"

/**
 * Number of consecutive unused addresses used when discovering a read-only
 * wallet's initial address range.
 */
export const READONLY_WALLET_GAP_LIMIT = 20

/**
 * Maximum number of address indices checked by the read-only gap-limit scan.
 * The mnemonic wallet uses 2000; read-only keeps a smaller cap because every
 * discovered address set is also subscribed through the v2 endpoint.
 */
export const READONLY_WALLET_MAX_SCAN_LIMIT = 500

/**
 * Placeholder master fingerprint for an xpub whose true master fingerprint is
 * unknown. A fingerprint cannot be derived from an xpub, so PSBT BIP-32
 * derivation fields use this "unknown" value instead of a plausible-looking
 * synthetic one that signers could mistake for a real wallet identifier.
 */
export const UNKNOWN_MASTER_FINGERPRINT = '00000000'

export const ReadOnlyNetwork = Object.freeze({
  mainnet: 'mainnet',
  chipnet: 'chipnet'
})

const projectId = {
  mainnet: process.env.WATCHTOWER_PROJECT_ID,
  chipnet: process.env.WATCHTOWER_CHIP_PROJECT_ID
}

const DEFAULT_SEQUENCE = 0xfffffffe
const FEE_RATE_SAT_PER_KB = 1500n
// Fungible-token outputs carry the dust floor computed with this relay fee, so
// the buffer scales with the output instead of a fixed constant.
const TOKEN_DUST_RELAY_FEE_SAT_PER_KB = 1200n
// Time to wait for watchtower's raw tx endpoint before falling back to electrum.
const RAW_TX_TIMEOUT = 15000

/**
 * Derive the raw public key at a relative BIP32 path (e.g. '0/3').
 * @param {string} xpub
 * @param {string} relativePath
 * @returns {import('bitauth-libauth-v3').HdPublicKey} Uint8Array public key
 */
export function derivePublicKeyFromXpub (xpub, relativePath) {
  const decoded = decodeHdPublicKey(xpub)
  if (typeof decoded === 'string') throw new Error(decoded)
  const childNode = deriveHdPathRelative(decoded.node, relativePath)
  return childNode.publicKey
}

/**
 * Validate an xpub string.
 * @param {string} xpub
 * @returns {boolean}
 */
export function isValidXpub (xpub) {
  if (typeof xpub !== 'string' || !xpub) return false
  const decoded = decodeHdPublicKey(xpub)
  return typeof decoded !== 'string' && Boolean(decoded?.node?.publicKey)
}

/**
 * The network a BIP32 extended public key targets ('mainnet' for xpub,
 * 'testnet' for tpub), or null if the string is not a valid xpub.
 * @param {string} xpub
 * @returns {'mainnet'|'testnet'|null}
 */
export function getXpubNetwork (xpub) {
  if (typeof xpub !== 'string' || !xpub) return null
  const decoded = decodeHdPublicKey(xpub)
  return typeof decoded === 'string' ? null : decoded.network
}

/**
 * Map an address-path relative index to the BCH BIP44 account path.
 * Example: '0/3' -> "m/44'/145'/0'/0/3"
 * @param {string} relativePath
 * @param {string} [derivationPath="m/44'/145'/0'"]
 * @returns {string}
 */
export function toFullDerivationPath (relativePath, derivationPath = BCH_DERIVATION_PATH) {
  return `${derivationPath}/${String(relativePath).replace(/^\//, '')}`
}

export default class ReadOnlyWallet {
  /**
   * @param {Object} config
   * @param {string} [config.id]
   * @param {string} [config.name]
   * @param {string} config.xpub - The extended public key
   * @param {string} [config.derivationPath="m/44'/145'/0'"]
   * @param {Object} [config.networks] - { mainnet, chipnet } address index state
   * @param {Object} [config.settings]
   * @param {Object} options
   * @param {'mainnet'|'chipnet'} [options.network='mainnet'] - Active network
   */
  constructor (config = {}, options = {}) {
    this.id = config?.id
    this.name = config?.name
    this.xpub = config?.xpub
    this.masterFingerprint = config?.masterFingerprint
    this.derivationPath = config?.derivationPath || BCH_DERIVATION_PATH
    this.networks = config?.networks || {
      mainnet: {},
      chipnet: {}
    }
    this.settings = config?.settings || {}
    this.options = options || {}
    this._xpubNode = null
    this._walletHashes = { ...(config?.walletHashes || {}) }
    this._wallets = {}
    this._bootstrapPromises = {}
  }

  get network () {
    return this.options?.network || ReadOnlyNetwork.mainnet
  }

  set network (value) {
    this.options = this.options || {}
    this.options.network = value
  }

  get cashAddressNetworkPrefix () {
    return this.network === ReadOnlyNetwork.chipnet
      ? CashAddressNetworkPrefix.testnet
      : CashAddressNetworkPrefix.mainnet
  }

  get isChipnet () {
    return this.network === ReadOnlyNetwork.chipnet
  }

  /**
   * Watchtower client for the currently active network.
   */
  get watchtower () {
    return this.watchtowerFor(this.network)
  }

  watchtowerFor (network = this.network) {
    if (!this._wallets[network]) {
      this._wallets[network] = new Watchtower(network === ReadOnlyNetwork.chipnet)
    }
    return this._wallets[network]
  }

  getXPubNode () {
    if (!this._xpubNode) {
      const decoded = decodeHdPublicKey(this.xpub)
      if (typeof decoded === 'string') throw new Error(`Invalid xpub: ${decoded}`)
      this._xpubNode = decoded.node
    }
    return this._xpubNode
  }

  /**
   * Stable watchtower wallet hash: SHA256 of the account xpub's 33-byte
   * compressed public key. This is the identity the v2 subscription proof
   * verifies.
   * @returns {string}
   */
  getWalletHash () {
    return this.walletHashFor(this.network)
  }

  /**
   * Wallet hash for a specific network.
   * @param {'mainnet'|'chipnet'} network
   * @returns {string}
   */
  walletHashFor (network) {
    if (!this._walletHashes[network]) {
      this._walletHashes[network] = this.xpubWalletHashFor()
    }
    return this._walletHashes[network]
  }

  /**
   * The wallet hash required by the v2 xpub subscription proof.
   * @returns {string}
   */
  xpubWalletHashFor () {
    return binToHex(sha256.hash(this.getXPubNode().publicKey))
  }

  setWalletHash (network, walletHash) {
    if (walletHash) {
      this._walletHashes[network] = walletHash
    } else {
      delete this._walletHashes[network]
    }
  }

  /**
   * Older read-only wallets used a hash derived from the first address. The
   * persisted hash is kept for compatibility until the wallet is migrated to
   * the xpub hash required by v2 subscriptions.
   * @param {'mainnet'|'chipnet'} network
   * @returns {boolean}
   */
  isLegacyWalletHash (network) {
    const persisted = this._walletHashes[network]
    if (!persisted) return false
    return persisted !== this.xpubWalletHashFor()
  }

  /**
   * Serialized xpub for the v2 subscription endpoint.
   *
   * The stored xpub may target mainnet while the subscription targets
   * chipnet. Only the BIP32 version bytes differ, so encode the same node as
   * a tpub for chipnet. The public key, wallet hash, and derived addresses
   * are unchanged.
   *
   * @param {'mainnet'|'chipnet'} [network=this.network]
   * @returns {string}
   */
  getSubscriptionXpub (network = this.network) {
    const targetNetwork = network === ReadOnlyNetwork.chipnet ? 'testnet' : 'mainnet'
    if (getXpubNetwork(this.xpub) === targetNetwork) return this.xpub
    return encodeHdPublicKey({
      node: this.getXPubNode(),
      network: targetNetwork
    }).hdPublicKey
  }

  /**
   * @returns {string} hexadecimal public key at a relative path
   */
  getPubkeyAt (relativePath) {
    return binToHex(derivePublicKeyFromXpub(this.xpub, relativePath))
  }

  /**
   * @returns {string} cash address at a relative BIP32 path
   */
  getAddressAt (relativePath, network = this.network) {
    return pubkeyToAddress(this.getPubkeyAt(relativePath), network === ReadOnlyNetwork.chipnet)
  }

  /**
   * Get a deposit (receiving, 0/i) address.
   * @param {number} [addressIndex] - If omitted, next unissued address.
   * @param {string} [network=this.network]
   * @returns {{ addressIndex: number, address: string }}
   */
  getDepositAddress (addressIndex, network = this.network) {
    let _addressIndex = addressIndex
    if (_addressIndex === undefined || _addressIndex < 0) {
      const last = this.networks?.[network]?.lastIssuedDepositAddressIndex
      _addressIndex = last === undefined || last === null ? 0 : last + 1
    }
    return {
      addressIndex: _addressIndex,
      address: this.getAddressAt(`0/${_addressIndex}`, network)
    }
  }

  /**
   * Get a change address (1/i).
   * @param {number} [addressIndex] - If omitted, next unissued change address.
   * @param {string} [network=this.network]
   * @returns {{ addressIndex: number, address: string }}
   */
  getChangeAddress (addressIndex, network = this.network) {
    let _addressIndex = addressIndex
    if (_addressIndex === undefined || _addressIndex < 0) {
      const last = this.networks?.[network]?.lastUsedChangeAddressIndex
      _addressIndex = last === undefined || last === null ? 0 : last + 1
    }
    return {
      addressIndex: _addressIndex,
      address: this.getAddressAt(`1/${_addressIndex}`, network)
    }
  }

  /**
   * Derive the receiving + change address pair at an index.
   * @param {number} addressIndex
   * @param {string} [network=this.network]
   * @returns {{ receiving: string, change: string }}
   */
  getAddressSet (addressIndex, network = this.network) {
    return {
      receiving: this.getAddressAt(`0/${addressIndex}`, network),
      change: this.getAddressAt(`1/${addressIndex}`, network)
    }
  }

  getLastIssuedDepositAddressIndex (network = this.network) {
    return this.networks?.[network]?.lastIssuedDepositAddressIndex ?? -1
  }

  getLastUsedDepositAddressIndex (network = this.network) {
    return this.networks?.[network]?.lastUsedDepositAddressIndex ?? -1
  }

  getLastUsedChangeAddressIndex (network = this.network) {
    return this.networks?.[network]?.lastUsedChangeAddressIndex ?? -1
  }

  /**
   * Marks an address as issued and subscribes it to watchtower.
   * @param {number} addressIndex
   * @param {'mainnet'|'chipnet'} [network]
   */
  async issueDepositAddress (addressIndex, network = this.network) {
    if (!this.networks[network]) this.networks[network] = {}
    this.networks[network].lastIssuedDepositAddressIndex = addressIndex
    await this.subscribeWalletAddressIndex(addressIndex, 'deposit', network).catch(() => {})
  }

  /**
   * Marks a change address as used and subscribes it to watchtower.
   * @param {number} addressIndex
   * @param {'mainnet'|'chipnet'} [network]
   */
  async issueChangeAddress (addressIndex, network = this.network) {
    if (!this.networks[network]) this.networks[network] = {}
    this.networks[network].lastUsedChangeAddressIndex = addressIndex
    await this.subscribeWalletAddressIndex(addressIndex, 'change', network).catch(() => {})
  }

  /**
   * Subscribe one address index through the v2 endpoint. The server
   * re-derives every provided address from the xpub; receiving and change may
   * be sent independently.
   * @param {{receiving?: string, change?: string}} addresses
   * @param {number} addressIndex
   * @param {'mainnet'|'chipnet'} [network]
   */
  async subscribeAddressSet (addresses, addressIndex, network = this.network) {
    if (this.isLegacyWalletHash(network)) {
      const data = {
        addresses,
        projectId: projectId[network],
        walletHash: this.walletHashFor(network),
        addressIndex
      }
      try {
        return await this.watchtowerFor(network).subscribe(data)
      } catch (error) {
        return {
          success: false,
          error: error?.message || 'subscription_failed'
        }
      }
    }

    const payload = {
      xpub: this.getSubscriptionXpub(network),
      wallet_hash: this.walletHashFor(network),
      address_index: addressIndex,
      addresses
    }
    const project = projectId[network]
    if (project) payload.project_id = project

    try {
      const response = await this.watchtowerFor(network).BCH._api.post('v2/subscription/', payload)
      return response.data
    } catch (error) {
      const data = error?.response?.data
      return {
        ...(data && typeof data === 'object' ? data : {}),
        success: false,
        error: data?.error || error?.message || 'subscription_failed'
      }
    }
  }

  /**
   * Subscribe a batch of address sets through the v2 endpoint. The server caps
   * each request at 100 sets, so larger scans are chunked.
   * @param {Array<{address_index: number, addresses: {receiving?: string, change?: string}}>} addressSets
   * @param {'mainnet'|'chipnet'} [network]
   */
  async subscribeAddressSets (addressSets, network = this.network) {
    const sets = Array.isArray(addressSets) ? addressSets : []
    if (!sets.length) return { success: true, results: [] }

    const project = projectId[network]
    const api = this.watchtowerFor(network).BCH._api
    const chunkSize = 100
    const responses = []

    try {
      for (let index = 0; index < sets.length; index += chunkSize) {
        if (this.isLegacyWalletHash(network)) {
          const payload = {
            address_sets: sets.slice(index, index + chunkSize),
            wallet_hash: this.walletHashFor(network)
          }
          if (project) payload.project_id = project
          const response = await api.post('wallet/address-scan/', payload)
          responses.push(response.data)
          continue
        }

        const payload = {
          xpub: this.getSubscriptionXpub(network),
          wallet_hash: this.walletHashFor(network),
          address_sets: sets.slice(index, index + chunkSize)
        }
        if (project) payload.project_id = project
        const response = await api.post('v2/subscription/', payload)
        responses.push(response.data)
      }
    } catch (error) {
      const data = error?.response?.data
      return {
        ...(data && typeof data === 'object' ? data : {}),
        success: false,
        error: data?.error || error?.message || 'subscription_failed'
      }
    }

    if (this.isLegacyWalletHash(network)) {
      return { success: true, results: responses }
    }

    if (responses.length === 1) return responses[0]
    return {
      success: responses.every(response => response?.success === true),
      results: responses
    }
  }

  /**
   * Subscribe the receive (and optionally change) address at an index.
   * @param {number} addressIndex
   * @param {'pair'|'deposit'|'change'} [type='pair']
   * @param {'mainnet'|'chipnet'} [network]
   */
  async subscribeWalletAddressIndex (addressIndex, type = 'pair', network = this.network) {
    const addresses = {
      receiving: this.getAddressAt(`0/${addressIndex}`, network),
      change: this.getAddressAt(`1/${addressIndex}`, network)
    }
    if (type === 'deposit') delete addresses.change
    if (type === 'change') delete addresses.receiving

    return this.subscribeAddressSet(addresses, addressIndex, network)
  }

  /**
   * Gap-limit scan for read-only wallet addresses.
   *
   * This mirrors the mnemonic wallet's discovery algorithm but subscribes
   * through the v2 endpoint (which needs the xpub) instead of
   * `wallet/address-scan/`.
   *
   * @param {Object} [opts]
   * @param {'mainnet'|'chipnet'} [opts.network=this.network]
   * @param {number} [opts.gapLimit=READONLY_WALLET_GAP_LIMIT]
   * @param {number} [opts.batchSize=50]
   * @param {number} [opts.maxScans=READONLY_WALLET_MAX_SCAN_LIMIT]
   * @param {boolean} [opts.subscribe=true]
   * @param {number} [opts.subscribeGap=0] - Extra unused addresses to subscribe past the last used index. Keep at 0 when the server's last-address-index drives the receive cursor.
   * @param {Function} [opts.onProgress]
   * @returns {Promise<Object>}
   */
  async discoverAddressRange ({
    network = this.network,
    gapLimit = READONLY_WALLET_GAP_LIMIT,
    batchSize = 50,
    maxScans = READONLY_WALLET_MAX_SCAN_LIMIT,
    subscribe = true,
    subscribeGap = 0,
    onProgress
  } = {}) {
    const result = {
      success: false,
      discoveredReceiving: [],
      discoveredChange: [],
      highestReceivingIndex: -1,
      highestChangeIndex: -1,
      highestIndex: -1,
      subscribed: 0,
      scanned: 0,
      complete: false,
      hitScanLimit: false,
      error: null
    }

    const effectiveMaxScans = Math.max(1, Number(maxScans) || READONLY_WALLET_MAX_SCAN_LIMIT)
    const effectiveBatchSize = Math.max(1, Math.min(Number(batchSize) || 50, effectiveMaxScans))
    const effectiveGapLimit = Math.max(1, Number(gapLimit) || READONLY_WALLET_GAP_LIMIT)
    const chains = {
      receiving: { gapCount: 0, done: false },
      change: { gapCount: 0, done: false }
    }
    const allChainsDone = () => chains.receiving.done && chains.change.done
    const scanAddressSets = []
    let currentIndex = 0
    let totalScanned = 0

    while (totalScanned < effectiveMaxScans && !allChainsDone()) {
      const batchEnd = Math.min(currentIndex + effectiveBatchSize, effectiveMaxScans)
      const addressSets = []
      for (let i = currentIndex; i < batchEnd; i++) {
        const addresses = this.getAddressSet(i, network)
        addressSets.push({
          address_index: i,
          receiving: addresses.receiving,
          change: addresses.change
        })
        scanAddressSets.push({ address_index: i, addresses })
      }

      let apiResponse
      let lastError = null
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          const payload = {
            address_sets: addressSets,
            wallet_hash: this.walletHashFor(network)
          }
          const project = projectId[network]
          if (project) payload.project_id = project
          apiResponse = await this.watchtowerFor(network).BCH._api.post('wallet/address-discover/', payload)
          lastError = null
          break
        } catch (error) {
          lastError = error
          const status = error?.response?.status
          const retryable = !status || status === 429 || status >= 500
          if (!retryable || attempt === 2) break
          await new Promise(resolve => setTimeout(resolve, 500 * (attempt + 1)))
        }
      }
      if (!apiResponse) {
        result.error = lastError?.message || String(lastError || 'address_discovery_failed')
        return result
      }

      const discoveryResults = apiResponse?.data?.results
      if (!Array.isArray(discoveryResults)) {
        result.error = 'Address discovery returned an invalid response'
        return result
      }

      const resultsByIndex = new Map(discoveryResults.map(discovery => [discovery.address_index, discovery]))
      for (let i = currentIndex; i < batchEnd; i++) {
        const discovery = resultsByIndex.get(i)
        if (!discovery) {
          result.error = `Address discovery returned no result for index ${i}`
          return result
        }

        for (const chain of ['receiving', 'change']) {
          const detail = discovery[chain]
          if (!detail || typeof detail.has_history !== 'boolean') {
            result.error = `Address discovery returned no ${chain} history for index ${i}`
            return result
          }
          if (chains[chain].done) continue

          if (detail.has_history) {
            chains[chain].gapCount = 0
            if (chain === 'receiving') {
              result.discoveredReceiving.push({ address_index: i, address: detail.address })
              if (i > result.highestReceivingIndex) result.highestReceivingIndex = i
            } else {
              result.discoveredChange.push({ address_index: i, address: detail.address })
              if (i > result.highestChangeIndex) result.highestChangeIndex = i
            }
          } else if (++chains[chain].gapCount >= effectiveGapLimit) {
            chains[chain].done = true
          }
        }
      }

      totalScanned += addressSets.length
      currentIndex = batchEnd

      if (onProgress) {
        onProgress({
          scanned: totalScanned,
          discoveredReceiving: result.discoveredReceiving.length,
          discoveredChange: result.discoveredChange.length,
          phase: 'discovering'
        })
      }
    }

    result.scanned = totalScanned
    result.complete = allChainsDone()
    result.hitScanLimit = !result.complete && totalScanned >= effectiveMaxScans
    result.highestIndex = Math.max(result.highestReceivingIndex, result.highestChangeIndex)

    const applyCursors = () => {
      this.networks[network] = this.networks[network] || {}
      this.networks[network].lastUsedDepositAddressIndex = Math.max(
        this.networks[network].lastUsedDepositAddressIndex ?? -1,
        result.highestReceivingIndex
      )
      this.networks[network].lastUsedChangeAddressIndex = Math.max(
        this.networks[network].lastUsedChangeAddressIndex ?? -1,
        result.highestChangeIndex
      )
      // `getDepositAddress()` advances by one from this value. Store the last
      // used receiving index here so the next deposit address is the index after
      // the highest discovered address.
      this.networks[network].lastIssuedDepositAddressIndex = Math.max(
        this.networks[network].lastIssuedDepositAddressIndex ?? -1,
        result.highestReceivingIndex
      )
    }

    if (subscribe) {
      const subscribeEnd = Math.min(
        result.highestIndex + Math.max(Number(subscribeGap) || 0, 0),
        scanAddressSets.length - 1
      )
      const subscribeSets = scanAddressSets.filter(set => set.address_index <= subscribeEnd)
      if (!subscribeSets.length) {
        subscribeSets.push({
          address_index: 0,
          addresses: this.getAddressSet(0, network)
        })
      }

      if (onProgress) {
        onProgress({
          scanned: totalScanned,
          discoveredReceiving: result.discoveredReceiving.length,
          discoveredChange: result.discoveredChange.length,
          phase: 'subscribing'
        })
      }

      try {
        const subscription = await this.subscribeAddressSets(subscribeSets, network)
        if (subscription?.success !== true) {
          result.error = subscription?.error || 'subscription_failed'
          return result
        }
        result.subscribed = subscribeSets.length
      } catch (error) {
        result.error = error?.message || String(error)
        return result
      }
    }

    applyCursors()
    result.success = true
    return result
  }

  /**
   * Check history and discover the initial read-only wallet range.
   * @param {'mainnet'|'chipnet'} [network]
   * @returns {Promise<Object>}
   */
  async discoverInitialAddresses (network = this.network) {
    return this.discoverAddressRange({ network, subscribe: false })
  }

  /**
   * Discover and subscribe the wallet's address range.
   * @param {'mainnet'|'chipnet'} [network]
   */
  async bootstrapWallet (network = this.network) {
    if (this._bootstrapPromises[network]) {
      return this._bootstrapPromises[network]
    }

    const promise = (async () => {
      let discovery = null
      try {
        discovery = await this.discoverAddressRange({
          network,
          gapLimit: READONLY_WALLET_GAP_LIMIT,
          maxScans: READONLY_WALLET_MAX_SCAN_LIMIT,
          subscribe: true
        })
      } catch (error) {
        console.warn('[ReadOnlyWallet] Initial address discovery failed:', error)
      }

      if (discovery?.success === true) {
        return {
          success: true,
          highestIndex: discovery.highestIndex,
          highestReceivingIndex: discovery.highestReceivingIndex,
          highestChangeIndex: discovery.highestChangeIndex,
          subscribed: discovery.subscribed,
          scanned: discovery.scanned,
          complete: discovery.complete,
          hitScanLimit: discovery.hitScanLimit
        }
      }

      // Discovery can be unavailable while the subscription endpoint is
      // healthy. Always create the wallet row at index 0 in that case so
      // balance/history reads do not 404 indefinitely.
      const fallbackSets = [{
        address_index: 0,
        addresses: this.getAddressSet(0, network)
      }]
      const fallback = await this.subscribeAddressSets(fallbackSets, network)
      if (fallback?.success !== true) {
        throw new Error(fallback?.error || discovery?.error || 'subscription_failed')
      }
      return {
        success: true,
        highestIndex: -1,
        highestReceivingIndex: -1,
        highestChangeIndex: -1,
        subscribed: 1,
        scanned: discovery?.scanned || 0,
        complete: false,
        hitScanLimit: false
      }
    })()

    this._bootstrapPromises[network] = promise
    try {
      return await promise
    } finally {
      delete this._bootstrapPromises[network]
    }
  }

  /**
   * True when a wallet-scoped read failed because the server has no wallet
   * row yet.
   * @param {*} error
   * @returns {boolean}
   */
  isWalletNotFoundError (error) {
    if (error?.response?.status !== 404) return false
    const detail = error?.response?.data?.detail || error?.response?.data?.error
    return !detail || /wallet not found/i.test(String(detail))
  }

  /**
   * Retry a wallet-scoped read once after bootstrapping a missing wallet.
   * @template T
   * @param {() => Promise<T>} read
   * @param {'mainnet'|'chipnet'} [network]
   * @returns {Promise<T>}
   */
  async retryAfterBootstrap (read, network = this.network) {
    try {
      return await read()
    } catch (error) {
      if (!this.isWalletNotFoundError(error)) throw error
      await this.bootstrapWallet(network)
      return read()
    }
  }

  /**
   * Fetches the last address index watchtower knows about for this wallet.
   * @param {Object} [opts]
   * @param {string} [network=this.network]
   */
  async getLastAddressIndex (opts = {}, network = this.network) {
    return this.retryAfterBootstrap(async () => {
      const params = {
        with_tx: Boolean(opts?.with_tx),
        exclude_pos: Boolean(opts?.exclude_pos),
        posid: opts?.posid
      }
      const apiResponse = await this.watchtowerFor(network).BCH._api.get(
        `last-address-index/wallet/${this.walletHashFor(network)}/`,
        { params }
      )
      if (Number.isInteger(apiResponse?.data?.address?.address_index)) {
        return apiResponse.data.address.address_index
      }
    }, network)
  }

  /**
   * Fetch all UTXOs associated with this wallet's addresses, including cash
   * token (fungible + NFT) outputs, normalized to CommonUtxo shape.
   * @returns {Promise<Object[]>} UTXOs with txid/value/vout/address_path/token
   */
  async getWalletHashUtxos (network = this.network) {
    return this.retryAfterBootstrap(() => this._getWalletHashUtxos(network), network)
  }

  async _getWalletHashUtxos (network = this.network) {
    const walletHash = this.walletHashFor(network)
    const api = this.watchtowerFor(network).BCH._api
    const requests = [
      api.get(`utxo/wallet/${walletHash}/?is_cashtoken=false`),
      api.get(`utxo/wallet/${walletHash}/?is_cashtoken=true&is_cashtoken_nft=false`),
      api.get(`utxo/wallet/${walletHash}/?is_cashtoken=true&is_cashtoken_nft=true`)
    ]
    const responses = await Promise.allSettled(requests)
    const rejected = responses.filter(r => r.status === 'rejected')
    if (rejected.length === requests.length) {
      const walletNotFound = rejected.find(r => r.reason?.response?.status === 404)
      if (walletNotFound) throw walletNotFound.reason
      // Preserve the old empty result for transient/non-404 failures; the
      // caller can still retry the sync.
      console.warn('[ReadOnlyWallet] Failed to fetch any UTXOs:', rejected[0]?.reason)
      return []
    }
    const utxos = []
    responses.forEach((r, index) => {
      if (r.status === 'fulfilled' && Array.isArray(r.value?.data?.utxos)) {
        utxos.push(...r.value.data.utxos)
      } else if (r.status === 'rejected') {
        // Surface failed sub-requests; they silently drop UTXOs (e.g. plain BCH).
        console.warn(
          '[ReadOnlyWallet] Failed to fetch UTXOs:',
          requests[index]?.config?.url || index,
          r.reason
        )
      }
    })
    const seen = new Set()
    return utxos
      .filter(u => {
        const key = `${u.txid}:${u.vout}`
        if (seen.has(key)) return false
        seen.add(key)
        return true
      })
      .map(u => {
        const common = watchtowerWalletHashUtxoToCommonUtxo(u)
        if (!common.addressPath) common.addressPath = u.address_path || ''
        if (!common.addressPath) common.addressPath = u.addressPath || ''
        return common
      })
  }

  /**
   * Trigger a background UTXO scan for the wallet.
   * @param {Object} [opts]
   * @param {string} [network=this.network]
   */
  async scanUtxos (opts = {}, network = this.network) {
    const queryParams = {}
    if (opts?.background) queryParams.background = true
    return this.watchtowerFor(network).BCH._api.get(
      `utxo/wallet/${this.walletHashFor(network)}/scan/`,
      { params: queryParams }
    )
  }

  /**
   * Get UTXOs for a specific address/path.
   * @returns {Promise<Object[]>}
   */
  async getAddressUtxos (address, addressPath) {
    const utxos = await this.getWalletHashUtxos(this.network)
    return utxos
      .filter(u => u.addressPath === addressPath)
      .map(u => ({ ...u, address, addressPath }))
  }

  /**
   * @returns {Promise<bigint>} BCH balance in satoshis (non-token UTXOs)
   */
  async getWalletBalance (network = this.network) {
    const utxos = await this.getWalletHashUtxos(network)
    return utxos
      .filter(u => !u.token)
      .reduce((total, u) => total + BigInt(u.satoshis), 0n)
  }

  /**
   * @returns {Promise<Object>} { bch: <number in BCH units>, [category]: <token units> }
   */
  async getWalletBalances (network = this.network) {
    const utxos = await this.getWalletHashUtxos(network)
    const balances = {}
    for (const u of utxos) {
      if (!u.token) {
        balances.bch = (balances.bch || 0n) + BigInt(u.satoshis)
      } else if (u.token.category && !u.token.nft) {
        const category = String(u.token.category)
        balances[category] = (balances[category] || 0n) + BigInt(u.token.amount || 0)
      }
    }
    const result = {}
    if (balances.bch) result.bch = Number(balances.bch) / 1e8
    for (const category of Object.keys(balances)) {
      if (category === 'bch') continue
      result[category] = Number(balances[category])
    }
    return result
  }

  async getWalletTransactionHistory (opts = {}, network = this.network) {
    return this.retryAfterBootstrap(() => {
      const walletHash = this.walletHashFor(network)
      return this.watchtowerFor(network).Wallet.getHistory({
        walletHash,
        tokenId: opts?.tokenId,
        page: opts?.page,
        recordType: opts?.recordType,
        txSearchReference: opts?.txSearchReference
      })
    }, network)
  }

  async getBalance (opts = {}, network = this.network) {
    return this.retryAfterBootstrap(() => {
      const walletHash = this.walletHashFor(network)
      return this.watchtowerFor(network).Wallet.getBalance({
        walletHash,
        tokenId: opts?.tokenId,
        txid: opts?.txid,
        index: opts?.index
      })
    }, network)
  }

  async getTokenDetails (tokenId, network = this.network) {
    // Callers sometimes pass the asset id (`ct/<category>`) rather than the
    // bare token id. The Watchtower token route does not accept the prefix.
    const rawId = String(tokenId || '')
    const id = rawId.startsWith('ct/') ? rawId.slice(3).split('/')[0] : rawId.split('/')[0]
    if (!id) return null

    const api = this.watchtowerFor(network).BCH._api

    // A 64-hex token id is normally a CashToken category. Try the local
    // CashToken endpoint first, then fall back to the legacy token endpoint
    // (which is the only one that knows SLP tokens).
    if (/^[0-9a-f]{64}$/i.test(id)) {
      try {
        const { data } = await api.get(`cashtokens/fungible/${id}/`)
        if (data) return { ...data, logo: data.logo || data.image_url || '' }
      } catch (error) {
        if (error?.response?.status !== 404) throw error
      }
    }

    try {
      const { data } = await api.get(`tokens/${id}/`)
      if (!data || data.success === false || data.error) return null
      return { ...data, logo: data.logo || data.image_url || '' }
    } catch (error) {
      if (error?.response?.status === 404) return null
      throw error
    }
  }

  /**
   * Fetch the raw bytes of a previous transaction (embedded in the PSBT so an
   * external signer can validate the input). Uses watchtower first, with
   * electrum as a backup.
   * @param {string} txid
   * @param {'mainnet'|'chipnet'} [network=this.network]
   * @returns {Promise<Uint8Array>}
   */
  async getRawTransaction (txid, network = this.network) {
    try {
      return hexToBin(await this._rawTxFromWatchtower(txid, network))
    } catch (error) {
      console.warn('[ReadOnlyWallet] watchtower raw tx failed, using electrum:', txid, error)
      const provider = new ElectrumNetworkProvider(network)
      return hexToBin(await provider.getRawTransaction(txid))
    }
  }

  /**
   * @param {string} txid
   * @param {'mainnet'|'chipnet'} [network=this.network]
   * @returns {Promise<string>} raw transaction hex
   */
  async _rawTxFromWatchtower (txid, network = this.network) {
    const response = await this.watchtowerFor(network).BCH._api.get(
      `transactions/${txid}/`,
      { params: { raw: true }, timeout: RAW_TX_TIMEOUT }
    )
    const hex = typeof response?.data === 'string' ? response.data.trim() : ''
    if (!hex || hex.length % 2 !== 0 || !/^[0-9a-fA-F]+$/.test(hex)) {
      throw new Error(`Invalid raw transaction response from watchtower for ${txid}`)
    }
    return hex
  }

  /**
   * Build libauth outputs for a list of recipients (single-sig / P2PKH).
   * Supports BCH, fungible tokens, and NFTs.
   * @param {Array<{ address: string, amount: string, asset: string, decimals?: number, targetNftUtxo?: Object }>} recipients
   * @returns {Object[]}
   */
  recipientsToTransactionOutputs (recipients) {
    return recipients.map(r => {
      const output = {
        lockingBytecode: cashAddressToLockingBytecode(r.address).bytecode,
        valueSatoshis: 0n
      }

      if (r.asset === 'bch') {
        output.valueSatoshis = BigInt(Big(r.amount).mul(1e8).toString())
        return output
      }

      output.token = {
        category: hexToBin(r.asset)
      }

      if (r.targetNftUtxo?.token?.nft) {
        output.token.amount = BigInt(r.targetNftUtxo.token.amount ?? (Number(r.amount) || 1))
        output.token.nft = {
          capability: r.targetNftUtxo.token.nft.capability,
          commitment: hexToBin(r.targetNftUtxo.token.nft.commitment)
        }
        // Preserve the NFT's carried satoshi value exactly; never fill or cap it.
        output.valueSatoshis = r.targetNftUtxo.satoshis !== undefined
          ? BigInt(r.targetNftUtxo.satoshis)
          : getDustThreshold(output)
        return output
      }

      if (Number(r.amount || 0) > 0) {
        output.token.amount = BigInt(Big(r.amount).mul(`1e${r.decimals || 0}`).toString())
      }

      // Fungible-token outputs carry the dust floor (with the token relay-fee buffer).
      output.valueSatoshis = getDustThreshold(output, TOKEN_DUST_RELAY_FEE_SAT_PER_KB)
      return output
    })
  }

  /**
   * Select UTXOs to fund a proposal: BCH, fungible tokens, or NFTs.
   * For NFTs without an explicit targetNftUtxo, the NFT UTXO is resolved by
   * matching the recipient's token category.
   * @param {Array<Object>} recipients
   * @param {'send-fungible-assets'|'send-non-fungible-assets'} transactionType
   * @param {Object[]} utxos
   * @returns {Promise<Object[]>} selected UTXOs with addresses resolved
   */
  async selectProposalUtxos (recipients, transactionType, utxos) {
    const network = this.network
    const asset = recipients[0].asset
    const includeNfts = transactionType === 'send-non-fungible-assets'

    utxos = this._resolvableUtxos(utxos, network)

    let selectedUtxos = []

    if (asset === 'bch') {
      const targetSatoshis = this.recipientsToTransactionOutputs(recipients).reduce((t, o) => t + o.valueSatoshis, 0n)
      const bchUtxos = utxos.filter(u => !u.token)
      if (bchUtxos.length === 0) throw new Error('Insufficient BCH balance!')
      const result = selectUtxos(bchUtxos, { targetSatoshis })
      if (!result.satoshisSatisfied) throw new Error('Insufficient BCH balance!')
      selectedUtxos = result.selectedUtxos
    } else if (includeNfts) {
      const nftUtxos = utxos.filter(u => Boolean(u.token?.nft) && u.token?.category === asset)
      for (const r of recipients) {
        const target = r.targetNftUtxo
          ? nftUtxos.find(u => u.txid === r.targetNftUtxo.txid && u.vout === r.targetNftUtxo.vout)
          : nftUtxos[0]
        if (!target) throw new Error('Insufficient token balance!')
        r.targetNftUtxo = target
        if (!selectedUtxos.some(u => u.txid === target.txid && u.vout === target.vout)) {
          selectedUtxos.push(target)
        }
      }
    } else {
      const targetTokens = {}
      for (const r of recipients) {
        const amount = BigInt(Big(r.amount).mul(`1e${r.decimals || 0}`).toString())
        targetTokens[r.asset] = (targetTokens[r.asset] || 0n) + amount
      }
      const tokenUtxos = utxos.filter(u => Boolean(u.token?.category) && !u.token?.nft)
      if (tokenUtxos.length === 0) throw new Error('Insufficient token balance!')
      const result = selectUtxos(tokenUtxos, { targetTokens })
      const satisfied = Object.keys(targetTokens).every(cat => (result.totalTokens[cat]?.total || 0n) >= targetTokens[cat])
      if (!satisfied) throw new Error('Insufficient token balance!')
      selectedUtxos = result.selectedUtxos
    }

    selectedUtxos.forEach(u => { this._resolveUtxoAddress(u, network) })
    return selectedUtxos
  }

  _resolveUtxoAddress (u, network = this.network) {
    if (u.address) return u
    u.addressPath = u.addressPath || u.address_path || ''
    if (!u.addressPath) {
      u._unaddressable = true
      return u
    }
    const [ type, index ] = String(u.addressPath).split('/').map(Number)
    if (!Number.isInteger(type) || !Number.isInteger(index) || (type !== 0 && type !== 1)) {
      u._unaddressable = true
      return u
    }
    u.address = type === 1
      ? this.getChangeAddress(index, network).address
      : this.getDepositAddress(index, network).address
    return u
  }

  /**
   * Resolve addresses for a set of UTXOs and drop any that cannot be
   * attributed to a wallet address (they are unusable in a PSBT).
   * @param {Object[]} utxos
   * @param {string} [network]
   * @returns {Object[]}
   */
  _resolvableUtxos (utxos, network = this.network) {
    return utxos.filter(u => {
      this._resolveUtxoAddress(u, network)
      return !u._unaddressable
    })
  }

  /**
   * Estimate the minimum fee for a single-sig (P2PKH) transaction.
   * @param {Object[]} inputs - libauth inputs with sourceOutput
   * @param {Object[]} outputs - libauth outputs
   * @returns {bigint}
   */
  _estimateFee (inputs, outputs) {
    return this._estimateFeeForInputCount(inputs.length, outputs)
  }

  /**
   * Estimate the minimum fee for a single-sig (P2PKH) transaction from an input
   * count, so callers can estimate before the inputs are resolved.
   * @param {number} inputCount
   * @param {Object[]} outputs - libauth outputs
   * @returns {bigint}
   */
  _estimateFeeForInputCount (inputCount, outputs) {
    const headerSize = 10 // version(4) + varint input count(1) + varint output count(1) + locktime(4)
    const p2pkhInputSize = 148 // outpoint(36) + scriptSig len(1) + DER sig(73) + pubkey(34) + sequence(4)
    const inputSize = inputCount * p2pkhInputSize
    const outputSize = outputs.reduce((t, o) => t + encodeTransactionOutput(o).length, 0)
    return getMinimumFee(BigInt(headerSize + inputSize + outputSize), FEE_RATE_SAT_PER_KB)
  }

  /**
   * BIP32 derivation data (single signer) for the wallet's xpub at a relative path.
   * @param {string} relativePath - e.g. '0/3' or '1/0'
   * @returns {{ pubkey: string, masterFingerprint: string, path: string }}
   */
  _bip32For (relativePath) {
    return {
      pubkey: this.getPubkeyAt(relativePath),
      masterFingerprint: this.masterFingerprint || UNKNOWN_MASTER_FINGERPRINT,
      path: toFullDerivationPath(relativePath, this.derivationPath)
    }
  }

  /**
   * Build an UNSIGNED transaction proposal (BCH, fungible token, or NFT) and
   * encode it as a PSBT. BUILD-ONLY: nothing is signed or broadcast.
   *
   * Token satoshi rules:
   * - Fungible-token outputs carry the dust floor computed with a raised relay fee
   *   (TOKEN_DUST_RELAY_FEE_SAT_PER_KB), so I never send more BCH inside a token
   *   output than it needs, and I never accidentally bundle BCH into a token.
   * - NFT outputs keep the exact satoshi value of the NFT input, because the
   *   issuer may promise a specific carried value, so I never touch it.
   * - The fee is never taken from a token's carried satoshis.
   * - For fungible tokens, if the consumed inputs carry more than the outputs need,
   *   the surplus goes to the BCH change output; it may only cover the fee when the
   *   BCH funder can't, and even then only for fungible tokens.
   * - NFT sends always pay the fee from the BCH funder, with no surplus fallback.
   * - Change above dust becomes the BCH change output; change below dust is
   *   absorbed into the fee.
   *
   * @param {Object} opts
   * @param {Array<{ address: string, amount: string, asset: string, decimals?: number, targetNftUtxo?: Object }>} [opts.recipients]
   * @param {Array<{ address: string, satoshis: bigint }>} [opts.outputs] - Legacy BCH-only outputs (converted internally)
   * @param {string} [opts.origin] - Origin identifier stored in PSBT
   * @param {string} [opts.purpose] - Purpose identifier stored in PSBT
   * @param {'send-fungible-assets'|'send-non-fungible-assets'} [opts.transactionType]
   * @param {boolean} [opts.reserveWcAccountUtxos=false]
   * @returns {Promise<string>} base64 encoded PSBT
   */
  async createProposal (opts) {
    const network = this.network
    const {
      origin,
      purpose,
      transactionType = 'send-fungible-assets',
      reserveWcAccountUtxos = false
    } = opts || {}

    const isNftSend = transactionType === 'send-non-fungible-assets'

    let recipients = opts?.recipients

    if (!Array.isArray(recipients) || recipients.length === 0) {
      const legacyOutputs = opts?.outputs
      if (Array.isArray(legacyOutputs) && legacyOutputs.length > 0) {
        recipients = legacyOutputs.map(o => ({
          address: o.address,
          amount: String(Number(o.satoshis) / 1e8),
          asset: 'bch',
          decimals: 8
        }))
      } else {
        throw new Error('Must have at least one recipient')
      }
    }

    if (!recipients.every(r => r.asset === recipients[0].asset)) {
      throw new Error('Sending mixed assets is not yet supported!')
    }

    const utxos = await this.getWalletHashUtxos(network)
    let sourceUtxos = utxos
    if (reserveWcAccountUtxos) {
      sourceUtxos = utxos.filter(u => u.addressPath !== '0/0' && u.address_path !== '0/0')
    }
    sourceUtxos = this._resolvableUtxos(sourceUtxos, network)
    if (!sourceUtxos.length) throw new Error('Insufficient Balance')

    let selectedUtxos = await this.selectProposalUtxos(recipients, transactionType, sourceUtxos)

    let outputs = this.recipientsToTransactionOutputs(recipients)

    const change = this.getChangeAddress(undefined, network)
    const changePath = `1/${change.addressIndex}`

    let tokenChangeOutput = null
    if (selectedUtxos.some(u => Boolean(u.token))) {
      const tokenInputsTotal = selectedUtxos
        .filter(u => Boolean(u.token))
        .reduce((t, u) => t + BigInt(u.token.amount || 0), 0n)
      const tokenOutputsTotal = outputs
        .filter(o => Boolean(o.token))
        .reduce((t, o) => t + BigInt(o.token.amount || 0), 0n)

      const tokenChangeAmount = tokenInputsTotal - tokenOutputsTotal
      if (tokenChangeAmount > 0n) {
        const tokenSample = outputs.find(o => Boolean(o.token))
        tokenChangeOutput = {
          lockingBytecode: cashAddressToLockingBytecode(change.address).bytecode,
          valueSatoshis: 0n,
          token: {
            ...tokenSample.token,
            amount: tokenChangeAmount
          }
        }
        tokenChangeOutput.valueSatoshis = getDustThreshold(tokenChangeOutput, TOKEN_DUST_RELAY_FEE_SAT_PER_KB)
        outputs.push({
          ...tokenChangeOutput,
          _isChange: true,
          _addressPath: changePath
        })
      }
    }

    const tokenInputSatoshis = selectedUtxos
      .filter(u => Boolean(u.token))
      .reduce((t, u) => t + BigInt(u.satoshis), 0n)
    const tokenOutputSatoshis = outputs
      .filter(o => Boolean(o.token))
      .reduce((t, o) => t + o.valueSatoshis, 0n)

    // Deficit (token outputs need more than the inputs carry) is funded by BCH.
    // Surplus (inputs carry more than the outputs need) goes to the BCH change
    // output and may only cover the fee for fungible-token sends.
    const tokenDeficit = tokenOutputSatoshis > tokenInputSatoshis
      ? tokenOutputSatoshis - tokenInputSatoshis
      : 0n
    const tokenSurplus = tokenInputSatoshis > tokenOutputSatoshis
      ? tokenInputSatoshis - tokenOutputSatoshis
      : 0n
    const allowSurplusForFee = !isNftSend
    const isBchSend = recipients[0].asset === 'bch'
    const bchOutputTotal = outputs.reduce((t, o) => t + o.valueSatoshis, 0n)

    // Fee/input convergence is iterative: adding an input raises the fee estimate,
    // which can select another input. The pass count is capped so building stays
    // bounded on heavy input sets — five passes covers the two-pass swing this
    // estimate produces in practice — and if the estimate is still moving when the
    // cap is hit, the last estimate is used, which over-pays slightly rather than
    // looping forever.
    const MAX_FEE_CONVERGENCE_PASSES = 5
    const bchUtxos = sourceUtxos.filter(u => !u.token)
    let bchSelection = { selectedUtxos: [], satoshisSatisfied: true }
    let estimatedInputCount = selectedUtxos.length
    for (let attempt = 0; attempt < MAX_FEE_CONVERGENCE_PASSES; attempt++) {
      const feeEstimate = this._estimateFeeForInputCount(estimatedInputCount, outputs)
      // BCH sends already selected the outputs, so BCH covers outputs + fee. Token
      // sends already carry their outputs, so BCH only covers the fee + deficit.
      const preferredTarget = isBchSend
        ? bchOutputTotal + feeEstimate
        : feeEstimate + tokenDeficit
      let bchTarget = preferredTarget

      if (bchTarget <= 0n) {
        bchSelection = { selectedUtxos: [], satoshisSatisfied: true }
        break
      }

      bchSelection = selectUtxos(bchUtxos, { targetSatoshis: bchTarget })

      if (!bchSelection.satoshisSatisfied && allowSurplusForFee && tokenSurplus > 0n) {
        bchTarget = preferredTarget - tokenSurplus
        if (bchTarget <= 0n) {
          bchSelection = { selectedUtxos: [], satoshisSatisfied: true }
          break
        }
        bchSelection = selectUtxos(bchUtxos, { targetSatoshis: bchTarget })
      }

      if (!bchSelection.satoshisSatisfied) {
        const bchAvailable = bchUtxos.reduce((t, u) => t + BigInt(u.satoshis), 0n)
        throw new Error(
          `Insufficient BCH balance! Need ${bchTarget} sats, available ${bchAvailable} sats`
        )
      }

      const inputCount = new Set(
        [...selectedUtxos, ...bchSelection.selectedUtxos].map(u => `${u.txid}:${u.vout}`)
      ).size
      if (inputCount === estimatedInputCount) break
      estimatedInputCount = inputCount
    }

    const added = bchSelection.selectedUtxos.filter(u => !selectedUtxos.some(s => s.txid === u.txid && s.vout === u.vout))
    added.forEach(u => { this._resolveUtxoAddress(u, network) })
    selectedUtxos = selectedUtxos.concat(added)

    const inputs = selectedUtxos.map((u) => {
      if (!u.address) {
        throw new Error('UTXO is missing an address path')
      }
      return {
        ...commonUtxoToLibauthInput(u, [], DEFAULT_SEQUENCE),
        sourceOutput: commonUtxoToLibauthOutput(u, cashAddressToLockingBytecode(u.address).bytecode)
      }
    })

    const totalSatoshisInputs = inputs.reduce((t, i) => t + i.sourceOutput.valueSatoshis, 0n)
    const totalSatoshiOutputs = outputs.reduce((t, o) => t + o.valueSatoshis, 0n)
    const fee = this._estimateFee(inputs, outputs)

    let satoshisChangeAmount = totalSatoshisInputs - totalSatoshiOutputs - fee

    if (satoshisChangeAmount < 0n) {
      throw new Error(`Insufficient BCH balance for fee! Short by ${-satoshisChangeAmount} sats`)
    }

    const satoshisChangeOutput = {
      lockingBytecode: cashAddressToLockingBytecode(change.address).bytecode,
      valueSatoshis: satoshisChangeAmount
    }
    const satoshisChangeDust = getDustThreshold(satoshisChangeOutput)

    if (satoshisChangeAmount > satoshisChangeDust) {
      outputs.push({
        ...satoshisChangeOutput,
        _isChange: true,
        _addressPath: changePath
      })
    }

    const uniqueTxids = [...new Set(selectedUtxos.map(u => u.txid))]
    const prevTxHexByTxid = new Map(await Promise.all(
      uniqueTxids.map(async txid => [txid, binToHex(await this.getRawTransaction(txid))])
    ))
    const prevTxHex = selectedUtxos.map(u => prevTxHexByTxid.get(u.txid))

    const inputObjects = selectedUtxos.map((u, i) => ({
      outpointIndex: Number(u.vout),
      outpointTransactionHash: hexToBin(u.txid),
      sequenceNumber: DEFAULT_SEQUENCE,
      unlockingBytecode: [],
      _addressPath: u.addressPath || u.address_path,
      _prevTxHex: prevTxHex[i]
    }))

    const unsignedTransactionHex = binToHex(
      encodeTransactionCommon({
        version: 2,
        locktime: 0,
        inputs: inputObjects,
        outputs
      })
    )

    const psbt = new Psbt()
    psbt.globalMap.setUnsignedTx(unsignedTransactionHex)
    psbt.globalMap.setTxVersion(2)
    psbt.globalMap.setFallbackLocktime(0)
    psbt.globalMap.setInputCount(inputObjects.length)
    psbt.globalMap.setOutputCount(outputs.length)
    psbt.globalMap.setPsbtVersion(145)

    if (origin) {
      psbt.globalMap.addProprietaryField(
        ProprietaryFields.paytaca.identifier,
        utf8ToBin(origin),
        ProprietaryFields.paytaca.subKey.origin.subType,
        ProprietaryFields.paytaca.subKey.origin.subKeyData
      )
    }

    if (purpose) {
      psbt.globalMap.addProprietaryField(
        ProprietaryFields.paytaca.identifier,
        utf8ToBin(purpose),
        ProprietaryFields.paytaca.subKey.purpose.subType,
        ProprietaryFields.paytaca.subKey.purpose.subKeyData
      )
    }

    inputObjects.forEach((input) => {
      const psbtInput = new PsbtInput()
      psbtInput.setOutpointTransaction(input._prevTxHex)
      psbtInput.setOutpointTransactionHash(input.outpointTransactionHash)
      psbtInput.setOutpointIndex(input.outpointIndex)
      psbtInput.setSequenceNumber(input.sequenceNumber)
      const { pubkey, masterFingerprint, path } = this._bip32For(input._addressPath)
      psbtInput.addBip32Derivation(pubkey, masterFingerprint, path)
      psbt.inputMap.add(psbtInput)
    })

    outputs.forEach((output) => {
      const psbtOutput = new PsbtOutput()
      psbtOutput.setAmount(output.valueSatoshis)
      psbtOutput.setOutScript(binToHex(output.lockingBytecode))
      if (output.token) {
        psbtOutput.setToken({
          amount: output.token.amount,
          category: binToHex(output.token.category),
          nft: output.token.nft
            ? {
                capability: output.token.nft.capability,
                commitment: binToHex(output.token.nft.commitment)
              }
            : undefined
        })
      }
      if (output._isChange && output._addressPath) {
        const { pubkey, masterFingerprint, path } = this._bip32For(output._addressPath)
        psbtOutput.addBip32Derivation(pubkey, masterFingerprint, path)
      }
      psbt.outputMap.add(psbtOutput)
    })

    return binToBase64(psbt.serialize())
  }

  // ----- WalletConnect Integration (build-only, no signing) -----
  /**
   * Build an UNSIGNED PSBT from a WalletConnect `bch_signTransaction` request.
   * Unlike `createProposal`, the dApp-specified inputs/outputs are preserved
   * verbatim instead of re-running coin selection. Nothing is signed or
   * broadcast from here.
   *
   * @param {Object} sessionRequest - WC session request (params.request.params.transaction)
   * @param {Object} [opts]
   * @param {string} [opts.accountAddress] - Session account cash address (used to tag wallet-owned inputs/outputs)
   * @param {string} [opts.accountPath='0/0'] - Relative derivation path ('0/<i>') of the session account
   * @returns {Promise<{ psbt: Psbt, psbtBase64: string, unsignedTransactionHex: string, unsignedTransactionHash: string }>}
   */
  async wcCreateProposal (sessionRequest, opts = {}) {
    const transaction = sessionRequest?.params?.request?.params?.transaction
    if (!transaction || !Array.isArray(transaction.inputs) || !Array.isArray(transaction.outputs)) {
      throw new Error('Invalid WalletConnect transaction request')
    }

    const network = this.network
    const accountAddress = opts.accountAddress ||
      String(sessionRequest?.session?.namespaces?.bch?.accounts?.[0] || '').replace(/^bch:/, '') ||
      this.getDepositAddress(0, network).address
    const accountPath = opts.accountPath || '0/0'

    const toBytes = (value) => {
      if (!value) return undefined
      if (value instanceof Uint8Array) return value
      return hexToBin(typeof value === 'string' ? value : binToHex(value))
    }
    const sameBytecode = (a, b) => {
      const aBin = toBytes(a)
      const bBin = toBytes(b)
      if (!aBin || !bBin || aBin.length !== bBin.length) return false
      return aBin.every((byte, i) => byte === bBin[i])
    }

    const accountLockingBytecode = cashAddressToLockingBytecode(accountAddress).bytecode

    const uniqueTxids = [...new Set(
      transaction.inputs.map(input => binToHex(toBytes(input.outpointTransactionHash)))
    )]
    const prevTxHexByTxid = new Map()
    await Promise.all(uniqueTxids.map(async (txid) => {
      try {
        prevTxHexByTxid.set(txid, binToHex(await this.getRawTransaction(txid)))
      } catch (error) {
        console.warn('[ReadOnlyWallet] Could not fetch prev tx hex for input:', txid, error)
        prevTxHexByTxid.set(txid, '')
      }
    }))
    const prevTxHex = transaction.inputs.map(input =>
      prevTxHexByTxid.get(binToHex(toBytes(input.outpointTransactionHash))) || ''
    )

    const inputObjects = transaction.inputs.map((input, i) => ({
      outpointIndex: Number(input.outpointIndex),
      outpointTransactionHash: toBytes(input.outpointTransactionHash),
      sequenceNumber: input.sequenceNumber ?? DEFAULT_SEQUENCE,
      unlockingBytecode: [],
      _prevTxHex: prevTxHex[i],
      _owned: sameBytecode(input.sourceOutput?.lockingBytecode, accountLockingBytecode) ? accountPath : ''
    }))

    const outputs = transaction.outputs.map((output) => {
      const lock = toBytes(output.lockingBytecode)
      const mapped = {
        lockingBytecode: lock,
        valueSatoshis: BigInt(output.valueSatoshis ?? 0),
        _owned: sameBytecode(lock, accountLockingBytecode) ? accountPath : ''
      }
      if (output.token && output.token.category) {
        mapped.token = {
          amount: BigInt(output.token.amount ?? 0),
          category: toBytes(output.token.category)
        }
        if (output.token.nft) {
          mapped.token.nft = {
            capability: output.token.nft.capability,
            commitment: toBytes(output.token.nft.commitment)
          }
        }
      }
      return mapped
    })

    const transactionVersion = Number(transaction.version ?? 2)
    const transactionLocktime = Number(transaction.locktime ?? 0)

    const unsignedTransactionHex = binToHex(
      encodeTransactionCommon({
        version: transactionVersion,
        locktime: transactionLocktime,
        inputs: inputObjects,
        outputs
      })
    )

    const rawTxid = hashTransaction(hexToBin(unsignedTransactionHex))
    const unsignedTransactionHash = String(typeof rawTxid === 'string' ? rawTxid : binToHex(rawTxid)).toLowerCase()

    const origin = sessionRequest?.session?.peer?.metadata?.url || ''
    const purpose = sessionRequest?.params?.request?.params?.userPrompt || ''

    const psbt = new Psbt()
    psbt.globalMap.setUnsignedTx(unsignedTransactionHex)
    psbt.globalMap.setTxVersion(transactionVersion)
    psbt.globalMap.setFallbackLocktime(transactionLocktime)
    psbt.globalMap.setInputCount(inputObjects.length)
    psbt.globalMap.setOutputCount(outputs.length)
    psbt.globalMap.setPsbtVersion(145)

    if (origin) {
      psbt.globalMap.addProprietaryField(
        ProprietaryFields.paytaca.identifier,
        utf8ToBin(origin),
        ProprietaryFields.paytaca.subKey.origin.subType,
        ProprietaryFields.paytaca.subKey.origin.subKeyData
      )
    }
    if (purpose) {
      psbt.globalMap.addProprietaryField(
        ProprietaryFields.paytaca.identifier,
        utf8ToBin(purpose),
        ProprietaryFields.paytaca.subKey.purpose.subType,
        ProprietaryFields.paytaca.subKey.purpose.subKeyData
      )
    }

    inputObjects.forEach((input) => {
      const psbtInput = new PsbtInput()
      psbtInput.setOutpointTransaction(input._prevTxHex)
      psbtInput.setOutpointTransactionHash(input.outpointTransactionHash)
      psbtInput.setOutpointIndex(input.outpointIndex)
      psbtInput.setSequenceNumber(input.sequenceNumber)
      if (input._owned) {
        const { pubkey, masterFingerprint, path } = this._bip32For(input._owned)
        psbtInput.addBip32Derivation(pubkey, masterFingerprint, path)
      }
      psbt.inputMap.add(psbtInput)
    })

    outputs.forEach((output) => {
      const psbtOutput = new PsbtOutput()
      psbtOutput.setAmount(output.valueSatoshis)
      psbtOutput.setOutScript(binToHex(output.lockingBytecode))
      if (output.token) {
        psbtOutput.setToken({
          amount: output.token.amount,
          category: binToHex(output.token.category),
          nft: output.token.nft
            ? {
                capability: output.token.nft.capability,
                commitment: binToHex(output.token.nft.commitment)
              }
            : undefined
        })
      }
      if (output._owned) {
        const { pubkey, masterFingerprint, path } = this._bip32For(output._owned)
        psbtOutput.addBip32Derivation(pubkey, masterFingerprint, path)
      }
      psbt.outputMap.add(psbtOutput)
    })

    return {
      psbt,
      psbtBase64: binToBase64(psbt.serialize()),
      unsignedTransactionHex,
      unsignedTransactionHash
    }
  }

  /**
   * Default address exposed to WalletConnect sessions.
   * @returns {string}
   */
  wcGetDefaultAddress () {
    return this.getDepositAddress(0, this.network).address
  }


  /**
   * Signing/sending methods are intentionally NOT available on a read-only
   * wallet. Anything that would require private keys throws.
   */
  _assertSigningUnavailable () {
    throw new Error('This is a read-only wallet: signing and sending are unavailable')
  }

  getPrivateKey () {
    return this._assertSigningUnavailable()
  }

  signMessage () {
    return this._assertSigningUnavailable()
  }

  sendBch () {
    return this._assertSigningUnavailable()
  }

  // ----- Serialization & Export -----
  toString () {
    return JSON.stringify(this.toJSON())
  }

  toValue () {
    return JSON.parse(JSON.stringify(this.toJSON()))
  }

  toJSON () {
    const payload = {
      id: this.id,
      name: this.name,
      xpub: this.xpub,
      masterFingerprint: this.masterFingerprint,
      derivationPath: this.derivationPath,
      networks: this.networks,
      walletHashes: this._walletHashes,
      settings: this.settings
    }
    const clean = {}
    for (const key of Object.keys(payload)) {
      if (payload[key] !== undefined && payload[key] !== null) clean[key] = payload[key]
    }
    return clean
  }

  export () {
    const j = structuredClone(this.toJSON())
    delete j.id
    if (Object.keys(j.networks || {}).length === 0) delete j.networks
    if (Object.keys(j.networks?.chipnet || {}).length === 0) delete j.networks?.chipnet
    if (Object.keys(j.networks?.mainnet || {}).length === 0) delete j.networks?.mainnet
    if (j.networks?.chipnet?.lastUsedDepositAddressIndex !== undefined) {
      j.networks.chipnet.di = j.networks?.chipnet?.lastUsedDepositAddressIndex
      delete j.networks?.chipnet?.lastUsedDepositAddressIndex
    }
    if (j.networks?.chipnet?.lastUsedChangeAddressIndex !== undefined) {
      j.networks.chipnet.ci = j.networks?.chipnet?.lastUsedChangeAddressIndex
      delete j.networks?.chipnet?.lastUsedChangeAddressIndex
    }
    if (j.networks?.mainnet?.lastUsedDepositAddressIndex !== undefined) {
      j.networks.mainnet.di = j.networks?.mainnet?.lastUsedDepositAddressIndex
      delete j.networks?.mainnet?.lastUsedDepositAddressIndex
    }
    if (j.networks?.mainnet?.lastUsedChangeAddressIndex !== undefined) {
      j.networks.mainnet.ci = j.networks?.mainnet?.lastUsedChangeAddressIndex
      delete j.networks?.mainnet?.lastUsedChangeAddressIndex
    }
    return j
  }

  static import (wallet) {
    const imported = structuredClone(wallet || {})
    if (imported.networks) {
      if (imported.networks.chipnet) {
        if (imported.networks.chipnet.di !== undefined) {
          imported.networks.chipnet.lastUsedDepositAddressIndex = imported.networks.chipnet.di
          delete imported.networks.chipnet.di
        }
        if (imported.networks.chipnet.ci !== undefined) {
          imported.networks.chipnet.lastUsedChangeAddressIndex = imported.networks.chipnet.ci
          delete imported.networks.chipnet.ci
        }
      }
      if (imported.networks.mainnet) {
        if (imported.networks.mainnet.di !== undefined) {
          imported.networks.mainnet.lastUsedDepositAddressIndex = imported.networks.mainnet.di
          delete imported.networks.mainnet.di
        }
        if (imported.networks.mainnet.ci !== undefined) {
          imported.networks.mainnet.lastUsedChangeAddressIndex = imported.networks.mainnet.ci
          delete imported.networks.mainnet.ci
        }
      }
    }
    return new ReadOnlyWallet(imported)
  }

  static fromObject (walletObject) {
    return ReadOnlyWallet.import(walletObject)
  }

  static isValidXpub (xpub) {
    return isValidXpub(xpub)
  }
}