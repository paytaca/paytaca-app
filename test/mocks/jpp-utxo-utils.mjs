// Keep the real UTXO -> CashScript conversion for JPP preparation tests, but
// let the signing tests provide a fake template without deriving a real key.

export { watchtowerUtxoToCashscript } from '../../src/utils/utxo-utils.ts'

let templateFactory = null

export function setWatchtowerP2pkhTemplateFactory (factory) {
  templateFactory = factory
}

export function watchtowerUtxoToCashscriptP2pkh (utxo, wallet, opts) {
  return {
    template: templateFactory ? templateFactory(utxo, wallet, opts) : undefined
  }
}
