import {
  CashAddressType,
  binToHex,
  decodeCashAddress,
  encodeCashAddress,
  hash160,
  hexToBin,
  secp256k1,
} from '@bitauth/libauth'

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
  {
    id: 'mecenas',
    version: '1',
    nameKey: 'Mecenas',
    descriptionKey: 'MecenasDescription',
    nameFallback: 'Mecenas',
    descriptionFallback: 'You promise recurring BCH support to a recipient. Each payout sends one pledge from the contract; you can reclaim the remaining balance at any time.',
    icon: 'mdi-hand-heart',
    color: 'teal',
    selectable: false,
    fields: [
      { key: 'recipient', kind: 'address', required: true, labelKey: 'RecipientAddress' },
      { key: 'pledgeBch', kind: 'bch', required: true, labelKey: 'PledgePerSpend' },
    ],
  },
  {
    id: 'mecenas',
    version: '2',
    nameKey: 'Mecenas',
    descriptionKey: 'MecenasV2Description',
    nameFallback: 'Mecenas',
    descriptionFallback: 'You promise recurring BCH support to a recipient. Each vault deposit can be pledged once per interval, by either you or the recipient. The rest stays in the vault, and you can reclaim it at any time.',
    icon: 'mdi-hand-heart',
    color: 'teal',
    selectable: false,
    fields: [
      { key: 'recipient', kind: 'address', required: true, labelKey: 'RecipientAddress' },
      { key: 'pledgeBch', kind: 'bch', required: true, labelKey: 'PledgePerSpend' },
      { key: 'periodDays', kind: 'number', required: true, labelKey: 'PledgeIntervalDays', default: 30 },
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
  return encodeCashAddress(networkPrefix(isChipnet), CashAddressType.p2pkh, hexToBin(pkh))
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
    case 'hodl-vault@1':
      return [
        hexToBin(params.owner_pk),
        hexToBin(params.oracle_pk),
        BigInt(params.min_timestamp),
        BigInt(params.price_target),
      ]
    case 'mecenas@1':
      return [hexToBin(params.recipient), hexToBin(params.funder), BigInt(params.pledge)]
    case 'mecenas@2':
      return [
        hexToBin(params.recipient),
        hexToBin(params.funder),
        BigInt(params.pledge),
        BigInt(params.period),
      ]
    default:
      throw new Error(`Unsupported vault template: ${key}`)
  }
}

// Must match `int minerFee = 1000` hardcoded in Mecenas.cash and
// MecenasV2.cash; a mismatch breaks every claim at the contract's
// changeValue check and skews mecenasEligibleUtxos headroom.
export const MECENAS_MINER_FEE = 1000n
const MECENAS_FEE_HEADROOM = 1000n
export const MECENAS_BLOCKS_PER_DAY = 144

export function mecenasUtxoMatures(utxo, tipHeight, period) {
  const blocks = Number(period)
  if (!Number.isFinite(blocks) || blocks <= 0) return true
  if (utxo?.block === null || utxo?.block === undefined) return false
  if (tipHeight === null || tipHeight === undefined) return false
  const height = Number(tipHeight)
  const block = Number(utxo.block)
  if (!Number.isInteger(height) || !Number.isInteger(block)) return false
  return height - block + 1 >= blocks
}

export function mecenasEligibleUtxos(utxos, pledge) {
  const pledgeValue = BigInt(pledge)
  return (utxos || []).filter(
    (utxo) => BigInt(utxo.value || 0) > pledgeValue + MECENAS_MINER_FEE + MECENAS_FEE_HEADROOM
  )
}

export function mecenasPledgeWaitBlocks(utxos, tipHeight, period, pledge) {
  const blocks = Number(period)
  if (!Number.isFinite(blocks) || blocks <= 0) return 0
  const eligible = mecenasEligibleUtxos(utxos, pledge)
  if (!eligible.length) return blocks
  if (tipHeight === null || tipHeight === undefined) return blocks
  if (!Number.isInteger(Number(tipHeight))) return blocks
  const waits = eligible.map((utxo) => {
    if (utxo?.block === null || utxo?.block === undefined) return blocks
    const block = Number(utxo.block)
    if (!Number.isInteger(block)) return blocks
    return Math.max(0, blocks - (Number(tipHeight) - block + 1))
  })
  return Math.min(...waits)
}

export function mecenasOutputs(value, pledge) {
  const currentValue = BigInt(value)
  const pledgeValue = BigInt(pledge)
  if (pledgeValue <= 0n) throw new Error('Pledge amount must be positive')
  if (currentValue <= pledgeValue + MECENAS_MINER_FEE) {
    throw new Error('Vault balance does not cover the pledge and network fee')
  }
  const changeValue = currentValue - pledgeValue - MECENAS_MINER_FEE
  if (changeValue <= pledgeValue + MECENAS_MINER_FEE) {
    return { recipient: currentValue - MECENAS_MINER_FEE, vault: 0n }
  }
  return { recipient: pledgeValue, vault: changeValue }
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
    case 'mecenas@1': {
      const pledge = Number(values.pledgeBch)
      if (!Number.isFinite(pledge) || pledge <= 0) throw new Error('Enter a pledge amount')
      const pledgeSats = Math.round(pledge * 1e8)
      if (pledgeSats <= 0) throw new Error('Pledge amount is too small')
      return {
        recipient: addressToPkh(values.recipient, isChipnet),
        funder: pkh,
        pledge: pledgeSats,
      }
    }
    case 'mecenas@2': {
      const pledge = Number(values.pledgeBch)
      if (!Number.isFinite(pledge) || pledge <= 0) throw new Error('Enter a pledge amount')
      const pledgeSats = Math.round(pledge * 1e8)
      if (pledgeSats <= 0) throw new Error('Pledge amount is too small')
      const days = Number(values.periodDays)
      if (!Number.isFinite(days) || days < 1) throw new Error('Enter a pledge interval')
      const period = Math.round(days * MECENAS_BLOCKS_PER_DAY)
      // nSequence encodes the period in its 16-bit value (disable flag excluded),
      // so the pledge interval in blocks cannot exceed 65535.
      if (period < 1 || period > 65535) throw new Error('Pledge interval must be between 1 and 455 days')
      return {
        recipient: addressToPkh(values.recipient, isChipnet),
        funder: pkh,
        pledge: pledgeSats,
        period,
      }
    }
    default:
      throw new Error(`Unsupported vault template: ${key}`)
  }
}

function formatTimestamp(seconds) {
  return new Date(Number(seconds) * 1000).toLocaleString(undefined, { timeZoneName: 'short' })
}

export function isVaultDepositClosed(vault, networkMedianTime = null, now = Date.now()) {
  if (!vault) return true
  if (vault.is_archived) return true
  if (vault.template_id === 'mecenas') {
    return Boolean(vault.has_deposit || vault.deposit_txid)
  }
  if (vault.template_id !== 'transfer-with-timeout') return false

  const timeout = Number(vault.params?.timeout || 0)
  if (!timeout) return false
  if (Number.isFinite(networkMedianTime) && networkMedianTime > timeout) return true
  return timeout * 1000 <= now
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

export function describeVaultParams(vault, isChipnet) {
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
        { labelKey: 'ReclaimAfter', value: formatTimestamp(params.timeout) },
      ]
    case 'hodl-vault@1': {
      const oracle = getVaultOracle(params.oracle_pk)
      return [
        { labelKey: 'OwnerAddress', value: pkh(pubkeyToPkh(params.owner_pk)) },
        { labelKey: 'PriceOracle', value: `${oracle.name} (${oracle.feed})` },
        { labelKey: 'OraclePublicKey', value: params.oracle_pk },
        { labelKey: 'PriceTargetUSD', value: `$${(Number(params.price_target) / 100).toFixed(2)}` },
        { labelKey: 'OracleMessageAfter', value: formatTimestamp(params.min_timestamp) },
      ]
    }
    case 'mecenas@1':
      return [
        { labelKey: 'Funder', value: pkh(params.funder) },
        { labelKey: 'Recipient', value: pkh(params.recipient) },
        { labelKey: 'PledgePerSpend', value: `${(Number(params.pledge) / 1e8).toFixed(8)} BCH` },
      ]
    case 'mecenas@2': {
      const period = Number(params.period)
      const days = Math.round((period / MECENAS_BLOCKS_PER_DAY) * 10) / 10
      return [
        { labelKey: 'Funder', value: pkh(params.funder) },
        { labelKey: 'Recipient', value: pkh(params.recipient) },
        { labelKey: 'PledgePerSpend', value: `${(Number(params.pledge) / 1e8).toFixed(8)} BCH` },
        { labelKey: 'PledgeInterval', value: `${period} blocks (about ${days} days)` },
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
