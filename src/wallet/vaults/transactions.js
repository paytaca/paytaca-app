import axios from 'axios'
import { SignatureTemplate, TransactionBuilder } from 'cashscript'
import { binToHex, hash160, hexToBin } from '@bitauth/libauth'
import { getWatchtowerApiUrl } from 'src/wallet/chipnet'
import { buildVaultContract, getVaultProvider } from 'src/wallet/vaults/contract'
import {
  isVaultDepositClosed,
  mecenasEligibleUtxos,
  mecenasOutputs,
  mecenasUtxoMatures,
  pkhToAddress,
  pubkeyToPkh,
} from 'src/wallet/vaults/templates'
import { fetchOracleMessage } from 'src/wallet/vaults/oracle'

const FEE_RATE = 1
const NETWORK_TIME_TTL = 60 * 1000
const networkTimeCache = new Map()

function headerTimestamp(headerHex) {
  const header = hexToBin(headerHex)
  if (header.length !== 80) return null
  return new DataView(header.buffer, header.byteOffset, header.byteLength).getUint32(68, true)
}

// Returns the network median-time-past: median timestamp of the last 11
// blocks. Contracts' nLocktime semantics compare against this, not tip.time,
// so the median (rather than the tip) must be fetched.
export async function fetchVaultMedianTime(isChipnet) {
  const key = isChipnet ? 'chipnet' : 'mainnet'
  const cached = networkTimeCache.get(key)
  if (cached && Date.now() - cached.at < NETWORK_TIME_TTL) return cached.value

  const provider = getVaultProvider(isChipnet)
  const tip = await provider.performRequest('blockchain.headers.subscribe')
  const height = Number(tip?.height)
  if (!Number.isInteger(height) || height < 0) throw new Error('Could not read network height')

  const count = Math.min(11, height + 1)
  const start = height - count + 1
  const response = await provider.performRequest('blockchain.block.headers', start, count)
  const hex = typeof response?.hex === 'string' ? response.hex : ''
  const timestamps = []
  for (let offset = 0; offset + 160 <= hex.length; offset += 160) {
    const timestamp = headerTimestamp(hex.slice(offset, offset + 160))
    if (timestamp) timestamps.push(timestamp)
  }
  if (!timestamps.length) throw new Error('Could not read network time')

  timestamps.sort((a, b) => a - b)
  const value = timestamps[Math.floor(timestamps.length / 2)]
  networkTimeCache.set(key, { value, at: Date.now() })
  return value
}

export async function fetchVaultTipHeight(isChipnet) {
  const provider = getVaultProvider(isChipnet)
  const height = Number(await provider.getBlockHeight())
  if (!Number.isInteger(height) || height < 0) throw new Error('Could not read network height')
  return height
}

function toCashscriptUtxo(utxo) {
  return {
    txid: utxo.txid,
    vout: Number(utxo.vout),
    satoshis: BigInt(utxo.value),
  }
}

function pkhOfTemplate(template) {
  return binToHex(hash160(template.getPublicKey()))
}

function isSpendableBchUtxo(utxo) {
  return utxo && !utxo.tokenid && !utxo.token && BigInt(utxo.value || 0) > 0n
}

export async function fetchVaultUtxos(address, isChipnet) {
  const response = await axios.get(
    `${getWatchtowerApiUrl(isChipnet)}/utxo/bch/${encodeURIComponent(address)}/`
  )
  const utxos = response.data?.utxos
  if (!Array.isArray(utxos)) throw new Error('Could not fetch vault UTXOs')
  return utxos.filter(isSpendableBchUtxo)
}

export function sumUtxos(utxos) {
  return utxos.reduce((total, utxo) => total + BigInt(utxo.value || utxo.satoshis || 0), 0n)
}

export function formatSats(value) {
  const sats = BigInt(value)
  const whole = sats / 100000000n
  const fraction = (sats % 100000000n).toString().padStart(8, '0')
  return `${whole}.${fraction}`
}

async function fetchVaultKeyPath(pkh, isChipnet) {
  try {
    const address = pkhToAddress(pkh, isChipnet)
    const { data } = await axios.get(
      `${getWatchtowerApiUrl(isChipnet)}/address-info/bch/${encodeURIComponent(address)}/`,
      { timeout: 10000 }
    )
    const path = String(data?.address_path || '')
    return /^[01]\/\d+$/.test(path) ? path : null
  } catch {
    return null
  }
}

async function resolveSigningKeys(wallet, expectedPkhs, lastAddressIndex = 0, isChipnet = false) {
  const wanted = new Set(
    (expectedPkhs || [])
      .map((pkh) => String(pkh || '').trim().toLowerCase())
      .filter(Boolean)
  )
  const resolved = new Map()
  if (!wallet || !wanted.size) return resolved

  const tryPaths = async (paths) => {
    for (const path of paths) {
      let wif
      try {
        wif = await wallet.getPrivateKey(path)
      } catch {
        continue
      }
      if (!wif) continue
      let template
      let pkh
      try {
        template = new SignatureTemplate(wif)
        pkh = pkhOfTemplate(template)
      } catch {
        continue
      }
      if (!wanted.has(pkh) || resolved.has(pkh)) continue
      resolved.set(pkh, { template, publicKey: binToHex(template.getPublicKey()) })
      wanted.delete(pkh)
      if (!wanted.size) return
    }
  }

  const last = Math.max(0, Number(lastAddressIndex) || 0)
  const localPaths = []
  for (let index = 0; index <= last; index++) localPaths.push(`0/${index}`)
  await tryPaths(localPaths)

  if (wanted.size) {
    const storedPaths = await Promise.all(
      [...wanted].map((pkh) => fetchVaultKeyPath(pkh, isChipnet))
    )
    await tryPaths(storedPaths.filter(Boolean))
  }

  return resolved
}

async function resolveSigningKey(wallet, expectedPkh, lastAddressIndex = 0, isChipnet = false) {
  const normalized = String(expectedPkh || '').trim().toLowerCase()
  const keys = await resolveSigningKeys(wallet, [normalized], lastAddressIndex, isChipnet)
  const key = keys.get(normalized)
  if (!key) throw new Error('This wallet does not hold the key required for this vault')
  return key
}

export async function resolveSignablePkhs(wallet, pkhs, lastAddressIndex = 0, isChipnet = false) {
  const keys = await resolveSigningKeys(wallet, pkhs, lastAddressIndex, isChipnet)
  return new Set(keys.keys())
}

function addInputs(builder, utxos, unlock) {
  for (const utxo of utxos) {
    builder.addInput(toCashscriptUtxo(utxo), unlock)
  }
}

function addSweepOutput(builder, total, address) {
  if (!String(address || '').trim()) throw new Error('Wallet receive address is unavailable')
  const output = { to: address, amount: total }
  builder.addOutput(output)
  const fee = builder.getTransactionSize() * BigInt(FEE_RATE)
  if (total <= fee) throw new Error('Vault balance does not cover the network fee')
  output.amount = total - fee
}

export async function resolveWalletAddress(wallet, provided, lastAddressIndex, type) {
  const address = String(provided || '').trim()
  if (address) return address

  const set = await wallet?.getAddressSetAt?.(Math.max(0, Number(lastAddressIndex) || 0))
  const derived = set?.[type]
  if (!derived) throw new Error('Wallet receive address is unavailable')
  return derived
}

export async function depositToVault({ wallet, vault, sats, changeAddress, lastAddressIndex, isChipnet }) {
  const amount = BigInt(Math.round(Number(sats)))
  if (amount <= 0n) throw new Error('Enter a deposit amount')
  if (!changeAddress) {
    changeAddress = await resolveWalletAddress(wallet, '', lastAddressIndex, 'change')
  }

  if (isVaultDepositClosed(vault)) throw new Error('Deposits are closed for this vault')
  let networkTime = null
  try {
    networkTime = await fetchVaultMedianTime(isChipnet)
  } catch {}
  if (isVaultDepositClosed(vault, networkTime)) {
    throw new Error('Deposits are closed for this vault')
  }

  const contract = buildVaultContract(vault, isChipnet)
  if (typeof wallet.sendBch !== 'function') throw new Error('Wallet is not ready')
  const result = await wallet.sendBch(formatSats(amount), contract.address, changeAddress)
  if (!result?.success && !result?.txid) {
    throw new Error(result?.error || 'Could not broadcast the deposit')
  }
  return result
}

export async function reclaimTransferVault({ wallet, vault, lastAddressIndex, receiveAddress, isChipnet }) {
  const contract = buildVaultContract(vault, isChipnet)
  const utxos = await fetchVaultUtxos(contract.address, isChipnet)
  if (!utxos.length) throw new Error('The vault has no spendable balance')

  const destination = await resolveWalletAddress(wallet, receiveAddress, lastAddressIndex, 'receiving')
  const key = await resolveSigningKey(wallet, vault.params.sender, lastAddressIndex, isChipnet)
  const builder = new TransactionBuilder({ provider: getVaultProvider(isChipnet) })
  addInputs(builder, utxos, contract.unlock.timeout(key.template, hexToBin(key.publicKey)))
  builder.setLocktime(Number(vault.params.timeout))
  addSweepOutput(builder, sumUtxos(utxos), destination)
  return builder.send()
}

export async function releaseTransferVault({ wallet, vault, lastAddressIndex, receiveAddress, isChipnet }) {
  const contract = buildVaultContract(vault, isChipnet)
  const utxos = await fetchVaultUtxos(contract.address, isChipnet)
  if (!utxos.length) throw new Error('The vault has no spendable balance')

  const destination = await resolveWalletAddress(wallet, receiveAddress, lastAddressIndex, 'receiving')
  const key = await resolveSigningKey(wallet, vault.params.recipient, lastAddressIndex, isChipnet)
  const builder = new TransactionBuilder({ provider: getVaultProvider(isChipnet) })
  addInputs(builder, utxos, contract.unlock.transfer(key.template, hexToBin(key.publicKey)))
  addSweepOutput(builder, sumUtxos(utxos), destination)
  return builder.send()
}

export async function reclaimMecenasVault({ wallet, vault, lastAddressIndex, receiveAddress, isChipnet }) {
  const contract = buildVaultContract(vault, isChipnet)
  const utxos = await fetchVaultUtxos(contract.address, isChipnet)
  if (!utxos.length) throw new Error('The vault has no spendable balance')

  const destination = await resolveWalletAddress(wallet, receiveAddress, lastAddressIndex, 'receiving')
  const key = await resolveSigningKey(wallet, vault.params.funder, lastAddressIndex, isChipnet)
  const receipts = []
  for (const utxo of utxos) {
    const builder = new TransactionBuilder({ provider: getVaultProvider(isChipnet) })
    addInputs(builder, [utxo], contract.unlock.reclaim(hexToBin(key.publicKey), key.template))
    addSweepOutput(builder, BigInt(utxo.value), destination)
    receipts.push(await builder.send())
  }
  return receipts[receipts.length - 1]
}

export async function pledgeMecenasVault({ vault, isChipnet }) {
  const contract = buildVaultContract(vault, isChipnet)
  const pledge = BigInt(vault.params.pledge)
  const period = Number(vault.params.period || 0)
  const utxos = await fetchVaultUtxos(contract.address, isChipnet)
  const funded = mecenasEligibleUtxos(utxos, pledge)
    .sort((a, b) => Number(b.value) - Number(a.value))
  if (!funded.length) throw new Error('Deposit BCH to the vault before pledging')
  if (funded.length > 1) {
    throw new Error('This vault has multiple deposits. Reclaim the extra deposits before pledging.')
  }

  const tipHeight = period ? await fetchVaultTipHeight(isChipnet) : null
  const spendable = funded.find((utxo) => mecenasUtxoMatures(utxo, tipHeight, period))
  if (!spendable) {
    throw new Error('The next pledge is not available yet. Wait for the vault UTXO to reach the required age.')
  }

  const value = BigInt(spendable.value)
  const recipientAddress = pkhToAddress(vault.params.recipient, isChipnet)
  const outputs = mecenasOutputs(value, pledge)
  const builder = new TransactionBuilder({ provider: getVaultProvider(isChipnet) })
  if (period) {
    // The contract enforces maturity via this.age (input confirmations). Keep
    // the pledge interval visible in nSequence with BIP68 relative locktime
    // disabled; a bare low value would impose a conflicting locktime.
    builder.addInput(toCashscriptUtxo(spendable), contract.unlock.receive(), { sequence: 0x80000000 + period })
  } else {
    builder.addInput(toCashscriptUtxo(spendable), contract.unlock.receive())
  }
  builder.addOutput({ to: recipientAddress, amount: outputs.recipient })
  if (outputs.vault > 0n) {
    builder.addOutput({ to: contract.address, amount: outputs.vault })
  }
  return builder.send()
}

export async function spendHodlVault({ wallet, vault, lastAddressIndex, receiveAddress, isChipnet }) {
  const contract = buildVaultContract(vault, isChipnet)
  const utxos = await fetchVaultUtxos(contract.address, isChipnet)
  if (!utxos.length) throw new Error('The vault has no spendable balance')

  const oracle = await fetchOracleMessage()
  const { timestamp, price } = oracle
  if (timestamp < Number(vault.params.min_timestamp)) {
    throw new Error('The oracle message is older than this vault requires')
  }
  if (price < Number(vault.params.price_target)) {
    throw new Error('The oracle price has not reached this vault target yet')
  }

  const key = await resolveSigningKey(
    wallet,
    pubkeyToPkh(vault.params.owner_pk),
    lastAddressIndex,
    isChipnet
  )
  const destination = await resolveWalletAddress(wallet, receiveAddress, lastAddressIndex, 'receiving')
  const builder = new TransactionBuilder({ provider: getVaultProvider(isChipnet) })
  addInputs(
    builder,
    utxos,
    contract.unlock.spend(key.template, oracle.signature, oracle.message)
  )
  addSweepOutput(builder, sumUtxos(utxos), destination)
  return builder.send()
}
