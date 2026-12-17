<template>
  <div class="full-width">
    <!-- Location Info - clickable to open map popup -->
    <GeolocateBtn silent-on-error silent-on-deny @geolocate="onGeolocated" @denied="onLocationDenied">
      <template #default="{ attemptGeolocate }">
        <div
          v-if="userLocation"
          class="row items-center q-mb-md q-px-sm cursor-pointer location-info disabled"
          :class="$q.dark.isActive ? 'text-grey-4' : 'text-grey-7'"
          @click="onSelectLocation"
        >
          <q-icon name="location_on" size="1.2rem" class="q-mr-xs" color="primary" />
          <span class="text-caption ellipsis">
            {{ fullUserLocation || $t('UsingCurrentLocation', {}, 'Using current location') }}
          </span>
          <q-icon name="edit" size="0.9rem" class="q-ml-xs" color="primary" />
          <q-tooltip>{{ $t('ClickToUpdateLocation', {}, 'Click to update your location') }}</q-tooltip>
        </div>
        <div
          v-else
          class="row items-center q-mb-md q-px-sm cursor-pointer location-info"
          :class="$q.dark.isActive ? 'text-grey-5' : 'text-grey'"
          @click="() => attemptGeolocate().catch(err => cardLogger.error(err.message || err)).then(() => openLocationMapDialog())"
        >
          <q-icon name="location_off" size="1.2rem" class="q-mr-xs" />
          <span class="text-caption">{{ $t('DetectingYourLocation', {}, 'Detecting your location... (click to set manually)') }}</span>
          <q-icon name="edit" size="0.9rem" class="q-ml-xs" />
          <q-tooltip>{{ $t('ClickToSetLocation', {}, 'Click to set your location') }}</q-tooltip>
        </div>
      </template>
    </GeolocateBtn>

    <!-- Search bar and Select Multiple Toggle -->
    <div class="row items-center q-mb-md q-gutter-x-sm">
      <div class="col">
        <q-input
          v-model="search"
          :placeholder="$t('SearchMerchants', {}, 'Search merchants...')"
          dense
          borderless
          input-class="search-input-field"
          :dark="$q.dark.isActive"
          clearable
          disable
          class="search-input-wrapper"
        >
          <template v-slot:prepend>
            <q-icon name="search" size="1.1rem" color="primary" />
          </template>
        </q-input>
      </div>

    </div>

    <!-- Global Auth NFT -->
    <div 
      class="q-pa-md br-10 q-mb-md manage-auth-generic-toggle"
      :class="$q.dark.isActive ? 'glassmorphic-generic-toggle-dark' : 'glassmorphic-generic-toggle-light'">
      <div class="row items-center q-gutter-x-sm">
        <div class="text-weight-bold text-primary">{{ $t('GlobalAuthenticationNFT', {}, 'Global Authentication NFT') }}</div>
        <q-btn
          flat
          dense
          auto-close
          transition-show="scale"
          transition-hide="scale"
          anchor="bottom middle"
          self="top middle">
          <q-btn dense flat round icon="info" color="primary" />
          <q-menu class="bg-white text-black" :dark="$q.dark.isActive">
            <q-card class="q-pa-md" style="min-width: 250px; max-width: 300px;">
              <div class="text-subtitle2 text-weight-bold q-mb-sm">{{ $t('GlobalAuthenticationNFT', {}, 'Global Authentication NFT') }}</div>
              <div class="text-body2">
                {{ $t('GlobalAuthenticationNFTDescription', {}, 'Enabling the Global Authentication NFT will authorize all merchants in your city to accept payments from your card. This is a convenient option if you want to quickly enable payments for all merchants without having to select them individually.') }}
              </div>
              <div class="text-caption q-mt-sm">
                {{ $t('GlobalAuthenticationNFTNote', {}, 'Note: This will override any individual merchant selections you have made.') }}
              </div>
            </q-card>
          </q-menu>
        </q-btn>
      </div>
      <q-separator horizontal :dark="$q.dark.isActive" class="row q-my-sm" />
      <div class="row justify-between items-center q-gutter-x-sm q-mx-md">
        <span>{{ $t('Authorization', {}, 'Authorization') }}</span> 
        <q-toggle
          left-label
          :label="globalAuthNftAuthorizedLabel"
          :model-value="globalAuthNft?.authorized ?? false"
          :disable="!canEditGlobalAuthNft"
          color="primary"
          @update:model-value="mutateGlobalAuthNft($event, null)"
        />
      </div>
      <div class="row justify-between items-center q-gutter-x-sm q-mx-md">
        <span>{{ $t('SpendLimit', {}, 'Spend Limit') }}</span> 
        <div>
          <span v-if="globalAuthNft">{{ `${satoshiToBch(globalAuthNft.spendLimitSats)} BCH (per transaction)` }}</span>
          <span v-else>—</span>
          <q-btn flat dense :disable="!canEditGlobalAuthNft" :label="$t('Edit', {}, 'Edit')" color="primary" class="q-px-sm q-ml-sm" @click="onEditGlobalSpendLimit"/>
        </div>
      </div>
      <div v-if="!loadingGlobalAuthNft && !globalAuthNft" class="row justify-end q-mx-md">
        <q-btn flat dense :label="$t('Retry', {}, 'Retry')" color="primary" @click="loadGlobalAuthNft()" />
      </div>

    </div>

    <!-- Global Spend Limit Display (shown when Generic Auth NFT is enabled) -->
    <div 
      v-if="genericAuthEnabled"
      class="q-pa-md br-10 q-mb-md"
      :class="$q.dark.isActive ? 'glassmorphic-dark' : 'glassmorphic-light'"
    >
      <div class="row items-center q-mb-sm q-gutter-x-sm">
        <q-icon name="savings" color="primary" size="1.1rem" />
        <div class="text-subtitle2 text-weight-bold" :class="$q.dark.isActive ? 'text-primary' : 'text-primary'">{{ $t('GlobalSpendLimit') }}</div>
      </div>
      <div class="row items-center">
        <div class="text-body2" :class="textColor">
          <span class="text-weight-bold">{{ formatSpendLimit(GLOBAL_SPEND_LIMIT_BCH) }} BCH</span>
          <span class="text-caption q-ml-sm" :class="$q.dark.isActive ? 'text-grey-5' : 'text-grey-7'">(~500 PHP)</span>
        </div>
      </div>
      <div class="text-caption q-mt-xs" :class="$q.dark.isActive ? 'text-grey-5' : 'text-grey-7'">
        {{ $t('GlobalSpendLimitDescription') }}
      </div>
    </div>

    <q-separator class="q-mb-sm" :dark="$q.dark.isActive" />

    <!-- Merchants List -->
    <div class="text-subtitle2 q-mb-sm" :class="textColor">
      {{ $t('NearbyMerchants', {}, 'Nearby Merchants') }}
      <span v-if="merchants.length > 0" class="text-caption text-grey">
        ({{ filteredMerchants.length }})
      </span>
    </div>
    
    <div 
      ref="merchantListContainer"
      class="scroll manage-auth-merchant-list" 
      style="height: 350px; overflow-y: auto;"
      @scroll="handleScroll"
    >
      <!-- Loading State -->
      <div v-if="loading && merchants.length === 0" class="q-pa-md">
        <q-item v-for="n in 3" :key="n" class="q-px-none q-py-sm">
          <q-item-section>
            <q-skeleton type="text" width="150px" class="q-mb-xs" />
            <q-skeleton type="text" width="200px" height="12px" />
          </q-item-section>
          <q-item-section side><q-skeleton type="QToggle" /></q-item-section>
        </q-item>Generic
      </div>

      <!-- Empty State - No Location -->
      <div 
        v-else-if="!userLocationValid" 
        class="text-center q-pa-xl" 
        :class="$q.dark.isActive ? 'text-grey-5' : 'text-grey'"
      >
        <q-icon name="location_off" size="48px" class="q-mb-md" />
        <div>{{ $t('WaitingForGPSLocation', {}, 'Waiting for GPS location...') }}</div>
        <div class="text-caption q-mt-sm">
          {{ $t('PleaseEnableLocationServices', {}, 'Please enable location services') }}
        </div>
      </div>

      <!-- Empty State - No Merchants -->
      <div 
        v-else-if="filteredMerchants.length === 0 && !loading" 
        class="text-center q-pa-xl" 
        :class="$q.dark.isActive ? 'text-grey-5' : 'text-grey'"
      >
        <q-icon name="storefront" size="48px" class="q-mb-md" />
        <div>{{ $t('NoMerchantsFoundInCity', {}, 'No merchants found in your city') }}</div>
        <div class="text-caption q-mt-sm">
          {{ $t('TryChangingLocation', {}, 'Try changing your location to find merchants in other areas') }}
        </div>
      </div>

      <!-- Merchant List -->
      <div v-else-if="filteredMerchants.length > 0">
        <q-list disabled separator :dark="$q.dark.isActive">
          <q-item 
            v-for="merchant in filteredMerchants" 
            :key="merchant.id" 
            class="q-px-none manage-auth-merchant-item q-px-md"
            :class="{ 'disabled-merchant': genericAuthEnabled }">
            <q-item-section>
              <q-tooltip 
                v-if="merchant.isEnabled && !genericAuthEnabled && merchant.spendLimit" 
                anchor="top middle" 
                self="bottom middle">
                {{ $t('SpendLimitLabel', {}, 'Spend Limit:') }} {{ formatSpendLimit(merchant.spendLimit) }} BCH
              </q-tooltip>
              <div 
                class="text-weight-bold"
                :class="merchant.isEnabled ? textColor : ($q.dark.isActive ? 'text-grey-6' : 'text-grey-7')">
                {{ merchant.name }}
                <span 
                  v-if="merchant.isEnabled && !genericAuthEnabled && merchant.spendLimit" 
                  class="text-caption text-secondary q-ml-xs">
                  ({{ formatSpendLimit(merchant.spendLimit) }} BCH)
                </span>
              </div>
            </q-item-section>
            <q-item-section side>
              <div class="row items-center q-gutter-x-sm">
                <!-- Loading spinner when minting -->
                <q-spinner
                  v-if="mintingMerchants.has(merchant.id)"
                  color="primary"
                  size="1.2rem"
                />
                <!-- Success message when minting done -->
                <span
                  v-else-if="mintedMerchants.has(merchant.id)"
                  class="text-positive text-caption">
                  {{ $t('MintingDone', {}, 'minting done') }}
                </span>
                <!-- Merchant has NFTs: show authorized label -->
                <span
                  v-if="merchant.auth_nfts?.length > 0"
                  class="text-caption text-positive">
                  {{ $t('AuthorizedNftCount', { count: merchant.auth_nfts.length }, 'Authorized (' + merchant.auth_nfts.length + ' NFT' + (merchant.auth_nfts.length > 1 ? 's' : '') + ')') }}
                </span>
                <!-- Merchant has no NFTs: show mint toggle -->
              </div>
            </q-item-section>
          </q-item>
        </q-list>

        <!-- Loading More Indicator -->
        <div v-if="loadingMore" class="text-center q-pa-md">
          <q-spinner color="primary" size="2rem" />
          <div class="text-caption q-mt-sm" :class="textColorGrey">{{ $t('LoadingMoreMerchants', {}, 'Loading more merchants...') }}</div>
        </div>

        <!-- No More Results -->
        <div 
          v-else-if="!merchantsPagination.hasMore && filteredMerchants.length > 0" 
          class="text-center q-pa-md text-caption"
          :class="$q.dark.isActive ? 'text-grey-6' : 'text-grey'"
        >
          {{ $t('NoMoreMerchants', {}, 'No more merchants') }}
        </div>
      </div>
    </div>

    <!-- Status message -->
    <div 
      class="text-caption q-mt-sm text-center"
      :class="$q.dark.isActive ? 'text-grey-5' : 'text-grey'"
    >
      {{ genericAuthEnabled ? $t('GenericAuthEnabledMessage', {}, 'Generic Auth NFT is enabled - all merchants are authorized') : $t('SelectSpecificMerchantsMessage', {}, 'Select specific merchants to authorize') }}
    </div>

    <!-- Allow All Merchants Confirmation Dialog -->
    <!-- <q-dialog v-model="showAllowAllMerchantsDialog" persistent>
      <q-card class="pt-card" :class="$q.dark.isActive ? 'dark' : 'light'" style="min-width: min(320px, 100%); border-radius: 24px;">
        <q-card-section class="q-pa-lg">
          <div class="row items-center justify-between q-mb-sm">
            <div class="text-h6 text-weight-bold" :class="textColor">
              {{ $t('AllowAllMerchantsDialogTitle') }}
            </div>
            <q-btn flat round dense icon="close" :color="$q.dark.isActive ? 'grey-4' : 'grey-6'" @click="cancelAllowAllMerchants" />
          </div>
          <div :class="textColor" class="q-mb-sm">
            {{ $t('AllowAllMerchantsDialogMessage', { amount: formatSpendLimit(GLOBAL_SPEND_LIMIT_BCH) }) }}
          </div>
          <div class="text-caption" :class="$q.dark.isActive ? 'text-grey-4' : 'text-grey-7'">
            {{ $t('AllowAllMerchantsDialogSubtext') }}
          </div>
        </q-card-section>

        <q-card-actions align="right" class="q-px-lg q-pb-md">
          <q-btn flat label="Cancel" :color="$q.dark.isActive ? 'grey-4' : 'grey-7'" rounded @click="cancelAllowAllMerchants" />
          <q-btn unelevated label="Enable" color="primary" class="bg-grad text-white" rounded @click="onConfirmEnableGlobalAuthNft" />
        </q-card-actions>
      </q-card>
    </q-dialog> -->

    <!-- Spend Limit Dialog -->
    <q-dialog v-model="showMutateAuthDialog">
      <q-card class="pt-card" :class="$q.dark.isActive ? 'dark' : 'light'" style="min-width: min(320px, 100%); border-radius: 24px;">
        <q-card-section class="q-pa-lg">
          <div class="row items-center justify-between q-mb-sm">
            <div class="text-h6 text-weight-bold" :class="textColor">
              {{ $t('EditAuthorizationNFT', {}, 'Edit Authorization NFT') }}
            </div>
            <q-btn flat round dense icon="close" :color="$q.dark.isActive ? 'grey-4' : 'grey-6'" @click="closeSpendLimitDialog" />
          </div>
          <div class="q-mb-md" :class="textColor">
            <span class="text-weight-bold">{{ $t('MerchantLabel', {}, 'Merchant:') }} {{ selectedMerchant?.name }}</span>
          </div>
          <q-tabs v-model="selectedNFT.id" class="text-subtitle2 bg-transparent" :dark="$q.dark.isActive">
            <q-tab
              v-for="nft in selectedMerchant.auth_nfts"
              :key="nft.id"
              :name="nft.id"
              :label="`NFT ${nft.id}`"
              @click="() => { selectedNFT = nft }"
            />
              <q-tab v-if="selectedMerchant.auth_nfts.length === 0" name="no-nft" :label="$t('NoNFTs', {}, 'No NFTs')" :disable="true" />
          </q-tabs>
          <q-tab-panels v-model="selectedNFT.id" animated class="bg-transparent">
            <q-tab-panel :name="selectedNFT.id">
              <q-toggle
                left-label
                :label="$t('Authorize', {}, 'Authorize')"
                v-model:model-value="selectedNFTAuthorized"/>
              <q-input
                v-model="spendLimitInput"
                type="number"
                filled
                :dark="$q.dark.isActive"
                :label="$t('SpendLimitBCH', {}, 'Spend Limit (BCH)')"
                step="0.00000001"
                min="0"
                :error="!!spendLimitError"
                :error-message="spendLimitError"
                lazy-rules
              />
              <div v-if="selectedAuthNFT" class="q-mt-md q-gutter-y-xs text-caption" :class="textColorGrey">
                <div><span class="text-weight-medium">{{ $t('NftId', {}, 'NFT ID:') }}</span> {{ selectedAuthNFT.id }}</div>
                <div><span class="text-weight-medium">{{ $t('Category', {}, 'Category:') }}</span> {{ selectedAuthNFT.token?.category || $t('N/A', {}, 'N/A') }}</div>
                <div><span class="text-weight-medium">{{ $t('Commitment', {}, 'Commitment:') }}</span> {{ selectedAuthNFT.token?.commitment || $t('N/A', {}, 'N/A') }}</div>
                <div><span class="text-weight-medium">{{ $t('Amount', {}, 'Amount:') }}</span> {{ selectedAuthNFT.token?.amount || '0' }}</div>
                <div><span class="text-weight-medium">{{ $t('GlobalAuth', {}, 'Global Auth:') }}</span> {{ selectedAuthNFT.token?.is_global_auth ? $t('Yes', {}, 'Yes') : $t('No', {}, 'No') }}</div>
                <div><span class="text-weight-medium">{{ $t('SpendLimit', {}, 'Spend Limit:') }}</span> {{ formatSpendLimitFromSats(selectedAuthNFT.token?.spend_limit_sats) }} BCH</div>
              </div>
            </q-tab-panel>
          </q-tab-panels>
        </q-card-section>

        <q-card-actions align="between" class="q-px-lg q-pb-md">
          <div class="row items-center q-gutter-sm">
            <q-btn flat label="Cancel" :color="$q.dark.isActive ? 'grey-4' : 'grey-7'" rounded @click="closeSpendLimitDialog" />
            <q-btn unelevated label="Save" color="primary" class="bg-grad text-white" rounded @click="submitMutation" />
          </div>
        </q-card-actions>
      </q-card>
    </q-dialog>



    <!-- Location Map Dialog -->
    <q-dialog v-model="showLocationMapDialog" persistent maximized>
      <q-card class="pt-card" :class="$q.dark.isActive ? 'dark' : 'light'">
        <q-card-section class="row items-center justify-between q-pa-sm">
          <div class="text-h6" :class="textColor">
            <q-icon name="location_on" color="primary" class="q-mr-sm" />
            {{ $t('UpdateYourLocation', {}, 'Update Your Location') }}
          </div>
          <q-btn icon="close" flat round dense v-close-popup :color="$q.dark.isActive ? 'grey-4' : 'grey-6'" />
        </q-card-section>

        <q-card-section class="q-pa-none" style="height: calc(100vh - 140px);">
          <div ref="locationMap" class="full-width full-height"></div>
          
          <!-- Location Search Input -->
          <div class="absolute-top q-pa-md" style="z-index: 1000;">
            <q-input
              v-model="locationSearchQuery"
              filled
              :dark="$q.dark.isActive"
              :placeholder="$t('SearchLocation', {}, 'Search location...')"
              class="location-search"
              @keyup.enter="searchLocation"
            >
              <template v-slot:append>
                <q-btn round dense flat icon="search" color="primary" @click="searchLocation" />
              </template>
            </q-input>
          </div>
        </q-card-section>

        <q-card-section class="q-pa-md">
          <div class="row items-center justify-between">
            <div :class="textColorGrey" class="text-caption">
              <q-icon name="info" size="1rem" class="q-mr-xs" />
              {{ $t('DragMarkerOrClickMap', {}, 'Drag the marker or click on the map to set your location') }}
            </div>
            <q-btn
              color="primary"
              icon="check"
              :label="$t('ConfirmLocation', {}, 'Confirm Location')" 
              unelevated
              rounded
              class="bg-grad text-white"
              @click="confirmLocationUpdate"
            />
          </div>
        </q-card-section>
      </q-card>
    </q-dialog>

  </div>
</template>

<script>
// import { createCardLogic, CardStorage } from './createCard.js'
import { getMerchantList, getMerchantsByCity } from 'src/services/card/merchants'
import { geolocationManager } from 'src/boot/geolocation'
import GeolocateBtn from 'src/components/GeolocateBtn.vue'
import PinLocationDialog from 'src/components/PinLocationDialog.vue';
import { getDarkModeClass } from 'src/utils/theme-darkmode-utils.js';
import { bchToSatoshi } from 'src/exchange/index.js';
import { cardLogger } from 'src/utils/debug-logger.js'
import { satoshiToBch } from 'src/exchange/index.js';


export default {
  name: 'ManageAuthNFTs',
  // mixins: [createCardLogic],
  components: { GeolocateBtn },
  inject: ['cardUser'],
  props: {
    card: { type: Object, required: true }
  },
  provides() {
    return {
      card: this.card,
    }
  },
  data() {
    return {
      search: '',
      // showBurnTokenDialog: false,
      genericAuthEnabled: false,
      // Hardcoded global spend limit: ~500 PHP worth of BCH (approximately 0.0017 BCH)
      GLOBAL_SPEND_LIMIT_BCH: '0.0017',
      merchants: [],
      showAllowAllMerchantsDialog: false,
      showMutateAuthDialog: false,
      showLocationMapDialog: false,
      selectedMerchant: null,
      spendLimitInput: '1',
      spendLimitError: '',
      loading: false,
      loadingMore: false,
      mintingMerchants: new Set(), // Track merchants currently being minted
      mintedMerchants: new Set(), // Track merchants that just finished minting
      merchantsPagination: {
        count: 0,
        limit: 50, // Load 50 merchants per request to ensure enough after filtering
        offset: 0,
        hasMore: false
      },

      // Location map
      locationMap: null,
      locationMarker: null,
      mapCoordinates: { lat: null, lng: null },
      locationSearchQuery: '',
      // Local display location - updates immediately when user changes location
      displayLocation: null,
      lastGeolocatePosition: null,
      darkMode: this.$store.getters['darkmode/getStatus'],
      selectedNFT: {
        id: null
      },
      globalAuthNft: null,
      loadingGlobalAuthNft: false
    }
  },
  computed: {
    globalAuthNftAuthorizedLabel() {
      if (this.loadingGlobalAuthNft) return this.$t('Loading', {}, 'Loading...')
      if (!this.globalAuthNft) return this.$t('Unavailable', {}, 'Unavailable')
      return this.globalAuthNft.authorized ? this.$t('Enabled', {}, 'Enabled') : this.$t('Disabled', {}, 'Disabled')
    },
    canEditGlobalAuthNft() {
      if (!this.globalAuthNft || this.loadingGlobalAuthNft) return false
      try {
        return this.card.getRawContract().tokenAddress === this.card.tokenAddress
      } catch {
        return false
      }
    },
    userLocation() {
      return this.$store.getters['card/userLocation']
    },
    fullUserLocation() {
      const loc = this.userLocation
      if (!loc) return null
      const parts = [loc.formatted, loc.street, loc.city, loc.country].filter(Boolean)
      return parts.join(', ')
    },
    userLocationValid() {
      const coords = this.userLocation
      return Number.isFinite(coords?.latitude) && Number.isFinite(coords?.longitude)
    },
    filteredMerchants() {
      let list = [...this.merchants];
      if (this.search) {
        const s = this.search.toLowerCase();
        list = list.filter(m => m.name.toLowerCase().includes(s));
      }
      return list;
    },
    textColor() {
      return this.$q.dark.isActive ? 'text-white' : 'text-grey-10'
    },
    textColorGrey() {
      return this.$q.dark.isActive ? 'text-grey-4' : 'text-grey-7'
    },
    mapUid() {
      return `leaflet-map-${this.$.uid}`
    },
    selectedAuthNFT() {
      const nfts = this.selectedMerchant?.auth_nfts || []
      return nfts.find(nft => nft.id === this.selectedNFT.id) || null
    },
    selectedNFTAuthorized: {
      get() {
        const nft = this.selectedAuthNFT
        if (!nft) return false
        if (nft.token && typeof nft.token.authorized === 'boolean') {
          return nft.token.authorized
        }
        return !!nft.authorized
      },
      set(value) {
        const nft = this.selectedAuthNFT
        if (!nft) return
        if (nft.token) {
          nft.token.authorized = value
          return
        }
        nft.authorized = value
      }
    }
  },
  async mounted() {
    this.loadGlobalAuthNft()
  },

  methods: {
    satoshiToBch,
    getDarkModeClass,

    mutateGlobalAuthNft(authorized, spendLimitSats) {
      if (!this.canEditGlobalAuthNft) return
      this.$q.loading.show({
        message: this.$t('UpdatingGlobalAuthenticationNFT', {}, 'Updating Global Authentication NFT...'),
        spinnerColor: 'primary',
        backgroundColor: 'rgba(0, 0, 0, 0.5)',
        customClass: 'q-loading-custom'
      })
      // mutate the globalAuthNft
      this.card.mutateGlobalAuthToken({ authorized, spendLimitSats })
        .then(async () => {
          await this.loadGlobalAuthNft(5)
          this.$q.dialog({
            title: this.$t('Success', {}, 'Success'),
            message: this.$t('GlobalAuthenticationNFTMutatedSuccessfully', {}, 'Global Authentication NFT has been mutated successfully.'),
            ok: true
          })
        })
        .catch(err => {
          cardLogger.error('Error toggling global auth NFT:', err.message || err)
          this.$q.dialog({
            title: this.$t('Error', {}, 'Error'),
            message: `${this.$t('Error', {}, 'Error')}: ${err.message || err}`,
            ok: true
          })
        })
        .finally(() => {
          this.$q.loading.hide()
        })
    },

    onEditGlobalSpendLimit() {
      if (!this.canEditGlobalAuthNft) return
      this.$q.dialog({
        title: this.$t('EditGlobalSpendLimit', {}, 'Edit Global Spend Limit'),
        message: this.$t('EnterNewGlobalSpendLimit', {}, 'Enter the new spend limit for the Global Authentication NFT (in BCH):'),
        prompt: {
          model: this.satoshiToBch(this.globalAuthNft.spendLimitSats || 0),
          type: 'decimal',
          isValid: val => {
            const num = parseFloat(val)
            if (isNaN(num) || num < 0.00001) {
              return false
            }
            return true
          },
        },
        cancel: true,
        persistent: true
      }).onOk(spendLimitBCH => {
        const spendLimitSats = bchToSatoshi(spendLimitBCH)
        this.mutateGlobalAuthNft(null, spendLimitSats)
      }).onCancel(() => {
      })
    },

    onSelectLocation() {
      return
    },

    async getInitialSelectCoordinatePosition() {
      const initLocation = { 
        latitude: this.userLocation?.latitude || null, 
        longitude: this.userLocation?.longitude || null, 
        zoom: 18 
      }

      if (initLocation.latitude && initLocation.longitude) {
        return initLocation
      }

      // Use position from GeolocateBtn if available (set when user clicks the location area)
      const geolocated = this.lastGeolocatePosition
      if (geolocated?.latitude && geolocated?.longitude) {
        return { latitude: geolocated.latitude, longitude: geolocated.longitude, zoom: 16 }
      }

      // Fall back to GeoIP
      const geoip = geolocationManager.geoip.value
      if (geoip?.latitude && geoip?.longitude) {
        initLocation.latitude = geoip.latitude
        initLocation.longitude = geoip.longitude
        initLocation.zoom = 11
      }

      return initLocation
    },

    async onGeolocated(position) {
      const coords = position?.coords
      if (!coords) return

      this.lastGeolocatePosition = coords

      try {
        const response = await fetch(
          `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${coords.latitude}&lon=${coords.longitude}`
        )
        const data = await response.json()
        const address = data?.address || {}
        this.$store.commit('card/setUserLocation', {
          latitude: coords.latitude,
          longitude: coords.longitude,
          formatted: data.display_name || '',
          location: address.suburb || address.city_district || address.town || '',
          landmark: address.suburb || '',
          street: address.road || address.street || '',
          city: address.city || address.town || address.village || address.county || '',
          country: address.country || ''
        })
      } catch (error) {
      }
    },

    onLocationDenied() {
      this.$q.notify({
        message: this.$t('EnableLocationInBrowser', {}, 'Location access is blocked. To allow it, go to your browser\'s site settings and enable location access for this site.'),
        caption: this.$t('UsingApproximateLocation', {}, 'Showing approximate location based on your IP address'),
        icon: 'location_disabled',
        color: 'warning',
        position: 'top',
        textColor: 'black',
        timeout: 6000,
      })
    },

    // Location Map Methods
    async openLocationMapDialog(opts={ autoFocusSearch: false }) {
      const initLocation = await this.getInitialSelectCoordinatePosition();
      this.$q.dialog({
        component: PinLocationDialog,
        componentProps: {
          disableGeolocate: true,
          rounded: true,
          search: {
            enable: true,
            autofocus: opts?.autoFocusSearch,
            forceResults: true,
          },
          initLocation: initLocation,
        }
      }) .onOk(async coordinates => {
        const userLocationComponents = { ...this.userLocation }
        userLocationComponents.longitude = coordinates.lng
        userLocationComponents.latitude = coordinates.lat

        if (coordinates?.components) {
          const components = coordinates.components
          userLocationComponents.location = components.address1
          userLocationComponents.landmark = components.address2
          userLocationComponents.street = components.street
          userLocationComponents.city = components.city
          userLocationComponents.country = components.country
          userLocationComponents.formatted = coordinates.label || [components.street, components.city, components.country].filter(Boolean).join(', ')
          this.$store.commit('card/setUserLocation', userLocationComponents)
          this.loadMerchantList({ reset: true })
          return
        }

        // No components — reverse geocode to get location name
        try {
          const response = await fetch(
            `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${coordinates.lat}&lon=${coordinates.lng}`
          )
          const data = await response.json()
          const address = data?.address || {}
          userLocationComponents.formatted = data.display_name || ''
          userLocationComponents.location = address.suburb || address.city_district || address.town || ''
          userLocationComponents.landmark = address.suburb || ''
          userLocationComponents.street = address.road || address.street || ''
          userLocationComponents.city = address.city || address.town || address.village || address.county || ''
          userLocationComponents.country = address.country || ''
        } catch (error) {
          userLocationComponents.formatted = `${coordinates.lat}, ${coordinates.lng}`
        }
        this.$store.commit('card/setUserLocation', userLocationComponents)
        this.loadMerchantList({ reset: true })
      })
    },

    showFailedToLoadMerchants() {
      this.$q.notify({
        message: this.$t('FailedToLoadMerchants', {}, 'Failed to load merchants near your location'),
        color: 'red',
        icon: 'error',
        timeout: 4000,
      })
    },

    async loadGlobalAuthNft(retries = 0) {
      if (this.loadingGlobalAuthNft) return
      this.loadingGlobalAuthNft = true
      this.globalAuthNft = null
      try {
        for (let attempt = 0; attempt <= retries; attempt++) {
          try {
            this.globalAuthNft = await this.card.getGlobalAuthNft()
            if (this.globalAuthNft) return
          } catch (error) {
            if (attempt === retries) cardLogger.error('Error loading global auth NFT:', error.message || error)
          }
          if (attempt < retries) {
            await new Promise(resolve => setTimeout(resolve, 1000 * 2 ** attempt))
          }
        }
      } finally {
        this.loadingGlobalAuthNft = false
      }
    },

    async loadMerchantList(opts = {}) {
      // Use provided coordinates or fall back to store
      const locationCoords = opts.location || this.userLocation
      if (!locationCoords || !Number.isFinite(locationCoords.latitude) || !Number.isFinite(locationCoords.longitude)) {
        this.loading = false
        return
      }

      const isReset = opts.reset || false
      
      if (isReset) {
        this.merchants = []
        this.merchantsPagination = {
          count: 0,
          limit: 50,
          offset: 0,
          hasMore: false
        }
      }

      // Don't load more if already loading or no more results

      if (isReset) {
        this.loading = true
      } else {
        this.loadingMore = true
      }

      try {
        const params = {
          limit: this.merchantsPagination.limit,
          offset: this.merchantsPagination.offset,
          token_id: this.card?.authCategory,
          // location: locationCoords,
          // radius: this.radius
        }

        const response = await getMerchantsByCity(locationCoords.city, params)
        this.merchants = response.results

        // Update pagination - use the filtered count
        this.merchantsPagination = {
          count: response.count,
          limit: response.limit,
          offset: response.offset + response.results.length,
          hasMore: response.hasMore
        }

      } catch (error) {
        this.notifyError(this.$t('FailedToLoadMerchants', {}, 'Failed to load merchants near your location'));
      } finally {
        this.loading = false
        this.loadingMore = false
      }
    },

    handleScroll(evt) {
      const container = evt.target
      const scrollBottom = container.scrollTop + container.clientHeight
      const threshold = container.scrollHeight - 100 // 100px before bottom

      if (scrollBottom >= threshold && !this.loading && !this.loadingMore && this.merchantsPagination.hasMore) {
        this.loadMerchantList()
      }
    },

    formatSpendLimit(value) {
      if (!value) return '0.0000';
      const num = parseFloat(value);
      if (isNaN(num)) return '0.0000';
      return num.toFixed(4);
    },

    formatSpendLimitFromSats(value) {
      const sats = Number(value)
      if (!Number.isFinite(sats) || sats < 0) return '0.0000'
      return (sats / 100000000).toFixed(4)
    },

    onGenericAuthToggle(enabled) {
      if (enabled) {
        // Show confirmation dialog before enabling
        this.showAllowAllMerchantsDialog = true;
      } else {
        // Disable "Allow All Merchants"
        this.genericAuthEnabled = false;
        this.merchants.forEach(m => {
          m.isEnabled = m.wasEnabledBeforeGeneric || false;
        });
        this.$q.notify({
          message: this.$t('GenericAuthDisabledMessage', {}, 'Generic Auth NFT disabled - select specific merchants to authorize'),
          color: 'info',
          icon: 'info',
          timeout: 1500
        });
      }
    },

    cancelAllowAllMerchants() {
      this.showAllowAllMerchantsDialog = false;
    },

    onConfirmEnableGlobalAuthNft() {
      this.showAllowAllMerchantsDialog = false;
      this.mutateGlobalAuthNft(true, null)
    },

    async onMerchantToggle(merchant, enabled) {
      if (enabled) {
        // Start minting process
        this.mintingMerchants.add(merchant.id);
        this.mintingMerchants = new Set(this.mintingMerchants); // Trigger reactivity
        this.$q.loading.show({
          message: this.$t('MintingAuthNFTForMerchant', { merchantName: merchant.name }, `Minting auth NFT for ${merchant.name}...`),
          spinner: 'dots',
          backgroundColor: 'rgba(0, 0, 0, 0.5)',
          color: 'white',
          customClass: 'manage-auth-loading',
          delay: 300
        });

        await this.card.issueMerchantAuthToken({ 
          merchant: {
            id: merchant.ref_id,
            pubkey: merchant.public_key,
          } 
        }).then(response => {
          cardLogger.log('Mint response:', response)

          // Show success message
          this.mintedMerchants.add(merchant.id);
          this.mintedMerchants = new Set(this.mintedMerchants);

          // Clear success message after 2 seconds
          setTimeout(() => {
            this.mintedMerchants.delete(merchant.id);
            this.mintedMerchants = new Set(this.mintedMerchants);
          }, 2000);
        }).catch(err => {
          this.$q.notify({
            message: this.$t('FailedToMintAuthNFTForMerchant', { merchantName: merchant.name }, `Failed to mint auth NFT for ${merchant.name}`),
            color: 'red',
            icon: 'error',
            timeout: 4000,
          })
        }).finally(() => {
          this.$q.loading.hide();

          // Minting complete
          this.mintingMerchants.delete(merchant.id);
          this.mintingMerchants = new Set(this.mintingMerchants);
        });
      }
      
      const action = enabled ? this.$t('Enabled', {}, 'enabled') : this.$t('Disabled', {}, 'disabled');
      this.$q.notify({
        message: `${merchant.name} ${action}`,
        color: enabled ? 'positive' : 'grey',
        icon: enabled ? 'check' : 'block',
        timeout: 1000
      });
    },

    openSpendLimitDialog(merchant) {
      this.selectedMerchant = merchant;
      this.spendLimitError = '';
      this.selectedNFT = {
        id: merchant.auth_nfts?.length > 0 ? merchant.auth_nfts[0].id : null
      }
      const initialNft = merchant.auth_nfts?.find(nft => nft.id === this.selectedNFT.id)
      const initialSpendLimitSats = initialNft?.token_data?.spend_limit_sats
      this.spendLimitInput = initialSpendLimitSats != null
        ? (Number(initialSpendLimitSats) / 100000000).toFixed(8)
        : (merchant.spendLimit || '1')
      this.showMutateAuthDialog = true;
    },

    closeSpendLimitDialog() {
      this.showMutateAuthDialog = false;
      this.selectedMerchant = null;
      this.spendLimitInput = '1';
      this.spendLimitError = '';
    },

    async submitMutation() {
      const spendLimit = parseFloat(this.spendLimitInput);

      if (isNaN(spendLimit) || spendLimit <= 0) {
        this.spendLimitError = this.$t('PleaseEnterValidAmountGreaterThanZero', {}, 'Please enter a valid amount greater than 0');
        return;
      }

      if (this.selectedMerchant) {
        this.selectedMerchant.spendLimit = spendLimit.toFixed(8);

        if (this.selectedAuthNFT?.token_data) {
          this.selectedAuthNFT.token_data.spend_limit_sats = Math.round(spendLimit * 100000000)
        }
        
        const mutation = {
          authorize: this.selectedNFTAuthorized,
          spendLimitSats: bchToSatoshi(this.spendLimitInput),
          merchant: {
            id: this.selectedMerchant.ref_id,
            pubkey: this.selectedMerchant.public_key,
          },
          broadcast: true
        }
        
        this.$q.loading.show({
          message: this.$t('UpdatingAuthNFTForMerchant', { merchantName: this.selectedMerchant.name }, `Updating auth NFT for ${this.selectedMerchant.name}...`),
          spinner: 'dots',
          backgroundColor: 'rgba(0, 0, 0, 0.5)',
          color: 'white',
          customClass: 'manage-auth-loading',
          delay: 300
        });

        await this.card.mutateMerchantAuthToken(mutation).then(() => {
          this.$q.notify({
            message: this.$t('SpendLimitSetForMerchant', { spendLimit: this.selectedMerchant.spendLimit, merchantName: this.selectedMerchant.name }, `Spend limit set to ${this.selectedMerchant.spendLimit} BCH for ${this.selectedMerchant.name}`),
            color: 'positive',
            icon: 'check_circle',
            timeout: 1500
          });
        }).catch(err => {
          this.$q.notify({
            message: this.$t('FailedToUpdateAuthNFTForMerchant', { merchantName: this.selectedMerchant.name }, `Failed to update auth NFT for ${this.selectedMerchant.name}`),
            color: 'red',
            icon: 'error',
            timeout: 4000,
          })
        }).finally(() => {
          this.$q.loading.hide();
        });
      }

      this.closeSpendLimitDialog();
    },

    destroyLocationMap() {
      if (this.locationMap) {
        this.locationMap.remove();
        this.locationMap = null;
        this.locationMarker = null;
      }
    },

    async reverseGeocodeLocation(lat, lng) {
      try {
        const response = await fetch(
          `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}`
        );
        const data = await response.json();
        if (data.display_name) {
          this.mapCoordinates = {
            ...this.mapCoordinates,
            formatted: data.display_name,
            address: data.address
          };
          this.$q.notify({
            message: `${this.$t('LocationSet', {}, 'Location set')}: ${data.display_name.substring(0, 50)}...`,
            color: 'positive',
            icon: 'check',
            timeout: 2000
          });
        }
      } catch (error) {
      }
    },

    async searchLocation() {
      if (!this.locationSearchQuery.trim()) return;

      try {
        const response = await fetch(
          `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(this.locationSearchQuery)}`
        );
        const results = await response.json();

        if (results && results.length > 0) {
          const result = results[0];
          const lat = parseFloat(result.lat);
          const lng = parseFloat(result.lon);

          // Update map and marker
          this.locationMap.setView([lat, lng], 16);
          this.locationMarker.setLatLng([lat, lng]);

          // Update temp location
          this.mapCoordinates = {
            latitude: lat,
            longitude: lng,
            formatted: result.display_name,
            address: result.address
          };

          this.$q.notify({
            message: `${this.$t('Found', {}, 'Found')}: ${result.display_name.substring(0, 50)}...`,
            color: 'positive',
            icon: 'check',
            timeout: 2000
          });
        } else {
          this.$q.notify({
            message: this.$t('LocationNotFound', {}, 'Location not found. Try a different search term.'),
            color: 'warning',
            icon: 'warning',
            timeout: 3000
          });
        }
      } catch (error) {
        this.$q.notify({
          message: this.$t('SearchFailed', {}, 'Search failed. Please try again.'),
          color: 'negative',
          icon: 'error',
          timeout: 3000
        });
      }
    },

    async confirmLocationUpdate() {
      if (!this.mapCoordinates || !this.mapCoordinates.latitude || !this.mapCoordinates.longitude) {
        this.$q.notify({
          message: this.$t('PleaseSelectLocationFirst', {}, 'Please select a location first'),
          color: 'warning',
          icon: 'warning',
          timeout: 2000
        });
        return;
      }

      this.showLocationMapDialog = false;

      // Clear existing merchants immediately to show loading state
      this.merchants = [];
      this.merchantsPagination = {
        count: 0,
        limit: 50,
        offset: 0,
        hasMore: false
      };

      // Update display location immediately (for UI feedback)
      this.displayLocation = {
        formatted: this.mapCoordinates.formatted || this.$t('CustomLocation', {}, 'Custom location'),
        latitude: this.mapCoordinates.latitude,
        longitude: this.mapCoordinates.longitude
      };

      // Save location to card storage
      this.saveLocationToCard();

      // Update the store with new location
      this.$store.dispatch('marketplace/setSessionLocation', {
        formatted: this.mapCoordinates.formatted || this.$t('CustomLocation', {}, 'Custom location'),
        latitude: this.mapCoordinates.latitude,
        longitude: this.mapCoordinates.longitude
      });

      // Also update card store so merchant reload picks up the new location
      const address = this.mapCoordinates.address || {}
      this.$store.commit('card/setUserLocation', {
        ...(this.userLocation || {}),
        latitude: this.mapCoordinates.latitude,
        longitude: this.mapCoordinates.longitude,
        formatted: this.mapCoordinates.formatted || '',
        location: address.suburb || address.city_district || address.town || '',
        street: address.road || address.street || '',
        city: address.city || address.town || address.village || address.county || '',
        country: address.country || ''
      });

      // Reload merchants with new location
      await this.loadMerchantList({ reset: true });

      this.$q.notify({
        message: this.$t('LocationUpdatedSuccessfully', {}, 'Location updated successfully. Reloading nearby merchants...'),
        color: 'positive',
        icon: 'location_on',
        timeout: 3000
      });
    },

    // Save location to card storage
    saveLocationToCard() {
      
      if (!this.card || !this.card.id) {
        return;
      }
      
      const locationData = {
        displayLocation: this.displayLocation,
        timestamp: new Date().toISOString()
      };
      
      const cardId = String(this.card.id);
      
      // CardStorage.setCardProperty(cardId, 'merchantLocation', locationData);
      
      // Verify it was saved
      // const verify = CardStorage.getCardProperty(cardId, 'merchantLocation');
    }
  },
  
  watch: {
    // Initialize map when dialog opens
    showLocationMapDialog(val) {
      if (val) {
        this.$nextTick(() => {
          this.initLocationMap()
        })
      } else {
        this.destroyLocationMap()
      }
    },
    selectedNFT(val) {
    },
    'selectedNFT.id'(val) {
      const nft = this.selectedMerchant?.auth_nfts?.find(item => item.id === val)
      const spendLimitSats = nft?.token?.spend_limit_sats
      if (spendLimitSats != null) {
        this.spendLimitInput = (Number(spendLimitSats) / 100000000).toFixed(8)
      }
    }
  }
}
</script>

<style lang="scss">
  @import "src/css/app-card.scss";
</style>

<style lang="scss" scoped>
  .location-info {
    transition: all 0.2s ease;
    border-radius: 8px;
    padding: 4px 8px;

    &:hover {
      background: rgba(25, 118, 210, 0.1);
    }
  }

  .location-search {
    background: white;
    border-radius: 14px;
    box-shadow: 0 4px 20px rgba(0, 0, 0, 0.15);

    :deep(.q-field__control) {
      border-radius: 14px;
    }
  }

  .body--dark {
    .location-search {
      background: #1d1d1d;
    }
  }

  .search-input-wrapper {
    background: transparent;
    border-radius: 14px;
    border: 1.5px solid;
    border-color: rgba(0, 0, 0, 0.12);
    transition: border-color 0.2s ease, box-shadow 0.2s ease;
    padding-left: 4px;

    &:focus-within {
      border-color: var(--q-primary);
      box-shadow: 0 0 0 2px color-mix(in srgb, var(--q-primary) 15%, transparent);
    }
  }

  .search-input-field {
    font-size: 13px;
  }

  .body--dark {
    .search-input-wrapper {
      border-color: rgba(255, 255, 255, 0.15);

      &:focus-within {
        border-color: var(--q-primary);
        box-shadow: 0 0 0 2px color-mix(in srgb, var(--q-primary) 20%, transparent);
      }
    }
  }
</style>
