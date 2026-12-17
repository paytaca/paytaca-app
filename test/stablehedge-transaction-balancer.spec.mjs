import assert from 'node:assert/strict'
import { encodeCashAddress, hexToBin } from '@bitauth/libauth'
import { cashscriptTxToLibauth, TransactionBalancer } from '../src/wallet/stablehedge/transaction-utils.ts'

const CATEGORY = 'cd'.repeat(32)
const P2PKH = encodeCashAddress('bitcoincash', 'p2pkh', hexToBin('cc'.repeat(20)))
const P2PKH_TOKENS = encodeCashAddress('bitcoincash', 'p2pkhWithTokens', hexToBin('cc'.repeat(20)))
const P2SH = encodeCashAddress('bitcoincash', 'p2sh', hexToBin('aa'.repeat(20)))

function makeBalancer (opts) {
  const balancer = new TransactionBalancer(opts)
  balancer.inputs.push(
    { txid: '01'.repeat(32), vout: 0, satoshis: 10000n },
    { txid: '02'.repeat(32), vout: 1, satoshis: 2000n, token: { category: CATEGORY, amount: 500n } },
  )
  balancer.outputs.push(
    { to: P2PKH, amount: 5000n },
    { to: P2PKH_TOKENS, amount: 1000n, token: { category: CATEGORY, amount: 300n } },
  )
  return balancer
}

describe('stablehedge TransactionBalancer', () => {
  it('sums satoshis and tokens of the inputs and outputs', () => {
    const balancer = makeBalancer()
    assert.equal(balancer.inputSats, 12000n)
    assert.equal(balancer.outputSats, 6000n)
    assert.equal(balancer.inputTokens(CATEGORY), 500n)
    assert.equal(balancer.outputTokens(CATEGORY), 300n)
    assert.equal(balancer.tokenChange(CATEGORY), 200n)
    assert.equal(balancer.tokenChange('ab'.repeat(32)), 0n)
  })

  it('estimates the size with P2PKH inputs and charges at least the fee rate, rounded up', () => {
    const balancer = makeBalancer()
    assert.equal(balancer.txSize, 397n)
    assert.equal(balancer.txFee, 397n)
    assert.equal(balancer.excessSats, 5603n)

    balancer.feePerByte = 1.1
    assert.equal(balancer.txFee, 437n)
    assert.equal(balancer.excessSats, 5563n)

    balancer.feePerByte = 2.5
    assert.equal(balancer.txFee, 993n)

    balancer.feePerByte = 0
    assert.equal(balancer.txFee, 0n)
  })

  it('uses the input size calculator where it returns a size', () => {
    const balancer = makeBalancer({ inputSizeCalculator: utxo => (utxo.token ? 300 : undefined) })
    assert.equal(balancer.txSize, 556n)
  })

  it('counts the larger output count prefix from 253 outputs', () => {
    const balancer = new TransactionBalancer()
    for (let i = 0; i < 252; i++) balancer.outputs.push({ to: P2PKH, amount: 546n })
    assert.equal(balancer.txSize, 8578n)
    balancer.outputs.push({ to: P2PKH, amount: 546n })
    assert.equal(balancer.txSize, 8614n)
  })
})

describe('stablehedge cashscriptTxToLibauth', () => {
  it('uses the contract locking bytecode for inputs without a signature template', () => {
    const { transaction, sourceOutputs } = cashscriptTxToLibauth(P2SH, {
      locktime: 5,
      inputs: [{ txid: '04'.repeat(32), vout: 2, satoshis: 7000n, token: { category: CATEGORY, amount: 1n } }],
      outputs: [{ to: P2PKH, amount: 546n }],
    })
    assert.equal(transaction.version, 2)
    assert.equal(transaction.locktime, 5)
    assert.equal(transaction.inputs[0].outpointIndex, 2)
    assert.equal(transaction.inputs[0].sequenceNumber, 0xfffffffe)
    assert.deepEqual(sourceOutputs[0].lockingBytecode, hexToBin('a914' + 'aa'.repeat(20) + '87'))
    assert.equal(sourceOutputs[0].valueSatoshis, 7000n)
    assert.deepEqual(sourceOutputs[0].token.category, hexToBin(CATEGORY))
  })

  it('throws libauth\'s message for an invalid contract address', () => {
    assert.throws(
      () => cashscriptTxToLibauth('garbage', { locktime: 0, inputs: [{ txid: '04'.repeat(32), vout: 0, satoshis: 1n }], outputs: [] }),
      /Error decoding CashAddress/,
    )
  })
})
