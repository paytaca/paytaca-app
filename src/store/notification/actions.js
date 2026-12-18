import { bus } from 'src/wallet/event-bus'
import { types } from './getters'
import Router from 'src/router'
import { getCurrentWalletHash } from 'src/utils/wallet-storage'
import { isNavigationFailure, NavigationFailureType } from 'vue-router'

const NotificationTypes = types()

export async function handleOpenedNotification(context) {
  const $router = Router()
  const openedNotification = context.getters['openedNotification']

  // Check if app is locked
  const lockAppEnabled = context.rootGetters['global/lockApp']
  const isUnlocked = context.rootGetters['global/isUnlocked']

  if (lockAppEnabled && !isUnlocked) {
    // Store the notification for later processing after unlock
    // The notification will be processed after unlock via push-notification-router
    $router.push($router.resolve({ name: 'push-notification-router' }))
    return
  }

  const route = await context.dispatch('getOpenedNotificationRoute')

  // Check for wallet_hash first (newer wallets)
  const notificationWalletHash = openedNotification?.data?.wallet_hash
  const currentWalletHash = getCurrentWalletHash()

  if (notificationWalletHash && typeof notificationWalletHash === 'string') {
    // Compare wallet hashes (normalize by trimming)
    const normalizedNotificationHash = notificationWalletHash.trim()
    const normalizedCurrentHash = currentWalletHash ? currentWalletHash.trim() : null

    if (!normalizedCurrentHash || normalizedNotificationHash !== normalizedCurrentHash) {
      $router.push($router.resolve({ name: 'push-notification-router' }))
      return
    }
    // If wallet hashes match, continue with routing
  } else {
    // Fall back to multi_wallet_index for backward compatibility (old wallets)
    const multiWalletIndex = parseInt(openedNotification?.data?.multi_wallet_index, 10)
    const currentWalletIndex = context.rootGetters['global/getWalletIndex']

    if (Number.isSafeInteger(multiWalletIndex) && multiWalletIndex !== currentWalletIndex) {
      $router.push($router.resolve({ name: 'push-notification-router' }))
      return
    }
  }

  if (route) {
    const failure = await $router.push(route)
    // A cold-start tap can be dispatched before the router is installed; the
    // install's initial navigation then cancels ours. Keep the stash so the
    // post-boot handler (App.vue / push-notification-router) retries it
    // instead of clearing the intent and leaving the user on the home page.
    if (isNavigationFailure(
      failure,
      NavigationFailureType.aborted | NavigationFailureType.cancelled,
    )) return
  }
  context.dispatch('emitOpenedNotification')
}

export function emitOpenedNotification(context) {
  bus.emit('handle-push-notification', context.getters['openedNotification'])
  // The flow is complete — the stash (kept alive until here so the intent
  // survives app locks/backgrounding) can finally be discarded
  localStorage.removeItem('push_opened_notification')
  context.commit('clearOpenedNotification')
}
export function getOpenedNotificationRoute(context) {
  const $router = Router()
  const openedNotification = context.getters['openedNotification']

  let route = null
  switch(openedNotification?.data?.type) {
    case(NotificationTypes.MAIN_TRANSACTION):
      if (openedNotification?.data?.txid) {
        route = {
          name: 'transaction-detail',
          params: { txid: openedNotification.data.txid },
          query: Object.assign(
            {},
            openedNotification?.data?.token_id
              ? { category: openedNotification.data.token_id }
              : {}
          ),
        }
      } else {
        route = { name: 'transaction-index' }
      }
      break
    case(NotificationTypes.ANYHEDGE_MATURED):
    case(NotificationTypes.ANYHEDGE_CONTRACT_CANCELLED):
    case(NotificationTypes.ANYHEDGE_OFFER_SETTLED):
    case(NotificationTypes.ANYHEDGE_REQUIRE_FUNDING):
    case(NotificationTypes.ANYHEDGE_MUTUAL_REDEMPTION_UPDATE):
    case(NotificationTypes.ANYHEDGE_MUTUAL_REDEMPTION_COMPLETE):
      route = { name: 'app-any-hedge' }
      break
    case(NotificationTypes.SBCH_TRANSACTION):
      route = { name: 'transaction-index' }
      break
    case (NotificationTypes.MARKETPLACE_ORDER_CREATED):
    case (NotificationTypes.MARKETPLACE_ORDER_STATUS_UPDATE):
    case (NotificationTypes.MARKETPLACE_ORDER_AUTOCOMPLETE_NOTICE):
    case (NotificationTypes.MARKETPLACE_ORDER_INCOMING_CALL):
      route = {
        name: 'app-marketplace-order',
        params: { orderId: openedNotification?.data?.order_id },
      }
      break
    case (NotificationTypes.PENDING_ESCROW_SETTLEMENT_APPEAL):
      route = {
        name: 'app-marketplace-arbiter',
      }
      break
    case (NotificationTypes.MARKETPLACE_CHAT_UNREAD_MESSAGES):
      if (openedNotification?.data?.escrow_contract_address) {
        route = {
          name: 'app-marketplace-arbiter',
        }
      } else {
        route = {
          name: 'app-marketplace-order',
          params: { orderId: openedNotification?.data?.order_id },
        }
      }
      break
    case(NotificationTypes.NOSTR_EVENT):
      route = { name: 'app-chat' }
      break
    case(NotificationTypes.PAYMENT_REQUEST):
      route = {
        name: 'transaction-send',
        query: Object.assign({
          assetId: openedNotification?.data?.assetId || 'bch',
          network: openedNotification?.data?.network ||'BCH',
          tokenType: openedNotification?.data?.token_type || undefined,
          simpleNft: openedNotification?.data?.simple_nft,
          symbol: openedNotification?.data?.symbol,
          amount: openedNotification?.data?.amount,
          fixed: openedNotification?.data?.fixed,
          recipient: openedNotification?.data?.recipient,
          image: openedNotification?.data?.image,
          commitment: openedNotification?.data?.commitment,
          capability: openedNotification?.data?.capability,
          paymentUrl: String(openedNotification?.data?.payment_url),
          useAddressPath: openedNotification?.data?.use_address_path,
        }),
      }
      break
    case(NotificationTypes.PAYMENTHUB_INSUFFICIENT_BALANCE):
      route = {
        name: 'payment-hub-subscriptions-index',
        query: { subId: openedNotification?.data?.subId },
      }
      break;
    default:
      // P2P exchange (Ramp) pushes carry no type, only an order_id or an ad_id
      if (Number.isSafeInteger(parseInt(openedNotification?.data?.ad_id, 10))) {
        route = {
          name: 'p2p-ads-edit-form',
          params: { ad: openedNotification.data.ad_id },
        }
      } else if (Number.isSafeInteger(parseInt(openedNotification?.data?.order_id, 10))) {
        route = {
          name: 'p2p-order',
          params: { order: openedNotification.data.order_id },
        }
      }
      break
  }

  try {
    if (!route) return null
    return $router.resolve(route)
  } catch (error) { console.error(error) }
  return null
}
