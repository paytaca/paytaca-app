import { signMessage } from 'src/utils/bch-keys'
import { SecureStoragePlugin } from 'capacitor-secure-storage-plugin';
import { setupCache } from 'src/utils/axios-cache'
import axios from 'axios'
import { getCurrentWalletStorageKey, getWalletStorageKey } from 'src/utils/wallet-storage'
import { requestManager } from 'src/utils/request-manager'

const API_VERSION = 'v2'
export const backend = axios.create({
  baseURL: process.env.MARKETPLACE_BASE_URL || 'https://commercehub.paytaca.com/api',
  // baseURL: 'http://localhost:8000/api',

  /**
   * @param {import('axios').AxiosRequestConfig} config 
   * @param {{ data:any, customSignData:String, timestamp:Number, version?:String }} opts 
   */
  signFunction: async (config, opts={data, customSignData, timestamp, version}) => {
    const data = opts?.data
    const customSignData = opts?.customSignData
    const timestamp = opts?.timestamp
    const version = opts?.version

    const signResponse = await signPaytacaCustomerData(data)
    if (!signResponse.signature) return config

    if (customSignData) config.headers['X-Paytaca-Signdata'] = customSignData
    if (version) config.headers['X-Paytaca-Customer-Auth-Version'] = version
    config.headers['X-Paytaca-Customer'] = [signResponse.walletHash, timestamp, signResponse.signature].join(':')

    return config
  },
})

requestManager.attachTo(backend)
const MARKETPLACE_ORIGIN = new URL(backend.defaults.baseURL).origin
function isMarketplaceRequest(config) {
  const url = config.url || ''
  if (!/^https?:\/\//i.test(url)) return true
  try { return new URL(url).origin === MARKETPLACE_ORIGIN } catch { return false }
}

/**
 * @param {import('axios').AxiosRequestConfig} config 
 * @param {'v1' | 'v2'} [version='v1'] 
 * @returns {{ data: string, customSignData: string, timestamp: Number }}
 */
export function constructSignData(config, version) {
  let baseData = config.data
  let timestamp = Date.now()
  try {
    baseData = JSON.stringify(baseData)
  } catch(error) {}

  let customSignData
  if (config.signData) {
    baseData = config.signData
    customSignData = config.signData
  }

  if (baseData === null || baseData === undefined) baseData = ''

  let data = Buffer.from(`${baseData}${timestamp}`, 'utf-8').toString('hex')
  if (version === 'v2') {
    const url = new URL(axios.getUri(config));

    // Backend contract
    // - path is percent-decoded (Django request.path)
    // - query is raw wire bytes (request QUERY_STRING)
    // Do not re-encode the path or decode the query
    const path = decodeURIComponent(url.pathname)
    const query = decodeURIComponent(url.searchParams.toString())

    const payload = [
      'connecta:customer-auth:v2',
      config.method?.toUpperCase?.() ?? 'GET',
      path,
      query,
      String(timestamp),
      baseData,
    ].join('\n')
    data = Buffer.from(payload, 'utf-8').toString('hex');
  }

  return { data, customSignData, timestamp, version };
}


export async function sigAuthInterceptor(config) {
  // if (['get', 'option'].indexOf(config.method) >= 0 && !config.forceSign) return config
  if (config.skipSigning || !isMarketplaceRequest(config)) return config
  if (typeof config?.signFunction !== 'function') return config
  return await config.signFunction?.(config, constructSignData(config, API_VERSION));
}
backend.interceptors.request.use(sigAuthInterceptor)

const SIGNER_STORAGE_KEY_PREFIX = 'marketplace-api-customer-signer-data'

/**
 * Get wallet-specific storage key for marketplace signer data
 * @param {string} walletHash - Optional wallet hash, if not provided uses current wallet
 * @returns {string} Storage key with wallet hash
 */
function getSignerDataStorageKey(walletHash = null) {
  if (walletHash) {
    return getWalletStorageKey(SIGNER_STORAGE_KEY_PREFIX, walletHash)
  }
  return getCurrentWalletStorageKey(SIGNER_STORAGE_KEY_PREFIX)
}

export async function signPaytacaCustomerData(data, walletHash = null) {
  const response = { walletHash: '', signature: '' }
  const { value } = await getSignerData(walletHash)
  if (!value) return response

  const [storedWalletHash, privkey] = value.split(':')
  if (!storedWalletHash || !privkey) return response
  response.walletHash = storedWalletHash

  response.signature = signMessage(privkey, data)
  return response
}

/**
 * Builds the legacy websocket customer signature query value.
 * The websocket auth signature uses its own payload format and freshness window.
 * @param {String} walletHash
 * @returns {Promise<String>} wallet_hash:timestamp:signature
 */
export async function getPaytacaCustomerWebsocketSignature(walletHash = null) {
  const timestamp = Date.now()
  const data = Buffer.from(`${timestamp}`).toString('hex')
  const signResponse = await signPaytacaCustomerData(data, walletHash)
  if (!signResponse.signature) return
  return [signResponse.walletHash, timestamp, signResponse.signature].join(':')
}

export async function getSignerData(walletHash = null) {
  try {
    const key = getSignerDataStorageKey(walletHash)
    const data = await SecureStoragePlugin.get({ key })
    return { success: true, value: data.value } 
  } catch(error) {
    return { success: false, error: error }
  }
}

export async function setSignerData(value='', walletHash = null) {
  try {
    const key = getSignerDataStorageKey(walletHash)
    if (value === undefined) {
      const removeResp = await SecureStoragePlugin.remove({ key })
      return { success: removeResp.value }
    }

    const setResponse = await SecureStoragePlugin.set({ key, value: value })
    return { success: setResponse.value }
  } catch(error) {
    console.error(error)
    return { success: false, error: error }
  }
}

/**
 * @param {import('axios-cache-interceptor').CacheOptions} cacheOpts 
 * @returns 
 */
export function getCachedBackend(cacheOpts) {
  return setupCache(axios.create({...backend.defaults}), cacheOpts)
}

export const cachedBackend = getCachedBackend()
