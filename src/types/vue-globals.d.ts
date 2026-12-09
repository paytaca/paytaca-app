import type { Store } from 'vuex'
import type { AxiosInstance } from 'axios'
import type { RootState } from 'src/store'
import type { requestManager } from 'src/utils/request-manager'
import type { geolocationManager } from 'src/boot/geolocation'
import type { pushNotificationsManager } from 'src/boot/push-notifications'
import type { sanitizeHtml } from 'src/boot/sanitize-html'

declare module 'vue' {
  interface ComponentCustomProperties {
    $store: Store<RootState>
    $copyText: (text: string, container?: HTMLElement) => Promise<unknown>
    $axios: AxiosInstance
    $connectaAxios: AxiosInstance
    $requestManager: typeof requestManager
    $leaflet: unknown
    $geolocation: typeof geolocationManager
    $sanitizeHtml: typeof sanitizeHtml
    $pushNotifications: typeof pushNotificationsManager
  }
}

export {}
