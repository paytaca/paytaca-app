import axios from 'axios'
import { isCashAddress, toCashAddress, isSlpAddress } from 'src/utils/bch-keys'
import { hashTransaction, hexToBin } from 'bitauth-libauth-v3'
import BigNumber from 'bignumber.js'

import { parsePOSLabel } from 'src/wallet/pos'
import { Wallet } from './index'
import { decodeBIP0021URI } from 'src/wallet/bch'
import Watchtower from 'watchtower-cash-js';
import { getWalletByNetwork } from './chipnet'
import SingleWallet from './single-wallet'
import { TransactionBalancer } from './stablehedge/transaction-utils'
import { toTokenAddress } from 'src/utils/crypto'
import { watchtowerUtxoToCashscript, watchtowerUtxoToCashscriptP2pkh } from 'src/utils/utxo-utils'
import { isTokenAddress } from 'src/utils/address-utils'
import type { AxiosResponse } from 'axios'
import type { WatchtowerUtxo } from 'src/utils/utxo-utils'
import type { WatchtowerClient } from 'src/types/watchtower'

export type PaymentUriAmount = { currency: string | null | undefined, value: number | null }

export type PaymentUriOutput = { address: string, amount: PaymentUriAmount }

export type PaymentUriAsset = { chain: 'main' | 'smart', assetId: string, rawValue?: string | undefined }

export type PaymentUriPos = ReturnType<typeof parsePOSLabel> & { rawValue?: string }

export type PaytacaPaymentUriData = {
  outputs: PaymentUriOutput[]
  name: string | undefined
  message: string | undefined
  asset: PaymentUriAsset
  pos: PaymentUriPos | undefined
  timestamp: number | undefined
  otherParams: Record<string, string>
}

export type PaymentUriParseOpts = { chain?: string, networkTimeDiff?: number }

export type BchPaymentUriData = {
  outputs: [PaymentUriOutput]
  asset: { chain: string, assetId: string }
  name: string | null | undefined
  message: string | null | undefined
  pos: undefined
  posId?: string
  timestamp: number
  otherParams: Record<string, string> | null | undefined
  jpp: { valid: boolean, fetch: () => Promise<JSONPaymentProtocol> | null, paymentUri: URL | null }
}

type Eip681Decoded = { target_address: string, parsedValue?: number, parameters?: Record<string, string> }

export type JppRequestOutput = {
  address: string
  amount: number
  description?: string | undefined
  token?: {
    category: string
    amount: number
    nft?: { capability: string, commitment: string } | undefined
  } | undefined
}

export type JppPayment = {
  txid?: string | undefined
  memo?: string | undefined
  paidAt?: string | undefined
  paid_at?: string | undefined
  refundTo?: string | undefined
}

export type JppRequestData = {
  chain?: string | undefined
  network?: string | undefined
  currency?: string | undefined
  requiredFeePerByte?: number | undefined
  outputs?: JppRequestOutput[] | undefined
  time?: string | undefined
  expires?: string | undefined
  memo?: string | undefined
  paymentUrl?: string | undefined
  paymentId?: string | undefined
  payment?: JppPayment | undefined
  payment_url?: string | undefined
  payment_id?: string | undefined
  required_fee_per_byte?: number | undefined
}

export type JppOpts = { networkTimeDiff?: number, verify?: boolean }

export type ParsedJppData = {
  chain: string
  network: string
  currency: string
  requiredFeePerByte: number
  outputs: JppRequestOutput[]
  time: Date
  expires: Date
  memo: string
  paymentUrl: string
  paymentId: string
}

type BitPayJPPOutput = {
  address: string
  amount: number
  description?: string
  token?: {
    amount: number
    category: string
    nft?: { capability: string, commitment: string }
  }
}

type BitPayJPPInstruction = { type: string, requiredFeeRate?: number, outputs?: BitPayJPPOutput[] }

type BitPayRequestData = {
  time?: string
  expires?: string
  memo?: string
  paymentUrl?: string
  paymentId?: string
  chain?: string
  network?: string
  instructions: BitPayJPPInstruction[]
}

type JppPaymentOption = { chain?: string, currency?: string }

type JppRequestOpts = {
  url: string
  headers: Record<string, string | number>
  data: Record<string, unknown>
  responseType: string
}

type JppPayRequestOpts = JppRequestOpts & { proxy: boolean }

type JppPayResponse = { success?: boolean, message?: string, memo?: string }

type JppErrorResponse = {
  response?: {
    data?: { error?: unknown, msg?: unknown, message?: string, non_field_errors?: unknown } | undefined
    status?: number
  }
} | null | undefined

type BalancerOutput = TransactionBalancer['outputs'][number]

type BalancerInput = TransactionBalancer['inputs'][number]

type TokenBalancerOutput = BalancerOutput & { token: NonNullable<BalancerOutput['token']> }

type NftBalancerOutput = BalancerOutput & { token: NonNullable<BalancerOutput['token']> & { nft: NonNullable<NonNullable<BalancerOutput['token']>['nft']> } }

type PreparedJppTx = {
  builder: TransactionBalancer
  verified: boolean
  feePerByte: number
  networkFee: bigint
  inputUtxos: WatchtowerUtxo[]
}

type TxConfirmations = { txid: string | undefined, confirmations: number | undefined }

export const JPP_DEFAULT_FEE_PER_BYTE = 1.1
export const JPP_MAX_FEE_PER_BYTE = 5

// A P2PKH input without its unlocking bytecode is 41 bytes (32-byte outpoint
// hash + 4-byte index + 1-byte script length + 4-byte sequence). 108 bytes is
// the conservative maximum unlocking bytecode size for ECDSA, so 149 bytes
// covers the signed input before the private key is available.
const JPP_P2PKH_INPUT_SIZE = 32 + 4 + 1 + 108 + 4

/**
 * Payment URI scheme for Paytaca app:
 *  payment-uri = "paytaca:" outputs ["?" opts ]
 *
 *  outputs = output [ "&" output ]
 *  output = address [ "@" amount ]
 *  address = smartbchAddress | cashaddress | slpaddress
 *  amount = [ currency ":" ] *digit [ "." *digit ]
 *
 *  opts = opt [ "&" opt ]
 *  opt   = [ name / message / asset / pos / ts / otherparams ]
 *  asset = "asset=" [bch | "slp/" slpid | "ct/" category ]
 *  pos = "pos=" wallethash "-" posid
 *  ts = "ts=" unix_timestamp
 *  otherparams = paramname [ "=" paramvalue ]
 *
 * 'address' types cashaddress and slpaddress can be without the prefix
 * @param {String} paymentUri
 * 
 * {@link https://gist.github.com/khirvy019/27ea9baae16c37bb49e6a477dbb46054}
 */
export function parsePaytacaPaymentUri(paymentUri = ''): PaytacaPaymentUriData | undefined {
  const response: PaytacaPaymentUriData = {
    outputs: [{ address: '', amount: { currency: null, value: null } }],
    name: undefined,
    message: undefined,
    asset: { chain: 'main', assetId: 'bch', rawValue: '' },
    // amount: { currency: undefined, value: undefined, rawValue: '' },
    pos: undefined,
    timestamp: undefined,
    otherParams: {},
  }
  const urlObject = new URL(paymentUri)
  if (urlObject?.protocol != 'paytaca:') return

  const searchParams = Object.fromEntries(urlObject.searchParams.entries())

  response.asset = resolvePaymentUriAssetParam(searchParams?.asset)
  response.asset.rawValue = searchParams?.asset
  delete searchParams.asset

  if (searchParams?.name) {
    response.name = searchParams?.name
    delete searchParams?.name
  }

  if (searchParams?.message) {
    response.message = searchParams?.message
    delete searchParams?.message
  }

  // if (searchParams?.amount) {
  //   const [value, currency] = searchParams?.amount.split(":", 2).reverse()
  //   response.amount = { currency, value }
  //   response.amount.rawValue = searchParams?.amount
  //   delete searchParams.amount
  // }

  if (searchParams?.POS) {
    response.pos = parsePOSLabel(searchParams?.POS)
    if (response.pos) response.pos.rawValue = searchParams?.POS
    delete searchParams.POS
  }

  if (searchParams?.ts && !isNaN(Number(searchParams?.ts))) {
    response.timestamp = Number(searchParams?.ts)
    delete searchParams?.ts
  }
  response.otherParams = searchParams

  response.outputs = urlObject.pathname.split("&").map(output => {
    const asset = response.asset
    let [address = '', rawAmount] = output.split("@", 2)
    let amount: PaymentUriAmount = { currency: null, value: null }
    if (asset.chain === 'main') {
      if (asset.assetId.startsWith('slp/')) {
        if (!address.startsWith('simpleledger:')) address = 'simpleledger:' + address
      } else {
        if (!address.startsWith('bitcoincash:')) address = 'bitcoincash:' + address
      }
    }

    if (rawAmount) {
      const [value, currency] = rawAmount.split(":", 2).reverse()
      amount = { currency, value: Number(value) }
    }
    return { address, amount }
  })

  // some validations
  let addressValidator: (address: string) => boolean = () => true
  if (response.asset.chain === 'main') {
    if (response.asset.assetId.startsWith('slp/')) addressValidator = address => isSlpAddress(address)
    else addressValidator = address => isCashAddress(address)
  }
  const invalidAddresses = response.outputs
    .map(output => output?.address)
    .filter(address => !address || !addressValidator(address))

  if (invalidAddresses.length) {
    const error: Error & { addresses?: string[] } = new Error(`Invalid address/es for asset: ${invalidAddresses.join(',')}`)
    error.name = 'InvalidOutputAddress'
    error.addresses = invalidAddresses
    throw error
  }

  return response
}

/**
 * 
 * @param {String} paramValue 
 * @returns {{ chain: 'main', assetId: String }}
 */
function resolvePaymentUriAssetParam(paramValue=''): PaymentUriAsset {
  if (paramValue.startsWith('slp/')) return  { chain: 'main', assetId: paramValue }
  return { chain: 'main', assetId: 'bch' }
}


/**
 * 
 * @param {String} content 
 * @param {Object} opts
 * @param {Number} opts.networkTimeDiff For checking urls with expiry, this value will be used to adjust the local time if it is off by the number of milliseconds
 * @param {'main' | 'smart'} opts.chain
 */
export function parsePaymentUri(content: string, opts?: PaymentUriParseOpts) {
  if (content.startsWith('paytaca:')) {
    return parsePaytacaPaymentUri(content)
  }

  const data: BchPaymentUriData = {
    outputs: [{
      address: '', amount: { currency: null, value: null },
    }],
    asset: { chain: '', assetId: '' },
    name: null,
    message: null,
    pos: undefined,
    timestamp: 0,
    otherParams: {},
    jpp: { valid: false, fetch: () => null, paymentUri: null },
  }

  let bip0021Decoded: ReturnType<typeof decodeBIP0021URI>, bip0021DecodeError: unknown
  if (opts?.chain === 'main') {
    try { 
      bip0021Decoded = decodeBIP0021URI(content, opts)
    } catch(err) { 
      bip0021DecodeError = err
    }
  }
  let eip681Decoded: Eip681Decoded | undefined, eip681DecodeError: Error | undefined
  if (opts?.chain === 'smart') {
    eip681DecodeError = new Error('SmartBCH payment URIs are not supported')
  }

  if ((!opts?.chain || opts?.chain === 'main') && bip0021Decoded) {
    data.outputs[0].address = bip0021Decoded.address
    data.name = bip0021Decoded.label
    data.message = bip0021Decoded.message

    if (bip0021Decoded.amount) data.outputs[0].amount.value = bip0021Decoded.amount
    if (bip0021Decoded.parameters?.currency) data.outputs[0].amount.currency = bip0021Decoded?.parameters?.currency
    if (bip0021Decoded.parameters?.POS) data.posId = bip0021Decoded.parameters?.POS
    if (bip0021Decoded.parameters?.ts) data.timestamp = Number(bip0021Decoded.parameters?.ts)

    data.otherParams = bip0021Decoded.parameters
    data.asset.chain = 'main'
    return data
  }

  if ((!opts?.chain || opts.chain === 'smart') && eip681Decoded) {
    data.outputs[0].address = eip681Decoded.target_address
    data.outputs[0].address = eip681Decoded.target_address
    if (eip681Decoded.parsedValue) data.outputs[0].amount.value = eip681Decoded.parsedValue
    if (eip681Decoded.parameters?.currency) data.outputs[0].amount.currency = eip681Decoded ?.parameters?.currency

    data.otherParams = eip681Decoded.parameters
    data.asset.chain = 'smart'
    return data
  }

  // throw approriate error/s
  if (bip0021DecodeError && opts?.chain === 'main') throw bip0021DecodeError
  if (eip681DecodeError && opts?.chain === 'smart') throw eip681DecodeError
  if (bip0021DecodeError || eip681DecodeError) throw bip0021DecodeError || eip681DecodeError

  if (!data?.outputs?.[0]?.address && JSONPaymentProtocol.isValidPaymentLink(content)) {
    data.jpp.valid = true
    data.jpp.paymentUri = JSONPaymentProtocol.getPaymentLink(content)
    data.jpp.fetch = () => JSONPaymentProtocol.fetch(content)
  }
  return data
}


export function JsonPaymentProtocolError (...args: ConstructorParameters<ErrorConstructor>) {
  const error = new Error(...args)
  error.name = 'JsonPaymentProtocolError'
  return error
}


export type JPPSource = 'default' | 'bitcoin.com' | 'bitpay' | 'anypay' | 'watchtower'

export class JPPSourceTypes {
  static readonly DEFAULT = 'default'
  static readonly BITCOIN_COM = 'bitcoin.com'
  static readonly BITPAY = 'bitpay'
  static readonly ANYPAY = 'anypay'
  static readonly WATCHTOWER = 'watchtower'

  static resolve(paymentUrl: URL | string) {
    try {
      let link = new URL(paymentUrl)

      if (link.host.indexOf('127.0.0.1') >= 0) return this.BITPAY
      if (link.host.indexOf('bitcoin.com') >= 0) return this.BITCOIN_COM
      if (link.host.indexOf('bitpay') >= 0) return this.BITPAY
      if (link.host.indexOf('watchtower.cash') >= 0) return this.WATCHTOWER
      if (link.host.indexOf('paymenthub.paytaca.com') >= 0) return this.BITPAY
      if (link.host.indexOf('localhost') >= 0) return this.WATCHTOWER
      if (link.host.indexOf('anypay') >= 0) return this.ANYPAY
      return this.DEFAULT
    } catch(error) {
      console.error(error)
    }
    return null
  }

}

/**
 * {@link https://en.bitcoin.it/wiki/BIP_0070}
 * {@link https://github.com/bitpay/jsonPaymentProtocol/blob/master/v1/specification.md}
 * {@link https://github.com/developers-cash/cash-pay-server}
 */
export class JSONPaymentProtocol {
  static JsonPaymentProtocolError = JsonPaymentProtocolError

  declare _data: JppRequestData | undefined
  declare transactions: string[]
  declare source?: JPPSource | null
  declare opts: JppOpts | undefined
  declare wallet?: Wallet | SingleWallet | null
  declare preparedTx?: PreparedJppTx | null
  declare signedTxHex?: string | null
  declare verifyRequest?: JppRequestOpts
  declare verifyResponse?: AxiosResponse
  declare paymentRequest?: JppPayRequestOpts
  declare paymentResponse?: AxiosResponse<JppPayResponse>
  declare paymentAckMemo?: string | undefined
  declare paymentManuallyVerified?: boolean

  constructor(data: JppRequestData | undefined, opts?: JppOpts) {
    this._data = data
    this.transactions = []

    const paymentUrl = this.parsed.paymentUrl
    if (paymentUrl && !JSONPaymentProtocol.isHttpsUrl(paymentUrl)) {
      throw JsonPaymentProtocolError('Payment server must use HTTPS')
    }
    if (paymentUrl) {
      this.source = JPPSourceTypes.resolve(paymentUrl)
    }
    this.opts = opts
  }

  static isHttpsUrl(url: string | URL) {
    try {
      return new URL(url).protocol === 'https:'
    } catch {
      return false
    }
  }

  get expired() {
    let now = Date.now() 
    if (this.opts?.networkTimeDiff) now += this.opts.networkTimeDiff
    return now > this.parsed.expires.getTime()
  }

  get parsed() {
    const parsedData: ParsedJppData = {
      chain: this._data?.chain || '',
      network: this._data?.network || '',
      currency: this._data?.currency || '',
      requiredFeePerByte: this._data?.requiredFeePerByte || 0,
      outputs: [{
        address: '', amount: 0,
        token: {
          category: '',
          amount: 0,
          nft: { capability: '', commitment: '' },
        }
      }],
      time: new Date(this._data?.time as string),
      expires: new Date(this._data?.expires as string),
      memo: this._data?.memo || '',
      paymentUrl: this._data?.paymentUrl || '',
      paymentId: this._data?.paymentId || '',
    }
    if (Array.isArray(this._data?.outputs)) parsedData.outputs = this._data?.outputs
    parsedData.outputs = parsedData.outputs.filter(output => output?.address && output?.amount)
      .map(output => {
        try {
          // some services(like anypay) do not include the 'bitcoincash:' prefix
          output.address = toCashAddress(output.address)
        } catch {}
        return output
      })

    return parsedData
  }

  get total() {
    return Number(
      this.parsed.outputs.reduce((subtotal=0, output) => subtotal + output.amount, 0).toFixed(8)
    )
  }

  static parseFeePerByte(value: unknown) {
    const feePerByte = Number(value)
    return Number.isFinite(feePerByte) && feePerByte > 0
      ? feePerByte
      : JPP_DEFAULT_FEE_PER_BYTE
  }

  get feePerByte() {
    return JSONPaymentProtocol.parseFeePerByte(this.parsed.requiredFeePerByte)
  }

  validateFeeRate() {
    const feePerByte = this.feePerByte
    if (feePerByte > JPP_MAX_FEE_PER_BYTE) {
      throw JsonPaymentProtocolError(
        `Invoice fee rate is too high (${feePerByte} sat/byte, maximum ${JPP_MAX_FEE_PER_BYTE})`
      )
    }
    return feePerByte
  }

  validateNetwork() {
    const network = String(this.parsed.network || '').toLowerCase()
    if (network && network !== 'main' && network !== 'mainnet') {
      throw JsonPaymentProtocolError('Unsupported network')
    }
    return network
  }

  static toBuilderOutput(output: JppRequestOutput) {
    return {
      to: output.address,
      amount: BigInt(new BigNumber(output.amount).valueOf()),
      token: !output.token ? undefined : {
        category: output.token.category,
        amount: BigInt(output.token.amount ?? 0),
        nft: !output.token.nft?.capability ? undefined : {
          capability: output.token.nft.capability,
          commitment: output.token.nft.commitment ?? '',
        },
      },
    } as BalancerOutput
  }

  get networkFee() {
    return Number(this.preparedTx?.networkFee || 0n)
  }

  get totalWithFee() {
    return this.total + this.networkFee
  }

  get errors() {
    const errors: string[] = []
    if (this.parsed.currency !== 'BCH') errors.push('Unsupported currency')
    const network = String(this.parsed.network || '').toLowerCase()
    if (network && network !== 'main' && network !== 'mainnet') errors.push('Invalid network')

    if (!this.parsed.outputs.length) errors.push('No outputs found')
    return errors
  }

  get isValid() {
    return this.errors.length === 0
  }

  get txids() {
    if (this._data?.payment?.txid) return [this._data?.payment?.txid]
    if (!Array.isArray(this.transactions)) return []
    return this.transactions.map(tx => JSONPaymentProtocol.rawTxToHash(tx))
  }

  get totalSendAmountSats() {
    return this.parsed.outputs.reduce((subtotal, output) => subtotal + output.amount, 0)
  }

  get tokenAmounts() {
    const tokenAmountsMap = new Map<string, number>();
    for (const output of this.parsed.outputs) {
      const category = output?.token?.category;
      const amount = Number(output?.token?.amount || 0);
      if (!category || !amount) continue
      const subtotal = tokenAmountsMap.get(category) || 0;
      tokenAmountsMap.set(category, subtotal + amount);
    }
    const result: { category: string, amount: number }[] = [];
    tokenAmountsMap.forEach((amount, category) => {
      result.push({ category, amount })
    })
    return result
  }

  get nfts () {
    return this.parsed.outputs.filter(output => output.token?.nft?.capability)
      .map(output => output?.token)
  }

  get paymentData() {
    if (!this._data?.payment) return

    return {
      memo: this._data?.payment?.memo,
      txid: this._data?.payment?.txid,
      paidAt: this._data?.payment?.paidAt ? new Date(this._data?.payment?.paidAt) : null,
      refundTo: this._data?.payment?.refundTo,
    }
  }

  async getUtxosFromWallet(wallet: Wallet | SingleWallet, category?: string, nft?: { capability: string, commitment: string }) {
    const params = {
      confirmed: this.source == JPPSourceTypes.BITPAY ? true : undefined,
      is_cashtoken: category ? true : false,
      is_cashtoken_nft: category ? Boolean(nft?.capability) : undefined,
    }

    const bchWallet: WatchtowerClient['BCH'] = wallet instanceof SingleWallet
      ? wallet.watchtower?.BCH
      : getWalletByNetwork(wallet, 'bch')?.watchtower?.BCH

    let urlPath: string
    if (wallet instanceof SingleWallet) {
      let address = wallet.isChipnet ? wallet.testnetAddress : wallet.cashAddress
      if (category) urlPath = `utxo/ct/${toTokenAddress(address)}/${category}/`
      else urlPath = `utxo/bch/${address}/`
    } else {
      const walletHash = getWalletByNetwork(wallet, 'bch')?.walletHash
      urlPath = `utxo/wallet/${walletHash}/`
      if (category) urlPath += category + `/`
    }

    const utxoFetchResp = await bchWallet._api.get<{ utxos: WatchtowerUtxo[] }>(urlPath, { params })
    const utxos = utxoFetchResp.data?.utxos;
    return utxos;
  }

  async prepareTransaction(wallet: Wallet | SingleWallet, changeAddress?: string) {
    this.validateNetwork()
    if (this.parsed.outputs.find(output => !output.address.startsWith('bitcoincash') && !output.address.startsWith('bchtest:'))) {
      throw JsonPaymentProtocolError('Invalid recipient address')
    }

    if (!changeAddress) {
      if (wallet instanceof SingleWallet) {
        changeAddress = wallet.isChipnet ? wallet.testnetAddress : wallet.cashAddress
      } else {
        // A multi-address wallet must be given a change address that the caller
        // verified as unused (see getChangeAddress in src/utils/send-page-utils.js).
        // Deriving one here would silently reuse index 0, whose public key may
        // already be exposed on chain, so fail instead of guessing.
        throw JsonPaymentProtocolError('Missing change address')
      }
    }

    const txBuilder = new TransactionBalancer()
    const feePerByte = this.validateFeeRate()
    // Keep the wallet for signPreparedTx; preparation deliberately does not
    // derive any private keys.
    this.wallet = wallet
    txBuilder.feePerByte = feePerByte
    // Signing is deferred until signPreparedTx(), so size inputs using the
    // conservative signed P2PKH size instead of deriving keys here.
    txBuilder.inputSizeCalculator = () => JPP_P2PKH_INPUT_SIZE

    for (let i = 0; i < this.parsed.outputs.length; i++) {
      txBuilder.outputs.push(JSONPaymentProtocol.toBuilderOutput(this.parsed.outputs[i]!))
    }

    const nftOutputs = txBuilder.outputs.filter((output): output is NftBalancerOutput => Boolean(output?.token?.nft?.capability))
    const tokenCategories = txBuilder.outputs
      .filter((output): output is TokenBalancerOutput => Boolean(output?.token?.category))
      .map(output => output.token.category)
      .filter((element, index, list) => list.indexOf(element) === index)

    const utxosMap = new Map<string, number>();
    const inputUtxos: WatchtowerUtxo[] = []
    await Promise.all(nftOutputs.map(async nftOutput => {
      const utxos = await this.getUtxosFromWallet(
        wallet, nftOutput.token.category, nftOutput.token.nft
      )
      const utxo = utxos.find(utxo => {
        return utxo.tokenid == nftOutput.token.category &&
          utxo.capability == nftOutput.token.nft.capability &&
          utxo.commitment == nftOutput.token.nft.commitment &&
          !utxosMap.has(`${utxo.txid}:${utxo.vout}`)
      })
      if (!utxo) throw JsonPaymentProtocolError('Not enough token NFT balance')
      utxosMap.set(`${utxo.txid}:${utxo.vout}`, 1)

      txBuilder.inputs.push(watchtowerUtxoToCashscript(utxo) as BalancerInput)
      inputUtxos.push(utxo)
    }))

    await Promise.all(tokenCategories.map(async category => {
      if (txBuilder.tokenChange(category) < 0n) {
        const ftUtxos = await this.getUtxosFromWallet(wallet, category)
        for (const ftUtxo of ftUtxos) {
          if (txBuilder.tokenChange(category) >= 0n) break

          // Never spend an NFT just to source fungible tokens.
          if (ftUtxo.capability || ftUtxo.tokenid !== category) continue
          if (utxosMap.has(`${ftUtxo.txid}:${ftUtxo.vout}`)) continue
          utxosMap.set(`${ftUtxo.txid}:${ftUtxo.vout}`, 1)

          txBuilder.inputs.push(watchtowerUtxoToCashscript(ftUtxo) as BalancerInput)
          inputUtxos.push(ftUtxo)
        }
      }

      const excessTokens = txBuilder.tokenChange(category);
      if (excessTokens < 0n) {
        console.error('Not enough balance for token', category, '. Need', excessTokens)
        throw JsonPaymentProtocolError('Not enough token balance')
      }
      if (excessTokens > 0n) {
        txBuilder.outputs.push({
          to: toTokenAddress(changeAddress),
          amount: 1000n,
          token: { category, amount: excessTokens },
        })
      }
    }))

    // Safety net for any token category introduced by an input: keep token
    // balances non-negative and return any remaining balance as change.
    const inputTokenCategories = new Set(
      txBuilder.inputs
        .filter((input): input is typeof input & { token: NonNullable<typeof input.token> } => Boolean(input?.token?.category))
        .map(input => input.token.category)
    )
    for (const category of inputTokenCategories) {
      const excessTokens = txBuilder.tokenChange(category)
      if (excessTokens < 0n) {
        throw JsonPaymentProtocolError('Not enough token balance')
      }
      if (excessTokens > 0n) {
        txBuilder.outputs.push({
          to: toTokenAddress(changeAddress),
          amount: 1000n,
          token: { category, amount: excessTokens },
        })
      }
    }

    const bchUtxos = await this.getUtxosFromWallet(wallet);
    for (const bchUtxo of bchUtxos) {
      if (txBuilder.excessSats >= 0n) break

      // Never use a token-bearing UTXO to fund BCH fees; its tokens would be
      // spent without a corresponding output.
      if (bchUtxo.tokenid || bchUtxo.capability) continue
      if (utxosMap.has(`${bchUtxo.txid}:${bchUtxo.vout}`)) continue
      utxosMap.set(`${bchUtxo.txid}:${bchUtxo.vout}`, 1)

      txBuilder.inputs.push(watchtowerUtxoToCashscript(bchUtxo) as BalancerInput)
      inputUtxos.push(bchUtxo)
    }

    const changeOutput = { to: changeAddress!, amount: 546n }
    txBuilder.outputs.push(changeOutput)

    // Iteratively adjust change output to ensure correct fee
    // This handles any rounding issues in fee calculation with multiple inputs
    let iterations = 0
    const maxIterations = 20
    let previousExcess: bigint | null = null
    
    while (iterations < maxIterations) {
      const excess = txBuilder.excessSats
      
      if (excess < 0n) {
        // Not enough funds even with change output, remove it
        txBuilder.outputs = txBuilder.outputs.filter(output => output !== changeOutput)
        break
      } else if (excess === 0n) {
        // Perfect balance, we're done
        break
      } else if (excess > 0n && excess < 10n && previousExcess !== null && previousExcess === excess) {
        // If we're stuck with a small positive excess (1-9 satoshis) that isn't changing,
        // add it to the fee by reducing the change output by that amount
        changeOutput.amount -= excess
        if (changeOutput.amount < 546n) {
          // If change becomes dust, remove it and accept the slight overpayment
          txBuilder.outputs = txBuilder.outputs.filter(output => output !== changeOutput)
        }
        break
      } else {
        // Add excess to change output
        previousExcess = excess
        changeOutput.amount += excess
      }
      
      iterations++
    }
    
    // Final validation: ensure we're not underpaying or overpaying beyond the
    // expected size-based fee. The tolerance covers the change output being
    // dropped as dust and any compact-size rounding.
    const finalExcess = txBuilder.excessSats
    if (finalExcess < 0n) {
      throw JsonPaymentProtocolError('Insufficient funds for transaction including fees')
    }

    const networkFee = txBuilder.inputSats - txBuilder.outputSats
    const feeTolerance = BigInt(Math.ceil(
      (34 + 2 * txBuilder.inputs.length) * feePerByte
    )) + 556n
    if (networkFee > txBuilder.txFee + feeTolerance) {
      throw JsonPaymentProtocolError('Network fee outside expected range')
    }

    this.preparedTx = { builder: txBuilder, verified: false, feePerByte, networkFee, inputUtxos }
    return this.preparedTx
  }

  signPreparedTx() {
    if (!this.preparedTx?.builder) throw JsonPaymentProtocolError('Transaction unprepared')
    if (!this.preparedTx?.verified) throw JsonPaymentProtocolError('Transaction not verified')

    const wallet = this.wallet
    if (!wallet) throw JsonPaymentProtocolError('Wallet unavailable for signing')

    const { builder, inputUtxos } = this.preparedTx
    if (!Array.isArray(inputUtxos) || inputUtxos.length !== builder.inputs.length) {
      throw JsonPaymentProtocolError('Prepared transaction inputs are incomplete')
    }

    // Private keys are only derived once the payment is authorised and verified.
    // They are attached only for the duration of the build so the payment
    // object does not retain signing material.
    try {
      builder.inputs.forEach((input, index) => {
        const parsedUtxo = watchtowerUtxoToCashscriptP2pkh(inputUtxos[index]!, wallet)
        if (parsedUtxo.template) input.template = parsedUtxo.template
      })

      this.signedTxHex = builder.build()
      return this.signedTxHex
    } finally {
      builder.inputs.forEach(input => {
        delete input.template
      })
    }
  }

  async verifyPayment() {
    if (!this?.preparedTx?.builder) throw JsonPaymentProtocolError('Transaction not prepared')

    // Bitcoin.com payment request doesnt seem to have verify payment
    if (this.source === JPPSourceTypes.BITCOIN_COM || this.source === JPPSourceTypes.ANYPAY) {
      this.preparedTx!.verified = true
      return
    }

    const unsignedTransaction = this?.preparedTx?.builder?.buildUnsigned()

    const requestOpts: JppRequestOpts = {
      url: this.parsed.paymentUrl,
      headers: { 'Content-Type': 'application/verify-payment' },
      data: {
        currency: this.parsed.currency,
        unsignedTransaction: unsignedTransaction,
        weightedSize: unsignedTransaction.length / 2, // tx hex in bytes
      },
      responseType: 'json',
    }

    if (this.source === JPPSourceTypes.BITPAY) {
      requestOpts.headers['Content-Type'] = 'application/payment-verification'
      requestOpts.headers['X-Paypro-Version'] = 2

      requestOpts.data = {
        chain: this.parsed.chain,
        transactions: [{
          tx: unsignedTransaction,
          weightedSize: unsignedTransaction.length/2,
        }],
        currency: this.parsed.currency,
      }
    } else if (this.source === JPPSourceTypes.WATCHTOWER) {
      if (!requestOpts.url.endsWith('/')) requestOpts.url += '/'
      requestOpts.url += 'verify/'
      requestOpts.headers['Content-Type'] = 'application/json'
      requestOpts.data = {
        raw_tx_hex: unsignedTransaction,
      }
    }

    try {
      const response = await axios.post(requestOpts.url, requestOpts.data, {
        headers: requestOpts.headers,
      })
      this.verifyRequest = requestOpts
      this.verifyResponse = response
      // @ts-expect-error axios responses have no error field, so this check never fires
      if (response?.error) throw new Error({ response })

      this.preparedTx!.verified = true
      return response
    } catch(caughtError) {
      const error = caughtError as JppErrorResponse
      console.error(error)
      if (typeof error?.response?.data === 'string') throw JsonPaymentProtocolError(error?.response?.data)
      if (typeof error?.response?.data?.error === 'string') throw JsonPaymentProtocolError(error?.response?.data?.error)
      if (typeof error?.response?.data?.msg === 'string') throw JsonPaymentProtocolError(error?.response?.data?.msg)
      throw error
    }
  }

  clearSigningState() {
    this.wallet = null
    this.preparedTx = null
    this.signedTxHex = null
  }

  async pay() {
    const signedTxHex = this.signPreparedTx()
    const transactions: [string] = [signedTxHex]
    const requestOpts: JppPayRequestOpts = {
      proxy: false,
      url: this.parsed.paymentUrl,
      headers: { 'Content-Type': 'application/payment' },
      data: {
        currency: this.parsed.currency,
        transactions: transactions,
      },
      responseType: 'json',
    }
 
    if (this.source === JPPSourceTypes.BITCOIN_COM || this.source === JPPSourceTypes.ANYPAY) {
      requestOpts.proxy = true
      requestOpts.headers ={
        'Content-Type': 'application/json',
        'Accept': 'application/json',
      }
      requestOpts.url = 'payment-requests/pay/'
      requestOpts.data = {
        payment_url: this.parsed.paymentUrl,
        raw_tx_hex: transactions[0],
        source: this.source,
      }
    } else if (this.source === JPPSourceTypes.BITPAY) {
      requestOpts.headers['Content-Type'] = 'application/payment'
      if (this.source === JPPSourceTypes.BITPAY) requestOpts.headers['X-Paypro-Version'] = 2
      requestOpts.data = {
        chain: this.parsed.chain,
        currency: this.parsed.currency,
        transactions: [{
          tx: transactions[0],
          weightedSize: transactions[0]?.length/2
        }],
      }
    } else if (this.source == JPPSourceTypes.WATCHTOWER) {
      if (!requestOpts.url.endsWith('/')) requestOpts.url += '/'
      requestOpts.url += 'pay/'
      requestOpts.headers['Content-Type'] = 'application/json'
      requestOpts.data = {
        raw_tx_hex: transactions[0],
      }
    }

    try {
      const watchtower: WatchtowerClient = new Watchtower()
      const response = await watchtower.BCH._api.post<JppPayResponse>(
        requestOpts.url,
        requestOpts.data,
        { headers: requestOpts.headers }
      )
      this.paymentRequest = requestOpts
      this.paymentResponse = response
      // @ts-expect-error axios responses have no error field, so this check never fires
      if (response?.error) throw new Error({ response })
      if (requestOpts.proxy && !response?.data?.success) throw JsonPaymentProtocolError(response?.data?.message)

      this.paymentAckMemo = response?.data?.memo || response?.data?.message
      this.transactions = transactions
      return response
    } catch(caughtError) {
      const error = caughtError as JppErrorResponse
      console.error(error)
      const txid = JSONPaymentProtocol.rawTxToHash(transactions[0])
      try {
        const exists = await JSONPaymentProtocol.txExists(txid)
        if (exists) {
          this.transactions = transactions
          this.paymentManuallyVerified = true
          console.warn('Payment failed but transaction exists')
          return
        }
      } catch(_error) {
        console.error(_error)
      }

      if (typeof error?.response?.data === 'string') throw JsonPaymentProtocolError(error?.response?.data)
      if (error?.response?.data?.message) throw JsonPaymentProtocolError(error?.response?.data?.message)
      if (Array.isArray(error?.response?.data?.non_field_errors) && error?.response?.data?.non_field_errors.length) {
        throw JsonPaymentProtocolError(error?.response?.data?.non_field_errors?.[0])
      }
      throw error
    }
  }

  static parseBitpayRequestData(data: BitPayRequestData | undefined): JppRequestData {
    const txInstruction = data?.instructions.find(instruction => instruction.type === 'transaction')
    return {
      time: data?.time,
      expires: data?.expires,
      memo: data?.memo,
      paymentUrl: data?.paymentUrl,
      paymentId: data?.paymentId,
      chain: data?.chain,
      network: data?.network,
      currency: data?.chain,
      requiredFeePerByte: txInstruction?.requiredFeeRate,
      outputs: txInstruction?.outputs?.map(output => ({
        description: output?.description,
        amount: output?.amount,
        address: isTokenAddress(output.address) ? output.address : toCashAddress(output?.address),
        token: !output?.token ? undefined : {
          amount: output.token?.amount,
          category: output.token?.category,
          nft: !output.token?.nft ? undefined : {
            capability: output.token.nft?.capability,
            commitment: output.token.nft?.commitment,
          }
        }
      })),
    }
  }

  static async fetch(paymentUri: string, opts?: JppOpts) {
    let link: URL | string = new URL(paymentUri)
    const paymentUrl = link
    const searchParams = Object.fromEntries(link.searchParams.entries())
    if (searchParams?.r) link = new URL(searchParams?.r)
    if (!JSONPaymentProtocol.isHttpsUrl(link)) {
      throw JsonPaymentProtocolError('Payment server must use HTTPS')
    }

    let method = 'get'
    let data: JppPaymentOption | undefined
    const headers: Record<string, string | number> = {
      Accept: 'application/payment-request',
    }
    const params: Record<string, string> = {}

    const jppSource = JPPSourceTypes.resolve(link)
    let proxy = false
    if (jppSource === JPPSourceTypes.BITCOIN_COM) {
      params.payment_url = String(link)
      link = 'payment-requests/fetch/'
      headers.Accept = 'application/json'
      proxy = true
    } else if (jppSource === JPPSourceTypes.BITPAY) {
      const paymentOptsResp = await axios.get<{ paymentOptions?: (JppPaymentOption | null | undefined)[] }>(
        String(link),
        { headers: {Accept: 'application/payment-options', 'X-Paypro-Version': 2 } }
      )
      if (!Array.isArray(paymentOptsResp?.data?.paymentOptions)) {
        throw JsonPaymentProtocolError('Unable to fetch payment options')
      }
      const bchOpt = paymentOptsResp?.data?.paymentOptions?.find(
        paymentOpt => paymentOpt?.chain === "BCH" && paymentOpt?.currency === "BCH"
      )
      if (!bchOpt) throw JsonPaymentProtocolError("Invoice does not accept BCH")

      method = 'post'
      data = bchOpt

      delete headers['Accept']
      headers['Content-Type'] = 'application/payment-request'
      headers['X-Paypro-Version'] = 2
    } else if (jppSource === JPPSourceTypes.WATCHTOWER) {
      headers.Accept = 'application/json'
    } else if (jppSource == JPPSourceTypes.ANYPAY) {
      headers['X-Currency'] = 'BCH'
    }

    let parsedData: JppRequestData
    if (jppSource === JPPSourceTypes.BITPAY) {
      const axiosInstance = axios.create({})
      axiosInstance.interceptors.request.use(config => {
        if (config?.headers?.[method]?.Accept) delete config.headers[method].Accept
        if (config?.headers?.[method]?.accept) delete config.headers[method].accept
        return config
      })
      const response = await axiosInstance.request<BitPayRequestData>({method: method, data: data, url: String(link), headers, params })
      parsedData = this.parseBitpayRequestData(response?.data)
      parsedData.currency = data?.currency
    } else {
      const watchtower: WatchtowerClient = new Watchtower()
      const response = await watchtower.BCH._api.request<JppRequestData>({method: method, data: data, url: String(link), headers, params })
      parsedData = response.data
      parsedData.paymentUrl = parsedData.payment_url || parsedData.paymentUrl
      parsedData.paymentId = parsedData.payment_id || parsedData.paymentId
      parsedData.requiredFeePerByte = parsedData.required_fee_per_byte || parsedData.requiredFeePerByte
      if (parsedData?.payment?.paid_at) {
        parsedData.payment.paidAt = parsedData?.payment?.paid_at
      }
      if (jppSource == JPPSourceTypes.ANYPAY) {
        parsedData.paymentUrl = String(link)
        parsedData.chain = 'BCH'
      }
      if (proxy && parsedData) {
        if (!parsedData.paymentId) {
          const splitPath = paymentUrl.pathname.split('/')	
          parsedData.paymentId = splitPath[splitPath.length-1]
        }
        parsedData.currency = parsedData.currency || 'BCH'
      }
    }
    return new JSONPaymentProtocol(parsedData, opts)
  }


  static getPaymentLink(paymentUri: string | URL) {
    try {
      let link = new URL(paymentUri)
      const searchParams = Object.fromEntries(link.searchParams.entries())
      link = new URL(String(searchParams?.r))
      if (!JSONPaymentProtocol.isHttpsUrl(link)) return null
      return link
    } catch(error) {
      console.error(error)
    }
    return null
  }

  static isValidPaymentLink(paymentUri: string | URL) {
    return Boolean(this.getPaymentLink(paymentUri))
  }

  static rawTxToHash(tx='') {
    return hashTransaction(hexToBin(tx))
  }

  static async getTxConfirmations(txid=''): Promise<TxConfirmations> {
    const response = await axios.get<{ details?: { txid?: string, confirmations?: number } }>(`https://watchtower.cash/api/transactions/${txid}/`).catch(console.log)
    if (response?.data?.details?.txid) {
      return {
        txid: response?.data?.details?.txid,
        confirmations: response?.data?.details?.confirmations,
      }
    }

    return axios.get<{ error?: string, txid?: string, confirmations?: number }>(
      `https://rest1.biggestfan.net/v2/rawtransactions/getRawTransaction/${txid}/`,
      { params: { verbose: true } },
    )
      .then(response => {
        if (response?.data?.error) return Promise.reject(new Error(response?.data?.error))
        return {
          txid: response?.data?.txid,
          confirmations: response?.data?.confirmations,
        }
      })
      .catch(error => {
        // response status for rate limit
        if (error?.response?.status !== 503) return Promise.reject(error)

        return axios.get<{ error?: string, details?: { txid?: string, confirmations?: number } }>(`https://api.fullstack.cash/v5/electrumx/tx/data/${txid}/`) 
          .then(response => {
            // @ts-expect-error axios responses have no success field, so this fallback always rejects
            if (!response?.success) return Promise.reject(new Error(response?.data?.error))
            return {
              txid: response?.data?.details?.txid,
              confirmations: response?.data?.details?.confirmations,
            }
          })
      })
  }

  static async txExists(txid='') {
    const result = await JSONPaymentProtocol.getTxConfirmations(txid).catch(console.error)
    return Boolean(result?.txid)
  }

  static async isTxConfirmed(txid='') {
    const result = await JSONPaymentProtocol.getTxConfirmations(txid).catch(console.error)
    return {
      exists: Boolean(result?.txid),
      confirmed: Boolean(Number(result?.confirmations) > 0),
    }
  }
}
