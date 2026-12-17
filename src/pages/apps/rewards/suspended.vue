<template>
  <div
    id="app-container"
    class="sticky-header-container text-bow"
    :class="getDarkModeClass(darkMode)"
  >
    <header-nav
      class="apps-header"
      backnavpath="/apps"
      :title="$t('RewardsSuspendedTitle', {}, 'Rewards')"
    />

    <div class="q-px-lg q-pt-lg">
      <q-card
        flat
        class="q-pa-lg text-center br-15"
        :class="getDarkModeClass(darkMode)"
      >
        <q-icon
          name="lock_outline"
          size="56px"
          color="primary"
          class="q-mb-md"
        />
        <div class="text-h6 text-weight-bold q-mb-sm">
          {{ $t('RewardsSuspendedMessage', {}, 'Your Rewards access is suspended pending verification.') }}
        </div>
        <div class="text-body2 q-mb-lg" :class="darkMode ? 'text-grey-5' : 'text-grey-7'">
          {{ $t('RewardsSuspendedSupportMessage', {}, 'If you believe this is a mistake, contact support.') }}
        </div>
        <q-btn
          class="full-width"
          color="primary"
          no-caps
          rounded
          :label="$t('ContactSupport', {}, 'Contact Support')"
          @click="$router.push({ name: 'app-support' })"
        />
        <q-btn
          class="full-width q-mt-sm"
          flat
          no-caps
          rounded
          color="primary"
          :label="$t('Refresh', {}, 'Refresh')"
          :loading="checking"
          :disable="checking"
          @click="recheckStatus"
        />
      </q-card>

      <q-card
        v-if="fullValue"
        flat
        class="q-mt-md q-pa-md br-15"
        :class="getDarkModeClass(darkMode)"
      >
        <div class="text-caption q-mb-xs" :class="darkMode ? 'text-grey-5' : 'text-grey-7'">
          {{ displayLabel }}
        </div>
        <div class="row items-center no-wrap q-gutter-x-sm">
          <div class="col text-body2" style="word-break: break-all;">
            {{ displayValue }}
          </div>
          <q-btn
            flat
            round
            dense
            icon="content_copy"
            color="primary"
            :aria-label="$t('CopyToClipboard', {}, 'Copy to clipboard')"
            @click="copyValue"
          />
        </div>
      </q-card>
    </div>
  </div>
</template>

<script>
import { getMnemonic, Wallet } from 'src/wallet'
import { getWalletByNetwork } from 'src/wallet/chipnet'
import { shortenAddressForDisplay } from 'src/utils/address-utils'
import { getDarkModeClass } from 'src/utils/theme-darkmode-utils'
import HeaderNav from 'src/components/header-nav.vue'

export default {
  name: 'rewards-suspended',
  components: { HeaderNav },
  data () {
    return {
      address: '',
      walletHash: '',
      checking: false
    }
  },
  computed: {
    darkMode () {
      return this.$store.getters['darkmode/getStatus']
    },
    isChipnet () {
      return Boolean(this.$store.getters['global/isChipnet'])
    },
    fullValue () {
      return this.address || this.walletHash
    },
    displayValue () {
      return shortenAddressForDisplay(this.fullValue)
    },
    displayLabel () {
      if (this.address) {
        return this.$t('RewardsSuspendedAddressLabel', {}, 'Address')
      }
      return this.$t('RewardsSuspendedWalletIdLabel', {}, 'Wallet ID')
    }
  },
  mounted () {
    this.resolveIdentity()
  },
  methods: {
    getDarkModeClass,
    async resolveIdentity () {
      const wallet = this.$store.getters['global/getWallet']('bch')
      this.walletHash = wallet?.walletHash || ''
      const lastAddressIndex = Number(
        this.$store.getters['global/getLastAddressIndex']('bch')
      )
      const storedAddress = this.$store.getters['global/getAddress']('bch')
      if (Number.isFinite(lastAddressIndex) && lastAddressIndex > 0 && storedAddress) {
        this.address = storedAddress
        return
      }
      try {
        this.address = await this.deriveDisplayAddress(lastAddressIndex)
      } catch {
        this.address = ''
      }
    },
    async deriveDisplayAddress (lastAddressIndex) {
      const walletIndex = this.$store.getters['global/getWalletIndex']
      const vaultEntry = this.$store.getters['global/getVault']?.[walletIndex]
      const {
        isReadOnlyVaultEntry,
        loadReadOnlyWallet,
        buildReadOnlyWallet
      } = await import('src/lib/readonly-wallet')
      let walletForType = null
      if (isReadOnlyVaultEntry(vaultEntry)) {
        const readOnly = await loadReadOnlyWallet(walletIndex)
        if (!readOnly) return ''
        const wallets = buildReadOnlyWallet(readOnly)
        walletForType = wallets[this.isChipnet ? 'BCH_CHIP' : 'BCH'] || null
      } else {
        const mnemonic = await getMnemonic(walletIndex).catch(() => null)
        if (!mnemonic) return ''
        const wallet = new Wallet(mnemonic, 'BCH')
        walletForType = getWalletByNetwork(wallet, 'bch')
      }
      if (!walletForType?.getAddressSetAt) return ''
      const addressIndex = (
        Number.isFinite(lastAddressIndex) && lastAddressIndex > 0
          ? lastAddressIndex
          : 1
      )
      const addressSet = await walletForType.getAddressSetAt(addressIndex)
      return addressSet?.receiving || ''
    },
    async recheckStatus () {
      if (this.checking) return
      const walletHash = this.walletHash ||
        this.$store.getters['global/getWallet']('bch')?.walletHash
      if (!walletHash) return
      this.checking = true
      try {
        const suspended = await this.$store.dispatch(
          'global/ensureRewardsSuspensionStatus',
          { walletHash, force: true }
        )
        if (suspended === false) {
          const navigation = this.$router.replace({ name: 'app-rewards' })
          if (navigation && typeof navigation.catch === 'function') {
            navigation.catch(() => {})
          }
          return
        }
        this.$q.notify({
          message: suspended === true
            ? this.$t('RewardsSuspendedMessage', {}, 'Your Rewards access is suspended pending verification.')
            : this.$t('DataLoadError', {}, 'Unable to load data at the moment. Please try again later.'),
          timeout: 3000,
          color: suspended === true ? 'blue-9' : 'negative'
        })
      } finally {
        this.checking = false
      }
    },
    async copyValue () {
      try {
        await this.$copyText(this.fullValue)
        this.$q.notify({
          message: this.$t('CopiedToClipboard', {}, 'Copied to clipboard'),
          timeout: 1200,
          color: 'blue-9',
          icon: 'mdi-clipboard-check'
        })
      } catch {
        this.$q.notify({
          message: this.$t('CopyToClipboardFailed', {}, 'Failed to copy to clipboard'),
          timeout: 2000,
          color: 'negative'
        })
      }
    }
  }
}
</script>
