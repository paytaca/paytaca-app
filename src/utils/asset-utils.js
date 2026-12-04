import { getWalletByNetwork } from 'src/wallet/chipnet'

const balanceFetchMap = { /** `${id}:${walletHash}`: Promise */ }

function getAssetWalletType (id) {
  return String(id).startsWith('slp/') ? 'slp' : 'bch'
}

function getCurrentWalletHash (store, walletType) {
  return store?.getters?.['global/getWallet']?.(walletType)?.walletHash || null
}

function isCurrentWallet (store, walletType, walletHash) {
  if (!walletHash || walletHash === 'unknown') return true
  const currentHash = getCurrentWalletHash(store, walletType)
  return !currentHash || currentHash === walletHash
}

export async function updateAssetBalanceOnLoad(id, wallet, store) {
  const walletType = getAssetWalletType(id)
  const walletHash = getWalletByNetwork(wallet, walletType)?.walletHash || 'unknown'
  const key = `${id}:${walletHash}`
  if (!balanceFetchMap[key]) {
    balanceFetchMap[key] = _updateAssetBalanceOnLoad(id, wallet, store, {
      walletType,
      walletHash
    }).finally(() => delete balanceFetchMap[key])
  }
  return balanceFetchMap[key]
}

async function _updateAssetBalanceOnLoad (id, wallet, store, { walletType, walletHash }) {
  const tokenId = id.split('/')[1]
  const updateAssetBalance = 'assets/updateAssetBalance'
  const commit = (data) => {
    // A wallet switch/import can happen while the previous wallet's balance
    // request is still in flight. Never let that late response overwrite the
    // newly active wallet's balance.
    if (!isCurrentWallet(store, walletType, walletHash)) return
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
