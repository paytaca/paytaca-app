import assert from 'node:assert/strict'
import { encodeBase58Address, encodeCashAddress, hexToBin } from '@bitauth/libauth'
import {
  JPPSourceTypes,
  JSONPaymentProtocol,
  JsonPaymentProtocolError,
  parsePaymentUri,
  parsePaytacaPaymentUri,
} from '../src/wallet/payment-uri.ts'

const HASH = '76a04053bda0a88bda5177b86a15c3b29f559873'
const address = (prefix, type) => encodeCashAddress(prefix, type, hexToBin(HASH))
const stripPrefix = value => value.split(':')[1]
const CATEGORY = 'ab'.repeat(32)

const P2PKH = address('bitcoincash', 'p2pkh')
const P2SH = address('bitcoincash', 'p2sh')
const TOKEN = address('bitcoincash', 'p2pkhWithTokens')
const CHIPNET = address('bchtest', 'p2pkh')
const CHIPNET_TOKEN = address('bchtest', 'p2pkhWithTokens')
const SLP = address('simpleledger', 'p2pkh')
const LEGACY = encodeBase58Address('p2pkh', hexToBin(HASH))

const NOW = 1700000000000

function withNow (now, fn) {
  const realNow = Date.now
  Date.now = () => now
  try {
    return fn()
  } finally {
    Date.now = realNow
  }
}

const parseMain = (content, opts) => parsePaymentUri(content, { chain: 'main', ...opts })

describe('parsePaymentUri with BIP21 URIs', () => {
  for (const target of [P2PKH, P2SH, TOKEN, CHIPNET, CHIPNET_TOKEN]) {
    it(`reads a bare ${stripPrefix(target).slice(0, 1)}-address on the ${target.split(':')[0]} prefix`, () => {
      const data = parseMain(target)
      assert.equal(data.outputs.length, 1)
      assert.equal(data.outputs[0].address, target)
      assert.deepEqual(data.outputs[0].amount, { currency: null, value: null })
      assert.equal(data.asset.chain, 'main')
      assert.equal(data.jpp.valid, false)
      assert.equal(data.timestamp, 0)
      assert.deepEqual(data.otherParams, {})
    })
  }

  it('reads amount, label, message and currency', () => {
    const data = parseMain(`${P2PKH}?amount=0.1&label=Shop%20Name&message=Hi%26there&currency=PHP`)
    assert.deepEqual(data.outputs, [{ address: P2PKH, amount: { currency: 'PHP', value: 0.1 } }])
    assert.equal(data.name, 'Shop Name')
    assert.equal(data.message, 'Hi&there')
    assert.deepEqual(data.otherParams, { currency: 'PHP' })
  })

  it('reads amounts as numbers', () => {
    for (const [raw, value] of [['1e-3', 0.001], ['2', 2], ['0.00000546', 0.00000546]]) {
      assert.equal(parseMain(`${P2PKH}?amount=${raw}`).outputs[0].amount.value, value)
    }
  })

  it('leaves the amount unset when it is zero or empty', () => {
    assert.equal(parseMain(`${P2PKH}?amount=0`).outputs[0].amount.value, null)
    assert.equal(parseMain(`${P2PKH}?amount=`).outputs[0].amount.value, null)
  })

  it('keeps the POS label, timestamp and unknown parameters', () => {
    const pos = `${CATEGORY}-12`
    const data = parseMain(`${P2PKH}?POS=${pos}&ts=1700000000&foo=bar`)
    assert.equal(data.posId, pos)
    assert.equal(data.timestamp, 1700000000)
    assert.deepEqual(data.otherParams, { POS: pos, ts: '1700000000', foo: 'bar' })
  })

  it('rejects an expired request, taking the network time difference into account', () => {
    withNow(NOW, () => {
      assert.throws(() => parseMain(`${P2PKH}?expires=1699999999`), { message: 'PaymentRequestIsExpired' })
      assert.equal(parseMain(`${P2PKH}?expires=1700000100`).outputs[0].address, P2PKH)
      assert.throws(
        () => parseMain(`${P2PKH}?expires=1700000100`, { networkTimeDiff: 200000 }),
        { message: 'PaymentRequestIsExpired' },
      )
    })
  })

  it('returns no output address for addresses that are not CashAddresses', () => {
    for (const content of [`bitcoincash:${LEGACY}`, `${P2PKH.slice(0, -1)}q`, `bitcoin:${LEGACY}`]) {
      const data = parseMain(content)
      assert.equal(data.outputs[0].address, '', content)
      assert.equal(data.jpp.valid, false, content)
    }
  })

  it('rethrows the URL error for text that is not a URI', () => {
    for (const content of ['', 'foo', ' ', '::::', LEGACY, stripPrefix(P2PKH)]) {
      assert.throws(() => parseMain(content), TypeError, content)
    }
  })

  it('refuses SmartBCH payment URIs', () => {
    assert.throws(() => parsePaymentUri(P2PKH, { chain: 'smart' }), { message: 'SmartBCH payment URIs are not supported' })
  })

  it('does not decode BIP21 without a chain option', () => {
    const data = parsePaymentUri(`${P2PKH}?amount=1`)
    assert.equal(data.outputs[0].address, '')
    assert.equal(data.asset.chain, '')
  })

  it('recognises a payment protocol link in the r parameter', () => {
    const data = parseMain('bitcoincash:?r=https://bitpay.com/i/abc')
    assert.equal(data.jpp.valid, true)
    assert.equal(String(data.jpp.paymentUri), 'https://bitpay.com/i/abc')
    assert.equal(data.outputs[0].address, '')
    assert.equal(typeof data.jpp.fetch, 'function')
  })

  it('prefers the address over the r parameter when both are given', () => {
    const data = parseMain(`${P2PKH}?amount=1&r=https://bitpay.com/i/abc`)
    assert.equal(data.outputs[0].address, P2PKH)
    assert.equal(data.jpp.valid, false)
  })

  it('ignores an r parameter that is not a URL', () => {
    for (const content of ['bitcoincash:?r=notaurl', 'bitcoincash:?r=', 'bitcoincash:']) {
      assert.equal(parseMain(content).jpp.valid, false, content)
    }
  })
})

describe('parsePaytacaPaymentUri', () => {
  const plain = stripPrefix(P2PKH)

  it('adds the bitcoincash prefix and reads the amount and its currency', () => {
    const data = parsePaytacaPaymentUri(`paytaca:${plain}@0.5&${stripPrefix(P2SH)}@PHP:100`)
    assert.deepEqual(data.outputs, [
      { address: P2PKH, amount: { currency: undefined, value: 0.5 } },
      { address: P2SH, amount: { currency: 'PHP', value: 100 } },
    ])
    assert.deepEqual(data.asset, { chain: 'main', assetId: 'bch', rawValue: undefined })
  })

  it('is what parsePaymentUri returns for paytaca: URIs', () => {
    assert.deepEqual(parsePaymentUri(`paytaca:${plain}@1`, { chain: 'main' }), parsePaytacaPaymentUri(`paytaca:${plain}@1`))
  })

  it('reads name, message, timestamp and other parameters', () => {
    const data = parsePaytacaPaymentUri(`paytaca:${plain}?name=Shop&message=Thanks&ts=1700000000&foo=bar`)
    assert.equal(data.name, 'Shop')
    assert.equal(data.message, 'Thanks')
    assert.equal(data.timestamp, 1700000000)
    assert.equal(data.pos, undefined)
    assert.deepEqual(data.otherParams, { foo: 'bar' })
  })

  it('passes the POS parameter through to parsePOSLabel and keeps it as rawValue', () => {
    const label = `${CATEGORY}-12`
    const data = parsePaytacaPaymentUri(`paytaca:${plain}?POS=${label}&foo=bar`)
    assert.deepEqual(data.pos, { label, rawValue: label })
    assert.deepEqual(data.otherParams, { foo: 'bar' })
  })

  it('keeps a non-numeric timestamp among the other parameters', () => {
    const data = parsePaytacaPaymentUri(`paytaca:${plain}?ts=abc`)
    assert.equal(data.timestamp, undefined)
    assert.deepEqual(data.otherParams, { ts: 'abc' })
  })

  it('uses the simpleledger prefix for SLP assets', () => {
    const data = parsePaytacaPaymentUri(`paytaca:${stripPrefix(SLP)}@2?asset=slp/${CATEGORY}`)
    assert.deepEqual(data.outputs, [{ address: SLP, amount: { currency: undefined, value: 2 } }])
    assert.deepEqual(data.asset, { chain: 'main', assetId: `slp/${CATEGORY}`, rawValue: `slp/${CATEGORY}` })
  })

  it('rejects outputs that are not addresses of the asset', () => {
    for (const [uri, addresses] of [
      [`paytaca:${plain}?asset=slp/${CATEGORY}`, [`simpleledger:${plain}`]],
      [`paytaca:${stripPrefix(SLP)}`, [`bitcoincash:${stripPrefix(SLP)}`]],
      [`paytaca:${LEGACY}`, [`bitcoincash:${LEGACY}`]],
      [`paytaca:${CHIPNET}`, [`bitcoincash:${CHIPNET}`]],
      [`paytaca:${plain}&`, ['bitcoincash:']],
    ]) {
      assert.throws(() => parsePaytacaPaymentUri(uri), { name: 'InvalidOutputAddress', addresses }, uri)
    }
  })

  it('returns nothing for other schemes', () => {
    assert.equal(parsePaytacaPaymentUri(P2PKH), undefined)
  })
})

describe('JPPSourceTypes.resolve', () => {
  for (const [url, source] of [
    ['https://bitpay.com/i/1', 'bitpay'],
    ['https://test.bitpay.com/i/1', 'bitpay'],
    ['https://pay.bitcoin.com/i/1', 'bitcoin.com'],
    ['https://watchtower.cash/api/jpp/invoices/1/', 'watchtower'],
    ['https://paymenthub.paytaca.com/x', 'bitpay'],
    ['http://localhost:8000/x', 'watchtower'],
    ['http://127.0.0.1:3000/', 'bitpay'],
    ['https://api.anypayinc.com/r/1', 'anypay'],
    ['https://example.com/', 'default'],
    ['notaurl', null],
  ]) {
    it(`resolves ${url} to ${source}`, () => {
      assert.equal(JPPSourceTypes.resolve(url), source)
    })
  }
})

describe('JSONPaymentProtocol', () => {
  const request = {
    network: 'main',
    currency: 'BCH',
    requiredFeePerByte: 1,
    time: '2023-11-14T22:00:00Z',
    expires: '2023-11-14T23:00:00Z',
    memo: 'memo',
    paymentUrl: 'https://bitpay.com/i/abc',
    paymentId: 'abc',
    outputs: [
      { address: stripPrefix(P2PKH), amount: 1000 },
      { address: LEGACY, amount: 2000 },
      { address: TOKEN, amount: 1000, token: { category: CATEGORY, amount: 50 } },
      { address: TOKEN, amount: 1000, token: { category: CATEGORY, amount: 25 } },
      { address: TOKEN, amount: 800, token: { category: 'cd'.repeat(32), amount: 0, nft: { capability: 'none', commitment: 'ab' } } },
      { address: P2PKH, amount: 0 },
      { address: '', amount: 1000 },
    ],
  }

  it('normalises output addresses and drops outputs without an address or amount', () => {
    const jpp = new JSONPaymentProtocol(structuredClone(request))
    assert.deepEqual(jpp.parsed.outputs.map(output => output.address), [P2PKH, P2PKH, TOKEN, TOKEN, TOKEN])
    assert.equal(jpp.source, 'bitpay')
    assert.equal(jpp.total, 5800)
    assert.equal(jpp.totalSendAmountSats, 5800)
    assert.deepEqual(jpp.errors, [])
    assert.deepEqual(jpp.tokenAmounts, [{ category: CATEGORY, amount: 75 }])
    assert.deepEqual(jpp.nfts, [{ category: 'cd'.repeat(32), amount: 0, nft: { capability: 'none', commitment: 'ab' } }])
  })

  it('reports unsupported currency, network and missing outputs', () => {
    const jpp = new JSONPaymentProtocol({ ...request, currency: 'BTC', network: 'test', outputs: [] })
    assert.deepEqual(jpp.errors, ['Unsupported currency', 'Invalid network', 'No outputs found'])
  })

  it('expires by the local clock adjusted by the network time difference', () => {
    const expires = Date.parse(request.expires)
    withNow(expires - 1000, () => {
      assert.equal(new JSONPaymentProtocol(request).expired, false)
      assert.equal(new JSONPaymentProtocol(request, { networkTimeDiff: 2000 }).expired, true)
    })
    withNow(expires + 1000, () => {
      assert.equal(new JSONPaymentProtocol(request).expired, true)
    })
  })

  it('treats a missing expiry as not expired', () => {
    assert.equal(new JSONPaymentProtocol({ ...request, expires: undefined }).expired, false)
  })

  it('reads the payment details of a paid request', () => {
    const txid = 'aa'.repeat(32)
    const jpp = new JSONPaymentProtocol({ ...request, payment: { txid, memo: 'paid', paidAt: '2023-11-14T22:30:00Z', refundTo: P2PKH } })
    assert.deepEqual(jpp.txids, [txid])
    assert.deepEqual(jpp.paymentData, { memo: 'paid', txid, paidAt: new Date('2023-11-14T22:30:00Z'), refundTo: P2PKH })
    assert.equal(new JSONPaymentProtocol(request).paymentData, undefined)
  })

  it('finds the payment link in the r parameter', () => {
    assert.equal(String(JSONPaymentProtocol.getPaymentLink('bitcoincash:?r=https://bitpay.com/i/abc')), 'https://bitpay.com/i/abc')
    assert.equal(JSONPaymentProtocol.isValidPaymentLink('bitcoincash:?r=https://bitpay.com/i/abc'), true)
    assert.equal(JSONPaymentProtocol.isValidPaymentLink(`${P2PKH}?amount=1`), false)
  })

  it('names its errors JsonPaymentProtocolError', () => {
    const error = JsonPaymentProtocolError('Invoice does not accept BCH')
    assert.ok(error instanceof Error)
    assert.equal(error.name, 'JsonPaymentProtocolError')
    assert.equal(error.message, 'Invoice does not accept BCH')
    assert.equal(JSONPaymentProtocol.JsonPaymentProtocolError, JsonPaymentProtocolError)
  })

  it('refuses to sign a transaction that was not prepared and verified', async () => {
    const jpp = new JSONPaymentProtocol(request)
    assert.throws(() => jpp.signPreparedTx(), { name: 'JsonPaymentProtocolError', message: 'Transaction unprepared' })
    await assert.rejects(jpp.verifyPayment(), { name: 'JsonPaymentProtocolError', message: 'Transaction not prepared' })
  })
})
