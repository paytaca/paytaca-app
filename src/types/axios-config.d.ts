import 'axios'

declare module 'axios' {
  interface AxiosRequestConfig {
    authorize?: boolean | 'peer' | 'arbiter' | undefined
    signWithWallet?: string | undefined
    skipSigning?: boolean | undefined
    skipWalletSignature?: boolean | undefined
    skipAbortManager?: boolean | undefined
    p2pMaintenanceIndicator?: boolean | undefined
    p2pRegistrationCheck?: (() => void) | undefined
    forceSign?: boolean | undefined
    signData?: string | undefined
    signFunction?: ((
      config: InternalAxiosRequestConfig,
      opts: { data: string, customSignData?: string | undefined, timestamp: number, version?: string | undefined }
    ) => Promise<InternalAxiosRequestConfig>) | undefined
    excludeAuth?: boolean | undefined
    cache?: boolean | undefined
    wallet?: unknown
  }
}
