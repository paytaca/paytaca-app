import { boot } from 'quasar/wrappers'
import { App } from '@capacitor/app'
import { Capacitor, registerPlugin } from '@capacitor/core'

import { parseWalletConnectUri } from '../wallet/walletconnect'
import { parsePaymentUri } from 'src/wallet/payment-uri'
import { extractWifFromUrl } from 'src/wallet/sweep'

const NativeApp = registerPlugin('NativeApp')

let wizDeliverySeq = 0

export default boot(({ router, /* store */ }) => {
  const handleUrl = rawUrl => {
    const url = new URL(rawUrl);
    // The query can carry secrets (e.g. the wiz: key-exchange `s`, which
    // authenticates this wallet to the dapp), so log a copy without it.
    const logUrl = new URL(rawUrl);
    logUrl.search = '';
    console.log('App URL open', { url: logUrl });

    if (url.protocol === 'wiz:') {
      router.push({
        name: 'app-wizard-connect',
        // rawUrl rather than String(url): keeps the URI exactly as
        // it was tapped, no URL normalization. `t` is a per-delivery nonce —
        // without it, re-tapping the same link while the page is open pushes an
        // identical location, which resolves with a NavigationFailure and the
        // page never sees the delivery (its props come from route.query).
        query: { uri: String(rawUrl), confirm: 'true', t: `${Date.now()}-${++wizDeliverySeq}` }
      })
    } else if (/\/payment-request\/?$/.test(url.pathname) || /\/apps\/connecta\/?$/.test(url.pathname)) {
      const query = {}
      if (url.searchParams.has('d')) query.paymentRequestData = url.searchParams.get('d')
      else if (url.searchParams.has('orderId')) query.orderId = url.searchParams.get('orderId')

      router.push({ name: 'connecta', query: query })
    } else if (parseWalletConnectUri(url)) {
      router.push({
        name: 'app-wallet-connect',
        query: {
          uri: String(url)
        }
      })
    } else if(extractWifFromUrl(String(url))) {
      router.push({
        name: 'app-sweep',
        query: { w: extractWifFromUrl(String(url)) }
      })
    } else if (url.host === 'chat.paytaca.com' && /\/chatme\/?$/.test(url.pathname)) {
      // Chat invite: https://chat.paytaca.com/chatme?id=npub1...
      // Must be checked BEFORE the paytaca:/ethereum: payment branch below —
      // on iOS the invite opens as paytaca://chat.paytaca.com/chatme?... whose
      // protocol is paytaca: but is a deep link, not a payment URI.
      const rawId = (url.searchParams.get('id') || '').trim().toLowerCase()
      const npub = rawId.replace(/^nostr:/, '')
      if (/^npub1[a-z0-9]{58}$/.test(npub)) {
        router.push({ path: '/apps/chat', query: { npub } })
      }
    } else if (url.protocol === 'paytaca:' && url.host === 'live-activity') {
      // Order live activity tap: paytaca://live-activity?kind=p2p&orderId=123
      const kind = url.searchParams.get('kind')
      const orderId = url.searchParams.get('orderId')
      if (kind === 'p2p' && orderId) {
        router.push({ name: 'p2p-order', params: { order: orderId } })
      } else if (kind === 'marketplace' && orderId) {
        router.push({ name: 'app-marketplace-order', params: { orderId } })
      }
    } else if (url.host === 'marketplace.paytaca.com' && /^\/storefront\/[A-Za-z0-9_-]+\/?$/.test(url.pathname)) {
      // Storefront share: https://marketplace.paytaca.com/storefront/7
      // Must be checked BEFORE the paytaca:/ethereum: payment branch below —
      // iOS delivers the universal link as paytaca://marketplace.paytaca.com/storefront/7.
      const storefrontId = url.pathname.match(/^\/storefront\/([A-Za-z0-9_-]+)\/?$/)[1]
      router.push({ name: 'app-marketplace-storefront', params: { storefrontId } })
    } else if (url.protocol === 'bitcoincash:') {
      // will need to refactor to have similar behavior as in qr scanner page
      router.push({
        name: 'qr-reader',
        query: { decode: url.toString() },
      })
    } else if (['ethereum:', 'paytaca:'].indexOf(url.protocol) >= 0) {
      const query = { assetId: 'bch', paymentUrl: String(url) }
      try {
        const parsedPaymentUri = parsePaymentUri(
          String(url),
          { chain: url.protocol === 'ethereum:' ? 'smart' : 'main' },
        )
        // Legacy network-specific handling removed; route treated as BCH
        query.network = 'BCH'
      } catch(error) { console.error(error) }
      router.push({ name: 'transaction-send', query: query })
    } else if (url.host === 'explorer.paytaca.com') {
      // Paytaca Explorer transaction URL
      // Example: https://explorer.paytaca.com/tx/<txid>
      const match = url.pathname.match(/^\/tx\/([0-9a-fA-F]{64})\/?$/)
      if (match) {
        const txid = match[1]
        router.push({ name: 'transaction-list', query: { txid } })
      }
    } else if (url.host === 'gifts.paytaca.com' && url.pathname.match(/^\/claim\/?$/)) {
      router.push({ name: 'claim-gift', query: { claimShare: url.searchParams.get('code') } })
    } else if (url.host === 'p2p.paytaca.com' && url.pathname.match(/^\/ad\/share\/?$/)) {
      router.push({ name: 'exchange', query: { ad_id: url.searchParams.get('id') } })
    } else if (url.host === 'rewards.paytaca.com' && /\/referral\/?$/.test(url.pathname)) {
      const code = url.searchParams.get('code')
      const currentPath = router.currentRoute.value.path
      const isInWalletCreation = currentPath.startsWith('/accounts/create/step-')

      if (isInWalletCreation) {
        router.push({ name: 'wallet-create-step-2', query: { referralCode: code } })
      } else {
        router.push({ name: 'app-rewards', query: { code } })
      }
    } else if (
      (url.host === 'paymenthub.paytaca.com' || url.host === 'chipnet.paymenthub.paytaca.com') &&
      url.pathname.match('/plans')
    ) {
      const shortUuid = url.pathname.match('/plans/([A-Za-z0-9]+)/?')?.[1];
      router.push({ name: 'payment-hub-subscriptions-index', query: { plan: shortUuid } })
    }
  }

  // A cold start delivers the link before this boot file runs: SceneDelegate
  // flushes the launch URL once the scene is active, when Capacitor's App
  // plugin has not registered its notification observer yet, so the retained
  // event is dropped. SceneDelegate also stores the actual scene launch URL,
  // which NativeApp.consumeLaunchUrl() reads and clears once. App.getLaunchUrl()
  // is not used on iOS because its lastURL is never cleared.
  // The retained event and this replay can carry the same link, so dispatch
  // each link once within the boot window.
  const bootDelivered = new Set()
  const deliverUrl = rawUrl => {
    if (!rawUrl) return
    const key = String(rawUrl)
    if (bootDelivered.has(key)) return
    bootDelivered.add(key)
    handleUrl(key)
  }

  App.addListener('appUrlOpen', event => deliverUrl(event.url))

  const deliverLaunchUrl = async () => {
    if (Capacitor.isNativePlatform()) {
      try {
        // App.getLaunchUrl() reads Capacitor's sticky lastURL, so it replays the
        // last deep link on every cold start. Consume the launch URL once, and
        // skip intents restored from the recents history on Android.
        const result = await NativeApp.consumeLaunchUrl()
        deliverUrl(result?.url)
      } catch (error) {
        console.error('Unable to read the launch URL', error)
      }
      return
    }

    try {
      const result = await App.getLaunchUrl()
      deliverUrl(result?.url)
    } catch (error) {
      console.error('Unable to read the launch URL', error)
    }
  }

  deliverLaunchUrl()
    .finally(() => setTimeout(() => bootDelivered.clear(), 1000))

})
