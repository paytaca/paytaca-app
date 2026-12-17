import { reactive, markRaw } from 'vue'
import { boot } from 'quasar/wrappers'
import { PushNotifications } from '@capacitor/push-notifications';
import { App } from '@capacitor/app'
import { registerPlugin } from '@capacitor/core'
import { Capacitor } from '@capacitor/core';
import { Device } from '@capacitor/device';
import Watchtower from 'watchtower-cash-js';
import { Platform } from 'quasar'
import { Store } from 'src/store';
import { NOTIFS_URL } from 'src/utils/engagementhub-utils/api'
import {
  buildHubSubscribePayload,
  buildHubUnsubscribePayload,
  buildWatchtowerSubscribePayload,
  reconcileHubSubscriptions,
  updateSubscriptionSnapshot
} from 'src/utils/push-subscription-reconcile'


const PushNotificationSettings = registerPlugin('PushNotificationSettings');
const PluginAvailability = {
  PushNotifications: Capacitor.isPluginAvailable('PushNotifications'),
  PushNotificationSettings: Capacitor.isPluginAvailable('PushNotificationSettings'),
}

const NOTIFICATIONS_DECLINE_COUNT_KEY = 'pushNotificationsPermissionDeclineCount'
const MAX_NOTIFICATIONS_DECLINE_COUNT = 7

/**
 * This is a proxy events emitter for PushNotification plugin's events
 * - Created a proxy emitter class since the original event emitter lack removing specific event listeners
 * - This is meant to be singleton class, use `PushNotificationsEventEmitter.getInstance()` to access
 */
class PushNotificationsEventEmitter {
  static events = [
    'registration',
    'registrationError',
    'pushNotificationReceived',
    'pushNotificationActionPerformed',
  ]

  /**
   * @returns {PushNotificationsEventEmitter}
   */
  static getInstance() {
    if (!PushNotificationsEventEmitter.instance) {
      PushNotificationsEventEmitter.instance = new PushNotificationsEventEmitter()
    }

    return PushNotificationsEventEmitter.instance
  }

  constructor() {
    if (PushNotificationsEventEmitter.instance) return PushNotificationsEventEmitter.instance
    PushNotificationsEventEmitter.instance = this

    this.listeners = {}
    this.pendingEvents = {}
    this.replaying = false

    this.eventHandlers = {}
    PushNotificationsEventEmitter.events.forEach(eventName => {
      this.eventHandlers[eventName] = eventData => this.emitEvent(eventName, eventData)
    })
    this.setupEventHandlers()
  }

  setupEventHandlers() {
    Object.getOwnPropertyNames(this.eventHandlers)
      .forEach(eventName => {
        if (!PluginAvailability.PushNotifications) {
          console.log('Push notifications not available, skipping addListener')
          return
        }
        PushNotifications.addListener(eventName, this.eventHandlers[eventName])
      })
  }

  addEventListener(eventName='', callback) {
    if (!eventName || typeof callback !== 'function') return
    if (!Array.isArray(this.listeners[eventName])) this.listeners[eventName] = []
    if (this.listeners[eventName].indexOf(callback) >= 0) return
    this.listeners[eventName].push(callback)

    // Replay events delivered before any subscriber attached (e.g. the retained
    // cold-start tap, which Capacitor delivers during boot module evaluation)
    const pending = this.pendingEvents[eventName]
    if (Array.isArray(pending) && pending.length > 0) {
      this.pendingEvents[eventName] = []
      this.replaying = true
      pending.forEach(data => {
        try {
          callback(data)
        } catch (error) {
          console.error(error)
        }
      })
      this.replaying = false
    }
  }

  removeEventListener(eventName='', callback) {
    if (!Array.isArray(this.listeners[eventName])) return

    const index = this.listeners[eventName].indexOf(callback)
    if (index >= 0) {
      this.listeners[eventName].splice(index, 1);
    }
  }

  emitEvent(eventName, data) {
    const listeners = this.listeners[eventName]
    if (!Array.isArray(listeners) || listeners.length === 0) {
      // Buffer events arriving before subscribers attach, otherwise the
      // retained cold-start tap is dropped silently
      if (!Array.isArray(this.pendingEvents[eventName])) this.pendingEvents[eventName] = []
      this.pendingEvents[eventName].push(data)
      return
    }
    listeners
      .forEach(callback => {
        try {
          callback(data)
        } catch(error) {
          console.error(error)
        }
      })
  }
}

class PushNotificationsManager {
  constructor() {
    this.watchtower = new Watchtower()
    this.events = PushNotificationsEventEmitter.getInstance()
    this.registrationToken = ''
    this.deviceId = ''
    this.appInfo = null
    this.registrationTokenError= 'no error'
    this.permissionStatus = null
    this.isEnabled = null

    this.isPushConfigured().then(configured => {
      if (!configured) {
        console.warn('Push notifications disabled: Firebase is not configured for this build')
        return
      }
      this.fetchRegistrationToken()
        .catch(error => {
          this.registrationTokenError = error
        })
    })
    this.fetchDeviceId()

    this.subscriptionInfo = {}
  }

  fetchAppInfo() {
    return App.getInfo()
      .then(response => {
        this.appInfo = response
        return response
      })
  }

  /**
   * @returns {Promise<{ isEnabled:Boolean }>}
   */
  async isPushNotificationEnabled() {
    if (!PluginAvailability.PushNotifications) return { isEnabled: null }
    return PushNotificationSettings.getNotificationStatus()
      .catch(error => {
        if (error.code === 'UNIMPLEMENTED') return { isEnabled: null }
        return Promise.reject(error)
      })
      .then(response => {
        this.isEnabled = response?.isEnabled
        return response
      })
  }

  /**
   * @param {{message: String, title: String}} opts
   * @returns {Promise<{ resultCode:Number, isEnabled:Boolean, data:any }>}
   */
  async openPushNotificationsSettings() {
    if (this._openSettingsPromise) return this._openSettingsPromise
    this._openSettingsPromise = PushNotificationSettings.openNotificationSettings()
    return this._openSettingsPromise
      .catch(error => {
        if (error.code === 'UNIMPLEMENTED') return { isEnabled: null }
        return Promise.reject(error)
      })
      .then(response => {
        this.isEnabled = response?.isEnabled
        return response
      })
      .finally(() => {
        this._openSettingsPromise = undefined
      })
  }

  /**
   * @param {{message: String, title: String}} opts
   * @returns {Promise<{ resultCode:Number, isEnabled:Boolean, data:any } | null>}
   */
  async openPushNotificationsSettingsPrompt(opts) {
    if (!PluginAvailability.PushNotificationSettings) {
      return
    }

    if (!this.canRequestPermission) return

    if (this._openSettingsPromptPromise) return this._openSettingsPromptPromise
    this._openSettingsPromptPromise = PushNotificationSettings.openNotificationSettingsPrompt(opts)
    return this._openSettingsPromptPromise
      .catch(error => {
        if (error.code === 'UNIMPLEMENTED') return { isEnabled: null }
        return Promise.reject(error)
      })
      .then(response => {
        this.isEnabled = response?.isEnabled
        return response
      })
      .finally(() => {
        this._openSettingsPromptPromise = undefined
      })
  }

  checkPermissions() {
    if (!PluginAvailability.PushNotifications) return Promise.resolve()
    return PushNotifications.checkPermissions()
      .then(response => {
        this.permissionStatus = response?.receive
        if (this.permissionStatus === 'granted') this.resetDeclineCount()
        return Promise.resolve(response)
      })
  }

  /**
   * Number of times the user has declined the notifications permission prompt.
   * Persisted across app launches so we can stop asking after
   * MAX_NOTIFICATIONS_DECLINE_COUNT declines.
   */
  getDeclineCount() {
    const count = parseInt(localStorage.getItem(NOTIFICATIONS_DECLINE_COUNT_KEY), 10)
    return Number.isInteger(count) && count > 0 ? count : 0
  }

  setDeclineCount(count) {
    try {
      localStorage.setItem(NOTIFICATIONS_DECLINE_COUNT_KEY, String(count))
    } catch (error) {
      console.warn('Failed to persist notification permission decline count:', error)
    }
  }

  resetDeclineCount() {
    try {
      localStorage.removeItem(NOTIFICATIONS_DECLINE_COUNT_KEY)
    } catch (error) {
      console.warn('Failed to reset notification permission decline count:', error)
    }
  }

  get canRequestPermission() {
    return this.getDeclineCount() < MAX_NOTIFICATIONS_DECLINE_COUNT
  }

  requestPermission() {
    if (!PluginAvailability.PushNotifications) return Promise.resolve()
    if (!this.canRequestPermission) return Promise.resolve({ receive: this.permissionStatus })
    return PushNotifications.requestPermissions()
      .then(response => {
        this.permissionStatus = response?.receive
        if (this.permissionStatus === 'granted') {
          this.resetDeclineCount()
        } else {
          this.setDeclineCount(this.getDeclineCount() + 1)
        }
        return Promise.resolve(response)
      })
  }

  /**
   * @param {Object} opts 
   * @param {Number} opts.timeout
   */
  fetchRegistrationToken(opts) {
    if (!PluginAvailability.PushNotifications) return Promise.resolve()
    return this.isPushConfigured().then(configured => {
      if (!configured) {
        const error = new Error('Push notifications are unavailable: Firebase is not configured for this build')
        error.name = 'PushNotConfigured'
        console.warn(error.message)
        throw error
      }
      return this._register(opts)
    })
  }

  /**
   * Whether this build has Firebase options Firebase itself would accept.
   * Registering without them throws natively inside the push plugin's thread,
   * which Capacitor rethrows on the main thread and kills the app.
   * Platforms without the native probe (iOS, web) are assumed configured.
   */
  isPushConfigured() {
    if (Capacitor.getPlatform() !== 'android') return Promise.resolve(true)
    if (!PluginAvailability.PushNotificationSettings) return Promise.resolve(false)
    return PushNotificationSettings.isPushConfigured()
      .then(response => response?.configured === true)
      .catch(error => {
        if (error?.code === 'UNIMPLEMENTED') return true
        console.warn('Failed to read push notification configuration:', error)
        return false
      })
  }

  _register(opts) {
    const manager = this
    return new Promise((resolve, reject) => {
      const registrationSuccessHandler = token => {
        manager.registrationToken = token?.value || token
        resolve(token)
        removeListeners()
      }
      const registrationErrorHandler = error => {
        reject(error)
        removeListeners()
      }

      const removeListeners = () => {
        this.events.removeEventListener('registration', registrationSuccessHandler)
        this.events.removeEventListener('registrationError', registrationErrorHandler)
      }

      this.events.addEventListener('registration', registrationSuccessHandler)
      this.events.addEventListener('registrationError', registrationErrorHandler)
      setTimeout(() => {
        const error = new Error('Timeout exceeded')
        error.name = 'RegistrationTokenTimeout'
        reject(error)
        removeListeners()
      }, opts?.timeout || 30 * 1000)

      PushNotifications.register()
    })
  }

  fetchDeviceId() {
    return Device.getId()
      .then(response => {
        const deviceId = response?.uuid || response?.identifier
        if (!deviceId) throw response
        this.deviceId = deviceId
        return this.deviceId
      })
  }

  /**
   * @param {String[]} walletHashes
   * @param {Boolean} isCreateOrImport
   * @param {Boolean} pruneUnlisted - Treat `walletHashes` as this device's
   *   complete subscription set and unlink every wallet not listed. Only pass
   *   true when the caller really is sending every wallet the user has; the
   *   default keeps subscribing additive so a partial list cannot silently
   *   unsubscribe the user's other wallets.
   */
  async subscribe(walletHashes, isCreateOrImport = false, pruneUnlisted = false) {
    if (!(await this.isPushConfigured())) {
      console.warn('Aborting push notification subscribe: Firebase is not configured for this build')
      return
    }

    if (!this.deviceId) await this.fetchDeviceId()
    if (!this.registrationToken) await this.fetchRegistrationToken()


    // do not ask for permission to save device ID during wallet creation/import
    if (!isCreateOrImport) {
      await this.checkPermissions()
      if (this.permissionStatus !== 'granted' && this.canRequestPermission) {
        await this.requestPermission()
      }
      if (this.permissionStatus !== 'granted') {
        console.warn('Aborting push notification subscribe due to permission status:', this.permissionStatus)
        return
      }
    }

    const deviceInfo = {
      registration_id: this.registrationToken,
      device_id: this.deviceId,
    }

    let devicePayload = {}
    const platform = Capacitor.getPlatform()
    if (platform === 'ios') {
      devicePayload = { apns_device: deviceInfo }
    } else if (platform === 'android') {
      devicePayload = {
        gcm_device: {
          ...deviceInfo,
          device_id: BigInt('0x' + deviceInfo.device_id).toString()
        }
      }
    }

    const watchtowerData = buildWatchtowerSubscribePayload(walletHashes, devicePayload, pruneUnlisted)
    const response = await this.watchtower.BCH._api.post(
      '/push-notifications/subscribe/',
      watchtowerData,
    )

    const deviceTarget = this.getDeviceTarget()
    await reconcileHubSubscriptions({
      walletHashes,
      pruneUnlisted,
      deviceId: this.deviceId,
      subscribeOne: (walletHash) => NOTIFS_URL.post(
        'subscribe/',
        buildHubSubscribePayload(walletHash, devicePayload),
        { signWithWallet: walletHash }
      ),
      unsubscribeOne: deviceTarget
        ? (walletHash) => NOTIFS_URL.post(
            'unsubscribe/',
            buildHubUnsubscribePayload(walletHash, deviceTarget),
            { signWithWallet: walletHash }
          )
        : undefined,
    })

    this.subscriptionInfo = response?.data
    return response
  }

  getDeviceTarget() {
    const platform = Capacitor.getPlatform()
    if (platform === 'ios') return { apns_device_id: this.deviceId }
    if (platform === 'android') return { gcm_device_id: BigInt('0x' + this.deviceId).toString() }
    return null
  }

  async unsubscribe(walletHashes) {
    if (!this.deviceId) await this.fetchDeviceId()

    if (!this.deviceId) return console.log('Aborting unsubscribe, no device id')

    const deviceTarget = this.getDeviceTarget()
    if (!deviceTarget) return console.log('Aborting unsubscribe, no valid platform found')

    const data = {
      wallet_hashes: walletHashes,
      ...deviceTarget
    }

    const response = await this.watchtower.BCH._api.post(
      '/push-notifications/unsubscribe/',
      data,
    )

    const hashes = [...new Set((walletHashes || []).filter(Boolean))]
    for (const walletHash of hashes) {
      try {
        await NOTIFS_URL.post(
          'unsubscribe/',
          buildHubUnsubscribePayload(walletHash, deviceTarget),
          { signWithWallet: walletHash }
        )
        updateSubscriptionSnapshot(this.deviceId, walletHash, false)
      } catch (error) {
        console.error('Push unsubscription failed:', error)
      }
    }

    console.log('Unsubscribed to push notifications', {
      data: data,
      result: response?.data
    })

    return response?.data
  }
}

export const pushNotificationsManager = new PushNotificationsManager()

export default boot(({ app }) => {
  const store = Store

  if (Platform.is.mobile) {
    const manager = reactive(
      markRaw(pushNotificationsManager)
    )

    manager.events.addEventListener(
      'pushNotificationReceived',
      (notification) => {
        console.log('Notification:', notification)
      }
    )
  
    // Vuex notification module will act as the event bus for events when user opens app using
    // push notifications, any page expected to do something when a push notification arrives
    // should be handled within the page itself
    // the routing however will be handled by the App.vue & notification module
    // The reason is to have the same handlers for both cases where the app is closed/open
    manager.events.addEventListener(
      'pushNotificationActionPerformed',
      notificationAction => {
        const notification = notificationAction?.notification
        if (!notification) return

        // Always persist the tapped notification, including warm taps. The
        // in-memory copy is cleared whenever the app goes inactive (lock
        // screen, biometric prompt), and push-notification-router recovers
        // from this stash after unlock. Without it a warm tap routed through
        // the lock screen falls back to the home page.
        try {
          localStorage.setItem('push_opened_notification', JSON.stringify(notification))
        } catch (err) {
          console.error('Failed to stash opened push notification:', err)
        }

        // Dispatch immediately only when the store is hydrated and the event
        // was not replayed. Two cold-start cases stay on the stash instead:
        // 1. Event delivered during boot module evaluation, before this listener
        //    attaches — the store is not hydrated yet (a commit would be wiped
        //    by the vuex boot's replaceState)
        // 2. Event replayed by the emitter when this listener attaches — the
        //    store is hydrated but the router is not installed yet
        // App.vue processes the stash after boot completes
        if (!store.state.global.bootHydrated || manager.events.replaying) {
          return
        }
        store.commit('notification/setOpenedNotification', notification)
        store.dispatch('notification/handleOpenedNotification')
      },
    )

    // Clear notification state when app is closed
    App.addListener('appStateChange', ({ isActive }) => {
      if (!isActive) {
        store.commit('notification/clearOpenedNotification')
      }
    })
  
    app.config.globalProperties.$pushNotifications = manager
    app.provide('$pushNotifications', manager)
  }

})
