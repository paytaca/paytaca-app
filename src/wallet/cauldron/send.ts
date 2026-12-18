import { binToHex, cashAddressToLockingBytecode, isHex } from "bitauth-libauth-v3";
import { NATIVE_BCH_TOKEN_ID } from '@cashlab/common';
import { ExchangeLab } from "@cashlab/cauldron";
import { ElectrumNetworkProvider, type Recipient, SignatureTemplate, TransactionBuilder, type Output, type Unlocker, type Utxo } from "cashscript";
import { watchtowerUtxoToCashscript } from "src/utils/utxo-utils";
import type { LiquidityPool, TradeResult } from "./mixed-route";
import { attemptTrade, poolLayout, protocolTotal, getEntriesSize, verifyBuiltSwap } from "./transact";
import type { CauldronTokenData } from "./tokens";
import { TransactionBalancer } from "../stablehedge/transaction-utils";
import type BchWallet from "../bch";
import { LibauthHDWallet } from "../bch-libauth";
import { getChangeAddress } from "src/utils/send-page-utils";
import { isFungibleFundingUtxo } from './utils';
import { broadcastDexTransaction, toTokenAddress } from "src/utils/crypto";

interface AssetData {
  id: string;
  name: string;
  symbol: string;
  decimals: number;
  is_nft: boolean;
  balance: number;
  spendable: number;
  // There are more data here but only id is significant at the moment
}

interface RecipientData {
  amount: string;
  fiatAmount: string;
  cauldronAmount: string;
  recipientAddress: string;
}

interface InputExtra {
  amountFormatted: string;
  fiatFormatted: string;
  setMax: boolean;
  cauldron: {
    enable: boolean;
    token: CauldronTokenData | null;
    amountFormatted: string;
  }
}

interface NormalizedRecipient {
  demand: bigint;
  supply: bigint;
  supplyAssetId: string | undefined;
  demandAssetId: string;
}

type AmountToFiat = (amount: number) => { fiatAmount: number | string, fiatFormatted: number | string };
type PoolsMap = Map<string, LiquidityPool[]>;


export const TradePrepErrorCode = {
  MissingPools: 'missing pools',
  InsufficientLiquidity: 'insufficient liquidity',
  AmountEmpty: 'empty amount',
  InvalidAmount: 'invalid amount',
  InvalidTrade: 'invalid trade',
  UnknownError: 'unknown error', // The fallback error code
} as const;
export type TradePrepErrorCode = typeof TradePrepErrorCode[keyof typeof TradePrepErrorCode];

interface SendWithCauldronPrep {
  recipients: RecipientData[];
  inputExtras: InputExtra[];
  tradeResults: (TradeResult | void)[];
  tradeErrors: (TradePrepErrorCode | void)[];
}

interface ExecuteSendParams {
  asset: AssetData;
  recipients: RecipientData[];
  inputExtras: InputExtra[];
  tradeResults: (TradeResult| void) [];
  bchWallet: BchWallet;
  walletIndex?: number;
  stillAuthorized?: () => boolean;
}


interface CustomUnlocker extends Unlocker {
  getInputSize?: () => number;
  // Extend `generateUnlockingBytecode` to accept the original unlocker 
}

interface UnlockableUtxo extends Utxo {
  unlocker: CustomUnlocker;
}

interface WatchtowerBroadcastResponse {
  success: boolean;
  txid?: string;
  error?: string;
}


export function prepareSendWithCauldron(
  asset: AssetData,
  recipients: RecipientData[],
  inputExtras: InputExtra[],
  poolsMap: PoolsMap,
  amountToFiat: AmountToFiat,
): SendWithCauldronPrep {
  const normalized = normalizeRecipients(asset, recipients, inputExtras);


  // 1. Guard: Check if it's possible to create a trade transaction
  for (const [index, record] of normalized.entries()) {
    if (record.supply > 0n && record.supplyAssetId) {
      const count = normalized.filter(r => r.supplyAssetId === record.supplyAssetId).length;
      if (count > 1) {
        const tradeErrors = normalized.map((_, i) => i === index ? TradePrepErrorCode.InvalidTrade : undefined);
        return { recipients, inputExtras, tradeResults: [], tradeErrors };
      }
    }
  }

  // 2. Group by tokenId for both supply and demand
  const groupedTradeOpts: Record<string, { supply: bigint, demand: bigint }> = {};

  const assetType = parseAssetType(asset);
  if (!assetType.isFT && !assetType.isBch) return { recipients, inputExtras, tradeResults: [], tradeErrors: [] };

  // Save original cauldron amounts before reset
  const originalCauldronAmounts = recipients.map(r => r.cauldronAmount);

  // Reset cauldron amounts
  for (let index = 0; index < recipients.length; index++) {
    const inputExtra = inputExtras[index]!;
    const recipient = recipients[index]!;
    inputExtra.cauldron.amountFormatted = '';
    recipient.cauldronAmount = '';
  }

  // Calculate totals per token
  for (let index = 0; index < normalized.length; index++) {
    const record = normalized[index]!;
    const inputExtra = inputExtras[index]!;

    if (!inputExtra.cauldron.enable) continue;

    const tokenId = assetType.isFT ? assetType.tokenCategory : inputExtra.cauldron.token?.token_id;
    if (!tokenId) continue;

    const tradeOpts = groupedTradeOpts[tokenId] || { supply: 0n, demand: 0n };
    tradeOpts.supply += record.supply;
    tradeOpts.demand += record.demand;
    groupedTradeOpts[tokenId] = tradeOpts;
  }

  // 3. Attempt trades for each token
  const exlab = new ExchangeLab();
  const tradeResults: Map<string, TradeResult> = new Map();
  const tradeResultList: (TradeResult | void)[] = [];
  const tradeErrors: Map<string, TradePrepErrorCode> = new Map();
  const tradeErrorsList: (TradePrepErrorCode | void)[] = [];

  for (const [tokenId, tradeOpts] of Object.entries(groupedTradeOpts)) {
    const pools = poolsMap.get(tokenId);

    if (!pools?.length) {
      tradeErrors.set(tokenId, TradePrepErrorCode.MissingPools)
      continue;
    }
    
    if (tradeOpts.demand <= 0n && tradeOpts.supply <= 0n) {
      tradeErrors.set(tokenId, TradePrepErrorCode.AmountEmpty);
      continue;
    }
    try {
      const tradeResult = attemptTrade({
        exlab,
        pools,
        isBuyingToken: !assetType.isBch,
        demand: tradeOpts.demand,
        supply: tradeOpts.supply,
      });

      if (tradeOpts.demand > 0n && tradeResult.summary.demand < tradeOpts.demand) {
        tradeErrors.set(tokenId, TradePrepErrorCode.InsufficientLiquidity);
        continue;
      }
      tradeResults.set(tokenId, tradeResult);
    } catch(error) {
      const errorCode = resolveTradeErrorCode(error as Error);
      tradeErrors.set(tokenId, errorCode);
    }
  }

  // 5. Allocate trade amounts proportionately, we are doing it this way to ensure displayed amounts
  //    exactly sum up to the trade result amounts. However a simple calculation below is used as fallback
  const proportionateAmounts: Record<string, { supplyAmounts: bigint[], demandAmounts: bigint[] }> = {};
  for (const [tokenId, tradeResult] of tradeResults.entries()) {
    const assetId = `ct/${tokenId}`;
    const _demandAmounts = normalized.map((record, index) => {
      if (!inputExtras[index]!.cauldron.enable) return 0n;
      if (record.demandAssetId === assetId || record.supplyAssetId === assetId) return record.demand;
      return 0n;
    })
    const allocatedSupplyAmounts = allocateProportionally(
      tradeResult.summary.supply,
      _demandAmounts,
    )

    const _supplyAmounts = normalized.map((record, index) => {
      if (!inputExtras[index]!.cauldron.enable) return 0n;
      if (record.demandAssetId === assetId || record.supplyAssetId === assetId) return record.supply;
      return 0n;
    })
    const allocatedDemandAmounts = allocateProportionally(
      tradeResult.summary.demand,
      _supplyAmounts,
    )

    proportionateAmounts[tokenId] = {
      supplyAmounts: allocatedSupplyAmounts,
      demandAmounts: allocatedDemandAmounts,
    }
  }

  // 6. Adjust trades per recipient and calculate amounts
  for (let index = 0; index < normalized.length; index++) {
    const record = normalized[index]!;
    const inputExtra = inputExtras[index]!;
    const recipient = recipients[index]!;

    // Non-cauldron: reset cauldron amounts (already done above, skip)
    if (!inputExtra.cauldron.enable) continue;

    const tokenId = assetType.isFT ? assetType.tokenCategory : inputExtra.cauldron.token?.token_id;
    const supplyDecimals = assetType.isFT ? 8 : inputExtra.cauldron.token?.bcmr?.token?.decimals!;

    if (!tokenId) continue;

    // Supply mode (setMax): Keep cauldron amounts, recalculate recipient.amount from trade demand
    // Restore original cauldron amounts for supply mode
    // Kept before tradeResult checking since, it's possible to be empty due to race condition where;
    // the pool tracker is still fetching the pools
    if (record.supply > 0n) {
      recipient.cauldronAmount = originalCauldronAmounts[index]!;
      inputExtra.cauldron.amountFormatted = originalCauldronAmounts[index]!;
    }

    let tradeResult = tradeResults.get(tokenId);

    if (!tradeResult) {
      tradeErrorsList[index] = tradeErrors.get(tokenId);
      continue;
    }
    tradeResultList[index] = tradeResult;

    if (record.supply > 0n) {
      // Calculate the demand share (what user receives) from trade result based on their supply proportion
      const demandAmount = proportionateAmounts[tokenId]!.demandAmounts[index]!;
      const demandFormatted = formatUnits(demandAmount, assetType.decimals);
      // Update the main amount (recipient.amount) based on trade demand
      recipient.amount = demandFormatted;
      inputExtra.amountFormatted = demandFormatted;
      const { fiatAmount, fiatFormatted } = amountToFiat(Number(demandFormatted));
      recipient.fiatAmount = String(fiatAmount);
      inputExtra.fiatFormatted = String(fiatFormatted);
    } else if (record.demand > 0n) {
      const supplyAmount = proportionateAmounts[tokenId]!.supplyAmounts[index]!;
      const amountFormatted = formatUnits(supplyAmount, supplyDecimals);
      inputExtra.cauldron.amountFormatted = amountFormatted;
      recipient.cauldronAmount = amountFormatted;
    }
  }

  return { recipients, inputExtras, tradeResults: tradeResultList, tradeErrors: tradeErrorsList };
}

export async function executeSendWithCauldron(opts: ExecuteSendParams): Promise<WatchtowerBroadcastResponse> {
  const txBuilder = await buildCauldronSendTransaction(opts);
  const { txbin } = verifyBuiltSwap(txBuilder);
  if (opts.stillAuthorized && !opts.stillAuthorized()) throw new CauldronSendError('Payment details changed. Review the transfer again.');
  const response = await broadcastDexTransaction(opts.bchWallet, binToHex(txbin));
  return response.data;
}

/**
 * Generates a Cashscript Transaction 
 * Since we are leveraging TransactionBalancer class to calculate needed funding amounts
 */
export async function buildCauldronSendTransaction(opts: ExecuteSendParams) {
  const { asset, recipients, inputExtras, tradeResults, bchWallet } = opts;

  const assetType = parseAssetType(asset);
  const normalized = normalizeRecipients(asset, recipients, inputExtras);


  if (!assetType.isBch && !assetType.isFT) throw new CauldronSendError('Invalid asset', CauldronSendError.INVALID_ASSET);

  // TODO: Improve
  const uniqueTradeResults = tradeResults
    .filter(Boolean)
    .filter((element, index, list) => list.indexOf(element) === index) as TradeResult[];

  // Prepare necessary data for building the transaction
  const poolTrades = uniqueTradeResults.map(tradeResult => tradeResult.entries).flat();

  if (!recipients.length || inputExtras.length !== recipients.length) throw new CauldronSendError('Invalid recipient list');
  for (const [index, record] of normalized.entries()) {
    const result = tradeResults[index];
    if (inputExtras[index]?.cauldron?.enable) {
      const expectedSupply = record.supplyAssetId?.replace('ct/', '');
      const expectedDemand = record.demandAssetId.replace('ct/', '');
      if (!result || !result.entries?.length || result.entries.some(entry =>
        entry.supply_token_id !== (expectedSupply === 'bch' ? NATIVE_BCH_TOKEN_ID : expectedSupply) ||
        entry.demand_token_id !== (expectedDemand === 'bch' ? NATIVE_BCH_TOKEN_ID : expectedDemand))) {
        throw new CauldronSendError('Missing matching conversion quote');
      }
    } else if (result) throw new CauldronSendError('Unexpected conversion quote');
    if (record.supply <= 0n && record.demand <= 0n) throw new CauldronSendError('Invalid recipient amount');
  }
  for (const result of uniqueTradeResults) {
    const indexes = normalized.map((_, i) => i).filter(i => tradeResults[i] === result);
    const totalSupply = indexes.reduce((sum, i) => sum + normalized[i]!.supply, 0n);
    const totalDemand = indexes.reduce((sum, i) => sum + normalized[i]!.demand, 0n);
    if (totalSupply > 0n ? indexes.length !== 1 || result.summary.supply > totalSupply : result.summary.demand < totalDemand) {
      throw new CauldronSendError('Conversion quote no longer covers the transfer');
    }
    const quotedSpend = indexes.reduce((sum, i) => {
      const decimals = assetType.isFT ? 8 : inputExtras[i]!.cauldron.token?.bcmr?.token?.decimals!;
      return sum + normalizedAmountToUnits(recipients[i]!.cauldronAmount, decimals);
    }, 0n);
    if (result.summary.supply > quotedSpend) throw new CauldronSendError('Conversion exceeds quoted spend');
  }
  const outputs = generateRecipientOutputs(assetType, normalized, recipients, tradeResults, Boolean(bchWallet.isChipnet));

  const utxosList = await fetchUtxosForTrade(normalized, bchWallet);
  const changeAddress = await getChangeAddress('bch', { walletIndex: opts.walletIndex, walletHash: bchWallet.walletHash, isChipnet: Boolean(bchWallet.isChipnet) });

  const balancer = new TransactionBalancer({
    inputSizeCalculator: (utxo: UnlockableUtxo) => {
      if (!utxo.unlocker.getInputSize) return;
      return utxo.unlocker.getInputSize();
    }
  })

  // Add the pool trades
  const layout = poolLayout(poolTrades);
  balancer.inputs.push(...layout.inputs);
  balancer.outputs.push(...layout.outputs, ...layout.treasury);

  // Add recipient outputs
  for(const output of outputs) {
    balancer.outputs.push(output as Recipient);
  }

  // Extract token IDs in inputs and outputs
  const tokenIds: Set<string> = new Set();
  balancer.inputs.forEach(utxo => {
    if (!utxo.token?.category) return;
    tokenIds.add(utxo.token.category);
  })
  balancer.outputs.forEach(output => {
    if (!output.token?.category) return;
    tokenIds.add(output.token.category);
  })


  // This flow is for providing the utxos for inputs (if there are any)
  for(const tokenId of tokenIds.keys()) {
    const utxos = utxosList[`ct/${tokenId}`];


    if (utxos) {
      for(const utxo of utxos) {
        if (utxo.token?.nft || utxo.token?.category !== tokenId) continue;
        const tokenChange = balancer.tokenChange(tokenId);
        if (tokenChange >= 0n) break;
        balancer.inputs.push(utxo);
      }
    }

    const tokenChange = balancer.tokenChange(tokenId);
    if (tokenChange < 0n) {
      const tokenData = asset.id === `ct/${tokenId}`
        ? asset
        : inputExtras.find(extra => extra.cauldron.token?.token_id === tokenId)?.cauldron?.token
      const _decimals = (tokenData as AssetData)?.decimals || (tokenData as CauldronTokenData)?.bcmr?.token?.decimals
      const decimals = Number(_decimals) || 0;
      const tokenSymbol = (tokenData as AssetData)?.symbol || (tokenData as CauldronTokenData)?.bcmr?.token?.symbol;
      const normalizedTokenChange = Number(tokenChange * -1n) / 10 ** decimals;
      const formattedTokenChange = normalizedTokenChange.toFixed(decimals) + ' ' + tokenSymbol;

      throw new CauldronSendError(
        formattedTokenChange,
        CauldronSendError.INSUFFICIENT_BALANCE,
      );
    } else if (tokenChange > 0n) {
      balancer.outputs.push({
        to: toTokenAddress(changeAddress),
        amount: 1000n,
        token: { category: tokenId, amount: tokenChange },
      })
    }
  }

  const bchUtxos = utxosList['bch'];

  if (bchUtxos) {
    for (const utxo of bchUtxos) {
      if (utxo.token) continue;
      const excessSats = balancer.excessSats;
      if (excessSats >= 0n) break;
      balancer.inputs.push(utxo);
    }
  }

  const excessSats = balancer.excessSats;
  const change = { to: changeAddress, amount: 0n };
  balancer.outputs.push(change);
  const returnableSats = balancer.excessSats;
  balancer.outputs.pop();

  if (returnableSats >= 546n) {
    balancer.outputs.push({ to: changeAddress, amount: returnableSats })
  } else if(excessSats < 0n) {

const lackingBalanceText = (Number(excessSats * -1n) / 10 ** 8).toFixed(8) + ' BCH';
    throw new CauldronSendError(lackingBalanceText, CauldronSendError.INSUFFICIENT_BALANCE);
  }

const txBuilder = new TransactionBuilder({ provider: new ElectrumNetworkProvider() })
  const outpoints = balancer.inputs.map(input => input.txid + ':' + input.vout);
  if (new Set(outpoints).size !== outpoints.length) throw new CauldronSendError('Duplicate transaction input');
  txBuilder.addInputs(balancer.inputs as UnlockableUtxo[]);
  const trailing = new Set<Output>(layout.treasury);
  txBuilder.addOutputs([...balancer.outputs.filter(output => !trailing.has(output)), ...layout.treasury]);

  return txBuilder;
}


function generateRecipientOutputs(
  assetType: ReturnType<typeof parseAssetType>,
  normalized: NormalizedRecipient[],
  recipients: RecipientData[],
  tradeResults: (TradeResult | void)[],
  isChipnet: boolean,
): Output[] {
  return normalized.map((normalizedRecord, index) => {
    if (!recipients[index]?.recipientAddress) {
      throw new CauldronSendError('Missing recipient address', CauldronSendError.MISSING_RECIPIENT);
    }

    const lockingBytecodeEncodeResult = cashAddressToLockingBytecode(recipients[index].recipientAddress);
    if (typeof lockingBytecodeEncodeResult === 'string') {
      throw new CauldronSendError(`Invalid address: ${lockingBytecodeEncodeResult}`, CauldronSendError.INVALID_ADDRESS);
    }

    if (lockingBytecodeEncodeResult.prefix !== (isChipnet ? 'bchtest' : 'bitcoincash')) {
      throw new CauldronSendError('Wrong network for recipient address', CauldronSendError.INVALID_ADDRESS);
    }
    const lockingBytecode = lockingBytecodeEncodeResult.bytecode;

    let payoutAmount = 0n;
    if (normalizedRecord.supply > 0n) {
      const tradeResult = tradeResults[index];
      if (!tradeResult) throw new CauldronSendError('No trade result for recipient');
      payoutAmount = tradeResult.summary.demand;
    } else {
      payoutAmount = normalizedRecord.demand;
    }

    const output: Output = {
      to: lockingBytecode,
      amount: assetType.isFT ? 1000n : payoutAmount,
    }
    if (assetType.isFT) {
      output.token = { category: assetType.tokenCategory, amount: payoutAmount }
    }
    return output;
  })
}

/**
 * Returns Map of asset id and cashscript utxos
 */
async function fetchUtxosForTrade(normalized: NormalizedRecipient[], bchWallet: BchWallet) {
  const uniqueAssetIds = normalized
    .map(normalizedRecord => normalizedRecord.supplyAssetId)
    .filter((value, index, list) => list.indexOf(value) === index) as string[];

  if (!uniqueAssetIds.includes('bch')) uniqueAssetIds.push('bch');

  const invalidAssetIds = uniqueAssetIds.filter(assetId => {
    if (!assetId) return true;
    if (assetId === 'bch') return false;
    if (!assetId?.startsWith?.('ct/')) return true;
    const tokenId = assetId.replace('ct/', '');
    return !isHex(tokenId) || tokenId.length !== 64;
  })

  if (invalidAssetIds.length) {
    throw new CauldronSendError(
      `Invalid assets: [${invalidAssetIds.join(',')}]`, 
      CauldronSendError.INVALID_ASSET,
    );
  }

  // We're using libuathWallet to generate private keys since it's not async
  const libauthWallet = new LibauthHDWallet(bchWallet.mnemonic, bchWallet.derivationPath);
  const wifsMap: Map<string, string> = new Map();

  const utxosMap: Record<string, UnlockableUtxo[]> = {};
  const utxoFetchPromises = uniqueAssetIds.map(async (assetId) => {
    const watchtowerUtxos = await bchWallet.getUtxos({
      category: assetId === 'bch' ? undefined : assetId.replace('ct/', '')
    })
    const utxos: UnlockableUtxo[] = watchtowerUtxos.filter((row: any) => isFungibleFundingUtxo(row, assetId === 'bch' ? undefined : assetId.slice(3))).map((wtUtxo: any) => {
      const cashscriptUtxo: UnlockableUtxo = watchtowerUtxoToCashscript(wtUtxo) as UnlockableUtxo;
      const addressPath = wtUtxo.address_path as string;

      const wif = wifsMap.get(addressPath) || libauthWallet.getPrivateKeyWifAt(addressPath);
      wifsMap.set(addressPath, wif);

      const signatureTemplate = new SignatureTemplate(wif);
      cashscriptUtxo.unlocker = signatureTemplate.unlockP2PKH();
      cashscriptUtxo.unlocker.getInputSize = () => 141; // this is the input size of P2PKH using Schnorr signature
      return cashscriptUtxo;
    });
    utxosMap[assetId] = utxos;
  })

  await Promise.all(utxoFetchPromises);
  return utxosMap;
}

function normalizeRecipients(asset:AssetData, recipients: RecipientData[], inputExtras: InputExtra[]): NormalizedRecipient[] {
  const normalized = [];
  for(var index = 0; index < recipients.length; index++) {
    const recipient = recipients[index]!;
    const inputExtra = inputExtras[index]!;

    // undefined cauldron can be enabled without a token yet
    let supplyAssetId: string | undefined = asset.id;
    if (inputExtra.cauldron.enable) {
      supplyAssetId = asset.id === 'bch' ? `ct/${inputExtra.cauldron.token?.token_id}` : 'bch';
    }

    let demand: bigint = normalizedAmountToUnits(recipient.amount, Number(asset?.decimals) || 0);
    let supply: bigint = 0n;
    if (inputExtra.setMax && inputExtra.cauldron.enable) {
      const decimals = asset.id === 'bch' ? inputExtra.cauldron.token?.bcmr?.token?.decimals! : 8;
      supply = normalizedAmountToUnits(recipient.cauldronAmount, decimals);
      demand = 0n;
    }

    normalized.push({
      supply,
      demand,
      supplyAssetId,
      demandAssetId: asset.id,
    })
  }

  return normalized;
}

function allocateProportionally(
  targetTotal: bigint,
  sourceAmounts: bigint[]
): bigint[] {
  const n = sourceAmounts.length;
  const sourceTotal = sourceAmounts.reduce((sum, amount) => sum + amount, 0n);

  if (sourceTotal === 0n) {
    // nothing to proportionally distribute
    return sourceAmounts.map(() => 0n);
  }

  const result: bigint[] = new Array(n);
  const remainders: { idx: number; rem: bigint }[] = [];

  let used = 0n;

  for (let i = 0; i < n; i++) {
    const amount = sourceAmounts[i]!;

    // proportional allocation
    const exact = targetTotal * amount;

    const base = exact / sourceTotal;
    const rem = exact % sourceTotal;

    result[i] = base;
    used += base;

    remainders.push({ idx: i, rem });
  }

  // distribute leftover to ensure exact sum = targetTotal
  let leftover = targetTotal - used;

  remainders.sort((a, b) =>
    a.rem > b.rem ? -1 : a.rem < b.rem ? 1 : 0
  );

  let i = 0;
  while (leftover > 0n) {
    result[remainders[i]!.idx]! += 1n;
    leftover -= 1n;
    i = (i + 1) % remainders.length;
  }

  return result;
}

export function formatUnits(amount: bigint, decimals: number): string {
  decimals = Number(decimals);
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 100) throw new CauldronSendError('Invalid token decimals');
  const digits = amount.toString().padStart(decimals + 1, '0');
  return decimals ? digits.slice(0, -decimals) + '.' + digits.slice(-decimals) : digits;
}

function parseAssetType(asset: AssetData) {
  return {
    isBch: asset.id === 'bch',
    isFT: asset.id.startsWith('ct/') && !asset.is_nft,
    tokenCategory: asset.id.startsWith('ct/') ? asset.id.replace('ct/', '') : '',
    decimals: asset.decimals,
  };
}

function normalizedAmountToUnits(value: string | number, decimals: number): bigint {
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 100) return 0n;
  const raw = String(value ?? '').trim();
  if (!raw || raw.length > 128) return 0n;
  const match = /^(\d*)(?:\.(\d*))?(?:e([+-]?\d{1,3}))?$/i.exec(raw);
  if (!match || !(match[1] || match[2])) return 0n;
  const shift = decimals + Number(match[3] || 0) - (match[2]?.length || 0);
  const digits = BigInt((match[1] || '') + (match[2] || ''));
  if (shift > 100 || shift < -128) return 0n;
  if (shift >= 0) return digits * 10n ** BigInt(shift);
  const divisor = 10n ** BigInt(-shift);
  return digits % divisor === 0n ? digits / divisor : 0n;
}

/**
 * @param asset Asset you will use to supply the trade
 * @param pools Pools for that trade
 */
export function calculateMaxSpendableForCauldron(asset: AssetData, pools: LiquidityPool[]) {
  // NOTE: At time of writing, asset balances for BCH is normalized(or BCH) while others are in base units
  const assetType = parseAssetType(asset);

  if (assetType.isFT) {
    if (!Number.isSafeInteger(Number(asset.balance)) || Number(asset.balance) <= 0 ||
      !Number.isInteger(asset.decimals) || asset.decimals < 0 || asset.decimals > 100) return 0;
    return formatUnits(BigInt(asset.balance), asset.decimals);
  }

  if (!assetType.isBch) {
    throw new CauldronSendError('Unable to calculate max for asset', CauldronSendError.INVALID_ASSET);
  }

  // spendable is just a balance deducted by an estimate sweep tx fee
  // spendable = balance - (UTXO_count * P2PKH_input_size) - (1 * P2PKH_output_size) - base_fee_of_10_sats;
  let spendableSats = Number(normalizedAmountToUnits(asset.spendable, 8));

  // Spendable sats assume sending to a BCH only output, but with cauldron trade;
  // it's actually a FT output so we have to take account the off amount;
  // 34 is exact output size of p2pkh bch only, 87 is the max size of p2sh32 fungible token output (see above)
  spendableSats = spendableSats - (87-34);

  // Trade will require a cashtoken output which requires a dust of 1000 sats
  spendableSats = spendableSats - 1000;

  // On top of spendable we will subtract an estimate added fee of trading with cauldron
  if (!Number.isSafeInteger(spendableSats) || spendableSats <= 0 || !pools?.length) return 0;
  const tradeResult = attemptTrade({ pools, supply: BigInt(spendableSats), demand: 0n, isBuyingToken: true });


  const { inputFees: totalPoolInputsSize, outputFees: totalPoolOutputsSize } = getEntriesSize(tradeResult);
  const poolFees = totalPoolInputsSize + totalPoolOutputsSize + Number(protocolTotal(tradeResult.entries));

  const cauldronCalculatedSpendable = Math.round(spendableSats - poolFees);


  return Math.max(0, cauldronCalculatedSpendable) / 10 ** 8;
}

function resolveTradeErrorCode(error: Error): TradePrepErrorCode {
  if (error.name === 'ValueError' && error.message.includes('amount should be greater than zero') ) {
    return TradePrepErrorCode.InvalidAmount
  }

  if (error.name === 'InvalidProgramState') {
    return TradePrepErrorCode.InvalidTrade;
  }

  if (error.name === 'InsufficientCapitalInPools') {
    return TradePrepErrorCode.InsufficientLiquidity;
  }

  // Fallback code
  return TradePrepErrorCode.UnknownError;
}

export class CauldronSendError extends Error {
  static MISSING_RECIPIENT: string = 'missing_recipient';
  static INVALID_ADDRESS: string = 'invalid_address';
  static INSUFFICIENT_BALANCE: string = 'insufficient_balance';
  static INVALID_ASSET: string = 'invalid_asset';

  public code: string | undefined;
  constructor(message: string, code?: string, ...args: any[]) {
    super(message, ...args);
    this.code = code;
  }
}
