export const CHAIN_LABELS = {
  bitcoin: 'Bitcoin',
  bitcoincash: 'Bitcoin Cash',
  ethereum: 'Ethereum',
  litecoin: 'Litecoin',
  tron: 'Tron',
  bsc: 'BNB Smart Chain',
  solana: 'Solana',
  polygon: 'Polygon',
  base: 'Base',
  arbitrum: 'Arbitrum',
  optimism: 'Optimism',
  avalanche: 'Avalanche',
  avax: 'Avalanche',
  aptos: 'Aptos',
  ton: 'TON',
  liquid: 'Liquid',
  robinhood: 'Robinhood Chain',
  zksyncera: 'zkSync Era',
  internal: 'Internal'
}

export const TERMINAL_SWAP_STATUSES = ['settled', 'refunded', 'expired']
export const REFUND_SWAP_STATUSES = ['refund', 'refunding', 'refunded']

const PAID_ORDERS_STORAGE_KEY = 'paytaca:crypto-swap-paid'

export function networkName (network) {
  const key = String(network || '').toLowerCase()
  return CHAIN_LABELS[key] || key.toUpperCase()
}

export function normalizeShiftStatus (shift) {
  const rawStatus = String(shift?.status || '').toLowerCase()
  if (rawStatus !== 'multiple') return rawStatus
  const deposits = Array.isArray(shift?.deposits) ? shift.deposits : []
  if (!deposits.length) return rawStatus
  const statuses = deposits.map(deposit => String(deposit?.status || '').toLowerCase())
  if (statuses.some(status => !TERMINAL_SWAP_STATUSES.includes(status))) return rawStatus
  if (statuses.includes('settled')) return 'settled'
  if (statuses.includes('refunded')) return 'refunded'
  if (statuses.includes('expired')) return 'expired'
  return rawStatus
}

export function isTerminalSwapStatus (status) {
  return TERMINAL_SWAP_STATUSES.includes(status)
}

function normalizeSwapAmount (value) {
  if (!Number.isFinite(value) || value <= 0) return ''
  return value.toFixed(8).replace(/(\.\d*?[1-9])0+$|\.0+$/, '$1')
}

export function depositToSettleAmount (depositAmount, rate) {
  const amount = Number(depositAmount)
  const price = Number(rate)
  if (!Number.isFinite(amount) || !Number.isFinite(price) || price <= 0) return ''
  return normalizeSwapAmount(amount * price)
}

export function settleToDepositAmount (settleAmount, rate) {
  const amount = Number(settleAmount)
  const price = Number(rate)
  if (!Number.isFinite(amount) || !Number.isFinite(price) || price <= 0) return ''
  return normalizeSwapAmount(amount / price)
}

export function parseShiftExpiry (expiresAt) {
  if (expiresAt === null || expiresAt === undefined || expiresAt === '') return null
  if (typeof expiresAt === 'number') {
    if (!Number.isFinite(expiresAt)) return null
    return Math.abs(expiresAt) < 1e12 ? expiresAt * 1000 : expiresAt
  }
  const raw = String(expiresAt).trim()
  if (!raw) return null
  if (/^\d+(\.\d+)?$/.test(raw)) {
    const numeric = Number(raw)
    if (!Number.isFinite(numeric)) return null
    return Math.abs(numeric) < 1e12 ? numeric * 1000 : numeric
  }
  const parsed = Date.parse(raw)
  return Number.isNaN(parsed) ? null : parsed
}

function readPaidOrders (storage) {
  try {
    const raw = storage?.getItem(PAID_ORDERS_STORAGE_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

export function markSwapOrderPaid (shiftId, storage = globalThis.sessionStorage) {
  const id = String(shiftId || '').trim()
  if (!id) return
  const orders = readPaidOrders(storage)
  orders[id] = true
  try {
    storage?.setItem(PAID_ORDERS_STORAGE_KEY, JSON.stringify(orders))
  } catch {}
}

export function isSwapOrderPaid (shiftId, storage = globalThis.sessionStorage) {
  const id = String(shiftId || '').trim()
  if (!id) return false
  return readPaidOrders(storage)[id] === true
}
