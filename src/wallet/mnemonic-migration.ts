import { Capacitor } from '@capacitor/core'
import { SecureStoragePlugin } from 'capacitor-secure-storage-plugin'
import { computeWalletHash, isSecureStorageDecryptError } from './index'
import { validateMnemonic, wordlists } from 'bip39'
import { isNativeMigrationPlatform, isWebPlatform } from './secure-storage-migration'
import { aes256Decrypt } from '../utils/crypto'
import { recordWalletDiagnostic } from '../utils/debug-logger'

const MIGRATION_FLAG_KEY = 'mnemonic_migration_completed'

interface MigrationOptions {
  platform?: string
  getVault?: (() => unknown[] | null | undefined) | undefined
}

interface VaultStore {
  getters: {
    'global/getVault': unknown[] | undefined
  }
}

declare global {
  interface Window {
    forceMnemonicMigration?: typeof forceRemigration
    checkMnemonicMigrationStatus?: typeof checkMigrationStatus
  }
}

/**
 * Read a secure-storage entry while keeping "absent" distinct from
 * "present but unreadable".
 *
 * Only the errors the patched web plugin throws for undecryptable data are
 * fatal (`SECURE_STORAGE_DECRYPT_FAILED`, `SECURE_STORAGE_KEY_MISSING`). The
 * native keystores reject with their own messages ("Item with given key does
 * not exist", "error"), which stay classified as absent/retry so Android and
 * iOS control flow is unchanged.
 */
async function readSecureValue (key: string) {
  try {
    const result = await SecureStoragePlugin.get({ key })
    return { value: result?.value ?? null, fatal: false, error: null }
  } catch (err) {
    if (isSecureStorageDecryptError(err)) {
      return { value: null, fatal: true, error: err }
    }
    return { value: null, fatal: false, error: null }
  }
}

/**
 * Read the legacy index-keyed mnemonic (`mn`, `mn0`, `mn<index>`), including
 * the aes256-encrypted layout used before v0.9.1.
 */
async function readLegacyMnemonicAt (index: number, keyOverride?: string) {
  const candidateKeys = keyOverride
    ? [keyOverride]
    : index === 0 ? ['mn', 'mn0'] : [`mn${index}`]
  const defaultOldKey = candidateKeys[0]

  const secretKey = await readSecureValue('sk')
  if (secretKey.fatal) return { fatal: true, error: secretKey.error, oldKey: defaultOldKey }

  for (const oldKey of candidateKeys) {
    const stored = await readSecureValue(oldKey)
    if (stored.fatal) return { fatal: true, error: stored.error, oldKey }
    if (!stored.value) continue

    if (secretKey.value) {
      try {
        return { mnemonic: aes256Decrypt(secretKey.value, stored.value), oldKey }
      } catch {
        // The value is already plaintext (written after the aes256 layout).
      }
    }
    return { mnemonic: stored.value, oldKey }
  }
  return { mnemonic: null, oldKey: defaultOldKey }
}

interface NativeRecoveryOptions {
  authenticate: () => Promise<void>
  canRecover: (hash: string) => boolean
  restore: (mnemonic: string, hash: string) => Promise<void>
}

const MISSING_KEY_MESSAGE = 'Item with given key does not exist'

function isMissingKeyError (error: unknown) {
  const message = error instanceof Error
    ? error.message
    : (typeof error === 'string' ? error : '')
  return message === MISSING_KEY_MESSAGE
}

async function listNativeKeys () {
  const result = await SecureStoragePlugin.keys()
  if (!Array.isArray(result?.value)) throw new Error('Cannot list native storage')
  return new Set(result.value)
}

interface NativeKeyDetectionOptions {
  platform?: string
}

/**
 * Report whether native secure storage contains mnemonic-shaped keys without
 * reading or exposing any secret values. Used when local wallet metadata is
 * missing so setup can offer recovery instead of wallet creation.
 */
export async function detectNativeWalletKeys (options: NativeKeyDetectionOptions = {}) {
  const platform = options.platform || Capacitor.getPlatform()
  if (!isNativeMigrationPlatform(platform)) {
    return {
      status: 'unavailable' as const,
      platform,
      reason: 'not-native',
      hashedCount: 0,
      legacyCount: 0
    }
  }

  try {
    const keys = await listNativeKeys()
    let hashedCount = 0
    let legacyCount = 0
    for (const key of keys) {
      if (/^mn_[a-f0-9]{64}$/.test(key)) {
        hashedCount++
      } else if (/^mn(?:0|[1-9]\d*)?$/.test(key)) {
        legacyCount++
      }
    }
    return {
      status: hashedCount + legacyCount > 0 ? 'found' as const : 'none' as const,
      platform,
      hashedCount,
      legacyCount
    }
  } catch {
    return {
      status: 'unavailable' as const,
      platform,
      reason: 'keys-failed',
      hashedCount: 0,
      legacyCount: 0
    }
  }
}

interface NativeRecoverableDetectionOptions {
  platform?: string
  canRecover: (walletHash: string) => boolean
}

/**
 * Report whether native secure storage contains at least one mnemonic that is
 * not already present in the vault and can therefore be recovered. Hashed keys
 * are matched by name; legacy keys are validated and hashed without exposing
 * their values.
 */
export async function detectRecoverableNativeWallets (options: NativeRecoverableDetectionOptions) {
  const platform = options.platform || Capacitor.getPlatform()
  if (!isNativeMigrationPlatform(platform)) {
    return { status: 'unavailable' as const, platform, reason: 'not-native', recoverable: false }
  }

  try {
    const keys = await listNativeKeys()
    for (const key of keys) {
      const hashed = /^mn_([a-f0-9]{64})$/.exec(key)
      if (hashed) {
        const walletHash = hashed[1]
        if (walletHash && options.canRecover(walletHash)) {
          return { status: 'found' as const, platform, recoverable: true }
        }
        continue
      }

      const legacy = /^mn(?:0|([1-9]\d*))?$/.exec(key)
      if (!legacy) continue
      const stored = await readLegacyMnemonicAt(Number(legacy[1] || 0), key)
      if (stored.fatal || !stored.mnemonic) continue
      if (!validateMnemonic(stored.mnemonic, wordlists.EN)) continue
      if (options.canRecover(computeWalletHash(stored.mnemonic))) {
        return { status: 'found' as const, platform, recoverable: true }
      }
    }
    return { status: 'none' as const, platform, recoverable: false }
  } catch {
    return { status: 'unavailable' as const, platform, reason: 'keys-failed', recoverable: false }
  }
}

async function readNativeKey (key: string) {
  try {
    const result = await SecureStoragePlugin.get({ key })
    return { status: 'present' as const, value: typeof result?.value === 'string' ? result.value : '' }
  } catch (error) {
    if (isMissingKeyError(error)) return { status: 'missing' as const }
    return { status: 'error' as const }
  }
}

async function ensureLegacyHashCopy (target: string, mnemonic: string, canRecover: () => boolean) {
  const existing = await readNativeKey(target)
  if (existing.status === 'present') {
    return existing.value === mnemonic
  }
  if (existing.status !== 'missing') return false

  const currentKeys = await listNativeKeys()
  if (currentKeys.has(target)) {
    const concurrent = await readNativeKey(target)
    return concurrent.status === 'present' && concurrent.value === mnemonic
  }

  const preWrite = await readNativeKey(target)
  if (preWrite.status === 'present') {
    return preWrite.value === mnemonic
  }
  if (preWrite.status !== 'missing' || !canRecover()) return false

  await SecureStoragePlugin.set({ key: target, value: mnemonic })
  const verified = await readNativeKey(target)
  return verified.status === 'present' && verified.value === mnemonic
}

export async function recoverNativeWallets (options: NativeRecoveryOptions) {
  if (!isNativeMigrationPlatform()) throw new Error('Native storage required')
  await options.authenticate()
  const knownKeys = await listNativeKeys()

  let recovered = 0
  let failed = 0
  for (const key of [...knownKeys]) {
    const hashed = /^mn_([a-f0-9]{64})$/.exec(key)
    const legacy = /^mn(?:0|([1-9]\d*))?$/.exec(key)
    if (!hashed && !legacy) continue
    try {
      let mnemonic: string | null = null
      if (hashed) {
        const stored = await readNativeKey(key)
        if (stored.status === 'present') mnemonic = stored.value
      } else {
        const stored = await readLegacyMnemonicAt(Number(legacy?.[1] || 0), key)
        mnemonic = stored.fatal ? null : (stored.mnemonic ?? null)
      }
      if (!mnemonic || !validateMnemonic(mnemonic, wordlists.EN)) {
        failed++
        continue
      }

      const hash = computeWalletHash(mnemonic)
      if (hashed && hashed[1] !== hash) {
        failed++
        continue
      }
      if (!options.canRecover(hash)) continue

      if (legacy) {
        const target = `mn_${hash}`
        if (knownKeys.has(target)) continue
        const copied = await ensureLegacyHashCopy(
          target,
          mnemonic,
          () => options.canRecover(hash)
        )
        if (!copied) {
          failed++
          continue
        }
        knownKeys.add(target)
      }

      await options.restore(mnemonic, hash)
      recovered++
    } catch {
      failed++
    }
  }
  recordWalletDiagnostic('native_wallet_recovery_result', {
    source: 'native-storage',
    recovered,
    failed
  })
  return { recovered, failed }
}

/**
 * Migrate mnemonics from index-based keys to wallet-hash-based keys.
 *
 * Safe to run on every boot: it is driven by the legacy keys themselves, not by
 * version numbers. It never deletes a legacy key until the hash key has been
 * written and read back, and it never writes the completion flag while any
 * stored value is unreadable.
 *
 * @param {object} options
 * @param {string} [options.platform] - Override Capacitor.getPlatform() (tests)
 * @param {() => Array} [options.getVault] - Vault getter, used to preserve the
 *   0.27.2 no-vault behaviour on native only
 * @returns {Promise<{status: string, migrated?: number}>}
 */
export async function migrateMnemonicsToWalletHash (options: MigrationOptions = {}) {
  const platform = options.platform || Capacitor.getPlatform()
  const getVault = options.getVault

  // Check if migration already completed
  const flag = await readSecureValue(MIGRATION_FLAG_KEY)
  if (flag.fatal) {
    console.error('[Mnemonic Migration] Stored secrets are unreadable; leaving storage untouched:', flag.error)
    recordWalletDiagnostic('mnemonic_migration_unreadable', { platform, reason: 'flag-unreadable' })
    return { status: 'unreadable' }
  }

  if (flag.value === 'true') {
    let foundUnmigrated = false
    let checkedCount = 0

    for (let checkIndex = 0; checkIndex < 100; checkIndex++) {
      const read = await readLegacyMnemonicAt(checkIndex)
      if (read.fatal) {
        console.error('[Mnemonic Migration] Stored secrets are unreadable; leaving storage untouched:', read.error)
        recordWalletDiagnostic('mnemonic_migration_unreadable', { platform, reason: 'legacy-unreadable' })
        return { status: 'unreadable' }
      }
      if (!read.mnemonic) continue

      checkedCount++
      if (!validateMnemonic(read.mnemonic, wordlists.EN)) {
        console.error(`[Mnemonic Migration] Stored mnemonic at index ${checkIndex} is corrupt; leaving storage untouched`)
        recordWalletDiagnostic('mnemonic_migration_unreadable', { platform, reason: 'legacy-corrupt' })
        return { status: 'unreadable' }
      }
      const walletHash = computeWalletHash(read.mnemonic)
      const newMnemonicData = await readSecureValue(`mn_${walletHash}`)
      if (newMnemonicData.fatal) {
        console.error('[Mnemonic Migration] Stored secrets are unreadable; leaving storage untouched:', newMnemonicData.error)
        recordWalletDiagnostic('mnemonic_migration_unreadable', { platform, reason: 'hash-unreadable' })
        return { status: 'unreadable' }
      }
      if (newMnemonicData.value && !validateMnemonic(newMnemonicData.value, wordlists.EN)) {
        console.error(`[Mnemonic Migration] Stored mnemonic for ${walletHash} is corrupt; leaving storage untouched`)
        recordWalletDiagnostic('mnemonic_migration_unreadable', { platform, reason: 'hash-corrupt' })
        return { status: 'unreadable' }
      }
      if (!newMnemonicData.value) {
        foundUnmigrated = true
        break
      }
    }

    if (!foundUnmigrated && checkedCount > 0) {
      return { status: 'already-migrated' }
    }
    if (!foundUnmigrated) {
      // Nothing readable to migrate; keep the flag as-is.
      return { status: 'nothing-to-migrate' }
    }

    try {
      await SecureStoragePlugin.remove({ key: MIGRATION_FLAG_KEY })
    } catch (err) {
      console.error('[Mnemonic Migration] Error clearing migration flag:', err)
    }
  }

  // Preserve v0.27.2 native behaviour exactly: without a vault, mark the
  // migration complete instead of scanning (and writing) secure storage.
  if (!isWebPlatform(platform)) {
    const vault = typeof getVault === 'function' ? getVault() : null
    if (!vault || vault.length === 0) {
      try {
        await SecureStoragePlugin.set({ key: MIGRATION_FLAG_KEY, value: 'true' })
      } catch (err) {
        console.error('[Mnemonic Migration] Error setting migration flag:', err)
      }
      return { status: 'no-vault' }
    }
  }

  let migratedCount = 0
  let errorCount = 0

  // Try to migrate all possible indices (0-100 should be enough)
  // We check indices because vault might have gaps or deleted entries
  for (let index = 0; index < 100; index++) {
    const read = await readLegacyMnemonicAt(index)
    if (read.fatal) {
      console.error('[Mnemonic Migration] Stored secrets are unreadable; aborting without writing the flag:', read.error)
      recordWalletDiagnostic('mnemonic_migration_unreadable', { platform, reason: 'legacy-unreadable' })
      return { status: 'unreadable' }
    }
    if (!read.mnemonic) continue

    const { mnemonic, oldKey } = read
    if (!validateMnemonic(mnemonic, wordlists.EN)) {
      console.error(`[Mnemonic Migration] Stored mnemonic at index ${index} is corrupt; aborting without writing the flag`)
      recordWalletDiagnostic('mnemonic_migration_unreadable', { platform, reason: 'legacy-corrupt' })
      return { status: 'unreadable' }
    }
    const walletHash = computeWalletHash(mnemonic)
    const newKey = `mn_${walletHash}`

    // Check if already migrated (new key exists)
    const existingMnemonic = await readSecureValue(newKey)
    if (existingMnemonic.fatal) {
      console.error('[Mnemonic Migration] Stored secrets are unreadable; aborting without writing the flag:', existingMnemonic.error)
      recordWalletDiagnostic('mnemonic_migration_unreadable', { platform, reason: 'hash-unreadable' })
      return { status: 'unreadable' }
    }
    if (existingMnemonic.value && !validateMnemonic(existingMnemonic.value, wordlists.EN)) {
      console.error(`[Mnemonic Migration] Stored mnemonic for ${walletHash} is corrupt; aborting without writing the flag`)
      recordWalletDiagnostic('mnemonic_migration_unreadable', { platform, reason: 'hash-corrupt' })
      return { status: 'unreadable' }
    }
    if (existingMnemonic.value) continue

    // Store mnemonic using new scheme
    try {
      await SecureStoragePlugin.set({ key: newKey, value: mnemonic })
    } catch (storeErr) {
      console.error(`[Mnemonic Migration] Error storing mnemonic with NEW key ${newKey}:`, storeErr)
      errorCount++
      continue
    }

    // Verify before dropping the legacy copy.
    const verified = await readSecureValue(newKey)
    if (verified.fatal) {
      console.error('[Mnemonic Migration] Stored secrets are unreadable; aborting without writing the flag:', verified.error)
      recordWalletDiagnostic('mnemonic_migration_unreadable', { platform, reason: 'verify-unreadable' })
      return { status: 'unreadable' }
    }
    if (verified.value !== mnemonic) {
      console.error(`[Mnemonic Migration] Verification failed: Stored mnemonic doesn't match for index ${index}`)
      errorCount++
      continue
    }

    migratedCount++
    // Verified under the new scheme; remove the legacy key so only one
    // copy of the mnemonic remains (dedupe).
    await SecureStoragePlugin.remove({ key: oldKey }).catch(() => {})
  }

  // Mark migration as completed ONLY if every migration attempt succeeded.
  // If any error occurred, leave the flag unset so the legacy index-based keys
  // remain valid and getMnemonic() can still fall back to them. Setting the flag
  // despite errors makes those wallets look like they have no mnemonic.
  if (errorCount > 0) {
    console.error(`[Mnemonic Migration] ${errorCount} error(s) during migration; not marking migration complete.`)
    recordWalletDiagnostic('mnemonic_migration_partial', { platform, migrated: migratedCount, errorCount })
    return { status: 'partial', migrated: migratedCount }
  }
  try {
    await SecureStoragePlugin.set({ key: MIGRATION_FLAG_KEY, value: 'true' })
    if (migratedCount === 0) {
      console.warn('[Mnemonic Migration] WARNING: No mnemonics were found to migrate!')
    }
  } catch (error) {
    console.error('[Mnemonic Migration] Error setting migration flag:', error)
  }
  return { status: 'ok', migrated: migratedCount }
}

/**
 * Force re-migration by clearing the migration flag and running migration immediately
 * Useful for debugging or if migration needs to be re-run
 */
export async function forceRemigration() {
  try {
    await SecureStoragePlugin.remove({ key: MIGRATION_FLAG_KEY })
    // Native keeps its no-vault short-circuit, so hand it the live vault.
    let getVault: (() => unknown[] | undefined) | undefined
    try {
      const { default: useStore } = await import('src/store')
      const store: VaultStore = useStore()
      getVault = () => store.getters['global/getVault']
    } catch (err) {
      console.warn('[Mnemonic Migration] Could not read the vault:', err)
    }
    // Run migration immediately
    await migrateMnemonicsToWalletHash({ getVault })
    return true
  } catch (err) {
    console.error('[Mnemonic Migration] Error during forced re-migration:', err)
    return false
  }
}

/**
 * Check migration status
 */
export async function checkMigrationStatus() {
  try {
    const completed = await SecureStoragePlugin.get({ key: MIGRATION_FLAG_KEY })
    return completed?.value === 'true'
  } catch {
    return false
  }
}

// Make forceRemigration available globally for debugging (dev builds only)
if (
  typeof window !== 'undefined' &&
  Boolean(process.env.DEV) &&
  process.env.NODE_ENV === 'development'
) {
  window.forceMnemonicMigration = forceRemigration
  window.checkMnemonicMigrationStatus = checkMigrationStatus
}
