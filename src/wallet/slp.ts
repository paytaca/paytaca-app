import Watchtower from 'watchtower-cash-js'
import { hdNodeFromSeed, deriveHdNode, hdNodeToWif, hdNodeToSlpAddress, hdNodeToXPub, toSlpAddress } from 'src/utils/bch-keys'
import { mnemonicToSeed } from 'bip39'
import type { HdPrivateNodeValid } from 'bitauth-libauth-v3'
import type { WatchtowerClient } from 'src/types/watchtower'
const sha256: typeof import('js-sha256').sha256 = require('js-sha256')
import axios from 'axios'
import { getWatchtowerApiUrl, convertCashAddress } from './chipnet'
import { discoverWalletAddresses } from './address-discovery'
import { withTimeout } from 'src/utils/async-utils'

/** See BchWallet#getNewAddressSet — watchtower's subscribe has no timeout. */
const SUBSCRIBE_TIMEOUT_MS = 20000

interface SlpSendData {
  sender: { walletHash: string, mnemonic: string, derivationPath: string }
  recipients?: { address: string }[]
  tokenId?: string
  childTokenId?: string
  recipient?: string
  feeFunder: { walletHash: string, mnemonic: string, derivationPath: string }
  changeAddresses: { bch: string, slp: string }
  broadcast: boolean
}

export class SlpWallet {
  declare isChipnet: boolean
  declare mnemonic: string
  declare derivationPath: string
  declare watchtower: WatchtowerClient
  declare projectId: string | undefined
  declare walletHash: string
  declare baseUrl: string
  declare _masterHDNodeCache?: HdPrivateNodeValid | null
  declare _masterHDNodeExpiry?: number

  constructor (projectId: string | undefined, mnemonic: string, path: string, isChipnet = false) {
    this.isChipnet = isChipnet
    this.mnemonic = mnemonic
    this.derivationPath = path
    this.watchtower = new Watchtower(isChipnet)
    this.projectId = projectId
    this.walletHash = this.getWalletHash()
    this.baseUrl = getWatchtowerApiUrl(isChipnet)
  }

  getWalletHash () {
    const mnemonicHash = sha256(this.mnemonic)
    const derivationPath = sha256(this.derivationPath)
    const walletHash = sha256(mnemonicHash + derivationPath)
    return walletHash
  }

  async _getMasterHDNode () {
    if (this._masterHDNodeCache && this._masterHDNodeExpiry! > Date.now()) {
      return this._masterHDNodeCache
    }
    this._masterHDNodeCache = null
    const seedBuffer = await mnemonicToSeed(this.mnemonic)
    this._masterHDNodeCache = hdNodeFromSeed(seedBuffer)
    this._masterHDNodeExpiry = Date.now() + 3600000
    return this._masterHDNodeCache
  }

  clearMasterHDNodeCache () {
    this._masterHDNodeCache = null
    this._masterHDNodeExpiry = 0
  }

  async getXPubKey () {
    const seedBuffer = await mnemonicToSeed(this.mnemonic)
    const masterHDNode = hdNodeFromSeed(seedBuffer)
    const childNode = deriveHdNode(masterHDNode, this.derivationPath)
    return hdNodeToXPub(childNode)
  }

  /**
   *
   * @param {Object} opts
   * @param {Boolean} opts.with_tx
   * @param {Boolean} opts.exclude_pos
   * @param {Number} opts.posid
   */
   async getLastAddressIndex(opts?: { with_tx?: boolean, exclude_pos?: boolean, posid?: number }): Promise<number | undefined> {
    const _params = {
      with_tx: opts?.with_tx || false,
      exclude_pos: opts?.exclude_pos || false,
      posid: opts?.posid || undefined,
    }
    const apiResponse = await this.watchtower.BCH._api.get(
      `last-address-index/wallet/${this.getWalletHash()}/`,
      { params: _params },
    )
    if (Number.isInteger(apiResponse?.data?.address?.address_index)) {
      return apiResponse.data.address.address_index
    }
  }

  async getAddressSetAt(index: number) {
    const masterHDNode = await this._getMasterHDNode()
    const childNode = deriveHdNode(masterHDNode, this.derivationPath)
    const receivingAddressNode = deriveHdNode(childNode, '0/' + index)
    const changeAddressNode = deriveHdNode(childNode, '1/' + index)
    const addresses = {
      receiving: hdNodeToSlpAddress(receivingAddressNode),
      change: hdNodeToSlpAddress(changeAddressNode)
    }

    if (this.isChipnet) {
      const encodedReceivingAddress = convertCashAddress(addresses.receiving, this.isChipnet, false)
      const encodedChangeAddress = convertCashAddress(addresses.change, this.isChipnet, false)

      addresses.receiving = toSlpAddress(encodedReceivingAddress)
      addresses.change = toSlpAddress(encodedChangeAddress)
    }

    return addresses
  }

  async getNewAddressSet (index: number) {
    const addresses = await this.getAddressSetAt(index)
    const data = {
      addresses,
      projectId: this.projectId,
      walletHash: this.walletHash,
      addressIndex: index
    }
    const result = await withTimeout(
      this.watchtower.subscribe(data),
      SUBSCRIBE_TIMEOUT_MS,
      'Address subscription timed out'
    ).catch(error => ({ success: false, error: error?.message || 'subscribe_failed' }))
    if (result?.success) {
      return addresses
    } else {
      return null
    }
  }

  /**
   * @param {Object} opts
   * @param {Boolean} opts.background
   */
   async scanUtxos(opts?: { background?: boolean }) {
    const queryParams: { background?: boolean } = {}
    if (opts?.background) queryParams.background = true

    return this.watchtower.BCH._api.get(
      `utxo/wallet/${this.walletHash}/scan/`,
      { params: queryParams },
    )
  }

  /**
   *
   * @param {Object} opts
   * @param {Number} opts.startIndex
   * @param {Number} opts.count
   */
   async scanAddresses(opts: { startIndex: number, count: number }) {
    const response: { success: boolean, error: unknown, subscriptionResponses?: unknown } = { success: false, error: '' }
    if(!Number.isSafeInteger(opts?.startIndex)) {
      response.success = false
      response.error = 'Invalid start index'
      return response
    }

    if(!Number.isSafeInteger(opts?.count)) {
      response.success = false
      response.error = 'Invalid count'
      return response
    }

    const startIndex = opts.startIndex
    const endIndex = opts.startIndex + opts.count
    const addressSets = []
    for (var addressIndex = startIndex; addressIndex < endIndex; addressIndex++) {
      const addresses = await this.getAddressSetAt(addressIndex)
      addressSets.push({ address_index: addressIndex, addresses: addresses })
    }

    const data = {
      address_sets: addressSets,
      wallet_hash: this.walletHash,
      project_id: this.projectId,
    }

    try {
      const apiResponse = await this.watchtower.BCH._api.post('wallet/address-scan/', data)
      response.success = true
      response.subscriptionResponses = apiResponse.data
    } catch(error) {
      response.success = false
      response.error = error
    }
    return response
  }

  /**
   * Discovers SLP addresses with transaction history using BIP44 gap-limit scanning.
   * Shares the gap-limit discovery logic used by BchWallet.
   * Sends batches of addresses to the Watchtower `wallet/address-discover/` endpoint
   * which checks each address for transaction history.
   *
   * @param {Object} opts
   * @param {number} [opts.gapLimit=200] - Consecutive empty addresses before stopping a chain
   * @param {number} [opts.batchSize=50] - Addresses per batch API request
   * @param {number} [opts.maxScans=2000] - Safety cap on total addresses to scan
   * @param {Function} [opts.onProgress] - Progress callback
   * @returns {Promise<Object>} Discovery result
   */
  async discoverAddresses(opts: Parameters<typeof discoverWalletAddresses>[1] = {}) {
    return discoverWalletAddresses({
      getAddressSetAt: (index: number) => this.getAddressSetAt(index),
      watchtower: this.watchtower,
      walletHash: this.walletHash,
      projectId: this.projectId as string,
    }, opts)
  }

  async getPrivateKey (addressPath: string) {
    const masterHDNode = await this._getMasterHDNode()
    const childNode = deriveHdNode(masterHDNode, this.derivationPath + '/' + String(addressPath)) as HdPrivateNodeValid
    return hdNodeToWif(childNode)
  }

  async getBalance (tokenId: string) {
    const walletHash = this.getWalletHash()
    const request = await this.watchtower.Wallet.getBalance({ walletHash, tokenId })
    return request
  }

  async getTransactions (tokenId: string, page: number, recordType: string) {
    const walletHash = this.getWalletHash()
    const request = await this.watchtower.Wallet.getHistory({ walletHash, tokenId, page, recordType })
    return request
  }

  async getCollectibles () {
    const walletHash = this.getWalletHash()
    const request = await this.watchtower.Wallet.getTokens({ walletHash, tokenType: 65 })
    return request
  }

  async getCollectibleGroups() {
    const walletHash = this.getWalletHash()
    const request = await this.watchtower.Wallet.getTokens({ walletHash, tokenType: 129 })
    return request
  }

  async getSlpTokenDetails (tokenId: string) {
    const url = `${this.baseUrl}/tokens/${tokenId}/`
    const request = await axios.get(url)
    return request.data
  }

  async sendSlp (tokenId: string, tokenType: number, feeFunder: SlpSendData['feeFunder'], changeAddresses: SlpSendData['changeAddresses'], recipients: { address: string }[]) {
    let data: SlpSendData = {
      sender: {
        walletHash: this.walletHash,
        mnemonic: this.mnemonic,
        derivationPath: this.derivationPath
      },
      recipients,
      tokenId: tokenId,
      feeFunder: feeFunder,
      changeAddresses: changeAddresses,
      broadcast: true
    }
    let result: unknown
    if (tokenType === 1) {
      // @ts-expect-error watchtower-cash-js 0.3 has no SLP client, so this throws a TypeError
      result = await this.watchtower.SLP.Type1.send(data)
    } else if (tokenType === 65) {
      // currently can only send to one recipient
      delete data.tokenId
      delete data.recipients
      data = Object.assign(
        {
          childTokenId: tokenId,
          // get the address of the very first recipient
          recipient: recipients[0]!.address
        },
        data
      )
      // @ts-expect-error watchtower-cash-js 0.3 has no SLP client, so this throws a TypeError
      result = await this.watchtower.SLP.NFT1.Child.send(data)
    }
    return result
  }
}

export default SlpWallet
