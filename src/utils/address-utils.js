import { CashAddressType, decodeCashAddress, encodeCashAddress, CashAddressNetworkPrefix} from 'bitauth-libauth-v3'

/**
 * Util function
 * @return true if address is a token address
 */
export const isTokenAddress = (address /* :string */) => {
  try {
    const decodedAddress = decodeCashAddress(address)
    if (typeof decodedAddress === 'string') return false
    return decodedAddress.type === CashAddressType.p2pkhWithTokens || decodedAddress.type === CashAddressType.p2shWithTokens
  } catch (error) {
    return false
  }
}

/**
 * Shortens address for display
 * @return bchtest:qz97d...fwe if address is bchtest:qz97djdjktl0dvawp79a73jlq7cy95stcvx8sk9fwe
 */
export const shortenAddressForDisplay = (addressObject /* :string|{address:string} */) => {
  const address = typeof addressObject === 'string' ? addressObject : addressObject?.address
  if (!address) return ''
  const startIndex = address.startsWith('bchtest:') ? 12 : 16
  return address.replace(address.slice(startIndex, address.length - 4), '...')
}

export const toP2pkhTestAddress = (p2pkhAddress /* :string */) => {
  const decodedAddress = decodeCashAddress(p2pkhAddress)
  if (typeof decodedAddress === 'string') throw new Error(decodedAddress)
  return encodeCashAddress({ prefix: CashAddressNetworkPrefix.testnet, type: CashAddressType.p2pkh, payload: decodedAddress.payload }).address
}

export const toP2pkhTestTokenAddress = (p2pkhAddress /* :string */) => {
  const decodedAddress = decodeCashAddress(p2pkhAddress)
  if (typeof decodedAddress === 'string') throw new Error(decodedAddress)
  return encodeCashAddress({ prefix: CashAddressNetworkPrefix.testnet, type: CashAddressType.p2pkhWithTokens, payload: decodedAddress.payload }).address
}

export const toP2shTestAddress = (p2shAddress /* :string */) => {
  const decodedAddress = decodeCashAddress(p2shAddress)
  if (typeof decodedAddress === 'string') throw new Error(decodedAddress)
  return encodeCashAddress({ prefix: CashAddressNetworkPrefix.testnet, type: CashAddressType.p2sh, payload: decodedAddress.payload }).address
}

export const toP2shTestTokenAddress = (p2shAddress /* :string */) => {
  const decodedAddress = decodeCashAddress(p2shAddress)
  if (typeof decodedAddress === 'string') throw new Error(decodedAddress)
  return encodeCashAddress({ prefix: CashAddressNetworkPrefix.testnet, type: CashAddressType.p2shWithTokens, payload: decodedAddress.payload }).address
}
