import { createStore } from 'vuex'
import createPersistedState from 'vuex-persistedstate'
// import VuexPersistence from 'vuex-persist'
// import localforage from 'localforage'
// import { sanitizeForIndexedDB } from 'src/utils/migrate-localstorage-to-indexdb'

import anyhedge from './anyhedge'
import global from './global'
import darkmode from './darkmode'
import market from './market'
import marketplace from './marketplace'
import assets from './assets'
import paytacapos from './paytacapos'
import walletconnect from './walletconnect'
import notification from './notification'
import ramp from './ramp'
import stablehedge from './stablehedge'
import multisig from './multisig'
import subscription from './subscription'
import wizardconnect from './wizardconnect'
import nostrChat from './nostr-chat'
import card from './card'

type ModuleState<M> = M extends { state: () => infer S } ? S : never

export interface RootState {
  anyhedge: ModuleState<typeof anyhedge>
  global: ModuleState<typeof global>
  darkmode: ModuleState<typeof darkmode>
  assets: ModuleState<typeof assets>
  market: ModuleState<typeof market>
  marketplace: ModuleState<typeof marketplace>
  paytacapos: ModuleState<typeof paytacapos>
  walletconnect: ModuleState<typeof walletconnect>
  notification: ModuleState<typeof notification>
  ramp: ModuleState<typeof ramp>
  stablehedge: ModuleState<typeof stablehedge>
  multisig: ModuleState<typeof multisig>
  subscription: ModuleState<typeof subscription>
  wizardconnect: ModuleState<typeof wizardconnect>
  nostrChat: ModuleState<typeof nostrChat>
  card: ModuleState<typeof card>
}

type Loose = Record<string, unknown>

// const vuexLocal = new VuexPersistence({
//   key: 'vuex',
//   storage: localforage,
//   asyncStorage: true,
//   reducer: (state) => sanitizeForIndexedDB(state)
// })

/*
 * If not building with SSR mode, you can
 * directly export the Store instantiation;
 *
 * The function below can be async too; either use
 * async/await or return a Promise which resolves
 * with the Store instance.
 */

/**
 * Custom serializer that handles circular references and non-serializable objects
 * @param {any} obj - Object to serialize
 * @param {Map} seen - Map of already seen objects to detect circular references
 * @returns {any} Serializable version of the object
 */
function serializeState (obj: unknown, seen: Map<object, boolean> = new Map()): unknown {
  // Handle null and undefined
  if (obj === null || obj === undefined) {
    return obj
  }
  
  // Handle primitives
  if (typeof obj !== 'object') {
    return obj
  }
  
  // Handle arrays
  if (Array.isArray(obj)) {
    // Check for circular reference
    if (seen.has(obj)) {
      return '[Circular Array]'
    }
    seen.set(obj, true)
    const result: unknown[] = obj.map(item => serializeState(item, seen))
    seen.delete(obj)
    return result
  }
  
  // Handle Date objects
  if (obj instanceof Date) {
    return obj.toISOString()
  }
  
  // Handle Error objects
  if (obj instanceof Error) {
    return {
      name: obj.name,
      message: obj.message,
      stack: obj.stack
    }
  }
  
  // Skip Proxy objects and other non-serializable objects
  if (obj && typeof obj === 'object') {
    // Check for circular reference
    if (seen.has(obj)) {
      return '[Circular]'
    }
    seen.set(obj, true)
    
    try {
      // Try to serialize, but skip if it fails
      const serialized: Loose = {}
      for (const key in obj) {
        if (Object.prototype.hasOwnProperty.call(obj, key)) {
          try {
            const value = (obj as Loose)[key]
            
            // Skip functions and symbols
            if (typeof value === 'function' || typeof value === 'symbol') {
              continue
            }

            // Skip session-scoped blob URLs that don't survive page reloads
            if (key === 'localVideoUrl') {
              continue
            }
            
            // Skip wallet instances and other complex objects that might have circular refs
            // Check for common non-serializable patterns
            if (value && typeof value === 'object') {
              // Skip if it looks like a wallet instance (has methods that suggest it's a class instance)
              if (value.constructor && value.constructor.name && 
                  (value.constructor.name.includes('Wallet') || 
                   value.constructor.name.includes('RampWallet'))) {
                // Keep only serializable properties
                if ((value as Loose).walletHash) {
                  serialized[key] = { walletHash: (value as Loose).walletHash }
                } else {
                  continue
                }
              } else {
                serialized[key] = serializeState(value, seen)
              }
            } else {
              serialized[key] = value
            }
          } catch (e) {
            // Skip properties that can't be serialized
            continue
          }
        }
      }
      seen.delete(obj)
      return serialized
    } catch (e) {
      seen.delete(obj)
      // If serialization fails, return empty object
      return {}
    }
  }
  
  return obj
}

/**
 * Number of most-recent messages kept per room in localStorage. Enough to paint
 * a conversation list preview and fill the initial viewport instantly, while
 * bounding the persisted payload. Older history is re-fetched from relays.
 */
const PERSISTED_MESSAGES_PER_ROOM = 30

/**
 * Custom reducer to filter out non-serializable data from state
 * @param {Object} state - Vuex state
 * @returns {Object} Serializable state
 */
function reducer (state: Loose) {
  // Create a deep copy without circular references or non-serializable objects
  const serialized: Loose = {}
  
  for (const moduleName in state) {
    if (Object.prototype.hasOwnProperty.call(state, moduleName)) {
      try {
        // Special handling for ramp and paytacapos stores with wallet-specific structure
        if (moduleName === 'ramp' || moduleName === 'paytacapos' || moduleName === 'nostrChat') {
          const moduleState = state[moduleName] as Loose & { byWallet?: Record<string, Loose> }
          const serializedByWallet: Loose = {}
          serialized[moduleName] = {
            byWallet: serializedByWallet,
            // Only include global state (not wallet-specific)
            ...(moduleName === 'ramp' ? {
              itemsPerPage: moduleState.itemsPerPage,
              featureToggles: moduleState.featureToggles
            } : {}),
            ...(moduleName === 'nostrChat' ? {
              relays: moduleState.relays,
              contacts: moduleState.contacts,
            } : {})
          }
          
          // Serialize wallet-specific state
          if (moduleState.byWallet) {
            for (const walletHash in moduleState.byWallet) {
              if (Object.prototype.hasOwnProperty.call(moduleState.byWallet, walletHash)) {
                const walletState = moduleState.byWallet[walletHash]
                // Remove non-serializable properties (like wallet instances) before serialization
                const cleanWalletState: Loose = {}
                for (const key in walletState) {
                  if (Object.prototype.hasOwnProperty.call(walletState, key)) {
                    const value = walletState[key]
                    
                    // Skip wallet instance - it contains circular references and methods
                    if (key === 'wallet' && value && typeof value === 'object') {
                      // Only keep walletHash if available
                      if ((value as Loose).walletHash) {
                        cleanWalletState.wallet = { walletHash: (value as Loose).walletHash }
                      }
                      continue
                    }

                    // Strip sensitive Nostr private keys from persisted nostrChat state
                    // (keys are re-derived from mnemonic on every initialize, so no need to persist them)
                    if (moduleName === 'nostrChat' && key === 'keys' && value && typeof value === 'object') {
                      cleanWalletState.keys = {
                        npub: (value as Loose).npub,
                        pubKeyHex: (value as Loose).pubKeyHex,
                      }
                      continue
                    }

                    // DM/group room lists, deleted rooms, and block lists live
                    // server-side, but the room list itself is cached so the
                    // chat index paints immediately on a cold start; SET_ROOMS
                    // reconciles the cache with the server's authoritative list.
                    if (moduleName === 'nostrChat' && key === 'rooms') {
                      if (Array.isArray(value)) {
                        cleanWalletState.rooms = value.map(r => ({
                          id: r.id,
                          type: r.type,
                          name: r.name,
                          members: r.members,
                          subject: r.subject,
                          nostrGroupId: r.nostrGroupId || null,
                          archived: !!r.archived,
                          owner: r.owner,
                          admins: r.admins,
                          createdAt: r.createdAt,
                          updatedAt: r.updatedAt,
                          lastMessageAt: r.lastMessageAt,
                        }))
                      }
                      continue
                    }
                    if (moduleName === 'nostrChat' && key === 'roomsLoaded') {
                      continue
                    }
                    if (moduleName === 'nostrChat' && ['deletedRooms', 'blockedContacts'].includes(key)) {
                      continue
                    }

                    // Typing indicators are ephemeral (auto-expire after 5s);
                    // never persist to localStorage.
                    if (moduleName === 'nostrChat' && key === 'typing') {
                      continue
                    }

                    // Chat messages grow without bound, so persisting them in
                    // full made every localStorage write serialize the entire
                    // history (megabytes) — and once the ~5MB quota was hit the
                    // write failed silently, taking wallet state with it. Keep
                    // only a bounded tail per room so conversations still paint
                    // instantly on reload; older history is re-fetched from
                    // relays and merged by message id.
                    if (moduleName === 'nostrChat' && key === 'messages') {
                      if (value && typeof value === 'object') {
                        const trimmed: Loose = {}
                        for (const roomId in value) {
                          if (!Object.prototype.hasOwnProperty.call(value, roomId)) continue
                          const msgs = (value as Loose)[roomId]
                          if (!Array.isArray(msgs)) continue
                          // Optimistic sends that never resolved must not come
                          // back as ghost messages after a restart; a failed
                          // one is re-rendered from its `failed` copy instead.
                          const settled = msgs.filter(m => !m || !m.pending)
                          if (settled.length > PERSISTED_MESSAGES_PER_ROOM) {
                            trimmed[roomId] = settled.slice(-PERSISTED_MESSAGES_PER_ROOM)
                          } else {
                            trimmed[roomId] = settled
                          }
                        }
                        cleanWalletState.messages = trimmed
                      }
                      continue
                    }

                    // MLS serialized group states contain the Ed25519 signing private
                    // key; they are persisted to IndexedDB (state-store.js) instead.
                    // Only the room→group mapping and key package metadata are persisted.
                    if (moduleName === 'nostrChat' && key === 'mls' && value && typeof value === 'object') {
                      const mls = value as Loose
                      cleanWalletState.mls = {
                        ready: mls.ready || false,
                        keyPackage: mls.keyPackage || null,
                        roomMlsMap: mls.roomMlsMap || {},
                        roomMlsNostrMap: mls.roomMlsNostrMap || {},
                        declinedWelcomeIds: mls.declinedWelcomeIds || {},
                        handledWelcomeIds: mls.handledWelcomeIds || {},
                        failedEventAttempts: mls.failedEventAttempts || {},
                        processedEventIds: mls.processedEventIds || {},
                        pendingInvitees: mls.pendingInvitees || {},
                        joinedMembers: mls.joinedMembers || {},
                      }
                      continue
                    }
                    
                    // Skip functions
                    if (typeof value === 'function') {
                      continue
                    }
                    
                    cleanWalletState[key] = value
                  }
                }
                serializedByWallet[walletHash] = serializeState(cleanWalletState, new Map())
              }
            }
          }
        } else if (moduleName === 'global') {
          // For global module, exclude session-only state like isUnlocked
          const globalState = state[moduleName]
          const serializedGlobal = serializeState(globalState) as Loose | null
          // Remove session-only state that should never be persisted
          if (serializedGlobal && typeof serializedGlobal === 'object') {
            delete serializedGlobal.isUnlocked
            delete serializedGlobal.rewardsSuspendedByWallet
            delete serializedGlobal.appInitialLoadComplete
            delete serializedGlobal.walletSwitchInProgress
            delete serializedGlobal.walletSwitchLoading
            delete serializedGlobal.bootHydrated
          }
          serialized[moduleName] = serializedGlobal
        } else if (moduleName === 'wizardconnect') {
          // Skip wizardconnect - connections are persisted separately via localStorage
          // in actions.js (paytaca:wizardConnectUris), and runtime state doesn't need persistence
          continue
        } else {
          // For other modules, serialize normally
          serialized[moduleName] = serializeState(state[moduleName])
        }
      } catch (e) {
        // If serialization fails for a module, skip it
        console.warn(`Failed to serialize ${moduleName} state:`, e)
      }
    }
  }
  
  return serialized
}

/**
 * Debounced localStorage persistence.
 *
 * vuex-persistedstate calls `setState` on every mutation. Serializing the
 * whole store (deep clone + JSON.stringify) synchronously on each one blocks
 * the main thread — measured at ~6ms per mutation with 3k messages, which adds
 * up to seconds during a relay history replay. We keep only the latest state
 * and flush once the burst settles, with a hard cap so nothing stays unsaved.
 */
const PERSIST_DEBOUNCE_MS = 500
const PERSIST_MAX_WAIT_MS = 5000
let pendingState: Loose | null = null
let pendingKey: string | null = null
let persistTimer: ReturnType<typeof setTimeout> | null = null
let persistMaxTimer: ReturnType<typeof setTimeout> | null = null

function writePersistedState () {
  if (pendingState === null) return
  const key = pendingKey
  const state = pendingState
  pendingState = null
  pendingKey = null
  clearPersistTimers()
  try {
    const serialized = reducer(state)
    window.localStorage.setItem(key as string, JSON.stringify(serialized))
  } catch (err) {
    // localStorage quota is ~5MB and shared by the whole app. A failed write
    // must not silently drop wallet state on subsequent mutations, so log it
    // loudly; the in-memory store remains authoritative.
    console.error('Error setting persisted state:', err)
  }
}

function clearPersistTimers () {
  if (persistTimer) {
    clearTimeout(persistTimer)
    persistTimer = null
  }
  if (persistMaxTimer) {
    clearTimeout(persistMaxTimer)
    persistMaxTimer = null
  }
}

function scheduleWrite () {
  if (!persistMaxTimer) {
    persistMaxTimer = setTimeout(() => {
      persistMaxTimer = null
      writePersistedState()
    }, PERSIST_MAX_WAIT_MS)
  }
  if (persistTimer) clearTimeout(persistTimer)
  persistTimer = setTimeout(() => {
    persistTimer = null
    writePersistedState()
  }, PERSIST_DEBOUNCE_MS)
}

// Flush pending state before the page is hidden or torn down, otherwise the
// last debounce window's mutations would be lost.
if (typeof window !== 'undefined') {
  const flushOnExit = () => {
    if (pendingState !== null) writePersistedState()
  }
  window.addEventListener('pagehide', flushOnExit)
  window.addEventListener('beforeunload', flushOnExit)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushOnExit()
  })
}

export const Store = createStore<RootState>({
  plugins: [
    // vuexLocal.plugin
    createPersistedState({
      // paths: [
      //   'global.network',
      //   'global.language',
      //   'global.country',
      //   'global.theme',
      //   'global.isChipnet',
      //   'global.enableStablhedge',
      //   'global.user',
      //   'global.online',
      //   'global.walletIndex',
      //   'global.denomination',
      //   'global.merchantActivity',
      //   'assets.assets',
      //   'assets.ignoredAssets',
      //   'assets.removedAssetIds'
      // ],
      // storage: window.localStorage,
      // `reducer` is intentionally not passed: the plugin calls
      // `setState(key, reducer(state))`, and our setState already runs
      // `reducer()`. Passing it here would serialize the whole store twice
      // on every mutation.
      getState: (key) => {
        try {
          const value = window.localStorage.getItem(key)
          if (!value) return null
          const parsed = JSON.parse(value)
          // Filter out undefined module states to prevent overwriting defaults
          if (parsed && typeof parsed === 'object') {
            for (const moduleName in parsed) {
              if (parsed[moduleName] === undefined || parsed[moduleName] === null) {
                delete parsed[moduleName]
              }
            }
          }
          return parsed
        } catch (err) {
          console.error('Error getting persisted state:', err)
          return null
        }
      },
      setState: (key, state) => {
        // Mutations can arrive in bursts (relay history replay, message
        // streaming, typing/read-receipt churn). Serializing the whole store
        // on each one blocks the main thread for milliseconds per mutation and
        // is what made chat open feel like a freeze. Coalesce them into a
        // single write after the burst settles, and keep a hard max wait so
        // state is never left unsaved for long.
        pendingState = state
        pendingKey = key
        scheduleWrite()
      }
    })
  ],
  modules: {
    anyhedge,
    global,
    darkmode,
    assets,
    market,
    marketplace,
    paytacapos,
    walletconnect,
    notification,
    ramp,
    stablehedge,
    multisig,
    subscription,
    wizardconnect,
    nostrChat,
    card
  },

  // enable strict mode (adds overhead!)
  // for dev mode only
  strict: Boolean(process.env.DEBUGGING)
})

export default function (/* { ssrContext } */) {
  return Store
}
