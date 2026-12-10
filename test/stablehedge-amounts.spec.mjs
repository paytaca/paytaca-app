import assert from 'node:assert/strict'
import { parsePriceMessage, parseTokenData, satoshisToToken, tokenToSatoshis } from '../src/wallet/stablehedge/token-utils.ts'
import {
  extractStablehedgeTxData,
  parseStablehedgeHistory,
  parseStablehedgeTxData,
} from '../src/wallet/stablehedge/history-utils.ts'

describe('stablehedge token amount conversion', () => {
  it('converts satoshis to token units at the price, rounding down unless ceil is set', () => {
    assert.equal(satoshisToToken(100000000, 34123), 34123n)
    assert.equal(satoshisToToken(12345, 34123), 4n)
    assert.equal(satoshisToToken(12345, 34123, true), 5n)
    assert.equal(satoshisToToken(100000000n, 34123n, true), 34123n)
    assert.equal(satoshisToToken('546', '3412300'), 18n)
  })

  it('converts token units to satoshis at the price, rounding down unless ceil is set', () => {
    assert.equal(tokenToSatoshis(100, 34123), 293057n)
    assert.equal(tokenToSatoshis(100, 34123, true), 293058n)
    assert.equal(tokenToSatoshis(34123, 34123, true), 100000000n)
    assert.equal(tokenToSatoshis('1', 1), 100000000n)
  })

  it('truncates negative amounts toward zero, also with ceil', () => {
    assert.equal(satoshisToToken(-12345, 34123), -4n)
    assert.equal(satoshisToToken(-12345, 34123, true), -4n)
    assert.equal(tokenToSatoshis(-100, 34123, true), -293057n)
  })

  it('throws on a zero price or a non-integer amount', () => {
    assert.throws(() => tokenToSatoshis(1, 0), RangeError)
    assert.throws(() => satoshisToToken(1.5, 34123), RangeError)
    assert.throws(() => satoshisToToken('abc', 34123), SyntaxError)
  })
})

describe('stablehedge token data parsing', () => {
  const priceMessage = {
    pubkey: '02ab', message: 'aa', signature: 'bb', price_value: 34123, price_sequence: 7, message_sequence: 8, message_timestamp: 1700000000,
  }

  it('maps the API fields and parses the price message', () => {
    assert.deepEqual(parseTokenData({ category: 'cat', currency: 'USD', decimals: 2, price_message: priceMessage }), {
      category: 'cat',
      currency: 'USD',
      decimals: 2,
      priceMessage: {
        pubkey: '02ab', message: 'aa', signature: 'bb', priceValue: 34123, priceSequence: 7, messageSequence: 8, messageTimestamp: 1700000000,
      },
    })
  })

  it('leaves out a missing price message', () => {
    const result = parseTokenData({ category: 'cat', currency: 'USD', decimals: 2, price_message: null })
    assert.equal('priceMessage' in result, false)
    assert.deepEqual(parseTokenData(undefined), { category: undefined, currency: undefined, decimals: undefined })
    assert.equal(parsePriceMessage(null), null)
  })
})

describe('stablehedge history parsing', () => {
  it('makes deposits and injections negative in satoshis and redemptions negative in tokens', () => {
    assert.deepEqual(parseStablehedgeTxData(JSON.stringify({
      id: 3, redemption_contract: 'r', transaction_type: 'deposit', price: 34000, currency: 'USD', satoshis: 100000, amount: 34,
    })), {
      id: 3,
      redemptionContract: 'r',
      transactionType: 'deposit',
      transactionTypeText: 'Deposit',
      price: 34000,
      currency: 'USD',
      satoshis: -100000,
      amount: 34,
      bch: -0.001,
    })
    const redeem = parseStablehedgeTxData({ transactionType: 'redeem', satoshis: 2000, amount: 12, redemptionContract: 'r2' })
    assert.equal(redeem.satoshis, 2000)
    assert.equal(redeem.amount, -12)
    assert.equal(redeem.bch, 0.00002)
    assert.equal(parseStablehedgeTxData('{"transaction_type":"inject","satoshis":-2500}').satoshis, -2500)
  })

  it('returns nothing for invalid JSON or a record without the stablehedge attribute', () => {
    assert.equal(parseStablehedgeTxData('not json'), undefined)
    assert.equal(extractStablehedgeTxData({ attributes: [{ key: 'other', value: '{}' }] }), undefined)
    assert.equal(extractStablehedgeTxData(undefined), undefined)
  })

  it('reads the stablehedge attribute of a transaction record', () => {
    const data = extractStablehedgeTxData({
      attributes: [{ key: 'other', value: 'x' }, { key: 'stablehedge_transaction', value: '{"transaction_type":"redeem","amount":5}' }],
    })
    assert.equal(data.transactionType, 'redeem')
    assert.equal(data.amount, -5)
  })

  it('parses a history record, and an empty record when called without one', () => {
    assert.deepEqual(parseStablehedgeHistory({
      id: 1, redemption_contract_address: 'a', status: 'success', transaction_type: 'redeem', category: 'c', price_value: 3400, satoshis: 123456, amount: 42, fee_sats: 300, txid: 't', result_message: 'ok', resolved_at: '2025-01-02T03:04:05Z', created_at: '2025-01-01T00:00:00Z',
    }), {
      id: 1,
      redemptionContractAddress: 'a',
      status: 'success',
      txType: 'redeem',
      txTypeText: 'Redeem',
      category: 'c',
      priceValue: 3400,
      bch: 0.00123456,
      amount: 42,
      fee: 0.000003,
      txid: 't',
      resultMessage: 'ok',
      timestamp: 1735787045000,
    })
    const empty = parseStablehedgeHistory()
    assert.equal(empty.id, undefined)
    assert.ok(Number.isNaN(empty.bch))
    assert.ok(Number.isNaN(empty.timestamp))
    assert.equal(parseStablehedgeHistory({ transaction_type: 'other', created_at: '2025-01-01T00:00:00Z' }).txTypeText, 'other')
  })
})
