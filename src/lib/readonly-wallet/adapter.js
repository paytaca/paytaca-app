/**
 * ============================================================================
 * READ-ONLY WALLET - adapter
 * ============================================================================
 * Provides a thin adapter that exposes the single-sig wallet interface that
 * the rest of the app already consumes (loadWallet/cachedLoadWallet ->
 * getWalletByNetwork(wallet, 'bch')) backed by a ReadOnlyWallet. This lets
 * existing pages (history, receive, asset list, dashboard) work with read-only
 * wallets without modifying them, while never touching the private-key code
 * paths.
 */

import { getWatchtowerApiUrl } from 'src/wallet/chipnet'
import {
  UNKNOWN_MASTER_FINGERPRINT,
  toFullDerivationPath,
  READONLY_WALLET_GAP_LIMIT,
  READONLY_WALLET_MAX_SCAN_LIMIT
} from './readonly-wallet'

const projectId = {
  mainnet: process.env.WATCHTOWER_PROJECT_ID,
  chipnet: process.env.WATCHTOWER_CHIP_PROJECT_ID
}

export class ReadOnlyBchWallet {
  /**
   * @param {Object} opts
   * @param {import('./readonly-wallet').default} opts.wallet - Shared ReadOnlyWallet
   * @param {'mainnet'|'chipnet'} opts.network
   */
  constructor ({ wallet, network }) {
    this._wallet = wallet
    this.network = network
    this.isChipnet = network === 'chipnet'
    this.derivationPath = wallet.derivationPath
    this.xpub = wallet.xpub
    this.projectId = projectId[network]
    this.walletHash = wallet.walletHashFor(network)
    this.baseUrl = getWatchtowerApiUrl(this.isChipnet)
  }

  /** Read-only wallets never hold a mnemonic. */
  get mnemonic () {
    return null
  }

  get watchtower () {
    return this._wallet.watchtowerFor(this.network)
  }

  getWalletHash () {
    return this.walletHash
  }

  getXPubKey () {
    return this.xpub
  }

  getAddressSetAt (addressIndex) {
    return this._wallet.getAddressSet(addressIndex, this.network)
  }

  getNewAddressSet (addressIndex) {
    const addressSet = this._wallet.getAddressSet(addressIndex, this.network)
    return this._wallet.subscribeAddressSet(addressSet, addressIndex, this.network).then(result => {
      if (result?.success === true) {
        return { addresses: addressSet }
      }
      return null
    })
  }

  getLastAddressIndex (opts = {}) {
    return this._wallet.getLastAddressIndex(opts, this.network)
  }

  /**
   * Current in-memory address cursor state for this network. Discovery updates
   * this before callers persist it into the vault.
   * @returns {Object}
   */
  getNetworkState () {
    return this._wallet.networks?.[this.network] || {}
  }

  scanUtxos (opts = {}) {
    const queryParams = {}
    if (opts?.background) queryParams.background = true
    return this.watchtower.BCH._api.get(
      `utxo/wallet/${this.walletHash}/scan/`,
      { params: queryParams }
    )
  }

  getUtxos (opts = {}) {
    const params = {}
    let url = `utxo/wallet/${this.walletHash}/`
    if (opts?.category) {
      url += opts.category + '/'
      params.is_cashtoken = true
      params.is_cashtoken_nft = Boolean(opts?.nft)
    }
    return this._wallet.retryAfterBootstrap(() => {
      return this.watchtower.BCH._api.get(url, { params }).then(response => {
        if (!Array.isArray(response?.data?.utxos)) return Promise.reject({ response })
        return response.data.utxos
      })
    }, this.network)
  }

  scanAddresses (opts = {}) {
    const response = { success: false, error: '' }
    const startIndex = opts?.startIndex
    const count = opts?.count

    if (!Number.isSafeInteger(startIndex) || !Number.isSafeInteger(count)) {
      response.success = false
      response.error = 'Invalid scan range'
      return Promise.resolve(response)
    }

    const addressSets = []
    const endIndex = startIndex + count
    for (let addressIndex = startIndex; addressIndex < endIndex; addressIndex++) {
      const addresses = this._wallet.getAddressSet(addressIndex, this.network)
      addressSets.push({ address_index: addressIndex, addresses })
    }

    return this._wallet.subscribeAddressSets(addressSets, this.network)
      .then(result => {
        response.success = result?.success === true
        response.subscriptionResponses = result
        if (!response.success) response.error = result?.error || 'subscription_failed'
        return response
      })
      .catch(error => {
        response.success = false
        response.error = error
        return response
      })
  }

  /**
   * Discover addresses with transaction history using the read-only wallet's
   * gap-limit scan, then subscribe the discovered range.
   * @param {Object} opts
   * @param {number} [opts.gapLimit=20]
   * @param {number} [opts.batchSize=50]
   * @param {number} [opts.maxScans=500]
   * @param {number} [opts.subscribeGap=0]
   * @param {Function} [opts.onProgress]
   * @returns {Promise<Object>}
   */
  async discoverAddresses (opts = {}) {
    return this._wallet.discoverAddressRange({
      network: this.network,
      gapLimit: opts.gapLimit || READONLY_WALLET_GAP_LIMIT,
      batchSize: opts.batchSize || 50,
      maxScans: opts.maxScans || READONLY_WALLET_MAX_SCAN_LIMIT,
      subscribe: true,
      subscribeGap: opts.subscribeGap,
      onProgress: opts.onProgress
    })
  }

  getBalance (tokenId = '', txid = '', index = 0) {
    return this._wallet.getBalance({ tokenId, txid, index }, this.network)
  }

  getTransactions (opts = {}) {
    return this._wallet.getWalletTransactionHistory(opts, this.network)
  }

  getTokenDetails (tokenId) {
    return this._wallet.getTokenDetails(tokenId, this.network)
  }

  /**
   * Resolve the public key hex at a relative path (e.g. '0/0').
   */
  getPublicKey (addressPath) {
    const relativePath = String(addressPath || '').replace(/^.*\/\d+\/m\//, '')
    return this._wallet.getPubkeyAt(relativePath)
  }

  /** Returns the xpub node (public) — useful for PSBT derivation info. */
  getPublicKeyWithPath (addressPath) {
    const relativePath = String(addressPath || '')
    return {
      publicKey: this._wallet.getPubkeyAt(relativePath),
      masterFingerprint: this._wallet.masterFingerprint || UNKNOWN_MASTER_FINGERPRINT,
      path: toFullDerivationPath(relativePath, this.derivationPath),
      xpub: this.xpub
    }
  }

  _assertReadOnly () {
    throw new Error('This is a read-only wallet: signing and sending are unavailable')
  }

  getPrivateKey () {
    return this._assertReadOnly()
  }

  signMessage () {
    return this._assertReadOnly()
  }

  sendBch () {
    return this._assertReadOnly()
  }

  sendBchMultiple () {
    return this._assertReadOnly()
  }

  sendSlp () {
    return this._assertReadOnly()
  }

  _sendBch () {
    return this._assertReadOnly()
  }
}

/**
 * Build a wallet-shaped object compatible with getWalletByNetwork().
 * Read-only wallets support BCH/CashTokens only; SLP is not supported.
 * @param {import('./readonly-wallet').default} readonlyWallet
 * @returns {{ BCH: ReadOnlyBchWallet, BCH_CHIP: ReadOnlyBchWallet }}
 */
export function buildReadOnlyWallet (readonlyWallet) {
  return {
    BCH: new ReadOnlyBchWallet({ wallet: readonlyWallet, network: 'mainnet' }),
    BCH_CHIP: new ReadOnlyBchWallet({ wallet: readonlyWallet, network: 'chipnet' })
  }
}

export default buildReadOnlyWallet