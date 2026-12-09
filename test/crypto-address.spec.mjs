import assert from 'node:assert/strict'
import { encodeCashAddress, hexToBin } from '@bitauth/libauth'
import { addressPayloadHash, addressToPkHash } from '../src/utils/crypto.ts'

const HASH = '76a04053bda0a88bda5177b86a15c3b29f559873'
const address = (prefix, type) => encodeCashAddress(prefix, type, hexToBin(HASH))

describe('addressToPkHash', () => {
  for (const prefix of ['bitcoincash', 'bchtest']) {
    it(`returns the public key hash of a ${prefix} P2PKH address`, () => {
      assert.equal(addressToPkHash(address(prefix, 'p2pkh')), HASH)
    })

    it(`returns the public key hash of a token-aware ${prefix} P2PKH address`, () => {
      assert.equal(addressToPkHash(address(prefix, 'p2pkhWithTokens')), HASH)
    })

    it(`rejects ${prefix} P2SH addresses instead of returning the script hash`, () => {
      assert.throws(() => addressToPkHash(address(prefix, 'p2sh')), /Expected a P2PKH address/)
      assert.throws(() => addressToPkHash(address(prefix, 'p2shWithTokens')), /Expected a P2PKH address/)
    })
  }

  it('rejects a P2SH32 address', () => {
    const p2sh32 = encodeCashAddress('bitcoincash', 'p2sh', hexToBin('22'.repeat(32)))
    assert.throws(() => addressToPkHash(p2sh32), /Expected a P2PKH address/)
  })

  it('throws an Error for input that is not a CashAddress', () => {
    assert.throws(() => addressToPkHash('not an address'), Error)
    assert.throws(() => addressToPkHash(''), Error)
    assert.throws(() => addressToPkHash(address('bitcoincash', 'p2pkh').split(':')[1]), Error)
  })
})

describe('addressPayloadHash', () => {
  it('returns the 20-byte hash of P2PKH and P2SH addresses alike, for existing escrows', () => {
    for (const type of ['p2pkh', 'p2pkhWithTokens', 'p2sh', 'p2shWithTokens']) {
      assert.equal(addressPayloadHash(address('bitcoincash', type)), HASH)
      assert.equal(addressPayloadHash(address('bchtest', type)), HASH)
    }
  })

  it('still rejects input that is not a CashAddress', () => {
    assert.throws(() => addressPayloadHash('not an address'))
  })
})
