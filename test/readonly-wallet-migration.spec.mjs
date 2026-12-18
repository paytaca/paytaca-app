import assert from 'node:assert/strict'
import { migrateReadOnlyWalletHash } from '../src/lib/readonly-wallet/index.js'

function makeStore ({ isChipnet = false, entry = null, index = 0 } = {}) {
  const vault = []
  vault[index] = entry
  const store = {
    entry,
    commits: [],
    getters: {
      'global/isChipnet': isChipnet,
      'global/getWalletIndex': index,
      'global/getVault': vault,
    },
    commit (type, payload) {
      store.commits.push({ type, payload })
    },
  }
  globalThis.__readonlyWalletStore = store
  return store
}

function makeWallet ({ success = true } = {}) {
  const hashes = { mainnet: 'old-mainnet-hash', chipnet: 'old-chipnet-hash' }
  const calls = []
  return {
    calls,
    xpubWalletHashFor: () => 'new-xpub-hash',
    walletHashFor: (network) => hashes[network],
    setWalletHash: (network, hash) => {
      hashes[network] = hash
    },
    discoverAddressRange: async ({ network }) => {
      calls.push(network)
      return success
        ? { success: true, complete: true, hitScanLimit: false }
        : { success: false, error: 'discovery_unavailable' }
    },
    toJSON: () => ({ walletHashes: hashes, networks: {} }),
  }
}

function makeEntry () {
  return {
    name: 'read-only test',
    deleted: false,
    wallet: {
      bch: {
        walletHash: 'old-mainnet-hash',
        lastAddressIndex: 4,
      },
    },
    chipnet: {
      bch: {
        walletHash: 'old-chipnet-hash',
        lastAddressIndex: 4,
      },
    },
    readOnly: {
      networks: {
        mainnet: {},
        chipnet: {},
      },
    },
  }
}

describe('read-only wallet hash migration', () => {
  it('migrates only the active network', async () => {
    const index = 0
    const store = makeStore({ isChipnet: false, entry: makeEntry(), index })
    const wallet = makeWallet()

    await migrateReadOnlyWalletHash(index, wallet)

    assert.deepEqual(wallet.calls, ['mainnet'])
    const snapshotCommit = store.commits.find(
      ({ type }) => type === 'global/updateWalletSnapshot'
    )
    assert.equal(
      snapshotCommit.payload.walletSnapshot.bch.walletHash,
      'new-xpub-hash'
    )
    assert.equal(
      snapshotCommit.payload.chipnetSnapshot.bch.walletHash,
      'old-chipnet-hash'
    )
  })

  it('does not repeat a failed migration inside the retry window', async () => {
    const index = 1
    makeStore({ isChipnet: false, entry: makeEntry(), index })
    const first = makeWallet({ success: false })
    await migrateReadOnlyWalletHash(index, first)

    const second = makeWallet({ success: false })
    await migrateReadOnlyWalletHash(index, second)

    assert.deepEqual(first.calls, ['mainnet'])
    assert.deepEqual(second.calls, [])
  })

  it('restores the legacy hash when migration fails', async () => {
    const index = 2
    makeStore({ isChipnet: false, entry: makeEntry(), index })
    const wallet = makeWallet({ success: false })

    await migrateReadOnlyWalletHash(index, wallet)

    assert.equal(wallet.walletHashFor('mainnet'), 'old-mainnet-hash')
  })
})
