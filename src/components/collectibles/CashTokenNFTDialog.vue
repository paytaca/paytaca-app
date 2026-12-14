<template>
  <q-dialog v-model="innerVal" full-width seamless ref="nftDialog" class="no-click-outside">
    <q-card
      style="max-width:90vw;"
      class="pt-card text-bow nft-card"
      :class="[
        getDarkModeClass(isDarkMode),
        {
          'nft-card-flipped': flipped,
          'nft-card-flip-out': flipState === 'out',
          'nft-card-flip-in': flipState === 'in',
        },
      ]"
    >
      <template v-if="!flipped">
      <q-card-section class="row items-start no-wrap nft-dialog-header" >
        <div class="text-h6 q-space" :class="{'text-grad': isDarkMode}" style="text-overflow:clip">
          {{ nft?.parsedMetadata?.name || fallbackName }}
        </div>
        <q-btn
          flat
          icon="close"
          round dense
          v-close-popup
          class="close-button"
        />
      </q-card-section>

      <q-img
        fit="contain"
        style="width: 100%; max-height: 400px;"
        :src="imageUrl"
        @error="() => onNftImageError()"
      >
        <q-inner-loading :showing="nft.$state.fetchingMetadata" class="text-center">
          <q-spinner size="50px"/>
          <span class="text-weight-medium">{{ $t('LoadingMetadata') }} ...</span>
        </q-inner-loading>
      </q-img>

      <q-tabs
        v-model="tab"
        style="padding: 0 3px;"
        
        indicator-color="transparent"
      >
        <q-tab
          name="details"
          class="network-selection-tab"
          :class="getDarkModeClass(isDarkMode)"
          :label="$t('Details')"
        />
        <q-tab
          name="transaction"
          class="network-selection-tab"
          :class="getDarkModeClass(isDarkMode)"
          :label="$t('Transaction')"
        />
        <q-tab
          name="extension"
          class="network-selection-tab"
          :class="getDarkModeClass(isDarkMode)"
          :label="$t('Extensions')"
          :disable="!hasExtensions"
        />
      </q-tabs>
      <q-tab-panels
        animated
        v-model="tab"
        class="pt-card"
      >
        <q-tab-panel name="details">
          <!-- <q-btn
            flat
            no-caps label="Raw data"
            padding="none"
            style="text-decoration:underline"
            class="float-right"
            @click="() => tab = 'raw'"
          /> -->
          <div class="row items-start q-gutter-x-xs">
            <div class="q-mb-sm" style="flex-grow:0.5;">
              <div class="text-caption text-grey">{{ $t('Name') }}</div>
              <div style="word-break: break-all;">{{ nft?.parsedMetadata?.name || fallbackName }}</div>
            </div>
            <div v-if="nft?.parsedMetadata?.symbol" class="q-mb-sm">
              <div class="text-caption text-grey">{{ $t('Symbol') }}</div>
              <div>{{ nft?.parsedMetadata?.symbol }}</div>
            </div>
          </div>
          <div v-if="nft?.parsedMetadata?.description" class="q-mb-sm">
            <div class="text-caption text-grey">{{ $t('Description') }}</div>
            <div>{{ nft?.parsedMetadata?.description }}</div>
          </div>
          <div
            class="q-mb-sm rounded-borders"
            style="position:relative;" v-ripple
            @click="copyToClipboard(nft?.category)"
          >
            <div class="text-caption text-grey">{{ $t('CategoryID') }}</div>
            <div v-if="nft?.category" style="word-break: break-all;">
              {{ nft?.category }} <q-icon name="content_copy"/>
            </div>
          </div>
          <div class="row g-gutter-x-xs">
            <div
              class="q-mb-sm rounded-borders"
              style="position:relative;flex-grow:0.5;" v-ripple
              @click="copyToClipboard(nft?.commitment)"
            >
              <div class="text-caption text-grey">{{ $t('Commitment') }}</div>
              <div v-if="nft?.commitment">
                {{ nft?.commitment }} <q-icon name="content_copy"/>
              </div>
            </div>
            <div class="q-mb-sm">
              <div class="text-caption text-grey">{{ $t('Capability') }}</div>
              <div>{{ nft?.capability }}</div>
            </div>
          </div>
        </q-tab-panel>
        <q-tab-panel name="transaction">
          <div class="q-mb-sm rounded-borders">
            <div class="q-mb-sm row items-center">
              <div class="text-caption text-grey">{{ $t('Transaction') }}</div>
              <q-space/>
              <q-btn
                flat
                padding="none"
                no-caps
                :label="$t('ViewInExplorer')"
                class="button button-text-primary"
                :class="getDarkModeClass(isDarkMode)"
                icon="link"
                target="_blank"
                :href="transactionUrl"
              />
            </div>
            <div
              v-if="nft?.currentTxid"
              style="word-break: break-all;position:relative;"
              v-ripple
              @click="copyToClipboard(nft?.currentTxid)"
            >
              {{ nft?.currentTxid }}
              <q-icon name="content_copy"/>
            </div>
          </div>
        </q-tab-panel>
        <q-tab-panel name="extension" class="extensions-panel">
          <div v-if="nft?.$state?.fetchingMetadata" class="text-center q-pa-md">
            <q-spinner size="32px" />
            <div class="q-mt-sm">{{ $t('LoadingMetadata') }}...</div>
          </div>
          <div v-else class="extensions-content">
            <VueJsonPretty :data="getExtensionsData" :deep="2"/>
          </div>
        </q-tab-panel>
      </q-tab-panels>
      <div class="q-px-md q-pb-md q-mt-md">
        <q-btn-group spread>
          <q-btn
            :label="$t('Send')"
            icon="send"
            class="button"
            :to="{
              name: 'transaction-send',
              query: {
                assetId: `ct/${nft?.category}`,
                tokenType: 'CT-NFT',
                image: imageUrl,
                name: nft?.parsedMetadata?.name,
                commitment: nft?.commitment,
                capability: nft?.capability,
                amount: 0,
                txid: nft?.currentTxid,
                vout: nft?.currentIndex,
                fixed: true,
                backPath: '/apps/collectibles'
              }
            }"
          />
        </q-btn-group>
        <q-btn
          v-if="hasTokenPage"
          outline
          no-caps
          color="primary"
          icon="article"
          class="full-width q-mt-sm"
          :label="$t('ViewTokenPage', {}, 'View Token Page')"
          :disable="flipping"
          @click="openTokenPage"
        />
      </div>
      </template>

      <template v-else>
        <div class="nft-token-page">
          <div class="nft-token-page-header">
            <q-btn
              flat
              round
              dense
              icon="arrow_back"
              color="primary"
              :aria-label="$t('Back', {}, 'Back')"
              @click="flipBack"
            />
            <div class="nft-token-page-title">{{ tokenPageTitle }}</div>
            <q-btn
              flat
              round
              dense
              icon="close"
              color="primary"
              v-close-popup
              :aria-label="$t('Close', {}, 'Close')"
            />
          </div>

          <div v-if="tokenPageLoading" class="nft-token-page-state">
            <q-spinner color="primary" size="32px" />
            <div>{{ $t('LoadingTokenPage', {}, 'Loading token page…') }}</div>
          </div>
          <div v-else-if="tokenPageError" class="nft-token-page-state">
            <q-icon name="error_outline" size="40px" color="grey-5" />
            <div>{{ $t('TokenPageUnavailable', {}, 'This token page cannot be displayed.') }}</div>
            <q-btn
              outline
              no-caps
              color="primary"
              class="q-mt-sm"
              :label="$t('TryAgain', {}, 'Try again')"
              @click="loadTokenPage"
            />
          </div>
          <template v-else>
            <div class="nft-token-page-content" v-html="safeTokenPageHtml" @click="onTokenPageClick" />
            <div v-if="tokenPageSourceHost" class="nft-token-page-footer">
              {{ $t('TokenPageContentFrom', {}, 'Content provided by') }}
              <span class="nft-token-page-source">{{ tokenPageSourceHost }}</span>
            </div>
          </template>
        </div>
      </template>
    </q-card>
  </q-dialog>
</template>
<script setup>
import 'vue-json-pretty/lib/styles.css';
import { useQuasar } from 'quasar';
import { useStore } from 'vuex';
import { computed, inject, ref, watch, onUnmounted } from "vue";
import VueJsonPretty from 'vue-json-pretty'
import { Browser } from '@capacitor/browser'
import noImage from 'src/assets/no-image.svg'
import { sanitizeHtml } from 'src/boot/sanitize-html'
import {
  renderTokenPage,
  TOKEN_PAGE_EXTENSION_ID,
  TOKEN_PAGE_SANITIZE_CONFIG,
  SUPPORTED_TOKEN_PAGE_VERSIONS,
} from 'src/wallet/token-page'

const $q = useQuasar()
const $store = useStore()
const isDarkMode = computed(() => $store.getters['darkmode/getStatus'])

const $emit = defineEmits([
  'update:modelValue',
])
const props = defineProps({
  modelValue: Boolean,
  darkMode: Boolean,
  nft: {
    type: Object,
    default: () => {
      return {
        id: 0,
        category: '',
        commitment: '',
        capability: '',
        currentTxid: '',
        currentIndex: 0,
        info: {
          name: '',
          description: '',
          symbol: '',
          decimals: 0,
          imageUrl: '',
          nftDetails: {},
        }
      }
    }
  },
})

const FLIP_DURATION = 180
const flipped = ref(false)
const flipState = ref('')
const flipping = ref(false)
let flipTimer = null
const tokenPageHtml = ref('')
const tokenPageLoading = ref(false)
const tokenPageError = ref(null)
const tokenPageSourceHost = ref('')
let tokenPageLoadId = 0

const innerVal = ref(props.modelValue)
const nftDialog = ref(null)
watch(() => [props.modelValue], () => innerVal.value = props.modelValue)
watch(innerVal, () => $emit('update:modelValue', innerVal.value))
watch(innerVal, async () => {
  if (!innerVal.value) {
    resetFlip()
    resetTokenPage()
    return
  }
  tab.value = 'details'
  // Always fetch metadata from BCMR indexer when dialog opens
  // This ensures we have type_metadata with extensions
  if (props.nft && props.nft.category) {
    try {
      // Force fetch from BCMR even if metadata is already initialized
      // This ensures we have the full metadata including type_metadata.extensions
      await props.nft.refreshMetadata()
    } catch (error) {
      console.error('[CashTokenNFTDialog] Error fetching metadata from BCMR:', error)
    }
  }
})

// Watch for nft prop changes to ensure metadata is loaded
watch(() => props.nft, async (newNft) => {
  resetFlip()
  resetTokenPage()
  if (newNft && innerVal.value) {
    // If dialog is open and metadata isn't loaded, fetch it
    if (!newNft.$state?.metadataInitialized || !newNft.metadata) {
      await newNft.fetchMetadata()
    }
  }
}, { immediate: true })

// Watch for metadata changes to update hasExtensions reactively
watch(() => props.nft?.metadata, () => {
  // This will trigger hasExtensions to recompute
}, { deep: true })

const tab = ref('details')

// Check if extensions exist and have content
// Watch for metadata changes to make it reactive
const hasExtensions = computed(() => {
  if (!props.nft) return false
  
  // First try using the extensions getter from CashNonFungibleToken
  let extensions = props.nft?.extensions
  
  // If not found, try accessing metadata directly
  if (!extensions) {
    const metadata = props.nft?.metadata || props.nft?.info
    if (metadata) {
      // Try type_metadata.extensions first (for NFT items)
      extensions = metadata?.type_metadata?.extensions
      
      // If not found, try top-level extensions
      if (!extensions) {
        extensions = metadata?.extensions
      }
    }
  }
  
  // Check if extensions exists and is an object with at least one key
  if (extensions && typeof extensions === 'object' && !Array.isArray(extensions)) {
    const keys = Object.keys(extensions)
    // Check if it has any non-empty values
    if (keys.length > 0) {
      // Additional check: ensure at least one key has a non-null/undefined value
      const hasContent = keys.some(key => {
        const value = extensions[key]
        return value !== null && value !== undefined && value !== ''
      })
      return hasContent
    }
  }
  
  return false
})

const fallbackName = computed(() => {
  const category = props?.nft?.category
  if (category && category.length > 15) {
    return `${category.substring(0, 6)}...${category.substring(category.length - 6)}`
  }
  return category || 'Unknown NFT'
})

function isUsableTokenPage (extension) {
  if (!extension || typeof extension !== 'object' || Array.isArray(extension)) return false
  if (!SUPPORTED_TOKEN_PAGE_VERSIONS.includes(extension.version)) return false
  if (typeof extension.dataSource !== 'string') return false
  if (typeof extension.dataTypes !== 'string' || typeof extension.markUp !== 'string') return false
  return extension.dataSource.includes('{category}') || extension.dataSource.includes('{commitment}')
}

const tokenPageExtension = computed(() => {
  const nft = props.nft
  if (!nft || !/^[0-9a-f]{64}$/.test(nft.category || '')) return null
  if (typeof nft.commitment !== 'string' || !/^(?:[0-9a-f]{2}){0,40}$/.test(nft.commitment)) return null

  const metadata = nft.metadata || nft.info
  const candidates = [
    metadata?.type_metadata?.extensions?.[TOKEN_PAGE_EXTENSION_ID],
    metadata?.extensions?.[TOKEN_PAGE_EXTENSION_ID],
    nft?.extensions?.[TOKEN_PAGE_EXTENSION_ID],
  ]

  return candidates.find(isUsableTokenPage) || null
})

const hasTokenPage = computed(() => !!tokenPageExtension.value)
const tokenPageTitle = computed(() => props.nft?.parsedMetadata?.name || fallbackName.value)
const safeTokenPageHtml = computed(() => sanitizeHtml(tokenPageHtml.value, TOKEN_PAGE_SANITIZE_CONFIG))

// Get extensions data for display
const getExtensionsData = computed(() => {
  if (!props.nft) return null
  
  // First try using the extensions getter from CashNonFungibleToken
  let extensions = props.nft?.extensions
  
  // If not found, try accessing metadata directly
  if (!extensions) {
    const metadata = props.nft?.metadata || props.nft?.info
    if (metadata) {
      // Try type_metadata.extensions first (for NFT items)
      extensions = metadata?.type_metadata?.extensions
      
      // If not found, try top-level extensions
      if (!extensions) {
        extensions = metadata?.extensions
      }
    }
  }
  
  return extensions
})

const transactionUrl = computed(() => `https://bchexplorer.info/tx/${props.nft?.currentTxid}`)

watch(() => [props.nft?.imageUrl], () => forceFallbackImage.value = false)
const forceFallbackImage = ref(false)
const imageUrl = computed(() => {
  if (!forceFallbackImage.value && props.nft?.parsedMetadata?.imageUrlFull) {
    const imgUrl = props.nft?.parsedMetadata?.imageUrlFull
    if (imgUrl.startsWith('https://ipfs.paytaca.com/ipfs')) {
      return imgUrl + '?pinataGatewayToken=' + process.env.PINATA_GATEWAY_TOKEN
    } else {
      return imgUrl
    }
  }
  return noImage
})

function onNftImageError() {
  if (forceFallbackImage.value) return
  if (!props.nft?.parsedMetadata?.imageUrlFull) {
    forceFallbackImage.value = true
    return
  }
  props.nft?.parsedMetadata?.changeIpfsBaseUrl?.()
}

const $copyText = inject('$copyText')
function copyToClipboard(value, message) {
  $copyText(value)
  $q.notify({
    message: message || 'Copied to clipboard',
    timeout: 800,
    color: 'blue-9',
    icon: 'mdi-clipboard-check'
  })
}
function getDarkModeClass (darkModeClass = '', lightModeClass = '') {
  return isDarkMode.value ? `dark ${darkModeClass}` : `light ${lightModeClass}`
}

function addBackListener () {
  document.addEventListener('backbutton', onHardwareBack)
}

function removeBackListener () {
  document.removeEventListener('backbutton', onHardwareBack)
}

function resetFlip () {
  clearTimeout(flipTimer)
  flipTimer = null
  flipping.value = false
  flipState.value = ''
  flipped.value = false
  removeBackListener()
}

function resetTokenPage () {
  tokenPageLoadId += 1
  tokenPageLoading.value = false
  tokenPageError.value = null
  tokenPageHtml.value = ''
  tokenPageSourceHost.value = ''
}

function flipTo (target) {
  if (flipping.value || flipped.value === target) return
  flipping.value = true
  flipState.value = 'out'
  clearTimeout(flipTimer)
  flipTimer = setTimeout(() => {
    flipped.value = target
    if (!target) removeBackListener()
    flipState.value = 'in'
    flipTimer = setTimeout(() => {
      flipState.value = ''
      flipping.value = false
    }, FLIP_DURATION)
  }, FLIP_DURATION)
}

function openTokenPage () {
  if (!hasTokenPage.value || flipping.value) return
  addBackListener()
  flipTo(true)
  loadTokenPage()
}

function flipBack () {
  if (flipping.value) return
  flipTo(false)
}

async function loadTokenPage () {
  const extension = tokenPageExtension.value
  const nft = props.nft
  if (!extension || !nft?.category) {
    tokenPageError.value = new Error('Token page unavailable')
    tokenPageLoading.value = false
    return
  }

  const loadId = ++tokenPageLoadId
  tokenPageLoading.value = true
  tokenPageError.value = null
  tokenPageHtml.value = ''
  tokenPageSourceHost.value = ''

  try {
    const result = await renderTokenPage(
      extension,
      { category: nft.category, commitment: nft.commitment },
      { authorized: true }
    )
    if (loadId !== tokenPageLoadId) return
    tokenPageHtml.value = result.html
    tokenPageSourceHost.value = new URL(result.dataSource).hostname
  } catch (error) {
    if (loadId !== tokenPageLoadId) return
    console.warn('[CashTokenNFTDialog] Unable to render token page', error)
    tokenPageError.value = error
  } finally {
    if (loadId === tokenPageLoadId) tokenPageLoading.value = false
  }
}

async function onTokenPageClick (event) {
  const anchor = event.target?.closest?.('a')
  if (!anchor) return
  event.preventDefault()
  const href = anchor.getAttribute('href') || ''
  if (!/^https:\/\//i.test(href)) return
  try {
    await Browser.open({ url: href })
  } catch {
    window.open(href, '_blank', 'noopener,noreferrer')
  }
}

function onHardwareBack () {
  if (!flipped.value || flipping.value) return
  flipBack()
}

onUnmounted(() => {
  removeBackListener()
  clearTimeout(flipTimer)
  tokenPageLoadId += 1
})
</script>

<style lang="scss" scoped>
  .nft-dialog-header {
    position: sticky;
    top: 0;
    z-index: 1;
    max-width: 100%;
    background: inherit;
    overflow-wrap: anywhere;
  }

  .extensions-panel {
    :deep(.vjs-tree) {
      .vjs-tree-node:hover {
        background: transparent !important;
      }
      
      .vjs-tree-node-content:hover {
        background: transparent !important;
      }
      
      .vjs-key:hover {
        background: transparent !important;
      }
      
      .vjs-value:hover {
        background: transparent !important;
      }
      
      *:hover {
        background: transparent !important;
      }
    }
  }

  .extensions-content {
    :deep(*) {
      &:hover {
        background: transparent !important;
      }
    }
  }

  .nft-card {
    transform-style: preserve-3d;
    will-change: transform;
  }

  .nft-card-flip-out {
    animation: nft-card-flip-out 180ms ease-in both;
  }

  .nft-card-flip-in {
    animation: nft-card-flip-in 180ms ease-out both;
  }

  @keyframes nft-card-flip-out {
    from { transform: perspective(1200px) rotateY(0deg); }
    to { transform: perspective(1200px) rotateY(90deg); }
  }

  @keyframes nft-card-flip-in {
    from { transform: perspective(1200px) rotateY(-90deg); }
    to { transform: perspective(1200px) rotateY(0deg); }
  }

  .nft-card-flipped {
    max-height: 90vh;
    overflow-y: auto;
    overscroll-behavior: contain;
  }

  .nft-token-page-header {
    position: sticky;
    top: 0;
    z-index: 2;
    display: grid;
    grid-template-columns: 48px 1fr 48px;
    align-items: center;
    min-height: 56px;
    padding: 0 4px;
    border-bottom: 1px solid rgba(128, 128, 128, 0.22);
    background: inherit;
  }

  .nft-token-page-title {
    min-width: 0;
    padding: 0 8px;
    font-size: 18px;
    font-weight: 700;
    line-height: 1.2;
    text-align: center;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .nft-token-page-state {
    min-height: 40vh;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 8px;
    padding: 24px;
    text-align: center;
  }

  .nft-token-page-content {
    padding: 16px 18px 0;
    overflow-wrap: anywhere;
    font-size: 15px;
    line-height: 1.65;

    :deep(h1),
    :deep(h2),
    :deep(h3),
    :deep(h4),
    :deep(h5),
    :deep(h6) {
      margin: 1.1em 0 0.45em;
      line-height: 1.25;
      font-weight: 700;
    }

    :deep(h1) { font-size: 26px; }
    :deep(h2) { font-size: 22px; }
    :deep(h3) { font-size: 19px; }
    :deep(h4) { font-size: 17px; }
    :deep(h5) { font-size: 15px; }
    :deep(h6) { font-size: 14px; }

    :deep(p) {
      margin: 0 0 0.85em;
    }

    :deep(ul),
    :deep(ol) {
      margin: 0 0 0.85em;
      padding-left: 1.4em;
    }

    :deep(li) {
      margin: 0.25em 0;
    }

    :deep(blockquote) {
      margin: 0 0 0.85em;
      padding: 0.1em 0 0.1em 1em;
      border-left: 3px solid var(--q-primary);
      opacity: 0.85;
    }

    :deep(hr) {
      margin: 1.2em 0;
      border: 0;
      border-top: 1px solid rgba(128, 128, 128, 0.3);
    }

    :deep(code) {
      padding: 0.12em 0.3em;
      border-radius: 4px;
      background: rgba(128, 128, 128, 0.16);
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      font-size: 0.9em;
    }

    :deep(pre) {
      margin: 0 0 0.85em;
      padding: 12px;
      overflow-x: auto;
      border-radius: 8px;
      background: rgba(128, 128, 128, 0.12);
    }

    :deep(pre code) {
      padding: 0;
      background: transparent;
      white-space: pre;
    }

    :deep(a) {
      color: var(--q-primary);
      text-decoration: underline;
    }
  }

  .nft-token-page-footer {
    padding: 12px 18px 24px;
    font-size: 12px;
    text-align: center;
    opacity: 0.65;
  }

  .nft-token-page-source {
    font-weight: 600;
  }
</style>
