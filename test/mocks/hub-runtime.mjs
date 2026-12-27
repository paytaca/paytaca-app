// Shared stand-ins for two app modules, `src/boot/i18n` and
// `src/wallet/chipnet`, that `unit-loader.mjs` redirects here so the elite,
// rewards and hub modules can be imported under Node.
//
// Only the exports reachable from the modules under test are provided, and
// they stay inert — no spec relies on their behaviour.

export const i18n = {
  global: { t: (key) => String(key) }
}

export default () => {}

export function convertToTokenAmountWithDecimals (amount) {
  return amount
}

export function convertCashAddress (address) {
  return address
}

export function getWalletByNetwork () {
  return { sendBch: async () => ({ success: true }) }
}

export function getWatchtowerApiUrl () {
  return 'http://watchtower.test'
}

export function getBlockChainNetwork () {
  return 'mainnet'
}
