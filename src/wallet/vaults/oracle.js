import axios from 'axios'
import { OracleData } from '@generalprotocols/price-oracle'
import { hexToBin } from 'bitauth-libauth-v3'
import { VAULT_ORACLE_PUBKEY } from 'src/wallet/vaults/templates'

export async function parseOracleResponse(data, expectedPublicKey = VAULT_ORACLE_PUBKEY) {
  const entry = data?.oracleMessages?.[0]
  if (!entry?.message || !entry?.signature || !entry?.publicKey) {
    throw new Error('The oracle returned an incomplete message')
  }
  if (String(entry.publicKey).toLowerCase() !== String(expectedPublicKey).toLowerCase()) {
    throw new Error('The oracle response was signed by an unexpected key')
  }

  const message = hexToBin(entry.message)
  const signature = hexToBin(entry.signature)
  const publicKey = hexToBin(expectedPublicKey)
  const valid = await OracleData.verifyMessageSignature(message, signature, publicKey)
  if (!valid) throw new Error('The oracle message signature is invalid')

  const parsed = await OracleData.parsePriceMessage(message)
  return {
    message,
    messageHex: entry.message,
    signature,
    signatureHex: entry.signature,
    timestamp: parsed.messageTimestamp,
    price: parsed.priceValue,
    messageSequence: parsed.messageSequence,
    priceSequence: parsed.priceSequence,
  }
}

export async function fetchOracleMessage(expectedPublicKey = VAULT_ORACLE_PUBKEY) {
  const response = await axios.get(
    'https://oracles.generalprotocols.com/api/v1/oracleMessages',
    {
      params: {
        publicKey: expectedPublicKey,
        count: 1,
      },
    }
  )
  return parseOracleResponse(response.data, expectedPublicKey)
}

export function priceTargetFromPercentIncrease(currentPrice, percent) {
  const price = Number(currentPrice)
  const increase = Number(percent)
  if (!Number.isFinite(price) || price <= 0) throw new Error('The current oracle price is invalid')
  if (!Number.isFinite(increase) || increase < 0) throw new Error('The price increase is invalid')
  return Math.round((price * (100 + increase)) / 100)
}
