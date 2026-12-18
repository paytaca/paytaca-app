import { SignatureTemplate } from "cashscript";
import type { Artifact, Contract, ContractUnlocker, Output as CashscriptOutput, Recipient } from "cashscript";
import type { QLoadingUpdateOptions } from "quasar";
import type { IRpcNotification } from "rpc-websocket-client";
import { binToHex, lockingBytecodeToCashAddress } from "bitauth-libauth-v3";
import { calculateInputSize, createContractTransaction } from "src/utils/cashscript-utils";
import { getTxid, toTokenAddress } from "src/utils/crypto";
import { watchtowerUtxoToCashscript } from "src/utils/utxo-utils";
import { mockSignatureTemplate, TransactionBalancer, type TemplateUtxo } from "./transaction-utils";
import type { StablehedgeWallet, WatchtowerUtxo } from "./wallet";
import type { RedemptionContractApiData, TreasuryContractApiData } from "./interfaces";
import { StablehedgeRPC } from "./rpc";
import { getStablehedgeBackend } from "./api";
import { getTreasuryContractInstance } from "./treasury-contract";
import { getRedemptionContractInstance } from "./redemption-contract";

import { i18n } from "src/boot/i18n";

const { t: $t } = i18n.global

type UpdateLoadingCallback = (opts: QLoadingUpdateOptions) => unknown

export interface RedemptionContractTxStatus {
  id: number | undefined
  status: string | undefined
  txid: string | undefined
  message: string | undefined
  [key: string]: unknown
}

type PreparedUtxo = Omit<WatchtowerUtxo, 'tokenid' | 'amount'> & {
  tokenid?: string | null | undefined
  amount?: string | number | null | undefined
}
/**
 * @param {Object} opts 
 * @param {import("./wallet").StablehedgeWallet} opts.wallet
 * @param {Number} [opts.locktime]
 * @param {{satoshis:Number, category:?String, tokenAmount:?Number}[]} opts.amounts
 */
export async function prepareUtxos(opts: {
  wallet: StablehedgeWallet
  locktime?: number | undefined
  amounts: { satoshis: number, category?: string | null | undefined, tokenAmount?: number | null | undefined }[]
}) {
  const wallet = opts?.wallet
  /** @type {import("./wallet").WatchtowerUtxo[]} */
  const utxoSearchResults: PreparedUtxo[] = await Promise.all(
    opts.amounts.map(async (amountData) => {
      const utxo = await searchUtxo({
        wallet: opts?.wallet,
        ...amountData,
      })

      if (utxo) return utxo

      return {
        txid: '',
        vout: -1,
        address_path: '0/0',
        value: amountData?.satoshis,
        tokenid: amountData?.category,
        amount: amountData?.tokenAmount,
      }
    })
  )

  if (utxoSearchResults.every(result => result.txid && result.vout >= 0)) {
    return {
      success: true,
      utxos: utxoSearchResults,
    }
  }

  const txBuilder = new TransactionBalancer()

  for(const utxo of utxoSearchResults) {
    if (utxo.txid && utxo.vout >= 0) continue

    const address = wallet.getAddressAt({ path: utxo.address_path, token: Boolean(utxo.tokenid) })
    utxo.vout = txBuilder.outputs.length
    txBuilder.outputs.push({
      to: address,
      amount: BigInt(utxo.value),
      token: !utxo.tokenid ? undefined : {
        category: utxo.tokenid,
        amount: BigInt(utxo.amount as string | number),
      }
    } as CashscriptOutput)
  }

  const tokenCategories = utxoSearchResults
    .map(result => result?.tokenid)
    .filter((tokenid): tokenid is string => Boolean(tokenid))
    .filter((element, index, list) => list.indexOf(element) === index)

  const tokenUtxos = await Promise.all(
    tokenCategories.map(category => {
      return wallet.getUtxos(category)
        .then(result => {
          return { utxos: result, category: category }
        })
    })
  )

  for (const tokenUtxo of tokenUtxos) {
    const category = tokenUtxo.category
    for (const utxo of tokenUtxo.utxos) {
      const changeTokens = txBuilder.tokenChange(category)
      if (changeTokens >= 0n) break

      const wif = wallet.getPrivateKeyWifAt(utxo?.address_path)
      const cashscriptUtxo = watchtowerUtxoToCashscript(utxo) as TemplateUtxo
      console.log({ cashscriptUtxo })

      cashscriptUtxo.template = new SignatureTemplate(wif)
      txBuilder.inputs.push(cashscriptUtxo)
    }

    const changeTokens = txBuilder.tokenChange(category)
    if (changeTokens < 0n) return { success: false, error: 'insufficient-tokens', category: category }
    if (changeTokens > 0n) {
      txBuilder.outputs.push({
        to: wallet.getAddressAt({ path: '1/0', token: true }),
        amount: 1000n,
        token: { category: category, amount: changeTokens }
      })
    }
  }

  const bchUtxos = txBuilder.excessSats < 0n ? await wallet.getUtxos() : []
  for(const utxo of bchUtxos) {
    if (txBuilder.excessSats >= 0n) break
    const wif = wallet.getPrivateKeyWifAt(utxo?.address_path)
    const cashscriptUtxo = watchtowerUtxoToCashscript(utxo) as TemplateUtxo
    cashscriptUtxo.template = new SignatureTemplate(wif)
    console.log({ cashscriptUtxo })
    txBuilder.inputs.push(cashscriptUtxo)
  }

  if (txBuilder.excessSats < 0n) {
    return { success: false, error: 'insufficient-funds' }
  }

  if (txBuilder.excessSats > 546n) {
    const changeOutput = {
      to: wallet.getAddressAt({ path: '1/0', token: false }),
      amount: txBuilder.excessSats,
    }

    txBuilder.outputs.push(changeOutput)

    changeOutput.amount += txBuilder.excessSats
  }

  txBuilder.locktime = Number.isSafeInteger(opts?.locktime)
    ? opts?.locktime as number
    : await wallet.getBlockheight()

  const transaction = txBuilder.build()
  const txid = getTxid(transaction)

  const utxos = utxoSearchResults.map(utxo => {
    if (utxo.txid) return utxo

    utxo.txid = txid
    return utxo
  })

  return {
    success: true,
    transaction: transaction,
    utxos: utxos,
  }
}

/**
 * @param {Object} opts 
 * @param {import("./wallet").StablehedgeWallet} opts.wallet
 * @param {Number} opts.satoshis
 * @param {String} [opts.category]
 * @param {Number} [opts.tokenAmount]
 */
export async function searchUtxo(opts: {
  wallet: StablehedgeWallet
  satoshis: number
  category?: string | null | undefined
  tokenAmount?: number | null | undefined
}) {
  const wallet = opts?.wallet
  const utxos = await wallet.getUtxos(opts?.category || undefined)
  const utxo = utxos.find(utxo => {
    if (opts?.category) {
      if (opts?.category != utxo?.tokenid) return false
      if (parseFloat(String(opts?.tokenAmount)) != parseFloat(String(utxo?.amount))) return false
    }
    return parseInt(String(opts?.satoshis)) === parseInt(String(utxo?.value))
  })
  return utxo
}


/**
 * @param {Object} opts 
 * @param {Number} opts.id
 * @param {Boolean} opts.chipnet
 * @returns {Promise<{ id: Number, status: String, txid: String, message: String }>}
 */
export function getRedemptionContractTxStatus(opts: { id: number, chipnet?: boolean | undefined }): Promise<RedemptionContractTxStatus | undefined> {
  const backend = getStablehedgeBackend(opts?.chipnet)
  return backend.get(`stablehedge/redemption-contract-transactions/${opts?.id}/history_detail/`)
    .then(response => {
      const data = response?.data
      return {
        ...data,
        id: data?.id,
        status: data?.status,
        txid: data?.txid,
        message: data?.result_message,
      }
    })
    .catch(error => {
      if (error?.response?.status === 404) return Promise.resolve()
        return Promise.reject(error)
    })
}

/**
 * @param {Object} opts 
 * @param {Number} opts.id
 * @param {Boolean} opts.chipnet
 * @param {Number} opts.timeout
 * @returns {Promise<{ id: Number, status: String, txid: String, message: String }>}
 */
export async function waitRedemptionContractTx(opts: { id: number, chipnet?: boolean | undefined, timeout?: number | undefined }) {
  const results = await waitRedemptionContractTxs({
    ids: [opts?.id],
    chipnet: opts?.chipnet,
    timeout: opts?.timeout,
  })
  const result = results[0]
  if (result === 'timeout') throw result

  if (['success', 'failed'].includes(result?.status ?? '')) return result
}


/**
 * @param {Object} opts 
 * @param {Number[]} opts.ids
 * @param {Boolean} opts.chipnet
 * @param {Number} opts.timeout
 * @returns {Promise<{ id: Number, status: String, txid: String, message: String }[]>}
 */
export async function waitRedemptionContractTxs(opts: { ids: number[], chipnet?: boolean | undefined, timeout?: number | undefined }): Promise<(RedemptionContractTxStatus | 'timeout')[]> {
  /**
   * @type {Function[]} resolve or reject functions of manually created promises,
   *  will call them all at the end of function to handle unresolved promises
   *  which might cause memory leaks */
  const promiseCleanupCallbacks: ((reason?: unknown) => void)[] = []
  const stablehedgeRpc = new StablehedgeRPC({ chipnet: opts?.chipnet })

  try {
    const txStatusResults: { id: number, data: RedemptionContractTxStatus | null | undefined }[] = opts?.ids.map(id => {
      return { id: id, data: null }
    })
    const allResolved = () => txStatusResults.every(result => Boolean(result.data?.id))
  
    const timeoutDuration = parseInt(String(opts?.timeout)) || 60 * 1000
    const timeoutPromise = new Promise((resolve, reject) => {
      setTimeout(resolve, timeoutDuration)
      promiseCleanupCallbacks.push(reject)
    })
  
    const eventName = 'redemption_contract_tx_result'

    stablehedgeRpc.connect()

    const connectPromise = new Promise<void>((resolve, reject) => {
      stablehedgeRpc.client.onOpen(async () => {
        txStatusResults.map(async result => {
          const eventParams = { id: parseInt(String(result.id)) }
          await stablehedgeRpc.client.call('subscribe', [eventName, eventParams])
            .catch(console.error)
          resolve()
        })
      })
    })
  
    const websocketListenerPromise = new Promise<void>((resolve, reject) => {
      promiseCleanupCallbacks.push(reject)
      const notificationHandler = (notification: IRpcNotification & { event?: string, data?: Partial<RedemptionContractTxStatus> }) => {
        const notificationEvent = notification?.event
        const data = notification?.data
        if (notificationEvent !== eventName) return
  
        const parseEventData = {
          ...data,
          id: data?.id,
          status: data?.status,
          txid: data?.txid,
          message: data?.message,
        }
        txStatusResults.forEach(result => {
          if (result?.id != data?.id) return
          result.data = parseEventData
        })
  
        if (allResolved()) resolve()
      }
  
      stablehedgeRpc.client.onNotification = [notificationHandler]
      stablehedgeRpc.client.onOpen(() => {
        txStatusResults.forEach(result => {
          const eventParams = { id: parseInt(String(result.id)) }
          stablehedgeRpc.client.call('subscribe', [eventName, eventParams])
        })
      })
    })

    const apiFetch = () => new Promise<void>((resolve, reject) => {
      promiseCleanupCallbacks.push(reject)

      const apiFetchPromises = txStatusResults.map(async result => {
        const id = result?.id
        const apiResult = await getRedemptionContractTxStatus({ id, chipnet: opts?.chipnet })
        if (!['success', 'failed'].includes(apiResult?.status ?? '')) return
        txStatusResults.forEach(result => {
          if (result?.id != id) return
          result.data = apiResult
        })
      })
      Promise.allSettled(apiFetchPromises).then(() => {
        if (allResolved()) resolve()
      })
    })

    /**
     * We do fetch only after the websocket listener has finished subscribing.
     * 
     * This is to prevent cases where the fetch finishes and server fires the event
     * all before the websocket has finished event subscription.
     * 
     * When this happens the fetch result is outdated
     * while the websocket listener has missed the event being fired.
     */
    const connectAndApiFetchPromise = connectPromise.catch(console.error).then(() => apiFetch())

    console.log('Racing promises')
    console.log([
      timeoutPromise,
      websocketListenerPromise,
      connectAndApiFetchPromise,
    ])
    await Promise.race([
      timeoutPromise,
      websocketListenerPromise,
      connectAndApiFetchPromise,
    ])

    return txStatusResults.map(result => result?.data || 'timeout')
  } finally {
    promiseCleanupCallbacks?.forEach(func => func?.())
    stablehedgeRpc.disconnect()
  }
}

/**
 * @callback UpdateLoadingCallback
 * @param {import("quasar").QLoadingUpdateOptions} opts
 * @returns {UpdateLoadingCallback}
 */

/**
 * 
 * @param {Object} opts 
 * @param {Number} [opts.locktime]
 * @param {import("./wallet").StablehedgeWallet} opts.wallet
 * @param {import("src/wallet/stablehedge/interfaces").RedemptionContractApiData} opts.redemptionContract
 * @param {UpdateLoadingCallback} [opts.updateLoading]
 */
export async function consolidateToReserveUtxo(opts: {
  locktime?: number | undefined
  wallet: StablehedgeWallet
  redemptionContract: RedemptionContractApiData
  updateLoading?: UpdateLoadingCallback | undefined
}) {
  const updateLoading = typeof opts?.updateLoading === 'function'
    ? opts?.updateLoading
    : () => {}

  const wallet = opts?.wallet
  const apiBackend = wallet.apiBackend
  const redemptionContract = opts?.redemptionContract
  const tokenCategory = redemptionContract.fiat_token.category

  updateLoading({ message: $t('FetchingLocktime') })
  const locktime = Number.isSafeInteger(opts?.locktime)
    ? opts?.locktime as number
    : await wallet.getBlockheight()

  updateLoading({ message: $t('FetchingContractArtifact') })
  const contract = await getRedemptionContractInstance({ redemptionContract })

  updateLoading({ message: $t('FetchingUtxos') })
  const addressParam = encodeURIComponent(contract.address)
  const tokenAddressParam = encodeURIComponent(contract.tokenAddress)

  const bchUtxosResp = await apiBackend.get(`utxo/bch/${addressParam}/`)
  /** @type {import("src/wallet/stablehedge/wallet").WatchtowerUtxo[]} */
  const bchUtxos: WatchtowerUtxo[] = bchUtxosResp.data?.utxos

  const fiatTokenUtxosResp = await apiBackend.get(`utxo/ct/${tokenAddressParam}/${tokenCategory}/`)
  /** @type {import("src/wallet/stablehedge/wallet").WatchtowerUtxo[]} */
  const fiatTokenUtxos: WatchtowerUtxo[] = fiatTokenUtxosResp.data?.utxos.filter((utxo: WatchtowerUtxo) => utxo?.tokenid === tokenCategory)
  if (!bchUtxos.length || !fiatTokenUtxos.length) throw $t('NoUtxoFound')

  updateLoading({ message: $t('FetchingAndSigningAuthToken') })
  const signedAuthKey = await wallet.fetchSignedAuthkey({
    locktime: locktime,
    authTokenId: redemptionContract?.auth_token_id,
  })
  if (typeof signedAuthKey === 'string') throw signedAuthKey
  const signedAuthKeyTokenDetails = {
    category: binToHex(signedAuthKey.source.token.category),
    amount: signedAuthKey.source.token.amount,
    nft: {
      capability: signedAuthKey.source.token.nft.capability,
      commitment: binToHex(signedAuthKey.source.token.nft.commitment),
    }
  }
  const mockAuthkeySignatureTemplate = mockSignatureTemplate(signedAuthKey.signatureData)

  const unlocker = contract.unlock.unlockWithNft!(false) as ContractUnlocker
  const inputSize = calculateInputSize(unlocker)
  const txBuilder = new TransactionBalancer({ inputSizeCalculator: () => inputSize })
  txBuilder.inputs.push(
    ...bchUtxos.map(watchtowerUtxoToCashscript) as TemplateUtxo[],
    ...fiatTokenUtxos.map(watchtowerUtxoToCashscript) as TemplateUtxo[],
  )
  txBuilder.outputs.push({
    to: contract.tokenAddress,
    amount: 1000n,
    token: { category: redemptionContract.fiat_token.category, amount: 0n },
  })

  txBuilder.inputs.splice(1, 0, {
    txid: binToHex(signedAuthKey.input.outpointTransactionHash),
    vout: signedAuthKey.input.outpointIndex,
    satoshis: signedAuthKey.source.valueSatoshis,
    token: signedAuthKeyTokenDetails,
    template: mockAuthkeySignatureTemplate,
  });
  const authTokenAddressResult = lockingBytecodeToCashAddress({
    bytecode: signedAuthKey.output.lockingBytecode,
    prefix: wallet.isChipnet ? 'bchtest' : 'bitcoincash',
    tokenSupport: true,
  })
  if (typeof authTokenAddressResult === 'string') throw new Error(authTokenAddressResult)
  const authTokenAddress = authTokenAddressResult.address
  txBuilder.outputs.splice(1, 0, {
    to: authTokenAddress,
    amount: signedAuthKey.source.valueSatoshis,
    token: signedAuthKeyTokenDetails,
  });

  if (txBuilder.excessSats < 0) throw $t('InsufficientBalance')

  txBuilder.outputs[0]!.amount += txBuilder.excessSats

  const tokenChange = txBuilder.tokenChange(redemptionContract.fiat_token.category)
  txBuilder.outputs[0]!.token!.amount += tokenChange

  const transaction = createContractTransaction({
    contract, unlocker, inputs: txBuilder.inputs, outputs: txBuilder.outputs, locktime,
  })

  console.log({ transaction, locktime })

  return transaction
}

/**
 * Only supports BCH for now
 * 
 * @param {Object} opts 
 * @param {Number} [opts.locktime]
 * @param {import("./wallet").StablehedgeWallet} opts.wallet
 * @param {import("src/wallet/stablehedge/interfaces").TreasuryContractApiData} opts.treasuryContract
 * @param {import("cashscript").Recipient[]} opts.recipients
 * @param {UpdateLoadingCallback} [opts.updateLoading]
 */
export async function createTreasuryContractTransaction(opts: {
  locktime?: number | undefined
  wallet: StablehedgeWallet
  treasuryContract: TreasuryContractApiData
  recipients: Recipient[]
  updateLoading?: UpdateLoadingCallback | undefined
}) {
  const updateLoading = typeof opts?.updateLoading === 'function'
    ? opts?.updateLoading
    : () => {}

  const wallet = opts?.wallet
  const treasuryContract = opts?.treasuryContract

  updateLoading({ message: $t('FetchingLocktime') })
  const locktime = Number.isSafeInteger(opts?.locktime)
    ? opts?.locktime as number
    : await wallet.getBlockheight()

  updateLoading({ message: $t('FetchingContractArtifact') })
  const contract = await getTreasuryContractInstance({ treasuryContract })

  updateLoading({ message: $t('FetchingAndSigningAuthToken') })
  const signedAuthKey = await wallet.fetchSignedAuthkey({
    locktime: locktime,
    authTokenId: treasuryContract?.auth_token_id,
  })
  if (typeof signedAuthKey === 'string') throw signedAuthKey
  const signedAuthKeyTokenDetails = {
    category: binToHex(signedAuthKey.source.token.category),
    amount: signedAuthKey.source.token.amount,
    nft: {
      capability: signedAuthKey.source.token.nft.capability,
      commitment: binToHex(signedAuthKey.source.token.nft.commitment),
    }
  }
  const mockAuthkeySignatureTemplate = mockSignatureTemplate(signedAuthKey.signatureData)

  if (opts?.recipients?.find(output => output?.token)) {
    throw $t('Sending tokens not supported')
  }

  const addressParam = encodeURIComponent(treasuryContract?.address)
  updateLoading({ message: $t('FetchingUtxos') })
  const utxosResp = await wallet.apiBackend.get(`utxo/bch/${addressParam}/`)
  /** @type {import('src/wallet/stablehedge/wallet').WatchtowerUtxo[]} */
  const utxos: WatchtowerUtxo[] = utxosResp?.data?.utxos
  const bchUtxos = utxos.filter(utxo => !utxo?.tokenid)

  if (!bchUtxos.length) throw $t('NoUtxoFound')

  updateLoading({ message: $t('BuildingTransaction') })
  const unlocker = contract.unlock.unlockWithNft!(false) as ContractUnlocker
  const inputSize = calculateInputSize(unlocker)
  const txBuilder = new TransactionBalancer({ inputSizeCalculator: () => inputSize })
  txBuilder.outputs.push(...opts.recipients)

  for(var i = 0; i < bchUtxos?.length; i++) {
    const utxo = bchUtxos[i]!
    if (txBuilder.excessSats > 0) break
    txBuilder.inputs.push({ txid: utxo?.txid, vout: utxo?.vout, satoshis: BigInt(utxo?.value) })
  }

  txBuilder.inputs.splice(1, 0, {
    txid: binToHex(signedAuthKey.input.outpointTransactionHash),
    vout: signedAuthKey.input.outpointIndex,
    satoshis: signedAuthKey.source.valueSatoshis,
    token: signedAuthKeyTokenDetails,
    template: mockAuthkeySignatureTemplate,
  });
  const authTokenAddressResult = lockingBytecodeToCashAddress({
    bytecode: signedAuthKey.output.lockingBytecode,
    prefix: wallet.isChipnet ? 'bchtest' : 'bitcoincash',
    tokenSupport: true,
  })
  if (typeof authTokenAddressResult === 'string') throw new Error(authTokenAddressResult)
  const authTokenAddress = authTokenAddressResult.address
  txBuilder.outputs.splice(1, 0, {
    to: authTokenAddress,
    amount: signedAuthKey.source.valueSatoshis,
    token: signedAuthKeyTokenDetails,
  });

  if (txBuilder.excessSats < 0n) {
    console.error('Not enough balance', txBuilder)
    throw $t('NotEnoughForSendAmount')
  }
  if (txBuilder.excessSats > 546n) {
    const changeOutput = {
      to: contract.address,
      amount: txBuilder.excessSats,
    }

    txBuilder.outputs.push(changeOutput)

    changeOutput.amount += txBuilder.excessSats
  }

  const transaction = createContractTransaction({
    contract, unlocker, inputs: txBuilder.inputs, outputs: txBuilder.outputs, locktime,
  })
  console.log({ locktime, transaction, txBuilder })

  return transaction
}


/**
 * Only supports BCH for now
 * 
 * @param {Object} opts 
 * @param {Number} [opts.locktime]
 * @param {import("./wallet").StablehedgeWallet} opts.wallet
 * @param {String} opts.recipientAddress
 * @param {import("src/wallet/stablehedge/interfaces").TreasuryContractApiData} [opts.treasuryContract]
 * @param {import("src/wallet/stablehedge/interfaces").RedemptionContractApiData} [opts.redemptionContract]
 * @param {import("cashscript").Recipient[]} opts.recipients
 * @param {UpdateLoadingCallback} [opts.updateLoading]
 */
export async function sweepContractWithAuthToken(opts: {
  locktime?: number | undefined
  wallet: StablehedgeWallet
  recipientAddress: string
  treasuryContract?: TreasuryContractApiData | undefined
  redemptionContract?: RedemptionContractApiData | undefined
  recipients?: Recipient[] | undefined
  updateLoading?: UpdateLoadingCallback | undefined
}) {
  console.log({opts}, opts?.redemptionContract)
  const updateLoading = typeof opts?.updateLoading === 'function'
  ? opts?.updateLoading
  : () => {}

  const wallet = opts?.wallet
  const apiBackend = wallet.apiBackend
  const recipientAddress = opts?.recipientAddress
  const recipientTokenAddress = toTokenAddress(opts?.recipientAddress)

  let contract: Contract<Artifact>, authTokenId: string
  if (opts?.treasuryContract) {
    contract = await getTreasuryContractInstance({ treasuryContract: opts.treasuryContract })
    authTokenId = opts?.treasuryContract?.auth_token_id
  } else if (opts?.redemptionContract) {
    contract = await getRedemptionContractInstance({ redemptionContract: opts.redemptionContract })
    authTokenId = opts?.redemptionContract?.auth_token_id
  } else {
    throw new Error('No contract data provided')
  }

  updateLoading({ message: $t('FetchingLocktime') })
  const locktime = Number.isSafeInteger(opts?.locktime)
    ? opts?.locktime as number
    : await wallet.getBlockheight()

  updateLoading({ message: $t('FetchingAndSigningAuthToken') })
  const signedAuthKey = await wallet.fetchSignedAuthkey({
    locktime: locktime,
    authTokenId: authTokenId,
  })
  if (typeof signedAuthKey === 'string') throw signedAuthKey
  const signedAuthKeyTokenDetails = {
    category: binToHex(signedAuthKey.source.token.category),
    amount: signedAuthKey.source.token.amount,
    nft: {
      capability: signedAuthKey.source.token.nft.capability,
      commitment: binToHex(signedAuthKey.source.token.nft.commitment),
    }
  }
  const mockAuthkeySignatureTemplate = mockSignatureTemplate(signedAuthKey.signatureData)
  

  updateLoading({ message: $t('FetchingUtxos') })
  const addressParam = encodeURIComponent(contract.address)
  const tokenAddressParam = encodeURIComponent(contract.tokenAddress)

  const bchUtxosResp = await apiBackend.get(`utxo/bch/${addressParam}/`)
  /** @type {import("src/wallet/stablehedge/wallet").WatchtowerUtxo[]} */
  const bchUtxos: WatchtowerUtxo[] = bchUtxosResp.data?.utxos

  const fiatTokenUtxosResp = await apiBackend.get(`utxo/ct/${tokenAddressParam}/`)
  /** @type {import("src/wallet/stablehedge/wallet").WatchtowerUtxo[]} */
  const tokenUtxos: WatchtowerUtxo[] = fiatTokenUtxosResp.data?.utxos

  if (!bchUtxos?.length && !tokenUtxos?.length) throw $t('NoUtxoFound')
  const nftUtxos = tokenUtxos.filter(utxo => utxo?.tokenid && utxo?.capability)
  const ftUtxos = tokenUtxos.filter((utxo): utxo is WatchtowerUtxo & { tokenid: string } => Boolean(utxo?.tokenid && !utxo?.capability))

  updateLoading({ message: $t('BuildingTransaction') })
  const unlocker = contract.unlock.unlockWithNft!(false) as ContractUnlocker
  const inputSize = calculateInputSize(unlocker)
  const txBuilder = new TransactionBalancer({ inputSizeCalculator: () => inputSize })

  txBuilder.inputs.push(...bchUtxos.map(watchtowerUtxoToCashscript) as TemplateUtxo[])
  txBuilder.inputs.push(...ftUtxos.map(watchtowerUtxoToCashscript) as TemplateUtxo[])
  const ftUtxoCategories = ftUtxos.map(utxo => utxo?.tokenid)
    .filter((element, index, list) => list.indexOf(element) === index)

  for (const tokenid of ftUtxoCategories) {
    const tokenChange = txBuilder.tokenChange(tokenid)
    if (tokenChange <= 0n) continue

    txBuilder.outputs.push({
      to: recipientTokenAddress,
      amount: 1000n,
      token: { category: tokenid, amount: tokenChange }
    })
  }

  for(const nftUtxo of nftUtxos) {
    const cashscriptUtxo = watchtowerUtxoToCashscript(nftUtxo) as TemplateUtxo
    txBuilder.inputs.push(cashscriptUtxo)
    txBuilder.outputs.push({
      to: recipientTokenAddress,
      amount: cashscriptUtxo.satoshis,
      token: cashscriptUtxo.token,
    } as CashscriptOutput)
  }

  const authTokenInput = {
    txid: binToHex(signedAuthKey.input.outpointTransactionHash),
    vout: signedAuthKey.input.outpointIndex,
    satoshis: signedAuthKey.source.valueSatoshis,
    token: signedAuthKeyTokenDetails,
    template: mockAuthkeySignatureTemplate,
  }
  const authTokenAddressResult = lockingBytecodeToCashAddress({
    bytecode: signedAuthKey.output.lockingBytecode,
    prefix: wallet.isChipnet ? 'bchtest' : 'bitcoincash',
    tokenSupport: true,
  })
  if (typeof authTokenAddressResult === 'string') throw new Error(authTokenAddressResult)
  const authTokenAddress = authTokenAddressResult.address
  const authTokenOutput = {
    to: authTokenAddress,
    amount: signedAuthKey.source.valueSatoshis,
    token: signedAuthKeyTokenDetails,
  }

  txBuilder.inputs.splice(1, 0, authTokenInput);
  txBuilder.outputs.splice(1, 0, authTokenOutput);

  if (txBuilder.excessSats < 0n) throw $t('InsufficientBalance')

  if (txBuilder.excessSats > 546n) {
    const changeOutput = {
      to: recipientAddress,
      amount: txBuilder.excessSats,
    }

    txBuilder.outputs.push(changeOutput)

    changeOutput.amount += txBuilder.excessSats
  }

  /**
   * In cases where only BCH is swept and no cashtokens,
   * there are no outputs when the authtoken output is added in the list
   * since the change output is always all the BCH swept.
   * 
   * This results in the auth token being added before the change output
   * causing it to be in index 0 when it's supposed to be in index 1
   */
  if (txBuilder.outputs.indexOf(authTokenOutput) != 1) {
    txBuilder.outputs = txBuilder.outputs.filter(output => output !== authTokenOutput)
    txBuilder.outputs.splice(1, 0, authTokenOutput);
  }

  const transaction = createContractTransaction({
    contract, unlocker, inputs: txBuilder.inputs, outputs: txBuilder.outputs, locktime,
  })

  console.log({ transaction, locktime })
  return transaction
}