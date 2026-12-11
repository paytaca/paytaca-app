<template>
  <div id="app-container" class="wallet-connect-container" :class="getDarkModeClass(darkMode)">
    <HeaderNav title="WizardConnect" backnavpath="/apps" class="apps-header" />

    <div class="q-pa-md">
      <q-expansion-item
        v-model="isInitiateSessionExpanded"
        class="send-option-card pt-card q-mb-md br-15"
        :class="getDarkModeClass(darkMode)"
        header-class="q-pa-lg"
        expand-icon="expand_more"
        expand-icon-class="text-pt-primary1"
      >
        <template v-slot:header>
          <q-item-section>
            <div class="text-subtitle1 text-weight-medium text-bow" :class="getDarkModeClass(darkMode)">
              {{ $t('InitiateNewWizardConnectSession', {}, 'Initiate New WizardConnect Session') }}
            </div>
          </q-item-section>
        </template>

        <div class="q-px-lg q-pb-lg">
          <div class="text-caption q-mb-md text-bow" :class="getDarkModeClass(darkMode)" style="opacity: 0.7">
            {{
              $t(
                'WizScanOrPasteURL',
                {},
                'In the app you want to connect to, open the WizardConnect QR Code modal. You can scan the displayed QR Code or copy the URL and paste it here, to initiate a new WizardConnect session.'
              )
            }}
          </div>
          <div class="row q-gutter-sm">
            <div class="col">
              <q-btn unelevated no-caps class="full-width scan-option-btn"
                :style="`border: 2px solid ${getThemeColor()}; color: ${getThemeColor()};`" @click="showScanner = true"
                :disable="pairing">
                <div class="column items-center q-py-sm">
                  <q-icon name="mdi-qrcode-scan" size="32px" />
                  <div class="text-caption q-mt-xs">{{ $t('ScanQRCode', {}, 'Scan QR Code') }}</div>
                </div>
              </q-btn>
            </div>
            <div class="col">
              <q-btn
                unelevated
                no-caps
                class="full-width scan-option-btn"
                :style="`border: 2px solid ${getThemeColor()}; color: ${getThemeColor()};`"
                :disable="pairing"
                @click="showPasteDialog = true"
              >
                <div class="column items-center q-py-sm">
                  <q-icon name="content_paste_go" size="32px" />
                  <div class="text-caption q-mt-xs">{{ $t('PasteURL', {}, 'Paste URL') }}</div>
                </div>
              </q-btn>
            </div>
          </div>
        </div>
      </q-expansion-item>

      <div v-if="pairing" class="row justify-center q-my-md">
        <div>
          <q-spinner-ios size="4em"></q-spinner-ios>
        </div>
        <div class="col-12 text-italic text-center">{{ $t('Connecting', {}, 'Connecting...') }}</div>
      </div>

      <div class="row">
        <div class="col-xs-12">
          <div v-if="connectionList.length > 0" class="col-xs-12 text-bold q-px-sm q-mt-md q-mb-md text-bow" :class="getDarkModeClass(darkMode)">
            <span class="text-h6">{{ $t('ConnectedApps', {}, 'Connected Apps') }}</span>
            <q-badge color="green" class="q-ml-sm">
              {{ connectionList.length }}
            </q-badge>
          </div>
          <div v-if="connectionList.length > 0" class="col-xs-12 q-gutter-y-sm">
            <q-card v-for="conn in connectionList" :key="conn.id" class="session session-info-flat q-pa-sm"
              :class="getDarkModeClass(darkMode)" flat>
              <q-card-section style="padding-bottom: 0px">
                <q-item>
                  <q-item-section side>
                    <div class="paired-icons">
                      <q-avatar rounded size="48px">
                        <img src="wizardconnect-logo.png" />
                      </q-avatar>
                      <q-avatar v-if="conn.dappIcon" rounded size="48px" class="paired-icons__overlay">
                        <img :src="conn.dappIcon" />
                      </q-avatar>
                      <q-avatar v-else rounded size="48px" color="grey-4" text-color="grey-7" class="paired-icons__overlay">
                        <q-icon name="mdi-application" size="24px" />
                      </q-avatar>
                    </div>
                  </q-item-section>
                  <q-item-section>
                    <q-item-label>
                      <span class="text-bold text-bow" :class="getDarkModeClass(darkMode)">{{ conn.dappName || 'Connecting...' }}</span>
                    </q-item-label>
                    <q-item-label caption>
                      <div class="session-info-attribute-url text-bow" :class="getDarkModeClass(darkMode)" style="word-break: break-all">{{ conn.dappUrl
                        }}
                      </div>
                      <div class="q-mt-xs">
                        <q-badge :color="statusColor(conn)" :label="statusLabel(conn)" class="q-mr-xs" />
                        <span v-if="conn.statusError" class="text-red text-caption">{{ conn.statusError }}</span>
                      </div>
                    </q-item-label>
                  </q-item-section>
                  <q-item-section side>
                    <q-btn flat dense icon="close" color="negative" :loading="disconnecting[conn.id]"
                      :disable="Object.keys(disconnecting).length > 0" @click.stop="onDisconnect(conn.id)">
                      <template v-slot:loading>
                        <q-spinner-facebook />
                      </template>
                    </q-btn>
                  </q-item-section>
                </q-item>
              </q-card-section>
            </q-card>
          </div>
        </div>
      </div>
    </div>
  </div>

  <QrScanner v-model="showScanner" @decode="onScannerDecode" />

  <q-dialog v-model="showPasteDialog" @hide="onDialogHide">
    <q-card class="pt-card text-bow br-15 q-pa-sm" :class="getDarkModeClass(darkMode)" style="width:400px;max-width:95vw;">
      <q-card-section class="row items-center q-pb-none">
        <div class="text-h6">
          {{ confirmMode ? $t('WizardConnectConnectRequest', {}, 'A dapp wants to connect') : $t('PasteURL', {}, 'Paste URL') }}
        </div>
        <q-space />
        <q-btn flat round dense icon="close" v-close-popup />
      </q-card-section>
      <q-card-section v-if="confirmMode">
        <div class="text-body2">
          {{ $t('WizardConnectRelayInfo', { relay: relayUrl }, 'This dapp will connect through {relay}. On connect, this wallet shares its extended public keys (addresses and balances) with that relay server.') }}
        </div>
        <div class="text-subtitle1 text-weight-medium q-mt-sm" style="word-break: break-all">{{ relayUrl }}</div>
        <q-badge v-if="!isDefaultRelay" color="warning" text-color="black" class="q-mt-sm">
          {{ $t('WizardConnectUnofficialRelay', {}, 'Unofficial relay (not operated by WizardConnect)') }}
        </q-badge>
      </q-card-section>
      <q-card-section v-else>
        <q-input
          v-model="uriInput"
          dense
          outlined
          placeholder="wiz://..."
          :class="getDarkModeClass(darkMode)"
          @keyup.enter="onPasteConnect"
        />
      </q-card-section>
      <q-card-actions align="right">
        <q-btn flat :label="$t('Cancel')" color="grey" v-close-popup no-caps />
        <q-btn unelevated :label="$t('Connect')" color="primary" :disable="!uriInput || !!initError" :loading="pairing"
          @click="onPasteConnect" no-caps rounded />
      </q-card-actions>
    </q-card>
  </q-dialog>

  <WizardConnectSignRequestDialog
    v-if="currentPendingRequest"
    :key="currentPendingRequest.connectionId + ':' + currentPendingRequest.sequence"
    :request="currentPendingRequest"
    :connection="connections[currentPendingRequest.connectionId]"
    :pending-count="pendingRequests.length"
    @approve="onApprove"
    @reject="onReject"
  />
</template>

<script setup>
import { computed, ref, watch, onMounted, onBeforeUnmount } from 'vue'
import { useStore } from 'vuex'
import { useI18n } from 'vue-i18n'
import { useQuasar, Platform } from 'quasar'
import { decodeKeyExchangeURI, DEFAULT_RELAY_URLS } from '@wizardconnect/core'
import { getDarkModeClass } from 'src/utils/theme-darkmode-utils'
import HeaderNav from 'src/components/header-nav.vue'
import QrScanner from 'src/components/qr-scanner.vue'
import WizardConnectSignRequestDialog from 'src/components/wizardconnect/WizardConnectSignRequestDialog.vue'

const props = defineProps({
  uri: { type: String, default: '' },
  confirm: { type: String, default: '' },
  t: { type: String, default: '' }
})

const $store = useStore()
const $q = useQuasar()
const { t: $t } = useI18n()

const uriInput = ref('')
const showScanner = ref(false)
const showPasteDialog = ref(false)
const pairing = ref(false)
const disconnecting = ref({})
const isInitiateSessionExpanded = ref(true)
const initError = ref(null)
const initReady = ref(false)
const pendingPair = ref(null)
let pageUnmounted = false

const darkMode = computed(() => $store.getters['darkmode/getStatus'])
const theme = computed(() => $store.getters['global/theme'])
const connections = computed(() => $store.getters['wizardconnect/getConnections'])
const connectionList = computed(() => Object.values(connections.value))
const pendingRequests = computed(() => $store.getters['wizardconnect/getPendingRequests'])
const currentPendingRequest = computed(() => pendingRequests.value.length > 0 ? pendingRequests.value[0] : null)

// Set when a deep-link delivery opens the dialog, cleared when it closes.
// Route-derived instead of a ref would leak into a later manual "Paste URL"
// tap on the same visit (props.uri stays in the query after Cancel).
const confirmMode = ref(false)
const relay = computed(() => {
  if (!confirmMode.value) return null
  try {
    return decodeKeyExchangeURI(props.uri)
  } catch {
    return null
  }
})
const relayUrl = computed(() => relay.value ? `${relay.value.protocol}://${relay.value.hostname}:${relay.value.port}` : '')
const isDefaultRelay = computed(() => relay.value ? DEFAULT_RELAY_URLS.includes(relayUrl.value) : true)

watch(connectionList, (list) => {
  if (list.length > 0) {
    isInitiateSessionExpanded.value = false
  } else {
    isInitiateSessionExpanded.value = true
  }
}, { immediate: true })

function getThemeColor() {
  const themeColors = {
    'glassmorphic-blue': '#42a5f5',
    'glassmorphic-gold': '#ffa726',
    'glassmorphic-green': '#4caf50',
    'glassmorphic-red': '#f54270'
  }
  return themeColors[theme.value] || '#42a5f5'
}

function statusLabel(conn) {
  if (conn.statusCode === 'connected' && !conn.dappName) return 'waiting for dApp'
  return conn.statusCode
}

function statusColor(conn) {
  if (conn.statusCode === 'connected' && !conn.dappName) return 'orange'
  if (conn.statusCode === 'connected') return 'green'
  if (conn.statusCode === 'reconnecting') return 'orange'
  return 'grey'
}

async function onPairUri() {
  if (!uriInput.value) return
  pairing.value = true
  try {
    await $store.dispatch('wizardconnect/pair', { uri: uriInput.value })
    uriInput.value = ''
    showPasteDialog.value = false
  } catch (err) {
    $q.notify({
      message: err.message || 'Failed to connect',
      color: 'negative',
      timeout: 3000
    })
  } finally {
    pairing.value = false
  }
}

async function onPasteConnect() {
  await onPairUri()
}

async function onDisconnect(connectionId) {
  const conn = connections.value[connectionId]
  try {
    await new Promise((resolve, reject) => {
      $q.dialog({
        message: `Are you sure you want to disconnect ${conn?.dappName || 'this app'}?`,
        ok: {
          label: $t('Yes'),
          noCaps: true,
          color: 'primary',
          rounded: true
        },
        cancel: {
          noCaps: true,
          rounded: true,
          outline: true,
          color: 'negative',
          label: $t('No')
        },
        class: `br-15 pt-card text-caption text-bow ${getDarkModeClass(darkMode.value)}`
      }).onOk(() => resolve()).onCancel(() => reject())
    })
    disconnecting.value = { ...disconnecting.value, [connectionId]: true }
    await $store.dispatch('wizardconnect/disconnect', { connectionId })
  } catch (error) {
    // User cancelled the dialog
  } finally {
    const newDisconnecting = { ...disconnecting.value }
    delete newDisconnecting[connectionId]
    disconnecting.value = newDisconnecting
  }
}

async function onScannerDecode(value) {
  if (!value) return
  if (value.toLowerCase().startsWith('wiz://')) {
    showScanner.value = false
    uriInput.value = value
    await onPairUri()
  } else {
    $q.notify({
      message: $t('InvalidQRCode', {}, 'Invalid QR code. Please scan a WizardConnect QR code.'),
      color: 'negative',
      timeout: 3000
    })
  }
}

async function onApprove({ connectionId, sequence, transactionJson }) {
  await $store.dispatch('wizardconnect/approveRequestWithData', {
    connectionId,
    sequence,
    transactionJson
  })
}

async function onReject({ connectionId, sequence }) {
  await $store.dispatch('wizardconnect/rejectRequest', { connectionId, sequence })
}

onMounted(() => {
  // Lazy-init WizardConnect when the user opens the feature page. This
  // derives HD keys, restores saved connection URIs, registers the
  // manager event listeners and starts the 30s buffer-check interval.
  // Previously this ran for every user at app boot (src/boot/walletconnect.js).
  // Pairing waits on this (see handleUriProp) — same failure surface as the
  // apps-tile path: notify instead of swallowing the error and letting Connect
  // fail with a raw import error.
  $store.dispatch('wizardconnect/init')
    .then((manager) => {
      if (!manager) throw new Error($t('NoWizardConnectServiceFound', {}, 'No wizard connect service found'))
      initError.value = null
      initReady.value = true
      if (pendingPair.value && !pageUnmounted) {
        const { uri, mode } = pendingPair.value
        pendingPair.value = null
        handleUriDelivery(uri, mode)
      }
    })
    .catch((err) => {
      initError.value = err
      const messages = [$t('WizardConnectFailedToLoad', {}, 'Wizard Connect failed to load')]
      if (Platform.is.ios) messages.push($t('ConsiderUpdatingIOSVersion', {}, 'Consider updating iOS version'))
      $q.notify({
        type: 'negative',
        message: messages.join('. '),
        caption: String(err?.message ?? err),
        timeout: 5000
      })
      console.error('WizardConnect init failed on page mount:', err)
    })

  handleUriProp()
})

// The route derives props from route.query, so re-delivering the same link is
// only observable through the per-delivery nonce `t` (added in deep-link.js);
// watching props.uri alone misses a repeat tap of the same link.
watch(() => [props.uri, props.confirm, props.t], handleUriProp)

function handleUriProp() {
  if (!props.uri || initError.value) return
  const mode = props.confirm ? 'confirm' : 'auto'
  if (initReady.value) {
    handleUriDelivery(props.uri, mode)
  } else {
    // init still in flight: remember the delivery instead of dropping it
    pendingPair.value = { uri: props.uri, mode }
  }
}

function handleUriDelivery(uri, mode) {
  if (!uri) return
  if (mode === 'confirm') {
    try {
      decodeKeyExchangeURI(uri)
    } catch (err) {
      $q.notify({
        type: 'negative',
        message: String(err?.message ?? err),
        timeout: 3000
      })
      return
    }
    uriInput.value = uri
    confirmMode.value = true
    showPasteDialog.value = true
    return
  }
  uriInput.value = uri
  onPairUri()
}

function onDialogHide() {
  // A cancelled deep-link URI must not prefill or re-style the next manual
  // "Paste URL" tap
  if (confirmMode.value && !pairing.value) {
    uriInput.value = ''
  }
  confirmMode.value = false
}

onBeforeUnmount(() => {
  pageUnmounted = true
  // Stop the 30s buffer-check interval when leaving the page. The singleton
  // manager, its relay connections and the pendingSignRequest listener stay
  // alive so pending sign requests still flow into the store (and surface on
  // the home page Pending section); only the periodic Watchtower polling is
  // stopped. A full teardown happens on wallet switch via `wizardconnect/reset`.
  $store.dispatch('wizardconnect/stopPeriodicBufferCheck')
})
</script>

<style scoped lang="scss">
.wallet-connect-container {
  background-color: #ECF3F3;
  min-height: 100vh;
  padding-bottom: 50px;

  &.dark {
    background-color: #1a1a1a;
  }
}

.paired-icons {
  display: flex;
  align-items: center;
  flex-shrink: 0;
}

.paired-icons__overlay {
  margin-left: -20px;
}

.send-option-card {
  background: inherit;
}

.send-option-title {
  font-weight: 500;
}

.scan-option-btn {
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.5);
}

.scan-option-btn:hover {
  background: rgba(255, 255, 255, 0.7);
}

.dark .scan-option-btn {
  background: rgba(255, 255, 255, 0.1);
}

.dark .scan-option-btn:hover {
  background: rgba(255, 255, 255, 0.15);
}

.session {
  background: inherit;
  position: relative;
  border-radius: 15px;
  font-family: monospace;
}

.session-info-flat:after {
  content: '';
  position: absolute;
  top: 0;
  right: 0;
  bottom: 0;
  left: 0;
  background-color: rgba(0, 0, 0, 0.05);
  border: 1px solid rgba(128, 128, 128, 0.22);
  border-radius: 15px;
  pointer-events: none;
}

.dark .session-info-flat:after {
  background-color: rgba(253, 253, 253, 0.023);
  border: 1px solid rgba(128, 128, 128, 0.22);
}

.session-info-attribute-url {
  font-family: monospace;
  font-size: x-small;
}

.session-info-attribute {
  font-family: monospace;
  color: #ff6000;
  font-size: x-small;
}

.transition-transform {
  transition: transform 0.3s ease;
}

.action-button {
  min-width: 120px;
}

.q-card__section--vert {
  padding: 5px;
}
</style>

<style lang="scss">
.wallet-connect-container.dark {
  background-color: #1a1a1a;
}
</style>
