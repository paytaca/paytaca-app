import { addressPayloadHash, addressToPkHash, pubkeyToAddress, toTokenAddress, wifToPubkey } from "src/utils/crypto";
import { bigIntToCompactUint } from '@cashlab/common/libauth.js'
import { buildPoolV0UnlockingBytecode, ExchangeLab } from "@cashlab/cauldron";
import { Contract, ElectrumNetworkProvider, SignatureTemplate, TransactionBuilder, type ContractUnlocker } from "cashscript";
import { calculateDust, getOutputSize } from "cashscript/dist/utils";
import { hexToBin } from "bitauth-libauth-v3";
import { binToHex, lockingBytecodeToCashAddress } from "bitauth-libauth-v3";
import { calculateInputSize } from "src/utils/cashscript-utils";
import { apiPoolToMicroPool, cauldronManageArtifactWithPkh } from "./utils";
import { verifyBuiltSwap } from './transact'
import { bytecodeToAsm } from '@cashscript/utils'
import { fetchGuanacoPools, guanacoScript, guanacoPoolLock, cauldronApiAxios } from "./api";
import type { Output as CashlabOutput, OutputTokenComponent, SpendableCoinP2PKH } from '@cashlab/common';

type FundingCoin = SpendableCoinP2PKH<CashlabOutput>
type TokenFundingCoin = SpendableCoinP2PKH<CashlabOutput & { token: OutputTokenComponent }>
export type WalletPoolPosition = {
  dex?: string | undefined
  feeLevel?: number | undefined
  pkh: string
  token_id: string
  sats: number | string
  token_amount: number | string
  new_utxo_txid: string
  new_utxo_n: number
}

const exlab = new ExchangeLab()
export function pkhashToPoolAddress(pkh: string, feeLevel?: number) {
  const poolV0Parameters = { withdraw_pubkey_hash: hexToBin(pkh) }
  const lockingBytecode = feeLevel === undefined ? exlab.generatePoolV0LockingBytecode(poolV0Parameters) : guanacoPoolLock(pkh, feeLevel)
  const result = lockingBytecodeToCashAddress({ bytecode: lockingBytecode, prefix: 'bitcoincash', tokenSupport: false })
  if (typeof result === 'string') throw new Error(result)
  return result.address
}

export async function fetchWalletPools(address: string, tokenId?: string, dex = 'cauldron') {
  const pkhash = addressPayloadHash(address)
  if (dex === 'guanaco') {
    const pools = await fetchGuanacoPools(tokenId)
    return pools.filter(pool => binToHex(pool.parameters.withdraw_pubkey_hash) === pkhash).map(pool => ({
      dex, pkh: pkhash, feeLevel: pool.feeLevel, token_id: pool.output.token.token_id,
      sats: Number(pool.output.amount), token_amount: pool.output.token.amount.toString(),
      new_utxo_txid: binToHex(pool.outpoint.txhash), new_utxo_n: pool.outpoint.index,
    }))
  }
  const params: { pkh: string, token?: string } = { pkh: pkhash }
  if (tokenId) params.token = tokenId
  const path = 'cauldron/pool/active'
  const response = await cauldronApiAxios.get(path, { params })
  const activePools = response.data?.active
  if (!Array.isArray(activePools)) return Promise.reject({ response })

  return activePools.filter(pool => pool.owner_pkh === pkhash && (!tokenId || pool.token_id === tokenId))
    .map(pool => apiPoolToMicroPool(pool))
}



export function createPoolTransaction(opts: {
  dex?: string | undefined
  feeLevel?: number | undefined
  tokenId: string
  tokens: bigint
  satoshis: bigint
  ownerAddress: string
  existingPool?: WalletPoolPosition | undefined
  spendableCoins: FundingCoin[]
}) {
  const exlab = new ExchangeLab()
  const ownerPkHash = addressToPkHash(opts.ownerAddress)
  const poolV0Parameters = { withdraw_pubkey_hash: hexToBin(ownerPkHash) }
  const guanaco = opts.dex === 'guanaco'
  if (opts.dex !== undefined && !['guanaco', 'cauldron'].includes(opts.dex)) throw new Error('Unknown DEX')
  if (!opts.ownerAddress.startsWith('bitcoincash:') || !/^[a-f0-9]{64}$/.test(opts.tokenId)) throw new Error('Invalid pool owner or token')
  if (typeof opts.tokens !== 'bigint' || opts.tokens > 0x7fffffffffffffffn ||
    typeof opts.satoshis !== 'bigint' || opts.satoshis > 2100000000000000n || opts.tokens <= 0n || opts.satoshis <= 0n) throw new Error('Pool deposits must be positive')
  if (guanaco && opts.existingPool) throw new Error('A new Guanaco position requires a new output')
  const lockingBytecode = guanaco ? guanacoPoolLock(ownerPkHash, opts.feeLevel!) : exlab.generatePoolV0LockingBytecode(poolV0Parameters)
  const provider = new ElectrumNetworkProvider('mainnet')

  const balancer = { inputSats: 0n, outputSats: 0n, txSize: 10n }
  const builder = new TransactionBuilder({ provider })
  
  const poolOutput = {
    to: lockingBytecode,
    amount: opts?.satoshis,
    token: { category: opts?.tokenId, amount: opts?.tokens }
  }
  if(opts?.existingPool) {
    const existingPool = opts?.existingPool
    if (existingPool.pkh !== ownerPkHash || existingPool.token_id !== opts.tokenId || existingPool.dex === 'guanaco') throw new Error('Existing pool does not match deposit')
    const unlockingBytecode = buildPoolV0UnlockingBytecode(poolV0Parameters)
    const unlocker = {
      generateLockingBytecode: () => lockingBytecode,
      generateUnlockingBytecode: () => unlockingBytecode,
    }

    builder.addInput({
      txid: existingPool.new_utxo_txid,
      vout: existingPool.new_utxo_n,
      satoshis: BigInt(existingPool.sats),
      token: {
        category: existingPool.token_id,
        amount: BigInt(existingPool.token_amount),
      }
    }, unlocker)
    balancer.inputSats += BigInt(existingPool.sats)
    balancer.txSize += 41n + BigInt(unlockingBytecode.byteLength);

    poolOutput.amount += BigInt(existingPool.sats)
    poolOutput.token.amount += BigInt(existingPool.token_amount)
  }

  if (poolOutput.amount < BigInt(calculateDust(poolOutput))) throw new Error('Pool deposit is below the network minimum')
  balancer.outputSats += poolOutput.amount
  balancer.txSize += BigInt(getOutputSize(poolOutput))
  builder.addOutput(poolOutput)

  const opReturnOutput = constructPoolCreationOpReturn(ownerPkHash, guanaco)
  balancer.txSize += BigInt(getOutputSize(opReturnOutput))
  builder.addOutput(opReturnOutput)

  const tokenCoins = opts.spendableCoins.filter((coin): coin is TokenFundingCoin => {
    return coin?.output?.token?.token_id === opts?.tokenId
  })
  const bchCoins = opts.spendableCoins.filter(coin => !coin.output?.token?.token_id)

  let tokensToFund = opts?.tokens
  for(const tokenCoin of tokenCoins) {
    if (tokensToFund <= 0n) break
    
    const template = new SignatureTemplate(tokenCoin.key)
    builder.addInput({
      txid: binToHex(tokenCoin.outpoint.txhash),
      vout: tokenCoin.outpoint.index,
      satoshis: tokenCoin.output.amount,
      token: {
        category: tokenCoin.output.token.token_id,
        amount: tokenCoin.output.token.amount,
      }
    }, template.unlockP2PKH())
    balancer.inputSats += tokenCoin.output.amount
    balancer.txSize += 141n
    tokensToFund -= tokenCoin.output.token.amount
  }

  if (tokensToFund < 0n) {
    const tokenChangeOutput = {
      to: toTokenAddress(opts?.ownerAddress)!,
      amount: 800n,
      token: {
        category: opts?.tokenId,
        amount: tokensToFund * -1n,
      }
    }
    balancer.outputSats += tokenChangeOutput.amount
    balancer.txSize += BigInt(getOutputSize(tokenChangeOutput))
    builder.addOutput(tokenChangeOutput)
  }
  
  const satsDiff = () => balancer.inputSats - balancer.outputSats - balancer.txSize -
    BigInt(bigIntToCompactUint(BigInt(builder.inputs.length)).length - 1)
  for(const bchCoin of bchCoins) {
    if (satsDiff() >= 0n) break
    const template = new SignatureTemplate(bchCoin.key)
    builder.addInput({
      txid: binToHex(bchCoin.outpoint.txhash),
      vout: bchCoin.outpoint.index,
      satoshis: bchCoin.output.amount,
    }, template.unlockP2PKH())
    balancer.inputSats += bchCoin.output.amount
    balancer.txSize += 141n
  }

  if (satsDiff() < 0n || tokensToFund > 0n) throw new Error('Insufficient funds for liquidity and network fee')
  if (satsDiff() >= 546n + 34n) {
    const changeOutput = {
      to: opts?.ownerAddress,
      amount: satsDiff() - 34n,
    }
    builder.addOutput(changeOutput)
    balancer.outputSats += changeOutput.amount
    balancer.txSize += 34n
  }

  return binToHex(verifyBuiltSwap(builder).txbin)
}

function constructPoolCreationOpReturn(pkhash: string, guanaco: boolean) {
  // 'SUMMON' text converted from utf8 to hex, 06 is byte length prefix
  const op_prefix = guanaco ? '064755414e4143' : '0653554d4d4f4e'
  const opReturnData = '6a' + op_prefix + '14' + pkhash
  return { to: hexToBin(opReturnData), amount: 0n }
}

/**
 * 
 * @param {import("./pool").MicroPool} pool 
 * @param {String} wif 
 */
export class PoolWithdrawalNeedsBch extends Error {}

export function generateWithdrawPoolTx(pool: WalletPoolPosition, wif: string, funding: FundingCoin[] = []) {
  const template = new SignatureTemplate(wif)
  const provider = new ElectrumNetworkProvider('mainnet')
  

  const artifact = cauldronManageArtifactWithPkh(pool.pkh)
  if (addressToPkHash(pubkeyToAddress(wifToPubkey(wif))) !== pool.pkh) throw new Error('Pool owner does not match wallet')
  if (pool.dex === 'guanaco') {
    artifact.bytecode = bytecodeToAsm(guanacoScript(pool.pkh, pool.feeLevel!))
  }
  const contract = new Contract(artifact, [], { provider, contractType: 'p2sh32'})
  const unlocker = contract.unlock.managePool!(template.getPublicKey(), template) as ContractUnlocker
  const inputSize = calculateInputSize(unlocker)

  const builder = new TransactionBuilder({ provider })
  builder.addInput({
    txid: pool.new_utxo_txid,
    vout: pool.new_utxo_n,
    satoshis: BigInt(pool.sats),
    token: { category: pool.token_id, amount: BigInt(pool.token_amount) }
  }, unlocker)

  const address = pubkeyToAddress(wifToPubkey(wif))
  const tokenAddress = toTokenAddress(address)!
  const tokenOutput = {
    to: tokenAddress,
    amount: 1000n,
    token: { category: pool.token_id, amount: BigInt(pool.token_amount) },
  }
  const fee = BigInt(10 + inputSize + getOutputSize(tokenOutput))
  const available = BigInt(pool.sats) - fee
  if (available >= tokenOutput.amount + 546n + 34n) {
    builder.addOutput(tokenOutput)
    builder.addOutput({ to: address, amount: available - tokenOutput.amount - 34n })
  } else {
    let remaining = available
    const minimum = BigInt(calculateDust(tokenOutput))
    for (const coin of funding) {
      if (remaining >= minimum) break
      if (coin.output.token || coin.output.amount <= 141n) continue
      builder.addInput({ txid: binToHex(coin.outpoint.txhash), vout: coin.outpoint.index,
        satoshis: coin.output.amount }, new SignatureTemplate(coin.key).unlockP2PKH())
      remaining += coin.output.amount - 141n
    }
    if (remaining < minimum) throw new PoolWithdrawalNeedsBch('Additional BCH is required for the withdrawal fee')
    if (remaining >= tokenOutput.amount + 546n + 34n) {
      builder.addOutput(tokenOutput)
      builder.addOutput({ to: address, amount: remaining - tokenOutput.amount - 34n })
    } else {
      builder.addOutput({ ...tokenOutput, amount: remaining })
    }
  }

  return binToHex(verifyBuiltSwap(builder).txbin)
}

export type PoolHistoryTransaction = {
  k: string
  sats: number
  token_amount: number
  timestamp: number
  txid: string
}

export type PoolHistory = {
  owner_pkh: string
  token_id: string
  history: PoolHistoryTransaction[]
}

export async function fetchPoolHistory(poolId: string, startTimestamp?: number): Promise<PoolHistory> {
  const params = {
    start: startTimestamp || undefined,
  }
  return cauldronApiAxios.get(`cauldron/pool/history/${poolId}`, { params })
    .then(response => response.data)
}

export function parsePoolHistoryTransaction(record: PoolHistoryTransaction, prevRecord?: PoolHistoryTransaction) {
  let type: 'initial' | 'add-liquidity' | 'withdraw-liquidity' | 'token-sell' | 'token-buy' | undefined
  if (!prevRecord) type = 'initial'

  const k = BigInt(record.k)

  let satsChange: number | undefined
  let tokenChange: number | undefined
  let prevK: bigint | undefined
  if (prevRecord) {
    prevK = BigInt(prevRecord.k)
    satsChange = record.sats - prevRecord.sats
    tokenChange = record.token_amount - prevRecord.token_amount
  
    if (satsChange >= 0 && tokenChange >= 0) type = 'add-liquidity'
    if (satsChange < 0 && tokenChange < 0) type = 'withdraw-liquidity'
    if (satsChange >= 0 && tokenChange < 0 ) type = 'token-sell'
    if (satsChange < 0 && tokenChange >= 0) type = 'token-buy'
  }

  return {
    ...record,
    type,
    satsChange,
    tokenChange,
    prevK,
    k,
  }
}