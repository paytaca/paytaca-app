/**
 * ============================================================================
 * READ-ONLY WALLET - module barrel
 * ============================================================================
 * Exports the ReadOnlyWallet implementation plus helpers for reading the
 * serialized read-only config out of the global vault and for building
 * wallet instances that are compatible with the single-sig wallet interface
 * used by the app (see adapter.js).
 */

import store from 'src/store'
import ReadOnlyWallet, {
  READONLY_WALLET_GAP_LIMIT,
  READONLY_WALLET_MAX_SCAN_LIMIT
} from './readonly-wallet'

export {
  default as ReadOnlyWallet,
  ReadOnlyNetwork,
  BCH_DERIVATION_PATH,
  isValidXpub,
  getXpubNetwork,
  UNKNOWN_MASTER_FINGERPRINT,
  READONLY_WALLET_GAP_LIMIT,
  READONLY_WALLET_MAX_SCAN_LIMIT,
  toFullDerivationPath,
  derivePublicKeyFromXpub
} from './readonly-wallet'

export {
  ReadOnlyBchWallet,
  buildReadOnlyWallet
} from './adapter'

export {
  parseReadOnlyDescriptor,
  buildReadOnlyBsmsDescriptor,
  descriptorChecksum
} from './bsms'

/**
 * True if the given vault entry is a read-only (xpub) wallet.
 * @param {Object} entry - A vault entry
 * @returns {boolean}
 */
export function isReadOnlyVaultEntry (entry) {
  return Boolean(
    entry &&
    !entry.deleted &&
    (entry.settings?.isReadOnly === true || Boolean(entry.readOnly?.xpub))
  )
}

/**
 * Normalize a wallet name for uniqueness comparison.
 * @param {any} name
 * @returns {string}
 */
function normalizeWalletName (name) {
  return String(name ?? '').trim().toLowerCase()
}

/**
 * True if any non-deleted wallet in the vault already uses this name.
 * @param {string} name
 * @returns {boolean}
 */
export function isWalletNameTaken (name) {
  const normalized = normalizeWalletName(name)
  if (!normalized) return false
  const vault = store().getters['global/getVault'] || []
  return vault.some(entry =>
    !entry?.deleted && entry?.name != null &&
    normalizeWalletName(entry.name) === normalized
  )
}

/**
 * Next free read-only wallet name: "Read-Only Wallet", or
 * "Read-Only Wallet (n)" with the lowest number no other wallet uses.
 * Matches against all non-deleted vault names so the result never collides.
 * @returns {string}
 */
export function nextReadOnlyWalletName () {
  const vault = store().getters['global/getVault'] || []
  const taken = new Set(
    vault
      .filter(entry => entry && !entry.deleted && entry?.name != null)
      .map(entry => normalizeWalletName(entry.name))
  )
  const base = 'read-only wallet'
  if (!taken.has(base)) return 'Read-Only Wallet'
  for (let n = 1; ; n++) {
    const candidate = `${base} (${n})`
    if (!taken.has(candidate)) return `Read-Only Wallet (${n})`
  }
}

/**
 * Get the serialized ReadOnlyWallet config for a vault index, or null.
 * @param {number} index
 * @returns {Object|null} ReadOnlyWallet config (toJSON shape)
 */
export function getVaultReadOnlyConfig (index) {
  const entry = store().getters['global/getVault']?.[index]
  if (!isReadOnlyVaultEntry(entry)) return null

  const walletHashes = {
    ...(entry.readOnly?.walletHashes || {}),
    ...(entry.wallet?.bch?.walletHash ? { mainnet: entry.wallet.bch.walletHash } : {}),
    ...(entry.chipnet?.bch?.walletHash ? { chipnet: entry.chipnet.bch.walletHash } : {})
  }

  if (entry.readOnly?.xpub) {
    return {
      ...JSON.parse(JSON.stringify(entry.readOnly)),
      walletHashes
    }
  }

  // Fallback: reconstruct from the standard wallet structure
  const bch = entry?.wallet?.bch
  if (bch?.xPubKey) {
    return {
      name: entry.name,
      xpub: bch.xPubKey,
      derivationPath: bch.derivationPath,
      networks: {
        mainnet: {},
        chipnet: {}
      },
      walletHashes
    }
  }
  return null
}

/**
 * Instantiate ReadOnlyWallet for a vault index, or null if not read-only.
 * @param {number} index
 * @param {Object} [options]
 * @returns {Promise<ReadOnlyWallet|null>}
 */
export async function loadReadOnlyWallet (index, options = {}) {
  const config = getVaultReadOnlyConfig(index)
  if (!config) return null
  const wallet = ReadOnlyWallet.fromObject(config, options)
  return migrateReadOnlyWalletHash(index, wallet)
}

const hashMigrationPromises = new Map()
const hashMigrationFailures = new Map()
const HASH_MIGRATION_RETRY_MS = 5 * 60 * 1000

/**
 * Migrate legacy read-only wallet hashes to the xpub hash required by v2.
 * Migration is done per network and only committed after an xpub
 * subscription succeeds, so a network whose v2 endpoint is unavailable keeps
 * its legacy hash and existing v1 subscription path.
 *
 * @param {number} index
 * @param {ReadOnlyWallet} wallet
 * @returns {Promise<ReadOnlyWallet>}
 */
export async function migrateReadOnlyWalletHash (index, wallet) {
  if (!wallet || !Number.isInteger(index)) return wallet
  if (!hashMigrationPromises.has(index)) {
    const promise = _migrateReadOnlyWalletHash(index, wallet)
      .finally(() => hashMigrationPromises.delete(index))
    hashMigrationPromises.set(index, promise)
  }
  return hashMigrationPromises.get(index)
}

async function _migrateReadOnlyWalletHash (index, wallet) {
  const storeInstance = store()
  const entry = storeInstance.getters['global/getVault']?.[index]
  if (!entry) return wallet

  const snapshots = {
    mainnet: entry.wallet || {},
    chipnet: entry.chipnet || {}
  }
  const migrated = []
  const activeNetwork = storeInstance.getters['global/isChipnet']
    ? 'chipnet'
    : 'mainnet'
  const now = Date.now()
  for (const [key, failedAt] of hashMigrationFailures) {
    if (now - failedAt >= HASH_MIGRATION_RETRY_MS) {
      hashMigrationFailures.delete(key)
    }
  }

  for (const network of [activeNetwork]) {
    const currentHash = snapshots[network]?.bch?.walletHash
    if (!currentHash || currentHash === wallet.xpubWalletHashFor()) continue

    const failureKey = `${index}:${network}:${currentHash}`
    const failedAt = hashMigrationFailures.get(failureKey)
    if (failedAt && Date.now() - failedAt < HASH_MIGRATION_RETRY_MS) {
      continue
    }
    if (failedAt) hashMigrationFailures.delete(failureKey)

    const readOnlyNetwork = entry.readOnly?.networks?.[network] || {}
    const lastAddressIndex = Number.isInteger(snapshots[network]?.bch?.lastAddressIndex)
      ? snapshots[network].bch.lastAddressIndex
      : -1
    const highestKnown = Math.max(
      lastAddressIndex,
      Number.isInteger(readOnlyNetwork.lastUsedDepositAddressIndex)
        ? readOnlyNetwork.lastUsedDepositAddressIndex
        : -1,
      Number.isInteger(readOnlyNetwork.lastUsedChangeAddressIndex)
        ? readOnlyNetwork.lastUsedChangeAddressIndex
        : -1
    )

    wallet.setWalletHash(network, wallet.xpubWalletHashFor())
    try {
      const discovery = await wallet.discoverAddressRange({
        network,
        gapLimit: Math.max(
          READONLY_WALLET_GAP_LIMIT,
          Math.min(highestKnown + 1, READONLY_WALLET_MAX_SCAN_LIMIT)
        ),
        maxScans: Math.max(
          READONLY_WALLET_MAX_SCAN_LIMIT,
          highestKnown + 1
        ),
        subscribe: true
      })
      if (discovery?.success !== true) {
        wallet.setWalletHash(network, currentHash)
        hashMigrationFailures.set(failureKey, Date.now())
        console.warn(
          '[ReadOnlyWallet] Legacy wallet hash migration skipped:',
          network,
          currentHash,
          discovery?.error || 'discovery_failed'
        )
        continue
      }
      hashMigrationFailures.delete(failureKey)
      migrated.push(network)
    } catch (error) {
      wallet.setWalletHash(network, currentHash)
      hashMigrationFailures.set(failureKey, Date.now())
      console.warn(
        '[ReadOnlyWallet] Legacy wallet hash migration failed:',
        network,
        currentHash,
        error
      )
    }
  }

  if (!migrated.length) return wallet

  const latestEntry = storeInstance.getters['global/getVault']?.[index] || entry
  const walletSnapshot = JSON.parse(JSON.stringify(latestEntry.wallet || {}))
  const chipnetSnapshot = JSON.parse(JSON.stringify(latestEntry.chipnet || {}))
  for (const network of migrated) {
    const target = network === 'chipnet' ? chipnetSnapshot : walletSnapshot
    if (!target.bch) target.bch = {}
    target.bch.walletHash = wallet.walletHashFor(network)
  }

  storeInstance.commit('global/updateWalletSnapshot', {
    index,
    walletSnapshot,
    chipnetSnapshot,
    name: latestEntry.name || '',
    deleted: Boolean(latestEntry.deleted)
  })
  storeInstance.commit('global/updateReadOnlyWalletConfig', {
    index,
    config: wallet.toJSON()
  })
  if (storeInstance.getters['global/getWalletIndex'] === index) {
    storeInstance.commit('global/updateCurrentWallet', index)
  }
  return wallet
}

/**
 * Whether the currently selected wallet is read-only.
 * @returns {boolean}
 */
export function isCurrentWalletReadOnly () {
  const index = store().getters['global/getWalletIndex']
  return isReadOnlyVaultEntry(store().getters['global/getVault']?.[index])
}