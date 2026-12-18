import type { AxiosInstance } from 'axios'

export interface WatchtowerAddressSet {
  receiving: string
  change: string
}

export interface WatchtowerSubscribeData {
  addresses: WatchtowerAddressSet
  projectId: string | undefined
  walletHash: string
  addressIndex: number
}

export interface WatchtowerSubscribeResult {
  success?: boolean
  error?: string
}

export interface WatchtowerSendResult {
  success: boolean
  transaction?: string
  txid?: string
  error?: string
}

export interface WatchtowerClient {
  BCH: {
    _api: AxiosInstance
    send (data: object): Promise<WatchtowerSendResult>
  }
  Wallet: {
    getBalance (params: { walletHash: string, tokenId: string, txid?: string, index?: number }): Promise<unknown>
    getHistory (params: { walletHash: string, tokenId: string, page: number, recordType: string, txSearchReference?: string | undefined }): Promise<unknown>
    getTokens (params: { walletHash: string, tokenType: number }): Promise<unknown>
  }
  subscribe (data: WatchtowerSubscribeData): Promise<WatchtowerSubscribeResult>
}
