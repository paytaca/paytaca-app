import { RpcWebSocketClient } from 'rpc-websocket-client';
import { getStablehedgeBackend } from './api';

interface StablehedgeRPCOptions {
  chipnet?: boolean | undefined
  reconnectionOpts?: {
    enable?: boolean | undefined
    baseInterval?: number | undefined
    exponentialBackoff?: number | undefined
    maxAttempts?: number | undefined
  } | undefined
}

// Ideally this will be a singleton class
export class StablehedgeRPC {
  declare isChipnet: boolean
  declare reconnectionOpts: { enable: boolean, baseInterval: number, exponentialBackoff: number, maxAttempts: number }
  declare client: RpcWebSocketClient
  declare _ctr: number
  declare _currentRetries: number
  declare _reconnectTimeout: ReturnType<typeof setTimeout> | null | undefined
  declare reconnectOnCloseHandler: () => void
  declare _connectPromise?: Promise<unknown> | null

  /**
   * @param {Object} opts 
   * @param {Boolean} [opts.chipnet=false]
   * @param {Object} opts.reconnectionOpts 
   * @param {Boolean} [opts.reconnectionOpts.enable=true]
   * @param {Number} [opts.reconnectionOpts.baseInterval=5000]
   * @param {Number} [opts.reconnectionOpts.exponentialBackoff=1.5]
   * @param {Number} [opts.reconnectionOpts.maxAttempts=5]
   */
  constructor(opts?: StablehedgeRPCOptions) {
    this.isChipnet = typeof opts?.chipnet === 'boolean' ? opts?.chipnet : false
    this.reconnectionOpts = {
      enable: opts?.reconnectionOpts?.enable !== undefined ? opts?.reconnectionOpts?.enable : true,
      baseInterval: parseInt(String(opts?.reconnectionOpts?.baseInterval)) || 5000,
      exponentialBackoff: parseFloat(String(opts?.reconnectionOpts?.exponentialBackoff)) || 1.5,
      maxAttempts: parseInt(String(opts?.reconnectionOpts?.maxAttempts)) || 5,
    }

    this.client = new RpcWebSocketClient()
    this._ctr = 0
    // @ts-expect-error the library types the id as a string, but sends the numeric counter as is, as it always has
    this.client.customId(() => ++this._ctr)
    this.client.onOpen(() => this._ctr = 0)
    // @ts-expect-error ws is cleared on close so that isConnected() reports false; the library types it as always set
    this.client.onClose(() => this.client.ws = undefined)

    this._currentRetries = 0
    this._reconnectTimeout = null
    this.client.onOpen(() => {
      this._currentRetries = 0
      clearTimeout(this._reconnectTimeout ?? undefined)
      this._reconnectTimeout = null
    })

    this.reconnectOnCloseHandler = () => {
      if (!this.reconnectionOpts.enable) return console.log('Websocket closed. Reconnection disabled.')
      if (this._currentRetries > this.reconnectionOpts.maxAttempts) return console.log('Websocket closed. Max retries reached')

      this._currentRetries += 1
      let timeout = 10000 // just a default value
      if (!Number.isNaN(this.reconnectionOpts.baseInterval) && !Number.isNaN(this.reconnectionOpts.exponentialBackoff)) {
        timeout = this.reconnectionOpts.baseInterval * (this.reconnectionOpts.exponentialBackoff ** this._currentRetries)
      }

      if (isNaN(timeout) || timeout < 0) return console.error(`Websocket closed. Invalid reconnection interval ${timeout}`)

      clearTimeout(this._reconnectTimeout ?? undefined)
      this._reconnectTimeout = undefined
      this._reconnectTimeout = setTimeout(() => this.connect(), timeout)
    }
  }

  getUrl() {
    const backend = getStablehedgeBackend(this.isChipnet)
    const backendUrl = new URL(String(backend.defaults.baseURL))
    const host = backendUrl.host
    const scheme = backendUrl.protocol === 'https:' ? 'wss' : 'ws'
    const url = `${scheme}://${host}/ws/stablehedge/rpc/`
    return url
  }

  async _connect(opts: { forceReconnect?: boolean } = { forceReconnect: false }) {
    if (!opts?.forceReconnect && this.isConnected()) return

    await this.disconnect()

    const url = await this.getUrl()
    this.client.onClose(this.reconnectOnCloseHandler)
    return await this.client.connect(url)
  }

  async connect(opts: { forceReconnect?: boolean } = { forceReconnect: false }) {
    if (!this._connectPromise) this._connectPromise = this._connect(opts)
    return await this._connectPromise.finally(() => this._connectPromise = null)
  }

  disconnect() {
    this.client.onCloseHandlers = this.client.onCloseHandlers
      .filter(handler => handler !== this.reconnectOnCloseHandler)
    this.client?.ws?.close?.()
    clearTimeout(this._reconnectTimeout ?? undefined)
    this._reconnectTimeout = null
  }

  isConnected() {
    return this.client?.ws?.readyState == WebSocket.OPEN
  }
}

export const stablehedgeRpc = new StablehedgeRPC()
