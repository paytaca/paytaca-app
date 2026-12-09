import assert from 'node:assert/strict'
import { buildReadOnlyCursorUpdate } from '../src/utils/readonly-wallet-cursors.js'

function makeEntry ({ lastAddressIndex = 2 } = {}) {
  return {
    name: 'read-only test',
    deleted: false,
    wallet: {
      bch: {
        walletHash: 'mainnet-hash',
        lastAddressIndex
      }
    },
    chipnet: {
      bch: {
        walletHash: 'chipnet-hash',
        lastAddressIndex
      }
    },
    readOnly: {
      networks: {
        mainnet: {
          lastUsedDepositAddressIndex: 1,
          lastUsedChangeAddressIndex: 1,
          lastIssuedDepositAddressIndex: 1
        },
        chipnet: {}
      }
    }
  }
}

const addressSetAt = (index) => ({
  receiving: `bitcoincash:receive-${index}`,
  change: `bitcoincash:change-${index}`
})

describe('read-only cursor updates', () => {
  it('advances the wallet and read-only cursors after discovery', () => {
    const update = buildReadOnlyCursorUpdate({
      entry: makeEntry(),
      network: 'mainnet',
      discoveryResult: {
        highestReceivingIndex: 4,
        highestChangeIndex: 3
      },
      getAddressSetAt: addressSetAt
    })

    assert.equal(update.walletSnapshot.bch.lastAddressIndex, 5)
    assert.equal(
      update.walletSnapshot.bch.lastAddress,
      'bitcoincash:receive-5'
    )
    assert.equal(
      update.walletSnapshot.bch.lastChangeAddress,
      'bitcoincash:change-4'
    )
    assert.deepEqual(
      update.indexValues.map(({ kind, value }) => [kind, value]),
      [
        ['lastUsedDepositAddressIndex', 4],
        ['lastUsedChangeAddressIndex', 3],
        ['lastIssuedDepositAddressIndex', 4]
      ]
    )
  })

  it('uses the scanned wallet network state over stale vault state', () => {
    const entry = makeEntry()
    entry.readOnly.networks.mainnet = {}

    const update = buildReadOnlyCursorUpdate({
      entry,
      network: 'mainnet',
      discoveryResult: {
        highestReceivingIndex: 1,
        highestChangeIndex: 1
      },
      getAddressSetAt: addressSetAt,
      networkState: {
        lastUsedDepositAddressIndex: 2,
        lastUsedChangeAddressIndex: 5,
        lastIssuedDepositAddressIndex: 2
      }
    })

    assert.equal(update.walletSnapshot.bch.lastAddressIndex, 2)
    assert.equal(
      update.walletSnapshot.bch.lastChangeAddress,
      'bitcoincash:change-6'
    )
    assert.deepEqual(
      update.indexValues.map(({ kind, value }) => [kind, value]),
      [
        ['lastUsedDepositAddressIndex', 2],
        ['lastUsedChangeAddressIndex', 5],
        ['lastIssuedDepositAddressIndex', 2]
      ]
    )
  })

  it('does not regress an already advanced wallet cursor', () => {
    const update = buildReadOnlyCursorUpdate({
      entry: makeEntry({ lastAddressIndex: 6 }),
      network: 'mainnet',
      discoveryResult: {
        highestReceivingIndex: 2,
        highestChangeIndex: 1
      },
      getAddressSetAt: addressSetAt
    })

    assert.equal(update.walletSnapshot.bch.lastAddressIndex, 6)
    assert.equal(
      update.walletSnapshot.bch.lastAddress,
      'bitcoincash:receive-6'
    )
  })

  it('updates the chipnet snapshot when scanning chipnet', () => {
    const entry = makeEntry()
    const update = buildReadOnlyCursorUpdate({
      entry,
      network: 'chipnet',
      discoveryResult: {
        highestReceivingIndex: 2,
        highestChangeIndex: 2
      },
      getAddressSetAt: (index) => ({
        receiving: `bchtest:receive-${index}`,
        change: `bchtest:change-${index}`
      })
    })

    assert.equal(update.chipnetSnapshot.bch.lastAddressIndex, 3)
    assert.equal(
      update.walletSnapshot.bch.lastAddressIndex,
      entry.wallet.bch.lastAddressIndex
    )
  })

  it('returns null for mnemonic wallet entries', () => {
    let called = false
    const update = buildReadOnlyCursorUpdate({
      entry: {
        wallet: { bch: { lastAddressIndex: 3 } },
        chipnet: { bch: { lastAddressIndex: 3 } }
      },
      network: 'mainnet',
      discoveryResult: { highestReceivingIndex: 2, highestChangeIndex: 2 },
      getAddressSetAt: () => {
        called = true
        return {
          receiving: 'bitcoincash:receive',
          change: 'bitcoincash:change'
        }
      }
    })

    assert.equal(update, null)
    assert.equal(called, false)
  })

  it('returns null when there is no vault entry', () => {
    assert.equal(buildReadOnlyCursorUpdate({
      entry: null,
      network: 'mainnet',
      discoveryResult: { highestReceivingIndex: 1, highestChangeIndex: 1 },
      getAddressSetAt: addressSetAt
    }), null)
  })
})
