/**
 * Minimal Node loader for unit-testing src/lib/readonly-wallet/readonly-wallet.js.
 *
 * The real module pulls in browser/app-only imports that are irrelevant to the
 * address discovery and cursor logic under test. Scope the stubs to that file
 * so other specs keep using the real modules.
 */
const STUBS = {
  'src/utils/crypto': `
export function pubkeyToAddress (publicKey, isChipnet) {
  return 'bitcoincash:' + publicKey + (isChipnet ? ':test' : '')
}
`,
  'src/lib/multisig/psbt': `
export class Psbt {}
export class PsbtInput {}
export class PsbtOutput {}
export const ProprietaryFields = {}
`,
  'src/lib/multisig/utxo': `
export function selectUtxos () { return { selectedUtxos: [], totalTokens: {} } }
export function commonUtxoToLibauthInput () { return {} }
export function commonUtxoToLibauthOutput () { return {} }
export function watchtowerWalletHashUtxoToCommonUtxo () { return {} }
`,
  'watchtower-cash-js': `
export default class Watchtower {
  constructor () {}
}
`,
  'cashscript': `
export class ElectrumNetworkProvider {
  constructor () {}
}
`,
}

const READONLY_MODULE = '/src/lib/readonly-wallet/readonly-wallet.js'
const INDEX_MODULE = '/src/lib/readonly-wallet/index.js'

const INDEX_STUBS = {
  'src/store': `
export default function store () {
  return globalThis.__readonlyWalletStore
}
`,
  './adapter': `
export class ReadOnlyBchWallet {}
export function buildReadOnlyWallet () { return {} }
`,
  './bsms': `
export function parseReadOnlyDescriptor () { return null }
export function buildReadOnlyBsmsDescriptor () { return '' }
export function descriptorChecksum () { return '' }
`,
}

export async function resolve (specifier, context, nextResolve) {
  if (context.parentURL?.endsWith(READONLY_MODULE) && STUBS[specifier]) {
    return {
      url: `data:text/javascript,${encodeURIComponent(STUBS[specifier])}`,
      shortCircuit: true,
    }
  }
  if (context.parentURL?.endsWith(INDEX_MODULE) && INDEX_STUBS[specifier]) {
    return {
      url: `data:text/javascript,${encodeURIComponent(INDEX_STUBS[specifier])}`,
      shortCircuit: true,
    }
  }
  if (
    context.parentURL?.endsWith(INDEX_MODULE) &&
    specifier.startsWith('.') &&
    !specifier.endsWith('.js')
  ) {
    return nextResolve(`${specifier}.js`, context)
  }
  return nextResolve(specifier, context)
}
