import axios from 'axios'
import { SecureStoragePlugin } from 'capacitor-secure-storage-plugin'
import { binToHex, decodePrivateKeyWif, instantiateSecp256k1, instantiateSha256 } from '@bitauth/libauth'
import { getWalletByNetwork, getWatchtowerApiUrl } from 'src/wallet/chipnet'
import { loadWallet } from 'src/wallet'
import { addressToPkh, pkhToAddress, pubkeyToPkh } from 'src/wallet/vaults/templates'
import { Store } from 'src/store'

const memoryTokens = {}
let client = null
let clientNetwork = null
let secp256k1 = null
let sha256 = null

async function getCrypto() {
  if (!secp256k1) {
    secp256k1 = await instantiateSecp256k1()
    sha256 = await instantiateSha256()
  }
  return { secp256k1, sha256 }
}

// Signs the OAuth challenge with key material that never leaves this call:
// the WIF, its decoded private key, and the signature all live in one scope;
// the decoded bytes are zeroed and the WIF string overwritten before return.
// Only the signature hex and the timestamp escape.
async function signWithWalletPath(wallet, path, userId) {
  const wif = await wallet.getPrivateKey(path)
  const timestamp = Math.floor(Date.now() / 1000)
  const message = `bitcoincash-oauth|${oauthDomain()}|${userId}|${timestamp}`
  const { secp256k1: secp, sha256: sha } = await getCrypto()
  const decoded = decodePrivateKeyWif(wif)
  if (typeof decoded === 'string') throw new Error(decoded)
  try {
    const messageHash = sha.hash(new TextEncoder().encode(message))
    const signature = secp.signMessageHashDER(decoded.privateKey, messageHash)
    return { timestamp, signature: binToHex(signature) }
  } finally {
    decoded.privateKey.fill(0)
    // Strings are immutable; overwriting the copy this function owns is
    // the best-effort way to keep the WIF out of the live heap.
    wif.replace(/[^\n]/g, '0')
  }
}

function networkKey() {
  return Store.getters['global/isChipnet'] ? 'chipnet' : 'mainnet'
}

// Watchtower binds the OAuth user to the wallet's registered `0/0` address:
// /token re-derives the address from the pubkey and compares it to the stored
// registration, and vault auth rejects tokens for addresses not registered
// to the wallet. A dedicated branch would fail both checks.
const OAUTH_ADDRESS_PATH = '0/0'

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

// The OAuth client only reads ok/status/json/text; axios responses are
// adapted directly so multi-value headers are never lost or re-parsed.
async function oauthFetch(url, options = {}) {
  const { method = 'GET', headers = {}, body } = options
  try {
    const response = await axios({ url, method, headers, data: body })
    return oauthResponse(response)
  } catch (error) {
    if (error.response) return oauthResponse(error.response)
    throw error
  }
}

function oauthResponse(response) {
  return {
    ok: response.status >= 200 && response.status < 300,
    status: response.status,
    statusText: response.statusText,
    json: async () => response.data,
    text: async () => JSON.stringify(response.data),
  }
}

async function getIdentity(wallet, path) {
  const publicKey = await wallet.getPublicKey(path)
  return {
    address: pkhToAddress(pubkeyToPkh(publicKey), Store.getters['global/isChipnet']),
    publicKey,
  }
}

async function oauthRequest(path, body, signature) {
  const response = await oauthFetch(`${baseUrl()}/bch-auth${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...body, signature }),
  })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) {
    const error = new Error(data?.detail || `OAuth request failed: ${response.statusText}`)
    error.statusCode = response.status
    throw error
  }
  return data
}

async function registerOAuth(wallet, path, identity, walletHash) {
  const { timestamp, signature } = await signWithWalletPath(wallet, path, walletHash)
  const response = await oauthRequest(
    '/register',
    {
      bitcoincash_address: identity.address,
      user_id: walletHash,
      timestamp,
      domain: oauthDomain(),
      public_key: identity.publicKey,
    },
    signature
  )
  const userId = response?.user_id
  if (userId && userId !== walletHash) {
    throw new Error('This wallet address is registered under a different OAuth user ID')
  }
  return walletHash
}

async function requestOAuthToken(wallet, path, identity, userId) {
  const { timestamp, signature } = await signWithWalletPath(wallet, path, userId)
  const response = await oauthRequest(
    '/token',
    {
      user_id: userId,
      timestamp,
      public_key: identity.publicKey,
      domain: oauthDomain(),
    },
    signature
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

  const paths = [OAUTH_ADDRESS_PATH]

  let lastError = null
  for (const path of paths) {
    try {
      const identity = await getIdentity(wallet, path)
      let entry
      try {
        entry = await requestOAuthToken(wallet, path, identity, walletHash)
      } catch (error) {
        if (error?.statusCode !== 404 && error?.response?.status !== 404) throw error
        const userId = await registerOAuth(wallet, path, identity, walletHash)
        entry = await requestOAuthToken(wallet, path, identity, userId)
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

// Privacy note: this calls the unauthenticated watchtower /address-info/
// endpoint with the user-supplied recipient address, so the lookup is
// observable server-side and timestamps who the user is about to pay.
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
