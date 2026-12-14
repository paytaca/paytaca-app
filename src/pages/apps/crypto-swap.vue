<template>
  <q-pull-to-refresh
    id="app-container"
    :class="getDarkModeClass(darkMode)"
    @refresh="refreshPage"
  >
    <header-nav
      :title="$t('CryptoSwap', {}, 'Crypto Swap')"
      backnavpath="/"
      class="apps-header"
    />

    <div class="q-pa-md text-bow" :class="getDarkModeClass(darkMode)">
      <crypto-swap-form ref="swapForm" />
    </div>
  </q-pull-to-refresh>
</template>

<script>
import { getDarkModeClass } from 'src/utils/theme-darkmode-utils'
import HeaderNav from 'src/components/header-nav'
import CryptoSwapForm from 'src/components/crypto-swap/CryptoSwapForm.vue'

export default {
  name: 'CryptoSwapPage',
  components: {
    HeaderNav,
    CryptoSwapForm
  },
  computed: {
    darkMode () {
      return this.$store.getters['darkmode/getStatus']
    }
  },
  methods: {
    getDarkModeClass,
    async refreshPage (done = () => {}) {
      try {
        if (this.$refs.swapForm) await this.$refs.swapForm.refresh()
      } finally {
        done()
      }
    }
  },
  created () {
    if (this.$store.getters['global/isChipnet']) {
      this.$router.replace({ name: 'transaction-index' })
    }
  }
}
</script>
