import axios from 'axios'
import { Store } from 'src/store'
import { sha256 as sha256Hash } from '@noble/hashes/sha2.js'
import { bytesToHex } from '@noble/hashes/utils.js'
import { SecureStoragePlugin } from 'capacitor-secure-storage-plugin'
import { getCurrentWalletStorageKey, getWalletStorageKey, getWalletHash } from 'src/utils/wallet-storage'
import { requestManager } from 'src/utils/request-manager'

export const backend = axios.create()
requestManager.attachTo(backend)
const baseURL = Store.getters['global/isChipnet'] ? process.env.CHIPNET_WATCHTOWER_BASE_URL : process.env.MAINNET_WATCHTOWER_BASE_URL || ''

const TOKEN_STORAGE_KEY_PREFIX = 'asset-auth-key'

// Request cache to prevent duplicate simultaneous requests
const requestCache = new Map()
const CACHE_DURATION = 5000 // 5 seconds

/**
 * Get current wallet hash dynamically
 * @returns {string|null} Current wallet hash or null if not available
 */
function getCurrentWalletHash() {
  return Store.getters['global/getWallet']('bch')?.walletHash
}

/**
 * Get current wallet hash for a given wallet type
 * @param {'bch'|'slp'} walletType
 * @returns {string|null}
 */
function getCurrentWalletHashByType(walletType = 'bch') {
  try {
    return Store.getters['global/getWallet'](walletType)?.walletHash
  } catch (e) {
    return null
  }
}

/**
 * Get cache key for a request
 * @param {string} endpoint - API endpoint
 * @param {string} walletHash - Wallet hash
 * @returns {string} Cache key
 */
function getCacheKey(endpoint, walletHash) {
  return `${endpoint}:${walletHash}`
}

/**
 * Get cached request if available and not expired
 * @param {string} cacheKey - Cache key
 * @returns {Promise|null} Cached promise or null
 */
function getCachedRequest(cacheKey) {
  const cached = requestCache.get(cacheKey)
  if (cached && Date.now() - cached.timestamp < CACHE_DURATION) {
    return cached.promise
  }
  return null
}

/**
 * Cache a request promise
 * @param {string} cacheKey - Cache key
 * @param {Promise} promise - Request promise
 */
function setCachedRequest(cacheKey, promise) {
  requestCache.set(cacheKey, {
    promise,
    timestamp: Date.now()
  })
  // Clean up after promise resolves
  promise.finally(() => {
    setTimeout(() => requestCache.delete(cacheKey), CACHE_DURATION)
  })
}

/**
 * Get wallet-specific storage key for asset auth token
 * @param {string} walletHash - Optional wallet hash, if not provided uses current wallet
 * @returns {string} Storage key with wallet hash
 */
function getTokenStorageKey(walletHash = null) {
  if (walletHash) {
    return getWalletStorageKey(TOKEN_STORAGE_KEY_PREFIX, walletHash)
  }
  return getCurrentWalletStorageKey(TOKEN_STORAGE_KEY_PREFIX)
}

export async function fetchCustomList ()  {
	const walletHash = getCurrentWalletHash()
	if (!walletHash) {
		console.warn('No wallet hash available for fetchCustomList')
		return null
	}

	const cacheKey = getCacheKey('custom-list', walletHash)
	const cached = getCachedRequest(cacheKey)
	if (cached) {
		return cached
	}

	const promise = (async () => {
		let customList = null
		await backend.get(baseURL + '/app-setting/custom-list/', { headers: { 'wallet-hash': walletHash } })
			.then(response => {			
				customList = response.data
			})
			.catch(error => {
				// Only log non-404 errors (404 is expected when data doesn't exist yet)
				if (error.response?.status !== 404) {
					console.error(error.response)
				}
				if (error.response) {
					if (error.response.status === 404) {
						customList = ['error']
					}					
				}			
			})
		return customList
	})()

	setCachedRequest(cacheKey, promise)
	return promise
}

export async function saveCustomList (list) {	
	const walletHash = getCurrentWalletHash()
	if (!walletHash) {
		console.warn('No wallet hash available for saveCustomList')
		return null
	}

	let customList = null
	try {
		customList = await postWithAuth(baseURL + '/app-setting/custom-list/', { custom_list: list }, walletHash)
	} catch (error) {
		console.error(error)
		if (error.response) {
			customList = error.response.data
		}
	}

	return customList
}

export async function addNewAsset (asset, network) {
	// fetch custom list
	let custom_list = await fetchCustomList() 
	let favorites = await fetchFavorites()

	// set asset
	custom_list[network].unshift(asset.id)
	favorites.unshift({id: asset.id, favorite: 1})
	
	// save to server
	await saveCustomList(custom_list)
	await saveFavorites(favorites)	


}

export async function fetchFavorites (options = {}) {
	const { forceRefresh = false, walletHash: walletHashOverride, walletType } = options
	const walletHash =
		walletHashOverride ||
		(walletType ? getCurrentWalletHashByType(walletType) : null) ||
		getCurrentWalletHash()
	if (!walletHash) {
		console.warn('No wallet hash available for fetchFavorites')
		return null
	}

	const cacheKey = getCacheKey('favorites', walletHash)
	// Allow callers (e.g. limit checks) to bypass the 5s cache
	if (!forceRefresh) {
		const cached = getCachedRequest(cacheKey)
		if (cached) {
			return cached
		}
	} else {
		requestCache.delete(cacheKey)
	}

	const promise = (async () => {
		let favorites = null
		await backend.get(baseURL + '/app-setting/favorites/', {
			headers: { 'wallet-hash': walletHash }
		})
			.then(response => {			
				favorites = response.data
			})
			.catch(error => {
				// Only log non-404 errors (404 is expected when data doesn't exist yet)
				if (error.response?.status !== 404) {
					console.error(error.response)
				}
				if (error.response) {
					if (error.response.status === 404) {
						favorites = error.response.data
					}					
				}			
			})
		return favorites
	})()

	setCachedRequest(cacheKey, promise)
	return promise
}

/**
 * POST to an app-setting endpoint with the wallet's stored auth token.
 * A stored token can be expired or invalidated server-side; on 401 drop it,
 * re-authenticate for the same wallet and retry once. A 401 means the request
 * was rejected before any write, so the retry cannot double-apply.
 */
async function postWithAuth (url, data, walletHash) {
	const send = token => backend.post(url, data, {
		headers: { 'wallet-hash': walletHash, 'Authorization': 'Bearer ' + (token || '') }
	})

	try {
		const response = await send(await getAuthToken(walletHash))
		return response.data
	} catch (error) {
		if (error.response?.status !== 401) throw error
		deleteAuthToken(walletHash)
		const token = await singleFlight('auth:' + walletHash, () => runWalletAuth(walletHash))
		if (!token) throw error
		const response = await send(token)
		return response.data
	}
}

export async function saveFavorites (list, options = {}) {
	const { walletHash: walletHashOverride, walletType } = options
	const walletHash =
		walletHashOverride ||
		(walletType ? getCurrentWalletHashByType(walletType) : null) ||
		getCurrentWalletHash()
	if (!walletHash) {
		console.warn('No wallet hash available for saveFavorites')
		return null
	}
	// Invalidate favorites cache so subsequent reads are consistent
	requestCache.delete(getCacheKey('favorites', walletHash))

	let favorites = null
	try {
		favorites = await postWithAuth(baseURL + '/app-setting/favorites/', { favorites: list }, walletHash)
	} catch (error) {
		console.error(error)
		if (error.response) {
			favorites = error.response.data
		}
	}

	return favorites
}

export async function fetchUnlistedTokens () {
	const walletHash = getCurrentWalletHash()
	if (!walletHash) {
		console.warn('No wallet hash available for fetchUnlistedTokens')
		return null
	}

	const cacheKey = getCacheKey('unlisted-list', walletHash)
	const cached = getCachedRequest(cacheKey)
	if (cached) {
		return cached
	}

	const promise = (async () => {
		let unlisted_token = null
		await backend.get(baseURL + '/app-setting/unlisted-list/', { headers: { 'wallet-hash': walletHash } })
			.then(response => {			
				unlisted_token = response.data
			})
			.catch(error => {
				// Only log non-404 errors (404 is expected when data doesn't exist yet)
				if (error.response?.status !== 404) {
					console.error(error.response)
				}
				if (error.response) {
					if (error.response.status === 404) {
						unlisted_token = error.response.data
					}					
				}			
			})
		return unlisted_token
	})()

	setCachedRequest(cacheKey, promise)
	return promise
}

export async function saveUnlistedTokens (list) {
	const walletHash = getCurrentWalletHash()
	if (!walletHash) {
		console.warn('No wallet hash available for saveUnlistedTokens')
		return null
	}

	let unlisted_token = null
	try {
		unlisted_token = await postWithAuth(baseURL + '/app-setting/unlisted-list/', { unlisted_list: list }, walletHash)
	} catch (error) {
		console.error(error)
		if (error.response) {
			unlisted_token = error.response.data
		}
	}

	return unlisted_token
}

export async function initializeCustomList (bch = []) {
    // Initialize custom list only for BCH
    const data = {
        BCH: bch,
    }

    saveCustomList(data)

}

export async function initializeFavorites (list) {
	const len = list.length > 10 ? 10 : list.length

	let data = list.map(asset => ({ id: asset.id, favorite: 0 }))

	for (let i = 0; i < len; i++) {
		data[i].favorite = 1
	}
	saveFavorites(data)


}

const authRequests = new Map()

function singleFlight (key, run) {
	const existing = authRequests.get(key)
	if (existing) return existing

	const request = run().finally(() => {
		if (authRequests.get(key) === request) {
			authRequests.delete(key)
		}
	})
	authRequests.set(key, request)
	return request
}

async function requestWalletAuth (walletHash) {
	const user = 'ASSET_' + walletHash
	const assetHash = await generateAssetHash(walletHash)

	try {
		const response = await backend.post(baseURL + '/app-setting/auth/', { username: user, password: assetHash })
		await saveAuthToken(response.data.access, walletHash)
		return { token: response.data.access, status: 200 }
	} catch (error) {
		if (error.response?.status !== 401 && error.response?.status !== 404) {
			console.error(error.response || error)
		}
		return { token: null, status: error.response?.status }
	}
}

async function requestWalletRegistration (walletHash) {
	const user = 'ASSET_' + walletHash
	const assetHash = await generateAssetHash(walletHash)

	try {
		await backend.post(baseURL + '/app-setting/register/', {}, {
			headers: { 'x-auth-asset-wallethash': user, 'x-auth-asset-pass': assetHash }
		})
		return { ok: true, status: 200 }
	} catch (error) {
		if (error.response?.status !== 400 && error.response?.status !== 404) {
			console.error(error.response || error)
		}
		return { ok: false, status: error.response?.status }
	}
}

async function runWalletAuth (walletHash) {
	const first = await requestWalletAuth(walletHash)
	if (first.token) return first.token
	if (first.status !== 401) return null

	const registration = await requestWalletRegistration(walletHash)
	if (!registration.ok) return null

	const second = await requestWalletAuth(walletHash)
	return second.token
}

async function runWalletRegistration (walletHash) {
	const registration = await requestWalletRegistration(walletHash)
	if (!registration.ok && registration.status !== 400) return null

	const auth = await requestWalletAuth(walletHash)
	return auth.token
}

export async function registerUser () {
	const walletHash = getCurrentWalletHash()
	if (!walletHash) {
		console.warn('No wallet hash available for registerUser')
		return null
	}
	return singleFlight('auth:' + walletHash, () => runWalletRegistration(walletHash))
}

export async function authToken () {
	const walletHash = getCurrentWalletHash()
	if (!walletHash) {
		console.warn('No wallet hash available for authToken')
		return null
	}
	return singleFlight('auth:' + walletHash, () => runWalletAuth(walletHash))
}

/**
 * Authenticate for a specific wallet hash (used when endpoints require non-BCH wallet-hash header).
 * @param {Object} options
 * @param {string} options.walletHash
 */
export async function authTokenForWallet ({ walletHash }) {
	if (!walletHash) {
		console.warn('No wallet hash available for authTokenForWallet')
		return null
	}
	return singleFlight('auth:' + walletHash, () => runWalletAuth(walletHash))
}

/**
 * Register a specific wallet hash for app-setting auth.
 * @param {Object} options
 * @param {string} options.walletHash
 */
export async function registerUserForWallet ({ walletHash }) {
	if (!walletHash) {
		console.warn('No wallet hash available for registerUserForWallet')
		return null
	}
	return singleFlight('auth:' + walletHash, () => runWalletRegistration(walletHash))
}

export async function generateAssetHash (wallethash) {
 	const hashVal = 'ASSET_' + wallethash

 	return sha256(hashVal)
}

 /**
 * @param {String} data
 * @returns {String}
 */
export function sha256 (data) {
  return bytesToHex(sha256Hash(Buffer.from(data, 'utf8')))
}

export function saveAuthToken (value, walletHash = null) {
	const key = getTokenStorageKey(walletHash)
	return SecureStoragePlugin.set({ key, value }).then(success => { return success.value })
}

export function getAuthToken (walletHash = null) {
	return new Promise((resolve, reject) => {
		try {
			const key = getTokenStorageKey(walletHash)
			SecureStoragePlugin.get({ key })
				.then(token => {
					resolve(token.value)
				})
				.catch(async error => {
					// Fallback: try old global key for backward compatibility with existing users
					try {
						const oldToken = await SecureStoragePlugin.get({ key: TOKEN_STORAGE_KEY_PREFIX })
						// If found, trigger migration (async, non-blocking)
						// Get walletHash from parameter or from store
						const targetWalletHash = walletHash || getWalletHash()
						if (oldToken?.value && targetWalletHash) {
							const newKey = getTokenStorageKey(targetWalletHash)
							SecureStoragePlugin.set({ key: newKey, value: oldToken.value })
								.catch(e => console.warn('Failed to migrate asset token:', e))
						}
						resolve(oldToken.value)
					} catch (e) {
						// No token found in either location
						resolve(null)
					}
				})
		} catch (error) {
			resolve(null)
		}
	})
}

export function deleteAuthToken (walletHash = null) {
	const key = getTokenStorageKey(walletHash)
	SecureStoragePlugin.remove({ key })
	console.log('Asset auth token deleted for wallet:', walletHash || 'current')
}

/**
 * Delete authentication token for a specific wallet hash
 * @param {string} walletHash - The wallet hash to delete token for
 */
export function deleteAuthTokenForWallet(walletHash) {
	if (walletHash) {
		const key = getTokenStorageKey(walletHash)
		SecureStoragePlugin.remove({ key })
		console.log('Asset auth token deleted for wallet:', walletHash)
	}
}
