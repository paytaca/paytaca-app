import {
  CashAddressType,
  binToHex,
  decodeCashAddress,
  encodeCashAddress,
  hash160,
  hexToBin,
  secp256k1,
} from 'bitauth-libauth-v3'

export const VAULT_CONTRACT_TYPE = 'p2sh32'
const GENERAL_PROTOCOLS_ORACLE_PUBKEY = '02d09db08af1ff4e8453919cc866a4be427d7bfe18f2c05e5444c196fcf6fd2818'
export const VAULT_ORACLES = Object.freeze([
  Object.freeze({
    id: 'general-protocols',
    name: 'General Protocols',
    feed: 'BCH/USD',
    url: `https://oracles.cash/oracles/${GENERAL_PROTOCOLS_ORACLE_PUBKEY}`,
    publicKey: GENERAL_PROTOCOLS_ORACLE_PUBKEY,
  }),
])
export const VAULT_ORACLE = VAULT_ORACLES[0]
export const VAULT_ORACLE_PUBKEY = VAULT_ORACLE.publicKey
export const TIME_DEPOSIT_MIN_DURATION_SECONDS = 10 * 60
export const TIME_DEPOSIT_MAX_DURATION_SECONDS = 7 * 365 * 24 * 60 * 60
export const TIME_DEPOSIT_CONFIRMATION_DURATION_SECONDS = 30 * 24 * 60 * 60

export const VAULT_TEMPLATES = [
  {
    id: 'transfer-with-timeout',
    version: '1',
    nameKey: 'TransferWithTimeout',
    descriptionKey: 'TransferWithTimeoutDescription',
    nameFallback: 'Transfer with timeout',
    descriptionFallback: 'You send BCH into a contract. The recipient can claim it at any time; if they do not, you can take it back after the date you choose.',
    icon: 'mdi-swap-horizontal',
    color: 'primary',
    fields: [
      { key: 'recipient', kind: 'address', required: true, labelKey: 'RecipientAddress' },
      { key: 'recipientPubkey', kind: 'pubkey', required: false, labelKey: 'RecipientPublicKey' },
      { key: 'timeoutAt', kind: 'datetime-local', required: true, labelKey: 'ReclaimAfter' },
    ],
  },
  {
    id: 'time-deposit',
    version: '1',
    nameKey: 'TimeDeposit',
    descriptionKey: 'TimeDepositDescription',
    nameFallback: 'Time lock vault',
    descriptionFallback: 'You lock BCH in a contract under your wallet\'s control. It can only be withdrawn after the maturity date you choose.',
    icon: 'mdi-calendar-lock',
    color: 'indigo',
    fields: [
      { key: 'maturityAt', kind: 'datetime-local', required: true, labelKey: 'MaturityDate' },
    ],
  },
  {
    id: 'hodl-vault',
    version: '1',
    nameKey: 'HodlVault',
    descriptionKey: 'HodlVaultDescription',
    nameFallback: 'HODL vault',
    descriptionFallback: 'You lock BCH in a contract. It can only be withdrawn after a trusted price oracle reports BCH at or above your target price.',
    icon: 'mdi-lock-clock',
    color: 'deep-purple',
    oracle: VAULT_ORACLE,
    fields: [
      { key: 'priceUsd', kind: 'fiat', required: true, labelKey: 'PriceTargetUSD' },
    ],
  },
]

export function getVaultTemplateVersions(templateId) {
  return VAULT_TEMPLATES
    .filter((template) => template.id === templateId)
    .map((template) => template.version)
    .sort((a, b) => String(b).localeCompare(String(a), undefined, { numeric: true }))
}

export function getLatestVaultTemplateVersion(templateId) {
  return getVaultTemplateVersions(templateId)[0]
}

export function getVaultTemplate(templateId, templateVersion = getLatestVaultTemplateVersion(templateId)) {
  return VAULT_TEMPLATES.find(
    (template) => template.id === templateId && template.version === String(templateVersion)
  )
}

function networkPrefix(isChipnet) {
  return isChipnet ? 'bchtest' : 'bitcoincash'
}

export function pkhToAddress(pkh, isChipnet) {
  return encodeCashAddress({ prefix: networkPrefix(isChipnet), type: CashAddressType.p2pkh, payload: hexToBin(pkh) }).address
}

export function addressToPkh(address, isChipnet) {
  const decoded = decodeCashAddress(String(address || '').trim())
  if (typeof decoded === 'string') throw new Error('Invalid BCH address')
  if (decoded.prefix !== networkPrefix(isChipnet)) {
    throw new Error(`Address must use the ${networkPrefix(isChipnet)} prefix`)
  }
  if (decoded.type !== CashAddressType.p2pkh) {
    throw new Error('Address must be a P2PKH address')
  }
  if (decoded.payload.length !== 20) throw new Error('Invalid BCH address payload')
  return binToHex(decoded.payload)
}

export function pubkeyToPkh(pubkey) {
  const value = String(pubkey || '').trim().toLowerCase()
  // Compressed keys only: transfer-with-timeout hashes the recipient pubkey
  // in-contract, so an uncompressed key would derive a different pkh there.
  if (!/^(02|03)[0-9a-f]{64}$/.test(value)) {
    throw new Error('Invalid public key')
  }
  const bytes = hexToBin(value)
  if (!secp256k1.validatePublicKey(bytes)) {
    throw new Error('Public key is not a valid curve point')
  }
  return binToHex(hash160(bytes))
}

export function buildContractArgs(templateId, templateVersion, params) {
  const key = `${templateId}@${templateVersion}`
  switch (key) {
    case 'transfer-with-timeout@1':
      return [hexToBin(params.sender), hexToBin(params.recipient), BigInt(params.timeout)]
    case 'time-deposit@1':
      return [hexToBin(params.owner_pk), BigInt(params.unlock_time)]
    case 'hodl-vault@1':
      return [
        hexToBin(params.owner_pk),
        hexToBin(params.oracle_pk),
        BigInt(params.min_timestamp),
        BigInt(params.price_target),
      ]
    default:
      throw new Error(`Unsupported vault template: ${key}`)
  }
}

export function buildTemplateParams(templateId, templateVersion, values, { pubkey, pkh, isChipnet }) {
  const key = `${templateId}@${templateVersion}`
  switch (key) {
    case 'transfer-with-timeout@1': {
      const timeout = Math.floor(new Date(values.timeoutAt).getTime() / 1000)
      if (!Number.isFinite(timeout) || timeout <= 0) throw new Error('Choose a reclaim date')
      if (timeout * 1000 <= Date.now()) throw new Error('Choose a reclaim date in the future')
      if (timeout > 0xffffffff) throw new Error('Reclaim date is too far in the future')
      const recipientPubkey = String(values.recipientPubkey || '').trim().toLowerCase()
      const recipientFromPubkey = recipientPubkey ? pubkeyToPkh(recipientPubkey) : null
      const recipientFromAddress = values.recipient ? addressToPkh(values.recipient, isChipnet) : null
      if (recipientFromPubkey && recipientFromAddress && recipientFromPubkey !== recipientFromAddress) {
        throw new Error('Recipient public key does not match the recipient address')
      }
      const recipient = recipientFromPubkey || recipientFromAddress
      if (!recipient) throw new Error('Enter a recipient address')
      return {
        sender: pkh,
        recipient,
        timeout,
        ...(recipientPubkey ? { recipient_pubkey: recipientPubkey } : {}),
      }
    }
    case 'time-deposit@1': {
      const unlockTime = Math.floor(new Date(values.maturityAt).getTime() / 1000)
      if (!Number.isFinite(unlockTime) || unlockTime <= 0) throw new Error('Choose a maturity date')
      const duration = unlockTime - Math.floor(Date.now() / 1000)
      if (duration < TIME_DEPOSIT_MIN_DURATION_SECONDS) {
        throw new Error('Maturity date must be at least 10 minutes in the future')
      }
      if (duration > TIME_DEPOSIT_MAX_DURATION_SECONDS) {
        throw new Error('Maturity date must be at most 7 years in the future')
      }
      if (unlockTime > 0xffffffff) throw new Error('Maturity date is too far in the future')
      if (!pubkey) throw new Error('Owner public key is unavailable')
      const ownerPk = String(pubkey).trim().toLowerCase()
      pubkeyToPkh(ownerPk)
      return { owner_pk: ownerPk, unlock_time: unlockTime }
    }
    case 'hodl-vault@1': {
      const price = Number(values.priceUsd)
      if (!Number.isFinite(price) || price <= 0) throw new Error('Enter a price target')
      return {
        owner_pk: pubkey,
        oracle_pk: VAULT_ORACLE_PUBKEY,
        min_timestamp: Math.floor(Date.now() / 1000) - 3600,
        price_target: Math.round(price * 100),
      }
    }
    default:
      throw new Error(`Unsupported vault template: ${key}`)
  }
}

export function formatTimestamp(seconds, locale) {
  return new Date(Number(seconds) * 1000).toLocaleString(locale, { timeZoneName: 'short' })
}

export function formatTimeFromNow(seconds, now = Date.now(), locale) {
  const targetMs = Number(seconds) * 1000
  if (!Number.isFinite(targetMs)) return ''
  const diffSeconds = Math.round((targetMs - Number(now)) / 1000)
  const absSeconds = Math.abs(diffSeconds)
  const format = (value, unit) => {
    try {
      return new Intl.RelativeTimeFormat(locale, { numeric: 'auto' }).format(value, unit)
    } catch {
      const count = Math.abs(value)
      const label = `${count} ${unit}${count === 1 ? '' : 's'}`
      return diffSeconds < 0 ? `${label} ago` : `in ${label}`
    }
  }
  if (absSeconds < 60) return format(diffSeconds, 'second')
  const minutes = Math.round(diffSeconds / 60)
  if (Math.abs(minutes) < 60) return format(minutes, 'minute')
  const hours = Math.round(minutes / 60)
  if (Math.abs(hours) < 24) return format(hours, 'hour')
  const days = Math.round(hours / 24)
  if (Math.abs(days) < 7) return format(days, 'day')
  const weeks = Math.round(days / 7)
  if (Math.abs(weeks) < 4) return format(weeks, 'week')
  const months = Math.round(days / 30)
  if (Math.abs(months) < 12) return format(months, 'month')
  return format(Math.round(days / 365), 'year')
}

function deadlineReached(seconds, networkMedianTime, now) {
  const deadline = Number(seconds || 0)
  if (!deadline) return false
  if (Number.isFinite(networkMedianTime) && networkMedianTime > deadline) return true
  return deadline * 1000 <= now
}

export function timeDepositRequiresConfirmation(unlockTime, now = Date.now()) {
  const duration = Number(unlockTime) - Math.floor(now / 1000)
  return Number.isFinite(duration) && duration > TIME_DEPOSIT_CONFIRMATION_DURATION_SECONDS
}

export function isVaultDepositClosed(vault, networkMedianTime = null, now = Date.now()) {
  if (!vault) return true
  if (vault.is_archived) return true
  if (vault.template_id === 'transfer-with-timeout') {
    return deadlineReached(vault.params?.timeout, networkMedianTime, now)
  }
  if (vault.template_id === 'time-deposit') {
    return deadlineReached(vault.params?.unlock_time, networkMedianTime, now)
  }
  return false
}

export function shouldArchiveExpiredVault(
  vault,
  { deadlinePassed = false, balance = 0n, isSubscribed = true } = {}
) {
  if (!vault || vault.is_archived) return false
  if (vault.template_id !== 'transfer-with-timeout') return false
  if (!isSubscribed) return false
  if (!deadlinePassed) return false
  return BigInt(balance) === 0n
}

export function getVaultOracle(publicKey) {
  const normalized = String(publicKey || '').toLowerCase()
  return VAULT_ORACLES.find((oracle) => oracle.publicKey === normalized) || {
    name: 'Unrecognized oracle',
    feed: 'Unknown feed',
    publicKey: normalized,
    url: null,
  }
}

export function describeVaultParams(vault, isChipnet, { now = Date.now(), locale, oraclePrice } = {}) {
  const params = vault.params || {}
  const pkh = (value) => pkhToAddress(value, isChipnet)
  const key = `${vault.template_id}@${vault.template_version}`

  switch (key) {
    case 'transfer-with-timeout@1':
      return [
        { labelKey: 'Sender', value: pkh(params.sender) },
        { labelKey: 'Recipient', value: pkh(params.recipient) },
        ...(params.recipient_pubkey
          ? [{ labelKey: 'RecipientPublicKey', value: params.recipient_pubkey }]
          : []),
        { labelKey: 'ReclaimAfter', value: formatTimestamp(params.timeout, locale) },
      ]
    case 'time-deposit@1':
      return [
        { labelKey: 'OwnerAddress', value: pkh(pubkeyToPkh(params.owner_pk)) },
        { labelKey: 'MaturityDate', value: formatTimestamp(params.unlock_time, locale) },
        { labelKey: 'TimeFromNow', value: formatTimeFromNow(params.unlock_time, now, locale) },
      ]
    case 'hodl-vault@1': {
      const oracle = getVaultOracle(params.oracle_pk)
      return [
        { labelKey: 'OwnerAddress', value: pkh(pubkeyToPkh(params.owner_pk)) },
        { labelKey: 'PriceOracle', value: `${oracle.name} (${oracle.feed})` },
        { labelKey: 'OraclePublicKey', value: params.oracle_pk },
        ...(oraclePrice
          ? [{ labelKey: 'CurrentOraclePrice', value: oraclePrice }]
          : []),
        { labelKey: 'PriceTargetUSD', value: `$${(Number(params.price_target) / 100).toFixed(2)}` },
        { labelKey: 'OracleMessageAfter', value: formatTimestamp(params.min_timestamp, locale) },
      ]
    }
    default:
      return []
  }
}

export function getTemplateDisplay(templateId, templateVersion, t) {
  const template = getVaultTemplate(templateId, templateVersion)
  if (!template) {
    return {
      name: templateId || 'Vault',
      description: '',
      icon: 'mdi-safe',
      color: 'grey',
    }
  }
  return {
    name: t ? t(template.nameKey, {}, template.nameFallback) : template.nameFallback,
    description: t ? t(template.descriptionKey, {}, template.descriptionFallback) : template.descriptionFallback,
    icon: template.icon,
    color: template.color,
  }
}
