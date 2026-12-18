import { ExchangeLab } from "@cashlab/cauldron";
import { NATIVE_BCH_TOKEN_ID, PayoutAmountRuleType, SpendableCoinType } from '@cashlab/common';
import { cashAddressToLockingBytecode, generateRandomBytes, privateKeyToP2pkhLockingBytecode, bigIntToCompactUint } from "@cashlab/common/libauth.js";
import { binToHex, createVirtualMachineBCH, encodeTransaction, type Transaction } from 'bitauth-libauth-v3';
import { build as buildPayouts } from '@cashlab/common/payout-builder.js';
import { SignatureTemplate, TransactionBuilder, Network } from 'cashscript';
import { generateLibauthSourceOutputs } from 'cashscript/dist/utils.js';
import { poolUnlock, protocolOutput } from './api';
import { quoteTrade } from './mixed-route';
import { getInputSize, getOutputSize } from 'cashscript/dist/utils.js';
import { calcTradeSummary, calcTradeWithTargetDemandFromAPair, calcTradeWithTargetSupplyFromAPair } from "@cashlab/cauldron/util.js";
import { poolTradeToCashscriptOutput } from "./utils";
import type { Output as CashlabOutput, PayoutRule, SpendableCoin, SpendableCoinP2PKH } from '@cashlab/common';
import type { PoolTrade as PoolV0Trade, PoolV0, TradeTxResult } from '@cashlab/cauldron';
import type { NetworkProvider, Output, Utxo } from 'cashscript';
import type { LiquidityPool, PoolTrade, TradeResult } from './mixed-route';

type GuanacoTrade = PoolTrade & { pool: Extract<LiquidityPool, { version: 'guanaco-v1' }> }
type AttemptTradeOptions = {
  exlab?: ExchangeLab | undefined
  pools: LiquidityPool[]
  isBuyingToken: boolean
  supply?: bigint | undefined
  demand?: bigint | undefined
  txFeePerByte?: bigint | undefined
}
type AdjustTradeOptions = { exlab?: ExchangeLab | undefined, tradeResult: TradeResult, amount: bigint }

const PLACEHOLDER_TOKEN_ID_FOR_SIZE_CALC = Array.from({ length: 64 }).fill('0').join('');

export function attemptTrade(opts: AttemptTradeOptions): TradeResult {
  const exlab = opts?.exlab ? opts?.exlab : new ExchangeLab();
  const pools = opts?.pools
  const txFeePerByte = opts?.txFeePerByte || 1n
  const demand = opts?.demand
  const supply = opts?.supply
  const isBuyingToken = opts?.isBuyingToken

  let supply_token_id = pools[0]!.output.token.token_id;
  let demand_token_id = NATIVE_BCH_TOKEN_ID;
  if (isBuyingToken) {
    supply_token_id = NATIVE_BCH_TOKEN_ID;
    demand_token_id = pools[0]!.output.token.token_id;
  }

  if (pools.some(pool => pool.version === 'guanaco-v1')) {
    return quoteTrade({ supplyCategory: supply_token_id, demandCategory: demand_token_id,
      amount: (demand || supply)!, target: demand ? 'demand' : 'supply', pools, feePerByte: txFeePerByte });
  }

  if (demand) {
    return exlab.constructTradeBestRateForTargetDemand(
      supply_token_id,
      demand_token_id,
      demand,
      pools as PoolV0[],
      txFeePerByte,
    );
  } else {
    return exlab.constructTradeBestRateForTargetSupply(
      supply_token_id,
      demand_token_id,
      supply!,
      pools as PoolV0[],
      txFeePerByte
    )
  }
}

export function adjustDemand(opts: AdjustTradeOptions): TradeResult | undefined {
  const exlab = opts?.exlab ?? new ExchangeLab();
  const tradeResult = opts?.tradeResult;
  if (tradeResult.entries.some(entry => entry.pool.version !== "0")) return;
  const amount = opts?.amount;

  const isSupplyBch = tradeResult.entries[0]!.supply_token_id === NATIVE_BCH_TOKEN_ID;
  const entriesLength = BigInt(tradeResult.entries.length);
  const amountPerEntry = amount / entriesLength;
  let remainder = Number(amount % entriesLength);

  // We create a copy of the list (but not totally deep copy, since only `supply`, `demand`, and `trade_fee` is updated)
  const entries = tradeResult.entries.map(entry => {
    return { ...entry }
  })
  for (var i = 0; i < entries.length; i++) {
    const adjustAmount = amountPerEntry + (i < remainder ? 1n : 0n);
    if (adjustAmount == 0n) continue;
    const entry = entries[i]!;
    const targetDemand = entry.demand + adjustAmount;

    const calcResult = calcTradeWithTargetDemandFromAPair({
      a: isSupplyBch ? entry.pool.output.amount : entry.pool.output.token.amount,
      b: isSupplyBch ? entry.pool.output.token.amount : entry.pool.output.amount,
      a_min_reserve: exlab.getMinTokenReserve(entry.supply_token_id),
      b_min_reserve: exlab.getMinTokenReserve(entry.demand_token_id),
      fee_paid_in_a: false,
    }, targetDemand)
    if (!calcResult) return;


    entry.demand = targetDemand;
    entry.supply = calcResult.supply;
    entry.trade_fee = calcResult.trade_fee;
  }

  const newTradeSummary = calcTradeSummary(entries, tradeResult.summary.rate.denominator);
  if (!newTradeSummary) return;
  const newTradeResult = {
    entries: entries,
    summary: newTradeSummary,
  }

  try {
    testTradeResult({ exlab, tradeResult: newTradeResult, verify: true })
  } catch(error) {
    console.error(error);
    return;
  }
  return newTradeResult
}



export function adjustSupply(opts: AdjustTradeOptions): TradeResult | undefined {
  const exlab = opts?.exlab ?? new ExchangeLab();
  const tradeResult = opts?.tradeResult;
  if (tradeResult.entries.some(entry => entry.pool.version !== "0")) return;
  const amount = opts?.amount;

  const isSupplyBch = tradeResult.entries[0]!.supply_token_id === NATIVE_BCH_TOKEN_ID;
  const entriesLength = BigInt(tradeResult.entries.length);
  const amountPerEntry = amount / entriesLength;
  let remainder = Number(amount % entriesLength);

  // We create a copy of the list (but not totally deep copy, since only `supply`, `demand`, and `trade_fee` is updated)
  const entries = tradeResult.entries.map(entry => {
    return { ...entry }
  })
  for (var i = 0; i < entries.length; i++) {
    const adjustAmount = amountPerEntry + (i < remainder ? 1n : 0n);
    if (adjustAmount === 0n) continue;

    const entry = entries[i]!;

    const targetSupply = entry.supply + adjustAmount;

    const calcResult = calcTradeWithTargetSupplyFromAPair({
      a: isSupplyBch ? entry.pool.output.amount : entry.pool.output.token.amount,
      b: isSupplyBch ? entry.pool.output.token.amount : entry.pool.output.amount,
      a_min_reserve: exlab.getMinTokenReserve(entry.supply_token_id),
      b_min_reserve: exlab.getMinTokenReserve(entry.demand_token_id),
      fee_paid_in_a: false,
    }, targetSupply)
    if (!calcResult) return;

    // - In some rare cases, manual override works. This is assumed to work on
    //   very small values since trade_fee will not be affected by the change
    // - Having to recalculate trade_fee would be complex and
    //   just be the same as `calcTradeWithTargetSupplyFromAPair` above
    if (calcResult.supply != targetSupply) {
      // - An attempt to balance the K_out = outputSats * outputTokens
      // - By having demand and supply have opposite movement
      // - Only 1n is adjusted since it is assumed that this case only happens
      //   with small amounts
      calcResult.demand += targetSupply > calcResult.supply  ? -1n : 1n;
      calcResult.supply = targetSupply;
    }

    entry.supply = calcResult.supply;
    entry.demand = calcResult.demand;
    entry.trade_fee = calcResult.trade_fee;
  }

  const newTradeSummary = calcTradeSummary(entries, tradeResult.summary.rate.denominator);
  if (!newTradeSummary) return;
  const newTradeResult = {
    entries: entries,
    summary: newTradeSummary,
  }

  try {
    testTradeResult({ exlab, tradeResult: newTradeResult, verify: true })
  } catch(error) {
    console.error(error);
    return;
  }
  return newTradeResult;
}

const P2PKH_INPUT_SIZE = 141n;

export function createInputAndOutput(opts: {
  platformFee?: { to: string, amount: bigint } | null | undefined
  tradeResult: TradeResult
  spendableCoins: SpendableCoinP2PKH<CashlabOutput>[]
  tokenOutputSats?: bigint | undefined
}) {
  const tradeResult = opts?.tradeResult
  const spendableCoins = opts?.spendableCoins
  const tokenOutputSats = opts?.tokenOutputSats ?? 1000n;

  if (!spendableCoins?.length) throw new Error('Insufficient wallet funds')
  const privateKey = spendableCoins[0]!.key
  const lockingBytecode = privateKeyToP2pkhLockingBytecode({ privateKey, throwErrors: true })
  const tokenCoins = spendableCoins.filter(spendableCoin => spendableCoin.output?.token)
  const bchCoins = spendableCoins.filter(spendableCoin => !spendableCoin.output.token)

  const isBuyingToken = tradeResult.entries[0]!.supply_token_id == NATIVE_BCH_TOKEN_ID

  const entriesSizes = getEntriesSize(tradeResult)
  const totalPoolTxFee = BigInt(entriesSizes.inputFees + entriesSizes.outputFees)

  let tokensToSupply = !isBuyingToken ? tradeResult.summary.supply : 0n
  let satoshisToSupply = isBuyingToken ? tradeResult.summary.supply : 0n

  satoshisToSupply += protocolTotal(tradeResult.entries)
  satoshisToSupply += totalPoolTxFee
  const inputCoins: SpendableCoin[] = []
  const payouts: PayoutRule[] = []

  let remainingTokens = 0n
  if (!isBuyingToken) {
    remainingTokens = tokensToSupply
    for(const spendableCoin of tokenCoins) {
      if (remainingTokens <= 0n) break
      inputCoins.push(spendableCoin)
      remainingTokens -= spendableCoin.output.token!.amount
      satoshisToSupply += P2PKH_INPUT_SIZE
      satoshisToSupply -= spendableCoin.output.amount
    }

    // Having excess tokens supplied will add a change token output, so include in amount to supply
    if (remainingTokens < 0n) {
      const changeTokenOutput = {
        to: lockingBytecode,
        amount: tokenOutputSats,
        token: {category: PLACEHOLDER_TOKEN_ID_FOR_SIZE_CALC, amount: remainingTokens * -1n },
      }
      satoshisToSupply += changeTokenOutput.amount
      satoshisToSupply += BigInt(getOutputSize(changeTokenOutput));
    }

  } else {
    payouts.push({
      type: PayoutAmountRuleType.FIXED,
      locking_bytecode: lockingBytecode,
      amount: tokenOutputSats,
      token: {
        token_id: tradeResult.entries[0]!.demand_token_id,
        amount: tradeResult.summary.demand,
      }
    })

    const outputSize = getOutputSize({
      to: lockingBytecode,
      amount: tokenOutputSats,
      token: {
        category: tradeResult.entries[0]!.demand_token_id,
        amount: tradeResult.summary.demand,
      }
    })
    satoshisToSupply += tokenOutputSats + BigInt(outputSize);
  }

  if (opts?.platformFee) {
    const platformFeeLockingBytecode = cashAddressToLockingBytecode(opts?.platformFee?.to)
    if (typeof platformFeeLockingBytecode === 'string') throw new Error(platformFeeLockingBytecode)
    payouts.push({
      type: PayoutAmountRuleType.FIXED,
      locking_bytecode: platformFeeLockingBytecode.bytecode,
      amount: opts.platformFee.amount,
    })
    const outputSize = getOutputSize(opts.platformFee);
    satoshisToSupply += opts.platformFee.amount + BigInt(outputSize);
  }

  // Following lines include the base tx fee in satoshis to supply
  satoshisToSupply += 8n; // locktime + version size
  satoshisToSupply += BigInt(bigIntToCompactUint(BigInt(tradeResult.entries.length + spendableCoins.length)).length)
  const extraOutputs = tradeResult.entries.filter(entry => entry.pool.version === 'guanaco-v1').length
  satoshisToSupply += BigInt(bigIntToCompactUint(BigInt(tradeResult.entries.length + payouts.length + extraOutputs + 2)).length)
  if (!isBuyingToken) satoshisToSupply -= tradeResult.summary.demand

  let remainingSats = satoshisToSupply
  for(const spendableCoin of bchCoins) {
    if (remainingSats <= 0n) break
    inputCoins.push(spendableCoin)
    remainingSats -= spendableCoin.output.amount;
    remainingSats += P2PKH_INPUT_SIZE;
  }

  if (remainingTokens > 0n || remainingSats > 0n) throw new Error('Insufficient wallet funds')

  payouts.push({
    type: PayoutAmountRuleType.CHANGE,
    locking_bytecode: lockingBytecode,
    allow_mixing_native_and_token: false,
    allow_mixing_native_and_token_when_bch_change_is_dust: false,
    add_change_to_txfee_when_bch_change_is_dust: true,
  })

  return { inputCoins, payouts }
}

export function getEntriesSize(tradeResult: TradeResult) {
  const inputFees = tradeResult.entries
    .map(entry => poolUnlock(entry.pool))
    .map(unlockingBytecode => getInputSize(unlockingBytecode))
    .reduce((subtotal, size) => subtotal + size, 0)

  const outputFees = tradeResult.entries
    .map(entry => {
      const output = poolTradeToCashscriptOutput(entry);
      return getOutputSize(output) + (entry.pool.version === "guanaco-v1" ? 34 : 0);
    })
    .reduce((subtotal, size) => subtotal + size, 0)

  return {
    inputFees,
    outputFees,
  }
}

export function testTradeResult(opts: { exlab?: ExchangeLab | undefined, tradeResult: TradeResult, verify?: boolean | undefined }) {
  const exlab = opts?.exlab ?? new ExchangeLab();
  const tradeResult = opts?.tradeResult;

  const firstEntry = tradeResult.entries[0]!;
  const isSupplyBch = firstEntry.supply_token_id === NATIVE_BCH_TOKEN_ID;
  const tokenId = isSupplyBch ? firstEntry.demand_token_id : firstEntry.supply_token_id;

  const key = generateRandomBytes(32);
  const lockingBytecode = privateKeyToP2pkhLockingBytecode({ privateKey: key, throwErrors: true });

  const tokenAmount = isSupplyBch ? 0n : (tradeResult.summary.supply * 3n / 2n);
  const satsAmount = (isSupplyBch ? tradeResult.summary.supply : 0n) + protocolTotal(tradeResult.entries) + tradeResult.summary.trade_fee + 100_000n;

  const coins: SpendableCoin[] = [];
  coins.push({
    type: SpendableCoinType.P2PKH,
    key: key,
    outpoint: { txhash: generateRandomBytes(32), index: 1 },
    output: { locking_bytecode: lockingBytecode, amount: satsAmount }
  })
  if (tokenAmount) {
    coins.push({
      type: SpendableCoinType.P2PKH,
      key: key,
      outpoint: { txhash: generateRandomBytes(32), index: 1 },
      output: {
        locking_bytecode: lockingBytecode,
        amount: 1000n,
        token: { token_id: tokenId, amount: tokenAmount },
      }
    })
  }

  const payoutRules: PayoutRule[] = [];
  if (isSupplyBch) {
    payoutRules.push({
      type: PayoutAmountRuleType.FIXED,
      locking_bytecode: lockingBytecode,
      amount: 1000n,
      token: { token_id: tokenId, amount: tradeResult.summary.demand }
    })
  }
  payoutRules.push({
    type: PayoutAmountRuleType.CHANGE,
    locking_bytecode: lockingBytecode,
    allow_mixing_native_and_token: false,
    allow_mixing_native_and_token_when_bch_change_is_dust: false,
    add_change_to_txfee_when_bch_change_is_dust: true,
  })

  const tradeTx = buildSwapTransaction(exlab, tradeResult.entries, coins, payoutRules, 1n)
  if (opts?.verify) exlab.verifyTradeTx(tradeTx as TradeTxResult);
  return tradeTx;
}

function isGuanacoTrade(entry: PoolTrade): entry is GuanacoTrade {
  return entry.pool.version === 'guanaco-v1';
}

function treasuryOutput(entry: GuanacoTrade) {
  const delta = entry.supply_token_id === NATIVE_BCH_TOKEN_ID ? entry.supply : entry.demand;
  const output = protocolOutput(entry.pool, delta);
  return { to: output.lockingBytecode, amount: output.valueSatoshis };
}

export function protocolTotal(entries: PoolTrade[]) {
  return entries.reduce((sum, entry) => isGuanacoTrade(entry)
    ? sum + treasuryOutput(entry).amount : sum, 0n);
}

export function poolLayout(entries: PoolTrade[]) {
  const guanaco = entries.filter(isGuanacoTrade);
  const ordered = [...guanaco, ...entries.filter(entry => entry.pool.version === '0')];
  if (ordered.length !== entries.length) throw new Error('Unknown pool contract');
  const inputs = ordered.map(({ pool }) => {
    const bytecode = poolUnlock(pool);
    return {
      txid: binToHex(pool.outpoint.txhash), vout: pool.outpoint.index, satoshis: pool.output.amount,
      token: { category: pool.output.token.token_id, amount: pool.output.token.amount },
      unlocker: {
        getInputSize: () => getInputSize(bytecode),
        generateUnlockingBytecode: () => bytecode,
        generateLockingBytecode: () => pool.output.locking_bytecode,
      },
    };
  });
  return { inputs, outputs: ordered.map(poolTradeToCashscriptOutput), treasury: guanaco.reverse().map(treasuryOutput) };
}

function cashscriptOutput(output: CashlabOutput) {
  return { to: output.locking_bytecode, amount: output.amount,
    token: output.token && { category: output.token.token_id, amount: output.token.amount } } as Output;
}

function checkNetworkFee(txfee: bigint, size: number, inputs: { outpointTransactionHash: Uint8Array, outpointIndex: number }[], feeRate: bigint) {
  const outpoints = new Set(inputs.map(input => binToHex(input.outpointTransactionHash) + ':' + input.outpointIndex))
  if (outpoints.size !== inputs.length) throw new Error('Duplicate transaction input')
  const inputCount = inputs.length
  const minimum = BigInt(size) * feeRate
  const maximum = (BigInt(size) + 34n + 2n * BigInt(inputCount)) * feeRate + 545n
  if (txfee < minimum || txfee > maximum) throw new Error('Network fee outside expected range')
}

export function verifyBuiltSwap(builder: TransactionBuilder, feeRate = 1n) {
  const transaction: Transaction = builder['buildLibauthTransaction']();
  const sourceOutputs = generateLibauthSourceOutputs(builder.inputs);
  const result = createVirtualMachineBCH().verify({ transaction, sourceOutputs });
  if (result !== true) throw new Error(String(result));
  const txbin = encodeTransaction(transaction);
  const txfee = sourceOutputs.reduce((sum, out) => sum + out.valueSatoshis, 0n) -
    transaction.outputs.reduce((sum, out) => sum + out.valueSatoshis, 0n);
  checkNetworkFee(txfee, txbin.length, transaction.inputs, feeRate);
  return { txbin, txfee, libauth_generated_transaction: transaction, libauth_source_outputs: sourceOutputs };
}

export function buildSwapTransaction(exlab: ExchangeLab, entries: PoolTrade[], coins: SpendableCoin[], payouts: PayoutRule[], feeRate: bigint) {
  if (entries.every((entry): entry is PoolV0Trade => entry.pool.version === '0')) {
    const built = exlab.createTradeTx(entries, coins, payouts, null, feeRate)
    checkNetworkFee(built.txfee, built.txbin.length, built.libauth_generated_transaction.inputs, feeRate)
    return built
  }
  const layout = poolLayout(entries);
  const builder = new TransactionBuilder({ provider: { network: Network.MAINNET } as NetworkProvider });
  builder.addInputs(layout.inputs);
  const balances = new Map<string, bigint>();
  const credit = (id: string, value: bigint) => balances.set(id, (balances.get(id) || 0n) + value);
  for (const coin of coins) {
    if (coin.type !== SpendableCoinType.P2PKH || coin.output.token?.nft) throw new Error('Unsupported funding input');
    const { token, amount } = cashscriptOutput(coin.output);
    credit(NATIVE_BCH_TOKEN_ID, amount);
    if (token) credit(token.category, token.amount);
    builder.addInput({ txid: binToHex(coin.outpoint.txhash), vout: coin.outpoint.index,
      satoshis: amount, token } as Utxo, new SignatureTemplate(coin.key).unlockP2PKH());
  }
  for (const entry of entries) {
    credit(entry.supply_token_id, -entry.supply);
    credit(entry.demand_token_id, entry.demand);
  }
  credit(NATIVE_BCH_TOKEN_ID, -protocolTotal(entries));
  if ([...balances.values()].some(amount => amount < 0n)) throw new Error('Insufficient funds');
  const inputBytes = layout.inputs.reduce((sum, input) => sum + input.unlocker.getInputSize(), 141 * coins.length);
  const { payout_outputs, token_burns } = buildPayouts({
    getOutputMinAmount: out => exlab.getOutputMinAmount(out),
    getPreferredTokenOutputBCHAmount: out => exlab.getPreferredTokenOutputBCHAmount(out),
    calcTxFeeWithOutputs: outs => {
      const outputs = [...layout.outputs, ...outs.map(cashscriptOutput), ...layout.treasury];
      const header = 8 + bigIntToCompactUint(BigInt(builder.inputs.length)).length + bigIntToCompactUint(BigInt(outputs.length)).length;
      return BigInt(header + inputBytes + outputs.reduce((sum, out) => sum + getOutputSize(out), 0)) * feeRate;
    },
  }, Array.from(balances, ([token_id, amount]) => ({ token_id, amount })), payouts, true);
  if (token_burns.length) throw new Error('Unexpected token burn');
  builder.addOutputs([...layout.outputs, ...payout_outputs.map(p => cashscriptOutput(p.output)), ...layout.treasury]);
  return verifyBuiltSwap(builder, feeRate);
}

export function liquiditySplit(entries: PoolTrade[]) {
  let guanaco = 0n;
  let total = 0n;
  for (const entry of entries) {
    const bch = entry.supply_token_id === NATIVE_BCH_TOKEN_ID ? entry.supply : entry.demand;
    if (entry.pool.version === 'guanaco-v1') guanaco += bch;
    total += bch;
  }
  if (!total) return null;
  const bps = (guanaco * 10000n + total / 2n) / total;
  return { guanaco: Number(bps) / 100, cauldron: Number(10000n - bps) / 100 };
}


export function decimalToSwapUnits(value: string | number | null | undefined, decimals: number) {
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 18) return 0n
  const text = String(value ?? '')
  if (text.length > 40 || !/^\d*(?:\.\d*)?$/.test(text)) return 0n
  const [whole, fraction = ''] = text.split('.')
  if (fraction.length > decimals && /[1-9]/.test(fraction.slice(decimals))) return 0n
  const units = BigInt((whole || '0') + fraction.slice(0, decimals).padEnd(decimals, '0'))
  return units <= 0x7fffffffffffffffn ? units : 0n
}
