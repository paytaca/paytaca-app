import axios from 'axios';
import { cauldronApiAxios, fetchGuanacoPools } from './api';


/**
 * 
 * @typedef {Object} BCMRData
 * @property {String} name
 * @property {String} description
 * @property {{ category:String, decimals:Number, symbol:String }} token
 * @property {{ icon:String, web:String }} uris
 * 
 * @typedef {Object} CauldronTokenMarketInfo
 * @property {Number} apy_30d_bp
 * @property {Number} change_24h_bp
 * @property {Number} change_24h_usd_bp
 * @property {Number} change_7d_bp
 * @property {Number} change_7d_usd_bp
 * @property {String} display_name
 * @property {String} display_symbol
 * @property {Number} price_24h
 * @property {Number} price_24h_usd
 * @property {Number} price_7d
 * @property {Number} price_7d_usd
 * @property {Number} price_now
 * @property {Number} price_now_usd
 * @property {Number} score
 * @property {Number} score_rank
 * @property {String} token_id
 * @property {Number} trade_count
 * @property {Number} trade_volume
 * @property {Number} tvl_sats
 * @property {Number} tvl_tokens
 * 
 * @typedef {{ bcmr:BCMRData, bcmr_well_known:BCMRData[] } & CauldronTokenMarketInfo} CauldronTokenData
 */

const categoryPattern = /^[a-f0-9]{64}$/

function marketMetadata (data, category) {
  if (!data?.token || data.token.category !== category) return null
  const decimals = data.token.decimals === undefined ? 0 : data.token.decimals
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 18) return null
  return {
    ...data,
    name: typeof data.name === 'string' ? data.name : '',
    token: { ...data.token, decimals, symbol: typeof data.token.symbol === 'string' ? data.token.symbol : '' },
    uris: { ...data.uris, icon: typeof data.uris?.icon === 'string' ? data.uris.icon : '' },
  }
}

/**
 * @param {Object} opts 
 * @property {String} opts.token_id The token ids to filter by
 * @property {Number} opts.limit The number of tokens to return
 * @property {Number} opts.offset The offset of the tokens to return
 * @property {String} opts.by The field to sort by
 * @property {String} opts.order The order to sort by
 * @property {String} opts.q The query to search for
 * @returns {Promise<CauldronTokenData[]>}
 */
export async function fetchTokensList(opts) {
  const params =  {
    limit: opts?.limit || 20,
    offset: opts?.offset || 0,
    by: opts?.by || 'score',
    order: opts?.order || 'desc',
    q: opts?.q || undefined
  }
  let path = 'cauldron/tokens/list_cached'
  if (opts?.q) {
    path = 'cauldron/tokens/search_cached'
  } else if (opts?.token_id) {
    params.ids = opts?.token_id
    path = 'cauldron/tokens/list_cached_by_ids'
  }
  const response = await cauldronApiAxios.get(path, { params, timeout: opts?.timeout })
  if (!Array.isArray(response.data)) throw new Error('Invalid Cauldron markets')
  if (response.data.some(row => typeof row?.token_id !== 'string' || !categoryPattern.test(row.token_id))) throw new Error('Invalid Cauldron category')
  return response.data.map(row => ({
    ...row,
    display_name: typeof row.display_name === 'string' ? row.display_name : '',
    display_symbol: typeof row.display_symbol === 'string' ? row.display_symbol : '',
    bcmr: marketMetadata(row.bcmr, row.token_id),
  }))
}

export async function fetchTokenLatestPrice(tokenId) {
  return cauldronApiAxios.get(`cauldron/price/${tokenId}/current/`)
    .then(response => {
      return response?.data?.price
    })
}
export async function fetchCauldronMarkets () {
  const markets = []
  const limit = 500
  for (let offset = 0; offset < 10000; offset += limit) {
    const page = await fetchTokensList({ by: 'tvl_sats', order: 'desc', offset, limit, timeout: 8000 })
    if (!Array.isArray(page) || page.length > limit) throw new Error('Invalid Cauldron markets')
    markets.push(...page)
    if (page.length < limit) return markets
  }
  throw new Error('Incomplete Cauldron markets')
}

export function combineSwapMarkets (markets, pools) {
  const tokens = new Map()
  for (const market of markets) {
    const id = market?.token_id
    if (typeof id !== 'string' || !categoryPattern.test(id) || !Number.isSafeInteger(market.tvl_sats) ||
      market.tvl_sats <= 0 || market.tvl_sats > 2100000000000000 || !(market.tvl_tokens > 0) || tokens.has(id)) continue
    tokens.set(id, { ...market, liquiditySats: market.tvl_sats })
  }
  for (const pool of pools) {
    const id = pool.output.token.token_id
    const token = tokens.get(id) || { token_id: id, liquiditySats: 0 }
    token.liquiditySats += Number(pool.output.amount)
    if (!Number.isSafeInteger(token.liquiditySats) || token.liquiditySats > 2100000000000000) throw new Error('Invalid market liquidity')
    tokens.set(id, token)
  }
  return Array.from(tokens.values()).sort((a, b) =>
    b.liquiditySats - a.liquiditySats || a.token_id.localeCompare(b.token_id))
}

const tokenMetadata = new Map()
export async function resolveSwapMarket (token) {
  if (typeof token?.token_id !== 'string' || !categoryPattern.test(token.token_id)) return null
  const id = token.token_id
  let cached = tokenMetadata.get(id)
  if (!cached || Date.now() >= cached.expiresAt) {
    for (const [key, value] of tokenMetadata) {
      if (Date.now() >= value.expiresAt) tokenMetadata.delete(key)
    }
    cached = { expiresAt: Infinity }
    cached.request = axios.get('https://bcmr.paytaca.com/api/tokens/' + id + '/', { timeout: 3500 })
      .then(({ data }) => marketMetadata(data, id)).catch(() => null)
      .then(data => {
        cached.expiresAt = Date.now() + (data ? 3600000 : 60000)
        return data
      })
    tokenMetadata.set(id, cached)
  }
  const bcmr = await cached.request
  return bcmr ? { ...token, bcmr } : null
}

let catalogRequest
let expiresAt = 0
export function fetchSwapCatalog () {
  if (catalogRequest && Date.now() < expiresAt) return catalogRequest
  expiresAt = Infinity
  catalogRequest = Promise.allSettled([fetchCauldronMarkets(), fetchGuanacoPools(undefined)])
    .then(([cauldron, guanaco]) => {
      if (cauldron.status === 'rejected' && guanaco.status === 'rejected') throw cauldron.reason
      const tokens = combineSwapMarkets(cauldron.value || [], guanaco.value || [])
      expiresAt = Date.now() + (cauldron.status === 'fulfilled' && guanaco.status === 'fulfilled' ? 60000 : 5000)
      const onlyDex = cauldron.status !== 'fulfilled' ? 'Guanaco' : guanaco.status !== 'fulfilled' ? 'Cauldron' : null
      return { tokens, onlyDex }
    }).catch(error => { expiresAt = 0; throw error })
  return catalogRequest
}

export async function fetchSwapMarkets () {
  return (await fetchSwapCatalog()).tokens
}
