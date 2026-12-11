import assert from 'node:assert/strict'
import ReadOnlyWallet from '../src/lib/readonly-wallet/readonly-wallet.js'

// Public BIP39 test account xpub (depth 3, m/44'/145'/0').
const TEST_XPUB = 'xpub6ByHsPNSQXTWZ7PLESMY2FufyYWtLXagSUpMQq7Un96SiThZH2iJB1X7pwviH1WtKVeDP6K8d6xxFzzoaFzF3s8BKCZx8oEDdDkNnp4owAZ'

function makeWallet (network = 'mainnet') {
  return new ReadOnlyWallet({
    xpub: TEST_XPUB,
    networks: {
      mainnet: {},
      chipnet: {},
    },
  }, { network })
}

function makeApi ({ usedReceiving = [], usedChange = [] } = {}) {
  return {
    BCH: {
      _api: {
        async post (path, payload) {
          assert.equal(path, 'wallet/address-discover/')
          return {
            data: {
              results: payload.address_sets.map(({ address_index }) => ({
                address_index,
                receiving: {
                  address: `bitcoincash:receiving-${address_index}`,
                  has_history: usedReceiving.includes(address_index),
                },
                change: {
                  address: `bitcoincash:change-${address_index}`,
                  has_history: usedChange.includes(address_index),
                },
              })),
            },
          }
        },
      },
    },
  }
}

async function discover (wallet, api, options = {}) {
  wallet._wallets[wallet.network] = api
  return wallet.discoverAddressRange({
    network: wallet.network,
    gapLimit: 5,
    maxScans: 10,
    batchSize: 5,
    subscribe: false,
    ...options,
  })
}

describe('read-only wallet address cursors', () => {
  it('keeps the last used index separate from the next deposit index', async () => {
    const wallet = makeWallet()
    const result = await discover(wallet, makeApi({
      usedReceiving: [4],
      usedChange: [4],
    }))

    assert.equal(result.success, true)
    assert.equal(result.highestReceivingIndex, 4)
    assert.equal(result.highestChangeIndex, 4)
    assert.equal(wallet.networks.mainnet.lastUsedDepositAddressIndex, 4)
    assert.equal(wallet.networks.mainnet.lastIssuedDepositAddressIndex, 4)
    assert.equal(wallet.networks.mainnet.lastUsedChangeAddressIndex, 4)
    assert.equal(wallet.getDepositAddress().addressIndex, 5)
    assert.equal(wallet.getChangeAddress().addressIndex, 5)
  })

  it('uses index 0 for the next deposit when no history exists', async () => {
    const wallet = makeWallet()
    const result = await discover(wallet, makeApi(), {
      gapLimit: 2,
      maxScans: 5,
    })

    assert.equal(result.success, true)
    assert.equal(result.highestReceivingIndex, -1)
    assert.equal(wallet.networks.mainnet.lastIssuedDepositAddressIndex, -1)
    assert.equal(wallet.getDepositAddress().addressIndex, 0)
  })

  it('subscribes index 0 when a zero-history wallet has no discovered range', async () => {
    const wallet = makeWallet()
    let subscribed = null
    wallet.subscribeAddressSets = async (sets) => {
      subscribed = sets
      return { success: true }
    }

    const result = await discover(wallet, makeApi(), {
      gapLimit: 2,
      maxScans: 5,
      subscribe: true,
    })

    assert.equal(result.success, true)
    assert.equal(subscribed.length, 1)
    assert.equal(subscribed[0].address_index, 0)
  })

  it('subscribes through the highest discovered index', async () => {
    const wallet = makeWallet()
    let subscribed = null
    wallet.subscribeAddressSets = async (sets) => {
      subscribed = sets
      return { success: true }
    }

    const result = await discover(wallet, makeApi({
      usedReceiving: [4],
      usedChange: [4],
    }), { subscribe: true })

    assert.equal(result.success, true)
    assert.deepEqual(
      subscribed.map(({ address_index }) => address_index),
      [0, 1, 2, 3, 4]
    )
  })

  it('falls back to index 0 when discovery is unavailable', async () => {
    const wallet = makeWallet()
    let subscribed = null
    wallet._wallets.mainnet = {
      BCH: {
        _api: {
          async post () {
            const error = new Error('discovery unavailable')
            error.response = { status: 404 }
            throw error
          },
        },
      },
    }
    wallet.subscribeAddressSets = async (sets) => {
      subscribed = sets
      return { success: true }
    }

    const result = await wallet.bootstrapWallet('mainnet')

    assert.equal(result.success, true)
    assert.equal(result.highestIndex, -1)
    assert.equal(subscribed.length, 1)
    assert.equal(subscribed[0].address_index, 0)
  })

  it('keeps legacy wallet hashes on the v1 subscription path', async () => {
    const wallet = new ReadOnlyWallet({
      xpub: TEST_XPUB,
      walletHashes: { mainnet: 'legacy-wallet-hash' },
    }, { network: 'mainnet' })
    let captured = null
    wallet._wallets.mainnet = {
      async subscribe (data) {
        captured = data
        return { success: true }
      },
      BCH: { _api: {} },
    }

    assert.equal(wallet.walletHashFor('mainnet'), 'legacy-wallet-hash')
    assert.equal(wallet.isLegacyWalletHash('mainnet'), true)

    await wallet.subscribeAddressSet(
      { receiving: 'bitcoincash:receive', change: 'bitcoincash:change' },
      0
    )

    assert.equal(captured.walletHash, 'legacy-wallet-hash')
    assert.equal(captured.xpub, undefined)
    assert.equal(captured.projectId, undefined)
  })

  it('uses the v2 endpoint and xpub for new wallets', async () => {
    const wallet = makeWallet()
    let captured = null
    wallet._wallets.mainnet = {
      BCH: {
        _api: {
          async post (path, payload) {
            captured = { path, payload }
            return { data: { success: true } }
          },
        },
      },
    }

    await wallet.subscribeAddressSet(
      { receiving: 'bitcoincash:receive', change: 'bitcoincash:change' },
      0
    )

    assert.equal(captured.path, 'v2/subscription/')
    assert.equal(captured.payload.xpub, TEST_XPUB)
    assert.equal(captured.payload.wallet_hash, wallet.walletHashFor('mainnet'))
  })
})
