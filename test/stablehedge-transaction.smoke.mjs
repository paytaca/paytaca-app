/**
 * Smoke test for the stablehedge transaction helpers that sign, with the real cashscript and
 * libauth that the unit specs stub out.
 *
 * Run with:
 *   node --experimental-loader ./test/mock-loader.mjs ./test/stablehedge-transaction.smoke.mjs
 * or:
 *   npm run test:smoke
 *
 * The expected transactions are what master's JavaScript TransactionBalancer produced for the
 * same keys and inputs, before src/wallet/stablehedge was converted to TypeScript.
 */
import assert from 'node:assert/strict'
import { HashType, SignatureAlgorithm, SignatureTemplate } from 'cashscript'
import { binToHex, encodeCashAddress, hash160, hashTransaction, hexToBin, secp256k1 } from '@bitauth/libauth'

const { TransactionBalancer, cashscriptTxToLibauth } = await import('../src/wallet/stablehedge/transaction-utils.ts')
const { getStablehedgeBackend } = await import('../src/wallet/stablehedge/api.ts')
const { getRedemptionContractInstance } = await import('../src/wallet/stablehedge/redemption-contract.ts')
const { completeShortProposal } = await import('../src/wallet/stablehedge/short-proposal.ts')

const keys = [1, 2, 3].map(i => hexToBin(String(i).padStart(2, '0').repeat(32)))
const address = (i, type) => encodeCashAddress('bitcoincash', type, hash160(secp256k1.derivePublicKeyCompressed(keys[i])))
const FT = 'cd'.repeat(32)
const NFT = 'ab'.repeat(32)
const P2SH = encodeCashAddress('bitcoincash', 'p2sh', hexToBin('aa'.repeat(20)))

function makeBalancer () {
  const balancer = new TransactionBalancer()
  balancer.inputs.push(
    { txid: '01'.repeat(32), vout: 0, satoshis: 10000n, template: new SignatureTemplate(keys[0]) },
    { txid: '02'.repeat(32), vout: 3, satoshis: 2000n, token: { category: FT, amount: 500n }, template: new SignatureTemplate(keys[1], HashType.SIGHASH_ALL) },
    {
      txid: '03'.repeat(32),
      vout: 1,
      satoshis: 1000n,
      token: { category: NFT, amount: 0n, nft: { capability: 'mutable', commitment: 'beef' } },
      template: new SignatureTemplate(keys[2], HashType.SIGHASH_SINGLE | HashType.SIGHASH_ANYONECANPAY, SignatureAlgorithm.ECDSA),
    },
  )
  balancer.outputs.push(
    { to: address(0, 'p2pkh'), amount: 5000n },
    { to: address(1, 'p2pkhWithTokens'), amount: 1000n, token: { category: FT, amount: 500n } },
    { to: address(2, 'p2pkhWithTokens'), amount: 1000n, token: { category: NFT, amount: 0n, nft: { capability: 'mutable', commitment: 'beef' } } },
  )
  balancer.locktime = 850000
  return balancer
}

function check (name, fn) {
  return Promise.resolve().then(fn).then(
    () => console.log(`  ok - ${name}`),
    (error) => { console.error(`  not ok - ${name}`); throw error },
  )
}

await check('build() signs BCH, fungible token and NFT inputs as master did', () => {
  const balancer = makeBalancer()
  const signed = balancer.build()
  assert.equal(hashTransaction(hexToBin(signed)), 'c4ea5aa05e4a2f85a80f9c0298a73b62e44ceda1e89a49e9d0cbdc5cb4d03b44')
  assert.equal(signed.length / 2, 616)
  assert.equal(balancer.build(), signed)
  assert.equal(balancer.txFee, 609n)
})

await check('buildUnsigned() leaves every unlocking bytecode empty', () => {
  assert.equal(
    makeBalancer().buildUnsigned(),
    '0200000003' +
    '01'.repeat(32) + '00000000' + '00' + 'feffffff' +
    '02'.repeat(32) + '03000000' + '00' + 'feffffff' +
    '03'.repeat(32) + '01000000' + '00' + 'feffffff' +
    '03' +
    '8813000000000000' + '19' + '76a91479b000887626b294a914501a4cd226b58b23598388ac' +
    'e803000000000000' + '3e' + 'ef' + FT + '10' + 'fdf401' + '76a914ebc0ee0b2ab9e8277a600c251475e22a3241a1c188ac' +
    'e803000000000000' + '3e' + 'ef' + NFT + '61' + '02beef' + '76a914417d4be90d35363267b8f2afafc9531111c41ae488ac' +
    '50f80c00',
  )
})

await check('cashscriptTxToLibauth uses the contract bytecode only for inputs without a template', () => {
  const balancer = makeBalancer()
  const { transaction, sourceOutputs } = cashscriptTxToLibauth(P2SH, {
    locktime: 9,
    inputs: [{ txid: '04'.repeat(32), vout: 2, satoshis: 7000n }, balancer.inputs[1]],
    outputs: balancer.outputs,
  })
  assert.equal(binToHex(sourceOutputs[0].lockingBytecode), 'a914' + 'aa'.repeat(20) + '87')
  assert.equal(binToHex(sourceOutputs[1].lockingBytecode), '76a914ebc0ee0b2ab9e8277a600c251475e22a3241a1c188ac')
  assert.equal(sourceOutputs[1].token.amount, 500n)
  assert.deepEqual(transaction.outputs.map(output => binToHex(output.lockingBytecode)), [
    '76a91479b000887626b294a914501a4cd226b58b23598388ac',
    '76a914ebc0ee0b2ab9e8277a600c251475e22a3241a1c188ac',
    '76a914417d4be90d35363267b8f2afafc9531111c41ae488ac',
  ])
  assert.equal(transaction.locktime, 9)
  assert.equal(transaction.version, 2)
})

await check('the redemption contract loader rejects a missing or null treasury address', async () => {
  const backend = getStablehedgeBackend(false)
  const realGet = backend.get
  backend.get = async () => ({ data: { artifact: {} } })
  try {
    for (const treasury_contract_address of [undefined, null]) {
      await assert.rejects(
        getRedemptionContractInstance({
          redemptionContract: {
            version: 'v2',
            address: 'bitcoincash:pz5u5yz8dwxlyxjrafr3g88pq5r5xhpyfcu0tdqknz',
            auth_token_id: 'a1'.repeat(32),
            fiat_token: { category: FT },
            price_oracle_pubkey: '02' + '11'.repeat(32),
            treasury_contract_address,
          },
        }),
        error => error instanceof Error && error.message === 'Invalid treasury contract address',
      )
    }
  } finally {
    backend.get = realGet
  }
})

await check('completeShortProposal rejects a wallet without the auth token', async () => {
  const loading = []
  const wallet = {
    apiBackend: { post: async () => assert.fail('nothing should be posted') },
    fetchSignedAuthkey: async () => 'no-auth-token',
  }
  await assert.rejects(
    completeShortProposal({
      wallet,
      treasuryContract: { address: 'bitcoincash:pz5u5yz8dwxlyxjrafr3g88pq5r5xhpyfcu0tdqknz', auth_token_id: 'a1'.repeat(32) },
      shortProposal: {},
      updateLoading: options => loading.push(options.message),
    }),
    error => error instanceof Error && error.message === 'no-auth-token',
  )
  assert.deepEqual(loading, ['Fetching & signing auth token'])
})

console.log('\nstablehedge transaction smoke test passed')
