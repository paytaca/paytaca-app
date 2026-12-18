import assert from 'node:assert/strict'
import { encodeCashAddress, hexToBin } from '@bitauth/libauth'
import { shortenAddressForDisplay, toP2pkhTestAddress, toP2pkhTestTokenAddress, toP2shTestAddress, toP2shTestTokenAddress } from '../src/utils/address-utils.js'

const MAINNET = 'bitcoincash:qz97djdjktl0dvawp79a73jlq7cy95stcvx8sk9fwe'
const TESTNET = 'bchtest:qz97djdjktl0dvawp79a73jlq7cy95stcvx8sk9fwe'

describe('shortenAddressForDisplay', () => {
  it('shortens a mainnet address passed as a string', () => {
    assert.equal(shortenAddressForDisplay(MAINNET), 'bitcoincash:qz97...9fwe')
  })

  it('shortens a testnet address passed as a string', () => {
    assert.equal(shortenAddressForDisplay(TESTNET), 'bchtest:qz97...9fwe')
  })

  it('shortens an address passed as an object', () => {
    assert.equal(shortenAddressForDisplay({ address: MAINNET }), 'bitcoincash:qz97...9fwe')
    assert.equal(shortenAddressForDisplay({ address: TESTNET }), 'bchtest:qz97...9fwe')
  })

  it('renders nullish or empty input as an empty string', () => {
    assert.equal(shortenAddressForDisplay(), '')
    assert.equal(shortenAddressForDisplay(null), '')
    assert.equal(shortenAddressForDisplay(''), '')
    assert.equal(shortenAddressForDisplay({}), '')
  })
})

describe('testnet address conversions', () => {
  const payload = hexToBin('76a04053bda0a88bda5177b86a15c3b29f559873')
  const mainnet = encodeCashAddress('bitcoincash', 'p2pkh', payload)
  const testnet = type => encodeCashAddress('bchtest', type, payload)

  it('re-encodes the payload on the chipnet prefix with the requested type', () => {
    assert.equal(toP2pkhTestAddress(mainnet), testnet('p2pkh'))
    assert.equal(toP2pkhTestTokenAddress(mainnet), testnet('p2pkhWithTokens'))
    assert.equal(toP2shTestAddress(mainnet), testnet('p2sh'))
    assert.equal(toP2shTestTokenAddress(mainnet), testnet('p2shWithTokens'))
  })

  it('throws for input that is not a CashAddress', () => {
    assert.throws(() => toP2pkhTestAddress('not an address'))
  })
})
