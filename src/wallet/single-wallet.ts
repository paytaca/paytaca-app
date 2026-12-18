import { wifToPublicKey, wifToCashAddress, toSlpAddress } from 'src/utils/bch-keys'
import axios from "axios";
import {
  CashAddressNetworkPrefix,
  CashAddressType,
  decodeCashAddress,
  encodeCashAddress,
} from "bitauth-libauth-v3";

import Watchtower from "watchtower-cash-js";
import type { AxiosResponse } from "axios";
import type { WatchtowerClient } from "src/types/watchtower";

interface SingleWalletKeys {
  wif: string
  pubkey: string
  cashAddress: string
  tokenAddress: string
  slpAddress: string
  testnetSlpAddress: string
  testnetAddress: string
  testnetTokenAddress: string
}

interface SingleWalletBalance {
  assetId: string
  balance: number
  spendable: number
}

interface SingleWalletRecipient {
  address: string
  amount?: number
  tokenAmount?: number
}

export default class SingleWallet {
  declare isChipnet: boolean | undefined
  declare watchtower: WatchtowerClient
  declare balances: SingleWalletBalance[]
  declare _keys?: Readonly<SingleWalletKeys>

  constructor(opts: { wif: string, isChipnet?: boolean } = { wif: '', isChipnet: false }) {
    this.wif = opts?.wif
    this.isChipnet = opts?.isChipnet;

    this.watchtower = new Watchtower(this.isChipnet)
    this.balances = [].map(() => {
      return { assetId: 'bch', balance: 0, spendable: 0 }
    })
  }

  get wif(): string | undefined {
    return this._keys?.wif
  }

  set wif(data: string) {
    const pubkey = wifToPublicKey(data);
    const _decodedAddress = decodeCashAddress(wifToCashAddress(data));
    if (typeof _decodedAddress === 'string') {
      throw new Error(`Unable to decode address: ${_decodedAddress}`);
    }

    const cashAddress = encodeCashAddress({
      prefix: CashAddressNetworkPrefix.mainnet,
      type: CashAddressType.p2pkh,
      payload: _decodedAddress.payload,
    }).address;
    const tokenAddress = encodeCashAddress({
      prefix: CashAddressNetworkPrefix.mainnet,
      type: CashAddressType.p2pkhWithTokens,
      payload: _decodedAddress.payload,
    }).address;
    const testnetCashAddress = encodeCashAddress({
      prefix: CashAddressNetworkPrefix.testnet,
      type: CashAddressType.p2pkh,
      payload: _decodedAddress.payload,
    }).address;
    const testnetTokenAddress = encodeCashAddress({
      prefix: CashAddressNetworkPrefix.testnet,
      type: CashAddressType.p2pkhWithTokens,
      payload: _decodedAddress.payload,
    }).address;
    const slpAddress = String(toSlpAddress(cashAddress))
    const testnetSlpAddress = String(toSlpAddress(testnetCashAddress))

    const keys: Readonly<SingleWalletKeys> = Object.freeze({
      wif: data,
      pubkey: pubkey,
      cashAddress: cashAddress,
      tokenAddress: tokenAddress,
      slpAddress: slpAddress,
      testnetSlpAddress: testnetSlpAddress,
      testnetAddress: testnetCashAddress,
      testnetTokenAddress: testnetTokenAddress,
    });

    if (this.wif !== keys.wif) this.balances = []
    Object.defineProperty(this, '_keys', { enumerable: false, configurable: true, value: keys })
  }

  get cashAddress() {
    return this._keys?.cashAddress
  }

  get tokenAddress() {
    return this._keys?.tokenAddress
  }

  get slpAddress() {
    return this._keys!.slpAddress
  }

  get testnetAddress() {
    return this._keys?.testnetAddress
  }

  get testnetTokenAddress() {
    return this._keys?.testnetTokenAddress
  }

  get testnetSlpAddress() {
    return this._keys?.testnetSlpAddress
  }

  getAddressForAssetId(assetId='') {
    if (assetId?.startsWith?.('slp/')) {
      return this.isChipnet ? this.testnetSlpAddress : this.slpAddress
    }
    if (assetId?.startsWith?.('ct/')) {
      return this.isChipnet ? this.testnetTokenAddress : this.tokenAddress
    }
    return this.isChipnet ? this.testnetAddress : this.cashAddress
  }

  fetchBchBalance() {
    const address = this.isChipnet ? this.testnetAddress : this.cashAddress;
    return this.watchtower.BCH._api.get(`balance/bch/${address}/`)
      .then(response => this.$handleBalanceResponse(response, 'bch'))
  }

  fetchCashtokenBalance(category: string) {
    const tokenAddress = this.isChipnet ? this.testnetTokenAddress : this.tokenAddress;
    return this.watchtower.BCH._api.get(`balance/ct/${tokenAddress}/${category}/`)
      .then(response => this.$handleBalanceResponse(response, `ct/${category}`))
  }

  fetchSlpTokenBalance(tokenid: string) {  
    const slpAddress = this.isChipnet ? this.testnetSlpAddress : this.slpAddress;
    // @ts-expect-error watchtower-cash-js 0.3 has no SLP client, so this throws a TypeError
    return this.watchtower.SLP._api.get(`balance/slp/${slpAddress}/${tokenid}/`)
      .then((response: AxiosResponse) => this.$handleBalanceResponse(response, `slp/${tokenid}`))
  }

  getBalance(assetId='bch') {
    return this.balances.find(balance => balance?.assetId === assetId)
  }

  fetchBalance(assetId='bch') {
    if (assetId === 'bch') return this.fetchBchBalance()
    if (assetId?.startsWith?.('slp/')) {
      return this.fetchSlpTokenBalance(assetId.split('slp/', 2)[1]!)
    }
    if (assetId?.startsWith?.('ct/')) {
      return this.fetchCashtokenBalance(assetId.split('ct/', 2)[1]!)
    }
    return Promise.reject(`Unknown assetId: ${assetId}`)
  }

  getOrFetchBalance(opts: { assetId?: string, forceFetch?: boolean } = { assetId: '', forceFetch: false }) {
    const balance = this.getBalance(opts?.assetId)
    if (!balance || opts?.forceFetch) return this.fetchBalance(opts?.assetId)
    return balance
  }

  /**
   * @param {import("axios").AxiosResponse} response 
   * @param {String} assetId
   */
  $handleBalanceResponse(response: AxiosResponse | undefined, assetId: string) {
    const result = {
      balance: parseFloat(response?.data?.balance),
      spendable: parseFloat(response?.data?.spendable),
      tokenId: response?.data?.token_id,
      valid: response?.data?.valid,
    }
    if (assetId) {
      const updatedBalance = { assetId: assetId, balance: result.balance, spendable: result.spendable }
      const index = this.balances.findIndex(balance=> balance.assetId === updatedBalance.assetId)
      if (index >= 0) this.balances[index] = updatedBalance
      else this.balances.push(updatedBalance)
    }
    return result
  }

  getBchUtxos(value: number, opts?: unknown) {
    const address = this.isChipnet ? this.testnetAddress : this.cashAddress;
    // @ts-expect-error SingleWallet has no BCH property, so this throws a TypeError
    return this.BCH.getBchUtxos(address, value, opts)
  }

  getCashtokensUtxos(token: unknown, opts?: unknown) {
    const tokenAddress = this.isChipnet ? this.testnetTokenAddress : this.tokenAddress;
    // @ts-expect-error SingleWallet has no BCH property, so this throws a TypeError
    return this.BCH.getCashtokensUtxos(tokenAddress, token, opts);
  }

  /**
   * @param {{ address: String, amount: Number, tokenAmount: Number }[]} recipients
   * @param {{ tokenId: String, commitment?: String, capability?: String, txid?: String, vout?: Number }} [token]
   * @returns {Promise<import("watchtower-cash-js/dist/bch").SendResponse>}
   */
  sendBch(recipients: SingleWalletRecipient[], token?: { tokenId: string, commitment?: string, capability?: string, txid?: string, vout?: number }, broadcast=true, priceId?: string | number) {
    let address;
    if (token) {
      address = this.isChipnet ? this.testnetTokenAddress : this.tokenAddress; 
    } else {
      address = this.isChipnet ? this.testnetAddress : this.cashAddress;
    }
    const data: { sender: { address: string | undefined, wif: string | undefined }, recipients: SingleWalletRecipient[], changeAddress: string | undefined, token: typeof token, broadcast: boolean, price_id?: string | number } = {
      sender: { address, wif: this.wif },
      recipients,
      changeAddress: this.isChipnet ? this.testnetAddress : this.cashAddress,
      token,
      broadcast: broadcast,
    }
    if (priceId) {
      data.price_id = priceId
    }
    return this.watchtower.BCH.send(data);
  }

  /**
   * @param {String} tokenId 
   * @param {Number} tokenType
   * @param {{ walletHash: String, mnemonic: String, derivationPath: String }} feeFunder
   * @param {{ address: String, amount: Number, tokenAmount: Number }[]} recipients
   * @returns {Promise<{ success: Boolean, txid: String, error?: String }>}
   */
  /* eslint-disable no-undef, no-const-assign */
  async sendSlp(tokenId: string, tokenType: number, feeFunder: { walletHash: string, mnemonic: string, derivationPath: string }, recipients: SingleWalletRecipient[], broadcast=true) {
    const bchAddress = this.isChipnet ? this.testnetAddress : this.cashAddress
    const slpAddress = this.isChipnet ? this.testnetSlpAddress : this.slpAddress
    const data: { sender: { wif: string | undefined, address: unknown }, tokenId?: string, feeFunder: typeof feeFunder, changeAddresses: { bch: string | undefined, slp: string | undefined }, recipients?: SingleWalletRecipient[], broadcast: boolean } = {
      sender: {
        wif: this.wif,
        // @ts-expect-error address is not defined, so sendSlp throws a ReferenceError here
        address: address,
      },
      tokenId: tokenId,
      feeFunder: feeFunder,
      changeAddresses: { bch: bchAddress, slp: slpAddress },
      recipients,
      broadcast: broadcast,
    }
    if (tokenType === 1) {
      // @ts-expect-error result is not declared and watchtower-cash-js 0.3 has no SLP client
      result = await this.watchtower.SLP.Type1.send(data)
    } else if (tokenType === 65) {
      // currently can only send to one recipient
      delete data.tokenId
      delete data.recipients
      // @ts-expect-error data is a const, so this throws a TypeError
      data = Object.assign(
        {
          childTokenId: tokenId,
          // get the address of the very first recipient
          recipient: recipients[0]!.address
        },
        data
      )
      // @ts-expect-error result is not declared and watchtower-cash-js 0.3 has no SLP client
      result = await this.watchtower.SLP.NFT1.Child.send(data)
    }
    // @ts-expect-error result is not declared, so this throws a ReferenceError
    return result
  }
  /* eslint-enable no-undef, no-const-assign */
}
