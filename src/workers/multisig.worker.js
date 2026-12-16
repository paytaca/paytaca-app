import { CashAddressNetworkPrefix } from "bitauth-libauth-v3"
import axios from 'axios'
import { getDepositAddress, getChangeAddress } from "../lib/multisig/wallet-address"

const DEFAULT_TIMEOUT = 30000
const MINIMUM_NUMBER_OF_ADDRESSES = 200
const DEFAULT_GAP_LIMIT = 20

/**
 * Address discovery worker - discovers used addresses via watchtower
 * 
 * Note: No runtime validation - this is an internal API called by trusted code (store action).
 * Validation at boundaries, not internally - prevents code smell. See JSDoc for contract.
 * @param {Object} data
 * @param {string} data.id - Wallet hash
 * @param {Object} data.multisigWallet - Wallet object with signers and networks
 * @param {Object} data.options - Discovery options
 * @param {string} data.options.watchtowerBaseUrl - Watchtower API URL (required)
 * @param {number} [data.options.gapLimit=20] - Gap limit (> 0)
 * @param {number} [data.options.minimumNumberOfAddresses=200] - Min addresses to check (>= 0)
 * @param {string} [data.options.network='mainnet'] - 'mainnet' | 'testnet'
 * @param {boolean} [data.options.fullScan=false] - Start from index 0
 * @param {boolean} [data.options.applyRateLimit=true] - Apply 500ms delay between requests
 */
async function startAddressDiscovery(data) {
  const {
    id,
    multisigWallet,
    options,
  } = data

  let depositAddrGapLimit = Number(options.gapLimit || DEFAULT_GAP_LIMIT) 
  let changeAddrGapLimit = Number(options.gapLimit || DEFAULT_GAP_LIMIT)
  let lastUsedDepositAddressIndex = multisigWallet.networks[options.network]?.di ?? -1
  let lastUsedChangeAddressIndex = multisigWallet.networks[options.network]?.ci ?? -1
  const depositAddrNextIndex = lastUsedDepositAddressIndex + 1
  const changeAddrNextIndex = lastUsedChangeAddressIndex + 1

  const applyRateLimit = options.applyRateLimit ?? true
  let minimumNumberOfAddresses = options.minimumNumberOfAddresses || MINIMUM_NUMBER_OF_ADDRESSES
  let nextIndex = options.fullScan ? 0: Math.min(depositAddrNextIndex, changeAddrNextIndex)

  while (depositAddrGapLimit > 0 || changeAddrGapLimit > 0 || minimumNumberOfAddresses > 0) {
    const addressSets = []
    let nextDepositAddr = ''
    let nextChangeAddr = ''
    try {
      for (let i = 0; i < options.gapLimit; i++) {

        const addressSet = {
          address_index: nextIndex
        }
  
        const addressPrefix = options.network === 'mainnet' ? CashAddressNetworkPrefix.mainnet : CashAddressNetworkPrefix.testnet
        
        nextDepositAddr = getDepositAddress({ 
          multisigWallet, 
          addressIndex: nextIndex, 
          prefix: addressPrefix
        })
        addressSet.receiving = nextDepositAddr

        nextChangeAddr = getChangeAddress({ 
          multisigWallet, 
          addressIndex: nextIndex, 
          prefix: addressPrefix
        })
        addressSet.change = nextChangeAddr
        addressSets.push(addressSet)
        nextIndex++
      }

      const response = await axios.post(`${options.watchtowerBaseUrl}/api/wallet/address-discover/`, {
        wallet_hash: multisigWallet.walletHash,
        address_sets: addressSets
      }, { timeout: DEFAULT_TIMEOUT })

      const results = response.data?.results
      if (!Array.isArray(results) || results.length !== addressSets.length) {
        throw new Error('Address discovery returned an incomplete response')
      }
      results.sort((a, b) => b.address_index - a.address_index)

      const requireHistory = (result, chain) => {
        const value = result?.[chain]?.has_history
        if (typeof value !== 'boolean') {
          throw new Error(`Address discovery returned no ${chain} history for index ${result?.address_index}`)
        }
        return value
      }

      let newLastUsedDepositIndex = -1
      let newLastUsedChangeIndex = -1
      let depositUnusedCount = 0
      let changeUnusedCount = 0
      let reportProgress = false
      for (const result of results) {
        const hasDepositHistory = requireHistory(result, 'receiving')
        const hasChangeHistory = requireHistory(result, 'change')
        reportProgress = hasDepositHistory || hasChangeHistory
        if (hasDepositHistory) {
          if (result.address_index > newLastUsedDepositIndex) {
            newLastUsedDepositIndex = result.address_index
          }
          depositUnusedCount = 0
        } else {
          depositUnusedCount++
        }

        if (hasChangeHistory) {
          if (result.address_index > newLastUsedChangeIndex) {
            newLastUsedChangeIndex = result.address_index
          }
          changeUnusedCount = 0
        } else {
          changeUnusedCount++
        }
      }

      if (newLastUsedDepositIndex > lastUsedDepositAddressIndex) {
        lastUsedDepositAddressIndex = newLastUsedDepositIndex
      }
      if (newLastUsedChangeIndex > lastUsedChangeAddressIndex) {
        lastUsedChangeAddressIndex = newLastUsedChangeIndex
      }

      depositAddrGapLimit = Math.max(0, options.gapLimit - depositUnusedCount)
      changeAddrGapLimit = Math.max(0, options.gapLimit - changeUnusedCount)

      if (reportProgress) {
        // Exhaust min number of address even if gaplimit is reached
        self.postMessage({
          id,
          success: true,
          final: depositAddrGapLimit === 0 && changeAddrGapLimit === 0 && minimumNumberOfAddresses === 0,
          lastUsedDepositAddressIndex,
          lastUsedChangeAddressIndex
        })
      }
      
      minimumNumberOfAddresses -= options.gapLimit
    } catch (error) {
      self.postMessage({
        id,
        success: false,
        final: depositAddrGapLimit === 0 && changeAddrGapLimit === 0 && minimumNumberOfAddresses === 0,
        lastUsedDepositAddressIndex,
        lastUsedChangeAddressIndex
      })
      return
    }
    
    if (applyRateLimit) {
      await new Promise((resolve) => setTimeout(() => { resolve() }, 500))
    }
  }
  
  self.postMessage({
    id,
    success: true,
    final: depositAddrGapLimit === 0 && changeAddrGapLimit === 0 && minimumNumberOfAddresses === 0,
    lastUsedDepositAddressIndex,
    lastUsedChangeAddressIndex
  })
}



self.onmessage = async (event) => {
  const { type, data } = event.data
  if (!data.multisigWallet?.walletHash) {
    return self.postMessage({ error: 'Multisig Wallet Hash Required', success: false })
  }
  try {
    if (type === 'START_ADDRESS_DISCOVERY') {
      await startAddressDiscovery(data)
    }
  } catch (error) {
    self.postMessage({ error: error.message, success: false })
  }
}

self.onerror = (error) => {
  self.postMessage({ error: error.message, success: false })
}
