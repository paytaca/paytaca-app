import { register } from 'node:module'

register('./unit-loader.mjs', import.meta.url)
register('./readonly-wallet-loader.mjs', import.meta.url)
