<template>
  <q-pull-to-refresh
    id="app-container"
    class="marketplace-container"
    :class="getDarkModeClass(darkMode)"
    @refresh="refreshPage"
  >
    <HeaderNav :title="$t('Marketplace')" backnavpath="/apps" class="header-nav">
      <template v-slot:top-right-menu>
        <MarketplaceHeaderMenu/>
      </template>
    </HeaderNav>

    <div class="pt-card pt-location-search-card mp-surface-card br-15 q-my-md q-mx-md q-px-sm q-py-md" :class="getDarkModeClass(darkMode)">
      <SessionLocationWidget ref="sessionLocationWidget" />
    </div>

    <div
      class="q-px-md q-pt-xs q-pb-md sticky-below-header mp-search-wrap"
      :class="$q.platform.is.ios ? 'sticky-below-header--ios' : ''"
    >
      <MarketplaceSearch :customer-coordinates="customerCoordinates"/>
    </div>

    <div class="q-pa-sm text-bow" :class="getDarkModeClass(darkMode)">
      <div class="row items-center q-pa-sm mp-section-head">
        <div class="text-h5 mp-section-title mp-section-title--bar">Shops</div>
        <q-btn
          flat
          round
          icon="tune"
          padding="xs"
          size="sm"
          class="mp-icon-btn"
          :class="getDarkModeClass(darkMode)"
          @click="() => openStorefrontListOptsForm()"
        />
        <q-space/>
      </div>
      <div v-if="initialized" class="mp-filters q-mx-xs q-mb-md">
        <q-btn
          class="mp-filter-btn"
          :class="{ 'mp-filter-btn--active': shopDeliveryTypeFilter == Checkout.DeliveryTypes.STORE_PICKUP }"
          :disable="fetchingStorefronts"
          no-caps label="Pickup"
          icon="storefront"
          @click="() => toggleDeliveryType(Checkout.DeliveryTypes.STORE_PICKUP)"
        />
        <q-btn
          class="mp-filter-btn"
          :class="{ 'mp-filter-btn--active': shopDeliveryTypeFilter == Checkout.DeliveryTypes.LOCAL_DELIVERY }"
          :disable="fetchingStorefronts"
          no-caps label="Delivery"
          icon="delivery_dining"
          @click="() => toggleDeliveryType(Checkout.DeliveryTypes.LOCAL_DELIVERY)"
        />
      </div>
      <div class="row items-start justify-start q-mb-md" ref="storefrontsContainer">
        <!-- Skeleton loaders -->
        <template v-if="(!initialized || !storefronts.length) && fetchingStorefronts">
          <div v-for="n in 6" :key="`skeleton-${n}`" class="col-12 col-sm-6 col-md-4 q-pa-xs">
            <q-card class="pt-card mp-shop-card" :class="getDarkModeClass(darkMode)">
              <q-skeleton height="140px" square />
              <q-card-section class="mp-shop-body">
                <q-skeleton type="text" width="70%" height="18px" />
                <q-skeleton type="text" width="45%" height="12px" class="q-mt-sm" />
                <q-skeleton type="text" width="55%" height="12px" class="q-mt-xs" />
              </q-card-section>
            </q-card>
          </div>
        </template>
        
        <!-- Empty state message -->
        <template v-else-if="initialized && !fetchingStorefronts && storefronts.length === 0 && customerCoordinatesValid">
          <div class="col-12 mp-empty">
            <div class="mp-empty-icon">
              <q-icon name="storefront" size="34px" />
            </div>
            <div class="mp-empty-title">
              {{ $t('NoShopsInArea', {}, 'No shops in your area yet') }}
            </div>
            <div class="mp-empty-text">
              {{ $t('NoShopsInAreaDescription', {}, 'We\'re working on expanding our network. Check back soon!') }}
            </div>
          </div>
        </template>
        
        <!-- Actual storefronts -->
        <template v-else-if="storefronts.length > 0">
          <div v-for="storefront in storefronts" :key="storefront?.id" class="col-12 col-sm-6 col-md-4 q-pa-xs">
          <q-card
            class="pt-card mp-shop-card"
            :class="getDarkModeClass(darkMode)"
            @click="
              !storefront?.inPrelaunch
                ? $router.push({ name: 'app-marketplace-storefront', params: { storefrontId: storefront?.id }})
                : undefined
            "
          >
            <div class="mp-shop-media">
              <q-img
                v-if="storefront?.imageUrl"
                :src="storefront?.imageUrl"
                ratio="2.2"
                class="mp-shop-img"
                :class="{ 'closed-shop-image': !storefront?.isOpen && !storefront?.inPrelaunch }"
              >
                <template v-slot:loading>
                  <q-skeleton height="100%" width="100%" square />
                </template>
              </q-img>
              <div v-else class="mp-shop-img mp-shop-img--placeholder">
                <q-icon name="storefront" size="34px" />
              </div>
              <div v-if="storefront?.inPrelaunch || storefront?.isStorepickupOnly" class="mp-shop-badges">
                <span v-if="storefront?.inPrelaunch" class="mp-pill mp-pill--brand">Soon</span>
                <span v-else class="mp-pill mp-pill--info">Pickup</span>
              </div>
            </div>
            <q-card-section class="mp-shop-body">
              <div class="mp-shop-title-row">
                <div class="mp-shop-name">{{ storefront.name }}</div>
                <div
                  v-if="Number.isFinite(storefront?.ordersReviewSummary?.averageRating)"
                  class="mp-shop-rating"
                  @click.stop
                >
                  <q-icon name="star" size="14px" />
                  <span>{{ roundRating(storefront?.ordersReviewSummary?.averageRating) }}</span>
                  <span class="mp-shop-rating-count">({{ storefront?.ordersReviewSummary?.count }})</span>
                  <q-menu class="pt-card-2 text-bow q-pa-sm" :class="getDarkModeClass(darkMode)">
                    <div class="row items-center no-wrap q-gutter-xs">
                      <q-rating
                        readonly
                        max="5"
                        :model-value="roundRating(storefront?.ordersReviewSummary?.averageRating, { forceDecimals: false})"
                        size="1em"
                        color="pt-primary1"
                        class="no-wrap"
                        icon-half="star_half"
                      />
                      <div>{{ roundRating(storefront?.ordersReviewSummary?.averageRating) }}</div>
                    </div>
                    <div class="text-caption q-mt-xs">
                      ({{ storefront?.ordersReviewSummary?.count }}
                      {{ storefront?.ordersReviewSummary?.count === 1 ? 'review' : 'reviews' }})
                    </div>
                  </q-menu>
                </div>
              </div>
              <div class="mp-shop-meta">
                <span
                  v-if="!storefront?.inPrelaunch"
                  class="mp-shop-status"
                  :class="storefront?.isOpen ? 'is-open' : 'is-closed'"
                >
                  {{ storefront?.isOpen ? 'Open' : 'Closed' }}
                </span>
                <span v-if="storefront?.inPrelaunch" class="mp-shop-status is-soon">Coming soon</span>
                <span v-if="!storefront?.isOpen && storefront?.openingTimeText" class="ellipsis">
                  {{ storefront?.openingTimeText }}
                </span>
                <template v-else-if="storefront?.location?.formattedCityAddress">
                  <span class="ellipsis">{{ storefront?.location?.formattedCityAddress }}</span>
                </template>
                <span v-if="storefront?.distance" class="mp-distance">
                  {{ round(storefront?.distance/1000, 2) }} km
                </span>
              </div>
            </q-card-section>
          </q-card>
          </div>
        </template>
      </div>
      
      <!-- Infinite scroll loading indicator -->
      <div v-if="fetchingMoreStorefronts" class="row justify-center q-py-md">
        <q-spinner size="2em" color="pt-primary1"/>
      </div>
      
      <!-- Scroll sentinel for infinite loading -->
      <div ref="storefrontScrollSentinel" style="height: 1px; width: 100%;"></div>

      <!-- Orders section - Fixed at bottom when orders exist -->
      <div
        v-if="orders.length"
        :class="['orders--sticky-bottom', $q.dark.isActive ? `bg-pt-dark` : `bg-pt-light`]"
      >
        <div class="col-12 row items-center q-px-sm">
          <div class="text-h5 q-px-xs">
            Orders
            <template v-if="ordersPagination.count > 1">({{ ordersPagination.count }})</template>
          </div>
          <q-space/>
          <q-btn
            v-if="orders.length < ordersPagination.count"
            flat
            no-caps
            label="View all"
            :to="{ name: 'app-marketplace-orders'}"
          />
        </div>
        <div v-if="fetchingOrders" class="text-center q-px-md">
          <q-linear-progress query reverse color="pt-primary1"/>
        </div>
        <div v-else class="q-mb-xs"></div>

        <div class="q-py-sm orders-list">
          <q-list separator>
            <q-item
              v-for="order in orders" :key="order?.id"
              v-ripple
              clickable
              :to="{ name: 'app-marketplace-order', params: { orderId: order?.id } }"
            >
              <q-item-section top>
                <q-item-label>
                  Order#{{ order?.id }}
                  <q-badge
                    v-if="order?.formattedStatus"
                    :color="order?.statusColor"
                    text-color="white"
                  >
                    {{ order?.formattedStatus }}
                  </q-badge>
                </q-item-label>
                <q-item-label caption>
                  {{ order?.storefront?.name }}
                </q-item-label>
              </q-item-section>
              <q-item-section avatar top>
                <q-item-label>
                  {{ formatDateRelative(order?.createdAt) }}
                </q-item-label>
                <q-item-label>
                  {{ parseFiatCurrency(order?.total, order?.currency?.symbol) }}
                </q-item-label>
              </q-item-section>
            </q-item>
          </q-list>
        </div>
      </div>
    </div>
  </q-pull-to-refresh>
</template>
<script setup>
import { backend } from 'src/marketplace/backend'
import { Storefront, Checkout, Order } from 'src/marketplace/objects'
import { formatDateRelative, getISOWithTimezone, round, roundRating } from 'src/marketplace/utils'
import { parseFiatCurrency } from 'src/utils/denomination-utils'
import { getDarkModeClass } from 'src/utils/theme-darkmode-utils'
import { bus } from 'src/wallet/event-bus'
import { useQuasar } from 'quasar'
import { useStore } from 'vuex'
import { computed, ref, onMounted, watch, nextTick, onActivated, onUnmounted } from 'vue'
import HeaderNav from 'src/components/header-nav.vue'
import SessionLocationWidget from 'src/components/marketplace/SessionLocationWidget.vue'
import MarketplaceHeaderMenu from 'src/components/marketplace/MarketplaceHeaderMenu.vue'
import MarketplaceSearch from 'src/components/marketplace/MarketplaceSearch.vue'


const $q = useQuasar()
const $store = useStore()
const darkMode = computed(() => $store.getters['darkmode/getStatus'])

const initialized = ref(false)


// add delay to get loadAppPromise from MarketplaceLayout to initialize
onMounted(() => setTimeout(() => refreshPage(), 100))
onActivated(() => {
  if (!initialized.value) return
})

const loadAppPromise = ref()
async function onLoadAppInit(_loadAppPromise) {
  loadAppPromise.value = _loadAppPromise
  try {
    await loadAppPromise.value
  } finally {
    loadAppPromise.value = undefined
  }
}
onMounted(() => bus.on('marketplace-init-promise', onLoadAppInit))
onUnmounted(() => bus.off('marketplace-init-promise', onLoadAppInit))


onMounted(() => bus.on('marketplace-manual-select-location', manualSelectLocation))
onUnmounted(() => bus.off('marketplace-manual-select-location', manualSelectLocation))

// Infinite scroll setup
let storefrontObserver = null
let scrollListenerCleanup = null
const storefrontsContainer = ref(null)

function onScroll(event) {
  if (fetchingStorefronts.value || fetchingMoreStorefronts.value) return
  
  const hasMore = storefronts.value.length < storefrontsPagination.value.count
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
    fetchStorefronts({ offset: storefrontsPagination.value.offset })
  }
}

function setupInfiniteScroll() {
  // Clean up existing observer and listeners
  if (storefrontObserver) {
    storefrontObserver.disconnect()
  }
  if (scrollListenerCleanup) {
    scrollListenerCleanup()
    scrollListenerCleanup = null
  }
  
  nextTick(() => {
    if (!storefrontScrollSentinel.value) return
    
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
    
    storefrontObserver = new IntersectionObserver(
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
        
        if (entry.isIntersecting && !fetchingStorefronts.value && !fetchingMoreStorefronts.value) {
          // Check if there are more items to load
          const hasMore = storefronts.value.length < storefrontsPagination.value.count
          if (hasMore) {
            fetchStorefronts({ offset: storefrontsPagination.value.offset })
          }
        }
      },
      options
    )
    storefrontObserver.observe(storefrontScrollSentinel.value)
    
    // Add scroll listener as backup for Safari full screen mode
    const cleanupFns = []
    
    // Listen to window scroll
    window.addEventListener('scroll', onScroll, { passive: true })
    cleanupFns.push(() => window.removeEventListener('scroll', onScroll))
    
    // Listen to scroll container if found
    if (scrollRoot) {
      scrollRoot.addEventListener('scroll', onScroll, { passive: true })
      cleanupFns.push(() => scrollRoot.removeEventListener('scroll', onScroll))
    }
    
    scrollListenerCleanup = () => cleanupFns.forEach(fn => fn())
  })
}

onUnmounted(() => {
  if (storefrontObserver) {
    storefrontObserver.disconnect()
  }
  if (scrollListenerCleanup) {
    scrollListenerCleanup()
  }
})

// Check if sentinel is visible and load more if needed
function checkAndLoadMore() {
  // Wait a bit for DOM to update
  setTimeout(() => {
    if (!storefrontScrollSentinel.value) return
    if (fetchingStorefronts.value || fetchingMoreStorefronts.value) return
    
    const hasMore = storefronts.value.length < storefrontsPagination.value.count
    if (!hasMore) return
    
    const rect = storefrontScrollSentinel.value.getBoundingClientRect()
    const viewportHeight = window.innerHeight || document.documentElement.clientHeight
    
    // Check if sentinel is in viewport (with some margin for safety)
    const isVisible = rect.top < viewportHeight && rect.bottom >= 0
    
    // If sentinel is visible, load more items
    if (isVisible) {
      fetchStorefronts({ offset: storefrontsPagination.value.offset })
    }
  }, 100)
}
const sessionLocationWidget = ref()
function manualSelectLocation() {
  if (!sessionLocationWidget.value) return
  sessionLocationWidget.value.openLocationSelector = true
  nextTick(() => {
    sessionLocationWidget.value?.updateDeviceLocation?.()
  })
}


const customerCoordinates = computed(() => $store.getters['marketplace/customerCoordinates'])
watch(customerCoordinates, () => fetchStorefronts({ reset: true }))
const customerCoordinatesValid = computed(() => {
  return !Number.isNaN(customerCoordinates.value?.latitude) &&
         !Number.isNaN(customerCoordinates.value.longitude)
})

const fetchingStorefronts = ref(false)
const fetchingMoreStorefronts = ref(false)
const storefronts = ref([].map(Storefront.parse))
const storefrontsPagination = ref({ count: 0, limit: 0, offset: 0 })
const storefrontScrollSentinel = ref(null)
const shopDeliveryTypeFilter = computed({
  get() {
    return $store.getters['marketplace/shopListOpts']?.deliveryType
  },
  set(value) {
    $store.commit('marketplace/setShopListOpts', { deliveryType: value })
  },
})

function toggleDeliveryType(value) {
  shopDeliveryTypeFilter.value = shopDeliveryTypeFilter.value == value ? '' : value
}
const storefrontListOpts = computed(() => {
  const data = {
    radius: ($store.getters['marketplace/shopListOpts']?.radius || 30) * 1000,
    deliveryType: shopDeliveryTypeFilter.value,
  }
  return data
})
watch(storefrontListOpts, () => fetchStorefronts({ reset: true }), { deep: true })
function openStorefrontListOptsForm() {
  $q.dialog({
    title: 'Shops options',
    message: 'Find shops within the set distance',
    position: 'bottom',
    prompt: {
      clearable: true,
      outlined: true,
      dark: darkMode.value,
      model: storefrontListOpts.value?.radius / 1000,
      type: 'number',
      suffix: 'km',
      isValid: val => val > 0,
    },
    color: 'pt-primary1',
    class: `br-15 pt-card-2 text-bow ${getDarkModeClass(darkMode.value)}`
  })
  .onOk(data => $store.commit('marketplace/setShopListOpts', { radius: parseFloat(data) }))
}
async function fetchStorefronts(opts={ limit: 0, offset: 0, reset: false }) {
  // If resetting, clear the list
  if (opts.reset) {
    storefronts.value = []
    storefrontsPagination.value = { count: 0, limit: 0, offset: 0 }
  }
  
  const params = {
    limit: opts?.limit || 6,
    offset: opts?.offset !== undefined ? opts?.offset : storefrontsPagination.value.offset,
    delivery_types: shopDeliveryTypeFilter.value || undefined,
    distance: '',
    active: true,
    annotate_is_open_at: getISOWithTimezone(new Date()),
    ordering: 'in_prelaunch,-is_open',
  }
  if (customerCoordinatesValid.value) {
    params.distance = btoa(JSON.stringify({
      lat: customerCoordinates.value?.latitude,
      lon: customerCoordinates.value?.longitude,
      radius: storefrontListOpts.value?.radius,
    }))
    params.ordering = [params.ordering, 'distance'].join(',')
  } else {
    return
  }

  const isLoadingMore = params.offset > 0
  if (isLoadingMore) {
    fetchingMoreStorefronts.value = true
  } else {
    fetchingStorefronts.value = true
  }
  
  return backend.get(`connecta/storefronts/`, { params })
    .then(response => {
      if (!Array.isArray(response?.data?.results)) return Promise.reject({ response })
      const newStorefronts = response?.data?.results.map(storefrontData => {
        $store.commit('marketplace/cacheStorefront', storefrontData)
        return Storefront.parse(storefrontData)
      })
      
      // Append to existing list if loading more, otherwise replace
      if (isLoadingMore) {
        storefronts.value = [...storefronts.value, ...newStorefronts]
      } else {
        storefronts.value = newStorefronts
      }
      
      storefrontsPagination.value.count = response?.data?.count
      storefrontsPagination.value.limit = response?.data?.limit
      storefrontsPagination.value.offset = response?.data?.offset + response?.data?.results.length
      
      // Set up infinite scroll observer after initial data is loaded
      if (!isLoadingMore && response?.data?.results.length > 0) {
        setupInfiniteScroll()
      }
      
      return response
    })
    .finally(() => {
      fetchingStorefronts.value = false
      fetchingMoreStorefronts.value = false
    })
    .then((response) => {
      // After loading completes and loading states are cleared, check again if we need more
      if (response?.data?.results.length > 0) {
        checkAndLoadMore()
      }
    })
}


const fetchingOrders = ref(false)
const orders = ref([].map(Order.parse))
const ordersPagination = ref({ count: 0, limit: 0, offset: 0 })

async function fetchOrders(opts = { limit: 0, offset: 0 }) {
  // Currently fetches active orders (i.e. not completed or cancelled)
  const params = {
    ref: await $store.dispatch('marketplace/getCartRef'),
    limit: opts?.limit || 1,
    offset: opts?.offset || undefined,
    exclude_statuses: ['completed', 'cancelled'].join(','),
  }

  fetchingOrders.value = true
  return backend.get(`connecta/orders/`, { params })
    .then(response => {
      if(!Array.isArray(response?.data?.results)) return Promise.reject({ response })
      orders.value = response?.data?.results?.map(Order.parse)

      orders.value.forEach(order => {
        if (!order?.storefrontId) return
        order.storefront = $store.getters['marketplace/storefronts']
          .find(storefront => storefront?.id == order?.storefrontId)
        if (!order.storefront) order.fetchStorefront()
      })
      ordersPagination.value.count = response?.data?.count
      ordersPagination.value.limit = response?.data?.limit
      ordersPagination.value.offset = response?.data?.offset
      return response
    })
    .finally(() => {
      fetchingOrders.value = false
    })
}

async function refreshPage(done=() => {}) {
  try {
    await loadAppPromise.value
    if (initialized.value && !customerCoordinatesValid.value) await manualSelectLocation()
    await Promise.all([
      fetchStorefronts({ reset: true }),
      fetchOrders(),
    ])
  } finally {
    $store.commit('marketplace/setActiveStorefrontId', null)
    initialized.value = true
    done()
  }
}
</script>
<style scoped lang="scss">
@import '../../../css/shared.scss'; // Using this should get you the variables

table.orders-table {
  border-spacing: map-get($space-xs, "x") map-get($space-sm, "y");
}
table.orders-table td {
  vertical-align: top;
}

.sticky-below-header {
  position: sticky;
  top: 70px;
  z-index: 10 !important;
}

.closed-shop-image {
  opacity: 0.5;
}
.sticky-below-header.sticky-below-header--ios {
  top: 110px;
}

.orders--sticky-bottom {
  position: sticky;
  bottom: max(0.75vh, 4px);
  left: 0;
  right: 0;
  z-index: 100;
  width: 100%;
  padding-top: 16px;
  border-top: 2px solid rgba(255, 255, 255, 0.1);
  box-shadow: 0 -4px 20px rgba(0, 0, 0, 0.2);
  border-radius: 4px;
  transition: all 0.15s ease-out;

  #app-container.dark & {
    border-top-color: rgba(255, 255, 255, 0.15);
  }
  #app-container.light & {
    border-top-color: rgba(0, 0, 0, 0.1);
  }
}

#app-container.dark {
  .orders--fixed-bottom {
    background-color: $brand_dark;
  }
}
#app-container.light {
  .orders--fixed-bottom {
    background-color: $brand_light;
  }
}

/* Only animate the location/search wrapper card, not every storefront/skeleton card. */
.pt-location-search-card {
  transition: opacity 0.3s cubic-bezier(0.4, 0, 0.2, 1),
    transform 0.3s cubic-bezier(0.4, 0, 0.2, 1);
  animation: slideInUp 0.4s ease-out;
}

.mp-surface-card {
  box-shadow: 0 6px 22px rgba(15, 23, 42, 0.06);
}
.mp-search-wrap :deep(.q-field--outlined .q-field__control) {
  border-radius: 14px;
  background: rgba(255, 255, 255, 0.65);
}
#app-container.dark .mp-search-wrap :deep(.q-field--outlined .q-field__control) {
  background: rgba(255, 255, 255, 0.04);
}
.mp-section-head {
  padding-bottom: 2px;
}
.mp-icon-btn {
  color: rgba(0, 0, 0, 0.55);
  background: rgba(0, 0, 0, 0.03);
}
#app-container.dark .mp-icon-btn {
  color: rgba(255, 255, 255, 0.75);
  background: rgba(255, 255, 255, 0.06);
}
.mp-filters {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-start;
  gap: 8px;
}
.mp-filter-btn {
  flex: 0 0 auto;
  border-radius: 999px;
  padding: 0 16px;
  color: rgba(0, 0, 0, 0.65);
  background: rgba(0, 0, 0, 0.04);
  border: 1px solid rgba(0, 0, 0, 0.05);
  font-weight: 500;
  min-height: 34px;
  transition: all 0.2s ease;
}
#app-container.dark .mp-filter-btn {
  color: rgba(255, 255, 255, 0.8);
  background: rgba(255, 255, 255, 0.05);
  border-color: rgba(255, 255, 255, 0.07);
}
.mp-filter-btn--active {
  color: #fff !important;
  background: var(--q-primary, #3b7bf6) !important;
  border-color: transparent !important;
  box-shadow: 0 6px 16px rgba(59, 123, 246, 0.28);
}
.mp-shop-card {
  overflow: hidden;
  border-radius: 16px !important;
  transition: transform 0.22s ease, box-shadow 0.22s ease;
  cursor: pointer;
}
.mp-shop-card:hover {
  transform: translateY(-3px);
  box-shadow: 0 14px 30px rgba(15, 23, 42, 0.14);
}
.mp-shop-media {
  position: relative;
  overflow: hidden;
}
.mp-shop-img {
  border-radius: 0;
}
.mp-shop-img--placeholder {
  aspect-ratio: 2.2;
  display: flex;
  align-items: center;
  justify-content: center;
  color: rgba(59, 123, 246, 0.55);
  background: linear-gradient(135deg, rgba(59, 123, 246, 0.14), rgba(59, 123, 246, 0.04));
}
#app-container.dark .mp-shop-img--placeholder {
  color: rgba(255, 255, 255, 0.42);
  background: linear-gradient(135deg, rgba(255, 255, 255, 0.07), rgba(255, 255, 255, 0.02));
}
.mp-shop-img :deep(.q-img__image) {
  transition: transform 0.35s ease;
}
.mp-shop-card:hover .mp-shop-img :deep(.q-img__image) {
  transform: scale(1.04);
}
.mp-shop-badges {
  position: absolute;
  top: 8px;
  left: 8px;
  display: flex;
  gap: 4px;
  z-index: 1;
}
.mp-shop-body {
  padding: 12px 14px 14px;
}
.mp-shop-title-row {
  display: flex;
  align-items: flex-start;
  gap: 8px;
}
.mp-shop-name {
  flex: 1;
  min-width: 0;
  font-size: 15px;
  font-weight: 600;
  line-height: 1.3;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.mp-shop-rating {
  flex: none;
  display: inline-flex;
  align-items: center;
  gap: 2px;
  font-size: 12px;
  font-weight: 600;
  color: #b07500;
  cursor: pointer;
}
.mp-shop-rating .q-icon {
  color: #f5b301;
}
.mp-shop-rating-count {
  font-weight: 400;
  opacity: 0.6;
}
#app-container.dark .mp-shop-rating {
  color: #f5c451;
}
.mp-shop-meta {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 6px;
  font-size: 12px;
  line-height: 1.3;
  opacity: 0.68;
  min-width: 0;
}
.mp-shop-status {
  flex: none;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-weight: 600;
  opacity: 1;
}
.mp-shop-status::before {
  content: '';
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: currentColor;
}
.mp-shop-status.is-open {
  color: #1d9e57;
}
.mp-shop-status.is-closed {
  color: #9aa4ad;
}
.mp-shop-status.is-soon {
  color: var(--q-primary, #3b7bf6);
}
#app-container.dark .mp-shop-status.is-open {
  color: #4ade80;
}
#app-container.dark .mp-shop-status.is-closed {
  color: #8b96a3;
}
.mp-distance {
  flex: none;
  margin-left: auto;
  font-size: 11px;
  font-weight: 500;
  opacity: 0.8;
}
/* ==================== ANIMATIONS ==================== */
  @keyframes slideInUp {
    from {
      opacity: 0;
      transform: translateY(20px);
    }
    to {
      opacity: 1;
      transform: translateY(0);
    }
  }
</style>
