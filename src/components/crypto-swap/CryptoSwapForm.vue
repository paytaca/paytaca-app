<template>
  <div class="crypto-swap">
    <div class="tabs-wrapper q-mb-md" v-if="showTabs">
      <div class="crypto-swap-tabs" :class="getDarkModeClass(darkMode)">
        <button
          class="crypto-swap-tab"
          :class="[darkMode ? 'dark' : '', tabButtonClass('swap'), `theme-${theme}`]"
          :style="activeTab === 'swap' ? `background-color: ${getThemeColor()} !important; color: #fff !important;` : ''"
          @click="activeTab = 'swap'"
        >
          <q-icon name="mdi-swap-horizontal" size="18px" class="q-mr-xs"/>
          {{ $t('Swap') }}
        </button>
        <button
          class="crypto-swap-tab"
          :class="[darkMode ? 'dark' : '', tabButtonClass('history'), `theme-${theme}`]"
          :style="activeTab === 'history' ? `background-color: ${getThemeColor()} !important; color: #fff !important;` : ''"
          @click="activeTab = 'history'"
        >
          <q-icon name="mdi-history" size="18px" class="q-mr-xs"/>
          {{ $t('History') }}
        </button>
      </div>
    </div>

    <crypto-swap-history v-if="activeTab === 'history'" ref="history" />

    <template v-else>
      <q-card v-if="checkingPermission" class="br-15 pt-card-2" :class="getDarkModeClass(darkMode)">
        <q-card-section>
          <q-skeleton type="rect" height="300px" style="border-radius: 15px;" />
          <q-skeleton type="rect" height="140px" class="q-mt-md" style="border-radius: 15px;" />
          <div class="row q-py-md justify-center">
            <q-skeleton type="text" width="50%" />
          </div>
          <q-skeleton type="rect" height="50px" style="border-radius: 25px;" />
        </q-card-section>
      </q-card>
      <RampShiftForm
        v-else
        ref="shiftForm"
        mode="swap"
        :is-allowed="isAllowed"
        v-on:update:state="onStateChange"
        v-on:shift-created="onShiftCreated"
      />
    </template>
  </div>
</template>

<script>
import RampShiftForm from 'src/components/ramp/crypto/RampShiftForm.vue'
import CryptoSwapHistory from 'src/components/crypto-swap/CryptoSwapHistory.vue'
import { getDarkModeClass } from 'src/utils/theme-darkmode-utils'

let shiftPermission = null

function loadShiftPermission (axios) {
  if (!shiftPermission) {
    shiftPermission = axios
      .get('https://sideshift.ai/api/v2/permissions')
      .then(resp => Boolean(resp && resp.data && resp.data.createShift))
      .catch(() => {
        // Unknown answer: let the form surface the transport error instead of blocking
        shiftPermission = null
        return true
      })
  }
  return shiftPermission
}

export default {
  name: 'CryptoSwapForm',
  components: {
    RampShiftForm,
    CryptoSwapHistory
  },
  emits: ['update:state', 'created'],
  data () {
    return {
      checkingPermission: true,
      isAllowed: true,
      legState: 'form',
      createdEmitted: false,
      activeTab: 'swap'
    }
  },
  computed: {
    darkMode () {
      return this.$store.getters['darkmode/getStatus']
    },
    theme () {
      return this.$store.getters['global/theme']
    },
    showTabs () {
      return this.legState === 'form'
    }
  },
  methods: {
    getDarkModeClass,
    tabButtonClass (tab) {
      return this.activeTab === tab ? 'active-theme-btn' : ''
    },
    getThemeColor () {
      const themeMap = {
        'glassmorphic-blue': '#42a5f5',
        'glassmorphic-green': '#4caf50',
        'glassmorphic-gold': '#ffa726',
        'glassmorphic-red': '#f54270'
      }
      return themeMap[this.theme] || '#42a5f5'
    },
    async loadPermission () {
      const allowed = await loadShiftPermission(this.$axios)
      if (this.$.isUnmounted) return
      this.isAllowed = allowed
      this.checkingPermission = false
    },
    onStateChange (state) {
      this.legState = state
      this.$emit('update:state', state)
    },
    onShiftCreated () {
      if (this.createdEmitted) return
      this.createdEmitted = true
      this.$emit('created')
    },
    reset () {
      this.createdEmitted = false
      this.legState = 'form'
      this.activeTab = 'swap'
      if (this.$refs.shiftForm) this.$refs.shiftForm.reset()
    },
    async refresh () {
      shiftPermission = null
      await this.loadPermission()
      if (this.activeTab === 'history') {
        if (this.$refs.history) this.$refs.history.reload()
      } else if (this.$refs.shiftForm) {
        this.$refs.shiftForm.updateConvertionRate()
      }
    }
  },
  mounted () {
    this.loadPermission()
  }
}
</script>

<style lang="scss" scoped>
.tabs-wrapper {
  display: flex;
  justify-content: center;
  padding: 0 8px;
}

.crypto-swap-tabs {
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

.crypto-swap-tab {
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
  display: flex;
  align-items: center;
  justify-content: center;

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

.crypto-swap-tab.active-theme-btn {
  color: #fff !important;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.15);
}

.crypto-swap-tab.active-theme-btn.theme-glassmorphic-blue {
  background-color: #42a5f5 !important;
}

.crypto-swap-tab.active-theme-btn.theme-glassmorphic-gold {
  background-color: #ffa726 !important;
}

.crypto-swap-tab.active-theme-btn.theme-glassmorphic-green {
  background-color: #4caf50 !important;
}

.crypto-swap-tab.active-theme-btn.theme-glassmorphic-red {
  background-color: #f54270 !important;
}

.crypto-swap-tab.active-theme-btn.dark {
  color: #fff !important;
  box-shadow: 0 2px 12px rgba(0, 0, 0, 0.3);
}

.crypto-swap-tab.active-theme-btn.theme-glassmorphic-blue:hover {
  background-color: #1e88e5 !important;
}

.crypto-swap-tab.active-theme-btn.theme-glassmorphic-gold:hover {
  background-color: #fb8c00 !important;
}

.crypto-swap-tab.active-theme-btn.theme-glassmorphic-green:hover {
  background-color: #43a047 !important;
}

.crypto-swap-tab.active-theme-btn.theme-glassmorphic-red:hover {
  background-color: #e91e63 !important;
}
</style>
