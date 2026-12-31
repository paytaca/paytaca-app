<template>
  <div
    class="q-mx-md q-pt-sm text-bow"
    :class="getDarkModeClass(darkMode)"
    v-if="isloaded && !networkError"
  >
    <div class="q-pb-lg">
      <RampShiftInfo
        class="q-pb-md"
        :info="rampData"
      />
    </div>
  </div>
  <div class="row justify-center q-py-lg text-center" style="margin-top: 100px" v-if="!isloaded">
    <div>
      <div v-if="creatingShift" class="text-h6 text-grad text-center">
        {{ $t('ProcessingOrder') }}
      </div>
      <ProgressLoader />
    </div>    
  </div>
  <div class="col q-mt-sm pt-internet-required" v-if="networkError">
    <div class="q-px-lg">{{error_msg }} &#128533;</div>
    <div class="q-pt-lg text-center">
      <q-btn color="blue-9" :label="$t('TryAgain')" @click="retry"></q-btn>
    </div>
    <div class="q-pt-md text-center">
      <q-btn flat color="grey-7" :label="$t('Close')" @click="$emit('close')"></q-btn>
    </div>
  </div>
  <DragSlide
    :style="{
      position: 'fixed',
      bottom: 0,
      left: 0,
      right: 0,
      zIndex: 1500,
    }"
    @swiped="dataConfirmed"
    :text="$t('SwipeToConfirmLower')"
    v-if="!networkError && state === 'confirmation'"
  />
</template>
<script>
import { getMnemonic, Wallet } from 'src/wallet'
import ProgressLoader from 'src/components/ProgressLoader.vue'
import DragSlide from 'src/components/drag-slide.vue'
import RampShiftInfo from './RampShiftInfo.vue'
import { getDarkModeClass } from 'src/utils/theme-darkmode-utils'
import {
  generateReceivingAddress,
  getDerivationPathForWalletType
} from 'src/utils/address-generation-utils'

export default {
  data () {
    return {
      isloaded: false,
      networkError: false,
      rampData: {},
      shiftData: {
        hello: 'world'
      },
      state: '',
      baseUrl: process.env.ANYHEDGE_BACKEND_BASE_URL,
      error_msg: '',
      creatingShift: false
    }
  },
  emits: ['close', 'confirmed'],
  components: {
    ProgressLoader,
    DragSlide,
    RampShiftInfo
  },
  props: {
    info: Object,
    type: String
  },
  computed: {
    darkMode () {
      return this.$store.getters['darkmode/getStatus']
    },
    theme () {
      return this.$store.getters['global/theme']
    }
  },
  methods: {
    getDarkModeClass,
    rampType () {
      const vm = this
      if (vm.rampData.settle.coin === 'BCH') {
        return 'on'
      } else if (vm.rampData.deposit.coin === 'BCH') {
        return 'off'
      }
      return 'swap'
    },
    async getIPAddr () {
      const vm = this
      const IPurl = 'https://api.ipify.org?format=json'
      const test = await vm.$axios.get(IPurl).catch(function () {
        return null
      })
      if (test && test.status !== 500) {
        return test.data.ip
      } else {
        return null
      }
    },
    fail (message) {
      const vm = this
      vm.error_msg = message
      vm.networkError = true
      vm.isloaded = true
      vm.creatingShift = false
    },
    retry () {
      return this.dataConfirmed()
    },
    async createShift () {
      const vm = this
      vm.isloaded = false
      vm.creatingShift = true
      vm.networkError = false
      vm.error_msg = ''

      const ip = await this.getIPAddr()
      if (!ip) {
        vm.fail(vm.$t('RampConnectionError', {}, "Couldn't connect to the internet. Check your connection and try again."))
        return
      }

      const mnemonic = await getMnemonic(vm.$store.getters['global/getWalletIndex']).catch(() => null)
      if (!mnemonic) {
        vm.fail(vm.$t('RampWalletUnavailable', {}, 'Could not access your wallet. Please try again.'))
        return
      }
      const wallet = new Wallet(mnemonic)

      const walletHash = wallet.BCH.getWalletHash()

      // Generate BCH address dynamically
      const addressIndex = vm.$store.getters['global/getLastAddressIndex']('bch')
      const validAddressIndex = typeof addressIndex === 'number' && addressIndex >= 0 ? addressIndex : 0
      const bchAddress = await generateReceivingAddress({
        walletIndex: vm.$store.getters['global/getWalletIndex'],
        derivationPath: getDerivationPathForWalletType('bch'),
        addressIndex: validAddressIndex,
        isChipnet: vm.$store.getters['global/isChipnet']
      })

      if (!bchAddress) {
        vm.fail(vm.$t('FailedToGenerateAddress', {}, 'Failed to generate address'))
        return
      }

      let info = {
        deposit: vm.rampData.deposit,
        settle: vm.rampData.settle,
        amount: parseFloat(vm.rampData.depositAmount).toFixed(8),
        refund_address: vm.rampData.refundAddress,
        settle_address: vm.rampData.settleAddress,
        ramp_settings: {
          type: vm.rampType(),
          user_ip: ip,
          wallet_hash: walletHash,
          bch_address: bchAddress
        }
      }

      const response = await vm.$axios.post(
        vm.baseUrl + '/ramp/shift',
        info
      ).catch(function (err) {
        if (!err || !err.response) {
          vm.fail(vm.$t('RampBackendUnreachable', {}, "Couldn't reach our server. Check your internet connection and try again."))
        } else {
          const body = err.response.data || {}
          vm.fail(body.message || (body.error && body.error.message) || vm.$t('RampShiftCreationFailed', {}, "Our server couldn't create the exchange order. Please try again."))
        }
        return null
      })

      if (!response) return

      if ('error' in response.data && response.data.error) {
        const rawMsg = String(response.data.error.message || '')
        const errorMsg = rawMsg.toLowerCase()
        if (errorMsg.includes('invalid refund') || errorMsg.includes('refunddestination')) {
          vm.fail(vm.$t('RampInvalidAddressErrMsg1'))
        } else if (errorMsg.includes('invalid receiving') || errorMsg.includes('settle_address')) {
          vm.fail(vm.$t('RampInvalidAddressErrMsg2'))
        } else {
          vm.fail(rawMsg || vm.$t('RampShiftCreationFailed', {}, "Our server couldn't create the exchange order. Please try again."))
        }
        return
      }

      vm.shiftData = response.data
    },
    async dataConfirmed () {
      const vm = this
      if (vm.creatingShift) return
      try {
        await vm.createShift()
      } catch {
        vm.fail(vm.$t('RampShiftCreationFailed', {}, "Our server couldn't create the exchange order. Please try again."))
      } finally {
        vm.isloaded = true
        vm.creatingShift = false
      }

      if (!vm.networkError) {
        vm.$emit('confirmed', vm.shiftData)
      }
    }
  },
  async mounted () {
    const vm = this

    vm.rampData = vm.info
    vm.state = vm.type
    vm.isloaded = true
  }
}
</script>
<style lang="scss" scoped>
.text-nowrap {
  white-space: nowrap;
}
.text-subtitle1 {
  font-size: 14px;
}
.pt-internet-required {
  text-align: center;
  width: 100%;
  font-size: 24px;
  padding: 30px;
  color: gray;
}
.md-font-size {
  font-size: medium;
}
</style>
