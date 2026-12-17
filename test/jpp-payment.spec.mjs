import assert from 'node:assert/strict'

import {
  JPP_DEFAULT_FEE_PER_BYTE,
  JSONPaymentProtocol
} from '../src/wallet/payment-uri.js'
import { binToHex, decodeTransactionBCH, hexToBin } from '@bitauth/libauth'
import { TransactionBalancer } from '../src/wallet/stablehedge/transaction-utils.js'
import { toTokenAddress } from '../src/utils/crypto.ts'
import {
  setWatchtowerP2pkhTemplateFactory,
  watchtowerUtxoToCashscript
} from './mocks/jpp-utxo-utils.mjs'

const CATEGORY = 'aa'.repeat(32)
const NFT_COMMITMENT = 'beef'
const CHANGE_ADDRESS = 'bitcoincash:qpm2qsznhks23z7629mms6s4cwef74vcwvy22gdx6a'
const TOKEN_ADDRESS = toTokenAddress(CHANGE_ADDRESS)
const NFT_TXID = '11'.repeat(32)
const FT_TXID = '22'.repeat(32)
const BCH_TXID = '33'.repeat(32)

function makeJpp ({
  outputs,
  feePerByte = 1.1,
  paymentUrl = 'https://pay.example/invoice',
  network = 'main'
} = {}) {
  return new JSONPaymentProtocol({
    paymentUrl,
    chain: 'BCH',
    currency: 'BCH',
    network,
    requiredFeePerByte: feePerByte,
    outputs,
    time: new Date().toISOString(),
    expires: new Date(Date.now() + 60_000).toISOString()
  })
}

function nftOutput (amount, { category = CATEGORY, commitment = NFT_COMMITMENT } = {}) {
  return {
    address: TOKEN_ADDRESS,
    amount: 1000,
    token: {
      category,
      amount,
      nft: { capability: 'none', commitment }
    }
  }
}

function ftOutput (amount, category = CATEGORY) {
  return {
    address: TOKEN_ADDRESS,
    amount: 1000,
    token: { category, amount }
  }
}

function bchOutput (amount = 1000) {
  return { address: CHANGE_ADDRESS, amount }
}

// WatchtowerUtxo shape: `value` is BCH satoshis; `amount` is the fungible
// token amount. This mirrors the production Watchtower API payload.
function nftUtxo ({ amount = 0, value = 5000, capability = 'none', commitment = NFT_COMMITMENT, txid = NFT_TXID } = {}) {
  return {
    txid,
    vout: 0,
    value,
    address_path: "m/44'/145'/0'/1/0",
    tokenid: CATEGORY,
    amount,
    capability,
    commitment
  }
}

// WatchtowerUtxo shape: `value` is BCH satoshis; `amount` is the fungible
// token amount.
function ftUtxo ({ amount, value = 2000, txid = FT_TXID } = {}) {
  return {
    txid,
    vout: 0,
    value,
    address_path: "m/44'/145'/0'/1/1",
    tokenid: CATEGORY,
    amount
  }
}

function bchUtxo ({ value = 100_000, txid = BCH_TXID } = {}) {
  return {
    txid,
    vout: 0,
    value,
    address_path: "m/44'/145'/0'/1/2"
  }
}

function setUtxos (jpp, { nft = [], ft = [], bch = [] } = {}) {
  jpp.getUtxosFromWallet = async (_wallet, category, nftFilter) => {
    if (category && nftFilter) return nft
    if (category) return ft
    return bch
  }
}

async function prepare (jpp, wallet = {}) {
  return jpp.prepareTransaction(wallet, CHANGE_ADDRESS)
}

describe('JSON Payment Protocol', () => {
  describe('fee rate', () => {
    it('uses the default for missing, non-positive, or non-finite values', () => {
      for (const value of [undefined, null, 0, -1, 'nope', Infinity, NaN]) {
        assert.equal(JSONPaymentProtocol.parseFeePerByte(value), JPP_DEFAULT_FEE_PER_BYTE)
      }
    })

    it('parses a finite positive rate', () => {
      assert.equal(JSONPaymentProtocol.parseFeePerByte('2.5'), 2.5)
    })

    it('accepts a rate exactly at the cap', () => {
      const jpp = makeJpp({ outputs: [bchOutput()], feePerByte: 5 })
      assert.equal(jpp.validateFeeRate(), 5)
    })

    it('rejects an invoice rate above the cap before fetching UTXOs', async () => {
      const jpp = makeJpp({ outputs: [bchOutput()], feePerByte: 5.01 })
      let fetched = false
      jpp.getUtxosFromWallet = async () => {
        fetched = true
        return []
      }

      await assert.rejects(() => prepare(jpp), /too high/)
      assert.equal(fetched, false)
    })
  })

  describe('network', () => {
    it('rejects a non-mainnet invoice before fetching UTXOs', async () => {
      const jpp = makeJpp({ outputs: [bchOutput()], network: 'test' })
      let fetched = false
      jpp.getUtxosFromWallet = async () => {
        fetched = true
        return []
      }

      await assert.rejects(() => prepare(jpp), /Unsupported network/)
      assert.equal(fetched, false)
    })
  })

  describe('HTTPS payment links', () => {
    it('accepts an HTTPS link', () => {
      const link = JSONPaymentProtocol.getPaymentLink(
        'https://pay.example/?r=https%3A%2F%2Fpay.example%2Finvoice'
      )
      assert.equal(link?.href, 'https://pay.example/invoice')
    })

    it('rejects an HTTP redirect target', () => {
      const link = JSONPaymentProtocol.getPaymentLink(
        'https://pay.example/?r=http%3A%2F%2Fpay.example%2Finvoice'
      )
      assert.equal(link, null)
    })

    it('fetch rejects an HTTP redirect target', async () => {
      await assert.rejects(
        () => JSONPaymentProtocol.fetch(
          'https://pay.example/?r=http%3A%2F%2Fpay.example%2Finvoice'
        ),
        /HTTPS/
      )
    })

    it('rejects a non-HTTPS payment URL on the payment object', () => {
      assert.throws(
        () => makeJpp({ outputs: [bchOutput()], paymentUrl: 'http://pay.example/invoice' }),
        /HTTPS/
      )
    })
  })

  describe('token outputs', () => {
    it('normalizes missing NFT token amounts and commitments', () => {
      const output = JSONPaymentProtocol.toBuilderOutput({
        address: TOKEN_ADDRESS,
        amount: 1000,
        token: {
          category: CATEGORY,
          nft: { capability: 'none' }
        }
      })

      assert.equal(output.amount, 1000n)
      assert.equal(output.token.amount, 0n)
      assert.equal(output.token.nft.commitment, '')
    })

    it('does not treat an empty NFT object as an NFT', () => {
      const output = JSONPaymentProtocol.toBuilderOutput({
        address: TOKEN_ADDRESS,
        amount: 1000,
        token: {
          category: CATEGORY,
          amount: 5,
          nft: {}
        }
      })

      assert.equal(output.token.nft, undefined)
    })

    it('counts the fungible amount attached to an NFT output', () => {
      const jpp = makeJpp({ outputs: [nftOutput(10), ftOutput(5)] })
      assert.deepEqual(jpp.tokenAmounts, [{ category: CATEGORY, amount: 15 }])
    })

    it('maps Watchtower value and amount fields to CashScript satoshis and tokens', () => {
      const cashscriptUtxo = watchtowerUtxoToCashscript(nftUtxo({ amount: 25, value: 5000 }))

      assert.equal(cashscriptUtxo.satoshis, 5000n)
      assert.equal(cashscriptUtxo.token.amount, 25n)
      assert.equal(cashscriptUtxo.token.nft.commitment, NFT_COMMITMENT)
    })
  })

  describe('preparation', () => {
    it('returns surplus fungible tokens from an NFT UTXO as change', async () => {
      const jpp = makeJpp({ outputs: [nftOutput(10)] })
      const wallet = {}
      setUtxos(jpp, {
        nft: [nftUtxo({ amount: 25, value: 5000 })],
        bch: [bchUtxo()]
      })

      const prepared = await prepare(jpp, wallet)

      assert.equal(jpp.wallet, wallet)
      assert.equal(prepared.builder.tokenChange(CATEGORY), 0n)
      const tokenChange = prepared.builder.outputs.find(output => (
        output.token?.category === CATEGORY &&
        output.token?.amount === 15n &&
        !output.token?.nft
      ))
      assert.ok(tokenChange, 'expected fungible token change output')
      assert.equal(prepared.builder.inputs.every(input => !input.template), true)
      assert.throws(() => jpp.signPreparedTx(), /not verified/)
    })

    it('matches an NFT UTXO when the invoice omits amount and commitment', async () => {
      const jpp = makeJpp({
        outputs: [{
          address: TOKEN_ADDRESS,
          amount: 1000,
          token: {
            category: CATEGORY,
            nft: { capability: 'none' }
          }
        }]
      })
      setUtxos(jpp, {
        nft: [nftUtxo({ amount: 0, commitment: '' })],
        bch: [bchUtxo()]
      })

      const prepared = await prepare(jpp)

      assert.equal(prepared.builder.inputs[0].txid, NFT_TXID)
      assert.equal(prepared.builder.inputs[0].token.amount, 0n)
      assert.equal(prepared.builder.tokenChange(CATEGORY), 0n)
      assert.equal(
        prepared.builder.outputs.some(output => (
          output.token?.category === CATEGORY && output.token?.amount > 0n
        )),
        false
      )
    })

    it('adds fungible UTXOs when the NFT UTXO cannot cover the output amount', async () => {
      const jpp = makeJpp({ outputs: [nftOutput(10)] })
      setUtxos(jpp, {
        nft: [nftUtxo({ amount: 5, value: 5000 })],
        ft: [ftUtxo({ amount: 5, value: 2000 })],
        bch: [bchUtxo()]
      })

      const prepared = await prepare(jpp)

      assert.equal(prepared.builder.tokenChange(CATEGORY), 0n)
      assert.deepEqual(
        prepared.builder.inputs.map(input => input.txid),
        [NFT_TXID, FT_TXID]
      )
    })

    it('never uses an NFT UTXO as fungible-token funding', async () => {
      const jpp = makeJpp({ outputs: [nftOutput(10)] })
      const decoyNft = nftUtxo({
        amount: 100,
        value: 5000,
        capability: 'mutable',
        commitment: 'cafe',
        txid: '44'.repeat(32)
      })
      setUtxos(jpp, {
        nft: [nftUtxo({ amount: 5, value: 5000 })],
        ft: [decoyNft, ftUtxo({ amount: 5, value: 2000 })],
        bch: [bchUtxo()]
      })

      const prepared = await prepare(jpp)

      assert.deepEqual(
        prepared.builder.inputs.map(input => input.txid),
        [NFT_TXID, FT_TXID]
      )
    })

    it('never uses a token-bearing UTXO to fund BCH fees', async () => {
      const jpp = makeJpp({ outputs: [bchOutput(100_000)] })
      setUtxos(jpp, {
        bch: [
          ftUtxo({ amount: 100, value: 200_000, txid: '55'.repeat(32) }),
          bchUtxo({ value: 200_000 })
        ]
      })

      const prepared = await prepare(jpp)

      assert.deepEqual(
        prepared.builder.inputs.map(input => input.txid),
        [BCH_TXID]
      )
    })

    it('rejects an NFT whose fungible amount cannot be covered', async () => {
      const jpp = makeJpp({ outputs: [nftOutput(10)] })
      setUtxos(jpp, {
        nft: [nftUtxo({ amount: 5, value: 5000 })],
        ft: [],
        bch: [bchUtxo()]
      })

      const originalError = console.error
      console.error = () => {}
      try {
        await assert.rejects(() => prepare(jpp), /Not enough token balance/)
      } finally {
        console.error = originalError
      }
    })
  })

  describe('unsigned transaction', () => {
    it('encodes each input with an empty unlocking bytecode', () => {
      const builder = new TransactionBalancer()
      builder.inputs.push({ txid: NFT_TXID, vout: 0, satoshis: 10_000n })
      builder.inputs.push({ txid: FT_TXID, vout: 1, satoshis: 20_000n })
      builder.outputs.push({ to: CHANGE_ADDRESS, amount: 1000n })

      const decoded = decodeTransactionBCH(hexToBin(builder.buildUnsigned()))

      assert.equal(typeof decoded, 'object')
      assert.equal(decoded.inputs.length, 2)
      assert.equal(decoded.outputs.length, 1)
      assert.equal(decoded.inputs[0].outpointIndex, 0)
      assert.equal(decoded.inputs[1].outpointIndex, 1)
      assert.equal(binToHex(decoded.inputs[0].outpointTransactionHash), NFT_TXID)
      assert.equal(binToHex(decoded.inputs[1].outpointTransactionHash), FT_TXID)
      assert.equal(decoded.inputs[0].unlockingBytecode.length, 0)
      assert.equal(decoded.inputs[1].unlockingBytecode.length, 0)
    })
  })

  describe('signing', () => {
    afterEach(() => setWatchtowerP2pkhTemplateFactory(null))

    it('attaches signing templates only during the build and strips them afterwards', () => {
      const jpp = makeJpp({ outputs: [bchOutput()] })
      const wallet = { id: 'fake-wallet' }
      const templates = [{ id: 'first' }, { id: 'second' }]
      const inputs = [
        { txid: NFT_TXID, vout: 0 },
        { txid: FT_TXID, vout: 1 }
      ]
      const inputUtxos = [
        nftUtxo({ amount: 0, value: 5000 }),
        ftUtxo({ amount: 5, value: 2000 })
      ]
      const calls = []
      let buildCount = 0

      const builder = {
        inputs,
        build () {
          buildCount++
          assert.equal(inputs[0].template, templates[0])
          assert.equal(inputs[1].template, templates[1])
          return 'signed-hex'
        }
      }

      jpp.wallet = wallet
      jpp.preparedTx = { builder, verified: true, inputUtxos }
      setWatchtowerP2pkhTemplateFactory((utxo, receivedWallet) => {
        calls.push({ utxo, wallet: receivedWallet })
        return templates[calls.length - 1]
      })

      assert.equal(jpp.signPreparedTx(), 'signed-hex')
      assert.equal(buildCount, 1)
      assert.deepEqual(calls.map(call => call.utxo), inputUtxos)
      assert.deepEqual(calls.map(call => call.wallet), [wallet, wallet])
      assert.equal(inputs[0].template, undefined)
      assert.equal(inputs[1].template, undefined)
      assert.equal(jpp.signedTxHex, 'signed-hex')
    })

    it('strips signing templates when the build fails', () => {
      const jpp = makeJpp({ outputs: [bchOutput()] })
      const template = { id: 'first' }
      const input = { txid: NFT_TXID, vout: 0 }
      const builder = {
        inputs: [input],
        build () {
          assert.equal(input.template, template)
          throw new Error('build failed')
        }
      }

      jpp.wallet = {}
      jpp.preparedTx = { builder, verified: true, inputUtxos: [{}] }
      setWatchtowerP2pkhTemplateFactory(() => template)

      assert.throws(() => jpp.signPreparedTx(), /build failed/)
      assert.equal(input.template, undefined)
    })

    it('clears the wallet and prepared transaction after payment', () => {
      const jpp = makeJpp({ outputs: [bchOutput()] })
      jpp.wallet = {}
      jpp.preparedTx = { builder: { inputs: [] }, verified: true, inputUtxos: [] }
      jpp.signedTxHex = 'signed-hex'

      jpp.clearSigningState()

      assert.equal(jpp.wallet, null)
      assert.equal(jpp.preparedTx, null)
      assert.equal(jpp.signedTxHex, null)
    })
  })
})
