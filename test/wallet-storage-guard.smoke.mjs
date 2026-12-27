/**
 * Wallet storage guard smoke test.
 *
 * Verifies two upgrade-safety invariants:
 *  1. The secure-storage preflight is read-only and only runs on web.
 *  2. The mnemonic migration never writes when stored secrets are unreadable,
 *     and keeps native (android/ios) behaviour identical to v0.27.2.
 *
 * Run with:
 *   node --experimental-loader ./test/mock-loader.mjs ./test/wallet-storage-guard.smoke.mjs
 * or:
 *   npm run test:smoke
 */
import assert from 'node:assert/strict'

const { preflightSecureStorage, PREFLIGHT_STATUS } = await import('../src/wallet/secure-storage-migration.ts')
const { detectNativeWalletKeys, migrateMnemonicsToWalletHash } = await import('../src/wallet/mnemonic-migration.ts')
const { SecureStoragePlugin } = await import('capacitor-secure-storage-plugin')
const { computeWalletHash } = await import('./mocks/wallet-index.mjs')
const {
  VUEX_BACKUP_KEY,
  VUEX_SCHEMA_VERSION_KEY,
  VUEX_STATE_SCHEMA_VERSION,
  VUEX_STORAGE_KEY,
  assertVaultRestoreCommitAllowed,
  loadPersistedVuexState,
  migrateVuexStorage,
  restoreAddressBookkeeping,
  validateAndRepairVuexState,
  writePersistedVuexState,
  writeVaultBackup
} = await import('../src/utils/indexed-db-rollback/rollback-vuex-storage.js')
const { getWalletDiagnostics, recordWalletDiagnostic } = await import('../src/utils/debug-logger.js')

function makeLocalStorage (initial = {}) {
  const map = new Map(Object.entries(initial))
  return {
    get length () { return map.size },
    key (i) { return [...map.keys()][i] ?? null },
    getItem (k) { return map.has(k) ? map.get(k) : null },
    setItem (k, v) { map.set(k, String(v)) },
    removeItem (k) { map.delete(k) },
    clear () { map.clear() }
  }
}

const writes = []
const originalSet = SecureStoragePlugin.set
const originalRemove = SecureStoragePlugin.remove
SecureStoragePlugin.set = async (opts) => {
  writes.push({ op: 'set', key: opts.key })
  return originalSet(opts)
}
SecureStoragePlugin.remove = async (opts) => {
  writes.push({ op: 'remove', key: opts.key })
  return originalRemove(opts)
}

function reset ({ platform = 'web', legacy = {}, secrets = {}, errors = {} } = {}) {
  globalThis.__CAP_PLATFORM__ = platform
  globalThis.localStorage = makeLocalStorage(legacy)
  globalThis.indexedDB = undefined
  SecureStoragePlugin._store.clear()
  SecureStoragePlugin._getErrors.clear()
  for (const [key, value] of Object.entries(secrets)) {
    SecureStoragePlugin._store.set(key, value)
  }
  for (const [key, message] of Object.entries(errors)) {
    SecureStoragePlugin._getErrors.set(key, message)
  }
  writes.length = 0
}

const hasKey = (key) => SecureStoragePlugin._store.has(key)
const keysStartingWith = (prefix) => [...SecureStoragePlugin._store.keys()].filter(k => k.startsWith(prefix))

const pass = []
async function scenario (name, fn) {
  await fn()
  pass.push(name)
  console.log(`  ok - ${name}`)
}

console.log('wallet storage guard smoke test')

await scenario('preflight is skipped on android/ios', async () => {
  reset({ platform: 'android', legacy: { cap_sec_mn: 'enc:v1:AAAA' } })
  const result = await preflightSecureStorage('android')
  assert.equal(result.status, PREFLIGHT_STATUS.SKIPPED)
  assert.equal(result.unreadable.length, 0)
})

await scenario('preflight passes plaintext-only storage without writing', async () => {
  const raw = Buffer.from('abandon abandon about').toString('base64')
  reset({ platform: 'web', legacy: { cap_sec_mn: raw } })
  const result = await preflightSecureStorage('web')
  assert.equal(result.status, PREFLIGHT_STATUS.OK)
  assert.equal(result.encrypted, 0)
  assert.equal(result.plaintext, 1)
  assert.equal(globalThis.localStorage.getItem('cap_sec_mn'), raw)
})

await scenario('preflight reports encrypted values as unreadable when the key store is gone', async () => {
  reset({ platform: 'web', legacy: { cap_sec_mn: 'enc:v1:AAAA', cap_sec_pin: 'enc:v1:BBBB' } })
  const opens = []
  globalThis.indexedDB = {
    databases: async () => [],
    open: (...args) => { opens.push(args); throw new Error('preflight must not open the key store') }
  }
  const result = await preflightSecureStorage('web')
  assert.equal(result.status, PREFLIGHT_STATUS.UNREADABLE)
  assert.equal(result.unreadable.length, 2)
  assert.deepEqual(result.unreadable.map(e => e.key).sort(), ['mn', 'pin'])
  assert.equal(result.unreadable[0].reason, 'SECURE_STORAGE_KEY_MISSING')
  assert.equal(opens.length, 0)
  assert.equal(globalThis.localStorage.getItem('cap_sec_mn'), 'enc:v1:AAAA')
})

await scenario('native with no vault only sets the completion flag (0.27.2 parity)', async () => {
  reset({ platform: 'android', secrets: { mn: 'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about' } })
  const result = await migrateMnemonicsToWalletHash({ platform: 'android', getVault: () => [] })
  assert.equal(result.status, 'no-vault')
  assert.deepEqual(writes, [{ op: 'set', key: 'mnemonic_migration_completed' }])
  assert.ok(hasKey('mn'))
  assert.equal(keysStartingWith('mn_').length, 0)
})

await scenario('native with a vault migrates and drops the legacy key', async () => {
  const mnemonic = 'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about'
  reset({ platform: 'android', secrets: { mn: mnemonic } })
  const result = await migrateMnemonicsToWalletHash({
    platform: 'android',
    getVault: () => [{ wallet: { bch: { walletHash: 'x' } } }]
  })
  assert.equal(result.status, 'ok')
  assert.equal(result.migrated, 1)
  assert.ok(hasKey(`mn_${computeWalletHash(mnemonic)}`))
  assert.equal(hasKey('mn'), false)
  assert.equal(SecureStoragePlugin._store.get('mnemonic_migration_completed'), 'true')
})

await scenario('web with an empty vault still migrates (recovery retained)', async () => {
  const mnemonic = 'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about'
  reset({ platform: 'web', secrets: { mn: mnemonic } })
  const result = await migrateMnemonicsToWalletHash({ platform: 'web' })
  assert.equal(result.status, 'ok')
  assert.equal(result.migrated, 1)
  assert.ok(hasKey(`mn_${computeWalletHash(mnemonic)}`))
  assert.equal(hasKey('mn'), false)
})

await scenario('web aborts without writing when a mnemonic is unreadable', async () => {
  reset({
    platform: 'web',
    secrets: { mn: 'enc:v1:AAAA' },
    errors: { mn: 'SECURE_STORAGE_DECRYPT_FAILED' }
  })
  const result = await migrateMnemonicsToWalletHash({ platform: 'web' })
  assert.equal(result.status, 'unreadable')
  assert.equal(writes.length, 0)
  assert.ok(hasKey('mn'))
  assert.equal(hasKey('mnemonic_migration_completed'), false)
})

await scenario('web aborts without writing when the migration flag is unreadable', async () => {
  reset({
    platform: 'web',
    secrets: { mn: 'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about' },
    errors: { mnemonic_migration_completed: 'SECURE_STORAGE_KEY_MISSING' }
  })
  const result = await migrateMnemonicsToWalletHash({ platform: 'web' })
  assert.equal(result.status, 'unreadable')
  assert.equal(writes.length, 0)
  assert.equal(hasKey('mnemonic_migration_completed'), false)
})

await scenario('an already-migrated flag with a matching hash key is a no-op', async () => {
  const mnemonic = 'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about'
  reset({ platform: 'web' })
  SecureStoragePlugin._store.set('mnemonic_migration_completed', 'true')
  SecureStoragePlugin._store.set(`mn_${computeWalletHash(mnemonic)}`, mnemonic)
  SecureStoragePlugin._store.set('mn', mnemonic)
  const result = await migrateMnemonicsToWalletHash({ platform: 'web' })
  assert.equal(result.status, 'already-migrated')
  assert.equal(writes.length, 0)
  assert.ok(hasKey('mn'))
})

const phrase = 'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about'
const validState = (vaultEntry = { wallet: { bch: { walletHash: 'hash-one' } }, name: 'Main' }) => ({
  global: {
    vault: [vaultEntry],
    walletIndex: 0,
    wallets: { bch: { walletHash: 'hash-one', lastAddressIndex: 4 } },
    chipnet__wallets: {}
  },
  other: { keep: 1 }
})

function spyStorage (base) {
  const writesByKey = {}
  return {
    writesByKey,
    get length () { return base.length },
    key (i) { return base.key(i) },
    getItem (k) { return base.getItem(k) },
    setItem (k, v) {
      writesByKey[k] = (writesByKey[k] || 0) + 1
      base.setItem(k, v)
    },
    removeItem (k) { base.removeItem(k) },
    clear () { base.clear() }
  }
}

await scenario('native key detection counts shapes without reading secret values', async () => {
  reset({ platform: 'android', secrets: { mn: phrase, mn2: phrase, [`mn_${computeWalletHash(phrase)}`]: phrase, unrelated: 'x' } })
  const result = await detectNativeWalletKeys({ platform: 'android' })
  assert.equal(result.status, 'found')
  assert.equal(result.hashedCount, 1)
  assert.equal(result.legacyCount, 2)
})

await scenario('native key detection reports storage failures', async () => {
  reset({ platform: 'android' })
  const originalKeys = SecureStoragePlugin.keys
  try {
    SecureStoragePlugin.keys = async () => { throw new Error('keystore unavailable') }
    const result = await detectNativeWalletKeys({ platform: 'android' })
    assert.equal(result.status, 'unavailable')
    assert.equal(result.reason, 'keys-failed')
  } finally {
    SecureStoragePlugin.keys = originalKeys
  }
})

await scenario('web key detection is unavailable and never treats legacy keys as native', async () => {
  reset({ platform: 'web', secrets: { mn: phrase } })
  const result = await detectNativeWalletKeys({ platform: 'web' })
  assert.equal(result.status, 'unavailable')
  assert.equal(result.reason, 'not-native')
})

await scenario('state validator repairs vault entries and invalid wallet index', async () => {
  const state = {
    global: {
      vault: [null, 'not-an-entry', { wallet: { bch: { walletHash: 'hash-one' } } }],
      walletIndex: 9
    }
  }
  const result = validateAndRepairVuexState(state, { schemaVersion: 1 })
  assert.equal(result.valid, true)
  assert.deepEqual(result.state.global.vault, [null, null, { wallet: { bch: { walletHash: 'hash-one' } } }])
  assert.equal(result.state.global.walletIndex, 2)
  assert.ok(result.issues.includes('invalid-vault-entry-1'))
  assert.ok(result.issues.includes('wallet-index-out-of-range'))
  assert.deepEqual(result.migrations, ['v1-to-v2'])
})

await scenario('state validator rejects a non-array vault without mutating storage', async () => {
  reset({ platform: 'web' })
  globalThis.localStorage.setItem(VUEX_STORAGE_KEY, '{"global":{"vault":"bad"}}')
  const raw = JSON.parse(globalThis.localStorage.getItem(VUEX_STORAGE_KEY))
  const validation = validateAndRepairVuexState(raw)
  assert.equal(validation.valid, false)
  assert.deepEqual(validation.issues, ['vault-not-array'])
  const result = writePersistedVuexState(raw)
  assert.equal(result.ok, false)
  assert.equal(result.errorName, 'InvalidState')
  assert.equal(globalThis.localStorage.getItem(VUEX_STORAGE_KEY), '{"global":{"vault":"bad"}}')
  assert.equal(globalThis.localStorage.getItem(VUEX_BACKUP_KEY), null)
})

await scenario('state writer persists versioned primary and compact vault backup', async () => {
  reset({ platform: 'web' })
  const result = writePersistedVuexState(validState())
  assert.equal(result.ok, true)
  assert.equal(result.backupWritten, true)
  assert.equal(globalThis.localStorage.getItem(VUEX_SCHEMA_VERSION_KEY), String(VUEX_STATE_SCHEMA_VERSION))
  const primary = JSON.parse(globalThis.localStorage.getItem(VUEX_STORAGE_KEY))
  assert.equal(primary.other.keep, 1)
  const backup = JSON.parse(globalThis.localStorage.getItem(VUEX_BACKUP_KEY))
  assert.equal(backup.schemaVersion, VUEX_STATE_SCHEMA_VERSION)
  assert.deepEqual(backup.state.global.vault, primary.global.vault)
  assert.deepEqual(backup.state.global.wallets, primary.global.wallets)
  assert.equal(backup.state.other, undefined)
})

await scenario('backup snapshot preserves wallet metadata but strips address WIFs', async () => {
  reset({ platform: 'web' })
  const storage = spyStorage(globalThis.localStorage)
  const state = {
    global: {
      vault: [{ wallet: { bch: { walletHash: 'hash-one' } }, name: 'Main' }],
      walletIndex: 0,
      wallets: {
        bch: {
          walletHash: 'hash-one',
          lastAddress: 'addr-4',
          lastChangeAddress: 'chg-4',
          lastAddressIndex: 4,
          connectedAddress: 'addr-4',
          connectedAddressIndex: '4/0',
          connectedSites: { 'addr-4': { origin: 'https://shop.example', permissions: ['addresses'] } },
          lastAddressAndIndex: { address: 'addr-4', address_index: 4 },
          connectedApps: [{ app_id: 7, name: 'Shop', url: 'https://shop.example', address: 'addr-4' }],
          walletAddresses: [
            { address_index: 0, address: 'addr-0', wif: 'wif-mainnet-secret' },
            { address_index: 4, address: 'addr-4' }
          ]
        },
        slp: { walletHash: 'slp-one', derivationPath: "m/44'/245'/0'" }
      },
      chipnet__wallets: {
        bch: {
          walletHash: 'chip-hash',
          lastAddressIndex: 2,
          connectedSites: { 'chip-addr': { origin: 'https://chip.example' } },
          connectedApps: [{ app_id: 9, name: 'Chip Shop', address: 'chip-addr' }],
          walletAddresses: [{ address_index: 2, address: 'chip-addr', wif: 'wif-chipnet-secret' }]
        }
      }
    },
    other: { keep: 1 }
  }

  const first = writePersistedVuexState(state, { storage })
  assert.equal(first.ok, true)
  assert.equal(first.backupWritten, true)

  const backupRaw = storage.getItem(VUEX_BACKUP_KEY)
  assert.equal(backupRaw.includes('wif'), false)
  assert.equal(backupRaw.includes('wif-mainnet-secret'), false)
  assert.equal(backupRaw.includes('wif-chipnet-secret'), false)

  const primary = JSON.parse(storage.getItem(VUEX_STORAGE_KEY))
  assert.equal(primary.global.wallets.bch.walletAddresses[0].wif, 'wif-mainnet-secret')

  const backup = JSON.parse(backupRaw).state.global
  assert.deepEqual(backup.wallets.bch.connectedSites, state.global.wallets.bch.connectedSites)
  assert.deepEqual(backup.wallets.bch.connectedApps, state.global.wallets.bch.connectedApps)
  assert.deepEqual(backup.wallets.bch.lastAddressAndIndex, state.global.wallets.bch.lastAddressAndIndex)
  assert.deepEqual(backup.wallets.bch.walletAddresses, [
    { address_index: 0, address: 'addr-0' },
    { address_index: 4, address: 'addr-4' }
  ])
  assert.deepEqual(backup.chipnet__wallets.bch.connectedApps, state.global.chipnet__wallets.bch.connectedApps)
  assert.deepEqual(backup.chipnet__wallets.bch.walletAddresses, [
    { address_index: 2, address: 'chip-addr' }
  ])

  state.global.wallets.bch.connectedSites['addr-4'].permissions.push('sign')
  const second = writePersistedVuexState(state, { storage })
  assert.equal(second.backupWritten, true)

  storage.setItem(VUEX_STORAGE_KEY, '{broken')
  const loaded = loadPersistedVuexState({ storage })
  assert.equal(loaded.source, 'backup')
  assert.deepEqual(loaded.state.global.wallets.bch.connectedSites, state.global.wallets.bch.connectedSites)
  assert.deepEqual(loaded.state.global.wallets.bch.connectedApps, state.global.wallets.bch.connectedApps)
  assert.equal(loaded.state.global.chipnet__wallets.bch.lastAddressIndex, 2)
})

await scenario('backup rewrite is skipped for unrelated state changes and runs for vault changes', async () => {
  reset({ platform: 'web' })
  const storage = spyStorage(globalThis.localStorage)
  const state = validState()
  const first = writePersistedVuexState(state, { storage })
  assert.equal(first.backupWritten, true)
  assert.equal(storage.writesByKey[VUEX_BACKUP_KEY], 1)
  state.other.keep = 2
  const second = writePersistedVuexState(state, { storage })
  assert.equal(second.backupWritten, false)
  assert.equal(storage.writesByKey[VUEX_BACKUP_KEY], 1)
  state.global.walletIndex = 0
  state.global.vault.push({ wallet: { bch: { walletHash: 'hash-two' } } })
  const third = writePersistedVuexState(state, { storage })
  assert.equal(third.backupWritten, true)
  assert.equal(storage.writesByKey[VUEX_BACKUP_KEY], 2)
})

await scenario('backup rewrite follows address index advances to keep restore pointers fresh', async () => {
  reset({ platform: 'web' })
  const storage = spyStorage(globalThis.localStorage)
  const state = validState()
  const first = writePersistedVuexState(state, { storage })
  assert.equal(first.backupWritten, true)
  state.global.wallets.bch.lastAddressIndex = 5
  state.global.wallets.bch.lastAddress = 'addr-5'
  const second = writePersistedVuexState(state, { storage })
  assert.equal(second.backupWritten, true)
  const backup = JSON.parse(storage.getItem(VUEX_BACKUP_KEY))
  assert.equal(backup.state.global.wallets.bch.lastAddressIndex, 5)
  assert.equal(backup.state.global.wallets.bch.lastAddress, 'addr-5')
})

await scenario('corrupt or invalid primary restores compact backup without throwing', async () => {
  reset({ platform: 'web' })
  const storage = spyStorage(globalThis.localStorage)
  writeVaultBackup(validState(), { storage })
  storage.setItem(VUEX_STORAGE_KEY, '{"global":{"vault":"bad"}}')
  storage.setItem(VUEX_SCHEMA_VERSION_KEY, String(VUEX_STATE_SCHEMA_VERSION))
  const loaded = loadPersistedVuexState({ storage })
  assert.equal(loaded.source, 'backup')
  assert.equal(loaded.primaryStatus, 'invalid')
  assert.deepEqual(loaded.issues, ['vault-not-array'])
  assert.equal(loaded.state.global.vault.length, 1)
  const restored = writePersistedVuexState(loaded.state, { storage, forceBackup: true })
  assert.equal(restored.ok, true)
  assert.equal(JSON.parse(storage.getItem(VUEX_STORAGE_KEY)).global.vault[0].wallet.bch.walletHash, 'hash-one')
})

await scenario('valid primary loads when backup is corrupt and repair rewrites a usable backup', async () => {
  reset({ platform: 'web' })
  const storage = spyStorage(globalThis.localStorage)
  writePersistedVuexState(validState(), { storage })
  storage.setItem(VUEX_BACKUP_KEY, '{broken')
  const loaded = loadPersistedVuexState({ storage })
  assert.equal(loaded.source, 'primary')
  assert.equal(loaded.primaryStatus, 'ok')
  assert.equal(loaded.backupStatus, 'skipped')
  assert.equal(loaded.state.global.vault.length, 1)

  const repaired = writePersistedVuexState(loaded.state, { storage, forceBackup: true })
  assert.equal(repaired.ok, true)
  assert.equal(repaired.backupWritten, true)
  storage.removeItem(VUEX_STORAGE_KEY)
  const recovered = loadPersistedVuexState({ storage })
  assert.equal(recovered.source, 'backup')
  assert.deepEqual(recovered.state.global.wallets, loaded.state.global.wallets)
})

await scenario('repaired primary writes primary and backup once without double-writing backup', async () => {
  reset({ platform: 'web' })
  const storage = spyStorage(globalThis.localStorage)
  const raw = validState()
  raw.global.walletIndex = 9
  storage.setItem(VUEX_STORAGE_KEY, JSON.stringify(raw))
  storage.setItem(VUEX_SCHEMA_VERSION_KEY, String(VUEX_STATE_SCHEMA_VERSION))

  const primaryWrites = storage.writesByKey[VUEX_STORAGE_KEY] || 0
  const backupWrites = storage.writesByKey[VUEX_BACKUP_KEY] || 0
  const loaded = loadPersistedVuexState({ storage })
  assert.equal(loaded.source, 'primary')
  assert.equal(loaded.repaired, true)
  assert.equal(loaded.state.global.walletIndex, 0)
  assert.equal(storage.writesByKey[VUEX_STORAGE_KEY] || 0, primaryWrites)
  assert.equal(storage.writesByKey[VUEX_BACKUP_KEY] || 0, backupWrites)

  const result = writePersistedVuexState(loaded.state, { storage, forceBackup: true })
  assert.equal(result.ok, true)
  assert.equal(result.backupWritten, true)
  assert.equal(storage.writesByKey[VUEX_STORAGE_KEY], primaryWrites + 1)
  assert.equal(storage.writesByKey[VUEX_BACKUP_KEY], backupWrites + 1)

  const second = writePersistedVuexState(loaded.state, { storage })
  assert.equal(second.backupWritten, false)
  assert.equal(storage.writesByKey[VUEX_BACKUP_KEY], backupWrites + 1)
})

await scenario('address bookkeeping restores saved pointer when rebuilt index is not behind', async () => {
  const rebuilt = {
    bch: { walletHash: 'hash-one', lastAddress: 'rebuilt-4', lastChangeAddress: 'rebuilt-change-4', lastAddressIndex: 5 },
    slp: { walletHash: 'hash-one', lastAddress: 'rebuilt-slp', lastAddressIndex: 5 }
  }
  const chipnet = {
    bch: { walletHash: 'hash-one', lastAddress: 'rebuilt-chip', lastAddressIndex: 5 },
    slp: { walletHash: 'hash-other', lastAddress: 'other-slp', lastAddressIndex: 9 }
  }
  restoreAddressBookkeeping(rebuilt, chipnet, {
    walletHash: 'hash-one',
    mainnet: {
      bch: { walletHash: 'hash-one', lastAddress: 'saved-2', lastChangeAddress: 'saved-change-2', lastAddressIndex: 2 },
      slp: { walletHash: 'hash-one', lastAddress: 'saved-slp', lastChangeAddress: 'saved-slp-change', lastAddressIndex: 3 }
    },
    chipnet: {
      bch: { walletHash: 'hash-one', lastAddress: 'saved-chip', lastChangeAddress: 'saved-chip-change', lastAddressIndex: 1 },
      slp: { walletHash: 'hash-one', lastAddress: 'saved-chip-slp', lastAddressIndex: 7 }
    }
  })
  assert.equal(rebuilt.bch.lastAddressIndex, 2)
  assert.equal(rebuilt.bch.lastAddress, 'saved-2')
  assert.equal(rebuilt.bch.lastChangeAddress, 'saved-change-2')
  assert.equal(rebuilt.slp.lastAddressIndex, 3)
  assert.equal(chipnet.bch.lastAddressIndex, 1)
  assert.equal(chipnet.slp.lastAddress, 'other-slp')
  assert.equal(chipnet.slp.lastAddressIndex, 9)
})

await scenario('vault restore commit guard cancels before any store mutation', async () => {
  const commits = []
  assert.throws(() => {
    assertVaultRestoreCommitAllowed({ canCommit: () => false })
    commits.push('global/updateVault')
  }, /Recovery cancelled/)
  assert.deepEqual(commits, [])
  assert.doesNotThrow(() => assertVaultRestoreCommitAllowed({ canCommit: () => true }))
})

await scenario('corrupt primary and corrupt backup yield no state and no throw', async () => {
  reset({ platform: 'web' })
  globalThis.localStorage.setItem(VUEX_STORAGE_KEY, '{broken')
  globalThis.localStorage.setItem(VUEX_BACKUP_KEY, '{also-broken')
  const loaded = loadPersistedVuexState()
  assert.equal(loaded.source, 'none')
  assert.equal(loaded.primaryCorrupted, true)
  assert.equal(loaded.backupCorrupted, true)
  assert.equal(loaded.state, null)
})

await scenario('legacy unversioned primary is accepted with migration marker', async () => {
  reset({ platform: 'web' })
  globalThis.localStorage.setItem(VUEX_STORAGE_KEY, JSON.stringify(validState()))
  const loaded = loadPersistedVuexState()
  assert.equal(loaded.source, 'primary')
  assert.equal(loaded.schemaVersion, 1)
  assert.deepEqual(loaded.migrations, ['v1-to-v2'])
})

await scenario('v1 primary repair rewrites versioned state and reloads clean', async () => {
  reset({ platform: 'web' })
  const storage = spyStorage(globalThis.localStorage)
  const entry = { wallet: { bch: { walletHash: 'hash-one' } }, name: 'Main' }
  const v1 = validState(entry)
  v1.global.vault = [null, entry]
  v1.global.walletIndex = 9
  storage.setItem(VUEX_STORAGE_KEY, JSON.stringify(v1))

  await migrateVuexStorage({ storage })
  const loaded = loadPersistedVuexState({ storage })
  assert.equal(loaded.source, 'primary')
  assert.equal(loaded.repaired, true)
  assert.equal(loaded.schemaVersion, 1)
  assert.deepEqual(loaded.migrations, ['v1-to-v2'])
  assert.equal(loaded.state.global.walletIndex, 1)

  const result = writePersistedVuexState(loaded.state, { storage, forceBackup: true })
  assert.equal(result.ok, true)
  assert.equal(storage.getItem(VUEX_SCHEMA_VERSION_KEY), String(VUEX_STATE_SCHEMA_VERSION))
  const rewritten = JSON.parse(storage.getItem(VUEX_STORAGE_KEY))
  assert.deepEqual(rewritten.global.vault, [null, entry])
  assert.equal(rewritten.global.walletIndex, 1)

  const reloaded = loadPersistedVuexState({ storage })
  assert.equal(reloaded.schemaVersion, VUEX_STATE_SCHEMA_VERSION)
  assert.equal(reloaded.repaired, false)
  assert.equal(reloaded.state.global.walletIndex, 1)
})

await scenario('rollback migration preserves corrupt primary and usable backup', async () => {
  reset({ platform: 'web' })
  const storage = spyStorage(globalThis.localStorage)
  writeVaultBackup(validState(), { storage })
  storage.setItem(VUEX_STORAGE_KEY, '{broken')
  await migrateVuexStorage({ storage })
  assert.equal(storage.getItem(VUEX_STORAGE_KEY), '{broken')
  const loaded = loadPersistedVuexState({ storage })
  assert.equal(loaded.source, 'backup')
  assert.equal(loaded.state.global.vault.length, 1)
})

await scenario('diagnostics keep bounded safe details and drop secret fields', async () => {
  reset({ platform: 'web' })
  const warn = console.warn
  console.warn = () => {}
  try {
    for (let i = 0; i < 55; i++) {
      recordWalletDiagnostic(`diag_${i}`, {
        source: 'backup',
        recovered: i,
        walletHash: 'should-not-be-recorded',
        mnemonic: phrase,
        issues: ['invalid-vault-entry-0', 'bad value'],
        platform: 'ios'
      })
    }
  } finally {
    console.warn = warn
  }
  const events = getWalletDiagnostics()
  assert.equal(events.length, 50)
  assert.equal(events[0].event, 'diag_5')
  assert.equal(events.at(-1).event, 'diag_54')
  assert.equal(events.at(-1).source, 'backup')
  assert.deepEqual(events.at(-1).issues, ['invalid-vault-entry-0'])
  assert.equal(events.at(-1).walletHash, undefined)
  assert.equal(events.at(-1).mnemonic, undefined)
})

SecureStoragePlugin.set = originalSet
SecureStoragePlugin.remove = originalRemove

console.log(`\n${pass.length} scenarios passed`)
