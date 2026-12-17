<template>
  <q-pull-to-refresh
    id="app-container"
    class="marketplace-container"
    :class="getDarkModeClass(darkMode)"
    @refresh="refreshPage"
  >
    <div class="mp-store-hero">
      <template v-if="storefront?.imageUrl">
        <q-img
          v-if="heroIsWide"
          :src="storefront.imageUrl"
          class="mp-hero-cover"
        >
          <template v-slot:error>
            <div class="mp-hero-placeholder">
              <q-icon name="storefront" size="52px" />
            </div>
          </template>
        </q-img>
        <template v-else>
          <q-img
            :src="storefront.imageUrl"
            class="mp-hero-backdrop"
            aria-hidden="true"
          />
          <div class="mp-hero-frame">
            <q-img :src="storefront.imageUrl" fit="contain" class="mp-hero-logo">
              <template v-slot:error>
                <div class="mp-hero-placeholder">
                  <q-icon name="storefront" size="52px" />
                </div>
              </template>
            </q-img>
          </div>
        </template>
      </template>
      <div v-else class="mp-hero-placeholder">
        <q-icon name="storefront" size="52px" />
      </div>

      <div class="mp-hero-actions">
        <q-btn
          round
          unelevated
          icon="arrow_back"
          class="mp-hero-btn"
          aria-label="Back"
          @click="goBack"
        />
        <q-space />
        <q-btn
          round
          unelevated
          icon="share"
          class="mp-hero-btn"
          aria-label="Share"
          @click="shareStore"
        />
      </div>
    </div>

    <div class="mp-store-page text-bow" :class="getDarkModeClass(darkMode)">
      <div class="mp-store-title-block">
        <div class="mp-store-title">{{ storefront?.name }}</div>
        <div
          v-if="Number.isFinite(storefront?.ordersReviewSummary?.averageRating)"
          class="mp-store-rating"
          role="button"
          @click="() => showReviewsListDialog = true"
        >
          <q-icon name="star" size="16px" />
          <span class="mp-store-rating-score">
            {{ roundRating(storefront?.ordersReviewSummary?.averageRating) }}
          </span>
          <span class="mp-store-rating-count">
            ({{ storefront?.ordersReviewSummary?.count }}
            {{ storefront?.ordersReviewSummary?.count === 1 ? 'rating' : 'ratings' }})
          </span>
        </div>
        <div v-if="storefront?.id" class="mp-store-state">
          <span class="mp-store-status" :class="storeStatus.class">
            {{ storeStatus.label }}
          </span>
          <span
            v-if="storefrontLiveness?.latest"
            class="mp-store-live"
            :class="{ 'is-live': storefrontIsRecentlyActive }"
          >
            <q-tooltip>
              {{ storefrontIsRecentlyActive ? 'Merchant online' : `Merchant last online ${formatDateRelative(storefrontLiveness.latest)}` }}
            </q-tooltip>
          </span>
        </div>
        <ReviewsListDialog
          ref="reviewsListDialog"
          v-model="showReviewsListDialog"
          :storefront-id="storefrontId"
        />
      </div>

      <div
        v-if="!storefront?.isStorepickupOnly && (deliveryCalculation?.fee || deliveryCalculation?.deliveryDuration)"
        class="mp-delivery-card"
      >
        <div class="mp-delivery-main">
          <div class="mp-delivery-title">
            <span>Delivery</span>
            <template v-if="deliveryCalculation?.deliveryDuration">
              <span class="mp-delivery-time">
                {{ formatDuration(deliveryCalculation?.deliveryDuration + (deliveryCalculation?.preparationDuration || 0), { roundDecimals: 0 }) }}
              </span>
            </template>
          </div>
          <div class="mp-delivery-sub">
            <span v-if="deliveryCalculation?.fee">
              {{ deliveryCalculation?.fee }} {{ deliveryCalculation?.currencySymbol }}
            </span>
            <span v-if="deliveryCalculation?.fee && deliveryCalculation?.distance"> · </span>
            <span v-if="deliveryCalculation?.distance">
              {{ round(deliveryCalculation?.distance, 1) / 1000 }} km away
            </span>
          </div>
        </div>
        <q-btn
          v-if="deliveryCalculation?.deliveryDuration"
          flat
          round
          dense
          icon="info"
          size="sm"
          class="mp-delivery-info"
          aria-label="Delivery details"
        >
          <q-menu class="q-pa-sm pt-card-2 text-bow" :class="getDarkModeClass(darkMode)">
            <div style="min-width: min(250px, 75vw);">
              <div v-if="deliveryCalculation?.fee" class="row items-center">
                <div class="q-space">Delivery fee:</div>
                <div>{{ deliveryCalculation?.fee }} {{ deliveryCalculation?.currencySymbol }}</div>
              </div>
              <div class="row items-center">
                <div class="q-space">Delivery time:</div>
                <div>
                  {{ formatDuration(deliveryCalculation?.deliveryDuration, { roundDecimals: 0 }) }}
                </div>
              </div>
              <div class="row items-center">
                <div class="q-space">Preparation time:</div>
                <div v-if="deliveryCalculation?.preparationDuration">
                  {{ formatDuration(deliveryCalculation?.preparationDuration, { roundDecimals: 0 }) }}
                </div>
                <div v-else class="text-grey"><i>{{ $t('NoData') }}</i></div>
              </div>
            </div>
          </q-menu>
        </q-btn>
      </div>

      <div v-else-if="storefront?.isStorepickupOnly" class="mp-delivery-card">
        <div class="mp-delivery-main">
          <div class="mp-delivery-title">Store pickup</div>
          <div class="mp-delivery-sub">
            <span v-if="deliveryCalculation?.distance">
              {{ round(deliveryCalculation?.distance, 1) / 1000 }} km away
            </span>
            <span v-else>Pick up your order at the store</span>
          </div>
        </div>
        <q-btn
          v-if="canShowPickupDialog"
          flat
          round
          dense
          icon="storefront"
          size="sm"
          class="mp-delivery-info"
          aria-label="Store location"
          @click="() => showPickupDialog = true"
        />
        <StorePickupDialog
          v-model="showPickupDialog"
          view-only
          title="Store location"
          message=""
          :storefront="storefront"
          :relativeLocation="customerCoordinates"
        />
      </div>

      <q-banner
        v-if="storefront?.id && !storefront?.isOpen"
        class="mp-notice mp-notice--warning q-mb-md"
      >
        <template v-slot:avatar>
          <q-icon name="schedule" size="20px" />
        </template>
        <div v-if="storefront?.openingTimeText" class="mp-notice-title">
          {{ storefront?.openingTimeText }}
        </div>
        <div v-else class="mp-notice-title">
          Currently Closed
        </div>
        <div class="mp-notice-text">You can browse the menu and order once the store reopens.</div>
      </q-banner>
      <q-banner
        v-if="cashbackCampaign?.id"
        rounded
        class="mp-cashback q-mt-md q-mb-md bg-grad"
      >
        <div class="text-h6" style="line-height:1.2" v-if="cashbackCampaign?.is_one_time_claim">
          {{
            $t(
              'MarketplaceCashbackMsgOneTime',
              { percent: parseInt(cashbackCampaign?.firstCashbackPercentage * 100) },
              `Get ${parseInt(cashbackCampaign?.firstCashbackPercentage * 100)}% ` +
              'cashback!'
            )
          }}
        </div>
        <div class="text-h6" style="line-height:1.2" v-else>
          {{
            $t(
              'MarketplaceCashbackMsg',
              {
                min: parseInt(cashbackCampaign?.succeedingCashbackPercentage * 100),
                max: parseInt(cashbackCampaign?.firstCashbackPercentage * 100)
              },
              `Get ${parseInt(cashbackCampaign?.succeedingCashbackPercentage * 100)}` +  
              ` - ${parseInt(cashbackCampaign?.firstCashbackPercentage * 100)}% ` +
              'cashback!'
            )
          }}
        </div>
        <div >{{ cashbackCampaign?.name }}</div>
        <q-slide-transition>
          <div v-if="showCashbackCampaignDetails" class="text-caption" style="line-height:1.3">
            <div v-if="cashbackLimitFiat">
              <div v-if="cashbackCampaign?.is_one_time_claim">
                {{
                  $t(
                    'MarketplaceCashbackDescOneTime',
                    { percent: parseInt(cashbackCampaign?.firstCashbackPercentage * 100) },
                    `Order now and get ${parseInt(cashbackCampaign?.firstCashbackPercentage * 100)}% cashback!`
                  )
                }}
              </div>
              <div v-else>
                {{
                  $t(
                    'MarketplaceCashbackDesc',
                    {
                      min: parseInt(cashbackCampaign?.succeedingCashbackPercentage * 100),
                      max: parseInt(cashbackCampaign?.firstCashbackPercentage * 100)
                    },
                    `Order now and get ${parseInt(cashbackCampaign?.succeedingCashbackPercentage * 100)}` +  
                    ` - ${parseInt(cashbackCampaign?.firstCashbackPercentage * 100)}% ` +
                    'cashback!'
                  )
                }}
              </div>
              {{
                $t(
                  'MarketplaceCashbackDescSub',
                  { amount: cashbackLimitFiat, currency: currency },
                  `Get up to maximum cashback value of ${cashbackLimitFiat} ${currency}.`
                )
              }}
            </div>
          </div>
        </q-slide-transition>
        <template v-slot:action>
          <q-btn
            v-if="cashbackLimitFiat || cashbackCampaign?.description"
            flat
            padding="xs md"
            no-caps :label="$t('MoreInfo', {}, 'More info')"
            class="q-r-mr-md"
            @click="() => showCashbackCampaignDetails = !showCashbackCampaignDetails"
          />
        </template>
      </q-banner>
      <div v-if="collections?.length" class="q-mb-lg mp-collections">
        <div class="mp-section-row" @click="expandCollections = !expandCollections">
          <div class="mp-section-title">Collections</div>
          <q-icon :name="expandCollections ? 'expand_less' : 'expand_more'"/>
        </div>
        <q-slide-transition>
          <div v-if="expandCollections">
            <div class="mp-hscroll row items-start no-wrap">
              <div
                v-if="collectionsPagination.canPrepend"
                v-element-visibility="() => fetchCollectionsIfNotLoading({ prepend: true, limit: 2 })"
              >
              </div>
              <div v-if="fetchingCollections === 'prepending'" class="row items-center self-center q-pa-sm">
                <q-spinner size="3rem" color="pt-primary1"/>
              </div>
              <div
                v-for="collection in collections" :key="collection?.id"
                class="col-12 col-sm-6 col-md-3 q-pa-sm"
              >
                <q-card
                  class="pt-card mp-collection-card"
                  :class="getDarkModeClass(darkMode)"
                  @click="() => $router.push({ name: 'app-marketplace-collection', params: { collectionId: collection?.id }})"
                >
                  <q-img :src="collection?.imageUrl || noImage" ratio="1.5">
                    <div class="absolute-bottom mp-collection-caption">
                      <div class="mp-collection-name">{{ collection?.name }}</div>
                      <div v-if="collection?.productsCount" class="mp-collection-count">
                        {{ collection?.productsCount }}
                        {{ collection?.productsCount === 1 ? 'product' : 'products' }}
                      </div>
                    </div>
  
                    <template v-slot:error>
                      <img :src="noImage" class="q-img__image q-img__image--with-transition q-img__image--loaded" alt="" />
                      <div class="absolute-bottom mp-collection-caption">
                        <div class="mp-collection-name">{{ collection?.name }}</div>
                        <div v-if="collection?.productsCount" class="mp-collection-count">
                          {{ collection?.productsCount }}
                          {{ collection?.productsCount === 1 ? 'product' : 'products' }}
                        </div>
                      </div>
                    </template>
                  </q-img>
                </q-card>
              </div>
              <div
                v-if="collectionsPagination.canAppend"
                v-element-visibility="() => fetchCollectionsIfNotLoading({ append: true, limit: 2 })"
                class="self-center"
              >
              </div>
              <div v-if="fetchingCollections === 'appending'" class="row items-center self-center q-pa-sm">
                <q-spinner size="3rem" color="pt-primary1"/>
              </div>
            </div>
          </div>
        </q-slide-transition>
      </div>
      <div class="mp-store-toolbar" :class="getDarkModeClass(darkMode)">
        <q-input
          v-if="storefront?.id"
          v-model="searchBar.text"
          :loading="Boolean(fetchingCollections) || fetchingProducts"
          placeholder="Search menu"
          debounce="500"
          class="mp-menu-search"
          borderless
          dense
        >
          <template v-slot:prepend>
            <q-icon name="search" size="20px" />
          </template>
          <template v-slot:append v-if="searchBar.text">
            <q-btn
              flat
              round
              dense
              icon="close"
              size="sm"
              aria-label="Clear search"
              @click="searchBar.text = ''"
            />
          </template>
        </q-input>
        <div class="mp-tabs no-wrap">
          <button
            type="button"
            class="mp-tab"
            :class="{ 'mp-tab--active': !selectedCategory }"
            @click="selectedCategory = ''"
          >
            All
          </button>
          <button
            v-for="category in productCategories" :key="category"
            type="button"
            class="mp-tab"
            :class="{ 'mp-tab--active': category === selectedCategory }"
            @click="selectedCategory = category === selectedCategory ? '' : category"
          >
            {{ category }}
          </button>
        </div>
      </div>

      <div v-if="initialized || products?.length" class="mp-menu">
        <div class="mp-menu-head">
          <div class="mp-menu-title">{{ selectedCategory || 'Menu' }}</div>
          <div v-if="products?.length" class="mp-menu-count">
            {{ products.length }} {{ products.length === 1 ? 'item' : 'items' }}
          </div>
        </div>
        <q-linear-progress v-if="fetchingProducts && !fetchingMoreProducts" indeterminate color="pt-primary1" size="3px" />
        <div class="row items-start" ref="productsContainer">
          <!-- Skeleton loaders -->
          <template v-if="(!initialized || !products.length) && fetchingProducts">
            <div v-for="n in 6" :key="`skeleton-${n}`" class="col-6 col-sm-4 col-md-3 q-pa-xs">
              <q-card class="mp-product-card" flat>
                <div class="mp-product-media">
                  <q-skeleton class="mp-product-skeleton" square />
                </div>
                <div class="mp-product-body">
                  <q-skeleton type="text" width="80%" height="14px" />
                  <q-skeleton type="text" width="45%" height="14px" class="q-mt-xs" />
                </div>
              </q-card>
            </div>
          </template>

          <!-- Actual products -->
          <template v-else-if="products?.length">
            <div
              v-for="product in products" :key="product?.id"
              class="col-6 col-sm-4 col-md-3 q-pa-xs"
              @click="() => openProduct(product)"
            >
              <q-card class="mp-product-card" flat>
                <div class="mp-product-media">
                  <q-img
                    :src="product?.imageUrl || product?.variantImageUrl || noImage"
                    ratio="1"
                    class="mp-product-img"
                  >
                    <template v-slot:loading>
                      <q-skeleton height="100%" width="100%" square />
                    </template>
                  </q-img>
                  <q-btn
                    round
                    unelevated
                    icon="add"
                    class="mp-quick-add"
                    aria-label="Open product"
                    @click.stop="() => openProduct(product)"
                  />
                  <q-chip
                    v-if="product?.availableAtStorefront(product?.storefrontId) == false"
                    dense
                    color="grey" text-color="white"
                    class="q-ma-none mp-unavailable"
                  >
                  {{ $t('Unavailable') }}
                  </q-chip>
                </div>
                <div class="mp-product-body">
                  <div class="mp-product-name">{{ product?.name }}</div>
                  <div class="mp-product-price">
                    {{ product.minMarkupPrice }}
                    <template v-if="product?.minMarkupPrice != product?.maxMarkupPrice">
                      - {{ product?.maxMarkupPrice }}
                    </template>
                    <span class="mp-price-currency">{{ getStorefrontCurrency(product?.storefrontId) }}</span>
                  </div>
                  <div
                    v-if="Number.isFinite(product?.reviewSummary?.averageRating)"
                    class="mp-product-likes"
                  >
                    <q-icon name="star" size="12px" />
                    <span>{{ roundRating(product.reviewSummary.averageRating) }}</span>
                    <span v-if="product?.reviewSummary?.count" class="mp-product-likes-count">
                      ({{ product.reviewSummary.count }})
                    </span>
                  </div>
                </div>
              </q-card>
            </div>
          </template>
          
          <!-- Empty state -->
          <div v-else-if="initialized" class="col-12 mp-empty">
            <div class="mp-empty-icon">
              <q-icon name="inventory_2" size="32px" />
            </div>
            <div class="mp-empty-title">{{ $t('NoProducts') }}</div>
            <div class="mp-empty-text">Try a different search term or category.</div>
          </div>
        </div>
        
        <!-- Infinite scroll loading indicator -->
        <div v-if="fetchingMoreProducts" class="row justify-center q-py-md">
          <q-spinner size="2em" color="pt-primary1"/>
        </div>
        
        <!-- Scroll sentinel for infinite loading -->
        <div ref="productScrollSentinel" style="height: 1px; width: 100%;"></div>
      </div>
    </div>

    <q-dialog
      v-model="showProductDialog"
      maximized
      transition-show="slide-up"
      transition-hide="slide-down"
      @hide="dialogProductId = null"
    >
      <ProductPage
        v-if="dialogProductId"
        :product-id="dialogProductId"
        dialog-mode
        @close="showProductDialog = false"
      />
    </q-dialog>
  </q-pull-to-refresh>
</template>
<script setup>
import noImage from 'src/assets/no-image.svg'
import { backend, cachedBackend } from 'src/marketplace/backend'
import { parseCashbackCampaign, getCashbackCampaign } from 'src/marketplace/cashback'
import { Collection, Product, Storefront } from 'src/marketplace/objects'
import { formatDateRelative, formatDuration, roundRating, round } from 'src/marketplace/utils'
import { getDarkModeClass } from 'src/utils/theme-darkmode-utils'
import { bus } from 'src/wallet/event-bus'
import { vElementVisibility } from '@vueuse/components'
import { useStore } from 'vuex'
import { useRouter } from 'vue-router'
import { ref, computed, watch, onMounted, onActivated, onDeactivated, onUnmounted, watchEffect, nextTick } from 'vue'
import ReviewsListDialog from 'src/components/marketplace/reviews/ReviewsListDialog.vue'
import StorePickupDialog from 'src/components/marketplace/checkout/StorePickupDialog.vue'
import ProductPage from 'src/pages/apps/marketplace/product.vue'
import { debounce, useQuasar } from 'quasar'


defineOptions({
  directives: {
    'element-visibility': vElementVisibility
  }
})

const props = defineProps({
  storefrontId: [Number, String],
})

const $store = useStore()
const $q = useQuasar()
const $router = useRouter()
const darkMode = computed(() => $store.getters['darkmode/getStatus'])

const showProductDialog = ref(false)
const dialogProductId = ref(null)
function openProduct(product) {
  if (!product?.id) return
  dialogProductId.value = product.id
  showProductDialog.value = true
}

const storeStatus = computed(() => {
  if (storefront.value?.id && !storefront.value?.active) return { label: 'Inactive', class: 'is-closed' }
  if (storefront.value?.isOpen) return { label: 'Open', class: 'is-open' }
  return { label: 'Closed', class: 'is-closed' }
})
function goBack() {
  if (window.history.length > 1) $router.back()
  else $router.push({ name: 'app-marketplace' })
}
async function shareStore() {
  const storefrontId = props.storefrontId || storefront.value?.id
  if (!storefrontId) return
  const url = `https://marketplace.paytaca.com/storefront/${storefrontId}`
  try {
    if (navigator.share) {
      await navigator.share({ title: storefront.value?.name, url })
      return
    }
    await navigator.clipboard.writeText(url)
    $q.notify({ type: 'positive', message: 'Link copied', timeout: 1500 })
  } catch (error) {
    if (error?.name !== 'AbortError') console.error('[Storefront] Share failed', error)
  }
}

const initialized = ref(false)
function resetPage() {
  storefront.value.raw = null

  collections.value = []
  collectionsPagination.value = { count: 0, limit: 0, offset: 0 }

  selectedCategory.value = ''
  productCategories.value = []

  products.value = []
  productsPagination.value = { count: 0, limit: 0, offset: 0 }

  searchBar.value.text = ''
  initialized.value = false

  deliveryCalculation.value = {
    fee: 0,
    currencySymbol: '',
    distance: 0,
    deliveryDuration: 0,
    preparationDuration: 0,
  }
}


onMounted(() => refreshPage())
watch(() => [props?.storefrontId], () => {
  resetPage()
  refreshPage()
})

const searchBar = ref({
  text: '',
  loading: false,
  lastSearch: '',
})
watch(() => searchBar.value.text, async () => {
  if (searchBar.value.loading) {
    searchBar.value.text = searchBar.value.lastSearch
    return
  }

  searchBar.value.lastSearch = searchBar.value.text
  searchBar.value.loading = true
  await Promise.allSettled([
    fetchProducts({ reset: true }),
    fetchCollections(),
  ])
  searchBar.value.loading = false
})


const fetchingStorefront = ref(false)
const storefront = ref(Storefront.parse())

const heroIsWide = ref(false)
let heroImageLoader
watch(() => storefront.value?.imageUrl, (url) => {
  heroIsWide.value = false
  if (heroImageLoader) {
    heroImageLoader.onload = null
    heroImageLoader = null
  }
  if (!url) return
  const image = new Image()
  heroImageLoader = image
  image.onload = () => {
    if (heroImageLoader !== image) return
    heroIsWide.value = image.naturalHeight > 0 && (image.naturalWidth / image.naturalHeight) >= 1.2
  }
  image.src = url
}, { immediate: true })
onActivated(() => {
  if (!props.storefrontId) return
  $store.commit('marketplace/setActiveStorefrontId', props.storefrontId)
})
function fetchStorefront() {
  fetchingStorefront.value = true
  return backend.get(`connecta/storefronts/${encodeURIComponent(props.storefrontId)}/`)
    .then(response => {
      const data = response?.data
      $store.commit('marketplace/cacheStorefront', data)
      storefront.value = Storefront.parse(data)
    })
    .finally(() => {
      fetchingStorefront.value = false
    })
}

const storefrontLiveness = ref({
  latest: null,
  count: 0,
  data: [],
})
const storefrontIsRecentlyActive = computed(() => {
  const latest = storefrontLiveness.value?.latest
  if (!latest) return false
  return Date.now() - latest.getTime() < 3600 * 1000
})
const livenessUpdateIntervalId = ref()
onActivated(() => {
  clearInterval(livenessUpdateIntervalId.value)
  livenessUpdateIntervalId.value = setInterval(() => updateLivenessStatus(), 120 * 1000)
  updateLivenessStatus()
})
onDeactivated(() => clearInterval(livenessUpdateIntervalId.value))
onUnmounted(() => clearInterval(livenessUpdateIntervalId.value))
function updateLivenessStatus() {
  if (!props.storefrontId) return Promise.resolve()
  return backend.get(`connecta/storefronts/${encodeURIComponent(props.storefrontId)}/shop_liveness/`)
    .then(response => {
      const data = response?.data
      storefrontLiveness.value = {
        latest: data?.latest && new Date(data?.latest),
        count: data?.count,
        data: (Array.isArray(data?.data) ? data.data : []).map(record => {
          return {
            userId: record?.userId,
            timestamp: record?.timestamp && new Date(record?.timestamp),
          }
        }),
      }
      return response
    })
    .catch(error => {
      console.error('Failed to update storefront liveness', error)
    })
}

const canShowPickupDialog = computed(() => {
  return Number.isFinite(customerCoordinates.value?.longitude) &&
        Number.isFinite(customerCoordinates.value?.latitude)
})
const showPickupDialog = ref(false)
const customerCoordinates = computed(() => $store.getters['marketplace/customerCoordinates'])
const deliveryCalculation = ref({
  fee: 0,
  currencySymbol: '',
  distance: 0,
  deliveryDuration: 0,
  preparationDuration: 0,
})
watch(() => props.storefrontId, () => updateDeliveryCalculation())
onActivated(() => updateDeliveryCalculation())
const updateDeliveryCalculation = debounce(() => {
  const latitude = customerCoordinates.value?.latitude
  const longitude = customerCoordinates.value?.longitude
  // No customer location yet: the API rejects NaN coordinates with a 500.
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return
  const params = {
    storefront_id: props.storefrontId,
    delivery_location: [
      round(latitude, 6),
      round(longitude, 6),
    ].join(','),
  }
  return cachedBackend.get(`connecta-express/calculate_delivery/`, { params, cache: { ttl: 300 * 1000 } })
    .then(response => {
      deliveryCalculation.value = {
        fee: parseFloat(response?.data?.fee),
        currencySymbol: response?.data?.currency_symbol,
        distance: parseInt(response?.data?.distance),
        deliveryDuration: parseInt(response?.data?.delivery_duration),
        preparationDuration: parseInt(response?.data?.preparation_duration),
      }

      bus.emit('marketplace-storefront-delivery-calculation', {
        storefrontId: parseInt(params.storefront_id),
        ...deliveryCalculation.value,
      })
      return response
    })
    .catch(error => {
      // Debounced, so the rejection cannot reach refreshPage(): keep the last
      // known estimate instead of raising an unhandled rejection.
      console.error('Failed to calculate delivery', error)
    })
}, 500)


const showReviewsListDialog = ref(false)
const reviewsListDialog = ref()


const expandCollections = ref(true)
const fetchingCollections = ref(false)
const collections = ref([].map(Collection.parse))
const collectionsPagination = ref({
  count: 0, limit: 0, offset: 0,
  canAppend: false, canPrepend: false,
})

watchEffect(() => {
  collectionsPagination.value.canAppend = collectionsPagination.value.count > collectionsPagination.value.limit + collectionsPagination.value.offset
  collectionsPagination.value.canPrepend = collectionsPagination.value.offset > 0
})

function fetchCollectionsIfNotLoading(opts) {
  if (fetchingCollections.value) return Promise.resolve()
  return fetchCollections(opts)
}

function fetchCollections(opts={ limit: 0, offset: 0, append: false, prepend: false }) {
  if (opts?.append && !collectionsPagination.value.canAppend) return Promise.resolve()
  if (opts?.prepend && !collectionsPagination.value.canPrepend) return Promise.resolve()
  if (opts?.append && opts?.prepend) return Promise.resolve()

  const params = {
    storefront_id: props.storefrontId || null,
    limit: opts?.limit || 4,
    offset: opts?.offset || undefined,
    s: searchBar.value?.text || undefined,
    ordering: '-created_at',
  }

  if (opts?.append) {
    params.offset = collectionsPagination.value.offset + collectionsPagination.value.limit
  } else if (opts?.prepend) {
    params.offset = Math.max(collectionsPagination.value.offset - params?.limit, 0)
  }

  fetchingCollections.value = true
  if (opts?.append) fetchingCollections.value = 'appending'
  if (opts?.prepend) fetchingCollections.value = 'prepending'
  return cachedBackend.get(`connecta/collections/`, { params })
    .then(response => {
      if (!Array.isArray(response?.data?.results)) return Promise.reject({ response })

      const results = response?.data?.results.map(Collection.parse)
      if (opts?.append || opts?.prepend) {
        if (opts?.prepend) results.reverse()
        results.forEach(collection => {
          const index = collections.value.findIndex(_collection => _collection?.id === collection?.id)
          if (index >= 0) return collections.value[index] = collection
          if (opts?.prepend) collections.value.unshift(collection)
          else collections.value.push(collection)
        })
        const newLength = collections.value.length
        collectionsPagination.value.count = response?.data?.count
        collectionsPagination.value.limit = collections.value.length
        // response?.data?.offset + prevLength + (results.length + (newLength - prevLength))
        collectionsPagination.value.offset = response?.data?.offset + (results?.length - newLength)
        if (opts?.prepend) collectionsPagination.value.offset = response?.data?.offset

        return response
      }

      collections.value = response?.data?.results.map(Collection.parse)
      collectionsPagination.value.count = response?.data?.count
      collectionsPagination.value.limit = response?.data?.limit
      collectionsPagination.value.offset = response?.data?.offset
      return response
    })
    .finally(() => {
      fetchingCollections.value = false
    })
}

const fetchingProductCategories = ref(false)
const productCategories = ref([].map(String))
const selectedCategory = ref('')
watch(selectedCategory, () => fetchProducts({ reset: true }))
function fetchProductCategories() {
  const params = { storefront_id: props?.storefrontId }
  fetchingProductCategories.value = true
  return cachedBackend.get(`product-categories/`, { params })
    .then(response => {
      if (!Array.isArray(response?.data?.results)) return Promise.reject({ response })
      productCategories.value = response?.data?.results
        .map(category => category?.name)
        .filter(Boolean)
      return response
    })
    .finally(() => {
      fetchingProductCategories.value = false
    })
}

const fetchingProducts = ref(false)
const fetchingMoreProducts = ref(false)
const products = ref([].map(Product.parse))
const productsPagination = ref({ count: 0, limit: 0, offset: 0 })
const productsContainer = ref(null)
const productScrollSentinel = ref(null)

function fetchProducts(opts={ limit: 0, offset: 0, reset: false }) {
  // If resetting, clear the list
  if (opts.reset) {
    products.value = []
    productsPagination.value = { count: 0, limit: 0, offset: 0 }
  }

  const params = {
    storefront_id: props.storefrontId,
    limit: opts?.limit || 6,
    offset: opts?.offset !== undefined ? opts?.offset : productsPagination.value.offset,
    categories: selectedCategory.value || undefined,
    s: searchBar.value?.text || undefined,
  }

  const isLoadingMore = params.offset > 0
  if (isLoadingMore) {
    fetchingMoreProducts.value = true
  } else {
    fetchingProducts.value = true
  }

  return backend.get(`products/info/`, { params })
    .then(response => {
      if (!Array.isArray(response?.data?.results)) return Promise.reject({ response })

      const newProducts = response?.data?.results?.map(Product.parse)
      
      // Append to existing list if loading more, otherwise replace
      if (isLoadingMore) {
        products.value = [...products.value, ...newProducts]
      } else {
        products.value = newProducts
      }

      productsPagination.value.count = response?.data?.count
      productsPagination.value.limit = response?.data?.limit
      productsPagination.value.offset = response?.data?.offset + response?.data?.results.length
      
      // Set up infinite scroll observer after initial data is loaded
      if (!isLoadingMore && response?.data?.results.length > 0) {
        setupProductInfiniteScroll()
      }
      
      return response
    })
    .finally(() => {
      fetchingProducts.value = false
      fetchingMoreProducts.value = false
    })
    .then((response) => {
      // After loading completes and loading states are cleared, check again if we need more
      if (response?.data?.results.length > 0) {
        checkAndLoadMoreProducts()
      }
    })
}

// Infinite scroll setup for products
let productObserver = null
let productScrollListenerCleanup = null

function onProductScroll(event) {
  if (fetchingProducts.value || fetchingMoreProducts.value) return
  
  const hasMore = products.value.length < productsPagination.value.count
  if (!hasMore) return
  
  const element = event?.target || window
  let scrollTop, scrollHeight, clientHeight
  
  if (element === window || element === document) {
    scrollTop = window.pageYOffset || document.documentElement.scrollTop
    scrollHeight = document.documentElement.scrollHeight
    clientHeight = window.innerHeight || document.documentElement.clientHeight
  } else {
    scrollTop = element.scrollTop
    scrollHeight = element.scrollHeight
    clientHeight = element.clientHeight
  }
  
  const scrollBottom = scrollHeight - scrollTop - clientHeight
  
  // Load more when user is within 300px of the bottom
  if (scrollBottom < 300) {
    fetchProducts({ offset: productsPagination.value.offset })
  }
}

function setupProductInfiniteScroll() {
  // Clean up existing observer and listeners
  if (productObserver) {
    productObserver.disconnect()
  }
  if (productScrollListenerCleanup) {
    productScrollListenerCleanup()
    productScrollListenerCleanup = null
  }
  
  nextTick(() => {
    if (!productScrollSentinel.value) return
    
    // Find the scroll container - the q-pull-to-refresh's inner scroll div
    let scrollRoot = null
    const appContainer = document.getElementById('app-container')
    
    // q-pull-to-refresh creates a scroll wrapper div inside it
    if (appContainer) {
      const scrollWrapper = appContainer.querySelector('.q-scrollarea, .q-pull-to-refresh__scroll')
      scrollRoot = scrollWrapper || appContainer
    }
    
    let initialIntersectionHandled = false
    
    const options = {
      root: scrollRoot,
      rootMargin: '200px',
      threshold: 0.1
    }
    
    productObserver = new IntersectionObserver(
      (entries) => {
        const entry = entries[0]
        
        // On first callback, just record the state and skip action
        if (!initialIntersectionHandled) {
          initialIntersectionHandled = true
          // If it's not initially intersecting, we're good to process next time
          if (!entry.isIntersecting) {
            return
          }
          // If it IS initially intersecting, skip this one but process the next
          return
        }
        
        if (entry.isIntersecting && !fetchingProducts.value && !fetchingMoreProducts.value) {
          // Check if there are more items to load
          const hasMore = products.value.length < productsPagination.value.count
          if (hasMore) {
            fetchProducts({ offset: productsPagination.value.offset })
          }
        }
      },
      options
    )
    productObserver.observe(productScrollSentinel.value)
    
    // Add scroll listener as backup for Safari full screen mode
    const cleanupFns = []
    
    // Listen to window scroll
    window.addEventListener('scroll', onProductScroll, { passive: true })
    cleanupFns.push(() => window.removeEventListener('scroll', onProductScroll))
    
    // Listen to scroll container if found
    if (scrollRoot) {
      scrollRoot.addEventListener('scroll', onProductScroll, { passive: true })
      cleanupFns.push(() => scrollRoot.removeEventListener('scroll', onProductScroll))
    }
    
    productScrollListenerCleanup = () => cleanupFns.forEach(fn => fn())
  })
}

onUnmounted(() => {
  if (productObserver) {
    productObserver.disconnect()
  }
  if (productScrollListenerCleanup) {
    productScrollListenerCleanup()
  }
})

// Check if sentinel is visible and load more if needed
function checkAndLoadMoreProducts() {
  // Wait a bit for DOM to update
  setTimeout(() => {
    if (!productScrollSentinel.value) return
    if (fetchingProducts.value || fetchingMoreProducts.value) return
    
    const hasMore = products.value.length < productsPagination.value.count
    if (!hasMore) return
    
    const rect = productScrollSentinel.value.getBoundingClientRect()
    const viewportHeight = window.innerHeight || document.documentElement.clientHeight
    
    // Check if sentinel is in viewport (with some margin for safety)
    const isVisible = rect.top < viewportHeight && rect.bottom >= 0
    
    // If sentinel is visible, load more items
    if (isVisible) {
      fetchProducts({ offset: productsPagination.value.offset })
    }
  }, 100)
}

const currency = computed(() => getStorefrontCurrency(props.storefrontId))
function getStorefrontCurrency(storefrontId) {
  return $store.getters['marketplace/getStorefrontCurrency']?.(storefrontId)
}


const showCashbackCampaignDetails = ref(false)
const cashbackCampaign = ref(parseCashbackCampaign())
watch(() => props.storefrontId, () => updateCashbackCampaign({ clearFirst: true }))
async function updateCashbackCampaign(opts= { clearFirst: false }) {
  if (opts?.clearFirst) {
    cashbackCampaign.value = parseCashbackCampaign()
  }
  // const resp = await backend.get('https://engagementhub.paytaca.com/api/cashback/campaign/1/')
  // cashbackCampaign.value = parseCashbackCampaign(resp?.data)
  cashbackCampaign.value = await getCashbackCampaign({ storefrontId: props.storefrontId })
}
const currentBchPrice = ref({ value: 0, timestamp: 0 })
watch(currency, () => updateBchPrice())
onMounted(() => updateBchPrice())
async function updateBchPrice() {
  const params = { currencies: currency.value }
  return backend.get('https://watchtower.cash/api/bch-prices/', { params })
    .then(response => {
      currentBchPrice.value = {
        value: Number(response?.data?.[0]?.price_value),
        timestamp: new Date(response?.data?.[0]?.timestamp).getTime(),
      }
      return response
    })
}

const cashbackLimitFiat = computed(() => {
  if (!cashbackCampaign.value?.id) return
  cashbackCampaign.value.firstCashbackPercentage
  cashbackCampaign.value.succeedingCashbackPercentage
  const limit = Math.min(
    cashbackCampaign.value.perCustomerCashbackLimit || 0,
    cashbackCampaign.value.perMerchantCashbackLimit || 0,
    cashbackCampaign.value.perTransansactionCashbackLimit || 0,
  )

  const cashbackLimit = round(currentBchPrice.value.value * (limit / 10 ** 8), 3)
  return cashbackLimit
})

async function refreshPage(done=() => {}) {
  try {
    const results = await Promise.allSettled([
      fetchStorefront(),
      updateLivenessStatus(),
      fetchProducts({ reset: true }),
      fetchProductCategories(),
      fetchCollections(),
      updateDeliveryCalculation(),
      reviewsListDialog.value?.fetchReviews?.(),
      updateCashbackCampaign(),
    ])
    results.filter(result => result.status === 'rejected')
      .forEach(result => console.error('Storefront refresh failed:', result.reason?.config?.url || result.reason?.message || result.reason))
  } finally {
    if (storefront.value?.id) {
      $store.commit('marketplace/setActiveStorefrontId', storefront.value.id)
    }
    initialized.value = true
    done()
  }
}
</script>
<style scoped>
.mp-store-hero {
  position: relative;
  height: min(34vh, 300px);
  overflow: hidden;
  background: #0b0b0b;
}
.mp-hero-cover {
  position: absolute;
  inset: 0;
  height: 100%;
}
.mp-hero-cover :deep(.q-img__image) {
  object-fit: cover;
}
.mp-hero-backdrop {
  position: absolute;
  inset: 0;
  height: 100%;
  filter: blur(26px) brightness(0.55) saturate(1.1);
  transform: scale(1.15);
}
.mp-hero-backdrop :deep(.q-img__image) {
  object-fit: cover;
}
.mp-hero-frame {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 56px 12px 14px;
}
.mp-hero-logo {
  width: 100%;
  max-width: min(100%, 420px);
  height: 100%;
  border-radius: 16px;
  overflow: hidden;
  box-shadow: 0 12px 32px rgba(0, 0, 0, 0.28);
}
.mp-hero-logo :deep(.q-img__image) {
  object-fit: contain;
}
.mp-hero-placeholder {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  color: rgba(59, 123, 246, 0.5);
  background: linear-gradient(135deg, rgba(59, 123, 246, 0.16), rgba(59, 123, 246, 0.05));
}
.mp-hero-actions {
  position: absolute;
  top: calc(env(safe-area-inset-top, 0px) + 12px);
  left: 12px;
  right: 12px;
  z-index: 2;
  display: flex;
  pointer-events: none;
}
.mp-hero-actions .q-btn {
  pointer-events: auto;
}
.mp-hero-btn {
  width: 40px;
  height: 40px;
  min-height: 40px;
  background: rgba(255, 255, 255, 0.94) !important;
  color: #111 !important;
  box-shadow: 0 2px 10px rgba(0, 0, 0, 0.18);
}
.mp-store-page {
  position: relative;
  margin-top: -16px;
  padding: 16px 12px 28px;
  border-radius: 18px 18px 0 0;
  background: #fff;
}
#app-container.dark .mp-store-page {
  background: #181818;
}
.mp-store-title-block {
  padding: 2px 8px 12px;
  text-align: center;
}
.mp-store-title {
  font-size: 22px;
  font-weight: 700;
  line-height: 1.25;
  letter-spacing: -0.01em;
}
.mp-store-rating {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  margin-top: 6px;
  font-size: 13px;
  cursor: pointer;
}
.mp-store-rating .q-icon {
  color: #f5b301;
}
.mp-store-rating-score {
  font-weight: 600;
}
.mp-store-rating-count {
  font-weight: 400;
  opacity: 0.6;
}
.mp-store-state {
  display: flex;
  justify-content: center;
  align-items: center;
  gap: 8px;
  margin-top: 8px;
}
.mp-store-live {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: rgba(0, 0, 0, 0.3);
}
.mp-store-live.is-live {
  background: #10b981;
}
#app-container.dark .mp-store-live {
  background: rgba(255, 255, 255, 0.35);
}
#app-container.dark .mp-store-live.is-live {
  background: #4ade80;
}
.mp-store-status {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 24px;
  padding: 0 10px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 600;
}
.mp-store-status::before {
  content: '';
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: currentColor;
}
.mp-store-status.is-open {
  color: #0e7a4a;
  background: rgba(16, 185, 129, 0.12);
}
.mp-store-status.is-closed {
  color: rgba(0, 0, 0, 0.55);
  background: rgba(0, 0, 0, 0.06);
}
#app-container.dark .mp-store-status.is-open {
  color: #4ade80;
  background: rgba(74, 222, 128, 0.14);
}
#app-container.dark .mp-store-status.is-closed {
  color: rgba(255, 255, 255, 0.6);
  background: rgba(255, 255, 255, 0.08);
}
.mp-delivery-card {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 12px 14px;
  border-radius: 14px;
  background: rgba(0, 0, 0, 0.035);
}
#app-container.dark .mp-delivery-card {
  background: rgba(255, 255, 255, 0.05);
}
.mp-delivery-main {
  flex: 1;
  min-width: 0;
}
.mp-delivery-title {
  display: flex;
  align-items: baseline;
  gap: 8px;
  font-size: 15px;
  font-weight: 600;
  line-height: 1.3;
}
.mp-delivery-time {
  font-size: 14px;
  font-weight: 600;
  color: var(--q-primary, #3b7bf6);
}
.mp-delivery-sub {
  margin-top: 2px;
  font-size: 12px;
  line-height: 1.35;
  opacity: 0.65;
}
.mp-delivery-info {
  color: var(--q-primary, #3b7bf6);
}
.mp-notice {
  border-radius: 14px !important;
  border: 1px solid rgba(0, 0, 0, 0.05);
  box-shadow: 0 4px 16px rgba(15, 23, 42, 0.05);
  padding: 12px 14px;
}
#app-container.dark .mp-notice {
  border-color: rgba(255, 255, 255, 0.07);
}
.mp-notice--warning {
  background: rgba(245, 158, 11, 0.1) !important;
  color: #8a5a00;
}
.mp-notice--info {
  background: rgba(59, 123, 246, 0.08) !important;
  color: #24488f;
}
#app-container.dark .mp-notice--warning {
  background: rgba(245, 158, 11, 0.12) !important;
  color: #fbbf24;
}
#app-container.dark .mp-notice--info {
  background: rgba(59, 123, 246, 0.14) !important;
  color: #93b4ff;
}
.mp-notice :deep(.q-banner__avatar) {
  color: inherit;
  opacity: 0.85;
}
.mp-notice-title {
  font-size: 15px;
  font-weight: 600;
  line-height: 1.3;
}
.mp-notice-text {
  font-size: 12px;
  line-height: 1.4;
  opacity: 0.75;
}
.mp-cashback {
  border-radius: 16px !important;
  overflow: hidden;
}
.mp-section-row {
  display: flex;
  align-items: center;
  padding: 0 0 4px;
  cursor: pointer;
}
.mp-section-title {
  flex: 1;
  font-size: 18px;
  font-weight: 600;
  letter-spacing: -0.01em;
}
.mp-hscroll {
  overflow: auto;
  scrollbar-width: none;
}
.mp-hscroll::-webkit-scrollbar {
  display: none;
}
.mp-collection-card {
  border-radius: 16px !important;
  overflow: hidden;
  transition: transform 0.22s ease, box-shadow 0.22s ease;
  cursor: pointer;
}
.mp-collection-card:hover {
  transform: translateY(-2px);
  box-shadow: 0 12px 26px rgba(15, 23, 42, 0.14);
}
.mp-collection-caption {
  padding: 26px 12px 10px;
  text-align: left;
  background: linear-gradient(to top, rgba(10, 16, 26, 0.82), rgba(10, 16, 26, 0));
  color: #fff;
}
.mp-collection-name {
  font-size: 14px;
  font-weight: 600;
  line-height: 1.25;
  display: -webkit-box;
  -webkit-line-clamp: 1;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.mp-collection-count {
  font-size: 11px;
  opacity: 0.75;
  margin-top: 2px;
}
.mp-store-toolbar {
  position: sticky;
  top: 0;
  z-index: 20;
  padding-top: 12px;
  margin-top: 4px;
  background: #fff;
}
#app-container.dark .mp-store-toolbar {
  background: #181818;
}
.mp-menu-search {
  border-radius: 12px;
  background: rgba(0, 0, 0, 0.05);
  padding: 0 10px;
}
.mp-menu-search :deep(.q-field__control) {
  min-height: 44px;
}
.mp-menu-search :deep(input) {
  font-size: 14px;
}
#app-container.dark .mp-menu-search {
  background: rgba(255, 255, 255, 0.07);
}
.mp-tabs {
  display: flex;
  gap: 22px;
  margin-top: 10px;
  overflow-x: auto;
  border-bottom: 1px solid rgba(0, 0, 0, 0.08);
  scrollbar-width: none;
}
.mp-tabs::-webkit-scrollbar {
  display: none;
}
#app-container.dark .mp-tabs {
  border-bottom-color: rgba(255, 255, 255, 0.1);
}
.mp-tab {
  position: relative;
  flex: none;
  padding: 10px 0;
  border: 0;
  background: transparent;
  color: inherit;
  font-family: inherit;
  font-size: 14px;
  font-weight: 600;
  line-height: 1.2;
  cursor: pointer;
  opacity: 0.55;
}
.mp-tab--active {
  color: var(--q-primary, #3b7bf6);
  opacity: 1;
}
.mp-tab--active::after {
  content: '';
  position: absolute;
  left: 0;
  right: 0;
  bottom: -1px;
  height: 2px;
  border-radius: 2px;
  background: currentColor;
}
.mp-menu {
  padding-top: 12px;
}
.mp-menu-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 8px;
}
.mp-menu-title {
  font-size: 18px;
  font-weight: 700;
  letter-spacing: -0.01em;
}
.mp-menu-count {
  font-size: 12px;
  opacity: 0.55;
}
.mp-product-card {
  background: transparent !important;
  box-shadow: none !important;
  border-radius: 0 !important;
  cursor: pointer;
}
.mp-product-media {
  position: relative;
  overflow: hidden;
  border-radius: 14px;
  background: rgba(0, 0, 0, 0.04);
}
#app-container.dark .mp-product-media {
  background: rgba(255, 255, 255, 0.06);
}
.mp-product-media :deep(.q-img__image) {
  transition: transform 0.35s ease;
}
.mp-product-card:hover .mp-product-media :deep(.q-img__image) {
  transform: scale(1.04);
}
.mp-product-skeleton {
  width: 100%;
  aspect-ratio: 1;
  height: auto;
}
.mp-quick-add {
  position: absolute;
  right: 8px;
  bottom: 8px;
  z-index: 2;
  width: 34px;
  height: 34px;
  min-width: 34px;
  min-height: 34px;
  padding: 0;
  background: #fff !important;
  color: var(--q-primary, #3b7bf6) !important;
  box-shadow: 0 3px 10px rgba(0, 0, 0, 0.2);
}
.mp-quick-add.q-btn--disabled {
  opacity: 0.55;
}
.mp-unavailable {
  position: absolute;
  top: 8px;
  left: 8px;
  z-index: 2;
}
.mp-product-body {
  padding: 10px 2px 12px;
}
.mp-product-name {
  font-size: 14px;
  font-weight: 600;
  line-height: 1.3;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.mp-product-price {
  margin-top: 4px;
  font-size: 14px;
  font-weight: 600;
  letter-spacing: -0.01em;
}
.mp-price-currency {
  font-size: 10px;
  font-weight: 600;
  margin-left: 2px;
  opacity: 0.6;
}
.mp-product-likes {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  margin-top: 3px;
  font-size: 12px;
  opacity: 0.6;
}
.mp-product-likes-count {
  opacity: 0.8;
}
</style>
