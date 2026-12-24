import { boot } from 'quasar/wrappers'
import {
  loadPersistedVuexState,
  migrateVuexStorage,
  writePersistedVuexState,
  writeVaultBackup
} from 'src/utils/indexed-db-rollback/rollback-vuex-storage'
import { populateMissingVaults, recoverWalletsFromStorage, recoverWalletsFromMnemonicKeys } from 'src/utils/indexed-db-rollback/wallet-recovery'
import { updatePreferences } from 'src/utils/indexed-db-rollback/update-preferences'
import { resetWalletsAssetsList } from 'src/utils/indexed-db-rollback/reset-asset-list'
import { getAllWalletNames } from 'src/utils/wallet-name-cache'
import { detectNativeWalletKeys, migrateMnemonicsToWalletHash } from 'src/wallet/mnemonic-migration'
import { migrateSecureStorageToNative, preflightSecureStorage } from 'src/wallet/secure-storage-migration'
import { recordWalletDiagnostic } from 'src/utils/debug-logger'
import useStore from 'src/store'
import limitsConfig from 'src/store/subscription/limits.json'
import wizardconnectDefaultState from 'src/store/wizardconnect/state'
import nostrChatDefaultState from 'src/store/nostr-chat/state'

/**
 * Support for vuex in quasar is dropped in @quasar/app-webpack v4.x.x
 * https://quasar.dev/quasar-cli-webpack/upgrade-guide
 *
 * Still usable but manual installation is needed
 * Pinia is now recommended for global state management
 */
export default boot(async (obj) => {
  const store = useStore()
  let storeInstalled = false
  try {

    // Ask the WebView to keep our storage (localStorage + IndexedDB) from being
    // evicted under storage pressure. Best-effort only; a denial is harmless.
    try {
      if (navigator.storage && navigator.storage.persist) {
        await navigator.storage.persist()
      }
    } catch (err) {
      console.warn('[Boot] Storage persist request failed:', err)
    }

    await migrateVuexStorage()

    const { app } = obj

    hydrateStore(store)
    store.commit('global/setBootHydrated', true)

    // Add error handler for store mutations
    store.subscribe((mutation) => {
      try {
        // Log any state changes that might be problematic
        if (process.env.NODE_ENV === 'development' && (mutation.type.includes('update') || mutation.type.includes('set'))) {
          console.debug('Store mutation:', mutation.type, mutation.payload)
        }
      } catch (err) {
        console.error('Error in store mutation:', err)
      }
    })

    app.use(store)
    storeInstalled = true

    // Read-only integrity check over the live secure storage *before* any
    // migration runs. On web/BEX secrets live in localStorage and are keyed by
    // an AES key in IndexedDB; if that key is gone (or a value was written by a
    // different key) the secrets cannot be read. In that state we must not
    // re-key, flip flags, scrub plaintext or remove anything: the ciphertext is
    // the only copy and a later, healthier boot (or a restored backup) must be
    // able to read it. Non-web platforms skip this check.
    const secureStoragePreflight = await preflightSecureStorage().catch(error => {
      console.error('[Boot] Secure storage preflight failed:', error)
      recordWalletDiagnostic('secure_storage_preflight_failed', { reason: error?.name || 'preflight-error' })
      return { status: 'ok', unreadable: [] }
    })
    const secureStorageReadOnly = secureStoragePreflight.status === 'unreadable'
    if (secureStorageReadOnly) {
      console.warn('[Boot] Secure storage is unreadable; skipping migrations that would write to it.', secureStoragePreflight)
      store.commit(
        'global/setWalletRecoveryMessage',
        'Your saved wallet could not be read on this device. Restore it from your seed phrase backup if needed.'
      )
    }

    // Copy secrets written by the legacy web-only plugin (WebView localStorage)
    // into the native OS keystore. Runs before wallet recovery so the migrated
    // ciphertext is available to it.
    if (!secureStorageReadOnly) {
      await migrateSecureStorageToNative().catch(error => {
        console.error('[Boot] Secure storage migration failed:', error)
        recordWalletDiagnostic('secure_storage_migration_failed', { status: 'error' })
      })
    }

    await recoverWalletsFromStorage({ rekey: !secureStorageReadOnly }).catch(error => {
      recordWalletDiagnostic('wallet_recovery_failed', { source: 'storage', reason: 'storage-run-failed' })
      store.commit('global/setWalletRecoveryMessage', String(error))
    })
    // Rebuild any vault entries lost while their mnemonic keys survived
    // (web / browser extension only; inside secure storage it is not
    // enumerable on native).
    await recoverWalletsFromMnemonicKeys().catch(error => {
      console.error('[Boot] Mnemonic key recovery failed:', error)
      recordWalletDiagnostic('wallet_recovery_failed', { source: 'mnemonic-keys', reason: 'recovery-run-failed' })
    })
    await resetWalletsAssetsList()
    updatePreferences()
    populateMissingVaults()

    // Migrate mnemonics to wallet-hash-based keys
    // This should run after wallet recovery but before cleanup
    if (!secureStorageReadOnly) {
      await migrateMnemonicsToWalletHash({ getVault: () => store.getters['global/getVault'] }).catch(error => {
        console.error('[Boot] Error migrating mnemonics:', error)
        recordWalletDiagnostic('mnemonic_migration_failed', { reason: error?.name || 'migration-error' })
      })
    }

    // Migrate existing wallets to have wallet-specific settings
    // This applies current global settings to all existing wallets for smooth migration
    store.dispatch('global/migrateWalletSettings')

    // Load cached wallet names on startup to populate vault names if empty
    loadCachedWalletNames(store)

    // Clean up null and deleted vault entries on startup
    if (!secureStorageReadOnly) {
      await store.dispatch('global/cleanupNullAndDeletedWallets')
    }

    // Ensure current wallet index is valid (points to undeleted wallet)
    // This should run after wallets are recovered. The router and App.vue
    // also call it, but awaiting here lets native-wallet detection use the
    // final vault/current-wallet state.
    await store.dispatch('global/ensureValidWalletIndex').catch(error => {
      console.error('[Boot] Could not validate wallet index:', error)
    })

    await detectAndFlagNativeWallets(store)
  } catch (err) {
    console.error('Error initializing Vuex store:', err)
    recordWalletDiagnostic('boot_failed', { reason: err?.name || 'boot-error' })
    // Initialize store with default state if hydration fails
    if (!storeInstalled) obj.app.use(store)
  }
})

function getVaultWalletHash (entry) {
  if (!entry || entry.deleted === true) return null
  const hash = entry.wallet?.bch?.walletHash ||
    entry.wallet?.BCH?.walletHash ||
    entry.BCH?.walletHash ||
    entry.bch?.walletHash ||
    entry.walletHash
  if (typeof hash !== 'string') return null
  const trimmed = hash.trim()
  return trimmed || null
}

function vaultHasUsableWallet (store) {
  const vault = store.getters['global/getVault']
  return Array.isArray(vault) && vault.some(entry => Boolean(getVaultWalletHash(entry)))
}

function hydrateStore (store) {
  const persisted = loadPersistedVuexState()
  if (persisted.source === 'backup') {
    console.warn('[Boot] Vuex state restored from local vault backup.')
    recordWalletDiagnostic('vuex_load_fallback', {
      source: 'backup',
      reason: persisted.primaryStatus || 'primary-unreadable',
      status: 'restored'
    })
  } else if (persisted.source === 'none' && (persisted.primaryCorrupted || persisted.backupCorrupted)) {
    console.error('[Boot] Vuex state is unreadable and no backup could be restored.', persisted.issues)
    recordWalletDiagnostic('vuex_load_unreadable', {
      reason: persisted.primaryStatus || 'unreadable',
      status: persisted.backupStatus || 'unavailable',
      issues: persisted.issues?.slice(0, 5)
    })
    store.commit(
      'global/setWalletRecoveryMessage',
      'Your saved wallet could not be read on this device. Keep the app data and restore it from your seed phrase backup if needed.'
    )
  }

  if (!persisted.state) return

  const parsedState = persisted.state
  normalizePersistedState(parsedState)

  const defaults = store.state
  const hydratedState = {
    ...defaults,
    ...parsedState,
    global: {
      ...defaults.global,
      ...parsedState.global,
      nativeWalletsDetected: false
    }
  }

  store.replaceState(hydratedState)

  if (persisted.source === 'backup') {
    store.commit(
      'global/setWalletRecoveryMessage',
      'Local wallet data was restored from a backup on this device. Check your wallets to make sure your funds are there.'
    )
  }

  const shouldRewritePrimary = persisted.source !== 'primary' ||
    persisted.repaired === true ||
    (Array.isArray(persisted.migrations) && persisted.migrations.length > 0)

  if (shouldRewritePrimary) {
    const result = writePersistedVuexState(hydratedState, { forceBackup: true })
    if (!result.ok) {
      console.error('[Boot] Could not persist repaired Vuex state:', result.errorName, result.issues)
      recordWalletDiagnostic('vuex_boot_persist_failed', {
        reason: result.errorName || result.issues?.[0] || 'persist-error'
      })
    } else {
      recordWalletDiagnostic('vuex_state_hydrated', {
        source: persisted.source,
        status: 'repaired',
        schemaVersion: persisted.schemaVersion,
        issues: persisted.issues?.slice(0, 5),
        migrations: Array.isArray(persisted.migrations) ? persisted.migrations.slice(0, 5) : undefined
      })
    }
  } else {
    const backupResult = writeVaultBackup(hydratedState)
    if (!backupResult.ok) {
      recordWalletDiagnostic('vuex_boot_backup_failed', {
        reason: backupResult.errorName || backupResult.issues?.[0] || 'backup-error'
      })
    }
  }
}

function normalizePersistedState (parsedState) {
  // Ensure new wallet-specific structure exists after hydration
  // Migrate old structure to new structure if needed
  if (parsedState.ramp && !parsedState.ramp.byWallet) {
    parsedState.ramp.byWallet = {}
    // If there's old state data, we could migrate it here, but for now we'll start fresh
    // to avoid complexity and potential issues
  }
  if (parsedState.paytacapos && !parsedState.paytacapos.byWallet) {
    parsedState.paytacapos.byWallet = {}
  }

  if (parsedState.global && !parsedState.global.cache) {
    parsedState.global.cache = {
      cashtokenIdentities: {}
    }
  }

  // Ensure subscription module state is initialized
  if (!parsedState.subscription) {
    parsedState.subscription = {
      isPlus: false,
      liftTokenBalance: 0,
      lastChecked: null,
      limits: {
        free: { ...limitsConfig.free },
        plus: { ...limitsConfig.plus }
      },
      minLiftTokens: limitsConfig.minLiftTokens
    }
  } else {
    // Ensure limits object exists (handles case where subscription exists but limits is undefined)
    if (!parsedState.subscription.limits) {
      parsedState.subscription.limits = {
        free: { ...limitsConfig.free },
        plus: { ...limitsConfig.plus }
      }
    } else {
      // Migrate existing subscription limits to current values from limits.json
      if (parsedState.subscription.limits.free) {
        parsedState.subscription.limits.free = { ...limitsConfig.free }
      }
      // Ensure plus limits exist
      if (!parsedState.subscription.limits.plus) {
        parsedState.subscription.limits.plus = { ...limitsConfig.plus }
      } else {
        // Migrate existing plus limits to current values from limits.json
        parsedState.subscription.limits.plus = { ...limitsConfig.plus }
      }
      // Ensure free limits exist
      if (!parsedState.subscription.limits.free) {
        parsedState.subscription.limits.free = { ...limitsConfig.free }
      }
    }
    // Ensure other required properties exist
    if (typeof parsedState.subscription.isPlus === 'undefined') {
      parsedState.subscription.isPlus = false
    }
    if (typeof parsedState.subscription.liftTokenBalance === 'undefined') {
      parsedState.subscription.liftTokenBalance = 0
    }
    if (typeof parsedState.subscription.lastChecked === 'undefined') {
      parsedState.subscription.lastChecked = null
    }
    if (typeof parsedState.subscription.minLiftTokens === 'undefined') {
      parsedState.subscription.minLiftTokens = limitsConfig.minLiftTokens
    }
  }

  // Ensure wizardconnect module state is initialized
  if (!parsedState.wizardconnect || typeof parsedState.wizardconnect !== 'object') {
    parsedState.wizardconnect = wizardconnectDefaultState()
  }

  // Ensure nostrChat module state is initialized
  if (!parsedState.nostrChat || typeof parsedState.nostrChat !== 'object') {
    parsedState.nostrChat = nostrChatDefaultState()
  } else {
    // Reset relays to defaults if persisted list contains known-broken relays
    const brokenRelays = ['wss://relay.nostr.band', 'wss://inbox.nostr.wine', 'wss://relay.snort.social', 'wss://relay.damus.io', 'wss://nos.lol', 'wss://relay.nostr.bg']
    const currentRelays = parsedState.nostrChat.relays || []
    const hasBroken = brokenRelays.some(r => currentRelays.includes(r))
    if (hasBroken || currentRelays.length === 0) {
      parsedState.nostrChat.relays = nostrChatDefaultState().relays
    }
    // Ensure byWallet and global fields exist in persisted state
    if (!parsedState.nostrChat.byWallet) {
      parsedState.nostrChat.byWallet = {}
    }
    if (!parsedState.nostrChat.contacts) {
      parsedState.nostrChat.contacts = []
    }
  }

  // Ensure merchantActivity state is initialized (added after v0.24.0)
  if (!parsedState.global) {
    parsedState.global = {}
  }
  if (!parsedState.global.merchantActivity) {
    parsedState.global.merchantActivity = {
      active: false,
      verified: false
    }
  }

  // Ensure card module state is initialized — cards are never persisted,
  // always fetched fresh, so replaceState must not wipe out the module
  if (!parsedState.card || typeof parsedState.card !== 'object') {
    parsedState.card = { cards: [] }
  }
}

async function detectAndFlagNativeWallets (store) {
  const result = await detectNativeWalletKeys()
  if (result.status === 'unavailable') {
    if (result.reason && result.reason !== 'not-native') {
      recordWalletDiagnostic('native_wallet_detection_unavailable', {
        platform: result.platform,
        reason: result.reason
      })
    }
    return
  }
  if (result.status !== 'found') return
  if (vaultHasUsableWallet(store)) return

  store.commit('global/setNativeWalletsDetected', true)
  if (!store.getters['global/walletRecoveryMessage']) {
    store.commit(
      'global/setWalletRecoveryMessage',
      'A saved wallet was found on this device. Use "Recover wallets from this device" to restore it.'
    )
  }
  recordWalletDiagnostic('native_wallet_keys_detected', {
    platform: result.platform,
    hashedCount: result.hashedCount,
    legacyCount: result.legacyCount
  })
}

/**
 * Load cached wallet names and populate vault if names are empty
 * This ensures wallet names are available immediately, even before server sync
 */
function loadCachedWalletNames(store) {
  try {
    const cachedNames = getAllWalletNames()
    const vault = store.getters['global/getVault']

    if (!vault || vault.length === 0) return

    // Update vault names from cache if they're empty
    vault.forEach((wallet, index) => {
      const walletHash = wallet?.wallet?.bch?.walletHash
      if (walletHash && (!wallet.name || wallet.name === '')) {
        const cachedName = cachedNames[walletHash]
        if (cachedName) {
          store.commit('global/updateWalletName', { index, name: cachedName })
        }
      }
    })
  } catch (error) {
    console.error('Error loading cached wallet names:', error)
  }
}
