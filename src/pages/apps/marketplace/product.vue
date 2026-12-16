<template>
  <q-pull-to-refresh
    :id="dialogMode ? undefined : 'app-container'"
    class="marketplace-container"
    :class="[getDarkModeClass(darkMode), { 'mp-product-dialog-shell': dialogMode }]"
    @refresh="refreshPage"
  >
    <HeaderNav v-if="!dialogMode" :title="$t('Marketplace')" class="header-nav" />
    <q-btn
      v-else
      round
      unelevated
      icon="close"
      class="mp-dialog-close"
      aria-label="Close"
      @click="$emit('close')"
    />
    <div class="q-pa-sm q-pt-md mp-product-page" :class="{'text-black': !darkMode }">
      <div class="mp-product-head q-px-sm">
        <div class="mp-product-name">{{ product?.name }}</div>
        <span v-if="available == false" class="mp-pill mp-pill--muted">{{ $t('Unavailable') }}</span>
        <q-space/>
        <div
          v-if="product?.reviewSummary?.count"
          class="mp-review-summary"
          @click="() => openReviewsDialog = true"
        >
          <q-rating
            readonly
            max="5"
            :model-value="product?.reviewSummary?.averageRating * (5 / 100)"
            size="1.1em"
            color="brandblue"
            class="no-wrap"
            icon-half="star_half"
          />
          <div class="mp-review-meta">
            <span class="mp-review-score">{{ roundRating(product?.reviewSummary?.averageRating) }}</span>
            <span class="mp-review-count">({{ product?.reviewSummary?.count }})</span>
          </div>
        </div>
        <q-btn
          v-else-if="product?.id && canReview"
          flat
          no-caps
          label="Rate product"
          color="brandblue"
          padding="xs sm"
          class="mp-link-btn"
          @click="() => rateProduct()"
        />
        <ReviewsListDialog ref="reviewsListDialog" v-model="openReviewsDialog" :product-id="productId">
          <template v-slot:bottom>
            <q-btn
              v-if="!productReview?.id && canReview"
              no-caps label="Rate product"
              color="brandblue"
              padding="xs sm"
              class="full-width"
              @click="() => rateProduct()"
            />
            <div v-else class="q-pa-sm q-mt-sm shadow-1" :class="getDarkModeClass(darkMode, 'pt-card-3')">
              <q-btn
                flat icon="edit"
                padding="xs"
                class="float-right"
                @click="() => rateProduct()"
              />
              <div>Your review</div>
              <q-rating
                readonly
                max="5"
                :model-value="productReview?.rating * (5 / 100)"
                color="brandblue"
                icon-half="star_half"
              />
              <div v-if="productReview?.imagesUrls?.length" class="text-caption text-grey top bottom">
                {{ productReview?.imagesUrls?.length }} {{ productReview?.imagesUrls?.length === 1 ? 'image' : 'images' }}
              </div>
              <div class="text-grey text-caption ellipsis">
                {{ productReview?.text }}
              </div>
            </div>
          </template>
        </ReviewsListDialog>
      </div>
      <q-btn
        v-if="collectionId && collection?.id == collectionId"
        class="mp-collection-link q-ml-sm q-mb-sm"
        no-caps flat padding="none"
        :to="{ name: 'app-marketplace-collection', params: { collectionId: collection?.id } }"
      >
        <q-icon name="folder_open" size="14px" class="q-mr-xs" />
        {{ collection?.name }}
      </q-btn>

      <div class="row items-center justify-center">
        <q-spinner v-if="!initialized && fetchingProduct" size="4em" color="primary"/>
      </div>
      <div class="row items-start mp-layout">
        <div class="col-12 col-sm-7 q-pa-xs">
          <div class="mp-gallery">
            <q-img
              v-if="selectedVariant?.imageUrl || product?.displayImageUrl"
              :src="selectedVariant?.imageUrl || product?.displayImageUrl"
              ratio="1"
              class="mp-gallery-img"
              @click="() => openImage(
                selectedVariant?.imageUrl || product?.displayImageUrl,
                selectedVariant?.imageUrl ? selectedVariant?.name : product?.name,
              )"
            >
              <template v-slot:loading>
                <q-skeleton height="100%" width="100%" square />
              </template>
            </q-img>
            <div v-else class="mp-gallery-placeholder">
              <q-icon name="image" size="40px" />
            </div>
            <div
              v-if="selectedVariant?.imageUrl || product?.displayImageUrl"
              class="mp-gallery-hint"
            >
              <q-icon name="zoom_out_map" size="15px" />
            </div>
          </div>
        </div>
        <div class="col-12 col-sm-5 q-pa-xs">
          <div class="mp-detail-card">
            <div class="mp-price-row">
              <div class="mp-price-big">
                {{ selectedVariant?.markupPrice }}
                <span class="mp-price-currency">{{ currency }}</span>
              </div>
              <span
                v-if="requireStocks"
                class="mp-stock-pill"
                :class="selectedVariant?.availableStocks ? 'mp-stock-pill--ok' : 'mp-stock-pill--low'"
              >
                {{ selectedVariant?.availableStocks ? `In stock: ${selectedVariant?.availableStocks}` : 'No stocks' }}
              </span>
            </div>
            <div v-if="product?.description" class="mp-desc">
              {{ product?.description }}
            </div>

            <template v-if="product?.hasVariants">
              <div class="mp-label">Variants</div>
              <div class="mp-variants">
                <button
                  v-for="(variant, index) in product?.variants" :key="variant?.id"
                  type="button"
                  class="mp-variant"
                  :class="{ 'mp-variant--active': variant === selectedVariant }"
                  @click="selectedVariantIndex = index"
                >
                  <span class="mp-variant-name">{{ variant?.name }}</span>
                  <span class="mp-variant-price">{{ variant?.markupPrice }} {{ currency }}</span>
                  <q-icon
                    v-if="variant === selectedVariant"
                    name="check_circle"
                    size="16px"
                    class="mp-variant-check"
                  />
                </button>
              </div>
            </template>

            <div v-if="product?.cartOptions?.length" class="mp-subcard">
              <div class="mp-label">Options</div>
              <JSONFormPreview
                v-model="cartOptionsFormData"
                v-model:formDataErrors="cartOptionsFormErrors"
                :schemaData="product?.cartOptions"
              />
            </div>

            <div v-if="product?.addons?.length" class="mp-subcard">
              <div class="mp-label">Addons</div>
              <AddonsForm
                ref="addonsForm"
                :disable="!available || !activeStorefrontIsActive || cartOptionsHasErrors || savingActiveCart"
                :addons="product?.addons"
                :currency="currency"
                v-model="addonsFormData"
                :debounce="750"
              />
            </div>

            <div v-if="!cartItemHasStocks && requireStocks" class="mp-stock-error">
              <q-icon name="error_outline" size="14px" />
              Not enough stocks
            </div>

            <div v-if="!dialogMode && selectedVariant?.id" class="mp-action">
              <q-input
                v-if="cartItem"
                :disable="disableAddToCart"
                label="Quantity"
                dense outlined
                :dark="darkMode"
                type="number"
                v-model.number="cartItemQuantity"
                class="mp-qty"
                @update:model-value="() => saveActiveCartDebounced()"
              >
                <template v-slot:prepend>
                  <q-btn
                    :disable="disableAddToCart"
                    flat
                    round
                    padding="xs"
                    icon="remove"
                    @click="() => {
                      cartItemQuantity--;
                      saveActiveCartDebounced();
                    }"
                  />
                </template>
                <template v-slot:append>
                  <q-btn
                    :disable="disableAddToCart"
                    flat
                    round
                    padding="xs"
                    icon="add"
                    @click="() => {
                      cartItemQuantity++;
                      saveActiveCartDebounced();
                    }"
                  />
                </template>
              </q-input>
              <q-btn
                v-else
                :disable="disableAddToCart"
                no-caps
                icon="shopping_bag"
                :label="$t('AddToCart', {}, 'Add to cart')"
                class="mp-cta"
                @click="addSelectedVariantToCart()"
              />
            </div>
          </div>
        </div>
      </div>
    </div>

    <div v-if="dialogMode && selectedVariant?.id" class="mp-dialog-footer">
      <div class="mp-dialog-footer-inner">
        <div class="mp-dialog-qty">
          <q-btn
            flat round dense
            icon="remove"
            :disable="disableAddToCart || !cartItem || cartItemQuantity <= 0"
            aria-label="Decrease quantity"
            @click="stepCartItem(-1)"
          />
          <span class="mp-dialog-qty-value">{{ cartItemQuantity || 0 }}</span>
          <q-btn
            flat round dense
            icon="add"
            :disable="disableAddToCart"
            aria-label="Increase quantity"
            @click="stepCartItem(1)"
          />
        </div>
        <q-btn
          no-caps
          class="mp-dialog-add"
          :disable="disableAddToCart || hasCartItem"
          :label="hasCartItem ? 'In cart' : $t('AddToCart', {}, 'Add to cart')"
          @click="addFromFooter"
        />
      </div>
    </div>
  </q-pull-to-refresh>
</template>
<script setup>
import { Cart, Collection, Product, Review } from 'src/marketplace/objects'
import { backend, getCachedBackend } from 'src/marketplace/backend'
import { roundRating } from 'src/marketplace/utils'
import { debounce, useQuasar } from 'quasar'
import { useStore } from 'vuex'
import { ref, computed, watch, onMounted, onActivated } from 'vue'
import { getDarkModeClass } from 'src/utils/theme-darkmode-utils'
import HeaderNav from 'src/components/header-nav.vue'
import ImageViewerDialog from 'src/components/marketplace/ImageViewerDialog.vue'
import JSONFormPreview from 'src/components/marketplace/JSONFormPreview.vue'
import ReviewFormDialog from 'src/components/marketplace/reviews/ReviewFormDialog.vue'
import ReviewsListDialog from 'src/components/marketplace/reviews/ReviewsListDialog.vue'
import AddonsForm from 'src/components/marketplace/product/AddonsForm.vue'
import { onUnmounted } from 'vue'
import { onDeactivated } from 'vue'


const cachedBackend = getCachedBackend({ ttl: 30 * 1000 })

const props = defineProps({
  collectionId: [Number, String],
  productId: [Number, String],
  variantId: [Number, String],
  dialogMode: { type: Boolean, default: false },
})
defineEmits(['close'])

const $q = useQuasar()
const $store = useStore()
const darkMode = computed(() => $store.getters['darkmode/getStatus'])

const initialized = ref(false)
function resetPage() {
  product.value.raw = null
  delete product.value.addons
  delete product.value.cartOptions
  collection.value.raw = null
  initialized.value = false
  productReview.value = null
  cartOptionsFormData.value = {}
  addonsFormData.value = []
  if (reviewsListDialog.value?.reviews) reviewsListDialog.value.reviews = []
}

onMounted(() => refreshPage())
watch(() => [props.productId], () => {
  resetPage()
  refreshPage()
})
watch(() => [props.variantId], () => selectVariantFromProps())

const customer = computed(() => $store.getters['marketplace/customer'])

const activeStorefront = computed(() => $store.getters['marketplace/activeStorefront'])
const activeStorefrontIsActive = computed(() => activeStorefront.value?.active)

const collection = ref(Collection.parse())
const fetchingCollection = ref(false)
function fetchCollection() {
  if (!props?.collectionId) {
    collection.value = Collection.parse()
    return Promise.resolve()
  }

  fetchingCollection.value = true
  return cachedBackend.get(`connecta/collections/${props?.collectionId}/`)
    .then(response => {
      collection.value = Collection.parse(response?.data)
      return response
    })
    .finally(() => {
      fetchingCollection.value = false
    })
}

const product = ref(Product.parse())
const fetchingProduct = ref(false)
function fetchProduct() {
  fetchingProduct.value = true
  return cachedBackend.get(`products/${props?.productId}/`)
    .then(response => {
      product.value = Product.parse(response?.data)
      if (product.value.storefrontId) {
        $store.commit('marketplace/setActiveStorefrontId', product.value.storefrontId)
      }
      if (!initialized.value) selectVariantFromProps()
      fetchProductStorefront()
      return response
    })
    .finally(() => {
      fetchingProduct.value = false
    })
}

const productStorefront = computed(() => {
  return $store.getters['marketplace/getStorefront']?.(product.value?.storefrontId)
})
function fetchProductStorefront() {
  const id = product.value?.storefrontId
  if (!id) return Promise.resolve()
  if (productStorefront.value?.currency?.code) return Promise.resolve()
  return backend.get(`connecta/storefronts/${id}/`)
    .then(response => $store.commit('marketplace/cacheStorefront', response?.data))
}

const available = computed(() => {
  const value = product.value.availableAtStorefront(activeStorefront.value?.id)
  if (typeof value == 'boolean') return value
  return true
})
const requireStocks = computed(() => {
  const value = product.value.requireStocksAtStorefront(activeStorefront.value?.id)
  if (typeof value == 'boolean') return value
  return false
})
watch(() => [activeStorefront.value?.id], () => product.value.fetchStorefrontProduct(activeStorefront.value?.id))


const currency = computed(() => {
  return $store.getters['marketplace/getStorefrontCurrency']?.(product.value?.storefrontId)
})

const selectedVariantIndex = ref(0)
const selectedVariant = computed(() => {
  if (!product.value.hasVariants) return product.value?.variants?.[0]
  return product.value?.variants?.[selectedVariantIndex.value]
})
function selectVariantFromProps() {
  const index = product.value.variants.findIndex(variant => variant?.id == props.variantId)
  selectedVariantIndex.value = Math.max(index, 0)
}

const selectedVariantHasStocks = computed(() => {
  if (!selectedVariant.value) return false
  if (!requireStocks.value) return true
  return selectedVariant.value.availableStocks > 0
})

const activeStorefrontCart = computed(() => $store.getters['marketplace/activeStorefrontCart'])
const cartItem = computed(() => {
  return activeStorefrontCart.value?.items?.find(item => item?.variant?.id == selectedVariant.value?.id)
})

const cartItemQuantity = ref(0)
watch(() => cartItem.value?.quantity, () => cartItemQuantity.value = cartItem.value?.quantity || 0)
watch(cartItemQuantity, () => {
  if (!cartItem.value) return
  cartItem.value.quantity = cartItemQuantity.value
})
const hasCartItem = computed(() => Boolean(cartItem.value) && cartItemQuantity.value > 0)

const cartItemHasStocks = computed(() => {
  if (!requireStocks.value) return true
  if (!cartItem.value?.quantity) return true
  return cartItem.value?.quantity <= selectedVariant.value?.availableStocks
})

const savingActiveCart = ref(false)
async function saveActiveCart(cart = activeStorefrontCart.value) {
  if (cartOptionsHasErrors.value) return
  try {
    savingActiveCart.value = true
    await $store.dispatch('marketplace/saveCart', cart)
  } finally {
    savingActiveCart.value = false
  }
}

const saveActiveCartDebounced = debounce((cart) => saveActiveCart(cart), 750)

const disableAddToCart = computed(() => {
  return !available.value ||
        !selectedVariantHasStocks.value ||
        !activeStorefrontIsActive.value ||
        cartOptionsHasErrors.value ||
        savingActiveCart.value ||
        addonsFormError.value?.length > 0
})
function stepCartItem(delta) {
  const cart = activeStorefrontCart.value
  const item = cart?.items?.find(item => item?.variant?.id == selectedVariant.value?.id)
  if (!item) {
    if (delta > 0) addSelectedVariantToCart()
    return
  }
  const nextQuantity = Math.max(0, (cartItemQuantity.value || 0) + delta)
  cartItemQuantity.value = nextQuantity
  item.quantity = nextQuantity
  if (nextQuantity === 0) {
    const index = cart.items.indexOf(item)
    if (index >= 0) cart.items.splice(index, 1)
  }
  saveActiveCartDebounced(cart)
}
function addFromFooter() {
  const cart = activeStorefrontCart.value
  const item = cart?.items?.find(item => item?.variant?.id == selectedVariant.value?.id)
  if (item) {
    saveActiveCartDebounced.cancel()
    item.quantity = 1
    cartItemQuantity.value = 1
    saveActiveCart(cart)
    return
  }
  addSelectedVariantToCart()
}

async function addSelectedVariantToCart() {
  saveActiveCartDebounced.cancel()
  addonsForm.value?.validate?.()
  if (addonsFormError.value?.length > 0) return
  if (cartOptionsHasErrors.value) return
  const cart = activeStorefrontCart.value?.id ? activeStorefrontCart.value : Cart.parse({
    storefront_id: product.value?.storefrontId,
    customer: {
      ref: await $store.dispatch('marketplace/getCartRef'),
    },
    items: [],
  })
  if (!cart.items.some(item => item?.variant?.id === selectedVariant.value.id)) {
    cart.items.push({
      variant: selectedVariant.value, quantity: 1,
      properties: {
        schema: product.value?.cartOptions,
        data: cartOptionsFormData.value,
      },
      addons: addonsFormData.value.map(addonData => {
        return {
          addonOptionId: addonData.addonOptionId,
          inputValue: addonData.inputValue,
        }
      })
    })
    cartItemQuantity.value = 1
  }
  $store.dispatch('marketplace/saveCart', cart)
}

function serializeCartOptionsData(data) {
  try {
    if (Object.keys(data).length === 0) return
    return JSON.stringify(data)
  } catch {
    // console.error(error)
    return
  }
}
watch(() => [product.value?.cartOptions], () => resetCartOptionsFormData(), { deep: true })
watch(cartItem, () => resetCartOptionsFormData())
const cartOptionsFormData = ref(cartItem.value?.properties?.data || {})
watch(cartOptionsFormData, () => {
  if (!cartItem.value) return
  const serializedCartOptions = serializeCartOptionsData(cartItem.value.properties?.data)
  const serializedFormCartOptions = serializeCartOptionsData(cartOptionsFormData.value)
  if (serializedCartOptions === serializedFormCartOptions) return
  if (cartOptionsHasErrors.value) return

  cartItem.value.properties = {
    schema: product.value?.cartOptions,
    data: cartOptionsFormData.value,
  }

  console.log('saving')
  saveActiveCart()
}, { flush: 'post' })
function resetCartOptionsFormData() {
  if (!cartItem.value) return
  cartOptionsFormData.value = cartItem.value?.properties?.data || {}
}

const cartOptionsFormErrors = ref([])
const cartOptionsHasErrors = computed(() => Boolean(cartOptionsFormErrors.value?.length))
watch(() => [product.value?.cartOptions], () => cartOptionsFormErrors.value=[], { deep: true })


const addonsForm = ref()
const addonsFormError = computed(() => {
  if (!addonsForm.value) return []
  if (Array.isArray(addonsForm.value?.errors)) return addonsForm.value.errors
  return []
})
const addonsFormData = ref([].map(() => {
  return { addonOptionId: 0, inputValue: '' }
}))
watch(selectedVariant, () => {
  addonsForm.value?.resetValidation()
  if (cartItem.value) {
    resetCartOptionsFormData()
    syncAddonsFormData()
    return
  }
  cartOptionsFormData.value = {}
  addonsFormData.value = []
})
watch(() => [product.value?.addons, cartItem.value?.addons], () => syncAddonsFormData())
watch(addonsFormData, () => {
  if (!cartItem.value) return
  if (addonsFormError.value?.length > 0) return

  const normalize = data => {
    return data?.
      map(lineItemAddon => {
        return { addonOptionId: lineItemAddon?.addonOptionId, inputValue: lineItemAddon?.inputValue }
      })
      .sort((obj1, obj2) => obj1.addonOptionId - obj2.addonOptionId)
  }

  const normalizedCartItemData = normalize(cartItem.value?.addons)
  const normalizedFormData = normalize(addonsFormData.value)
  console.log({normalizedCartItemData, normalizedFormData})
  if (JSON.stringify(normalizedCartItemData) == JSON.stringify(normalizedFormData)) return

  cartItem.value.addons = normalizedFormData
  saveActiveCart()
}, { immediate: true })

function syncAddonsFormData() {
  if (!cartItem.value) return
  if (!Array.isArray(cartItem.value?.addons)) {
    addonsFormData.value = []
    return
  }

  addonsFormData.value = cartItem.value.addons.map(addon => {
    return {
      addonOptionId: addon?.addonOptionId,
      inputValue: addon?.inputValue,
    }
  }).filter(addon => addon.addonOptionId)
}


function openImage(img, title) {
  if (!img) return
  $q.dialog({
    component: ImageViewerDialog,
    componentProps: {
      image: img,
      title: title,
    }
  })  
}

const reviewsListDialog = ref()
const openReviewsDialog = ref(false)

watch(() => [props?.productId, customer.value?.id], () => fetchReview())
const productReview = ref([].map(Review.parse)[0])
const canReview = ref(false)
function fetchReview() {
  return cachedBackend.get(`reviews/product/${props?.productId}/customer/${customer.value?.id}/`).then(response => {
    const review = response?.data?.review
      ? Review.parse(response?.data?.review)
      : undefined
    productReview.value = review

    canReview.value = response?.data?.can_review
    return response
  })
}

async function rateProduct() {
  $q.dialog({
    component: ReviewFormDialog,
    componentProps: {
      productId: props.productId,
      review: productReview.value?.id ? productReview.value : undefined,
    }
  }).onOk(newProductReview => {
    if (newProductReview?.id) {
      $q.dialog({
        title: 'Review Submitted',
        message: 'Thank you for your response!',
        color: 'brandblue',
        class: `br-15 pt-card text-bow ${getDarkModeClass(darkMode.value)}`
      })
    }
    productReview.value = newProductReview
    fetchProduct()
    const index = reviewsListDialog.value?.reviews?.findIndex(review => review?.id === newProductReview?.id)
    if (index >= 0) reviewsListDialog.value.reviews[index] = newProductReview
    else reviewsListDialog.value?.fetchReviews?.()
  })
}

const stockUpdateInterval = ref()
function startStockAutoUpdate() {
  clearInterval(stockUpdateInterval.value)
  stockUpdateInterval.value = setInterval(() => {
    if (!requireStocks.value) return
    product.value?.updateVariantStocks?.()
  }, 30 * 1000)
}
function stopStockAutoUpdate() {
  clearInterval(stockUpdateInterval.value)
}

onMounted(() => startStockAutoUpdate())
onUnmounted(() => stopStockAutoUpdate())
onActivated(() => {
  startStockAutoUpdate()
  if (product.value?.storefrontId) {
    $store.commit('marketplace/setActiveStorefrontId', product.value.storefrontId)
  }
})
onDeactivated(() => stopStockAutoUpdate())

async function refreshPage(done=() => {}) {
  try {
    const results = await Promise.allSettled([
      fetchProduct(),
      fetchCollection(),
      fetchReview(),
      reviewsListDialog.value?.fetchReviews?.(),
    ])
    results.filter(result => result.status === 'rejected')
      .forEach(result => console.error('Product page refresh failed:', result.reason?.config?.url || result.reason?.message || result.reason))
    selectedVariantIndex.value = 0
  } finally {
    if (product.value?.storefrontId) {
      $store.commit('marketplace/setActiveStorefrontId', product.value.storefrontId)
    }
    initialized.value = true
    done()
  }
}
</script>
<style scoped>
.mp-product-dialog-shell {
  height: 100vh;
  overflow-y: auto;
  background: #fff;
}
.mp-product-dialog-shell.dark {
  background: #181818;
}
.mp-product-dialog-shell .mp-product-page {
  padding-top: calc(env(safe-area-inset-top, 0px) + 56px);
  padding-bottom: calc(84px + env(safe-area-inset-bottom, 0px));
}
.mp-dialog-close {
  position: fixed;
  top: calc(env(safe-area-inset-top, 0px) + 12px);
  right: 12px;
  z-index: 1200;
  background: #fff !important;
  color: #111 !important;
  box-shadow: 0 2px 10px rgba(0, 0, 0, 0.2);
}
.mp-dialog-footer {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 1100;
  padding: 10px 12px calc(10px + env(safe-area-inset-bottom, 0px));
  background: #fff;
  border-top: 1px solid rgba(0, 0, 0, 0.08);
}
.mp-dialog-footer-inner {
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  max-width: 1040px;
  margin: 0 auto;
}
.mp-product-dialog-shell.dark .mp-dialog-footer {
  background: #181818;
  border-top-color: rgba(255, 255, 255, 0.1);
}
.mp-product-dialog-shell.light .mp-dialog-footer {
  color: #1a1a1a;
}
.mp-dialog-qty {
  display: flex;
  align-items: center;
  gap: 2px;
  padding: 2px 4px;
  border: 1px solid rgba(0, 0, 0, 0.15);
  border-radius: 999px;
}
.mp-product-dialog-shell.dark .mp-dialog-qty {
  border-color: rgba(255, 255, 255, 0.2);
}
.mp-dialog-qty-value {
  min-width: 22px;
  text-align: center;
  font-size: 15px;
  font-weight: 600;
}
.mp-dialog-add {
  flex: 1;
  height: 48px;
  border-radius: 12px;
  background: var(--q-primary, #3b7bf6) !important;
  color: #fff !important;
  font-weight: 600;
}
.mp-dialog-add.q-btn--disabled {
  opacity: 0.55;
}
.mp-product-page {
  width: 100%;
  max-width: 1040px;
  margin: 0 auto;
}
.mp-product-head {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.mp-product-name {
  font-size: 22px;
  font-weight: 600;
  line-height: 1.25;
  letter-spacing: -0.01em;
  flex: 1;
  min-width: 0;
}
.mp-review-summary {
  display: flex;
  align-items: center;
  gap: 6px;
  cursor: pointer;
  padding: 4px 8px;
  border-radius: 10px;
  background: rgba(0, 0, 0, 0.03);
}
.dark .mp-review-summary {
  background: rgba(255, 255, 255, 0.06);
}
.mp-review-meta {
  font-size: 11px;
  display: flex;
  align-items: center;
  gap: 3px;
}
.mp-review-score {
  font-weight: 600;
}
.mp-review-count {
  opacity: 0.55;
}
.mp-link-btn {
  font-size: 12px;
  font-weight: 600;
}
.mp-collection-link {
  font-size: 12px;
  font-weight: 500;
  color: var(--q-primary, #3b7bf6);
  text-transform: none;
}
.mp-gallery {
  position: relative;
  border-radius: 18px;
  overflow: hidden;
  box-shadow: 0 10px 28px rgba(15, 23, 42, 0.12);
}
.mp-gallery-img {
  border-radius: 18px;
  cursor: zoom-in;
}
.mp-gallery-img :deep(.q-img__image) {
  transition: transform 0.4s ease;
}
.mp-gallery:hover .mp-gallery-img :deep(.q-img__image) {
  transform: scale(1.03);
}
.mp-gallery-hint {
  position: absolute;
  right: 10px;
  bottom: 10px;
  width: 32px;
  height: 32px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #fff;
  background: rgba(10, 16, 26, 0.55);
  backdrop-filter: blur(6px);
  -webkit-backdrop-filter: blur(6px);
  pointer-events: none;
}
.mp-gallery-placeholder {
  aspect-ratio: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 18px;
  border: 1px dashed rgba(0, 0, 0, 0.12);
  color: rgba(0, 0, 0, 0.25);
  background: rgba(0, 0, 0, 0.02);
}
.dark .mp-gallery-placeholder {
  border-color: rgba(255, 255, 255, 0.14);
  color: rgba(255, 255, 255, 0.25);
  background: rgba(255, 255, 255, 0.03);
}
.mp-detail-card {
  border-radius: 18px;
  padding: 16px;
  background: rgba(0, 0, 0, 0.025);
  border: 1px solid rgba(0, 0, 0, 0.05);
}
.dark .mp-detail-card {
  background: rgba(255, 255, 255, 0.04);
  border-color: rgba(255, 255, 255, 0.07);
}
.mp-price-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}
.mp-price-big {
  font-size: 30px;
  font-weight: 700;
  line-height: 1;
  letter-spacing: -0.02em;
  color: var(--q-primary, #3b7bf6);
}
.mp-price-currency {
  font-size: 13px;
  font-weight: 600;
  letter-spacing: 0.01em;
  opacity: 0.65;
}
.mp-stock-pill {
  flex: none;
  padding: 4px 9px;
  border-radius: 999px;
  font-size: 10px;
  font-weight: 600;
}
.mp-stock-pill--ok {
  color: #0e7a4a;
  background: rgba(16, 185, 129, 0.14);
}
.mp-stock-pill--low {
  color: #b42318;
  background: rgba(239, 68, 68, 0.12);
}
.dark .mp-stock-pill--ok {
  color: #4ade80;
  background: rgba(74, 222, 128, 0.14);
}
.dark .mp-stock-pill--low {
  color: #f87171;
  background: rgba(248, 113, 113, 0.14);
}
.mp-desc {
  margin-top: 10px;
  font-size: 13px;
  line-height: 1.6;
  opacity: 0.72;
  white-space: pre-line;
}
.mp-label {
  margin: 18px 0 8px;
  font-size: 10px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.07em;
  opacity: 0.45;
}
.mp-variants {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.mp-variant {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 11px 12px;
  border-radius: 12px;
  border: 1px solid rgba(0, 0, 0, 0.08);
  background: transparent;
  color: inherit;
  font-family: inherit;
  font-size: 13px;
  text-align: left;
  cursor: pointer;
  transition: all 0.18s ease;
}
.dark .mp-variant {
  border-color: rgba(255, 255, 255, 0.1);
}
.mp-variant:hover {
  border-color: rgba(0, 0, 0, 0.18);
}
.mp-variant--active {
  border-color: var(--q-primary, #3b7bf6) !important;
  background: rgba(59, 123, 246, 0.08);
  box-shadow: 0 0 0 1px var(--q-primary, #3b7bf6) inset;
}
.mp-variant-name {
  flex: 1;
  font-weight: 500;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.mp-variant-price {
  font-weight: 600;
  font-size: 12px;
  opacity: 0.8;
  white-space: nowrap;
}
.mp-variant-check {
  color: var(--q-primary, #3b7bf6);
  flex: none;
}
.mp-subcard {
  border-top: 1px solid rgba(0, 0, 0, 0.06);
  margin-top: 14px;
}
.dark .mp-subcard {
  border-top-color: rgba(255, 255, 255, 0.08);
}
.mp-subcard .mp-label {
  margin-top: 14px;
}
.mp-stock-error {
  display: flex;
  align-items: center;
  gap: 5px;
  margin-top: 12px;
  font-size: 12px;
  font-weight: 500;
  color: #d92d20;
}
.mp-action {
  position: sticky;
  bottom: 8px;
  margin-top: 16px;
}
.mp-cta {
  width: 100%;
  height: 50px;
  border-radius: 14px;
  background: var(--q-primary, #3b7bf6) !important;
  color: #fff !important;
  font-size: 14px;
  font-weight: 600;
  letter-spacing: 0.01em;
  box-shadow: 0 10px 22px rgba(59, 123, 246, 0.3);
}
.mp-cta :deep(.q-icon) {
  font-size: 19px;
  margin-right: 6px;
}
.mp-qty :deep(.q-field__control) {
  border-radius: 14px;
  height: 50px;
  background: rgba(255, 255, 255, 0.7);
}
.dark .mp-qty :deep(.q-field__control) {
  background: rgba(255, 255, 255, 0.05);
}
.mp-subcard :deep(.control) {
  margin-bottom: 10px;
}
.mp-subcard :deep(.control > label) {
  display: block;
  margin-bottom: 4px;
  font-size: 12px;
  font-weight: 500;
  opacity: 0.75;
}
.mp-subcard :deep(input.input),
.mp-subcard :deep(select),
.mp-subcard :deep(textarea) {
  width: 100%;
  padding: 9px 10px;
  font-size: 13px;
  color: inherit;
  border: 1px solid rgba(0, 0, 0, 0.12);
  border-radius: 10px;
  background: rgba(255, 255, 255, 0.8);
  outline: none;
  transition: border-color 0.2s ease, box-shadow 0.2s ease;
}
.mp-subcard :deep(input.input:focus),
.mp-subcard :deep(select:focus),
.mp-subcard :deep(textarea:focus) {
  border-color: var(--q-primary, #3b7bf6);
  box-shadow: 0 0 0 3px rgba(59, 123, 246, 0.15);
}
.dark .mp-subcard :deep(input.input),
.dark .mp-subcard :deep(select),
.dark .mp-subcard :deep(textarea) {
  border-color: rgba(255, 255, 255, 0.14);
  background: rgba(255, 255, 255, 0.05);
}
.mp-subcard :deep(.validation) {
  margin-top: 4px;
  font-size: 11px;
  color: #e5484d;
}
</style>
