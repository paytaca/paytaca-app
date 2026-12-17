import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { resolve, join } from 'node:path'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import { build } from 'esbuild'
import { SignatureTemplate, TransactionBuilder } from 'cashscript'
import { ExchangeLab } from '@cashlab/cauldron'
import { binToHex, hexToBin, decodeTransaction, createVirtualMachineBCH, cashAddressToLockingBytecode, lockingBytecodeToCashAddress, decodePrivateKeyWif, sha256, decodeAuthenticationInstructions } from '@bitauth/libauth'
import { privateKeyToP2pkhLockingBytecode } from '@cashlab/common/libauth.js'
import axios from 'axios'

const require = createRequire(import.meta.url)
const root = process.cwd()
const resolveSource = path => {
  try { return require.resolve(resolve(root, path)) } catch { return require.resolve(resolve(root, path + '.ts')) }
}
const dir = await mkdtemp(join(root, 'node_modules/.mixed-dex-'))
const output = join(dir, 'wallet.mjs')
const fixtureModules = new Map([
  ['src/utils/send-page-utils', 'export const getChangeAddress = () => globalThis.testChangeAddress'],
  ['src/boot/i18n', 'export const i18n = {global: {t: key => key}}'],
  ['src/wallet', 'export class Wallet {}'],
  ['src/wallet/single-wallet', 'export default class SingleWallet {}'],
  ['src/wallet/chipnet', 'export const getWalletByNetwork = () => { throw Error("Unexpected wallet access") }'],
])
const originalAdapter = axios.defaults.adapter
try {
  await build({
    stdin: { contents: [
      'src/wallet/cauldron/transact.ts', 'src/wallet/cauldron/send.ts',
      'src/utils/crypto.ts', 'src/wallet/cauldron/utils.ts', 'src/wallet/cauldron/wallet-pool.ts', 'src/wallet/cauldron/tokens.ts', 'src/wallet/cauldron/api.ts', 'src/wallet/bch-libauth.ts',
    ].map(path => `export * from './${path}'`).join('\n'), resolveDir: root },
    tsconfigRaw: {}, bundle: true, platform: 'node', packages: 'external', format: 'esm', outfile: output,
    plugins: [{ name: 'wallet-fixtures', setup(plugin) {
      plugin.onResolve({ filter: /^src\// }, ({ path }) => fixtureModules.has(path)
        ? { path, namespace: 'fixture' } : { path: resolveSource(path) })
      plugin.onLoad({ filter: /.*/, namespace: 'fixture' }, ({ path }) => ({ contents: fixtureModules.get(path) }))
      plugin.onResolve({ filter: /^cashscript\/dist\/(utils|constants)$/ }, ({ path }) => ({ path: path + '.js', external: true }))
    } }],
  })
  const dex = await import(pathToFileURL(output))
  const category = '2469acc5afa4b10cb5b5c04afb89c3a3ffd61c5da9c01e26d00951cae2a02544'
  const row = {
    protocol: 'guanaco', version: 'v1', category, feeLevel: 1, vout: 0,
    owner: '48859a3067fcd74142a646c17196c0bea89357f5', txid: '11'.repeat(32),
    lockingBytecode: 'aa200c4f083f34d102eb0bf7a085377596a4edf32a4d59f5b555d1b7576b700f6c7587',
    satoshis: '100000000', tokenAmount: '10000000',
  }
  axios.defaults.adapter = async ({ url, params }) => {
    assert.equal(url, 'https://api.guanaco.fi/v1/pools')
    assert.equal(params.category, category)
    return { status: 200, data: { network: 'mainnet', state: 'live', offset: 0, total: 1, snapshot: 'fixture', pools: [row] } }
  }
  const [guanaco] = await dex.fetchGuanacoPools(category)
  for (const bad of [{ feeLevel: 7 }, { feeLevel: '1' }, { vout: '0' }, { satoshis: 100000000 }, { tokenAmount: '0' }]) {
    axios.defaults.adapter = async () => ({ status: 200, data: { network: 'mainnet', state: 'live', offset: 0, total: 1, snapshot: 'fixture', pools: [{ ...row, ...bad }] } })
    await assert.rejects(dex.fetchGuanacoPools(category), /^Error: Invalid Guanaco pool$/)
  }
  assert.match(dex.pkhashToPoolAddress(row.owner), /^bitcoincash:p/)
  assert.match(dex.pkhashToPoolAddress(row.owner, row.feeLevel), /^bitcoincash:p/)
  assert.throws(() => dex.pkhashToPoolAddress(row.owner, 7), /Invalid Guanaco pool parameters/)
  const other = 'f1'.repeat(32)
  const onlyGuanaco = 'aa'.repeat(32)
  const totals = dex.combineSwapMarkets([
    { token_id: category, tvl_sats: 1, tvl_tokens: 3 },
    { token_id: category, tvl_sats: 1, tvl_tokens: 3 },
    { token_id: other, tvl_sats: 99999999, tvl_tokens: 1 },
    { token_id: '00'.repeat(32), tvl_sats: 99, tvl_tokens: 0 }
  ], [guanaco, { output: { token: { token_id: onlyGuanaco }, amount: 3n } }])
  assert.deepEqual(totals.map(t => [t.token_id, t.liquiditySats]),
    [[category, 100000001], [other, 99999999], [onlyGuanaco, 3]])
  const lab = new ExchangeLab()
  const cauldron = { ...guanaco, version: '0', outpoint: { txhash: hexToBin('ab'.repeat(32)), index: 0 },
    output: { ...guanaco.output, locking_bytecode: lab.generatePoolV0LockingBytecode(guanaco.parameters) } }
  for (const pools of [[cauldron], [guanaco], [guanaco, cauldron]]) {
    for (const isBuyingToken of [true, false]) {
      for (const mode of ['supply', 'demand']) {
        const target = isBuyingToken === (mode === 'demand') ? 1000000n : 10000000n
        const quote = dex.attemptTrade({ pools, isBuyingToken, [mode]: target })
        assert.equal(new Set(quote.entries.map(e => e.pool.version)).size, pools.length)
        dex.testTradeResult({ tradeResult: quote, verify: true })
      }
    }
  }
  const pageTrade = (fixedIsSupply, fixedAmount) => {
    let result = dex.attemptTrade({ pools: [cauldron], isBuyingToken: true,
      demand: fixedIsSupply ? 0n : fixedAmount, supply: fixedIsSupply ? fixedAmount : 0n })
    const quoted = fixedIsSupply ? result.summary.supply : result.summary.demand
    if (quoted !== fixedAmount) {
      const adjust = fixedIsSupply ? dex.adjustSupply : dex.adjustDemand
      result = adjust({ tradeResult: result, amount: fixedAmount - quoted }) || result
    }
    dex.testTradeResult({ tradeResult: result, verify: true })
    return [result.summary.supply, result.summary.demand, result.summary.trade_fee]
  }
  assert.deepEqual(pageTrade(false, 1234n), [12379n, 1234n, 37n])
  const logged = []
  const consoleError = console.error
  console.error = (...args) => logged.push(args)
  try {
    assert.deepEqual(pageTrade(true, 123457n), [123452n, 12293n, 370n])
  } finally {
    console.error = consoleError
  }
  assert.equal(logged.length, 1)
  assert.equal(logged[0].length, 1)
  assert.equal(logged[0][0]?.name, 'ValueError')
  assert.equal(logged[0][0]?.message, 'The given pool_trade supply/demand leaves surplus value in the pool.')
  const buyQuote = dex.attemptTrade({ pools: [cauldron], isBuyingToken: true, supply: 1000000n })
  assert.equal(dex.adjustSupply({ tradeResult: buyQuote, amount: 1n - buyQuote.summary.supply }), undefined)
  assert.equal(dex.adjustDemand({ tradeResult: dex.attemptTrade({ pools: [guanaco], isBuyingToken: true, supply: 1000000n }), amount: 1n }), undefined)
  const tiers = []
  for (let feeLevel = 0; feeLevel < 7; feeLevel++) {
    const pool = { ...guanaco, feeLevel, outpoint: { ...guanaco.outpoint, index: feeLevel } }
    const [push] = decodeAuthenticationInstructions(dex.poolUnlock(pool))
    pool.output = { ...pool.output, locking_bytecode: hexToBin('aa20' + binToHex(sha256.hash(sha256.hash(push.data))) + '87') }
    tiers.push(pool)
    const quote = dex.attemptTrade({ pools: [pool], isBuyingToken: true, demand: 1000000n })
    dex.testTradeResult({ tradeResult: quote, verify: true })
  }

  const three = dex.attemptTrade({ pools: [cauldron, tiers[0], tiers[3]], isBuyingToken: true, demand: 2500000n })
  assert.equal(three.entries.length, 3)
  const { libauth_generated_transaction: tx } = dex.testTradeResult({ tradeResult: three, verify: true })
  const v1 = three.entries.filter(entry => entry.pool.version === 'guanaco-v1')
  for (const [index, entry] of v1.entries()) {
    const feeOutput = dex.protocolOutput(entry.pool, entry.supply)
    assert.equal(tx.outputs.at(-1 - index).valueSatoshis, feeOutput.valueSatoshis)
    assert.deepEqual(tx.outputs.at(-1 - index).lockingBytecode, feeOutput.lockingBytecode)
  }

  const mnemonic = 'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about'
  const wallet = new dex.LibauthHDWallet(mnemonic)
  const address = path => lockingBytecodeToCashAddress(privateKeyToP2pkhLockingBytecode({
    privateKey: decodePrivateKeyWif(wallet.getPrivateKeyWifAt(path)).privateKey,
  }))
  const testChangeAddress = address('0/0')
  globalThis.testChangeAddress = testChangeAddress
  const recipientAddress = address('0/1')
  const bchWallet = { mnemonic, getUtxos: async ({ category: token }) => [{
    address_path: '0/0', txid: (token ? 'ee' : 'ff').repeat(32), vout: 0, value: token ? 1000 : 200000000,
    tokenid: token, amount: token ? '50000000' : undefined, is_cashtoken: !!token,
  }] }
  const key = decodePrivateKeyWif(wallet.getPrivateKeyWifAt('0/0')).privateKey
  const ownerLock = cashAddressToLockingBytecode(testChangeAddress).bytecode
  const pkh = binToHex(ownerLock.slice(3, 23))
  const poolCoins = [
    { key, outpoint: { txhash: hexToBin('ee'.repeat(32)), index: 0 }, output: { token: { token_id: category, amount: 500000n }, amount: 1000n } },
    { key, outpoint: { txhash: hexToBin('ff'.repeat(32)), index: 0 }, output: { amount: 2000000n } }
  ]
  assert.equal(dex.decimalToSwapUnits('90071992547409.93', 2), 9007199254740993n)
  assert.equal(dex.decimalToSwapUnits('0.000000001', 8), 0n)
  assert.deepEqual(['', '.', '1.', '.5', '1.50', '1e5', '-1', ' 1', null].map(value => dex.decimalToSwapUnits(value, 2)),
    [0n, 0n, 100n, 50n, 150n, 0n, 0n, 0n, 0n])
  assert.deepEqual([19, -1, 1.5].map(decimals => dex.decimalToSwapUnits('1', decimals)), [0n, 0n, 0n])
  assert.equal(dex.decimalToSwapUnits('9223372036854775808', 0), 0n)
  const baseCoin = { txid: 'ff'.repeat(32), vout: 1, value: 20000, address_path: '0/0' }
  const tokenCoin = { ...baseCoin, vout: 0, tokenid: category, amount: '100000', is_cashtoken: true }
  assert.deepEqual(dex.selectFundingUtxos([baseCoin, tokenCoin], [tokenCoin], category), [baseCoin, tokenCoin])
  assert.equal(dex.isFungibleFundingUtxo({ ...baseCoin, value: '20000' }), true)
  for (const coin of [{ ...tokenCoin, commitment: '' }, { ...tokenCoin, capability: 'none' },
    { ...baseCoin, is_frozen: true }, { ...baseCoin, value: -1 }, { ...baseCoin, is_slp: true },
    { ...baseCoin, vout: '1' }, { ...baseCoin, address_path: '2/0' }, { ...baseCoin, value: 2100000000000001 }]) {
    assert.deepEqual(dex.selectFundingUtxos([coin], [coin], category), [])
  }
  assert.throws(() => dex.selectFundingUtxos([baseCoin, baseCoin], [], category), /Duplicate/)
  const history = [{ k: '100', sats: 10, token_amount: 10 }, { k: '120', sats: 12, token_amount: 10 },
    { k: '120', sats: 11, token_amount: 11 }, { k: '120', sats: 12, token_amount: 9 }, { k: '50', sats: 5, token_amount: 8 }]
  assert.deepEqual(history.map((record, i) => {
    const { type, satsChange, tokenChange, prevK, k } = dex.parsePoolHistoryTransaction(record, history[i - 1])
    return [type, satsChange, tokenChange, prevK, k]
  }), [['initial', undefined, undefined, undefined, 100n], ['add-liquidity', 2, 0, 100n, 120n],
    ['token-buy', -1, 1, 120n, 120n], ['token-sell', 1, -2, 120n, 120n], ['withdraw-liquidity', -7, -1, 120n, 50n]])
  const oversizedFee = new TransactionBuilder({ provider: { network: 'mainnet' } })
  oversizedFee.addInput({ txid: baseCoin.txid, vout: 0, satoshis: 100000n }, new SignatureTemplate(key).unlockP2PKH())
  oversizedFee.addOutput({ to: testChangeAddress, amount: 1000n })
  assert.throws(() => dex.verifyBuiltSwap(oversizedFee), /Network fee/)
  for (const feeLevel of [undefined, ...dex.feeTiers.map(tier => tier.value)]) {
    const market = feeLevel === undefined ? 'cauldron' : 'guanaco'
    const created = decodeTransaction(hexToBin(await dex.createPoolTransaction({
      dex: market, feeLevel, ownerAddress: testChangeAddress, tokenId: category,
      tokens: 100000n, satoshis: 1000000n, spendableCoins: poolCoins
    })))
    const sourceOutputs = [
      { lockingBytecode: ownerLock, valueSatoshis: 1000n, token: { category: hexToBin(category), amount: 500000n } },
      { lockingBytecode: ownerLock, valueSatoshis: 2000000n }
    ]
    assert.equal(createVirtualMachineBCH().verify({ transaction: created, sourceOutputs }), true)
    const expectedLock = feeLevel === undefined ? lab.generatePoolV0LockingBytecode({ withdraw_pubkey_hash: hexToBin(pkh) }) : dex.guanacoPoolLock(pkh, feeLevel)
    assert.deepEqual(created.outputs[0].lockingBytecode, expectedLock)
    assert.equal(binToHex(created.outputs[1].lockingBytecode), (feeLevel === undefined ? '6a0653554d4d4f4e14' : '6a064755414e414314') + pkh)
    const position = { dex: market, feeLevel, pkh, token_id: category, token_amount: 100000, sats: 1000000,
      new_utxo_txid: 'ab'.repeat(32), new_utxo_n: 0 }
    const withdrawn = decodeTransaction(hexToBin(await dex.generateWithdrawPoolTx(position, wallet.getPrivateKeyWifAt('0/0'))))
    assert.equal(createVirtualMachineBCH().verify({ transaction: withdrawn, sourceOutputs: [created.outputs[0]] }), true)
    const small = { ...position, sats: 800 }
    assert.throws(() => dex.generateWithdrawPoolTx(small, wallet.getPrivateKeyWifAt('0/0')), dex.PoolWithdrawalNeedsBch)
    const toppedUp = decodeTransaction(hexToBin(dex.generateWithdrawPoolTx(small, wallet.getPrivateKeyWifAt('0/0'), [poolCoins[1]])))
    assert.equal(createVirtualMachineBCH().verify({ transaction: toppedUp,
      sourceOutputs: [{ ...created.outputs[0], valueSatoshis: 800n }, sourceOutputs[1]] }), true)
    assert.equal(toppedUp.outputs[0].token.amount, 100000n)
    assert.equal(withdrawn.outputs[0].token.amount, 100000n)
    assert.deepEqual(withdrawn.outputs[0].lockingBytecode, ownerLock)
  }
  for (const isBuyingToken of [true, false]) {
    const mode = isBuyingToken ? 'demand' : 'supply'
    const costs = []
    for (const pools of [[cauldron], [guanaco], [guanaco, cauldron]]) {
      const quote = dex.attemptTrade({ pools, isBuyingToken, [mode]: 1000000n })
      const sizes = dex.getEntriesSize(quote)
      costs.push((isBuyingToken ? quote.summary.supply : -quote.summary.demand) +
        dex.protocolTotal(quote.entries) + BigInt(sizes.inputFees + sizes.outputFees))
      const asset = isBuyingToken ? { id: 'ct/' + category, decimals: 2 } : { id: 'bch', decimals: 8 }
      const recipients = [{ recipientAddress, amount: isBuyingToken ? '10000' : '0.1' }]
      const inputExtras = [{ cauldron: { enable: true, token: { token_id: category, bcmr: { token: { decimals: 2 } } } } }]
      const prep = dex.prepareSendWithCauldron(asset, recipients, inputExtras, new Map([[category, pools]]), () => ({}))
      assert.equal(prep.tradeResults[0].entries.length, pools.length)
      const builder = await dex.buildCauldronSendTransaction({ bchWallet, asset, ...prep })
      const tx = dex.verifyBuiltSwap(builder)
      const payout = tx.libauth_generated_transaction.outputs.find(o => lockingBytecodeToCashAddress(o.lockingBytecode) === recipientAddress)
      assert.equal(isBuyingToken ? payout.token.amount : payout.valueSatoshis, isBuyingToken ? 1000000n : 10000000n)
    }
    assert(costs[2] < costs[0] && costs[2] < costs[1])
    const worse = { ...guanaco, output: { ...guanaco.output, amount: isBuyingToken ? 500000000n : 20000000n } }
    const single = dex.attemptTrade({ pools: [cauldron, worse], isBuyingToken, [mode]: 1000000n })
    assert.deepEqual(single.entries.map(e => e.pool.version), ['0'])
  }
  let registryCalls = 0
  const categories = ['91', '92', '93'].map(byte => byte.repeat(32))
  axios.defaults.adapter = async config => {
    const id = config.url.split('/').filter(Boolean).at(-1)
    registryCalls++
    return { data: { name: 'Fixture', token: { symbol: 'FT', category: id === categories[1] ? categories[0] : id,
      decimals: id === categories[2] ? -1 : 2 } } }
  }
  const indexed = { token_id: categories[0], bcmr: { token: { decimals: 8 } } }
  const [lookup, concurrent] = await Promise.all([dex.resolveSwapMarket(indexed), dex.resolveSwapMarket(indexed)])
  assert.equal(lookup.bcmr.token.decimals, 2)
  assert.equal(concurrent.bcmr.token.decimals, 2)
  assert.equal(registryCalls, 1)
  assert.equal(await dex.resolveSwapMarket({ token_id: categories[1] }), null)
  assert.equal(await dex.resolveSwapMarket({ token_id: categories[2] }), null)
  const localHex = '01000000000000000000'
  const broadcastId = dex.getTxid(localHex)
  const relay = (callback, get) => ({ watchtower: { BCH: { _api: { post: callback, get } } } })
  const echoed = await dex.broadcastDexTransaction(relay(async () => ({ data: { success: true, result: broadcastId } })), localHex)
  assert.equal(echoed.data.txid, broadcastId)
  await assert.rejects(dex.broadcastDexTransaction(relay(async () => ({ data: { txid: '00'.repeat(32) } })), localHex), new RegExp(broadcastId))
  await assert.rejects(dex.broadcastDexTransaction(relay(async () => { throw new Error('offline') }), localHex), new RegExp(broadcastId))
  await assert.rejects(dex.broadcastDexTransaction(relay(async () => ({ data: { success: false, error: 'rejected' } })), localHex), /rejected/)
  const duplicate = async () => ({ data: { success: false, error: '18: txn-already-in-mempool' } })
  const known = await dex.broadcastDexTransaction(relay(duplicate, async path => {
    assert.equal(path, 'transactions/' + broadcastId + '/')
    return { data: { valid: true, details: { txid: broadcastId } } }
  }), localHex)
  assert.equal(known.data.txid, broadcastId)
  await assert.rejects(dex.broadcastDexTransaction(relay(duplicate, async () => ({ data: { valid: false } })), localHex), new RegExp(broadcastId))
  const poolMap = new Map([[category, [guanaco, cauldron]]])
  const target = { id: 'ct/' + category, decimals: 2 }
  const extra = () => ({ cauldron: { enable: true, token: null } })
  const payees = [{recipientAddress, amount: '0.29'}, {recipientAddress: address('0/2'), amount:'10.01'}]
  const approved = dex.prepareSendWithCauldron(target, payees, payees.map(extra), poolMap, () => ({}))
  const payoutTx = dex.verifyBuiltSwap(await dex.buildCauldronSendTransaction({ bchWallet, asset: target, ...approved })).libauth_generated_transaction
  for (const [i, units] of [29n,1001n].entries()) {
    const out = payoutTx.outputs.find(o => lockingBytecodeToCashAddress(o.lockingBytecode) === payees[i].recipientAddress)
    assert.equal(out.token.amount, units)
  }
  const requiredSpend = approved.tradeResults[0].summary.supply
  assert.equal(payees.reduce((total,p) => total + BigInt(p.cauldronAmount.replace('.', '')), 0n), requiredSpend)
  await assert.rejects(dex.buildCauldronSendTransaction({bchWallet, asset:target, ...approved, tradeResults: []}), /matching conversion quote/)
  const wrongNetwork = payees.map(p=>({...p,recipientAddress:lockingBytecodeToCashAddress(ownerLock,'bchtest')}))
  await assert.rejects(dex.buildCauldronSendTransaction({bchWallet, asset:target, ...approved, recipients:wrongNetwork}), /Wrong network/)
  await assert.rejects(dex.buildCauldronSendTransaction({bchWallet, asset:target, ...approved, recipients:payees.map(p=>({...p,cauldronAmount:'0'}))}), /exceeds quoted spend/)
  assert.equal(dex.calculateMaxSpendableForCauldron({id:'ct/'+category,balance:1234,decimals:2},[guanaco]), '12.34')
  const zero = dex.prepareSendWithCauldron(target,[{recipientAddress,amount:'1.234'}],[extra()],poolMap,()=>({}))
  await assert.rejects(dex.buildCauldronSendTransaction({bchWallet,asset:target,...zero}))
  console.log('Verified decimal precision, two-recipient allocation, MAX, wrong network, missing and overspend quote guards')
  console.log('Mixed DEX swaps, seven fee tiers and recipient conversions verified offline.')
} finally {
  axios.defaults.adapter = originalAdapter
  delete globalThis.testChangeAddress
  await rm(dir, { recursive: true })
}
