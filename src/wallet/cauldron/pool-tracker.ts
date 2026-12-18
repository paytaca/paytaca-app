import { RpcWebSocketClient } from "rpc-websocket-client";
import EventEmitter from "events";
import { apiPoolToMicroPool, microPoolToPoolV0 } from "./utils";
import { binToHex } from "bitauth-libauth-v3";
import { attemptTrade } from "./transact";
import type { PoolV0 } from "@cashlab/cauldron";
import type { Fraction } from "@cashlab/common";
import type { LiquidityPool } from "./mixed-route";
import { cauldronApiAxios, fetchGuanacoPools } from "./api";

// const SERVER_URL = 'wss://rostrum.cauldron.quest:50002'
const SERVER_URL = 'wss://rostrum.riften.net:443'

type ConnectionState = 'disconnected' | 'connecting' | 'connected' | 'reconnecting';


export interface ApiPool {
  owner_p2pkh_addr: string;
  owner_pkh: string;
  pool_id: string;
  sats: number;
  token_id: string;
  tokens: number;
  tx_pos: number;
  txid: string;
}

export interface MicroPool {
  pool_id: string;
  pkh: string;
  is_withdrawn: boolean;
  spent_utxo_hash: string;
  new_utxo_hash: string;
  new_utxo_txid: string;
  new_utxo_n: number;
  token_id: string;
  sats: number;
  token_amount: number;
}

interface ReconnectionOptions {
  enable?: boolean;
  baseInterval?: number;
  exponentialBackoff?: number;
  maxAttempts?: number;
}

interface TrackerOptions {
  enableGuanaco?: () => boolean;
  reconnectionOpts?: ReconnectionOptions;
}

interface UnsubscribeOptions {
  tokenId?: string;
  closeConnection?: boolean;
}

interface PoolUpdatedEvent {
  tokenId?: string;
  type: 'initial' | 'update';
}

interface StateChangeEvent {
  from: ConnectionState;
  to: ConnectionState;
}

interface ContractSubscribeData {
  type: 'initial' | 'update';
  utxos: MicroPool[];
}

interface PriceOptions {
  tokenId: string;
  isBuyingToken: boolean;
  tokenDecimals?: number;
}

/**
 * Multi-token pool tracker that can subscribe to multiple token IDs simultaneously.
 * Use this class when you need to track pools for multiple tokens at once.
 */
export class MultiCauldronPoolTracker extends EventEmitter {
  private tokenPools: Map<string, Array<PoolV0 & { utxoHash: string }>>;
  private apiFetchPromises: Map<string, Promise<PoolV0[]>>;
  private subscribedTokenIds: Set<string>;
  private pendingTokenIds: Set<string>;
  private _connectionState: ConnectionState;
  private isConnecting: boolean;
  private reconnectionOpts: Required<ReconnectionOptions>;
  private _reconnectTimestamp: number | undefined;
  private _currentRetries: number;
  private _reconnectTimeout: NodeJS.Timeout | null;
  private rpcClient: RpcWebSocketClient;
  private _rpcClientConnectPromise: Promise<unknown> | undefined;

  private disposed = false;
  private guanacoPools = new Map<string, LiquidityPool[]>();
  private guanacoWatches = new Map<string, { controller: AbortController, timer?: ReturnType<typeof setTimeout> | undefined }>();
  private enableGuanaco?: (() => boolean) | undefined;

  private watchGuanaco(tokenId: string) {
    if (this.disposed || !this.enableGuanaco?.() || this.guanacoWatches.has(tokenId)) return;
    const watch = { controller: new AbortController(), timer: undefined as ReturnType<typeof setTimeout> | undefined };
    this.guanacoWatches.set(tokenId, watch);
    const refresh = async () => {
      try {
        const pools = this.enableGuanaco?.() ? await fetchGuanacoPools(tokenId, watch.controller.signal) : [];
        if (!watch.controller.signal.aborted) this.guanacoPools.set(tokenId, pools);
      } catch {
        if (!watch.controller.signal.aborted) this.guanacoPools.delete(tokenId);
      } finally {
        if (!watch.controller.signal.aborted) {
          watch.timer = setTimeout(refresh, 30000);
          this.emit('pool-updated', { tokenId, type: 'update' });
        }
      }
    };
    void refresh();
  }

  stopWatchingGuanaco(tokenId?: string) {
    for (const [id, watch] of this.guanacoWatches) {
      if (tokenId && tokenId !== id) continue;
      watch.controller.abort();
      clearTimeout(watch.timer);
      this.guanacoWatches.delete(id);
      this.guanacoPools.delete(id);
    }
  }

  constructor(opts: TrackerOptions = {}) {
    super();
    this.enableGuanaco = opts.enableGuanaco;
    
    this.tokenPools = new Map();
    this.apiFetchPromises = new Map();
    this.subscribedTokenIds = new Set();
    this.pendingTokenIds = new Set();
    this._connectionState = 'disconnected';
    this.isConnecting = false;
    
    this.reconnectionOpts = {
      enable: opts.reconnectionOpts?.enable !== undefined ? opts.reconnectionOpts.enable : true,
      baseInterval: opts.reconnectionOpts?.baseInterval ?? 5000,
      exponentialBackoff: opts.reconnectionOpts?.exponentialBackoff ?? 1.5,
      maxAttempts: opts.reconnectionOpts?.maxAttempts ?? 5,
    };

    this._currentRetries = 0;
    this._reconnectTimeout = null;

    this.rpcClient = new RpcWebSocketClient();
    this.rpcClient.configure({ responseTimeout: 90_000 });
    
    // Setup connection event handlers
    this.rpcClient.onOpen(() => {
      if (this.disposed) return;
      this._currentRetries = 0;
      if (this._reconnectTimeout) {
        clearTimeout(this._reconnectTimeout);
        this._reconnectTimeout = null;
        this._reconnectTimestamp = undefined;
      }
      this.isConnecting = false;
      
      this.setConnectionState('connected');
      
      // Auto-resubscribe if we have subscribed tokens
      if (this.subscribedTokenIds.size > 0 || this.pendingTokenIds.size > 0) {
        this.resubscribeTokens().catch((error: Error) => {
          this.emit('error', error);
          console.error('MultiCauldronPoolTracker | Failed to resubscribe after reconnection:', error);
        });
      }
    });

    this.rpcClient.onCloseHandlers.push(() => {
      this.handleConnectionClose();
    });
    
    this.rpcClient.onAnyMessage((...args: unknown[]) => this.onAnyMessage(...args));
  }

  get connectionState(): ConnectionState {
    return this._connectionState;
  }

  private setConnectionState(newState: ConnectionState): void {
    if (this._connectionState === newState) return;
    
    const oldState = this._connectionState;
    this._connectionState = newState;
    
    // Emit state-specific events
    if (newState === 'connected') {
      this.emit('connect');
    } else if (newState === 'disconnected') {
      this.emit('disconnect');
    } else if (newState === 'reconnecting') {
      this.emit('reconnecting');
    }
    
    // Emit generic state change event
    if (oldState !== newState) {
      this.emit('statechange', { from: oldState, to: newState } as StateChangeEvent);
    }
  }

  getConnectionState(): ConnectionState {
    return this._connectionState;
  }

  /**
   * Returns array of all subscribed token IDs
   */
  getSubscribedTokenIds(): string[] {
    return Array.from(this.subscribedTokenIds);
  }

  /**
   * Check if a specific token is subscribed
   */
  isSubscribed(tokenId: string): boolean {
    return this.subscribedTokenIds.has(tokenId);
  }

  /**
   * Check if a specific token is currently pending
   */
  isPending(tokenId: string): boolean {
    return this.pendingTokenIds.has(tokenId)
  }

  getReconnectAge(): number | undefined {
    if (this._reconnectTimestamp === undefined || this._reconnectTimestamp === null) {
      return;
    }

    return Date.now() - this._reconnectTimestamp;
  }

  /**
   * Get pools for a specific token
   */
  getPoolsForToken(tokenId: string): LiquidityPool[] {
    const cauldron = this.tokenPools.get(tokenId) || [];
    const guanaco = this.enableGuanaco?.() ? this.guanacoPools.get(tokenId) : undefined;
    return guanaco?.length ? [...cauldron, ...guanaco] : cauldron;
  }

  /**
   * Returns all pools across all subscribed tokens
   */
  getAllPools(): LiquidityPool[] {
    return Array.from(this.getTokenPoolsMap().values()).flat();
  }

  /**
   * Returns the internal Map of token IDs to their pools.
   * This is used by prepareSendWithCauldron which expects a Map.
   */
  getTokenPoolsMap(): Map<string, LiquidityPool[]> {
    const ids = new Set([...this.tokenPools.keys(), ...this.guanacoPools.keys()]);
    return new Map(Array.from(ids, id => [id, this.getPoolsForToken(id)]));
  }

  /**
   * Handle connection close with reconnection logic
   */
  private handleConnectionClose(): void {
    if (this.disposed) return;
    const stale = Array.from(this.tokenPools.keys())
    this.tokenPools.clear()
    this.setConnectionState('disconnected');
    for (const tokenId of stale) this.emit('pool-updated', { tokenId, type: 'update' })
    if (!this.reconnectionOpts.enable) {
      console.log('MultiCauldronPoolTracker | Websocket closed. Reconnection disabled.');
      return;
    }
    
    if (this._currentRetries >= this.reconnectionOpts.maxAttempts) {
      console.log('MultiCauldronPoolTracker | Websocket closed. Max retries reached.');
      this.emit('error', new Error('Max reconnection attempts reached'));
      return;
    }

    if (this.subscribedTokenIds.size === 0 && this.pendingTokenIds.size === 0) {
      return;
    }

    this._currentRetries += 1;
    let timeout = 10000;
    if (!Number.isNaN(this.reconnectionOpts.baseInterval) && !Number.isNaN(this.reconnectionOpts.exponentialBackoff)) {
      timeout = this.reconnectionOpts.baseInterval * (this.reconnectionOpts.exponentialBackoff ** this._currentRetries);
    }

    if (isNaN(timeout) || timeout < 0) {
      console.error(`MultiCauldronPoolTracker | Websocket closed. Invalid reconnection interval ${timeout}`);
      this.emit('error', new Error(`Invalid reconnection interval: ${timeout}`));
      return;
    }

    this.setConnectionState('reconnecting');
    console.log(`MultiCauldronPoolTracker | Websocket closed. Reconnecting in ${timeout}ms (attempt ${this._currentRetries}/${this.reconnectionOpts.maxAttempts})`);
    
    if (this._reconnectTimeout) {
      clearTimeout(this._reconnectTimeout);
    }

    if (this._currentRetries === 1) this._reconnectTimestamp = Date.now();
    this._reconnectTimeout = setTimeout(() => {
      this.connect().catch((error: Error) => {
        this.emit('error', error);
        console.error('MultiCauldronPoolTracker | Reconnection attempt failed:', error);
      });
    }, timeout);
  }

  /**
   * Resubscribe to all subscribed & pending tokens after reconnection
   */
  async resubscribeTokens(): Promise<void> {
    const tokenIds = new Set([...this.subscribedTokenIds, ...this.pendingTokenIds]);
    if (tokenIds.size === 0) return;
    
    const errors: Array<{ tokenId: string; error: Error }> = [];
    
    for (const tokenId of tokenIds) {
      try {
        const response = await this.rpcClient.call('cauldron.contract.subscribe', [2, tokenId]);
        this.contractSubscribeUpdate(response as ContractSubscribeData, tokenId);
        this.subscribedTokenIds.add(tokenId);
        this.pendingTokenIds.delete(tokenId);
      } catch (error) {
        console.error(`MultiCauldronPoolTracker | Failed to resubscribe to token ${tokenId}:`, error);
        errors.push({ tokenId, error: error as Error });
      }
    }
    
    if (errors.length > 0) {
      throw new Error(`Failed to resubscribe to ${errors.length} token(s)`);
    }
  }

  /**
   * Subscribe to a token's pool updates
   */
  async subscribeToken(tokenId: string): Promise<void> {
    if (!tokenId) {
      throw new Error('Token ID is required');
    }

    this.watchGuanaco(tokenId);

    // If already subscribed to the same token, return
    if (this.subscribedTokenIds.has(tokenId) && this._connectionState === 'connected') {
      return;
    }

    // If connection is connecting or reconnecting, queue the request
    if (this._connectionState === 'connecting' || this._connectionState === 'reconnecting') {
      this.pendingTokenIds.add(tokenId);
      return;
    }

    try {
      // Connect if not already connected
      if (this.rpcClient.ws?.readyState !== WebSocket.OPEN) {
        await this.connect();
      }

      // Subscribe to new token
      const response = await this.rpcClient.call('cauldron.contract.subscribe', [2, tokenId]);
      this.contractSubscribeUpdate(response as ContractSubscribeData, tokenId);
      this.subscribedTokenIds.add(tokenId);
      this.pendingTokenIds.delete(tokenId);
    } catch (error) {
      this.isConnecting = false;
      this.setConnectionState('disconnected');
      this.emit('error', error);
      throw error;
    }
  }

  /**
   * Connect to the server without subscribing
   */
  async connect(): Promise<void> {
    if (this.isConnecting) {
      await this._rpcClientConnectPromise;
      return;
    }

    if (this.rpcClient.ws?.readyState === WebSocket.OPEN) {
      return;
    }

    try {
      this.setConnectionState('connecting');
      this.isConnecting = true;
      this._rpcClientConnectPromise = this.rpcClient.connect(SERVER_URL);
      await this._rpcClientConnectPromise;
      this.isConnecting = false;
    } catch (error) {
      this.isConnecting = false;
      this.setConnectionState('disconnected');
      this.emit('error', error);
      throw error;
    } finally {
      this._rpcClientConnectPromise = undefined;
    }
  }

  /**
   * Unsubscribe from token(s)
   */
  async unsubscribeToken(opts: UnsubscribeOptions = {}): Promise<void> {
    const { tokenId, closeConnection = false } = opts;
    if (tokenId) this.pendingTokenIds.delete(tokenId);
    else this.pendingTokenIds.clear();
    this.stopWatchingGuanaco(tokenId);
    
    try {
      if (this.rpcClient.ws?.readyState === WebSocket.OPEN) {
        if (tokenId) {
          // Unsubscribe from specific token
          if (this.subscribedTokenIds.has(tokenId)) {
            try {
              await this.rpcClient.call('cauldron.contract.unsubscribe', [2, tokenId]);
            } catch (error) {
              console.warn(`MultiCauldronPoolTracker | Failed to unsubscribe from token ${tokenId}:`, error);
            }
            this.subscribedTokenIds.delete(tokenId);
            this.tokenPools.delete(tokenId);
          }
        } else {
          // Unsubscribe from all tokens
          for (const id of this.subscribedTokenIds) {
            try {
              await this.rpcClient.call('cauldron.contract.unsubscribe', [2, id]);
            } catch (error) {
              console.warn(`MultiCauldronPoolTracker | Failed to unsubscribe from token ${id}:`, error);
            }
          }
          this.subscribedTokenIds.clear();
          this.tokenPools.clear();
        }
      } else {
        // If not connected, just remove from the set/map
        if (tokenId) {
          this.subscribedTokenIds.delete(tokenId);
          this.tokenPools.delete(tokenId);
        } else {
          this.subscribedTokenIds.clear();
          this.tokenPools.clear();
        }
      }

      if (closeConnection && this.rpcClient.ws) {
        this.rpcClient.ws.close();
      }

      // Only clear pending if unsubscribing from all tokens
      if (!tokenId) {
        this.pendingTokenIds.clear();
      }
    } catch (error) {
      this.emit('error', error);
      throw error;
    }
  }

  /**
   * Cleanup and destroy the pool tracker instance
   */
  async cleanup(): Promise<void> {
    this.disposed = true;
    this.stopWatchingGuanaco();
    try {
      // Disable reconnection to prevent new attempts
      this.reconnectionOpts.enable = false;

      // Clear reconnection timeout if it exists
      if (this._reconnectTimeout) {
        clearTimeout(this._reconnectTimeout);
        this._reconnectTimeout = null;
      }

      // Close RPC client connection
      if (this.rpcClient.ws) {
        try {
          this.rpcClient.ws.close();
        } catch (error) {
          console.warn('MultiCauldronPoolTracker | Error closing WebSocket during cleanup:', error);
        }
      }

      // Remove all event listeners
      this.removeAllListeners();

      // Reset state variables
      this.tokenPools.clear();
      this.subscribedTokenIds.clear();
      this.pendingTokenIds.clear();
      this._connectionState = 'disconnected';
      this.isConnecting = false;
      this._currentRetries = 0;
    } catch (error) {
      console.error('MultiCauldronPoolTracker | Error during cleanup:', error);
    }
  }

  /**
   * Handle incoming WebSocket messages
   */
  private onAnyMessage(...args: unknown[]): void {
    console.log('MultiCauldronPoolTracker | onAnyMessage', args);
    try {
      const message = args[0] as { data: string };
      const data = JSON.parse(message.data);
      if (data?.result?.type === 'update') {
        this.contractSubscribeUpdate(data.result as ContractSubscribeData);
      }
    } catch (error) {
      console.error('MultiCauldronPoolTracker | onAnyMessage error', error);
    }
  }

  /**
   * Process contract subscription updates
   */
  private contractSubscribeUpdate(data: ContractSubscribeData, requestedId?: string): PoolV0[] {
    if (this.disposed) return []
    if (!Array.isArray(data.utxos) || data.utxos.length > 10000) throw new Error('Invalid Cauldron pool snapshot')
    const tokenId = requestedId ?? data.utxos[0]?.token_id
    if (!tokenId || !/^[0-9a-f]{64}$/.test(tokenId)) return []
    if (!requestedId && !this.subscribedTokenIds.has(tokenId)) return []
    const next = new Map(data.type === 'initial' ? [] :
      (this.tokenPools.get(tokenId) || []).map(pool => [pool.utxoHash, pool] as const))
    for (const row of data.utxos) {
      if (row.token_id !== tokenId || typeof row.is_withdrawn !== 'boolean') throw new Error('Invalid Cauldron pool category')
      if (!row.is_withdrawn) {
        if (!/^[0-9a-f]{40}$/.test(row.pkh) || !/^[0-9a-f]{64}$/.test(row.new_utxo_txid) ||
          !Number.isInteger(row.new_utxo_n) || row.new_utxo_n < 0 || row.new_utxo_n > 0xffffffff ||
          !this.validReserve(row.sats, 2100000000000000n) || !this.validReserve(row.token_amount, 0x7fffffffffffffffn)) {
          throw new Error('Invalid Cauldron pool')
        }
        const utxoHash = row.spent_utxo_hash === '' ? row.new_utxo_txid + ':' + row.new_utxo_n : row.new_utxo_hash
        next.set(utxoHash, { ...microPoolToPoolV0(row) as PoolV0, utxoHash })
      }
    }
    if (data.type === 'update') for (const row of data.utxos) next.delete(row.spent_utxo_hash)
    const pools = Array.from(next.values())
    const outpoints = new Set(pools.map(pool => binToHex(pool.outpoint.txhash) + ':' + pool.outpoint.index))
    if (outpoints.size !== pools.length) throw new Error('Duplicate Cauldron pool outpoint')
    this.tokenPools.set(tokenId, pools)
    this.emit('pool-updated', { tokenId, type: data.type } as PoolUpdatedEvent)
    return pools
  }

  private validReserve(value: unknown, maximum: bigint) {
    if (!(typeof value === 'number' && Number.isSafeInteger(value)) &&
      !(typeof value === 'string' && /^[1-9][0-9]{0,18}$/.test(value))) return false
    const amount = BigInt(value as string | number)
    return amount > 0n && amount <= maximum
  }

  /**
   * Returns filtered pools for a specific token
   */
  getFilteredPools(tokenId: string): LiquidityPool[] {
    const MAX = (1n << 63n) - 1n;
    const pools = this.getPoolsForToken(tokenId);
    return pools.filter(pool => {
      const K = pool.output.amount * pool.output.token.amount;
      return K < MAX;
    });
  }

  /**
   * Calculate price from pools for a specific token
   */
  getPriceFromPools(opts: PriceOptions): string | null {
    const { tokenId, isBuyingToken, tokenDecimals = 0 } = opts;

    const pools = this.getPoolsForToken(tokenId);
    if (!pools?.length) return null;
    
    const total_supply = pools
      .map(pool => isBuyingToken ? pool.output.token.amount : pool.output.amount)
      .reduce((subtotal, supply) => subtotal + supply, 0n);
    
    let demand = total_supply * 1n / 100n;
    if (isBuyingToken && demand < 1n * BigInt(10 ** tokenDecimals)) {
      demand = 1n * BigInt(10 ** tokenDecimals);
    } else if (!isBuyingToken && demand < 1_00_000_000n) {
      demand = 1_00_000_000n;
    }
  
    if (demand > total_supply) demand = total_supply * 50n / 100n;

    const tradeResult = attemptTrade({
      pools: pools,
      isBuyingToken: isBuyingToken,
      demand: demand,
      supply: 0n,
    });
    return this.parseRate(tradeResult.summary.rate, tokenDecimals, isBuyingToken);
  }

  /**
   * Parse rate to price string
   */
  parseRate(rate: Fraction, tokenDecimals: number, isBuyingToken: boolean): string {
    return parseRate(rate, tokenDecimals, isBuyingToken);
  }

  /**
   * Set mock pools for a token (for testing purposes)
   * @param tokenId - The token ID to set pools for
   * @param pools - Array of mock PoolV0 objects
   */
  setMockPools(tokenId: string, pools: PoolV0[]): void {
    this.tokenPools.set(tokenId, pools.map(pool => ({ ...pool, utxoHash: binToHex(pool.outpoint.txhash) + ':' + pool.outpoint.index })));
    this.subscribedTokenIds.add(tokenId);
  }

  /**
   * Checks if there is on going fetching of pools for a token via api
   */
  isFetchingPoolsFromApi(tokenId: string): boolean {
    return this.apiFetchPromises.has(tokenId)
  }

  /**
   * Updates the pool map through API requests.
   * The implementation is designed such that there will be at most 1 api call happening for
   * fetching 1 token even if calls for fetching 1 token is spammed.
   * 
   * @fires MultiCauldronPoolTracker#"pool-updated"
   */
  async updatePoolsViaAPI(tokenId: string): Promise<PoolV0[]> {
    const existing = this.apiFetchPromises.get(tokenId);
    if (existing) return existing;
    try {
      const promise = this._updatePoolsViaAPI(tokenId);
      this.apiFetchPromises.set(tokenId, promise);
      return await promise;
    } finally {
      this.apiFetchPromises.delete(tokenId);
    }
  }

  private async _updatePoolsViaAPI(tokenId: string): Promise<PoolV0[]> {
    this.watchGuanaco(tokenId);
    const params = { token: tokenId };
    const path = 'cauldron/pool/active';
    const response = await cauldronApiAxios.get(path, { params });

    const apiPools = response.data?.active;
    if (!Array.isArray(apiPools)) return Promise.reject({ response });
    const microPools = apiPools.map(pool => apiPoolToMicroPool(pool));
    if (this.isSubscribed(tokenId) && this._connectionState === 'connected') return this.tokenPools.get(tokenId) || [];
    return this.contractSubscribeUpdate({ type: 'initial', utxos: microPools }, tokenId);
  }
}

/**
 * Parse rate to price string
 */
export function parseRate(rate: Fraction, tokenDecimals: number, isBuyingToken: boolean): string {
  let multiplerDecimals = 8;
  let divisorDecimals = tokenDecimals;
  if (isBuyingToken) {
    multiplerDecimals = tokenDecimals;
    divisorDecimals = 8;
  }

  const multiplier = 10n ** BigInt(multiplerDecimals);
  const _price = rate.numerator * multiplier / rate.denominator;

  const divisor = 10 ** divisorDecimals;
  const price = Number(_price) / divisor;
  return price.toFixed(divisorDecimals);
}
