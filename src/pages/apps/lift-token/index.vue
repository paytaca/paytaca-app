<template>
  <div id="app-container" class="sticky-header-container lift-token-main" :class="getDarkModeClass(darkMode)">
    <header-nav
      class="apps-header header-nav"
      backnavpath="/apps"
      :title="`LIFT ${this.$t('Token')}`"
      id="header-nav"
    />

    <!-- Loading state with skeletons -->
    <template v-if="isLoading">
      <!-- Skeleton Tabs -->
      <div class="tabs-wrapper q-mt-sm q-mb-sm">
        <div
          class="lift-token-tabs q-pa-xs"
          :class="getDarkModeClass(darkMode)"
        >
          <q-skeleton
            type="rect"
            width="100px"
            height="40px"
            class="skeleton-tab"
            :class="getDarkModeClass(darkMode)"
          />
          <q-skeleton
            type="rect"
            width="130px"
            height="40px"
            class="skeleton-tab"
            :class="getDarkModeClass(darkMode)"
          />
          <q-skeleton
            type="rect"
            width="110px"
            height="40px"
            class="skeleton-tab"
            :class="getDarkModeClass(darkMode)"
          />
        </div>
      </div>

      <!-- Skeleton Content - About Tab Style -->
      <div style="display: flex; flex-direction: column; height: 100%; overflow-y: auto; padding: 16px;">
        <!-- Logo Circle -->
        <div class="text-center q-mb-md">
          <q-skeleton
            type="circle"
            size="160px"
            style="margin: 0 auto;"
            :class="getDarkModeClass(darkMode)"
          />
        </div>

        <!-- Title -->
        <div class="text-center q-mb-xs">
          <q-skeleton
            type="text"
            width="160px"
            height="32px"
            style="margin: 0 auto;"
            :class="getDarkModeClass(darkMode)"
          />
        </div>

        <!-- Tagline -->
        <div class="text-center q-mb-md">
          <q-skeleton
            type="text"
            width="280px"
            height="20px"
            style="margin: 0 auto;"
            :class="getDarkModeClass(darkMode)"
          />
        </div>

        <!-- CTA Buttons -->
        <div class="text-center q-mb-lg">
          <q-skeleton
            type="rect"
            width="320px"
            height="56px"
            class="skeleton-btn q-mb-sm"
            style="margin: 0 auto 12px;"
            :class="getDarkModeClass(darkMode)"
          />
          <q-skeleton
            type="rect"
            width="320px"
            height="48px"
            class="skeleton-btn"
            style="margin: 0 auto;"
            :class="getDarkModeClass(darkMode)"
          />
        </div>

        <!-- Expanded "What is LIFT" section -->
        <div class="q-mb-md">
          <q-skeleton type="rect" width="100%" height="56px" class="rounded-badge q-mb-sm" :class="getDarkModeClass(darkMode)" />
          <q-skeleton type="text" width="100%" height="16px" class="q-mb-xs" :class="getDarkModeClass(darkMode)" />
          <q-skeleton type="text" width="95%" height="16px" class="q-mb-xs" :class="getDarkModeClass(darkMode)" />
          <q-skeleton type="text" width="90%" height="16px" :class="getDarkModeClass(darkMode)" />
        </div>

        <!-- Collapsed section headers -->
        <div class="q-mb-md" v-for="n in 5" :key="`skeleton-section-${n}`">
          <q-skeleton type="rect" width="100%" height="56px" class="rounded-badge" :class="getDarkModeClass(darkMode)" />
        </div>

        <!-- Bottom CTA card -->
        <div class="q-mb-md text-center">
          <q-skeleton type="text" width="200px" height="24px" class="q-mb-sm" style="margin: 0 auto;" :class="getDarkModeClass(darkMode)" />
          <q-skeleton type="rect" width="240px" height="48px" class="skeleton-btn q-mb-sm" style="margin: 0 auto 12px;" :class="getDarkModeClass(darkMode)" />
          <q-skeleton type="rect" width="280px" height="44px" class="skeleton-btn" style="margin: 0 auto;" :class="getDarkModeClass(darkMode)" />
        </div>
      </div>
    </template>

    <template v-else>
      <!-- Fixed Tabs -->
      <div
        class="tabs-wrapper q-mt-sm q-mb-sm pt-header"
        :class="getDarkModeClass(darkMode)"
        id="fixed-tabs-wrapper"
      >
        <div
          class="lift-token-tabs q-pa-xs"
          :class="getDarkModeClass(darkMode)"
        >
          <button
            class="lift-token-tab"
            :class="[
              darkMode ? 'dark' : '',
              sectionTabButtonClass('about'),
              `theme-${theme}`
            ]"
            :style="sectionTab === 'about' ? `background-color: ${getThemeColor()} !important; color: #fff !important;` : ''"
            @click="sectionTab = 'about'"
          >
            {{ $t('About') }}
          </button>
          <button
            class="lift-token-tab"
            :class="[
              darkMode ? 'dark' : '',
              sectionTabButtonClass('reserves'),
              `theme-${theme}`
            ]"
            :style="sectionTab === 'reserves' ? `background-color: ${getThemeColor()} !important; color: #fff !important;` : ''"
            @click="sectionTab = 'reserves'"
          >
            {{ $t('Reservations') }}
          </button>
          <button
            class="lift-token-tab"
            :class="[
              darkMode ? 'dark' : '',
              sectionTabButtonClass('purchases'),
              `theme-${theme}`
            ]"
            :style="sectionTab === 'purchases' ? `background-color: ${getThemeColor()} !important; color: #fff !important;` : ''"
            @click="sectionTab = 'purchases'"
          >
            {{ $t('Purchases') }}
          </button>
        </div>
      </div>

      <!-- Content Panels -->
        <q-tab-panels
          animated
          v-model="sectionTab"
        class="text-bow tab-panels-wrapper"
          :class="getDarkModeClass(darkMode)"
        >
        <q-tab-panel name="about" class="q-pa-none tab-panel-content">
            <about-tab-panel
              :dark-mode="darkMode"
              :theme="theme"
              :liftSwapContractAddress="liftSwapContractAddress"
              @navigate-to-buy="retrieveData().then(() => sectionTab = 'purchases')"
            />
          </q-tab-panel>

        <q-tab-panel name="reserves" class="q-pa-none tab-panel-content">
            <reservations-tab-panel
              :reservationsList="reservationsList"
              :liftSwapContractAddress="liftSwapContractAddress"
              @on-successful-purchase="retrieveData"
            />
          </q-tab-panel>

        <q-tab-panel name="purchases" class="q-pa-none tab-panel-content">
            <purchases-tab-panel
              :purchasesList="purchasesList"
              :liftSwapContractAddress="liftSwapContractAddress"
            />
          </q-tab-panel>
        </q-tab-panels>
    </template>
  </div>
</template>

<script>
import {
  getDarkModeClass,
} from "src/utils/theme-darkmode-utils";
import {
  getContractAddressApi,
  getPurchasesData,
  getReservationsData,
  syncReservationPublicKeys,
} from "src/utils/engagementhub-utils/lift-token";

import HeaderNav from "src/components/header-nav.vue";
import AboutTabPanel from "src/components/lift-token/AboutTabPanel.vue";
import ReservationsTabPanel from "src/components/lift-token/ReservationsTabPanel.vue";
import PurchasesTabPanel from "src/components/lift-token/PurchasesTabPanel.vue";

export default {
  name: "LiftTokenPage",

  components: {
    HeaderNav,
    AboutTabPanel,
    ReservationsTabPanel,
    PurchasesTabPanel,
  },

  data() {
    return {
      isLoading: true,
      sectionTab: "about",
      liftSwapContractAddress: "",

      reservationsList: [],
      purchasesList: [],
    };
  },

  computed: {
    darkMode() {
      return this.$store.getters["darkmode/getStatus"];
    },
    theme() {
      return this.$store.getters["global/theme"];
    },
  },

  methods: {
    getDarkModeClass,
    
    getThemeColor() {
      const themeColors = {
        'glassmorphic-blue': '#42a5f5',
        'glassmorphic-gold': '#ffa726',
        'glassmorphic-green': '#4caf50',
        'glassmorphic-red': '#f54270'
      }
      return themeColors[this.theme] || themeColors['glassmorphic-blue']
    },
    
    sectionTabButtonClass(tabName) {
      return {
        'active-theme-btn': this.sectionTab === tabName
      }
    },


    async retrieveData() {
      this.isLoading = true;

      const results = await Promise.allSettled([
        getReservationsData(),
        getPurchasesData(),
        getContractAddressApi(),
      ]);
      this.reservationsList = results[0].value;
      this.purchasesList = results[1].value;
      this.liftSwapContractAddress = results[2].value;

      // work in background
      // update the public keys of reservations if they are empty
      if (this.reservationsList.length > 0) {
        const walletIndex = this.$store.getters['global/getWalletIndex']
        syncReservationPublicKeys(this.reservationsList, walletIndex)
          .catch(error => console.error('Failed to sync reservation public keys:', error))
      }

      this.isLoading = false;
    },
  },

  async mounted() {
    this.$store.dispatch("market/updateAssetPrices", { customCurrency: "USD" });
    await this.retrieveData();

    const headerNav = document.getElementById('header-nav')
    const fixedTabsWrapper = document.getElementById('fixed-tabs-wrapper')
    fixedTabsWrapper.style.top = `${headerNav.clientHeight}px`
  },
};
</script>

<style lang="scss" scoped>
.tabs-wrapper {
  display: flex;
  justify-content: center;
  padding: 0 clamp(20px, 5vw, 32px);
  flex-shrink: 0;
  width: 100%;
  box-sizing: border-box;
  position: sticky;
  z-index: 100;
}

.tab-panels-wrapper {
  background-color: transparent !important;
  flex: 1;
  overflow: hidden;
  min-height: 0;
  height: 100%;
}

.tab-panel-content {
  height: 100%;
  position: relative;
  min-height: 0;
  display: flex;
  flex-direction: column;
}

.lift-token-tabs {
  display: inline-flex;
  gap: clamp(4px, 1.5vw, 8px);
  background-color: rgb(242, 243, 252);
  border-radius: 24px;
  padding: 4px;
  max-width: 100%;
  box-sizing: border-box;
  
  &.dark {
    background-color: rgba(255, 255, 255, 0.1);
  }
}

.lift-token-tab {
  min-width: clamp(90px, 25vw, 120px);
  height: 40px;
  border-radius: 20px;
  border: none;
  color: #4C4F4F;
  background-color: transparent;
  outline: 0;
  cursor: pointer;
  transition: all 0.3s;
  font-weight: 500;
  font-size: clamp(12px, 3vw, 14px);
  padding: 0 clamp(12px, 4vw, 20px);
  flex: 1 1 auto;
  
  &:hover:not(.active-theme-btn) {
    background-color: rgba(0, 0, 0, 0.05);
  }
  
  &.dark {
    color: rgba(255, 255, 255, 0.7);
    
    &:hover:not(.active-theme-btn) {
      background-color: rgba(255, 255, 255, 0.08);
    }
  }
}

// Theme-based active button styles
.lift-token-tab.active-theme-btn {
  color: #fff !important;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.15);
}

.lift-token-tab.active-theme-btn.theme-glassmorphic-blue {
  background-color: #42a5f5 !important;
}

.lift-token-tab.active-theme-btn.theme-glassmorphic-gold {
  background-color: #ffa726 !important;
}

.lift-token-tab.active-theme-btn.theme-glassmorphic-green {
  background-color: #4caf50 !important;
}

.lift-token-tab.active-theme-btn.theme-glassmorphic-red {
  background-color: #f54270 !important;
}

// Dark mode active button
.lift-token-tab.active-theme-btn.dark {
  color: #fff !important;
  box-shadow: 0 2px 12px rgba(0, 0, 0, 0.3);
}

// Active button hover effects - slightly darken
.lift-token-tab.active-theme-btn.theme-glassmorphic-blue:hover {
  background-color: #1e88e5 !important;
}

.lift-token-tab.active-theme-btn.theme-glassmorphic-gold:hover {
  background-color: #fb8c00 !important;
}

.lift-token-tab.active-theme-btn.theme-glassmorphic-green:hover {
  background-color: #43a047 !important;
}

.lift-token-tab.active-theme-btn.theme-glassmorphic-red:hover {
  background-color: #e91e63 !important;
}

// Skeleton loaders
.skeleton-tab {
  border-radius: 20px;
}

.rounded-badge {
  border-radius: 12px;
}

.skeleton-btn {
  border-radius: 20px;
}

.info-section {
  font-size: 0.875rem;
  line-height: 1.3;
}
</style>
