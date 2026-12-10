<template>
  <div id="app-container" class="cash-in-swap-page text-bow" :class="getDarkModeClass(darkMode)">
    <header-nav
      :title="$t('CashIn.ConvertToBCH', {}, 'Convert to BCH')"
      backnavpath="/"
    />

    <div class="content-container q-pa-lg">
      <cash-in-swap />
    </div>
  </div>
</template>

<script>
import { getDarkModeClass } from 'src/utils/theme-darkmode-utils'
import HeaderNav from 'src/components/header-nav'
import CashInSwap from 'src/components/cash-in/CashInSwap.vue'

export default {
  name: 'CashInSwapPage',
  components: {
    HeaderNav,
    CashInSwap
  },
  computed: {
    darkMode () {
      return this.$store.getters['darkmode/getStatus']
    }
  },
  methods: {
    getDarkModeClass
  },
  created () {
    if (this.$store.getters['global/isChipnet']) {
      this.$router.replace({ name: 'transaction-index' })
    }
  }
}
</script>

<style lang="scss">
/* Unscoped to ensure it applies properly */
#app-container.cash-in-swap-page {
  height: 100vh !important;
  overflow-y: auto !important;
  overflow-x: hidden !important;
  display: block !important;
  padding-bottom: 80px;

  .header-nav-wrapper {
    position: -webkit-sticky !important;
    position: sticky !important;
    top: 0 !important;
    z-index: 1000 !important;
  }
}

#app-container.cash-in-swap-page .content-container {
  max-width: 800px;
  margin: 0 auto;
}
</style>
