import localforage from 'localforage'
import { recordWalletDiagnostic } from '../debug-logger'

const ROLLBACK_FLAG = 'vuex-rollback-done'
export const VUEX_STORAGE_KEY = 'vuex'
export const VUEX_BACKUP_KEY = 'vuex_backup'
export const VUEX_SCHEMA_VERSION_KEY = 'vuex_schema_version'
export const VUEX_STATE_SCHEMA_VERSION = 2

const VAULT_BACKUP_GLOBAL_FIELDS = [
  'vault',
  'walletIndex',
  'wallets',
  'chipnet__wallets'
]

const lastBackupSignatures = new WeakMap()

function isPlainObject (value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function sanitizeWalletRecords (wallets) {
  if (!isPlainObject(wallets)) return wallets
  const sanitized = {}
  for (const [type, wallet] of Object.entries(wallets)) {
    if (!isPlainObject(wallet)) {
      sanitized[type] = wallet
      continue
    }
    const copy = { ...wallet }
    if (Array.isArray(wallet.walletAddresses)) {
      copy.walletAddresses = wallet.walletAddresses.map(entry => {
        if (!isPlainObject(entry)) return entry
        const safeEntry = { ...entry }
        delete safeEntry.wif
        return safeEntry
      })
    }
    sanitized[type] = copy
  }
  return sanitized
}

function resolveStorage (storage) {
  if (storage) return storage
  try {
    if (typeof window !== 'undefined' && window.localStorage) return window.localStorage
    if (typeof globalThis !== 'undefined' && globalThis.localStorage) return globalThis.localStorage
  } catch {
    // Accessing localStorage can throw in restricted WebViews.
  }
  return null
}

function getEntryWalletHash (entry) {
  if (!isPlainObject(entry)) return null
  const hash = entry.wallet?.bch?.walletHash ||
    entry.wallet?.BCH?.walletHash ||
    entry.BCH?.walletHash ||
    entry.bch?.walletHash ||
    entry.walletHash
  if (typeof hash !== 'string') return null
  const trimmed = hash.trim()
  return trimmed || null
}

function isUsableVaultEntry (entry) {
  return isPlainObject(entry) && entry.deleted !== true && Boolean(getEntryWalletHash(entry))
}

export function restoreAddressBookkeeping (bchWalletsInfo, chipnetWalletsInfo, previous) {
  if (!previous) return
  const restore = (rebuilt, saved) => {
    if (!rebuilt || !saved || !saved.walletHash) return
    if (String(rebuilt.walletHash || '').trim() !== saved.walletHash) return
    const savedIndex = Number(saved.lastAddressIndex)
    if (!Number.isFinite(savedIndex)) return
    rebuilt.lastAddress = saved.lastAddress || rebuilt.lastAddress
    rebuilt.lastChangeAddress = saved.lastChangeAddress || rebuilt.lastChangeAddress
    rebuilt.lastAddressIndex = savedIndex
  }
  restore(bchWalletsInfo?.bch, previous.mainnet?.bch)
  restore(bchWalletsInfo?.slp, previous.mainnet?.slp)
  restore(chipnetWalletsInfo?.bch, previous.chipnet?.bch)
  restore(chipnetWalletsInfo?.slp, previous.chipnet?.slp)
}

export function assertVaultRestoreCommitAllowed (options = {}) {
  if (typeof options.canCommit === 'function' && !options.canCommit()) {
    throw new Error('Recovery cancelled')
  }
}

/**
 * Validate and repair persisted Vuex state before it is handed to
 * store.replaceState(). The version parameter allows future schema migrations
 * to run against old payloads instead of only accepting the current shape.
 */
export function validateAndRepairVuexState (rawState, options = {}) {
  const issues = []
  const migrations = []
  const schemaVersion = Number.isInteger(options.schemaVersion) && options.schemaVersion > 0
    ? options.schemaVersion
    : 1

  if (!isPlainObject(rawState)) {
    return { valid: false, state: null, issues: ['root-not-object'], migrations, schemaVersion }
  }

  const globalState = rawState.global
  if (!isPlainObject(globalState)) {
    return { valid: false, state: null, issues: ['global-missing'], migrations, schemaVersion }
  }

  if (!Array.isArray(globalState.vault)) {
    return { valid: false, state: null, issues: ['vault-not-array'], migrations, schemaVersion }
  }

  if (globalState.wallets !== undefined && !isPlainObject(globalState.wallets)) {
    return { valid: false, state: null, issues: ['wallets-not-object'], migrations, schemaVersion }
  }

  if (globalState.chipnet__wallets !== undefined && !isPlainObject(globalState.chipnet__wallets)) {
    return { valid: false, state: null, issues: ['chipnet-wallets-not-object'], migrations, schemaVersion }
  }

  if (schemaVersion < VUEX_STATE_SCHEMA_VERSION) {
    migrations.push(`v${schemaVersion}-to-v${VUEX_STATE_SCHEMA_VERSION}`)
  }

  const vault = globalState.vault.map((entry, index) => {
    if (entry === null || entry === undefined || isPlainObject(entry)) return entry
    issues.push(`invalid-vault-entry-${index}`)
    return null
  })

  let walletIndex = globalState.walletIndex
  const firstUsableIndex = vault.findIndex(isUsableVaultEntry)
  if (!Number.isInteger(walletIndex) || walletIndex < 0 || walletIndex >= vault.length) {
    walletIndex = firstUsableIndex >= 0 ? firstUsableIndex : 0
    issues.push('wallet-index-out-of-range')
  } else if (!isUsableVaultEntry(vault[walletIndex]) && firstUsableIndex >= 0) {
    walletIndex = firstUsableIndex
    issues.push('wallet-index-invalid')
  }

  const needsRepair = walletIndex !== globalState.walletIndex ||
    vault.length !== globalState.vault.length ||
    vault.some((entry, index) => entry !== globalState.vault[index])

  const state = needsRepair
    ? {
        ...rawState,
        global: {
          ...globalState,
          vault,
          walletIndex
        }
      }
    : rawState

  return {
    valid: true,
    state,
    issues,
    migrations,
    schemaVersion
  }
}

function parsePrimaryState (raw, storedVersion) {
  if (!raw) return { status: 'missing', issues: [] }
  let parsed
  try {
    parsed = JSON.parse(raw)
  } catch {
    return { status: 'corrupt', issues: ['json-parse-error'] }
  }
  const result = validateAndRepairVuexState(parsed, { schemaVersion: storedVersion })
  if (!result.valid) return { status: 'invalid', issues: result.issues }
  return {
    status: 'ok',
    state: result.state,
    repaired: result.issues.length > 0,
    issues: result.issues,
    migrations: result.migrations,
    schemaVersion: storedVersion
  }
}

function parseBackupState (raw) {
  if (!raw) return { status: 'missing', issues: [] }
  let parsed
  try {
    parsed = JSON.parse(raw)
  } catch {
    return { status: 'corrupt', issues: ['backup-json-parse-error'] }
  }

  const isEnvelope = isPlainObject(parsed) && Object.prototype.hasOwnProperty.call(parsed, 'state')
  const backupState = isEnvelope ? parsed.state : parsed
  const schemaVersion = isEnvelope && Number.isInteger(parsed.schemaVersion) && parsed.schemaVersion > 0
    ? parsed.schemaVersion
    : 1
  const result = validateAndRepairVuexState(backupState, { schemaVersion })
  if (!result.valid) return { status: 'invalid', issues: result.issues }
  return {
    status: 'ok',
    state: result.state,
    repaired: result.issues.length > 0,
    issues: result.issues,
    migrations: result.migrations,
    schemaVersion,
    savedAt: isEnvelope && Number.isFinite(parsed.savedAt) ? parsed.savedAt : null
  }
}

function getStoredSchemaVersion (storage) {
  try {
    const raw = storage.getItem(VUEX_SCHEMA_VERSION_KEY)
    const parsed = Number.parseInt(raw, 10)
    return Number.isInteger(parsed) && parsed > 0 ? parsed : 1
  } catch {
    return 1
  }
}

/**
 * Load the primary Vuex payload, falling back to the compact vault backup when
 * the primary payload is unreadable. Never mutates storage: the caller decides
 * whether to rewrite the primary or backup copy.
 */
export function loadPersistedVuexState (options = {}) {
  const storage = resolveStorage(options.storage)
  if (!storage) {
    return {
      state: null,
      source: 'none',
      schemaVersion: VUEX_STATE_SCHEMA_VERSION,
      issues: ['storage-unavailable'],
      primaryStatus: 'missing',
      backupStatus: 'missing'
    }
  }

  const storedVersion = getStoredSchemaVersion(storage)
  let primaryRaw = null
  try {
    primaryRaw = storage.getItem(options.key || VUEX_STORAGE_KEY)
  } catch {
    return {
      state: null,
      source: 'none',
      schemaVersion: storedVersion,
      issues: ['storage-read-error'],
      primaryStatus: 'corrupt',
      backupStatus: 'missing'
    }
  }

  const primary = parsePrimaryState(primaryRaw, storedVersion)
  if (primary.status === 'ok') {
    return {
      ...primary,
      source: 'primary',
      primaryStatus: 'ok',
      backupStatus: 'skipped'
    }
  }

  let backup = { status: 'missing', issues: [] }
  if (options.allowBackup !== false) {
    try {
      backup = parseBackupState(storage.getItem(VUEX_BACKUP_KEY))
    } catch {
      backup = { status: 'corrupt', issues: ['backup-read-error'] }
    }
  }

  if (backup.status === 'ok') {
    return {
      ...backup,
      source: 'backup',
      primaryStatus: primary.status,
      backupStatus: 'ok',
      issues: [...primary.issues, ...backup.issues]
    }
  }

  return {
    state: null,
    source: 'none',
    schemaVersion: storedVersion,
    primaryStatus: primary.status,
    backupStatus: backup.status,
    issues: [...primary.issues, ...backup.issues],
    primaryCorrupted: primary.status === 'corrupt' || primary.status === 'invalid',
    backupCorrupted: backup.status === 'corrupt' || backup.status === 'invalid'
  }
}

export function loadPrimaryVuexState (options = {}) {
  const loaded = loadPersistedVuexState({ ...options, allowBackup: false })
  return loaded.source === 'primary' ? loaded.state : null
}

export function getVaultBackupSignature (state) {
  const globalState = isPlainObject(state?.global) ? state.global : {}
  return JSON.stringify({
    vault: globalState.vault,
    walletIndex: globalState.walletIndex,
    wallets: sanitizeWalletRecords(globalState.wallets),
    chipnet__wallets: sanitizeWalletRecords(globalState.chipnet__wallets)
  })
}

export function writeVaultBackup (state, options = {}) {
  const storage = resolveStorage(options.storage)
  if (!storage) return { ok: false, errorName: 'NoStorage' }

  const validation = validateAndRepairVuexState(state, { schemaVersion: VUEX_STATE_SCHEMA_VERSION })
  if (!validation.valid) {
    return { ok: false, errorName: 'InvalidState', issues: validation.issues }
  }

  const globalState = validation.state.global
  const backupGlobal = {}
  for (const field of VAULT_BACKUP_GLOBAL_FIELDS) {
    if (globalState[field] === undefined) continue
    backupGlobal[field] = field === 'wallets' || field === 'chipnet__wallets'
      ? sanitizeWalletRecords(globalState[field])
      : globalState[field]
  }

  const envelope = {
    schemaVersion: VUEX_STATE_SCHEMA_VERSION,
    savedAt: Date.now(),
    state: { global: backupGlobal }
  }

  try {
    storage.setItem(VUEX_BACKUP_KEY, JSON.stringify(envelope))
    return { ok: true }
  } catch (err) {
    return { ok: false, errorName: err?.name || 'BackupWriteError' }
  }
}

/**
 * Persist the full serialized Vuex state plus a compact vault snapshot. The
 * snapshot is rewritten only when vault-critical state (or its signature)
 * changes, and always after the primary write succeeds.
 */
export function writePersistedVuexState (state, options = {}) {
  const storage = resolveStorage(options.storage)
  if (!storage) return { ok: false, errorName: 'NoStorage' }

  const validation = validateAndRepairVuexState(state, { schemaVersion: VUEX_STATE_SCHEMA_VERSION })
  if (!validation.valid) {
    return { ok: false, errorName: 'InvalidState', issues: validation.issues }
  }

  const prepared = validation.state
  try {
    storage.setItem(options.key || VUEX_STORAGE_KEY, JSON.stringify(prepared))
    storage.setItem(VUEX_SCHEMA_VERSION_KEY, String(VUEX_STATE_SCHEMA_VERSION))
  } catch (err) {
    return { ok: false, errorName: err?.name || 'StorageWriteError', issues: validation.issues }
  }

  let backup = { ok: false, skipped: true }
  const signature = getVaultBackupSignature(prepared)
  const previousSignature = lastBackupSignatures.get(storage)
  if (options.forceBackup === true || previousSignature !== signature) {
    backup = writeVaultBackup(prepared, { storage })
    if (backup.ok) {
      lastBackupSignatures.set(storage, signature)
    } else {
      recordWalletDiagnostic('vault_backup_write_failed', {
        reason: backup.errorName || 'backup-write-error'
      })
    }
  }

  return {
    ok: true,
    state: prepared,
    repaired: validation.repaired,
    issues: validation.issues,
    migrations: validation.migrations,
    backupWritten: backup.ok === true
  }
}

const forceInitMultisigLocalStorageState = (storage = resolveStorage()) => {
  if (!storage) return
  try {
    const raw = storage.getItem(VUEX_STORAGE_KEY)
    if (!raw) return
    const vuex = JSON.parse(raw)
    if (isPlainObject(vuex) && !vuex.multisig) {
      vuex.multisig = {
        wallets: [],
        transactions: [],
        psts: [],
        psbts: [],
        walletsUtxos: {},
        settings: {
          defaultSignerWalletIndex: 0 /* The index of the personal wallet that'll be used as signer */
        }
      }
      storage.setItem(VUEX_STORAGE_KEY, JSON.stringify(vuex))
    }
  } catch (err) {
    console.warn('[Migration] Skipping multisig init; Vuex data is unreadable:', err?.name || err)
  }
}

export async function migrateVuexStorage(options = {}) {
  // This function rolls back Vuex storage from IndexedDB to localStorage
  // IndexedDB data will not be deleted
  const storage = resolveStorage(options.storage)
  if (!storage) return

  try {
    const alreadyRolledBack = storage.getItem(ROLLBACK_FLAG)
    if (Boolean(alreadyRolledBack) === true) {
      return
    }

    // Check if localStorage already has valid data or a usable backup. The
    // boot hydration path restores backups, so rollback must not overwrite them.
    const loaded = loadPersistedVuexState({ storage })
    if (loaded.source === 'primary') {
      console.info('[Migration] Found existing Vuex data in localStorage. Skipping rollback to avoid overwrite.')
      return
    }
    if (loaded.source === 'backup') {
      console.info('[Migration] Found Vuex backup data. Skipping rollback to avoid overwrite.')
      return
    }

    // Fallback: try to get from IndexedDB
    const indexedDBState = await localforage.getItem(VUEX_STORAGE_KEY)

    if (indexedDBState) {
      const result = writePersistedVuexState(indexedDBState, { storage, forceBackup: true })
      if (result.ok) {
        console.info('[Migration] Vuex state restored from IndexedDB to localStorage.')
        storage.setItem(ROLLBACK_FLAG, 'true') // Mark rollback done
        recordWalletDiagnostic('vuex_restored_from_indexeddb')
      } else {
        console.warn('[Migration] Ignoring invalid IndexedDB Vuex state:', result.issues)
        recordWalletDiagnostic('vuex_indexeddb_invalid', { issues: result.issues })
      }
    } else {
      console.info('[Migration] No Vuex IndexedDB data found to roll back.')
    }
  } catch (err) {
    console.error('Error rolling back Vuex state to localStorage:', err)
  } finally {
    forceInitMultisigLocalStorageState(storage)
  }
}
