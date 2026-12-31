import assert from 'node:assert/strict'

const { detectNativeWalletKeys, detectRecoverableNativeWallets, migrateMnemonicsToWalletHash, recoverNativeWallets } = await import('../src/wallet/mnemonic-migration.ts')
const { SecureStoragePlugin } = await import('capacitor-secure-storage-plugin')
const { computeWalletHash } = await import('./mocks/wallet-index.mjs')

const phrase = 'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about'
const hash = computeWalletHash(phrase)
const target = `mn_${hash}`
const otherPhrase = 'zoo zoo zoo zoo zoo zoo zoo zoo zoo zoo zoo wrong'

const writes = []
const originalSet = SecureStoragePlugin.set
const originalKeys = SecureStoragePlugin.keys
SecureStoragePlugin.set = async (opts) => {
  writes.push({ op: 'set', key: opts.key })
  return originalSet(opts)
}

function reset ({ platform = 'ios', secrets = {}, errors = {} } = {}) {
  globalThis.__CAP_PLATFORM__ = platform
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

function options (overrides = {}) {
  const restored = []
  return {
    restoreCalls: restored,
    options: {
      authenticate: async () => {},
      canRecover: () => true,
      restore: async (mnemonic, walletHash) => {
        restored.push({ mnemonic, walletHash })
      },
      ...overrides
    }
  }
}

const pass = []
async function scenario (name, fn) {
  await fn()
  pass.push(name)
  console.log(`  ok - ${name}`)
}

console.log('native wallet recovery smoke test')

await scenario('native recovery requires a native platform and authentication first', async () => {
  reset({ platform: 'web', secrets: { mn: phrase } })
  let authenticated = false
  await assert.rejects(() => recoverNativeWallets({
    authenticate: async () => { authenticated = true },
    canRecover: () => true,
    restore: async () => {}
  }), /Native storage required/)
  assert.equal(authenticated, false)

  reset({ platform: 'android', secrets: { mn: phrase } })
  let restored = false
  await assert.rejects(() => recoverNativeWallets({
    authenticate: async () => { throw new Error('cancelled') },
    canRecover: () => true,
    restore: async () => { restored = true }
  }), /cancelled/)
  assert.equal(restored, false)
  assert.equal(writes.length, 0)
})

await scenario('native recovery ignores unrelated and invalid entries', async () => {
  reset({
    secrets: {
      mn_short: phrase,
      mn_: phrase,
      [target]: 'not a valid mnemonic'
    }
  })
  const { options: opts } = options()
  assert.deepEqual(await recoverNativeWallets(opts), { recovered: 0, failed: 1 })
  assert.equal(writes.length, 0)
})

await scenario('hash mismatch at a hashed key is rejected without restoring', async () => {
  reset({ secrets: { [target]: otherPhrase } })
  const { options: opts, restoreCalls } = options()
  assert.deepEqual(await recoverNativeWallets(opts), { recovered: 0, failed: 1 })
  assert.equal(restoreCalls.length, 0)
  assert.equal(writes.length, 0)
})

await scenario('listed hash entry is restored without writing', async () => {
  reset({ secrets: { [target]: phrase } })
  const { options: opts, restoreCalls } = options()
  assert.deepEqual(await recoverNativeWallets(opts), { recovered: 1, failed: 0 })
  assert.deepEqual(restoreCalls, [{ mnemonic: phrase, walletHash: hash }])
  assert.equal(writes.length, 0)
})

await scenario('legacy index key is copied to the hash key and restored', async () => {
  reset({ secrets: { mn: phrase } })
  const { options: opts, restoreCalls } = options()
  assert.deepEqual(await recoverNativeWallets(opts), { recovered: 1, failed: 0 })
  assert.equal(SecureStoragePlugin._store.get(target), phrase)
  assert.deepEqual(restoreCalls, [{ mnemonic: phrase, walletHash: hash }])
  assert.deepEqual(writes, [{ op: 'set', key: target }])
})

await scenario('mn0 legacy key is detected, migrated, and recovered', async () => {
  reset({ secrets: { mn0: phrase } })
  const detected = await detectNativeWalletKeys({ platform: 'ios' })
  assert.equal(detected.status, 'found')
  assert.equal(detected.legacyCount, 1)

  const { options: opts, restoreCalls } = options()
  assert.deepEqual(await recoverNativeWallets(opts), { recovered: 1, failed: 0 })
  assert.deepEqual(restoreCalls, [{ mnemonic: phrase, walletHash: hash }])
  assert.equal(SecureStoragePlugin._store.get(target), phrase)
  assert.equal(SecureStoragePlugin._store.get('mn0'), phrase)

  reset({ secrets: { mn0: phrase } })
  const migrated = await migrateMnemonicsToWalletHash({
    platform: 'ios',
    getVault: () => [{}]
  })
  assert.equal(migrated.status, 'ok')
  assert.equal(migrated.migrated, 1)
  assert.equal(SecureStoragePlugin._store.get(target), phrase)
  assert.equal(SecureStoragePlugin._store.has('mn0'), false)
})

await scenario('recoverable detection excludes vaulted hashed keys and reports candidates', async () => {
  reset({ secrets: { [target]: phrase } })
  assert.deepEqual(
    await detectRecoverableNativeWallets({ platform: 'ios', canRecover: () => false }),
    { status: 'none', platform: 'ios', recoverable: false }
  )
  assert.deepEqual(
    await detectRecoverableNativeWallets({ platform: 'ios', canRecover: walletHash => walletHash === hash }),
    { status: 'found', platform: 'ios', recoverable: true }
  )
})

await scenario('recoverable detection validates legacy keys and filters vaulted hashes', async () => {
  reset({ secrets: { mn: phrase } })
  assert.deepEqual(
    await detectRecoverableNativeWallets({ platform: 'ios', canRecover: () => false }),
    { status: 'none', platform: 'ios', recoverable: false }
  )
  assert.deepEqual(
    await detectRecoverableNativeWallets({ platform: 'ios', canRecover: walletHash => walletHash === hash }),
    { status: 'found', platform: 'ios', recoverable: true }
  )

  reset({ secrets: { mn: 'not a valid mnemonic' } })
  assert.deepEqual(
    await detectRecoverableNativeWallets({ platform: 'ios', canRecover: () => true }),
    { status: 'none', platform: 'ios', recoverable: false }
  )
})

await scenario('recoverable detection reports unavailable platforms and listing failures', async () => {
  reset({ secrets: { [target]: phrase } })
  assert.deepEqual(
    await detectRecoverableNativeWallets({ platform: 'web', canRecover: () => true }),
    { status: 'unavailable', platform: 'web', reason: 'not-native', recoverable: false }
  )

  SecureStoragePlugin.keys = async () => { throw new Error('device locked') }
  try {
    assert.deepEqual(
      await detectRecoverableNativeWallets({ platform: 'ios', canRecover: () => true }),
      { status: 'unavailable', platform: 'ios', reason: 'keys-failed', recoverable: false }
    )
  } finally {
    SecureStoragePlugin.keys = originalKeys
  }
})

await scenario('deleted target hash is never restored or written', async () => {
  reset({ secrets: { mn: phrase } })
  const { options: opts, restoreCalls } = options({ canRecover: () => false })
  assert.deepEqual(await recoverNativeWallets(opts), { recovered: 0, failed: 0 })
  assert.equal(SecureStoragePlugin._store.has(target), false)
  assert.equal(restoreCalls.length, 0)
  assert.equal(writes.length, 0)
})

await scenario('listed unreadable hash target blocks legacy copy', async () => {
  reset({
    secrets: { mn: phrase, [target]: 'unreadable' },
    errors: { [target]: 'device locked' }
  })
  const { options: opts, restoreCalls } = options()
  assert.deepEqual(await recoverNativeWallets(opts), { recovered: 0, failed: 1 })
  assert.equal(SecureStoragePlugin._store.get(target), 'unreadable')
  assert.equal(restoreCalls.length, 0)
  assert.equal(writes.length, 0)
})

await scenario('unreadable target omitted from enumeration never authorizes a write', async () => {
  reset({
    secrets: { mn: phrase },
    errors: { [target]: 'device locked' }
  })
  SecureStoragePlugin.keys = async () => ({ value: ['mn'] })
  try {
    const { options: opts, restoreCalls } = options()
    assert.deepEqual(await recoverNativeWallets(opts), { recovered: 0, failed: 1 })
    assert.equal(restoreCalls.length, 0)
    assert.equal(writes.length, 0)
    assert.equal(SecureStoragePlugin._store.get('mn'), phrase)
  } finally {
    SecureStoragePlugin.keys = originalKeys
  }
})

await scenario('existing different target omitted from enumeration blocks legacy copy', async () => {
  reset({ secrets: { mn: phrase, [target]: otherPhrase } })
  SecureStoragePlugin.keys = async () => ({ value: ['mn'] })
  try {
    const { options: opts, restoreCalls } = options()
    assert.deepEqual(await recoverNativeWallets(opts), { recovered: 0, failed: 1 })
    assert.equal(SecureStoragePlugin._store.get(target), otherPhrase)
    assert.equal(restoreCalls.length, 0)
    assert.equal(writes.length, 0)
  } finally {
    SecureStoragePlugin.keys = originalKeys
  }
})

await scenario('matching target omitted from enumeration restores without writing', async () => {
  reset({ secrets: { mn: phrase, [target]: phrase } })
  SecureStoragePlugin.keys = async () => ({ value: ['mn'] })
  try {
    const { options: opts, restoreCalls } = options()
    assert.deepEqual(await recoverNativeWallets(opts), { recovered: 1, failed: 0 })
    assert.deepEqual(restoreCalls, [{ mnemonic: phrase, walletHash: hash }])
    assert.deepEqual(writes, [])
  } finally {
    SecureStoragePlugin.keys = originalKeys
  }
})

await scenario('concurrent different writer prevents legacy copy', async () => {
  reset({ secrets: { mn: phrase } })
  let calls = 0
  SecureStoragePlugin.keys = async () => {
    calls++
    if (calls === 2) SecureStoragePlugin._store.set(target, otherPhrase)
    return { value: [...SecureStoragePlugin._store.keys()] }
  }
  try {
    const { options: opts, restoreCalls } = options()
    assert.deepEqual(await recoverNativeWallets(opts), { recovered: 0, failed: 1 })
    assert.equal(SecureStoragePlugin._store.get(target), otherPhrase)
    assert.equal(restoreCalls.length, 0)
    assert.equal(writes.length, 0)
  } finally {
    SecureStoragePlugin.keys = originalKeys
  }
})

await scenario('failed readback never publishes a legacy wallet', async () => {
  reset({ secrets: { mn: phrase } })
  SecureStoragePlugin.set = async () => ({ value: true })
  try {
    const { options: opts, restoreCalls } = options()
    assert.deepEqual(await recoverNativeWallets(opts), { recovered: 0, failed: 1 })
    assert.equal(SecureStoragePlugin._store.get('mn'), phrase)
    assert.equal(SecureStoragePlugin._store.has(target), false)
    assert.equal(restoreCalls.length, 0)
  } finally {
    SecureStoragePlugin.set = async (opts) => {
      writes.push({ op: 'set', key: opts.key })
      return originalSet(opts)
    }
  }
})

await scenario('failed restore stays retryable without marking the wallet recovered', async () => {
  reset({ secrets: { [target]: phrase } })
  const vault = new Set()
  let attempts = 0
  const opts = {
    authenticate: async () => {},
    canRecover: walletHash => !vault.has(walletHash),
    restore: async (_mnemonic, walletHash) => {
      attempts++
      if (attempts === 1) throw new Error('transient restore failure')
      vault.add(walletHash)
    }
  }

  assert.deepEqual(await recoverNativeWallets(opts), { recovered: 0, failed: 1 })
  assert.equal(vault.size, 0)
  assert.deepEqual(await recoverNativeWallets(opts), { recovered: 1, failed: 0 })
  assert.equal(attempts, 2)
  assert.ok(vault.has(hash))
})

await scenario('authenticated recovery reports a failing restore without losing stored data', async () => {
  reset({ secrets: { [target]: phrase } })
  const { options: opts } = options({
    restore: async () => { throw new Error('route failed') }
  })
  assert.deepEqual(await recoverNativeWallets(opts), { recovered: 0, failed: 1 })
  assert.equal(SecureStoragePlugin._store.get(target), phrase)
})

await scenario('corrupt legacy mnemonic is neither recovered nor migrated', async () => {
  reset({ secrets: { mn: 'not a valid mnemonic' } })
  const { options: opts, restoreCalls } = options()
  assert.deepEqual(await recoverNativeWallets(opts), { recovered: 0, failed: 1 })
  assert.equal(restoreCalls.length, 0)
  assert.equal(writes.length, 0)

  const result = await migrateMnemonicsToWalletHash({
    platform: 'ios',
    getVault: () => [{}]
  })
  assert.equal(result.status, 'unreadable')
  assert.equal(SecureStoragePlugin._store.get('mn'), 'not a valid mnemonic')
  assert.equal(SecureStoragePlugin._store.has('mnemonic_migration_completed'), false)
  assert.equal(writes.length, 0)
})

SecureStoragePlugin.set = originalSet
SecureStoragePlugin.keys = originalKeys

console.log(`\n${pass.length} scenarios passed`)
