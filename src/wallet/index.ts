import { SlpWallet } from './slp'
import { BchWallet } from './bch'
import { LibauthHDWallet } from './bch-libauth'
import { aes256Decrypt } from 'src/utils/crypto'
import {
 encodeHdPrivateKey,
 deriveHdPublicKey,
 deriveHdPath,
 deriveHdPrivateNodeFromBip39Mnemonic,
 decodeHdPrivateKey,
 decodeHdPublicKey,
 deriveHdPathRelative,
 sha256 as libauthSha256,
 secp256k1,
 utf8ToBin,
 binToHex
} from 'bitauth-libauth-v3'
import { sha256 } from 'js-sha256' 
import { SecureStoragePlugin } from 'capacitor-secure-storage-plugin'
import { getWalletHashFromIndexAsync } from 'src/utils/wallet-storage'
import { generateMnemonic as generateBip39Mnemonic } from 'bip39'

// Matches the errors thrown by the patched capacitor-secure-storage-plugin web
// implementation when an encrypted value cannot be read on this device:
//  - SECURE_STORAGE_DECRYPT_FAILED: ciphertext does not decrypt with the key
//  - SECURE_STORAGE_KEY_MISSING: encrypted values exist but the at-rest key in
//    IndexedDB is gone (e.g. browser data cleared). The user-facing condition
//    is the same as a failed decrypt: the stored secret is unreadable.
const SECURE_STORAGE_DECRYPT_ERROR = 'SECURE_STORAGE_DECRYPT_FAILED'
const SECURE_STORAGE_KEY_MISSING_ERROR = 'SECURE_STORAGE_KEY_MISSING'

interface VaultWalletEntry {
  wallet?: { bch?: { walletHash?: string } }
  BCH?: { walletHash?: string }
}

interface VaultStore {
  getters: {
    'global/getVault': VaultWalletEntry[] | undefined
  }
}

export function isSecureStorageDecryptError (err: unknown) {
  return (err as { message?: unknown } | null | undefined)?.message === SECURE_STORAGE_DECRYPT_ERROR ||
    (err as { message?: unknown } | null | undefined)?.message === SECURE_STORAGE_KEY_MISSING_ERROR
}


const projectId = {
  mainnet: process.env.WATCHTOWER_PROJECT_ID,
  chipnet: process.env.WATCHTOWER_CHIP_PROJECT_ID
}

export class Wallet {
  declare mnemonic: string
  declare _BCH?: BchWallet
  declare _BCH_CHIP?: BchWallet
  declare _SLP?: SlpWallet
  declare _SLP_TEST?: SlpWallet

  constructor (mnemonic: string, network = 'BCH') {
    this.mnemonic = mnemonic
    if (network === 'BCH') {
      this.loadBCH()
    }
  }

  get BCH() {
    if (!this._BCH) this.loadBCH()
    return this._BCH
  }

  get BCH_CHIP() {
    if (!this._BCH_CHIP) this.loadBCH()
    return this._BCH_CHIP
  }

  get SLP() {
    if (!this._SLP) this.loadBCH()
    return this._SLP
  }

  get SLP_TEST() {
    if (!this._SLP_TEST) this.loadBCH()
    return this._SLP_TEST
  }

  loadBCH() {
    const derivationPaths = {
      bch: "m/44'/145'/0'",
      slp: "m/44'/245'/0'"
    }
    this._BCH = new BchWallet(projectId.mainnet, this.mnemonic, derivationPaths.bch) // Main BCH wallet
    this._BCH_CHIP = new BchWallet(projectId.chipnet, this.mnemonic, derivationPaths.bch, true) // Chip BCH wallet
    this._SLP = new SlpWallet(projectId.mainnet, this.mnemonic, derivationPaths.slp) // SLP wallet
    this._SLP_TEST = new SlpWallet(projectId.chipnet, this.mnemonic, derivationPaths.slp, true) // Test SLP wallet
  }

}

export async function loadWallet(network = 'BCH', index = 0) {
  // Read-only (xpub) wallets have no mnemonic; load them through the
  // read-only wallet adapter backed by a libauth-based ReadOnlyWallet.
  const {
    getVaultReadOnlyConfig,
    buildReadOnlyWallet,
    ReadOnlyWallet,
    migrateReadOnlyWalletHash
  } = await import('src/lib/readonly-wallet')
  const readOnlyConfig = getVaultReadOnlyConfig(index)
  if (readOnlyConfig) {
    const wallet = ReadOnlyWallet.fromObject(readOnlyConfig)
    await migrateReadOnlyWalletHash(index, wallet)
    return buildReadOnlyWallet(wallet)
  }
  const mnemonic = await getMnemonic(index)
  return new Wallet(mnemonic as string, network)
}


/** @type {(ReturnType<typeof loadWallet> | undefined)[]} */
const _wallets: (ReturnType<typeof loadWallet> | undefined)[] = []
export async function cachedLoadWallet(network='BCH', index = 0) {
  if (!_wallets[index]) {
    _wallets[index] = loadWallet(network, index)
  }
  return _wallets[index]
}

/**
 * Release all in-memory Wallet instances from the cache.
 *
 * Cached Wallet objects hold the mnemonic (and derived keys) in memory for
 * the app lifetime. Dropping the references allows the GC to reclaim them
 * once nothing else references them. JS strings cannot be zeroized, but
 * this prevents indefinite retention. Wallets are re-created on demand by
 * cachedLoadWallet() from secure storage after a reload.
 */
export function clearCachedWallets () {
  _wallets.length = 0
}

/**
 * Release the cached Wallet instance for a specific vault index.
 * @param {number} index - The vault index
 */
export function clearCachedWallet (index: number) {
  if (_wallets[index]) {
    _wallets[index] = undefined
  }
}

export async function loadLibauthHdWallet(index=0, chipnet=false) {
  const mnemonic = await getMnemonic(index)
  return new LibauthHDWallet(mnemonic as string, undefined, chipnet ? 'chipnet' : 'mainnet')
}


/**
 * Compute wallet hash from mnemonic and derivation path
 * Same logic as BchWallet.getWalletHash()
 * @param {string} mnemonic - The mnemonic phrase
 * @param {string} derivationPath - The derivation path (default: "m/44'/145'/0'")
 * @returns {string} The computed wallet hash
 */
export function computeWalletHash(mnemonic: string, derivationPath = "m/44'/145'/0'") {
  if (typeof mnemonic !== 'string' || mnemonic.length === 0) {
    throw new TypeError('[computeWalletHash] mnemonic must be a non-empty string')
  }
  if (typeof derivationPath !== 'string' || derivationPath.length === 0) {
    throw new TypeError('[computeWalletHash] derivationPath must be a non-empty string')
  }
  const mnemonicHash = sha256(mnemonic)
  const derivationPathHash = sha256(derivationPath)
  const walletHash = sha256(mnemonicHash + derivationPathHash)
  return walletHash
}

/**
 * Store mnemonic using wallet hash as the key
 * @param {string} mnemonic - The mnemonic phrase
 * @param {string} walletHash - The wallet hash
 * @returns {Promise<string>} The stored mnemonic
 */
export async function storeMnemonicByHash(mnemonic: string, walletHash: string) {
  const key = `mn_${walletHash}`
  await SecureStoragePlugin.set({ key, value: mnemonic })
  return mnemonic
}

/**
 * Get mnemonic using wallet hash as the key
 * @param {string} walletHash - The wallet hash
 * @returns {Promise<string|null>} The mnemonic or null if not found
 */
export async function getMnemonicByHash(walletHash: string) {
  const key = `mn_${walletHash}`
  try {
    const mnemonic = await SecureStoragePlugin.get({ key })
    return mnemonic.value
  } catch (err) {
    // Propagate decryption failures so callers can distinguish
    // "key lost/corrupted" from "not found"
    if (isSecureStorageDecryptError(err)) throw err
    return null
  }
}

/**
 * Delete mnemonic using wallet hash as the key
 * @param {string} walletHash - The wallet hash
 * @returns {Promise<void>}
 */
export async function deleteMnemonicByHash(walletHash: string) {
  const key = `mn_${walletHash}`
  await SecureStoragePlugin.remove({ key })
}

/**
 * Delete all wallet-specific data from secure storage
 * This includes mnemonic, PIN code, and all wallet-specific auth tokens
 * @param {string} walletHash - The wallet hash
 * @param {string} mnemonic - Optional mnemonic (needed to delete PIN code)
 * @param {number} index - Optional index (for old scheme cleanup if migration not completed)
 * @returns {Promise<void>}
 */
export async function deleteAllWalletData(walletHash: string, mnemonic: string | null = null, index: number | null = null) {
  if (!walletHash) {
    console.warn('[Wallet Cleanup] No wallet hash provided, skipping cleanup')
    return
  }

  // Check migration status
  let migrationCompleted = false
  try {
    const migrationFlag = await SecureStoragePlugin.get({ key: 'mnemonic_migration_completed' })
    migrationCompleted = migrationFlag?.value === 'true'
  } catch (err) {
    // Flag doesn't exist, migration not completed
  }

  // Delete mnemonic (new scheme)
  try {
    await deleteMnemonicByHash(walletHash)
  } catch (err) {
    console.warn(`[Wallet Cleanup] Error deleting mnemonic with NEW key:`, err)
  }

  // Delete mnemonic (old scheme) if migration not completed and index provided
  if (!migrationCompleted && index !== null) {
    try {
      const oldKey = index === 0 ? 'mn' : `mn${index}`
      await SecureStoragePlugin.remove({ key: oldKey })
    } catch (err) {
      console.warn(`[Wallet Cleanup] Error deleting mnemonic with OLD key:`, err)
    }
  }

  // Clean up any orphaned capacitor-secure-storage-plugin localStorage keys
  // The plugin prefixes keys with cap_sec_ when using localStorage as backend
  try {
    const newLsKey = `cap_sec_mn_${walletHash}`
    localStorage.removeItem(newLsKey)
  } catch (err) {
    // Non-critical cleanup
  }
  if (index !== null) {
    try {
      const oldLsKey = index === 0 ? 'cap_sec_mn' : `cap_sec_mn${index}`
      localStorage.removeItem(oldLsKey)
    } catch (err) {
      // Non-critical cleanup
    }
  }

  // Delete PIN code (wallet-specific keys only)
  // SECURITY: We only delete wallet-specific PIN keys, NOT the legacy 'pin' key.
  // The legacy 'pin' key may be shared by other wallets that haven't migrated yet.
  // Deleting it would cause those wallets to lose their PIN unexpectedly.
  // TODO: Implement migration to convert all legacy 'pin' keys to wallet-specific keys.
  // After migration is complete for all users, the legacy 'pin' key can be safely removed.
  if (mnemonic) {
    const pinKeys = [
      `pin-${sha256(mnemonic)}`,  // New wallet-specific format
      `pin ${mnemonic}`            // Fallback wallet-specific format
      // PRESERVED: 'pin' - legacy global key, see migration TODO above
    ]

    for (const pinKey of pinKeys) {
      try {
        await SecureStoragePlugin.remove({ key: pinKey })
      } catch (err) {
        // Key might not exist, continue
      }
    }
  }

  // Delete all wallet-specific auth tokens
  const authTokenPrefixes = [
    'ramp-p2p-auth-key',
    'paytacapos-admin-auth-key',
    'memo-auth-key',
    'asset-auth-key',
    'marketplace-arbiter-key',
    'ramp-api-customer-signer-data',
    'marketplace-api-customer-signer-data',
    'watchtower-oauth-token'
  ]

  for (const prefix of authTokenPrefixes) {
    try {
      const key = `${prefix}-${walletHash}`
      await SecureStoragePlugin.remove({ key })
    } catch (err) {
      // Key might not exist, continue
    }
  }

  // Payment Hub OAuth tokens are scoped by wallet hash AND network.
  for (const network of ['mainnet', 'chipnet']) {
    try {
      await SecureStoragePlugin.remove({ key: `payment-hub-oauth-token-${walletHash}-${network}` })
    } catch {
      // Key might not exist, continue
    }
  }
}

/**
 * Delete duplicate wallet data from secure storage
 * This is a specialized version for duplicate cleanup that does NOT delete:
 * - Mnemonic (wallet-hash-based key) - kept wallet needs it
 * - PIN code - shared with kept wallet if mnemonic is shared
 * 
 * It only deletes:
 * - Old index-based mnemonic (if migration not completed) - index-specific
 * - Wallet-specific auth tokens - these are hash-based but safe to delete for duplicate
 * 
 * @param {string} walletHash - The wallet hash (shared with kept wallet)
 * @param {number} index - The vault index of the duplicate entry
 * @returns {Promise<void>}
 */
export async function deleteDuplicateWalletData(walletHash: string, index: number | null) {
  if (!walletHash) {
    console.warn('[Duplicate Cleanup] No wallet hash provided, skipping cleanup')
    return
  }

  // Check migration status
  let migrationCompleted = false
  try {
    const migrationFlag = await SecureStoragePlugin.get({ key: 'mnemonic_migration_completed' })
    migrationCompleted = migrationFlag?.value === 'true'
  } catch (err) {
    // Flag doesn't exist, migration not completed
  }

  // IMPORTANT: Do NOT delete mnemonic (new scheme) - kept wallet needs it!
  // The mnemonic is stored with key `mn_${walletHash}`, which is shared by all
  // wallets with the same hash. Deleting it would make the kept wallet inaccessible.

  // Only delete old index-based mnemonic if migration not completed
  // This is safe because each index has its own key (mn0, mn1, etc.)
  if (!migrationCompleted && index !== null) {
    try {
      const oldKey = index === 0 ? 'mn' : `mn${index}`
      await SecureStoragePlugin.remove({ key: oldKey })
    } catch (err) {
      console.warn(`[Duplicate Cleanup] Error deleting mnemonic with OLD key:`, err)
    }
  }

  // IMPORTANT: Do NOT delete PIN code - it's shared with the kept wallet
  // If wallets share the same mnemonic, they share the same PIN.
  // Deleting it would lock out the kept wallet.

  // IMPORTANT: Do NOT delete wallet-specific auth tokens - they're shared with the kept wallet
  // Auth tokens are stored with keys like `${prefix}-${walletHash}`, so duplicates
  // share the same tokens. Deleting them would remove tokens that the kept wallet needs.
  // The kept wallet can regenerate tokens if needed, but it's safer to preserve them.
}

export async function generateMnemonic (index = 0) {
  const mnemonic = generateBip39Mnemonic(128)
  
  // Check if migration is completed
  let migrationCompleted = false
  try {
    const migrationFlag = await SecureStoragePlugin.get({ key: 'mnemonic_migration_completed' })
    migrationCompleted = migrationFlag?.value === 'true'
  } catch (err) {
    // Flag doesn't exist, migration not completed
  }
  
  // Store using new scheme (wallet hash based)
  const walletHash = computeWalletHash(mnemonic)
  await storeMnemonicByHash(mnemonic, walletHash).catch(() => {
    // Non-critical error, continue
  })
  
  // Only store using old scheme if migration not completed (for backward compatibility during transition)
  if (!migrationCompleted) {
    let key = 'mn'
    if (index !== 0) {
      key = key + index
    }
    try {
      await SecureStoragePlugin.set({ key: key, value: mnemonic })
    } catch (err) {
      // Non-critical error, continue
      console.warn('Failed to store mnemonic using old scheme:', err)
    }
  }
  
  return mnemonic
}

export async function storeMnemonic (mnemonic: string, walletHashOrIndex: string | number = 0) {
  // Check if migration is completed
  let migrationCompleted = false
  try {
    const migrationFlag = await SecureStoragePlugin.get({ key: 'mnemonic_migration_completed' })
    migrationCompleted = migrationFlag?.value === 'true'
  } catch (err) {
    // Flag doesn't exist, migration not completed
  }

  let walletHash
  
  // Check if walletHashOrIndex is a wallet hash (string, typically 64 chars hex)
  if (typeof walletHashOrIndex === 'string' && walletHashOrIndex.length >= 32) {
    walletHash = walletHashOrIndex
  } else {
    // Index provided - compute wallet hash from mnemonic
    walletHash = computeWalletHash(mnemonic)
  }
  
  // Store using new scheme (wallet hash based)
  await storeMnemonicByHash(mnemonic, walletHash)
  
  // Only store using old scheme if migration not completed (for backward compatibility during transition)
  // Only do this when we have the correct index (number) — never when given a wallet hash string,
  // since we can't determine the correct old-scheme key from a hash alone.
  if (!migrationCompleted && typeof walletHashOrIndex === 'number') {
    const index = walletHashOrIndex
    let oldKey = 'mn'
    if (index !== 0) {
      oldKey = oldKey + index
    }
    try {
      await SecureStoragePlugin.set({ key: oldKey, value: mnemonic })
    } catch (err) {
      // Non-critical error, continue
      console.warn('Failed to store mnemonic using old scheme:', err)
    }
  }

  return mnemonic
}

/**
 * Get mnemonic by wallet hash or index
 * 
 * POST-MIGRATION PATTERN:
 * - Mnemonic storage is wallet-hash-based (keys: mn_${walletHash})
 * - Vault structure is index-based (array: vault[0], vault[1], ...)
 * - This function bridges the gap: accepts either wallet hash or index
 * 
 * When index is provided post-migration:
 *   1. Looks up wallet hash from vault[index]
 *   2. Retrieves mnemonic using wallet hash
 * 
 * When wallet hash is provided:
 *   - Directly retrieves mnemonic using wallet hash
 * 
 * @param {string|number} walletHashOrIndex - Wallet hash (string) or vault index (number)
 * @returns {Promise<string|null>} The mnemonic or null if not found
 */
export async function getMnemonic (walletHashOrIndex: string | number = 0) {
  // Check if migration is completed
  let migrationCompleted = false
  try {
    const migrationFlag = await SecureStoragePlugin.get({ key: 'mnemonic_migration_completed' })
    migrationCompleted = migrationFlag?.value === 'true'
  } catch (err) {
    // Flag doesn't exist, migration not completed
  }

  // If migration is completed, only use new scheme
  if (migrationCompleted) {
    // If it's a wallet hash (string, typically 64 chars hex)
    if (typeof walletHashOrIndex === 'string' && walletHashOrIndex.length >= 32) {
      const mnemonic = await getMnemonicByHash(walletHashOrIndex)
      if (mnemonic) {
        return mnemonic
      }
      return null
    }
    
    // If index provided but migration completed, convert to wallet hash using helper
    const index = typeof walletHashOrIndex === 'number' ? walletHashOrIndex : 0
    try {
      const walletHash = await getWalletHashFromIndexAsync(index)
      
      if (walletHash) {
        const mnemonic = await getMnemonicByHash(walletHash)
        if (mnemonic) {
          return mnemonic
        }
        return null
      } else {
        return null
      }
    } catch (err) {
      console.error(`[Mnemonic Retrieval] Error getting wallet hash from vault for index ${index}:`, err)
      return null
    }
  }

  // Migration not completed - use backward compatible logic
  // If it's a wallet hash (string, typically 64 chars hex)
  if (typeof walletHashOrIndex === 'string' && walletHashOrIndex.length >= 32) {
    const mnemonic = await getMnemonicByHash(walletHashOrIndex)
    if (mnemonic) {
      return mnemonic
    }
    // If not found with new scheme, fall through to try old scheme
  }

  // Also try new scheme for index-based lookups even before migration is flagged.
  // Wallets imported via the restore flow store mnemonics using the new (hash-based)
  // scheme only, so the old index-based keys won't exist. Without this fallback,
  // getMnemonic(index) would return null immediately after import, causing the
  // transaction page to load a broken wallet with zero balance.
  if (typeof walletHashOrIndex === 'number') {
    try {
      const walletHash = await getWalletHashFromIndexAsync(walletHashOrIndex)
      if (walletHash) {
        const mnemonic = await getMnemonicByHash(walletHash)
        if (mnemonic) {
          return mnemonic
        }
      }
    } catch (err) {
      if (isSecureStorageDecryptError(err)) throw err
      // Non-critical, continue to old scheme fallback
    }
  }

  // Otherwise treat as index (backward compatibility)
  const index = typeof walletHashOrIndex === 'number' ? walletHashOrIndex : 0
  let mnemonic: string | { value: string } | null = null
  let oldKey = 'mn'

  if (index !== 0) {
    oldKey = oldKey + index
  }
  try {
    // For versions up to v0.9.1 that used to have aes256-encrypted mnemonic
    const secretKey = await SecureStoragePlugin.get({ key: 'sk' })
    const encryptedMnemonic = await SecureStoragePlugin.get({ key: oldKey })
    mnemonic = aes256Decrypt(secretKey.value, encryptedMnemonic.value)
  } catch (err) {
    if (isSecureStorageDecryptError(err)) throw err
    try {
      mnemonic = await SecureStoragePlugin.get({ key: oldKey })
      mnemonic = mnemonic.value
    } catch (err) {
      if (isSecureStorageDecryptError(err)) throw err
      // Not found
    }
  }
  
  // Attempt lazy migration when old key is accessed
  if (mnemonic) {
    try {
      const walletHash = computeWalletHash(mnemonic as string)
      await storeMnemonicByHash(mnemonic as string, walletHash)
      // Confirmed stored under the new scheme; remove the legacy key so only
      // one copy of the mnemonic remains (dedupe) and the legacy aes256/plain
      // value is dropped (its "sk" key offers no protection in the same store).
      await SecureStoragePlugin.remove({ key: oldKey }).catch(() => {
        // Non-critical error, continue
      })
    } catch (err) {
      // Non-critical error, continue (legacy key kept as fallback if store fails)
    }
  }
  
  return mnemonic as string | null
}

/**
 * Read the mnemonic stored under the legacy index-based key (`mn`, `mn<index>`).
 *
 * Deliberately ignores the `mnemonic_migration_completed` flag: that flag can be
 * set without anything being migrated (see migrateMnemonicsToWalletHash when the
 * vault is empty), which would otherwise make wallets unreachable even though
 * their mnemonic is still present. Callers MUST verify that the mnemonic matches
 * the wallet being recovered (wallet hash check) before trusting it.
 *
 * @param {number} index - Legacy vault index
 * @returns {Promise<string|null>} The mnemonic, or null when no legacy key exists
 */
export async function getMnemonicByIndexLegacy (index = 0) {
  const key = index === 0 ? 'mn' : `mn${index}`
  try {
    // Versions up to v0.9.1 stored the mnemonic aes256-encrypted with key 'sk'
    const secretKey = await SecureStoragePlugin.get({ key: 'sk' })
    const encryptedMnemonic = await SecureStoragePlugin.get({ key })
    return aes256Decrypt(secretKey.value, encryptedMnemonic.value)
  } catch (err) {
    if (isSecureStorageDecryptError(err)) throw err
    try {
      const mnemonic = await SecureStoragePlugin.get({ key })
      return mnemonic?.value || null
    } catch (fallbackErr) {
      if (isSecureStorageDecryptError(fallbackErr)) throw fallbackErr
      return null
    }
  }
}

export async function setPin (mnemonic: string, pin: string) {
  await SecureStoragePlugin.set({ key: `pin-${sha256(mnemonic)}`, value: pin })
  await SecureStoragePlugin.remove({ key: `pin ${mnemonic}` }).catch(() => {})
}

export async function removePin (mnemonic: string) {
  await SecureStoragePlugin.remove({ key: `pin-${sha256(mnemonic)}` })
  await SecureStoragePlugin.remove({ key: `pin ${mnemonic}` }).catch(() => {})
}

/**
 * Retrieve the PIN for a wallet, migrating legacy storage keys.
 *
 * The legacy `pin ${mnemonic}` key embeds the raw mnemonic in the key name,
 * exposing it via keychain/storage metadata. When encountered, its value is
 * migrated to the hashed `pin-${sha256(mnemonic)}` key and the legacy key is
 * deleted. The oldest global 'pin' key is read-only (shared with unmigrated
 * wallets) and is never deleted here.
 *
 * @param {string} mnemonic - The wallet mnemonic
 * @returns {Promise<string|null>} The PIN or null if not found
 */
export async function getPin (mnemonic: string) {
  const pinKey = `pin-${sha256(mnemonic)}`

  try {
    const pin = await SecureStoragePlugin.get({ key: pinKey })
    if (pin?.value) return pin.value
  } catch (err) {
    if (isSecureStorageDecryptError(err)) throw err
  }

  try {
    const legacyPin = await SecureStoragePlugin.get({ key: `pin ${mnemonic}` })
    if (legacyPin?.value) {
      await SecureStoragePlugin.set({ key: pinKey, value: legacyPin.value }).catch(() => {})
      await SecureStoragePlugin.remove({ key: `pin ${mnemonic}` }).catch(() => {})
      return legacyPin.value
    }
  } catch (err) {
    if (isSecureStorageDecryptError(err)) throw err
  }

  try {
    const pin = await SecureStoragePlugin.get({ key: 'pin' })
    if (pin?.value) return pin.value
  } catch (err) {
    if (isSecureStorageDecryptError(err)) throw err
  }

  return null
}

/**
 * Check if PIN exists for a wallet
 * @param {string|number} walletHashOrIndex - Wallet hash (string) or vault index (number)
 * @returns {Promise<boolean>} True if PIN exists, false otherwise
 */
export async function pinExists (walletHashOrIndex = 0) {
  try {
    const mnemonic = await getMnemonic(walletHashOrIndex)
    if (!mnemonic) {
      return false
    }

    const pin = await getPin(mnemonic)
    return typeof pin === 'string' && pin.length >= 6
  } catch (error) {
    console.error('[pinExists] Error checking PIN existence:', error)
    return false
  }
}


export async function deleteMnemonic (walletHashOrIndex: string | number) {
  // Check if migration is completed
  let migrationCompleted = false
  try {
    const migrationFlag = await SecureStoragePlugin.get({ key: 'mnemonic_migration_completed' })
    migrationCompleted = migrationFlag?.value === 'true'
  } catch (err) {
    // Flag doesn't exist, migration not completed
  }

  // If it's a wallet hash (string, typically 64 chars hex)
  if (typeof walletHashOrIndex === 'string' && walletHashOrIndex.length >= 32) {
    // Delete using wallet hash
    await deleteMnemonicByHash(walletHashOrIndex).catch(() => {
      // Non-critical error, continue
    })
    
    // Only delete from old scheme if migration not completed
    if (!migrationCompleted) {
      // Try to find and delete from old scheme by computing hash and checking vault
      // This is complex, so we'll skip it for now since old keys will be cleaned up eventually
    }
    return
  }
  
  // Index provided
  if (migrationCompleted) {
    // Migration completed - cannot delete by index alone, need wallet hash
    // Try to get wallet hash from vault
    try {
      const useStore = (await import('src/store')).default
      const store: VaultStore = useStore()
      const vault = store.getters['global/getVault']
      const index = typeof walletHashOrIndex === 'number' ? walletHashOrIndex : 0
      const wallet = vault && vault[index]
      const walletHash = wallet?.wallet?.bch?.walletHash || wallet?.BCH?.walletHash
      
      if (walletHash) {
        await deleteMnemonicByHash(walletHash).catch(() => {
          // Non-critical error, continue
        })
      }
    } catch (err) {
      console.error(`[Mnemonic Deletion] Error getting wallet hash from vault:`, err)
    }
    return
  }
  
  // Migration not completed - delete from both old and new schemes
  const index = typeof walletHashOrIndex === 'number' ? walletHashOrIndex : 0
  let oldKey = 'mn'
  if (index !== 0) {
    oldKey = oldKey + index
  }
  try {
    await SecureStoragePlugin.remove({ key: oldKey })
  } catch (err) {
    // Non-critical error, continue
  }
}

export async function getHdKeys ({ vaultIndex = 0 }: { vaultIndex?: number }) {
    const mnemonic = await getMnemonic(vaultIndex)
    // @ts-expect-error neither loaded wallet type has a wallet property, so this throws a TypeError below
    const { wallet } = await loadWallet('BCH', vaultIndex)
    const node = deriveHdPath(
      deriveHdPrivateNodeFromBip39Mnemonic(
        mnemonic as string
      ),
      wallet.bch.derivationPath,
    );
    const { hdPrivateKey } = encodeHdPrivateKey({ network: 'mainnet', node })
    const { hdPublicKey } = deriveHdPublicKey(hdPrivateKey);
    return { hdPrivateKey, hdPublicKey }
}

export function signMessageWithHdPrivateKey ({ hdPrivateKey, addressIndex, message, hex = false }: { hdPrivateKey: string, addressIndex: string, message: string, hex?: boolean }) {
 const decodedHdPrivateKey = decodeHdPrivateKey(hdPrivateKey)
 if (typeof decodedHdPrivateKey === 'string') throw new Error(decodedHdPrivateKey)
 const { privateKey } = deriveHdPathRelative(decodedHdPrivateKey.node, addressIndex)
 const messageHash = libauthSha256.hash(utf8ToBin(message))
 const schnorr = secp256k1.signMessageHashSchnorr(privateKey, messageHash)
 if (typeof schnorr === 'string') throw new Error(schnorr)
 const der = secp256k1.signMessageHashDER(privateKey, messageHash)
 if (typeof der === 'string') throw new Error(der)
 if (hex) {
   return { schnorr: binToHex(schnorr), der: binToHex(der) }
 }
 return { schnorr, der }
}

export { Address } from 'watchtower-cash-js';
