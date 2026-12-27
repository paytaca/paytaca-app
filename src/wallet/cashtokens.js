import axios from "axios"
import { getBlockChainNetwork } from './chipnet'
import { setupCache } from 'src/utils/axios-cache'

const BCMR_BACKEND_CHIP = setupCache(axios.create({
  baseURL: 'https://bcmr-chipnet.paytaca.com/api',
}))
const BCMR_BACKEND_MAIN = setupCache(axios.create({
  baseURL: 'https://bcmr.paytaca.com/api',
}))

export function getBcmrBackend() {
  const network = getBlockChainNetwork()
  if (network === 'chipnet') {
    return BCMR_BACKEND_CHIP
  } else {
    return BCMR_BACKEND_MAIN
  }
}


export async function fetchFungibleDecimals(assetId) {
  if (!/^ct\/[a-f0-9]{64}$/.test(assetId)) return null
  const category = assetId.slice(3)
  const { data } = await getBcmrBackend().get('tokens/' + category + '/', { timeout: 5000 })
  if (data?.token?.category !== category) return null
  const decimals = data.token.decimals === undefined ? 0 : data.token.decimals
  return Number.isInteger(decimals) && decimals >= 0 && decimals <= 18 ? decimals : null
}

export const IPFS_DOMAINS = [
  'https://ipfs.paytaca.com/ipfs/',
  'https://nftstorage.link/ipfs/',
  'https://cloudflare-ipfs.com/ipfs/',
]

const BASE64URL_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'
const BASE32_ALPHABET = 'abcdefghijklmnopqrstuvwxyz234567'

function decodeBase64Url (value) {
  const bytes = []
  let buffer = 0
  let bits = 0
  for (const char of value) {
    const index = BASE64URL_ALPHABET.indexOf(char)
    if (index === -1) return null
    buffer = ((buffer << 6) | index) & 0xffff
    bits += 6
    if (bits >= 8) {
      bits -= 8
      bytes.push((buffer >> bits) & 0xff)
    }
  }
  return bytes
}

function encodeBase32 (bytes) {
  let output = ''
  let buffer = 0
  let bits = 0
  for (const byte of bytes) {
    buffer = ((buffer << 8) | byte) & 0xffff
    bits += 8
    while (bits >= 5) {
      bits -= 5
      output += BASE32_ALPHABET[(buffer >> bits) & 31]
    }
  }
  if (bits > 0) output += BASE32_ALPHABET[(buffer << (5 - bits)) & 31]
  return output
}

export function normalizeIpfsCid (cid) {
  if (typeof cid !== 'string' || !cid.startsWith('u') || cid.length < 2) return cid
  const bytes = decodeBase64Url(cid.slice(1))
  if (!bytes || bytes.length < 2 || bytes[0] !== 1) return cid
  return 'b' + encodeBase32(bytes)
}

function normalizeIpfsGatewayUrl (url) {
  try {
    const parsed = new URL(url)
    const endpoint = parsed.origin + parsed.pathname
    if (!IPFS_DOMAINS.some(domain => endpoint.startsWith(domain))) return url
    const parts = parsed.pathname.split('/')
    const index = parts.indexOf('ipfs')
    if (index === -1 || !parts[index + 1]) return url
    const normalized = normalizeIpfsCid(parts[index + 1])
    if (normalized === parts[index + 1]) return url
    parts[index + 1] = normalized
    parsed.pathname = parts.join('/')
    return parsed.href
  } catch {
    return url
  }
}

export function convertIpfsUrl(url='', baseURL='https://ipfs.paytaca.com/ipfs/') {
  if (typeof url !== 'string') return url
  if (url.startsWith('ipfs://')) {
    const rest = url.slice('ipfs://'.length)
    const slashIndex = rest.indexOf('/')
    const cid = slashIndex === -1 ? rest : rest.slice(0, slashIndex)
    const suffix = slashIndex === -1 ? '' : rest.slice(slashIndex)
    return baseURL + normalizeIpfsCid(cid) + suffix
  }
  return normalizeIpfsGatewayUrl(url)
}

export function getTokenCategory (assetId) {
  const match = typeof assetId === 'string' ? assetId.match(/^ct\/([a-fA-F0-9]{64})$/) : null
  return match ? match[1].toLowerCase() : ''
}

export function getTokenIconUrl (token, fallback = '') {
  if (!token || typeof token !== 'object') return fallback
  const logo = token.logo
  if (typeof logo === 'string' && logo && !/^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(logo)) return logo
  return getTokenImage(logo, getTokenCategory(token.id)) || fallback
}

export function getTokenImage(url, category) {
  const mirror = marketTokenIcon(category)
  if (typeof url !== 'string' || !url) return mirror
  try {
    const image = new URL(convertIpfsUrl(url))
    if (image.protocol !== 'https:' || image.username || image.password) return mirror
    if (image.origin === 'https://ipfs.paytaca.com' && image.pathname.startsWith('/ipfs/')) {
      if (process.env.PINATA_GATEWAY_TOKEN && !image.searchParams.has('pinataGatewayToken')) {
        image.searchParams.set('pinataGatewayToken', process.env.PINATA_GATEWAY_TOKEN)
      }
      return image.href
    }
    return mirror || image.href
  } catch {
    return mirror
  }
}

export function marketTokenIcon(category, network = getBlockChainNetwork()) {
  if (typeof category !== 'string' || !/^[a-f0-9]{64}$/.test(category) || network === 'chipnet') return ''
  return 'https://meta.riften.net/icon/' + category
}

export function retryMarketTokenIcon(event, category) {
  const image = event.currentTarget
  const fallback = marketTokenIcon(category)
  if (fallback && image.src !== fallback) image.src = fallback
  else image.style.display = 'none'
}

export class CashNonFungibleToken {
  static parse(...args) {
    return new CashNonFungibleToken(...args)    
  }

  constructor (data) {
    this.$state = {
      metadataInitialized: false,
      fetchingMetadata: false,
    }
    this.updateData(data)
    this.ipfsBaseUrl = IPFS_DOMAINS[0]
  }

  toIpfsUrl(url) {
    return convertIpfsUrl(url, this.ipfsBaseUrl)
  }

  changeIpfsBaseUrl() {
    const index = IPFS_DOMAINS.indexOf(this.ipfsBaseUrl)
    const newIndex = (index + 1) % IPFS_DOMAINS.length
    this.ipfsBaseUrl = IPFS_DOMAINS[newIndex]
    return this.ipfsBaseUrl
  }

  get imageUrl() {
    // For groups: use metadata.uris.icon or metadata.uris.image
    if (this.metadata?.uris?.icon) {
      return this.toIpfsUrl(this.metadata.uris.icon)
    }
    if (this.metadata?.uris?.image) {
      return this.toIpfsUrl(this.metadata.uris.image)
    }
    // For items: use type_metadata.uris.icon or type_metadata.uris.image
    if (this.metadata?.type_metadata?.uris?.icon) {
      return this.toIpfsUrl(this.metadata.type_metadata.uris.icon)
    }
    if (this.metadata?.type_metadata?.uris?.image) {
      return this.toIpfsUrl(this.metadata.type_metadata.uris.image)
    }
    return null
  }

  get parsedGroupMetadata() {
    return {
      name: this.metadata?.name,
      description: this.metadata?.description,
      symbol: this.metadata?.symbol,
      imageUrl: this.imageUrl
    }
  }

  get parsedNftMetadata() {
    let data = this.metadata
    if (data) {
      if (data.type_metadata) {
        data = this.metadata?.type_metadata
        return {
          name: data?.name || this?.parsedGroupMetadata?.name,
          description: data?.description || this?.parsedGroupMetadata?.name,
          imageUrl: this.imageUrl,
          imageUrlFull: this.toIpfsUrl(data?.uris?.image),
          attributes: data?.extensions?.attributes
        }
      } else {
        return {
          name: data?.name || this?.parsedGroupMetadata?.name,
          description: data?.description || this?.parsedGroupMetadata?.name,
          imageUrl: this.imageUrl,
        }
      }
    }
    return undefined
  }

  get parsedMetadata() {
    if (!this.$state.metadataInitialized && !this.metadata) return

    // For new API structure, metadata might be directly available
    // Groups have full metadata, items have type_metadata
    const nftMeta = this.parsedNftMetadata
    const groupMeta = this.parsedGroupMetadata
    
    return {
      name: nftMeta?.name || groupMeta?.name,
      description: nftMeta?.description || groupMeta?.description,
      symbol: groupMeta?.symbol,
      imageUrl: nftMeta?.imageUrl || groupMeta?.imageUrl || this.imageUrl || this.metadata?.uris?.icon,
      imageUrlFull: nftMeta?.imageUrlFull || groupMeta?.imageUrl || this.imageUrl || this.metadata?.uris?.image || this.metadata?.uris?.icon,
      attributes: nftMeta?.attributes,
    }
  }

  get rawMetadata() {
    return this?.metadata || this?.info
  }

  get extensions() {
    return this.info?.nftDetails?.extensions || this.metadata?.types?.[this.commitment]?.extensions
  }

  /**
   * @param {Object} data 
   * @param {Number} data.id 
   * @param {String} data.commitment 
   * @param {'mutable' | 'minting' | 'none' | ''} data.capability
   * @param {String} data.current_txid
   * @param {String} data.current_index
   * @param {Object} data.metadata - Pre-populated metadata from API (new endpoints)
   */
  updateData(data) {
    this.id = data?.id
    this.category = data?.category
    this.commitment = data?.commitment
    this.capability = data?.capability
    this.currentTxid = data?.currentTxid || data?.current_txid
    this.currentIndex = data?.currentIndex || data?.current_index
    
    // Handle new API structure where metadata is pre-populated
    if (data?.metadata && Object.keys(data.metadata).length > 0) {
      this.metadata = data.metadata
      this.$state.metadataInitialized = true
      this.$state.fetchingMetadata = false
    }
  }

  async fetchMetadata() {
    // Skip if metadata is already initialized (from new API endpoints)
    if (this.$state.metadataInitialized && this.metadata) {
      return Promise.resolve({ data: this.metadata })
    }
    
    let url = `tokens/${this.category}/`
    if (this.commitment) url += `${this.commitment}/`
    this.$state.fetchingMetadata = true
    return getBcmrBackend().get(url)
      .then(response => {
        this.metadata = response?.data
        return response
      })
      .finally(() => {
        this.$state.fetchingMetadata = false
        this.$state.metadataInitialized = true
      })
  }

  async refreshMetadata() {
    let url = `tokens/${this.category}/`
    if (this.commitment) url += `${this.commitment}/`
    this.$state.fetchingMetadata = true
    try {
      const response = await getBcmrBackend().get(url)
      if (response?.data) {
        this.metadata = response.data
        this.$state.metadataInitialized = true
      }
    } finally {
      this.$state.fetchingMetadata = false
    }
  }
}
