import { Store } from 'src/store'

interface WalletHashHolder {
  walletHash?: string
}

interface VaultEntry extends WalletHashHolder {
  deleted?: boolean
  bch?: WalletHashHolder
  BCH?: WalletHashHolder
  wallet?: {
    bch?: WalletHashHolder
    BCH?: WalletHashHolder
  }
}

interface WalletStore {
  getters: {
    'global/getWallet': (asset: string) => WalletHashHolder | undefined
    'global/getVault': VaultEntry[] | undefined
    'global/getWalletIndex': number
  }
}

/**
 * Get the current wallet hash from the store
 * @returns {string|null} The wallet hash or null if not available
 */
export function getWalletHash(): string | null {
  try {
    const wallet = Store.getters['global/getWallet']('bch')
    return wallet?.walletHash || null
  } catch (error) {
    console.error('Error getting wallet hash:', error)
    return null
  }
}

/**
 * Generate a wallet-specific storage key
 * @param {string} prefix - The storage key prefix
 * @param {string} walletHash - The wallet hash
 * @returns {string} The wallet-specific storage key
 */
export function getWalletStorageKey(prefix: string, walletHash: string | null | undefined) {
  if (!walletHash) {
    // If no wallet hash provided, return a temporary key
    // This should only happen during initial load before wallet is set
    return `${prefix}-temp`
  }
  return `${prefix}-${walletHash}`
}

/**
 * Get storage key for the current wallet
 * @param {string} prefix - The storage key prefix
 * @returns {string} The wallet-specific storage key for current wallet
 */
export function getCurrentWalletStorageKey(prefix: string) {
  const walletHash = getWalletHash()
  return getWalletStorageKey(prefix, walletHash)
}

/**
 * Get wallet hash from vault index
 * @param {number} index - The vault index
 * @returns {string|null} The wallet hash or null if not found
 */
export function getWalletHashFromIndex(index: number): string | null {
  try {
    const vault = Store.getters['global/getVault']
    const wallet = vault?.[index]
    return wallet?.wallet?.bch?.walletHash || 
           wallet?.wallet?.BCH?.walletHash ||
           wallet?.BCH?.walletHash || 
           wallet?.bch?.walletHash ||
           wallet?.walletHash ||
           null
  } catch (error) {
    console.error('Error getting wallet hash from index:', error)
    return null
  }
}

/**
 * Get wallet hash for a specific wallet index (async, for use in actions)
 * @param {number} index - The vault index
 * @returns {Promise<string|null>} The wallet hash or null if not found
 */
export async function getWalletHashFromIndexAsync(index: number): Promise<string | null> {
  try {
    const useStore = (await import('src/store')).default
    const store: WalletStore = useStore()
    const vault = store.getters['global/getVault']
    const wallet = vault?.[index]
    return wallet?.wallet?.bch?.walletHash || 
           wallet?.wallet?.BCH?.walletHash ||
           wallet?.BCH?.walletHash || 
           wallet?.bch?.walletHash ||
           wallet?.walletHash ||
           null
  } catch (error) {
    console.error('Error getting wallet hash from index:', error)
    return null
  }
}

/**
 * Get current wallet hash from store
 * Uses current wallet index to look up wallet hash
 * @returns {string|null} The wallet hash or null if not available
 */
export function getCurrentWalletHash() {
  try {
    const walletIndex = Store.getters['global/getWalletIndex']
    return getWalletHashFromIndex(walletIndex)
  } catch (error) {
    console.error('Error getting current wallet hash:', error)
    return null
  }
}

/**
 * Get vault index by wallet hash
 * @param {string} walletHash - The wallet hash
 * @returns {number|null} The vault index or null if not found
 */
export function getVaultIndexByWalletHash(walletHash: string | null | undefined): number | null {
  try {
    if (!walletHash) return null
    
    const vault = Store.getters['global/getVault']
    if (!vault || vault.length === 0) return null
    
    const normalizedHash = String(walletHash).trim()
    
    const index = vault.findIndex((wallet: VaultEntry) => {
      if (!wallet || wallet.deleted) return false
      
      const hash = wallet?.wallet?.bch?.walletHash || 
                   wallet?.wallet?.BCH?.walletHash ||
                   wallet?.BCH?.walletHash ||
                   wallet?.bch?.walletHash ||
                   wallet?.walletHash
      
      if (!hash) return false
      
      return String(hash).trim() === normalizedHash
    })
    
    return index !== -1 ? index : null
  } catch (error) {
    console.error('Error getting vault index by wallet hash:', error)
    return null
  }
}

export function getVaultWalletHash (entry: VaultEntry | null | undefined): string | null {
  if (!entry || entry.deleted === true) return null
  const hash = entry.wallet?.bch?.walletHash ||
    entry.wallet?.BCH?.walletHash ||
    entry.BCH?.walletHash ||
    entry.bch?.walletHash ||
    entry.walletHash
  if (typeof hash !== 'string') return null
  const trimmed = hash.trim()
  return trimmed || null
}

export function vaultHasUsableWallet (vault: VaultEntry[] | null | undefined): boolean {
  return Array.isArray(vault) && vault.some(entry => Boolean(getVaultWalletHash(entry)))
}

/**
 * Get wallet from vault by wallet hash
 * @param {string} walletHash - The wallet hash
 * @returns {Object|null} The wallet object or null if not found
 */
export function getWalletByHash (walletHash: string | null | undefined): VaultEntry | null {
  try {
    const index = getVaultIndexByWalletHash(walletHash)
    if (index === null) return null
    
    const vault = Store.getters['global/getVault']
    return vault?.[index] || null
  } catch (error) {
    console.error('Error getting wallet by hash:', error)
    return null
  }
}

/**
 * Get vault index by wallet hash (async version for use in actions)
 * @param {string} walletHash - The wallet hash
 * @returns {Promise<number|null>} The vault index or null if not found
 */
export async function getVaultIndexByWalletHashAsync(walletHash: string | null | undefined): Promise<number | null> {
  try {
    if (!walletHash) return null
    
    const useStore = (await import('src/store')).default
    const store: WalletStore = useStore()
    const vault = store.getters['global/getVault']
    
    if (!vault || vault.length === 0) return null
    
    const normalizedHash = String(walletHash).trim()
    
    const index = vault.findIndex((wallet: VaultEntry) => {
      if (!wallet || wallet.deleted) return false
      
      const hash = wallet?.wallet?.bch?.walletHash || 
                   wallet?.wallet?.BCH?.walletHash ||
                   wallet?.BCH?.walletHash ||
                   wallet?.bch?.walletHash ||
                   wallet?.walletHash
      
      if (!hash) return false
      
      return String(hash).trim() === normalizedHash
    })
    
    return index !== -1 ? index : null
  } catch (error) {
    console.error('Error getting vault index by wallet hash:', error)
    return null
  }
}


const DELETED_WALLET_HASHES_KEY = 'deleted-wallet-hashes'

/**
 * Get the wallet hashes the user explicitly deleted.
 * Used so a leftover mnemonic key can never resurrect a deleted wallet.
 * @returns {string[]}
 */
export function getDeletedWalletHashes (): string[] {
  try {
    const stored = localStorage.getItem(DELETED_WALLET_HASHES_KEY)
    const hashes = stored ? JSON.parse(stored) : []
    return Array.isArray(hashes) ? hashes : []
  } catch (error) {
    console.error('Error reading deleted wallet hashes:', error)
    return []
  }
}

/**
 * Record a wallet hash as explicitly deleted.
 * @param {string} walletHash
 */
export function addDeletedWalletHash (walletHash: string | null | undefined) {
  if (!walletHash) return
  try {
    const hashes = new Set(getDeletedWalletHashes())
    hashes.add(String(walletHash).trim())
    localStorage.setItem(DELETED_WALLET_HASHES_KEY, JSON.stringify(Array.from(hashes)))
  } catch (error) {
    console.error('Error saving deleted wallet hash:', error)
  }
}

/**
 * Check whether a wallet hash was explicitly deleted by the user.
 * @param {string} walletHash
 * @returns {boolean}
 */
export function isDeletedWalletHash (walletHash: string | null | undefined) {
  if (!walletHash) return false
  return getDeletedWalletHashes().includes(String(walletHash).trim())
}

/**
 * Drop tombstones for hashes that are present in the vault again (for example
 * after the user restored the same seed). A future vault wipe should still be
 * able to recover them.
 * @param {Set<string>} presentHashes
 */
export function pruneDeletedWalletHashes (presentHashes: Set<string> | null | undefined) {
  if (!presentHashes || presentHashes.size === 0) return
  try {
    const hashes = getDeletedWalletHashes()
    if (hashes.length === 0) return
    const remaining = hashes.filter(hash => !presentHashes.has(String(hash).trim()))
    if (remaining.length !== hashes.length) {
      localStorage.setItem(DELETED_WALLET_HASHES_KEY, JSON.stringify(remaining))
    }
  } catch (error) {
    console.error('Error pruning deleted wallet hashes:', error)
  }
}
