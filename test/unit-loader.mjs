// Module resolution hooks for the mocha unit specs, registered by
// `register-unit-loader.mjs` through `.mocharc.cjs`.
//
// The app is authored bundler-style: it imports through the `src/` alias, uses
// extensionless relative imports, and many modules reach into the app runtime
// (Vuex store, i18n boot, Capacitor, Watchtower, the Electrum provider) at load.
// Map those to the small stand-ins in `test/mocks` so the code under test runs
// under plain Node. Every specifier has exactly one stub, so the result does not
// depend on hook order; where a stub must only apply to some importers, it is
// listed in SCOPED_STUBS with those importers.

import { existsSync, readFileSync } from 'node:fs'

const ROOT = new URL('../', import.meta.url)
const SRC = new URL('src/', ROOT).href
const VAULT_SPEC = new URL('./vault-contracts.spec.mjs', import.meta.url).href

const mock = name => new URL(`./mocks/${name}`, import.meta.url).href
const srcFile = path => new URL(path, SRC).href
const dataModule = source => (
  `data:text/javascript,${encodeURIComponent(source)}`
)
const jsonModule = path => dataModule(
  `export default ${readFileSync(new URL(path, ROOT), 'utf8')}`
)
const realCashscript = new URL('../node_modules/cashscript/dist/index.js', import.meta.url).href
const realPriceOracle = new URL('../node_modules/@generalprotocols/price-oracle/dist/index.mjs.js', import.meta.url).href

// Same values as `src/utils/subscription-utils.js`, without booting watchtower.
const SUBSCRIPTION_STUB = dataModule(
  "export const LIFT_TOKEN_CATEGORY = '5932b2fd4915d6a75d3ec53282cd49118149a2176ee67ed68b1111ff0786f7fc'\n" +
  'export const LIFT_TOKEN_DECIMALS = 2'
)

const STUBS = {
  'src/store': mock('store.mjs'),
  'src/router': mock('router.mjs'),
  'src/wallet/event-bus': mock('event-bus.mjs'),
  'src/wallet/pos': mock('pos.mjs'),
  'src/utils/wallet-storage': mock('wallet-storage.mjs'),
  'capacitor-secure-storage-plugin': mock('secure-storage.mjs'),
  '@capacitor/core': mock('capacitor-core.mjs'),
  'src/boot/i18n': mock('hub-runtime.mjs'),
  'src/wallet/chipnet': mock('hub-runtime.mjs'),

  // `order-live-activity/model.js` only needs `formatOrderStatus` for a fallback
  // label, but the exchange module boots i18n and the whole exchange stack.
  'src/exchange': mock('exchange-labels.mjs'),

  'src/utils/subscription-utils': SUBSCRIPTION_STUB,

  // lift-token.js imports the artifact only to build a vesting contract; the
  // request-building paths under test never reach it.
  'src/cashscripts/lift-token/VestingContractv3.json': dataModule('export default {}'),
  'src/cashscripts/rewards/PromoContractv1.json': dataModule('export default {}'),
  'src/cashscripts/rewards/PromoContractv2.json': dataModule('export default {}'),
  'src/cashscripts/vaults/TransferWithTimeout.json': dataModule('export default {}'),
  'src/cashscripts/vaults/HodlVault.json': dataModule('export default {}'),
  'src/cashscripts/vaults/Mecenas.json': dataModule('export default {}'),
  'src/cashscripts/vaults/MecenasV2.json': dataModule('export default {}'),

  // Contract/provider stack: construction only, never invoked by the specs.
  cashscript: dataModule(`
    export class Contract { constructor () { this.address = 'contract-address' } }
    export class ElectrumNetworkProvider { constructor () {} }
    export class SignatureTemplate {}
    export class TransactionBuilder {}
    export const Network = { MAINNET: 'mainnet' }
    export const SignatureAlgorithm = { ECDSA: 0, SCHNORR: 1 }
    export const encodeFunctionArgument = () => {}
    export const utils = {}
  `),
  '@generalprotocols/price-oracle': dataModule(`
    export const OracleData = { parseOracleMessage: async () => ({}) }
  `),
  'watchtower-cash-js': dataModule(`
    export default class Watchtower {
      constructor () {
        this.BCH = { _api: { get: async () => ({ data: { utxos: [] } }), post: async () => ({ data: {} }) } }
      }
    }
    export class Address {}
  `),
  'src/utils/send-page-utils': dataModule(`
    export async function getChangeAddress () { return 'bitcoincash:change' }
  `),
  'src/utils/engagementhub-utils/token-genesis': dataModule(`
    export async function sendNftGenesis () { return { txid: 'txid' } }
  `)
}

const WALLET_STUB = dataModule('export class Wallet {}')
const SINGLE_WALLET_STUB = dataModule(`
  export default class SingleWallet {
    constructor () {
      this.wif = 'test-wif'
      this.cashAddress = 'bitcoincash:qpm2qsznhks23z7629mms6s4cwef74vcwvy22gdx6a'
      this.testnetAddress = 'bchtest:qpm2qsznhks23z7629mms6s4cwef74vcwvy22gdx6a'
      this.isChipnet = false
    }
  }
`)
const BCH_URI_STUB = dataModule('export function decodeBIP0021URI () { return null }')

const SCOPED_STUBS = {
  // JPP tests need the payment class without booting the full wallet stack.
  './index': {
    url: WALLET_STUB,
    parents: [srcFile('wallet/payment-uri.js')]
  },
  './single-wallet': {
    url: SINGLE_WALLET_STUB,
    parents: [srcFile('wallet/payment-uri.js')]
  },
  './chipnet': {
    url: mock('hub-runtime.mjs'),
    parents: [srcFile('wallet/payment-uri.js')]
  },
  'src/wallet/bch': {
    url: BCH_URI_STUB,
    parents: [srcFile('wallet/payment-uri.js')]
  },
  'src/utils/utxo-utils': {
    url: mock('jpp-utxo-utils.mjs'),
    parents: [srcFile('wallet/payment-uri.js')]
  },
  'src/wallet': {
    url: WALLET_STUB,
    parents: [srcFile('utils/utxo-utils.ts')]
  },
  'src/wallet/single-wallet': {
    url: SINGLE_WALLET_STUB,
    parents: [srcFile('utils/utxo-utils.ts')]
  },
  // The elite and rewards specs replace methods on the api mock and need these
  // modules to import that same object. `lift-token.js` and
  // `engagementhub-utils.js` must keep the real axios instances from `api.js`,
  // because the signing and notification specs install their own adapters.
  'src/utils/engagementhub-utils/api': {
    url: mock('engagementhub-api.mjs'),
    parents: [
      srcFile('utils/engagementhub-utils/elite-program.js'),
      srcFile('utils/engagementhub-utils/rewards.js'),
      srcFile('wallet/lookup-key.js')
    ]
  },
  // `api.js` reaches for the signing key through a lazy import. The specs set
  // `globalThis.__signingKey` to drive the "no key" and "has key" paths without
  // touching the derivation stack; no other importer may see this stub.
  'src/utils/wallet': {
    url: dataModule(`
      export async function getPrivateKeyForWallet (walletHash) {
        const source = globalThis.__signingKey
        return typeof source === 'function' ? source(walletHash) : null
      }
    `),
    parents: [srcFile('utils/engagementhub-utils/api.js')]
  },
  // `shared.js` imports the subscription module relatively; give it the same
  // stub as the `src/` alias so both resolve to one module, as in the app.
  '../subscription-utils': {
    url: SUBSCRIPTION_STUB,
    parents: [srcFile('utils/engagementhub-utils/shared.js')]
  },
  // The vault contract spec derives real addresses from the checked-in
  // artifacts, so it needs the real compiler runtime rather than the stubs.
  cashscript: {
    url: realCashscript,
    parents: [srcFile('wallet/vaults/contract.js'), srcFile('wallet/vaults/transactions.js')]
  },
  'src/cashscripts/vaults/TransferWithTimeout.json': {
    url: jsonModule('src/cashscripts/vaults/TransferWithTimeout.json'),
    parents: [srcFile('wallet/vaults/contract.js')]
  },
  'src/cashscripts/vaults/HodlVault.json': {
    url: jsonModule('src/cashscripts/vaults/HodlVault.json'),
    parents: [srcFile('wallet/vaults/contract.js')]
  },
  'src/cashscripts/vaults/Mecenas.json': {
    url: jsonModule('src/cashscripts/vaults/Mecenas.json'),
    parents: [srcFile('wallet/vaults/contract.js'), VAULT_SPEC]
  },
  'src/cashscripts/vaults/MecenasV2.json': {
    url: jsonModule('src/cashscripts/vaults/MecenasV2.json'),
    parents: [srcFile('wallet/vaults/contract.js'), VAULT_SPEC]
  },
  '@generalprotocols/price-oracle': {
    url: realPriceOracle,
    parents: [srcFile('wallet/vaults/oracle.js'), VAULT_SPEC]
  }
}

const withExtension = (specifier, base) => (
  existsSync(new URL(`${specifier}.ts`, base)) ? `${specifier}.ts` : `${specifier}.js`
)

export async function resolve (specifier, context, nextResolve) {
  const parentURL = context.parentURL || ''
  const scoped = Object.hasOwn(SCOPED_STUBS, specifier) && SCOPED_STUBS[specifier]
  if (scoped && scoped.parents.includes(parentURL)) {
    return { url: scoped.url, shortCircuit: true }
  }
  if (Object.hasOwn(STUBS, specifier)) {
    return { url: STUBS[specifier], shortCircuit: true }
  }
  if (specifier === 'src/wallet') {
    return nextResolve(new URL('src/wallet/index.ts', ROOT).href, context)
  }
  if (specifier.startsWith('src/')) {
    return nextResolve(new URL(withExtension(specifier, ROOT), ROOT).href, context)
  }
  if (specifier === 'cashscript/dist/utils') {
    return nextResolve(`${specifier}.js`, context)
  }
  if (
    specifier.startsWith('.') &&
    !specifier.endsWith('.js') &&
    !specifier.endsWith('.ts') &&
    parentURL.startsWith(SRC)
  ) {
    return nextResolve(withExtension(specifier, parentURL), context)
  }
  return nextResolve(specifier, context)
}

export async function load (url, context, nextLoad) {
  if (url.startsWith(SRC) && url.endsWith('.ts')) {
    return nextLoad(url, { ...context, format: 'module-typescript' })
  }
  return nextLoad(url, context)
}
