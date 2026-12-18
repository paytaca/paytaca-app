import axios from 'axios';
import { cauldronApiAxios, fetchGuanacoPools } from './api';
import type { LiquidityPool } from './mixed-route';


export type BCMRData = {
  name: string
  description?: string
  token: { category: string, decimals: number, symbol: string }
  uris: { icon: string, web?: string }
}

export type CauldronTokenMarketInfo = {
  apy_30d_bp: number
  change_24h_bp: number
  change_24h_usd_bp: number
  change_7d_bp: number
  change_7d_usd_bp: number
  display_name: string
  display_symbol: string
  price_24h: number
  price_24h_usd: number
  price_7d: number
  price_7d_usd: number
  price_now: number
  price_now_usd: number
  score: number
  score_rank: number
  token_id: string
  trade_count: number
  trade_volume: number
  tvl_sats: number
  tvl_tokens: number
}

export type CauldronTokenData = { bcmr: BCMRData | null, bcmr_well_known: BCMRData[] } & CauldronTokenMarketInfo

export type SwapMarket = (CauldronTokenData | { token_id: string }) & { liquiditySats: number }

type MetadataInput = {
  name?: unknown
  token?: { category?: unknown, decimals?: unknown, symbol?: unknown } | null
  uris?: { icon?: unknown } | null
} | null | undefined

type TokensListOptions = {
  token_id?: string | string[]
  limit?: number
  offset?: number
  by?: string
  order?: string
  q?: string
  timeout?: number
}

type MetadataCacheEntry = { expiresAt: number, request?: Promise<BCMRData | null> }

const categoryPattern = /^[a-f0-9]{64}$/

function marketMetadata (data: MetadataInput, category: string): BCMRData | null {
  if (!data?.token || data.token.category !== category) return null
  const decimals = data.token.decimals === undefined ? 0 : data.token.decimals
  if (typeof decimals !== 'number' || !Number.isInteger(decimals) || decimals < 0 || decimals > 18) return null
  return {
    ...data,
    name: typeof data.name === 'string' ? data.name : '',
    token: { ...data.token, category, decimals, symbol: typeof data.token.symbol === 'string' ? data.token.symbol : '' },
    uris: { ...data.uris, icon: typeof data.uris?.icon === 'string' ? data.uris.icon : '' },
  }
}

export async function fetchTokensList(opts?: TokensListOptions): Promise<CauldronTokenData[]> {
  const params: { limit: number, offset: number, by: string, order: string, q: string | undefined, ids?: string | string[] | undefined } =  {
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
  const response = await cauldronApiAxios.get(path, { params, timeout: opts?.timeout as number })
  if (!Array.isArray(response.data)) throw new Error('Invalid Cauldron markets')
  if (response.data.some(row => typeof row?.token_id !== 'string' || !categoryPattern.test(row.token_id))) throw new Error('Invalid Cauldron category')
  return response.data.map(row => ({
    ...row,
    display_name: typeof row.display_name === 'string' ? row.display_name : '',
    display_symbol: typeof row.display_symbol === 'string' ? row.display_symbol : '',
    bcmr: marketMetadata(row.bcmr, row.token_id),
  }))
}

export async function fetchTokenLatestPrice(tokenId: string) {
  return cauldronApiAxios.get(`cauldron/price/${tokenId}/current/`)
    .then(response => {
      return response?.data?.price
    })
}
export async function fetchCauldronMarkets () {
  const markets: CauldronTokenData[] = []
  const limit = 500
  for (let offset = 0; offset < 10000; offset += limit) {
    const page = await fetchTokensList({ by: 'tvl_sats', order: 'desc', offset, limit, timeout: 8000 })
    if (!Array.isArray(page) || page.length > limit) throw new Error('Invalid Cauldron markets')
    markets.push(...page)
    if (page.length < limit) return markets
  }
  throw new Error('Incomplete Cauldron markets')
}

export function combineSwapMarkets (markets: CauldronTokenData[], pools: LiquidityPool[]) {
  const tokens = new Map<string, SwapMarket>()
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

const tokenMetadata = new Map<string, MetadataCacheEntry>()
export async function resolveSwapMarket<T extends { token_id?: unknown }> (token: T | null | undefined) {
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
        cached!.expiresAt = Date.now() + (data ? 3600000 : 60000)
        return data
      })
    tokenMetadata.set(id, cached)
  }
  const bcmr = await cached.request
  return bcmr ? { ...token, bcmr } : null
}

let catalogRequest: Promise<{ tokens: SwapMarket[], onlyDex: string | null }> | undefined
let expiresAt = 0
export function fetchSwapCatalog () {
  if (catalogRequest && Date.now() < expiresAt) return catalogRequest
  expiresAt = Infinity
  catalogRequest = Promise.allSettled([fetchCauldronMarkets(), fetchGuanacoPools(undefined)])
    .then(([cauldron, guanaco]) => {
      if (cauldron.status === 'rejected' && guanaco.status === 'rejected') throw cauldron.reason
      const tokens = combineSwapMarkets((cauldron.status === 'fulfilled' && cauldron.value) || [], (guanaco.status === 'fulfilled' && guanaco.value) || [])
      expiresAt = Date.now() + (cauldron.status === 'fulfilled' && guanaco.status === 'fulfilled' ? 60000 : 5000)
      const onlyDex = cauldron.status !== 'fulfilled' ? 'Guanaco' : guanaco.status !== 'fulfilled' ? 'Cauldron' : null
      return { tokens, onlyDex }
    }).catch(error => { expiresAt = 0; throw error })
  return catalogRequest
}

export async function fetchSwapMarkets () {
  return (await fetchSwapCatalog()).tokens
}
