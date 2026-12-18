import { sha256 as sha256Hash } from '@noble/hashes/sha2.js'
import { bytesToHex } from '@noble/hashes/utils.js'
import { ctr } from '@noble/ciphers/aes.js'
import {
  binToBase58,
  CashAddressType,
  decodeBase58Address,
  decodeCashAddress,
  encodeCashAddress,
  ripemd160,
  binToHex,
  hexToBin,
  cashAddressToLockingBytecode,
  lockingBytecodeToBase58Address,
  encodeBase58Address,
  hashTransaction,
  decodePrivateKeyWif,
  secp256k1,
  type CashAddressNetworkPrefix,
} from "bitauth-libauth-v3"
import type { AxiosInstance } from 'axios'

interface DexBroadcastWallet {
  watchtower: { BCH: { _api: AxiosInstance } }
}

interface BroadcastError {
  message?: string
  response?: { status: number, data?: { error?: string, result?: string } }
}

type Base58EncodableType = Parameters<typeof encodeBase58Address>[0]
type NetworkPrefix = `${CashAddressNetworkPrefix}`

export function sha256(data: string | Uint8Array = '', encoding: BufferEncoding = 'utf8') {
  return bytesToHex(sha256Hash(Buffer.from(data as string, encoding)))
}

export function aes256Decrypt(key: string, encrypted: string) {
  if (typeof key !== 'string' || !key) {
    throw new TypeError('Provided "key" must be a non-empty string')
  }
  if (typeof encrypted !== 'string' || !encrypted) {
    throw new TypeError('Provided "encrypted" must be a non-empty string')
  }
  const input = Buffer.from(encrypted, 'base64')
  if (input.length < 17) {
    throw new TypeError('Provided "encrypted" must decrypt to a non-empty string or buffer')
  }
  const aesKey = sha256Hash(Buffer.from(key, 'utf8'))
  const plaintext = ctr(aesKey, input.subarray(0, 16)).decrypt(input.subarray(16))
  return Buffer.from(plaintext).toString('utf8')
}

/**
 * @param {String} transaction 
 */
export function getTxid(transaction: string) {
  return hashTransaction(hexToBin(transaction))
}

export async function broadcastDexTransaction(bchWallet: DexBroadcastWallet, txHex: string) {
  const txid = getTxid(txHex)
  const unknown = () => new Error(`Broadcast status unknown. Check transaction ${txid} before retrying.`)
  const api = bchWallet.watchtower.BCH._api
  const alreadyKnown = (message: unknown) => /\btxn-already-in-mempool\b/i.test(String(message))
  async function confirmKnownTransaction() {
    const status = await api.get('transactions/' + txid + '/', { timeout: 10000 }).catch(() => null)
    if (status?.data?.valid !== true || status.data.details?.txid !== txid) throw unknown()
    return { data: { success: true, txid } }
  }
  let response
  try {
    response = await api.post('broadcast/', { transaction: txHex }, { timeout: 120000 })
  } catch (caught) {
    const error = caught as BroadcastError
    const message = error.response?.data?.error || error.response?.data?.result || error.message
    if (alreadyKnown(message)) return confirmKnownTransaction()
    if (!error.response || error.response.status >= 500) throw unknown()
    throw new Error(message)
  }
  const data = response?.data
  if (data?.success === false || data?.error) {
    const message = data.error || data.result || 'Transaction rejected'
    if (alreadyKnown(message)) return confirmKnownTransaction()
    throw new Error(message)
  }
  if ((data?.txid ?? data?.result) !== txid) throw unknown()
  return { ...response, data: { ...data, success: true, txid } }
}

export function wifToPubkey(wif: string) {
  const privkey = decodePrivateKeyWif(wif)
  if (typeof privkey === 'string') throw new Error(privkey)
  const compressed = secp256k1.derivePublicKeyCompressed(privkey.privateKey)
  if (typeof compressed !== 'string') return binToHex(compressed)
  const uncompressed = secp256k1.derivePublicKeyUncompressed(privkey.privateKey)
  if (typeof uncompressed !== 'string') return binToHex(uncompressed)
  return uncompressed
}


export function pubkeyToPkHash(pubkey='') {
  return binToHex(ripemd160.hash(hexToBin(sha256(pubkey, 'hex'))))
}


export function toLegacyAddress(address='') {
  const lockingBytecode = cashAddressToLockingBytecode(address) 
  if (typeof lockingBytecode === 'string') throw lockingBytecode

  const legacyAddress = lockingBytecodeToBase58Address(lockingBytecode.bytecode)
  if (typeof legacyAddress !== 'string') {
    return encodeBase58Address(legacyAddress.type as unknown as Base58EncodableType, legacyAddress.payload)
  }
  return legacyAddress
}

export function addressToPkHash(address='') {
  const decodedAddress = decodeCashAddress(address)
  if (typeof decodedAddress === 'string') throw new Error(decodedAddress)
  if (decodedAddress.type !== CashAddressType.p2pkh && decodedAddress.type !== CashAddressType.p2pkhWithTokens) {
    throw new Error(`Expected a P2PKH address, got a ${decodedAddress.type} address`)
  }
  return binToHex(decodedAddress.payload)
}

/**
 * The 20-byte hash in a P2PKH or P2SH20 address, without checking which one it is.
 * Only for recompiling escrow contracts that already exist, which must reproduce
 * the original address; new contracts must use addressToPkHash.
 */
export function addressPayloadHash(address='') {
  const legacyAddress = toLegacyAddress(address)

  // Decode the Base58Check-encoded legacy address
  const decodedLegacyAddress = decodeBase58Address(legacyAddress)
  if (typeof decodedLegacyAddress === 'string') throw decodedLegacyAddress

  return binToHex(decodedLegacyAddress.payload);
}

export function pkHashToLegacyAddress(pkhash='') {
  const pkHashBin = Buffer.from(pkhash, 'hex')
  const versionByte = Buffer.from([0x00]); // Version byte for legacy addresses

  // Step 2: Prepend version byte
  const data = Buffer.concat([versionByte, pkHashBin]);

  // Step 3: Append checksum
  const hash1 = sha256(data)
  const hash = sha256(hash1, 'hex')
  const checksum = Buffer.from(hash, 'hex').slice(0, 4);
  const dataWithChecksum = Buffer.concat([data, checksum]);

  // Step 5: Base58 encode the data with checksum
  const legacyAddress = binToBase58(dataWithChecksum);

  return legacyAddress;
}

export function pubkeyToAddress(pubkey: string, chipnet=false) {
  const pkhash = pubkeyToPkHash(pubkey)
  return pkhashToCashAddress(pkhash, chipnet)
}

export function pkhashToCashAddress(pkhash: string, chipnet=false) {
  const legacyAddress = pkHashToLegacyAddress(pkhash)
  const decodedLegacyAddress = decodeBase58Address(legacyAddress)
  if (typeof decodedLegacyAddress === 'string') throw new Error(decodedLegacyAddress)
  const prefix = chipnet ? 'bchtest' : 'bitcoincash'
  return encodeCashAddress({ prefix, type: 'p2pkh', payload: decodedLegacyAddress.payload }).address
}

export function toTokenAddress(address ='') {
  const decodedAddress = decodeCashAddress(address)
  if (typeof decodedAddress == 'string') throw decodedAddress
  const addrType = decodedAddress.type
  const payload = decodedAddress.payload
  switch(addrType) {
    case (CashAddressType.p2pkhWithTokens):
    case (CashAddressType.p2shWithTokens):
      return address
    case (CashAddressType.p2pkh):
      return encodeCashAddress({ prefix: decodedAddress.prefix as NetworkPrefix, type: CashAddressType.p2pkhWithTokens, payload }).address
    case (CashAddressType.p2sh):
      return encodeCashAddress({ prefix: decodedAddress.prefix as NetworkPrefix, type: CashAddressType.p2shWithTokens, payload }).address
    default:
      throw new Error(`Unsupported CashAddress type: ${addrType}`)
  }
}

export function toNetworkAddress(address = '', chipnet = false) {
  const decodedAddress = decodeCashAddress(address)
  if (typeof decodedAddress == 'string') throw decodedAddress
  const prefix = chipnet ? 'bchtest' : 'bitcoincash'
  return encodeCashAddress({ prefix, type: decodedAddress.type, payload: decodedAddress.payload }).address
}
