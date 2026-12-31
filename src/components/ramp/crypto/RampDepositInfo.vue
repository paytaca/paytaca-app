<template>
  <div
    class="br-15 q-pt-sm q-mx-md text-bow"
    :class="getDarkModeClass(darkMode)"
    v-if="isloaded"
  >
    <div v-if="!sendBCH">
      <div v-if="!shiftExpired">
        <div class="text-center justify-center text-h6">
          <i18n-t keypath="PleaseSendExactlyTo" scope="global">
            <template #amount>
              <br>
              <b style="letter-spacing: 1px;">
                <span class="text-grad">{{ formatAmount(shiftInfo.shift_info.deposit.amount) }} {{ shiftInfo.shift_info.deposit.coin }}</span>
              </b>
            </template>
          </i18n-t>
        </div>

        <div class="row q-pt-sm">
          <div class="col qr-code-container">
            <div class="col q-pl-sm q-pr-sm q-pt-md">
              <div class="row text-center">
                <div class="col row justify-center q-pt-md" @click="copyToClipboard(shiftInfo.shift_info.deposit.address)">
                  <img :src="iconSrc(shiftInfo.shift_info.deposit.icon)" style="background: white;" class="receive-icon-asset" alt="">
                  <qr-code border-width="5px" :border-color="themeColor" :text="depositAddress" :size="200" class="q-mb-sm"></qr-code>
                </div>
              </div>
            </div>
          </div>
        </div>
        <div class="row">
          <div class="col copy-address-container" :style="`width: ${maxWidth - 80}px`" @click="copyToClipboard(shiftInfo.shift_info.deposit.address)">
            <span class="qr-code-text text-weight-light text-center">
              <div style="letter-spacing: 1px" class="pt-label" :class="getDarkModeClass(darkMode)">
                {{ shiftInfo.shift_info.deposit.address }}
                <p class="text-caption q-pt-sm" style="margin-top: 7px;">
                  <q-btn
                    outline
                    no-caps
                    class="br-15"
                    color="grey-6"
                    icon="content_copy"
                    padding="xs md"
                    :label="$t('ClickToCopyAddress')"                    
                  />
                </p>
              </div>
            </span>
          </div>
        </div>
        <div class="text-center q-pt-md text-h2 text-grad text-weight-bold">
          {{ countDown }}
        </div>
        <div class="text-center q-pt-md sm-font-size">
          <span>{{ $t('SendBeforeTimerEnds') }}</span>
        </div>
      </div>

      <div class="text-center" v-if="shiftExpired">
        <div class="q-pt-md text-h2 text-red-5 q-py-lg">
          {{ $t('Expired') }}
        </div>
        <div class="q-pt-lg q-mx-lg">
          <q-btn rounded class="button full-width" :label="$t('TryAgain')" @click="$emit('retry')"></q-btn>
        </div>
      </div>
    </div>
    <div v-if="sendBCH">
      <div v-if="processing">
        <div class="text-center text-h5 q-px-lg send-bch-messages">
          <i18n-t keypath="SendingBchTo" scope="global">
            <template #amount>
              <span class="text-weight-bold text-grad">{{ formatAmount(shiftInfo.shift_info.deposit.amount) }} BCH</span>
            </template>
            <template #address>
              <span class="text-grad">{{ shiftInfo.shift_info.settle.address }}</span>
            </template>
          </i18n-t>
        </div>
        <div class="row justify-center q-py-lg">
          <ProgressLoader />
        </div>
      </div>
      <div v-if="!sendFailed && !processing">
        <div class="text-center text-h5 q-px-lg send-bch-messages">
          <q-icon class="button button-text-primary q-pb-sm" size="80px" name="sym_o_check_circle"/>
          <div>
            <i18n-t keypath="BchSentAmount" scope="global">
              <template #amount>
                <span class="text-weight-bold text-grad">{{ formatAmount(shiftInfo.shift_info.deposit.amount) }} BCH</span>
              </template>
            </i18n-t>
          </div>
        </div>
        <div class="q-pt-lg text-center">
          <q-btn rounded class="button full-width" :label="$t('Back')" @click="$emit('done')"></q-btn>
        </div>
      </div>
      <div v-if="sendFailed && !processing">
        <div class="text-center text-h5 q-px-lg send-bch-messages">
          {{ $t('SorryFailedToSendBch') }}
        </div>
        <div class="q-pt-lg text-center">
          <q-btn rounded class="button full-width" :label="$t('TryAgain')" @click="$emit('retry')"></q-btn>
        </div>
      </div>
    </div>
  </div>
</template>
<script>
import ProgressLoader from 'src/components/ProgressLoader.vue'
import { getMnemonic, Wallet } from 'src/wallet'
import {
  generateReceivingAddress,
  getDerivationPathForWalletType
} from 'src/utils/address-generation-utils'
// import { getMnemonic, Wallet } from '../../../wallet'
// import { getMemoedVNodeCall } from '@vue/compiler-core'
// import { getNetwork } from '@ethersproject/networks'
import { getDarkModeClass } from 'src/utils/theme-darkmode-utils'
import { iconSrc } from 'src/utils/encoding'
import { formatWithLocale } from 'src/utils/denomination-utils'
import { getChangeAddress } from 'src/utils/send-page-utils'

export default {
  data () {
    return {
      shiftInfo: {},
      countDown: '',
      shiftExpired: false,
      sendBCH: false,
      processing: false,
      sendFailed: false,
      depositAddress: '',
      state: '',
      baseUrl: process.env.ANYHEDGE_BACKEND_BASE_URL,
      error: false,
      isloaded: false,
      maxWidth: this.$q.screen.width,
      countDownInterval: null
    }
  },
  props: {
    shiftData: Object,
    refundAddress: {
      type: String,
      default: ''
    },
    type: {
      type: String,
      default: 'created'
    },
    redirectOnManual: {
      type: Boolean,
      default: false
    }
  },
  emits: ['retry', 'done', 'sent', 'redirect'],
  components: {
    ProgressLoader
  },
  computed: {
    darkMode () {
      return this.$store.getters['darkmode/getStatus']
    },
    theme () {
      return this.$store.getters['global/theme']
    },
    themeColor () {
      const themeMap = {
        'glassmorphic-blue': '#2196F3',
        'glassmorphic-green': '#4CAF50',
        'glassmorphic-gold': '#FF9800',
        'glassmorphic-red': '#E91E63'
      }
      return themeMap[this.theme] || '#2196F3'
    },
  },
  methods: {
    iconSrc,
    getDarkModeClass,
    formatAmount (value) {
      if (value === '' || value === null || value === undefined) return ''
      return formatWithLocale(value, { max: 8 })
    },
    copyToClipboard (value) {
      this.$copyText(value)
      this.$q.notify({
        message: this.$t('CopiedToClipboard'),
        timeout: 800,
        color: 'blue-9',
        icon: 'mdi-clipboard-check'
      })
    },
    getNetwork (info) {
      const network = info.shift_info.deposit.network.toLowerCase()
      const coin = info.shift_info.deposit.coin.toLowerCase()
      //check ethereum
      if (network === 'ethereum' && coin !== 'eth') {
        return 'ERC-20'
      } else if (network === 'tron' && coin !== 'trx') {
        return 'TRC-20'
      } else if (network === 'bsc' && coin !== 'bnb') {
        return 'BEP-20'
      } else {
        return network.toUpperCase()
      }
    },
    countingDown () {
      const vm = this

      const expire = vm.shiftInfo.shift_info.shift_expiration
      const expireDate = new Date(expire).getTime()

      this.countDownInterval = setInterval(() => {
        const now = new Date().getTime()
        // find distance
        const distance = expireDate - now

        const minutes = Math.floor((distance % (1000 * 60 * 60)) / (1000 * 60))
        let seconds = Math.floor((distance % (1000 * 60)) / 1000)
        if (seconds.toString().length < 2) {
          seconds = '0' + seconds
        }

        vm.countDown = minutes + ':' + seconds

        if (distance < 0) {
          clearInterval(this.countDownInterval)
          vm.countDown = this.$t('Expired')
          vm.shiftExpired = true
        }
      }, 1000)
    },
    async sendingBCH () {
      const vm = this
      vm.processing = true
      vm.sendFailed = false
      let sent = false
      try {
        const mnemonic = await getMnemonic(vm.$store.getters['global/getWalletIndex']).catch(() => null)
        if (!mnemonic) throw new Error('Wallet unavailable')
        const wallet = new Wallet(mnemonic)
        const amount = parseFloat(vm.shiftInfo.shift_info.deposit.amount)
        const changeAddress = await getChangeAddress('bch', { isChipnet: wallet.BCH.isChipnet })
        const result = await wallet.BCH.sendBch(amount, vm.shiftInfo.shift_info.deposit.address, changeAddress)
        if (result && result.success) {
          sent = true
        } else {
          vm.sendFailed = true
          vm.expireShift()
        }
      } catch (error) {
        console.error(error)
        vm.sendFailed = true
        vm.expireShift()
      } finally {
        vm.processing = false
      }
      if (sent) {
        vm.$emit('sent', vm.shiftData)
      }
    },
    async expireShift () {
      const vm = this
      const shiftId = vm.shiftData?.shift_id
      if (!shiftId) return
      try {
        await vm.$axios.post(
          vm.baseUrl + '/ramp/expire',
          {
            shift_id: shiftId
          }
        )
      } catch (error) {
        console.error(error)
      }
    }
  },
  async mounted () {
    const vm = this

    vm.shiftInfo = vm.shiftData    

    vm.depositAddress = vm.shiftInfo.shift_info.deposit.address
    vm.state = vm.type
    if (vm.state === 'created') {
      if (vm.redirectOnManual && vm.shiftInfo.shift_info.deposit.coin !== 'BCH') {
        vm.$emit('redirect', vm.shiftData)
        return
      }
      const addressIndex = vm.$store.getters['global/getLastAddressIndex']('bch')
      const validAddressIndex = typeof addressIndex === 'number' && addressIndex >= 0 ? addressIndex : 0
      const bchAddress = await generateReceivingAddress({
        walletIndex: vm.$store.getters['global/getWalletIndex'],
        derivationPath: getDerivationPathForWalletType('bch'),
        addressIndex: validAddressIndex,
        isChipnet: vm.$store.getters['global/isChipnet']
      })

      if (vm.shiftInfo.shift_info.deposit.coin === 'BCH' && bchAddress && vm.refundAddress === bchAddress) {
        vm.sendBCH = true
        vm.processing = true
        vm.isloaded = true
        await vm.sendingBCH()
      } else if (vm.redirectOnManual) {
        vm.$emit('redirect', vm.shiftData)
      } else {
        vm.isloaded = true
        vm.countingDown()
      }
    } else if (vm.state === 'history') {
      if (this.shiftData.shift_status === 'expired') {
        vm.shiftExpired = true
      } else {
        vm.countingDown()
      }
      vm.isloaded = true
    } else {
      vm.isloaded = true
    }
  },
  beforeUnmount () {
    clearInterval(this.countDownInterval)
  }
}
</script>
<style lang="scss" scoped>
  .qr-code-container {
    padding-left: 10px;
    padding-right: 10px;

  }
  .qr-code-text {
    font-size: 18px;
    color: #000;
  }
  .receive-icon-asset {
    position: absolute;
    margin-top: 120px;
    border-radius: 50%;
    padding: 4px;
    height: 50px;
    width: 50px;
    border-radius: 50%;
    z-index: 1000;
  }
  .copy-address-container {
    padding: 20px 40px 0px 40px;
    overflow-wrap: break-word;
  }
  .send-bch-messages {
    margin-top: 100px;
    font-size: 20px;
    overflow-wrap: break-word;
    white-space: normal;
    word-break: break-word;
  }
</style>
