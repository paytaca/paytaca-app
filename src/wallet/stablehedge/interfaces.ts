import type { ContractDataV2, SettlementServiceConfiguration } from "@generalprotocols/anyhedge"
import type { Output, Utxo } from "cashscript"

export interface FiatTokenApiData {
  category: string
  genesis_supply: number
  currency: string
  decimals: number
}

export interface RedemptionContractOptionApiData {
  deposit_fee_amount: number
  redeem_fee_amount: number
}

export interface RedemptionContractApiData {
  version: string
  address: string
  fiat_token: FiatTokenApiData
  auth_token_id: string
  price_oracle_pubkey: string
  redeemable: number | null
  reserve_supply: number | null
  treasury_contract_address?: string
  options: RedemptionContractOptionApiData
  volume_24_hr: { inject: number, deposit: number, redeem: number }
}

export interface VolumeApiData {
  transaction_type: string
  satoshis: number
  count: number
}

export interface RedemptionContractMarketInfoApiData {
  address: string
  redeemable: number | null
  reserve_supply: number | null
  volume_24_hr: VolumeApiData[]
  volume_lifetime: VolumeApiData[]
}

export interface TreasuryContractApiData {
  version: string
  address: string
  auth_token_id: string
  pubkey1: string
  pubkey2: string
  pubkey3: string
  pubkey4: string
  pubkey5: string
  anyhedge_bytecode_fingerprint: string
  anyhedge_contract_version: string
  fiat_token: FiatTokenApiData
  price_oracle_pubkey: string
  redemption_contract_bytecode_fingerprint: string
  redemption_contract_version: string
  redemption_contract_address: string
  funding_wif_pubkey: string
}

export interface TreasuryContractBalanceApiData {
  address: string
  total: number
  spendable: number
  utxo_count: number
  short_payout_data: {
    count: number
    total_nominal_units_x_sats_per_bch: number
    total_sats_for_nominal_units_at_high_liquidation: number
  }
  /** Deprecated: use short_payout_data */
  in_short?: { count: number, satoshis: number, unit_value: number }
}

export type ContractData = ContractDataV2

export interface SettlementServiceSignature {
  short_signature?: string
  long_signature?: string
}

export type SettlementService = SettlementServiceConfiguration & SettlementServiceSignature

export interface FundingAmounts {
  short: number
  long: number
  liquidity_fee: number
  recalculate_after: number
  settlement_service_fee: number
  satoshis_to_fund: number
  total_sats: number
}

export type SignatureData = { sighash: string, signature: string, pubkey?: string }[]

export interface MultiSigTx {
  txid?: string
  locktime: number
  is_multisig?: boolean
  inputs: Utxo[]
  outputs: Output[]
  sig1?: SignatureData
  sig2?: SignatureData
  sig3?: SignatureData
}

export interface ShortProposalData {
  contract_data: ContractData
  settlement_service: SettlementService
  funding_amounts: FundingAmounts
  funding_utxo_tx?: MultiSigTx
}

export const ShortProposalData = {} as ShortProposalData
