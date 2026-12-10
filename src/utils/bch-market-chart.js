/**
 * CoinGecko market chart for BCH.
 *
 * Single source of truth for the price series used by the asset-info dialog
 * and the dedicated BCH price chart dialog.
 *
 * @param {import('axios').AxiosInstance} axiosInstance
 * @param {{ currency?: string, days?: string|number }} options
 * @returns {Promise<{ points: Array<{ timestamp: number, price: number }> }>}
 */
export async function fetchBchMarketChart (axiosInstance, { currency = 'usd', days = 1 } = {}) {
  const vsCurrency = String(currency || 'usd').toLowerCase()
  const response = await axiosInstance.get(
    'https://api.coingecko.com/api/v3/coins/bitcoin-cash/market_chart',
    { params: { vs_currency: vsCurrency, days } }
  )

  const prices = response?.data?.prices
  if (!Array.isArray(prices)) return { points: [] }

  const points = prices
    .map(([timestamp, price]) => ({ timestamp: Number(timestamp), price: Number(price) }))
    .filter(point => Number.isFinite(point.timestamp) && Number.isFinite(point.price))

  return { points }
}
