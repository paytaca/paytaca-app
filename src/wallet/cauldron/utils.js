import { ExchangeLab } from '@cashlab/cauldron';
import { SpendableCoinType, NATIVE_BCH_TOKEN_ID } from '@cashlab/common';
import { privateKeyToP2pkhLockingBytecode } from '@cashlab/common/libauth.js';
import { decodePrivateKeyWif, hexToBin } from '@bitauth/libauth';
import { i18n } from 'src/boot/i18n';
import cauldronManagePoolArtifact from './artifacts/manage_artifact.json'

const { t: $t } = i18n.global

const exlab = new ExchangeLab();

// https://github.com/mr-zwets/Cauldron_Swap_Test/blob/main/src/utils.ts#L10
export function cauldronManageArtifactWithPkh(pkhHex, ){
  const cauldronArtifact = cauldronManagePoolArtifact;
  const strigifiedCauldronArtifact = JSON.stringify(cauldronArtifact);
  const constructedArtifact = JSON.parse(strigifiedCauldronArtifact.replace('<withdraw_pkh>', pkhHex))
  // different contracts should have unique names
  constructedArtifact.contractName = `CauldronManagePool ${pkhHex}`;
  return constructedArtifact
}

/**
 * @param {import('./pool-tracker').ApiPool}
 * @returns {MicroPool}
 */
export function apiPoolToMicroPool(pool) {
  return {
    pool_id: pool.pool_id,
    pkh: pool.owner_pkh,
    is_withdrawn: false,
    spent_utxo_hash: '',
    new_utxo_hash: pool.txid,
    new_utxo_txid: pool.txid,
    new_utxo_n: pool.tx_pos,
    token_id: pool.token_id,
    sats: pool.sats,
    token_amount: pool.tokens,
  }
}

/**
 * @param {import('./pool-tracker').MicroPool} pool
 */
export function microPoolToPoolV0(pool) {
 const pool0_params = { withdraw_pubkey_hash: hexToBin(pool.pkh) };  
 const pool0_locking_bytecode = exlab.generatePoolV0LockingBytecode(pool0_params)
 return {
    version: '0',
    parameters: pool0_params,
    outpoint: { index: pool.new_utxo_n, txhash: hexToBin(pool.new_utxo_txid) },
    output: {
      locking_bytecode: pool0_locking_bytecode,
      token: {
        amount: BigInt(pool.token_amount),
        token_id: pool.token_id,
      },
      amount: BigInt(pool.sats),
    }
  }
}


export function isFungibleFundingUtxo(row, category) {
  if (!row || !/^[a-f0-9]{64}$/.test(row.txid) || !Number.isInteger(row.vout) ||
    row.vout < 0 || row.vout > 0xffffffff || !/^[01]\/[0-9]{1,10}$/.test(row.address_path) ||
    row.capability != null || row.nft_capability != null || row.commitment != null || row.nft ||
    row.is_cashtoken_nft || row.is_slp || row.is_frozen || row.is_reserved || row.is_spent) return false
  const validAmount = (value, max) => (Number.isSafeInteger(value) || typeof value === 'string') &&
    /^[1-9][0-9]{0,18}$/.test(String(value)) && BigInt(value) <= max
  if (!validAmount(row.value, 2100000000000000n)) return false
  if (category == null) return !row.tokenid && !row.is_cashtoken
  return /^[a-f0-9]{64}$/.test(category) && row.is_cashtoken === true && row.tokenid === category &&
    validAmount(row.amount, 0x7fffffffffffffffn)
}

export function selectFundingUtxos(bchRows, tokenRows, category) {
  const rows = [...bchRows.filter(row => isFungibleFundingUtxo(row)),
    ...tokenRows.filter(row => category && isFungibleFundingUtxo(row, category))]
  const unique = new Map(rows.map(row => [row.txid + ':' + row.vout, row]))
  if (unique.size !== rows.length) throw new Error('Duplicate wallet input')
  return rows
}

/**
 * @param {Object} opts
 * @param {import('src/utils/utxo-utils').WatchtowerUtxo[]} opts.utxos
 * @param {import("src/wallet/bch-libauth").LibauthHDWallet} opts.wallet
 * @returns {import('@cashlab/common').SpendableCoin[]}
 */
export function watchtowerUtxosToSpendableCoins(opts) {
  const { utxos, wallet } = opts

  const _addressPathPrivkeyMap = new Map();
  return utxos.map(utxo => {
    let privateKey;
    if (_addressPathPrivkeyMap.has(utxo.address_path)) {
      privateKey = _addressPathPrivkeyMap.get(utxo.address_path)
    } else {
      const wif = wallet.getPrivateKeyWifAt(utxo.address_path)
      const decodedWif = decodePrivateKeyWif(wif)
      if (typeof decodedWif === 'string') throw new Error(decodedWif)
      privateKey = decodedWif.privateKey;
    }

    return {
      type: SpendableCoinType.P2PKH,
      key: privateKey,
      outpoint: { txhash: hexToBin(utxo.txid), index: utxo.vout },
      output: {
        locking_bytecode: privateKeyToP2pkhLockingBytecode({ privateKey, throwErrors: true  }),
        amount: BigInt(utxo.value),
        token: !utxo?.is_cashtoken ? undefined : {
          token_id: utxo.tokenid,
          amount: BigInt(utxo.amount),
        }
      },
    }
  })
}

/**
 * 
 * Used to be in send.ts but moved here since used by other functions outside send.ts
 * @param {import("@cashlab/cauldron").PoolTrade} poolTrade 
 * @returns {import("cashscript").Output}
 */
export function poolTradeToCashscriptOutput(poolTrade) {
  // Calculate how much satoshis or token is added or deducted
  const isSupplyingBch = poolTrade.supply_token_id == NATIVE_BCH_TOKEN_ID;
  const satoshisDelta = isSupplyingBch ? poolTrade.supply : poolTrade.demand * -1n;
  const tokenDelta = isSupplyingBch ? poolTrade.demand * -1n : poolTrade.supply;

  const poolOutput = poolTrade.pool.output;
  return {
    to: poolOutput.locking_bytecode,
    amount: poolOutput.amount + satoshisDelta,
    token: {
      amount: poolOutput.token.amount + tokenDelta,
      category: poolOutput.token.token_id,
    }
  };
}

export function parseCauldronSwapAttribute(value='') {
  const jsonValue = JSON.parse(value)
  const tradeType = jsonValue?.tradeType
  const unitsSold = jsonValue?.unitsSold
  const unitsBought = jsonValue?.unitsBought
  const tokenData = jsonValue?.tokenData
  return { tradeType, unitsSold, unitsBought, tokenData }
}

export function formatCauldronSwapAttribute(value) {
  const { tradeType, unitsSold, unitsBought, tokenData } = parseCauldronSwapAttribute(value)

  if (tradeType === 'token-buy') {
    const _unitsBought = Number(unitsBought) / 10 ** (tokenData?.decimals || 0)
    return $t(
      'BoughtAmount',
      { amount: _unitsBought, symbol: tokenData?.symbol },
      `Bought ${_unitsBought} ${tokenData?.symbol}`
    )
  } else {
    const _unitsSold = Number(unitsSold) / 10 ** (tokenData?.decimals || 0)
    return $t(
      'SoldAmount',
      { amount: _unitsSold, symbol: tokenData?.symbol },
      `Sold ${_unitsSold} ${tokenData?.symbol}`
    )
  }
}

export function parseCauldronPoolAttribute(value) {
  const jsonValue = JSON.parse(value)
  const action = jsonValue?.action
  const satoshis = jsonValue?.satoshis
  const tokenUnits = jsonValue?.tokenUnits
  const tokenData = jsonValue?.tokenData
  return { action, satoshis, tokenUnits, tokenData }
}

export function formatCauldronPoolAttribute(value) {
  const { action, satoshis, tokenUnits, tokenData } = parseCauldronPoolAttribute(value)
  const tokenSymbol = tokenData?.symbol
  const bchAmount = satoshis / 10 ** 8
  const tokenAmount = Number(tokenUnits) / 10 ** (tokenData?.decimals || 0)

  if (action == 'add-liquidity') {
    return $t(
      'CauldronAddLiquidity',
      { tokenAmount, tokenSymbol, bchAmount },
      `Added liquidity: ${tokenAmount} ${tokenSymbol} / ${bchAmount} BCH `
    ) 
  } else if (action == 'withdraw-liquidity') {
    return $t(
      'CauldronRemoveLiquidity',
      { tokenAmount, tokenSymbol, bchAmount },
      `Pool withdraw: ${tokenAmount} ${tokenSymbol} / ${bchAmount} BCH `
    ) 
  }
}
