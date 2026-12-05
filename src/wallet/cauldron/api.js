import { buildPoolV0UnlockingBytecode } from '@cashlab/cauldron'
import axios from 'axios'
import { binToHex, hexToBin, sha256, encodeDataPush } from '@bitauth/libauth'
import { requestManager } from 'src/utils/request-manager'

const baseUrl = new URL('https://indexer.riften.net/')

export const cauldronApiAxios = axios.create({
  baseURL: baseUrl.toString(),
})

requestManager.attachTo(cauldronApiAxios)

const feeScripts = ['02102796', '559502102796', '539502e80396', '016496', '02e80396', '529502e80396', '559502e80396']
const treasury = '76a914748e3dffdc1ab726e8d7d8d381e56034871fe62388ac'

export function guanacoScript (owner, level) {
  if (!/^[a-f0-9]{40}$/.test(owner) || !Number.isInteger(level) || !feeScripts[level]) throw new Error('Invalid Guanaco pool parameters')
  return hexToBin('746376a914' + owner + '88ac67c0d1c0ce88c25288c0cdc0c788c0c6c0cc9490' +
        feeScripts[level] + '765a96c48cc09476cc5279a269cd19' + treasury + '8894c0c6c0d095c0cc527994c0d395a17768')
}

const feeBps = [1n, 5n, 30n, 100n, 10n, 20n, 50n]

export const feeTiers = feeBps.map((bps, value) => ({ value, label: Number(bps) / 100 + '%', bps: Number(bps) }))
  .sort((a, b) => a.bps - b.bps)

export function guanacoPoolLock (owner, level) {
  return hexToBin('aa20' + binToHex(sha256.hash(sha256.hash(guanacoScript(owner, level)))) + '87')
}

export function poolUnlock (pool) {
  if (pool.version === '0') return buildPoolV0UnlockingBytecode(pool.parameters)
  if (pool.version !== 'guanaco-v1') throw new Error('Unknown pool contract')
  return encodeDataPush(guanacoScript(binToHex(pool.parameters.withdraw_pubkey_hash), pool.feeLevel))
}

export function retainedFee (pool, sats) {
  if (pool.version === '0') return sats * 3n / 1000n
  const fee = sats * feeBps[pool.feeLevel] / 10000n
  return fee - fee / 10n
}

export function protocolOutput (pool, sats) {
  const share = sats * feeBps[pool.feeLevel] / 100000n
  return { lockingBytecode: hexToBin(treasury), valueSatoshis: share < 546n ? 546n : share }
}

export function maximumGuanacoWithdrawal (pool, available) {
  const guess = available * 100000n / (100000n + 9n * feeBps[pool.feeLevel])
  if (guess + retainedFee(pool, guess) > available) return guess - 1n
  const next = guess + 1n
  return next + retainedFee(pool, next) <= available ? next : guess
}

export async function fetchGuanacoPools (category, signal) {
  if (category !== undefined && (typeof category !== 'string' || !/^[0-9a-f]{64}$/.test(category))) throw new Error('Invalid token category')
  const params = { category, protocol: 'guanaco', limit: 500, offset: 0 }
  const seen = new Set()
  /** @type {import('./mixed-route').LiquidityPool[]} */
  const pools = []
  let total
  let totalSatoshis = 0n
  do {
    const { data } = await axios.get('https://api.guanaco.fi/v1/pools', { params, signal, timeout: 5000 })
    if (data?.network !== 'mainnet' || data.state !== 'live' || !Array.isArray(data.pools) ||
      data.offset !== params.offset || !Number.isSafeInteger(data.total) || data.total < 0 ||
      (total !== undefined && total !== data.total) || data.total > 10000 ||
      typeof data.snapshot !== 'string' || !data.snapshot || data.snapshot.length > 256 ||
      (params.snapshot && params.snapshot !== data.snapshot) || data.pools.length > params.limit ||
      params.offset + data.pools.length > data.total || (!data.pools.length && data.total !== params.offset)) {
      throw new Error('Invalid Guanaco pool snapshot')
    }
    total = data.total
    for (const row of data.pools) {
      if (typeof row?.category !== 'string' || !/^[0-9a-f]{64}$/.test(row.category) ||
        (category !== undefined && row.category !== category) || row.protocol !== 'guanaco' || row.version !== 'v1' ||
        !Number.isInteger(row.feeLevel) || !feeScripts[row.feeLevel] ||
        typeof row.owner !== 'string' || !/^[a-f0-9]{40}$/.test(row.owner) ||
        typeof row.txid !== 'string' || !/^[a-f0-9]{64}$/.test(row.txid) ||
        !Number.isInteger(row.vout) || row.vout < 0 || row.vout > 0xffffffff ||
        typeof row.satoshis !== 'string' || !/^[1-9][0-9]{0,15}$/.test(row.satoshis) ||
        BigInt(row.satoshis) > 2100000000000000n ||
        typeof row.tokenAmount !== 'string' || !/^[1-9][0-9]{0,18}$/.test(row.tokenAmount) ||
        BigInt(row.tokenAmount) > 0x7fffffffffffffffn) throw new Error('Invalid Guanaco pool')
      totalSatoshis += BigInt(row.satoshis)
      if (totalSatoshis > 2100000000000000n) throw new Error('Invalid Guanaco pool reserves')
      const lock = binToHex(guanacoPoolLock(row.owner, row.feeLevel))
      const outpoint = row.txid + ':' + row.vout
      if (row.lockingBytecode !== lock || seen.has(outpoint)) throw new Error('Invalid Guanaco pool output')
      seen.add(outpoint)
      pools.push({
        version: 'guanaco-v1', feeLevel: row.feeLevel,
        parameters: { withdraw_pubkey_hash: hexToBin(row.owner) },
        outpoint: { txhash: hexToBin(row.txid), index: row.vout },
        output: { locking_bytecode: hexToBin(lock), amount: BigInt(row.satoshis),
          token: { token_id: row.category, amount: BigInt(row.tokenAmount) } }
      })
    }
    params.snapshot = data.snapshot
    params.offset += data.pools.length
  } while (params.offset < total)
  return pools
}
