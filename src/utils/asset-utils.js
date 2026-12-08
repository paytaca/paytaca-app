import { getWalletByNetwork } from 'src/wallet/chipnet'

const balanceFetchMap = { /** `${id}:${walletHash}:${network}`: Promise */ }

function getAssetWalletType (id) {
  // BCH and CashToken balances are both scoped to the BCH wallet; SLP has its
  // own wallet hash.
  return String(id).startsWith('slp/') ? 'slp' : 'bch'
}

function getCurrentWalletHash (store, walletType) {
  return store?.getters?.['global/getWallet']?.(walletType)?.walletHash || null
}

export function isCurrentWallet (store, walletType, walletHash, network) {
  if (Boolean(store?.getters?.['global/isChipnet']) !== (network === 'chipnet')) {
    return false
  }
  // A response that cannot be scoped to a concrete wallet must not be applied.
  // Unknown hashes only occur while the wallet snapshot is incomplete.
  if (!walletHash || walletHash === 'unknown') return false
  const currentHash = getCurrentWalletHash(store, walletType)
  // Fail closed once a wallet hash was captured: a missing current hash means
  // the store is between wallet states, so a late response must not be applied.
  return Boolean(currentHash) && currentHash === walletHash
}

export async function updateAssetBalanceOnLoad(id, wallet, store) {
  const walletType = getAssetWalletType(id)
  const networkWallet = getWalletByNetwork(wallet, walletType)
  const walletHash = networkWallet?.walletHash || 'unknown'
  const network = networkWallet?.isChipnet ? 'chipnet' : 'mainnet'
  const key = `${id}:${walletHash}:${network}`
  if (!balanceFetchMap[key]) {
    balanceFetchMap[key] = _updateAssetBalanceOnLoad(id, wallet, store, {
      walletType,
      walletHash,
      network
    }).finally(() => delete balanceFetchMap[key])
  }
  return balanceFetchMap[key]
}

async function _updateAssetBalanceOnLoad (id, wallet, store, { walletType, walletHash, network }) {
  const tokenId = id.split('/')[1]
  const updateAssetBalance = 'assets/updateAssetBalance'
  const commit = (data) => {
    // A wallet/network switch can happen while the previous balance request is
    // still in flight. Never let that late response overwrite the newly active
    // wallet's balance.
    if (!isCurrentWallet(store, walletType, walletHash, network)) return
    store.commit(updateAssetBalance, data)
  }

  if (id.indexOf('slp/') > -1) {
    return getWalletByNetwork(wallet, 'slp').getBalance(tokenId).then(function (response) {
      commit({ id, balance: response.balance })
    })
  } else if (id.indexOf('ct/') > -1) {
    return getWalletByNetwork(wallet, 'bch').getBalance(tokenId).then(response => {
      commit({ id, balance: response.balance })
    })
  } else {
    return getWalletByNetwork(wallet, 'bch').getBalance().then(function (response) {
      commit({
        id,
        balance: response.balance,
        spendable: response.spendable,
        yield: response.yield
      })
    })
  }
}
