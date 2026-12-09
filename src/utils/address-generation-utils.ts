/**
 * Utility functions for dynamically generating addresses from seed phrase
 * This approach is more reliable than storing addresses, especially with multi-wallet setups
 * 
 * IMPORTANT: All generated addresses are subscribed to watchtower before being returned
 * This ensures the wallet can track transactions to/from these addresses
 */

import { hdNodeFromSeed, deriveHdNode, hdNodeToCashAddress, slpToCashAddress } from 'src/utils/bch-keys'
import { mnemonicToSeed } from 'bip39'
import Watchtower from 'src/lib/watchtower'
import { sha256 } from 'js-sha256'
import axios from 'axios'
import { convertCashAddress } from 'src/wallet/chipnet'
import { getMnemonic } from 'src/wallet'
import type { WatchtowerSubscribeData, WatchtowerSubscribeResult } from 'src/types/watchtower'


const projectId = {
  mainnet: process.env.WATCHTOWER_PROJECT_ID,
  chipnet: process.env.WATCHTOWER_CHIP_PROJECT_ID
}

// The node-backed freshness lookup can fail transiently per address. Retry the
// missing entries a couple of times before treating an address as unverifiable.
const ADDRESS_DISCOVERY_TIMEOUT_MS = 15000
const ADDRESS_DISCOVERY_RETRIES = 2
const ADDRESS_DISCOVERY_RETRY_DELAY_MS = 500

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))

type AddressChain = 'receiving' | 'change'
type AddressNetwork = 'mainnet' | 'chipnet'

interface AddressSet {
  receiving: string
  change: string
}

type AddressSetResult =
  | { success: true, addresses: AddressSet }
  | { success: false, error: string }

interface AddressSetOptions {
  walletIndex?: number
  derivationPath: string
  addressIndex: number
  isChipnet?: boolean
}

interface AddressSetSubscriber {
  subscribe (data: WatchtowerSubscribeData): Promise<(WatchtowerSubscribeResult & { message?: string }) | null | undefined>
}

interface AddressCandidate {
  address: string
  addressIndex: number
}

interface ReadOnlyAddressSource {
  walletHashFor (network: AddressNetwork): string
  getAddressAt (path: string, network: AddressNetwork): string
}

interface DeriveAddressBatchOptions {
  mnemonic?: string | null
  readOnlyWallet?: ReadOnlyAddressSource | null
  derivationPath: string
  chain?: AddressChain
  startIndex?: number
  count?: number
  isChipnet?: boolean
}

interface AddressHistoryOptions {
  isChipnet: boolean
  chain: AddressChain
  walletHash: string
}

interface FallbackToLastAddressIndexOptions {
  mnemonic: string | null
  readOnlyWallet: ReadOnlyAddressSource | null
  derivationPath: string
  chain: AddressChain
  isChipnet: boolean
  walletHash: string
  minIndex: number
}

interface FindUnusedAddressIndexOptions {
  chain?: AddressChain
  startIndex?: number
  walletIndex?: number
  derivationPath?: string
  isChipnet?: boolean
  maxAttempts?: number
  maxBatches?: number
}

/**
 * Computes wallet hash the same way BchWallet does
 * @param {string} mnemonic 
 * @param {string} derivationPath 
 * @returns {string}
 */
function computeWalletHash(mnemonic: string, derivationPath: string) {
  const mnemonicHash = sha256(mnemonic)
  const derivationPathHash = sha256(derivationPath)
  const walletHash = sha256(mnemonicHash + derivationPathHash)
  return walletHash
}

/**
 * Loads the read-only (xpub) wallet backing a vault index, if that entry is a
 * read-only wallet. Returns null for mnemonic wallets.
 * @param {number} walletIndex
 * @returns {Promise<Object|null>}
 */
async function loadReadOnlyWalletForIndex(walletIndex = 0) {
  const { isReadOnlyVaultEntry, loadReadOnlyWallet } = await import('src/lib/readonly-wallet')
  const store = (await import('src/store')).default
  const entry = store().getters['global/getVault']?.[walletIndex]
  if (!isReadOnlyVaultEntry(entry)) return null
  return loadReadOnlyWallet(walletIndex)
}

/**
 * For read-only (xpub) wallets there is no mnemonic, so addresses are derived
 * from the stored xpub via the libauth-based ReadOnlyWallet instead.
 * @param {Object} opts
 * @returns {Promise<{addressSet: {receiving: string, change: string}, walletHash: string}|null>}
 */
async function resolveReadOnlyAddressSet({ walletIndex, addressIndex, isChipnet }: { walletIndex: number, addressIndex: number, isChipnet: boolean }) {
  const wallet = await loadReadOnlyWalletForIndex(walletIndex)
  if (!wallet) return null

  const network = isChipnet ? 'chipnet' : 'mainnet'
  wallet.network = network
  const addressSet = wallet.getAddressSet(addressIndex, network)
  return { addressSet, walletHash: wallet.walletHashFor(network) }
}

/**
 * Dynamically generates an address set (receiving + change) from mnemonic
 * and subscribes them to watchtower before returning
 * 
 * @param {Object} opts
 * @param {number} opts.walletIndex - Index of the wallet in vault
 * @param {string} opts.derivationPath - BIP44 derivation path (e.g., "m/44'/145'/0'")
 * @param {number} opts.addressIndex - Address index to generate
 * @param {boolean} opts.isChipnet - Whether to generate chipnet address
 * @returns {Promise<{success: boolean, addresses?: {receiving: string, change: string}, error?: string}>}
 */
export async function generateAddressSetFromMnemonic(opts: AddressSetOptions): Promise<AddressSetResult> {
  const { walletIndex = 0, derivationPath, addressIndex, isChipnet = false } = opts

  if (!derivationPath) {
    return { success: false, error: 'Derivation path is required' }
  }

  // Validate addressIndex - must be a non-negative integer
  // Default to 0 if invalid (new wallets start with -1)
  let validAddressIndex = addressIndex
  if (typeof addressIndex !== 'number' || addressIndex < 0 || !Number.isInteger(addressIndex)) {
    validAddressIndex = 0
  }

  try {
    // Read-only (xpub) wallet: derive + subscribe from the xpub instead of mnemonic
    const readOnly = await resolveReadOnlyAddressSet({
      walletIndex,
      addressIndex: validAddressIndex,
      isChipnet
    })
    if (readOnly) {
      const addressSet = readOnly.addressSet
      const walletHash = readOnly.walletHash
      const projId = isChipnet ? projectId.chipnet : projectId.mainnet

      const watchtower: AddressSetSubscriber = new Watchtower(isChipnet)
      const subscriptionData = {
        addresses: addressSet,
        projectId: projId,
        walletHash: walletHash,
        addressIndex: validAddressIndex
      }

      let subscriptionResult
      try {
        subscriptionResult = await watchtower.subscribe(subscriptionData)
      } catch (error) {
        console.error('[generateAddressSetFromMnemonic] Watchtower subscribe threw an error:', error)
        return {
          success: false,
          error: `Watchtower subscription error: ${(error as { message?: string }).message || 'Unknown error'}`
        }
      }

      if (!subscriptionResult || !subscriptionResult.success) {
        console.error('[generateAddressSetFromMnemonic] Failed to subscribe addresses to watchtower:', subscriptionResult)
        return {
          success: false,
          error: subscriptionResult?.error || subscriptionResult?.message || 'Failed to subscribe addresses to watchtower. Addresses not returned for safety.'
        }
      }

      return {
        success: true,
        addresses: addressSet
      }
    }

    // Get mnemonic from secure storage
    const mnemonic = await getMnemonic(walletIndex)
    if (!mnemonic) {
      return { success: false, error: 'Mnemonic not found' }
    }

    // Generate master HD node from mnemonic
    const seedBuffer = await mnemonicToSeed(mnemonic)
    const masterHDNode = hdNodeFromSeed(seedBuffer)
    
    // Derive child node for the given derivation path
    const childNode = deriveHdNode(masterHDNode, derivationPath)
    
    // Generate receiving address (0/index) and change address (1/index).
    // Addresses are always generated as a pair sharing one index.
    const receivingAddressNode = deriveHdNode(childNode, '0/' + validAddressIndex)
    const changeAddressNode = deriveHdNode(childNode, '1/' + validAddressIndex)

    let receivingAddress = hdNodeToCashAddress(receivingAddressNode)
    let changeAddress = hdNodeToCashAddress(changeAddressNode)

    // Convert to chipnet format if needed
    if (isChipnet) {
      receivingAddress = convertCashAddress(receivingAddress, isChipnet, false)
      changeAddress = convertCashAddress(changeAddress, isChipnet, false)
    }

    // CRITICAL: Subscribe addresses to watchtower before returning
    const addressSet = {
      receiving: receivingAddress,
      change: changeAddress
    }

    const walletHash = computeWalletHash(mnemonic, derivationPath)
    const projId = isChipnet ? projectId.chipnet : projectId.mainnet

    const watchtower: AddressSetSubscriber = new Watchtower(isChipnet)
    const subscriptionData = {
      addresses: addressSet,
      projectId: projId,
      walletHash: walletHash,
      addressIndex: validAddressIndex
    }

    let subscriptionResult
    try {
      subscriptionResult = await watchtower.subscribe(subscriptionData)
    } catch (error) {
      console.error('[generateAddressSetFromMnemonic] Watchtower subscribe threw an error:', error)
      return {
        success: false,
        error: `Watchtower subscription error: ${(error as { message?: string }).message || 'Unknown error'}`
      }
    }

    if (!subscriptionResult || !subscriptionResult.success) {
      console.error('[generateAddressSetFromMnemonic] Failed to subscribe addresses to watchtower:', subscriptionResult)
      return {
        success: false,
        error: subscriptionResult?.error || subscriptionResult?.message || 'Failed to subscribe addresses to watchtower. Addresses not returned for safety.'
      }
    }

    return {
      success: true,
      addresses: addressSet
    }
  } catch (error) {
    console.error('Error generating and subscribing address set:', error)
    return {
      success: false,
      error: (error as { message?: string }).message || 'Failed to generate address set'
    }
  }
}

/**
 * Generates an address set without subscribing (for checking balance, etc.)
 * @param {Object} opts - Same as generateAddressSetFromMnemonic
 * @returns {Promise<{success: boolean, addresses?: {receiving: string, change: string}, error?: string}>}
 */
export async function generateAddressSetWithoutSubscription(opts: AddressSetOptions): Promise<AddressSetResult> {
  const { walletIndex = 0, derivationPath, addressIndex, isChipnet = false } = opts

  if (!derivationPath) {
    return { success: false, error: 'Derivation path is required' }
  }

  // Validate addressIndex - must be a non-negative integer
  let validAddressIndex = addressIndex
  if (typeof addressIndex !== 'number' || addressIndex < 0 || !Number.isInteger(addressIndex)) {
    validAddressIndex = 0
  }

  try {
    // Read-only (xpub) wallet: derive from the xpub instead of mnemonic
    const readOnly = await resolveReadOnlyAddressSet({
      walletIndex,
      addressIndex: validAddressIndex,
      isChipnet
    })
    if (readOnly) {
      return {
        success: true,
        addresses: readOnly.addressSet
      }
    }

    // Get mnemonic from secure storage
    const mnemonic = await getMnemonic(walletIndex)
    if (!mnemonic) {
      return { success: false, error: 'Mnemonic not found' }
    }

    // Generate master HD node from mnemonic
    const seedBuffer = await mnemonicToSeed(mnemonic)
    const masterHDNode = hdNodeFromSeed(seedBuffer)
    
    // Derive child node for the given derivation path
    const childNode = deriveHdNode(masterHDNode, derivationPath)
    
    // Generate receiving address (0/index) and change address (1/index)
    const receivingAddressNode = deriveHdNode(childNode, '0/' + validAddressIndex)
    const changeAddressNode = deriveHdNode(childNode, '1/' + validAddressIndex)

    let receivingAddress = hdNodeToCashAddress(receivingAddressNode)
    let changeAddress = hdNodeToCashAddress(changeAddressNode)

    // Convert to chipnet format if needed
    if (isChipnet) {
      receivingAddress = convertCashAddress(receivingAddress, isChipnet, false)
      changeAddress = convertCashAddress(changeAddress, isChipnet, false)
    }

    return {
      success: true,
      addresses: {
        receiving: receivingAddress,
        change: changeAddress
      }
    }
  } catch (error) {
    console.error('Error generating address set:', error)
    return { 
      success: false, 
      error: (error as { message?: string }).message || 'Failed to generate address set' 
    }
  }
}

/**
 * Generates just the receiving address (with watchtower subscription)
 * @param {Object} opts - Same as generateAddressSetFromMnemonic
 * @returns {Promise<string|null>} Returns address if successful, null if subscription failed
 */
export async function generateReceivingAddress(opts: AddressSetOptions) {
  const result = await generateAddressSetFromMnemonic(opts)
  if (!result.success) {
    console.error('Failed to generate receiving address:', result.error)
    return null
  }
  return result.addresses.receiving
}

/**
 * Generates just the change address (with watchtower subscription)
 * @param {Object} opts - Same as generateAddressSetFromMnemonic
 * @returns {Promise<string|null>} Returns address if successful, null if subscription failed
 */
export async function generateChangeAddress(opts: AddressSetOptions) {
  const result = await generateAddressSetFromMnemonic(opts)
  if (!result.success) {
    console.error('Failed to generate change address:', result.error)
    return null
  }
  return result.addresses.change
}

/**
 * Normalizes an address to the prefix-qualified cashaddr form expected by
 * watchtower. Prefix-less cashaddrs and `simpleledger:` SLP addresses are
 * accepted, but the SLP form must be converted: watchtower treats it as a
 * different address and would otherwise report a used address as unused.
 * @param {string} address
 * @param {boolean} isChipnet
 * @returns {string}
 */
function toWatchtowerAddress(address: string, isChipnet: boolean) {
  const networkPrefix = isChipnet ? 'bchtest' : 'bitcoincash'
  let cashAddress = String(address || '').trim()

  if (cashAddress.startsWith('simpleledger:')) {
    cashAddress = slpToCashAddress(cashAddress)
  }

  if (cashAddress.startsWith('simpleledger:') ||
      cashAddress.startsWith('bitcoincash:') ||
      cashAddress.startsWith('bchtest:')) {
    cashAddress = cashAddress.split(':')[1]!
  }

  return `${networkPrefix}:${cashAddress}`
}

/**
 * Derives a contiguous run of addresses on one chain without subscribing
 * (used for freshness scanning).
 * @param {Object} opts
 * @param {string} [opts.mnemonic]
 * @param {Object} [opts.readOnlyWallet] - ReadOnlyWallet for xpub wallets
 * @param {string} opts.derivationPath
 * @param {'receiving'|'change'} opts.chain
 * @param {number} opts.startIndex
 * @param {number} opts.count
 * @param {boolean} opts.isChipnet
 * @returns {Promise<Array<{address: string, addressIndex: number}>>}
 */
async function deriveAddressBatch(opts: DeriveAddressBatchOptions) {
  const { mnemonic, readOnlyWallet, derivationPath, chain = 'receiving', startIndex = 0, count = 1, isChipnet = false } = opts

  const chainPath = chain === 'change' ? '1' : '0'

  // Read-only (xpub) wallets derive straight from the xpub
  if (readOnlyWallet) {
    const network = isChipnet ? 'chipnet' : 'mainnet'
    const addresses: AddressCandidate[] = []
    for (let i = 0; i < count; i++) {
      const addressIndex = startIndex + i
      addresses.push({
        address: readOnlyWallet.getAddressAt(`${chainPath}/${addressIndex}`, network),
        addressIndex
      })
    }
    return addresses
  }

  if (!mnemonic) {
    throw new Error('Mnemonic not found')
  }

  const seedBuffer = await mnemonicToSeed(mnemonic)
  const masterHDNode = hdNodeFromSeed(seedBuffer)
  const childNode = deriveHdNode(masterHDNode, derivationPath)

  const addresses: AddressCandidate[] = []
  for (let i = 0; i < count; i++) {
    const addressIndex = startIndex + i
    let address = hdNodeToCashAddress(deriveHdNode(childNode, `${chainPath}/${addressIndex}`))
    if (isChipnet) {
      address = convertCashAddress(address, isChipnet, false)
    }
    addresses.push({ address, addressIndex })
  }

  return addresses
}

/**
 * Checks which addresses have on-chain transaction history.
 *
 * Uses watchtower's discovery endpoint, which queries the node directly
 * (`blockchain.address.get_first_use`) instead of watchtower's local database.
 * This matters for safety: an address used by another wallet instance but never
 * subscribed to watchtower has no local record, so database-based checks report
 * it as fresh.
 *
 * The request carries the wallet's real hash: the endpoint only reads
 * `address_sets` today, but a future server-side change that keys on
 * `wallet_hash` must not silently attach scanned addresses to a sentinel.
 *
 * The response is still treated as untrusted: any index whose `has_history` is
 * not a boolean is left out of the returned map, and `findUnusedAddressIndex`
 * aborts on a missing entry instead of assuming the address is fresh. Because
 * the node lookup can fail transiently for individual addresses, missing
 * entries are retried (with backoff) before the scan gives up.
 *
 * The check is per address, not per index: querying the receiving address of a
 * pair says nothing about its change address, because watchtower's
 * `last-address-index` treats either one as making the index exist. Callers must
 * pass the specific chain they intend to use.
 *
 * @param {Array<{addressIndex: number, address: string}>} candidates
 * @param {Object} opts
 * @param {boolean} opts.isChipnet
 * @param {'receiving'|'change'} opts.chain
 * @param {string} opts.walletHash
 * @returns {Promise<Map<number, boolean>>} addressIndex -> has history
 */
async function checkAddressHistory(candidates: AddressCandidate[], opts: Partial<AddressHistoryOptions> = {}) {
  const { isChipnet = false, chain = 'receiving', walletHash } = opts

  if (!candidates.length) return new Map()
  if (!walletHash) throw new Error('Wallet hash is required to verify address freshness')

  // A partial response means the backend could not check some addresses. Ask
  // again for only those entries before letting the caller fail the scan.
  const historyByIndex: Map<number, boolean> = new Map()
  let pending = candidates
  let lastError: unknown = null

  for (let attempt = 0; attempt <= ADDRESS_DISCOVERY_RETRIES; attempt++) {
    if (attempt > 0) await sleep(ADDRESS_DISCOVERY_RETRY_DELAY_MS * attempt)

    try {
      const partial = await requestAddressHistory(pending, { isChipnet, chain, walletHash })
      for (const [index, hasHistory] of partial) {
        historyByIndex.set(index, hasHistory)
      }
      pending = candidates.filter(candidate => !historyByIndex.has(candidate.addressIndex))
      lastError = null
      if (!pending.length) break
    } catch (error) {
      lastError = error
    }
  }

  if (lastError && historyByIndex.size === 0) throw lastError
  return historyByIndex
}

/**
 * Requests history for the given candidates. Returns only the entries the
 * backend could verify.
 * @param {Array<{addressIndex: number, address: string}>} candidates
 * @param {Object} opts
 * @param {boolean} opts.isChipnet
 * @param {'receiving'|'change'} opts.chain
 * @param {string} opts.walletHash
 * @returns {Promise<Map<number, boolean>>} addressIndex -> has history
 */
async function requestAddressHistory(candidates: AddressCandidate[], { isChipnet, chain, walletHash }: AddressHistoryOptions) {
  const baseUrl = isChipnet ? 'https://chipnet.watchtower.cash' : 'https://watchtower.cash'
  const addressSets = candidates.map(({ addressIndex, address }) => ({
    address_index: addressIndex,
    [chain]: toWatchtowerAddress(address, isChipnet)
  }))

  const response = await axios.post(
    `${baseUrl}/api/wallet/address-discover/`,
    {
      wallet_hash: walletHash,
      address_sets: addressSets
    },
    { timeout: ADDRESS_DISCOVERY_TIMEOUT_MS }
  )

  const results = response?.data?.results
  if (!Array.isArray(results)) {
    throw new Error('Invalid response while verifying address freshness')
  }

  const historyByIndex: Map<number, boolean> = new Map()
  for (const result of results) {
    const detail = result?.[chain]
    if (typeof detail?.has_history === 'boolean') {
      historyByIndex.set(result.address_index, detail.has_history)
    }
  }

  return historyByIndex
}

/**
 * Watchtower's last known address index for a wallet.
 * @param {string} walletHash
 * @param {boolean} isChipnet
 * @returns {Promise<number>}
 */
async function fetchLastAddressIndex(walletHash: string, isChipnet: boolean): Promise<number> {
  const baseUrl = isChipnet ? 'https://chipnet.watchtower.cash' : 'https://watchtower.cash'
  const response = await axios.get(
    `${baseUrl}/api/last-address-index/wallet/${walletHash}/`,
    {
      params: { exclude_pos: true },
      timeout: ADDRESS_DISCOVERY_TIMEOUT_MS
    }
  )

  const payload = response?.data
  if (!payload || typeof payload !== 'object') {
    throw new Error('Invalid last-address-index response while verifying address freshness')
  }
  // Watchtower returns `address: null` when the wallet has no watched address yet.
  if (payload.address === null || payload.address === undefined) return -1

  const addressIndex = payload.address.address_index
  const parsedIndex = typeof addressIndex === 'string' ? parseInt(addressIndex, 10) : addressIndex
  if (!Number.isInteger(parsedIndex)) {
    throw new Error('Invalid last-address-index response while verifying address freshness')
  }
  return parsedIndex
}

/**
 * Chipnet fallback when the node-backed freshness lookup cannot verify an
 * address: use the last index watchtower knows about + 1, matching the
 * pre-verification behavior. Mainnet always fails closed instead.
 * @param {Object} opts
 * @param {string} opts.mnemonic
 * @param {Object} [opts.readOnlyWallet] - ReadOnlyWallet for xpub wallets
 * @param {string} opts.derivationPath
 * @param {'receiving'|'change'} opts.chain
 * @param {boolean} opts.isChipnet
 * @param {string} opts.walletHash
 * @param {number} opts.minIndex - Never go below the index being verified
 * @returns {Promise<{address: string, addressIndex: number}>}
 */
async function fallbackToLastAddressIndex(opts: FallbackToLastAddressIndexOptions) {
  const { mnemonic, readOnlyWallet, derivationPath, chain, isChipnet, walletHash, minIndex } = opts
  const lastIndex = await fetchLastAddressIndex(walletHash, isChipnet)
  const addressIndex = Math.max(lastIndex + 1, minIndex, 1)

  const [candidate] = await deriveAddressBatch({
    mnemonic,
    readOnlyWallet,
    derivationPath,
    chain,
    startIndex: addressIndex,
    count: 1,
    isChipnet
  })

  console.warn(
    '[AddressScan] freshness unverifiable on chipnet, falling back to last-address-index + 1',
    { chain, addressIndex, address: candidate!.address }
  )
  return { address: candidate!.address, addressIndex }
}

/**
 * Scans forward from startIndex until an address is positively confirmed
 * unused (no on-chain transaction history). On mainnet, throws when watchtower
 * cannot confirm an address's status, so callers never use an unverified one.
 * On chipnet, where the discovery endpoint does not report history, falls back
 * to the last index watchtower knows about + 1.
 *
 * Works for the receiving chain ('0/i') and the change chain ('1/i'), which are
 * checked independently: watchtower reports history per address, so a used
 * receiving address says nothing about the change address at the same index.
 *
 * Candidates are checked in batches of one request each. Additional batches are
 * only requested when every address in the previous batch had history, which
 * lets a long run of used addresses be skipped instead of failing the scan.
 *
 * @param {Object} opts
 * @param {'receiving'|'change'} opts.chain
 * @param {number} opts.startIndex
 * @param {number} opts.walletIndex
 * @param {string} opts.derivationPath
 * @param {boolean} opts.isChipnet
 * @param {number} [opts.maxAttempts] - Addresses checked per batch
 * @param {number} [opts.maxBatches]
 * @returns {Promise<{address: string, addressIndex: number}>}
 */
export async function findUnusedAddressIndex(opts: FindUnusedAddressIndexOptions = {}) {
  const {
    chain = 'receiving',
    startIndex = 0,
    walletIndex = 0,
    derivationPath,
    isChipnet = false,
    maxAttempts = 20,
    maxBatches = 10
  } = opts

  if (!derivationPath) throw new Error('Derivation path is required')

  const attemptsLimit = Number.isInteger(maxAttempts) && maxAttempts > 0 ? maxAttempts : 20
  const batchesLimit = Number.isInteger(maxBatches) && maxBatches > 0 ? maxBatches : 1
  // Receiving index 0/0 is reserved for message encryption
  let scanIndex = Number.isInteger(startIndex) && startIndex > 0 ? startIndex : 0
  if (chain === 'receiving' && scanIndex === 0) scanIndex = 1

  // Read-only (xpub) wallets have no mnemonic: derive and hash from the xpub
  const readOnlyWallet = await loadReadOnlyWalletForIndex(walletIndex)
  const mnemonic = readOnlyWallet ? null : await getMnemonic(walletIndex)
  if (!readOnlyWallet && !mnemonic) throw new Error('Mnemonic not found')
  const walletHash = readOnlyWallet
    ? readOnlyWallet.walletHashFor(isChipnet ? 'chipnet' : 'mainnet')
    : computeWalletHash(mnemonic!, derivationPath)

  for (let batch = 0; batch < batchesLimit; batch++) {
    const candidates = await deriveAddressBatch({
      mnemonic,
      readOnlyWallet,
      derivationPath,
      chain,
      startIndex: scanIndex,
      count: attemptsLimit,
      isChipnet
    })

    let historyByIndex: Map<number, boolean>
    try {
      historyByIndex = await checkAddressHistory(candidates, { isChipnet, chain, walletHash })
    } catch (error) {
      if (!isChipnet) throw error
      console.warn('[AddressScan] chipnet freshness lookup failed:', error)
      return fallbackToLastAddressIndex({
        mnemonic,
        readOnlyWallet,
        derivationPath,
        chain,
        isChipnet,
        walletHash,
        minIndex: scanIndex
      })
    }

    for (const candidate of candidates) {
      const hasHistory = historyByIndex.get(candidate.addressIndex)
      if (hasHistory === undefined) {
        console.debug('[AddressScan] unverified candidate', {
          chain,
          addressIndex: candidate.addressIndex,
          address: candidate.address
        })
        if (isChipnet) {
          return fallbackToLastAddressIndex({
            mnemonic,
            readOnlyWallet,
            derivationPath,
            chain,
            isChipnet,
            walletHash,
            minIndex: candidate.addressIndex
          })
        }
        throw new Error(
          `Unable to verify address freshness for ${chain} address ${candidate.address} (index ${candidate.addressIndex})`
        )
      }
      if (hasHistory === false) {
        console.debug('[AddressScan] found unused address', {
          chain,
          addressIndex: candidate.addressIndex,
          address: candidate.address
        })
        return { address: candidate.address, addressIndex: candidate.addressIndex }
      }
    }

    scanIndex = candidates[candidates.length - 1]!.addressIndex + 1
  }

  throw new Error(`No unused ${chain} address found within scan limit`)
}

/**
 * Gets the derivation path for a wallet type
 * @param {string} walletType - 'bch' or 'slp'
 * @returns {string}
 */
export function getDerivationPathForWalletType(walletType: string) {
  const derivationPaths: { bch: string, slp: string, [walletType: string]: string | undefined } = {
    bch: "m/44'/145'/0'",
    slp: "m/44'/245'/0'"
  }

  return derivationPaths[walletType] || derivationPaths.bch
}

