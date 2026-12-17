import { i18n } from 'src/boot/i18n'

const { t: $t } = i18n.global

const STABLEHEDGE_TX_ATTRIBUTE_META_KEY = 'stablehedge_transaction'

interface StablehedgeTxAttribute {
  key: string
  value: string | StablehedgeTxMeta
  description?: string
}

interface StablehedgeTxMeta {
  id?: number
  redemptionContract?: string
  redemption_contract?: string
  transactionType?: string
  transaction_type?: string
  price?: number
  currency?: string
  satoshis?: number
  amount?: number
}

interface StablehedgeHistoryApiData {
  id: number
  redemption_contract_address: string
  status: 'pending' | 'success' | 'failed'
  transaction_type: 'inject' | 'deposit' | 'redeem'
  category: string
  price_value: number
  satoshis: number
  amount: number
  fee_sats: number
  txid: string
  result_message: string
  resolved_at: string | null
  created_at: string
}

/**
 * @param {Object} txRecord
 * @param {{ key:String, value:String, description?:String }[]} txRecord.attributes
 */
export function extractStablehedgeTxData(txRecord: { attributes?: StablehedgeTxAttribute[] | null } | null | undefined) {
  const attribute = txRecord?.attributes?.find(attr => {
    return attr.key === STABLEHEDGE_TX_ATTRIBUTE_META_KEY
  })
  if (!attribute) return

  return parseStablehedgeTxData(attribute.value)
}

/**
 * @param {String | Object} data
 */
export function parseStablehedgeTxData(data: string | StablehedgeTxMeta | null | undefined) {
  const result: {
    id: number | undefined
    redemptionContract: string | undefined
    transactionType: string | undefined
    transactionTypeText: string | undefined
    price: number | undefined
    currency: string | undefined
    satoshis: number | undefined
    amount: number | undefined
    bch: number
  } = {
    id: 0,
    redemptionContract: '',
    transactionType: '',
    transactionTypeText: '',
    price: 0,
    currency: '',
    satoshis: 0,
    amount: 0,
    bch: 0,
  }
  let _parsedData: StablehedgeTxMeta | null | undefined = {}
  if (typeof data === 'string') {
    try {
      _parsedData = JSON.parse(data)
    } catch {
      return
    }
  } else {
    _parsedData = data
  }

  result.id = _parsedData?.id
  result.redemptionContract = _parsedData?.redemptionContract || _parsedData?.redemption_contract
  result.transactionType = _parsedData?.transactionType || _parsedData?.transaction_type
  result.transactionTypeText = parseTransactionTypeText(result.transactionType)
  result.price = _parsedData?.price
  result.currency = _parsedData?.currency
  result.satoshis = _parsedData?.satoshis
  result.amount = _parsedData?.amount
  result.bch = Number(result.satoshis) / 10 ** 8

  const txType = result.transactionType
  if (txType === 'inject' || txType === 'deposit') {
    result.satoshis = Math.abs(Number(result.satoshis)) * -1
    result.bch = Math.abs(result.bch) * -1
  } else if (txType === 'redeem') {
    result.amount = Math.abs(Number(result.amount)) * -1
  }

  return result
}


export function parseTransactionTypeText(transactionType='') {
  switch(transactionType) {
    case('inject'):
      return $t('Inject')
    case('deposit'):
      return $t('Deposit')
    case('redeem'):
      return $t('Redeem')
  }
}

/**
 * @param {Object} data
 * @param {Number} data.id
 * @param {String} data.redemption_contract_address
 * @param {'pending' | 'success' | 'failed'} data.status
 * @param {'inject' | 'deposit' | 'redeem'} data.transaction_type
 * @param {String} data.category
 * @param {Number} data.price_value
 * @param {Number} data.satoshis
 * @param {Number} data.amount
 * @param {Number} data.fee_sats
 * @param {String} data.txid
 * @param {String} data.result_message
 * @param {String} data.resolved_at
 * @param {String} data.created_at
 */
export function parseStablehedgeHistory(data?: StablehedgeHistoryApiData) {
  const timestamp = Number(new Date((data?.resolved_at || data?.created_at) as string))
  const txType = data?.transaction_type
  const bch = Number(data?.satoshis) / 10 ** 8
  const fee = Number(data?.fee_sats) / 10 ** 8

  return {
    id: data?.id,
    redemptionContractAddress: data?.redemption_contract_address,
    status: data?.status,
    txType: txType,
    txTypeText: parseTransactionTypeText(txType) || txType,
    category: data?.category,
    priceValue: data?.price_value,
    bch: bch,
    amount: data?.amount,
    fee: fee,
    txid: data?.txid,
    resultMessage: data?.result_message,
    timestamp: timestamp,
  }
}
