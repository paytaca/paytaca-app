import assert from 'node:assert/strict'
import { isCurrentWallet } from '../src/utils/asset-utils.js'

function makeStore ({ isChipnet = false, walletHash = 'current-wallet' } = {}) {
  return {
    getters: {
      'global/isChipnet': isChipnet,
      'global/getWallet': () => ({ walletHash }),
    },
  }
}

describe('asset balance wallet scoping', () => {
  it('accepts a response from the active wallet and network', () => {
    assert.equal(
      isCurrentWallet(makeStore(), 'bch', 'current-wallet', 'mainnet'),
      true
    )
  })

  it('rejects a response from the other network', () => {
    assert.equal(
      isCurrentWallet(makeStore({ isChipnet: false }), 'bch', 'current-wallet', 'chipnet'),
      false
    )
  })

  it('rejects a response from a different wallet', () => {
    assert.equal(
      isCurrentWallet(makeStore(), 'bch', 'old-wallet', 'mainnet'),
      false
    )
  })

  it('rejects a response while the current wallet hash is unavailable', () => {
    assert.equal(
      isCurrentWallet(makeStore({ walletHash: null }), 'bch', 'current-wallet', 'mainnet'),
      false
    )
  })

  it('rejects an unscoped response with an unknown wallet hash', () => {
    assert.equal(
      isCurrentWallet(makeStore(), 'bch', 'unknown', 'mainnet'),
      false
    )
  })

  it('accepts a chipnet response on the active chipnet network', () => {
    assert.equal(
      isCurrentWallet(makeStore({ isChipnet: true }), 'bch', 'current-wallet', 'chipnet'),
      true
    )
  })
})
