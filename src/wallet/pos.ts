import { decodePrivateKeyWif, binToHex, secp256k1, utf8ToBin, sha256 } from 'bitauth-libauth-v3'
import { cbc } from '@noble/ciphers/aes.js'
import { randomBytes } from '@noble/hashes/utils.js'
import axios from 'axios'
import { SecureStoragePlugin } from 'capacitor-secure-storage-plugin'

import { Store } from 'src/store'
import { Wallet } from 'src/wallet'
import { getCurrentWalletStorageKey, getWalletStorageKey, getWalletHash } from 'src/utils/wallet-storage'
import { requestManager } from 'src/utils/request-manager'

import packageInfo from '../../package.json'

interface PosAuthWallet {
  BCH: {
    walletHash: string
    getPrivateKey (addressPath: string): Promise<string>
    getPublicKey (addressPath: string): Promise<string>
  }
}

interface PosDeviceUnlinkRequestData {
  id?: number
  force?: boolean
  nonce?: number
  signature?: string
  updated_at?: string
}

interface PosDeviceRawData {
  wallet_hash?: string
  posid?: number
  name?: string
  merchant_id?: number
  branch_id?: number
  nfc_payments_enabled?: boolean
  linked_device?: {
    link_code?: string
    name?: string
    device_model?: string
    os?: string
    is_suspended?: boolean
    unlink_request?: PosDeviceUnlinkRequestData | null
  } | null
}

interface PosQrCodeData {
  walletHash: string
  xPubKey: string
  posId: number
}

interface SalesReportData {
  month: number
  year: number
  day: number
  total: number
  currency?: string | null
  total_market_value?: number | null
  count: number
  ft_category?: string | null
}

export const backend = axios.create({
  baseURL: process.env.MAINNET_WATCHTOWER_BASE_URL as string
})

requestManager.attachTo(backend)

backend.interceptors.request.use(async (config) => {
  const wallet = Store.getters['global/getWallet']('bch')
  config.headers["X-Paytaca-App-Version"] = packageInfo.version
  config.headers['wallet-hash'] = wallet.walletHash
  if ((config as typeof config & { authorize?: unknown }).authorize) {
    const token = await authToken.get()
    config.headers.Authorization = `Token ${token}`
  }
  return config
})


const AUTH_TOKEN_STORAGE_KEY_PREFIX = 'paytacapos-admin-auth-key'

/**
 * Get wallet-specific storage key for PaytacaPOS auth token
 * @param {string} walletHash - Optional wallet hash, if not provided uses current wallet
 * @returns {string} Storage key with wallet hash
 */
function getAuthTokenStorageKey(walletHash: string | null = null) {
  if (walletHash) {
    return getWalletStorageKey(AUTH_TOKEN_STORAGE_KEY_PREFIX, walletHash)
  }
  return getCurrentWalletStorageKey(AUTH_TOKEN_STORAGE_KEY_PREFIX)
}

export const authToken = Object.freeze({
  /**
   * @param {Wallet} wallet 
   */
  async generate(wallet: PosAuthWallet) {
    wallet.BCH.getPrivateKey(`0/0`)
    const response = await backend.get(`auth/otp/main`)
    const otp = response?.data?.otp

    const privkey = await wallet.BCH.getPrivateKey(`0/0`)
    const pubkey = await wallet.BCH.getPublicKey(`0/0`)
    const signature = await signMessage(privkey, otp)

    const body = {
      wallet_hash: wallet.BCH.walletHash,
      signature: signature,
      public_key: pubkey
    }
    const loginResponse = await backend.post(`/auth/login/main`, body)
      .catch(error => {
        console.error('Login error:', error.response || error)
        throw error
      })
    // Use wallet hash from the wallet parameter for storage key
    const storageKey = getAuthTokenStorageKey(wallet.BCH.walletHash)
    await SecureStoragePlugin.set({ key: storageKey, value: loginResponse.data.token })
    return loginResponse.data.token
  },
  save(value: string, walletHash: string | null = null) {
    const key = getAuthTokenStorageKey(walletHash)
    return SecureStoragePlugin
      .set({ key, value })
      .then(success => { return success.value })
  },
  get(walletHash: string | null = null) {
    const key = getAuthTokenStorageKey(walletHash)
    return SecureStoragePlugin.get({ key })
      .then(token => {
        return token?.value
      })
      .catch(async error => {
        // Fallback: try old global key for backward compatibility with existing users
        try {
          const oldToken = await SecureStoragePlugin.get({ key: AUTH_TOKEN_STORAGE_KEY_PREFIX })
          // If found, trigger migration (async, non-blocking)
          // Get walletHash from parameter or from store
          const targetWalletHash = walletHash || getWalletHash()
          if (oldToken?.value && targetWalletHash) {
            const newKey = getAuthTokenStorageKey(targetWalletHash)
            SecureStoragePlugin.set({ key: newKey, value: oldToken.value })
              .catch(e => console.warn('Failed to migrate PaytacaPOS token:', e))
          }
          return oldToken?.value || null
        } catch (e) {
          // No token found in either location
          return null
        }
      })
  },
  delete(walletHash: string | null = null) {
    const key = getAuthTokenStorageKey(walletHash)
    return SecureStoragePlugin.remove({ key })
  },
  /**
   * Delete authentication token for a specific wallet hash
   * @param {string} walletHash - The wallet hash to delete token for
   */
  deleteForWallet(walletHash: string) {
    if (walletHash) {
      const key = getAuthTokenStorageKey(walletHash)
      return SecureStoragePlugin.remove({ key })
    }
  },
})

export async function signMessage(wif: string, message: string) {
  const messageHash = await sha256.hash(utf8ToBin(message))
  const decodedWif = decodePrivateKeyWif(wif)
  if (typeof decodedWif === 'string') throw new Error(decodedWif)
  const privateKeyBin = decodedWif.privateKey
  if (typeof privateKeyBin === 'string') throw new Error(privateKeyBin)

  const signatureBin = secp256k1.signMessageHashDER(privateKeyBin, messageHash)
  if (typeof signatureBin === 'string') throw new Error(signatureBin)
  const signature = binToHex(signatureBin)
  return signature
}


/**
 * 
 * @param {Object} data 
 * @param {String} data.wallet_hash
 * @param {Number} data.posid
 * @param {Number} [data.merchant_id]
 * @param {Number} [data.branch_id]
 * @param {Object} [data.linked_device]
 * @param {String} [data.linked_device.link_code]
 * @param {String} [data.linked_device.name]
 * @param {String} [data.linked_device.device_model]
 * @param {String} [data.linked_device.os]
 * @param {Boolean} data.linked_device.is_suspended
 * @param {Object} [data.linked_device.unlink_request]
 * @param {Number} data.linked_device.unlink_request.id
 * @param {Boolean} data.linked_device.unlink_request.force
 * @param {Number} data.linked_device.unlink_request.nonce
 * @param {String} data.linked_device.unlink_request.signature
 * @param {String} data.linked_device.unlink_request.updated_at
 */
export function parsePosDeviceData(data: PosDeviceRawData | null | undefined) {
  const response = {
    walletHash: data?.wallet_hash,
    posid: data?.posid,
    name: data?.name,
    merchantId: data?.merchant_id,
    branchId: data?.branch_id,
    linkedDevice: {
      linkCode: data?.linked_device?.link_code,
      name: data?.linked_device?.name,
      deviceModel: data?.linked_device?.device_model,
      os: data?.linked_device?.os,
      isSuspended: data?.linked_device?.is_suspended,
      unlinkRequest: {
        id: data?.linked_device?.unlink_request?.id,
        force: data?.linked_device?.unlink_request?.force,
        nonce: data?.linked_device?.unlink_request?.nonce,
        signature: data?.linked_device?.unlink_request?.signature,
        updatedAt: data?.linked_device?.unlink_request?.updated_at,
      },
    },
    isLinked(){
      return Boolean(this.linkedDevice.linkCode)
    },
    isNFCPaymentsEnabled(){
      return Boolean(data?.nfc_payments_enabled)
    },
  }

  return response
}

/**
 * 
 * @param {Number} posId 
 */
export function padPosId(posId: number, digits=4) {
  let val = String(posId)
  while(val.length < digits) {
    val = "0" + val
  }
  return val
}

/**
 * POS address indices embed the posid in the last 4 decimal digits:
 * addressIndex = <paymentIndex><posid padded to 4 digits>
 * This mirrors the address generation scheme used by the Paytaca POS app.
 */
export const POS_ADDRESS_INDEX = Object.freeze({
  MAX_UNHARDENED_ADDRESS_INDEX: 2 ** 31 - 1,
  POS_DEVICE_ID_DIGITS: 4,
  MAX_POS_DEVICE_ID_COUNT: 10 ** 4,
  MAX_PAYMENT_INDEX: Math.floor((2 ** 31 - 1) / (10 ** 4)),
  MAX_POSID_ON_MAX_PAYMENT_INDEX: (2 ** 31 - 1) % (10 ** 4),
})

/**
 * Maximum valid payment index for a given posid, keeping the
 * resulting address index within the unhardened BIP32 range
 * @param {Number} posid
 */
export function getPosMaxPaymentIndex(posid: number) {
  if (posid > POS_ADDRESS_INDEX.MAX_POSID_ON_MAX_PAYMENT_INDEX) {
    return POS_ADDRESS_INDEX.MAX_PAYMENT_INDEX - 1
  }
  return POS_ADDRESS_INDEX.MAX_PAYMENT_INDEX
}

/**
 * @param {Number} paymentIndex
 * @param {Number} posid
 * @returns {Number} address index usable for BIP32 derivation (0/<index>)
 */
export function resolvePosAddressIndex(paymentIndex: number, posid: number) {
  if (!Number.isInteger(paymentIndex) || paymentIndex < 1) {
    throw new Error(`Invalid payment index: ${paymentIndex}`)
  }
  if (!Number.isInteger(posid) || posid < 0 || posid >= POS_ADDRESS_INDEX.MAX_POS_DEVICE_ID_COUNT) {
    throw new Error(`Invalid posid: ${posid}`)
  }
  if (paymentIndex > getPosMaxPaymentIndex(posid)) {
    throw new Error(`Payment index ${paymentIndex} exceeds max for posid ${posid}`)
  }
  return Number(String(paymentIndex) + padPosId(posid, POS_ADDRESS_INDEX.POS_DEVICE_ID_DIGITS))
}

/**
 * Get the next payment index to use for a posid, rotating within the valid range
 * @param {Number} lastPaymentIndex - last used payment index (0 if none yet)
 * @param {Number} posid
 */
export function nextPosPaymentIndex(lastPaymentIndex: number | null | undefined, posid: number) {
  const maxPaymentIndex = getPosMaxPaymentIndex(posid)
  let nextIndex = (Number.isInteger(lastPaymentIndex) ? lastPaymentIndex as number : 0) + 1
  if (nextIndex > maxPaymentIndex) nextIndex = 1
  return nextIndex
}

/**
 * Fetch the last payment index with a transaction for a POS device from watchtower
 * @param {String} walletHash
 * @param {Number} posid
 * @param {Boolean} isChipnet
 * @returns {Promise<Number|null>} last payment index, null if none
 */
export async function fetchLastPosPaymentIndex(walletHash: string, posid: number, isChipnet=false): Promise<number | null> {
  const baseUrl = isChipnet ? 'https://chipnet.watchtower.cash' : 'https://watchtower.cash'
  const response = await axios.get(
    `${baseUrl}/api/last-address-index/wallet/${walletHash}/`,
    { params: { with_tx: true, posid } }
  )
  const paymentIndex = response?.data?.address?.payment_index
  return Number.isInteger(paymentIndex) ? paymentIndex : null
}

/**
 * 
 * @param {{walletHash: String, xPubKey: String, posId: Number }} data 
 * @param {{ compressed: Boolean }} opts
 * @param {Boolean} compressed
 */
export function createQrCodeData(data: PosQrCodeData | null | undefined, opts?: { compressed?: boolean } | null) {
  if (!data?.walletHash || !data?.xPubKey || !Number.isInteger(data?.posId) || data.posId < 0) return null

  if (!opts?.compressed) return JSON.stringify(data)

  // const compressedWalletHash = Buffer.from(data.walletHash, 'hex').toString('base64')
  // const xPubKeyBytes = new Buffer(base58_to_binary(data.xPubKey.substring(4)))
  // const compressedxPubKey = xPubKeyBytes.toString('base64')
  // const compressedPosId = data.posId === 0
  //   ? '0'
  //   : Buffer.from(data.posId.toString(16), 'hex').toString('base64')
  // const compressedData = [compressedWalletHash, compressedxPubKey, compressedPosId].join('|')
  const compressedData2 = [data.walletHash, data.xPubKey, data.posId].join('|')
  return compressedData2
}


/**
 * 
 * @param {String} data 
 */
export function parsePOSLabel(data: string) {
  const response = { walletHash: '', posId: -1 }
  const match = data.match(/^([0-9a-fA-F]{64})-(\d+)$/) as RegExpMatchArray
  if (match.length >= 3) {
    response.walletHash = match[1]!
    response.posId = Number(match[2])
  }
  return response
}


/**
 * @typedef {Object} SalesReportData
 * @property {Number} month
 * @property {Number} year
 * @property {Number} day
 * @property {Number} total
 * @property {String} currency
 * @property {Number} total_market_value
 * @property {Number} count
 * @property {String} ft_category
 */

/**
 * @param {SalesReportData[]} reports
 */
export function summarizeSalesReports(reports: SalesReportData[]) {
  /** @type {Map<String, Number>} */
  let tokenAmountsMap: Map<string, number> = new Map();
  let total = 0;
  let totalMarketValue: number | null = 0;
  let count = 0;
  let currency: string | null | undefined;
  let hasMissingMarketValue = false;

  for (const reportData of reports) {
    count += reportData.count;
    if (reportData.ft_category) {
      tokenAmountsMap.set(
        reportData.ft_category,
        (tokenAmountsMap.get(reportData.ft_category) || 0) + reportData.total
      );
    } else {
      total += reportData.total;
    }

    if (!reportData.currency || !reportData.total_market_value || hasMissingMarketValue) {
      hasMissingMarketValue = true;
      currency = null;
      totalMarketValue = null;
    } else {
      currency = reportData.currency;
      totalMarketValue! += reportData.total_market_value;
    }
  }

  const tokenAmounts: { category: string, amount: number }[] = [];
  for (const [ft_category, amount] of tokenAmountsMap.entries()) {
    tokenAmounts.push({ category: ft_category, amount })
  }

  total = Number(total.toFixed(8));
  totalMarketValue = Number(totalMarketValue?.toFixed?.(2));
  return { total, currency, totalMarketValue, tokenAmounts, count }
}

export const aes = {
  generateKey() {
    return {
      password: binToHex(randomBytes(16)),
      iv: binToHex(randomBytes(8)),
    }
  },
  encrypt(data: string, password: string, iv: string) {
    const CHUNK_SIZE = 15
    const bytes = Buffer.from(data)
    let encrypted = ''
    for (var i = 0; i < bytes.length; i += CHUNK_SIZE) {
      const chunk = bytes.subarray(i, i+CHUNK_SIZE)
      encrypted += binToHex(cbc(utf8ToBin(password), utf8ToBin(iv)).encrypt(chunk))
    }
    return encrypted
  },

  decrypt(encryptedData='', password: string, iv: string) {
    const CHUNK_SIZE = 32
    let decryptedData = ''
    for(var i = 0; i < encryptedData.length; i += CHUNK_SIZE) {
      const chunk = encryptedData.substring(i, i + CHUNK_SIZE)
      const decrypted = cbc(utf8ToBin(password), utf8ToBin(iv)).decrypt(Buffer.from(chunk, 'hex'))
      decryptedData += Buffer.from(decrypted).toString('utf8')
    }
    return decryptedData
  }
}
