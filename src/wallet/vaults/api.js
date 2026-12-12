import axios from 'axios'
import { SecureStoragePlugin } from 'capacitor-secure-storage-plugin'
import { BitcoinCashOAuthClient } from 'bitcoincash-oauth-client'
import { binToHex, decodePrivateKeyWif } from '@bitauth/libauth'
import { getWalletByNetwork, getWatchtowerApiUrl } from 'src/wallet/chipnet'
import { loadWallet } from 'src/wallet'
import { addressToPkh, pkhToAddress, pubkeyToPkh } from 'src/wallet/vaults/templates'
import { Store } from 'src/store'

const memoryTokens = {}
let client = null
let clientNetwork = null
let oauthClient = null
let oauthNetwork = null

function networkKey() {
  return Store.getters['global/isChipnet'] ? 'chipnet' : 'mainnet'
}

export async function getActiveWallet() {
  const index = Store.getters['global/getWalletIndex']
  const wallet = await loadWallet('BCH', index)
  return getWalletByNetwork(wallet, 'bch')
}

function storageKey(walletHash) {
  return `vaults-oauth-${networkKey()}-${walletHash}`
}

function baseUrl() {
  return getWatchtowerApiUrl(Store.getters['global/isChipnet'])
}

function http() {
  const network = networkKey()
  if (!client || clientNetwork !== network) {
    client = axios.create({ baseURL: baseUrl(), timeout: 30000 })
    clientNetwork = network
  }
  return client
}

function oauthDomain() {
  try {
    return new URL(baseUrl()).hostname
  } catch {
    return 'watchtower.cash'
  }
}

async function oauthFetch(url, options = {}) {
  const { method = 'GET', headers = {}, body } = options
  try {
    const response = await axios({ url, method, headers, data: body })
    return {
      ok: response.status >= 200 && response.status < 300,
      status: response.status,
      statusText: response.statusText,
      headers: new Headers(response.headers),
      json: async () => response.data,
      text: async () => JSON.stringify(response.data),
    }
  } catch (error) {
    if (error.response) {
      return {
        ok: false,
        status: error.response.status,
        statusText: error.response.statusText,
        headers: new Headers(error.response.headers),
        json: async () => error.response.data,
        text: async () => JSON.stringify(error.response.data),
      }
    }
    throw error
  }
}

function getOAuthClient() {
  const network = networkKey()
  if (!oauthClient || oauthNetwork !== network) {
    oauthClient = new BitcoinCashOAuthClient({
      serverUrl: baseUrl(),
      network,
      authBasePath: '/bch-auth',
      fetch: oauthFetch,
      autoRefresh: false,
    })
    oauthNetwork = network
  }
  return oauthClient
}

async function getIdentity(wallet, path) {
  const wif = await wallet.getPrivateKey(path)
  const decoded = decodePrivateKeyWif(wif)
  if (typeof decoded === 'string') throw new Error(decoded)
  const publicKey = await wallet.getPublicKey(path)
  return {
    privateKey: binToHex(decoded.privateKey),
    publicKey,
    address: pkhToAddress(pubkeyToPkh(publicKey), Store.getters['global/isChipnet']),
  }
}

async function registerOAuth(identity, walletHash) {
  const response = await getOAuthClient().register(
    identity.address,
    identity.privateKey,
    identity.publicKey,
    walletHash,
    Math.floor(Date.now() / 1000),
    oauthDomain()
  )
  const userId = response?.user_id
  if (userId && userId !== walletHash) {
    throw new Error('This wallet address is registered under a different OAuth user ID')
  }
  return walletHash
}

async function requestOAuthToken(identity, userId) {
  const response = await getOAuthClient().authenticate(
    userId,
    identity.privateKey,
    identity.publicKey,
    Math.floor(Date.now() / 1000),
    oauthDomain()
  )
  const token = response?.access_token
  if (!token) throw new Error('Authentication failed')
  const expiresIn = Number(response?.expires_in)
  return {
    token,
    expires_at: Number.isFinite(expiresIn) ? new Date(Date.now() + expiresIn * 1000).toISOString() : null,
  }
}

async function checkWalletLink(walletHash, token) {
  try {
    await http().get('vaults/', {
      headers: { 'wallet-hash': walletHash, Authorization: `Bearer ${token}` },
    })
  } catch (error) {
    if (error?.response?.status === 401) throw error
  }
}

async function login(wallet) {
  const walletHash = wallet.walletHash
  if (!walletHash) throw new Error('Wallet is not ready')

  const paths = ['0/0']
  const lastIndex = Number(Store.getters['global/getLastAddressIndex']('bch'))
  if (Number.isInteger(lastIndex) && lastIndex > 0) paths.push(`0/${lastIndex}`)

  let lastError = null
  for (const path of paths) {
    try {
      const identity = await getIdentity(wallet, path)
      let entry
      try {
        entry = await requestOAuthToken(identity, walletHash)
      } catch (error) {
        if (error?.statusCode !== 404 && error?.response?.status !== 404) throw error
        const userId = await registerOAuth(identity, walletHash)
        entry = await requestOAuthToken(identity, userId)
      }
      await checkWalletLink(walletHash, entry.token)
      memoryTokens[storageKey(walletHash)] = entry
      await SecureStoragePlugin.set({ key: storageKey(walletHash), value: JSON.stringify(entry) })
        .catch(() => null)
      return entry
    } catch (error) {
      lastError = error
    }
  }
  throw normalizeError(lastError)
}

export async function getAuthToken(wallet, { force = false } = {}) {
  const walletHash = wallet?.walletHash
  if (!walletHash) throw new Error('Wallet is not ready')

  const memoryKey = storageKey(walletHash)
  if (!force && memoryTokens[memoryKey]) {
    const cached = memoryTokens[memoryKey]
    if (!cached.expires_at || new Date(cached.expires_at).getTime() > Date.now() + 60000) {
      return cached.token
    }
  }

  if (!force) {
    try {
      const stored = await SecureStoragePlugin.get({ key: storageKey(walletHash) })
      if (stored?.value) {
        const entry = JSON.parse(stored.value)
        if (entry?.token && (!entry.expires_at || new Date(entry.expires_at).getTime() > Date.now() + 60000)) {
          memoryTokens[memoryKey] = entry
          return entry.token
        }
      }
    } catch {}
  }

  const entry = await login(wallet)
  return entry.token
}

export async function clearAuthToken(walletHash) {
  delete memoryTokens[storageKey(walletHash)]
  if (walletHash) {
    await SecureStoragePlugin.remove({ key: storageKey(walletHash) }).catch(() => null)
  }
}

function normalizeError(error) {
  const data = error?.response?.data
  if (typeof data === 'string') return new Error(data)
  if (data?.detail) return new Error(data.detail)
  if (data && typeof data === 'object') {
    const first = Object.values(data)[0]
    if (Array.isArray(first)) return new Error(String(first[0]))
    if (typeof first === 'string') return new Error(first)
  }
  return new Error(error?.message || 'Vault request failed')
}

export function formatVaultError(error) {
  const message = String(error?.message || error || '')
    .replace(/WARNING: it is unsafe to use this Bitauth URI[\s\S]*$/i, '')
    .replace(/Bitauth URI:\s*\S+/gi, '')
    .replace(/\s+/g, ' ')
    .trim()
  return message || 'Vault request failed'
}

export async function validateVaultRecipient(address, isChipnet) {
  let canonical
  try {
    canonical = pkhToAddress(addressToPkh(address, isChipnet), isChipnet)
  } catch {
    return { valid: false, reason: 'not_p2pkh' }
  }

  const { data } = await axios.get(
    `${getWatchtowerApiUrl(isChipnet)}/address-info/bch/${encodeURIComponent(canonical)}/`,
    { timeout: 10000 }
  )
  if (!data?.wallet_digest) return { valid: false, reason: 'not_paytaca' }
  if (data.is_subscribed === false) return { valid: false, reason: 'not_subscribed' }
  return { valid: true, address: canonical }
}

export async function vaultRequest(wallet, method, path, options = {}) {
  const { data, params, auth = true } = options
  const walletHash = wallet?.walletHash
  let token = auth ? await getAuthToken(wallet) : null

  const send = (authToken) =>
    http().request({
      method,
      url: path,
      data,
      params,
      headers: {
        'wallet-hash': walletHash,
        ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
      },
    })

  try {
    const response = await send(token)
    return response.data
  } catch (error) {
    if (auth && error?.response?.status === 401) {
      token = await getAuthToken(wallet, { force: true })
      try {
        const response = await send(token)
        return response.data
      } catch (retryError) {
        throw normalizeError(retryError)
      }
    }
    throw normalizeError(error)
  }
}

export async function recordVaultDeposit(wallet, address, txid) {
  return vaultRequest(
    wallet,
    'post',
    `/vaults/${encodeURIComponent(address)}/deposit/`,
    { data: { txid } }
  )
}
