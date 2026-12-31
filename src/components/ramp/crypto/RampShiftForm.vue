<template>
  <QrScanner
    v-model="showQrScanner"
    @decode="onScannerDecode"
  />
  <div
    class="q-mb-lg text-bow"
    :class="getDarkModeClass(darkMode)"
    v-if="isloaded && state === 'form' && !error && isAllowed"
  >
    <q-card class="br-15 pt-card-2" :class="getDarkModeClass(darkMode)">
      <q-card-section>
        <div class="swap-stack">
          <div
            class="swap-panel"
            :class="[getDarkModeClass(darkMode), { 'swap-panel--active': activeAmountField === 'deposit' }]"
          >
            <div class="swap-panel-header">
              <span class="swap-panel-title">{{ $t('YouSend', {}, 'You send') }}</span>
              <span v-if="deposit.coin === 'BCH'" class="swap-panel-balance">
                {{ $t('Balance') }}: {{ bchBalance }}
              </span>
            </div>

            <div class="swap-panel-body">
              <button
                type="button"
                class="asset-chip token-chip"
                :class="{ 'asset-chip--static': isFromBCH && mode !== 'swap' }"
                :disabled="isFromBCH && mode !== 'swap'"
                @click="selectSourceToken"
              >
                <span class="token-avatar" :class="darkMode ? 'is-dark' : 'is-light'">
                  <img v-if="deposit.icon" class="token-icon" :src="iconSrc(deposit.icon)" alt="">
                  <q-skeleton v-else type="circle" class="token-icon" />
                </span>
                <span class="token-text">
                  <span class="token-name">{{ tokenName(deposit) }}</span>
                  <span class="token-meta">{{ tokenSubtitle(deposit) }}</span>
                </span>
                <q-icon v-if="!isFromBCH || mode === 'swap'" name="expand_more" class="token-chevron" />
              </button>

              <div class="swap-amount">
                <q-input
                  dense
                  borderless
                  input-class="swap-amount-field"
                  :dark="darkMode"
                  inputmode="none"
                  :model-value="shiftAmountDisplay"
                  :readonly="readonlyState"
                  @pointerdown="openCustomKeyboard('deposit')"
                  @focus="onAmountFocus('deposit')"
                  @keydown="onKeyboardInput"
                >
                  <template v-slot:append>
                    <span class="swap-amount-ticker">{{ deposit.coin }}</span>
                  </template>
                </q-input>
              </div>
            </div>

            <KeyboardTooltip v-if="showTooltip" :dark-mode="darkMode" :key="'tip-' + tipCounter" />
          </div>

          <div class="swap-arrow-wrapper">
            <q-btn
              v-if="canSwitchDirection"
              icon="swap_vert"
              round
              unelevated
              color="primary"
              class="swap-arrow-btn"
              @click="swapCoin"
            />
            <div v-else class="swap-arrow-placeholder" :class="getDarkModeClass(darkMode)">
              <q-icon name="mdi-arrow-down" size="20px" />
            </div>
          </div>

          <div
            class="swap-panel"
            :class="[getDarkModeClass(darkMode), { 'swap-panel--active': activeAmountField === 'settle' }]"
          >
            <div class="swap-panel-header">
              <span class="swap-panel-title">{{ $t('YouReceive', {}, 'You receive') }}</span>
            </div>

            <div class="swap-panel-body">
              <button
                type="button"
                class="asset-chip token-chip"
                :class="{ 'asset-chip--static': !canSelectSettle }"
                :disabled="!canSelectSettle"
                @click="selectSettleToken"
              >
                <span class="token-avatar" :class="darkMode ? 'is-dark' : 'is-light'">
                  <img v-if="settle.icon" class="token-icon" :src="iconSrc(settle.icon)" alt="">
                  <q-skeleton v-else type="circle" class="token-icon" />
                </span>
                <span class="token-text">
                  <span class="token-name">{{ tokenName(settle) }}</span>
                  <span class="token-meta">{{ tokenSubtitle(settle) }}</span>
                </span>
                <q-icon v-if="canSelectSettle" name="expand_more" class="token-chevron" />
              </button>

              <div class="swap-amount">
                <q-input
                  dense
                  borderless
                  input-class="swap-amount-field"
                  :dark="darkMode"
                  inputmode="none"
                  :model-value="settleAmountDisplay"
                  :readonly="readonlyState"
                  @pointerdown="openCustomKeyboard('settle')"
                  @focus="onAmountFocus('settle')"
                  @keydown="onKeyboardInput"
                >
                  <template v-slot:append>
                    <span class="swap-amount-ticker">{{ settle.coin }}</span>
                  </template>
                </q-input>
              </div>
            </div>

            <div v-if="settleAmount && shiftAmount && convertionRate" class="swap-received-rate">
              1 {{ deposit.coin }} = {{ formattedRate }} {{ settle.coin }}
              <q-icon name="info_outline" size="14px" class="swap-rate-info">
                <q-tooltip anchor="top middle" self="bottom middle">
                  {{ $t('SwapRateDisclaimer', {}, 'Rates are indicative and may vary slightly with the final deposit amount.') }}
                </q-tooltip>
              </q-icon>
            </div>
          </div>
        </div>
        <div v-if="errorMsg" class="swap-error">{{ errorMsg }}</div>

        <div
          v-if="canSelectSettle && !isToBCH"
          class="swap-panel address-panel q-mt-md"
          :class="getDarkModeClass(darkMode)"
        >
          <div class="swap-panel-title q-mb-sm">
            {{ $t('ReceivingAddress', {}, 'Receiving address') }}
          </div>
          <q-input
            dense
            outlined
            :dark="darkMode"
            v-model="settleAddress"
            @update:model-value="onSettleAddressChange"
            @blur="settleAddress = normalizeAddress(settleAddress)"
          >
            <template v-slot:append>
              <q-icon name="close" class="close-button" @click="settleAddress = ''; checkErrorMsg()"/>&nbsp;
              <q-icon
                name="mdi-qrcode-scan"
                class="button button-text-primary"
                :class="getDarkModeClass(darkMode)"
                @click="openScanner('settle')"
              />
            </template>
          </q-input>
        </div>

        <div
          v-if="!isFromBCH"
          class="swap-panel address-panel q-mt-md"
          :class="getDarkModeClass(darkMode)"
        >
          <div class="swap-panel-title q-mb-sm">
            {{ $t('RefundAddress') }}
          </div>
          <q-input
            dense
            outlined
            :dark="darkMode"
            v-model="refundAddress"
          >
            <template v-slot:append>
              <q-icon name="close" class="close-button" @click="refundAddress = ''; checkErrorMsg()"/>&nbsp;
              <q-icon
                name="mdi-qrcode-scan"
                class="button button-text-primary"
                :class="getDarkModeClass(darkMode)"
                @click="openScanner('refund')"
              />
            </template>
          </q-input>
        </div>
      </q-card-section>

      <div class="row justify-center q-mb-md text-grey-6">
        <span>{{ $t('PoweredBy') }} SideShift.ai</span>
      </div>
      <div class="q-px-md q-pb-md">
        <q-btn
          :disable="hasError || !shiftAmount || !settleAddress || !amountLoaded || (!isFromBCH && !refundAddress)"
          rounded
          :label="$t('Submit')"
          class="full-width q-py-sm text-weight-bold bg-grad button"
          @click="checkData()"
        />
      </div>
    </q-card>
  </div>
  <div class="text-center col q-mt-sm pt-internet-required" v-if="!isAllowed">
    {{ $t('FeatureBlockedInYourCountry') }} &#128533;
  </div>
  <q-card
    v-if="!isloaded && !error && isAllowed"
    class="br-15 pt-card-2"
    :class="getDarkModeClass(darkMode)"
  >
    <q-card-section>
      <!-- Swap Info -->
      <div class="q-mb-sm">
        <q-skeleton type="rect" height="300px" style="border-radius: 15px;" />
      </div>

      <!-- Address Input -->
      <div class="q-mt-md">
        <q-skeleton type="rect" height="140px" style="border-radius: 15px;" />
      </div>

      <div class="row q-py-md text-center justify-center">
        <q-skeleton type="text" width="50%" />
      </div>

      <!-- Action Button Skeleton -->
      <div>
        <q-skeleton type="rect" height="50px" style="border-radius: 25px;" />
      </div>
    </q-card-section>
  </q-card>
  <div v-if="state === 'confirmation'">
    <RampDisplayConfirmation
      :info="settleInfo"
      type="confirmation"
      v-on:close="updateState('form')"
      v-on:confirmed="shiftCreated"
    />
  </div>
  <div class="text-center col q-mt-sm pt-internet-required" v-if="error">
    <div class="q-px-lg">{{ pageErrorMsg }} &#128533;</div>
    <div class="q-pt-lg text-center">
      <q-btn color="blue-9" :label="$t('TryAgain')" @click="retryTokenList"></q-btn>
    </div>
  </div>

  <div v-if="state === 'deposit'">
    <RampDepositInfo
      :shiftData="shiftData"
      :refundAddress="refundAddress"
      :type="depositInfoState"
      :redirect-on-manual="mode === 'swap'"
      v-on:retry="updateState('form')"
      v-on:done="reset()"
      v-on:sent="onShiftSent"
      v-on:redirect="onShiftRedirect"
    />
  </div>
  <div style="position: fixed; z-index: 10;">
    <customKeyboard
      :custom-keyboard-state="customKeyboardState"
      v-on:addKey="setAmount"
      v-on:makeKeyAction="makeKeyAction"
      @backPressed="dismissCustomKeyboard"
    />
    </div>
</template>

<script>
import RampShiftTokenSelectDialog from './RampShiftTokenSelectDialog.vue'
import RampDisplayConfirmation from './RampDisplayConfirmation.vue'
import RampDepositInfo from './RampDepositInfo.vue'
import CustomKeyboard from 'src/components/CustomKeyboard.vue'
import QrScanner from 'src/components/qr-scanner.vue'
import { debounce } from 'quasar'
import { getDarkModeClass } from 'src/utils/theme-darkmode-utils'
import { iconSrc } from 'src/utils/encoding'
import { formatWithLocale } from 'src/utils/denomination-utils'
import KeyboardTooltip from 'src/components/KeyboardTooltip.vue'
import { useKeyboardTooltip } from 'src/composables/useKeyboardTooltip'
import {
  generateReceivingAddress,
  getDerivationPathForWalletType
} from 'src/utils/address-generation-utils'
import {
  CHAIN_LABELS,
  depositToSettleAmount,
  markSwapOrderPaid,
  settleToDepositAmount
} from 'src/utils/crypto-swap-utils'
// import { anyhedgeBackend } from 'src/wallet/anyhedge/backend'
// import { ConsensusCommon, vmNumberToBigInt } from '@bitauth/libauth'

// Token standard for non-native coins on SideShift networks
const TOKEN_STANDARDS = { ethereum: 'ERC-20', tron: 'TRC-20', bsc: 'BEP-20' }
const NATIVE_COINS = { ethereum: 'eth', tron: 'trx', bsc: 'bnb' }

export default {
  components: {
    RampDisplayConfirmation,
    RampDepositInfo,
    CustomKeyboard,
    QrScanner,
    KeyboardTooltip
  },
  setup() {
    const { showTooltip, tipCounter, showKeyboardTooltip, hideKeyboardTooltip } = useKeyboardTooltip()
    return { showTooltip, tipCounter, showKeyboardTooltip, hideKeyboardTooltip }
  },
  props: {
    mode: {
      type: String,
      default: 'app' // 'app' | 'cashin' | 'swap'
    },
    lockSettle: {
      type: Boolean,
      default: false
    },
    isAllowed: {
      type: Boolean,
      default: true
    },
    allowedDepositCoins: {
      type: Array,
      default: null
    },
    settleAddressOverride: {
      type: String,
      default: ''
    }
  },
  data () {
    return {
      error: false,
      pageErrorMsg: '',
      pairUnavailable: false,
      hasError: false,
      errorMsg: '',
      rateErrorMessage: '',
      invalidAmount: false,
      isloaded: false,
      state: 'form', // confirmation, deposit,
      showQrScanner: false,
      darkMode: this.$store.getters['darkmode/getStatus'],
      deposit: {
        coin: 'BTC',
        network: 'bitcoin',
        icon: ''
      },
      settle: {
        coin: 'BCH',
        network: 'bitcoincash',
        icon: ''
      },
      tokenList: [],
      tokenListLoaded: false,
      amountLoaded: true,
      shiftAmount: 0.0,
      settleAmount: 0.0,
      minimum: '~',
      maximum: '~',
      settleAddress: '',
      refundAddress: '',
      settleInfo: {},
      shiftData: {},
      convertionRate: '',
      depositInfoState: 'created',
      readonlyState: false,
      customKeyboardState: 'dismiss',
      scanTarget: 'refund',
      editingField: 'deposit',
      quoteRequestId: 0,
      autoDismissKeyboardTimer: null,
      autoDismissArmed: false
    }
  },
  watch: {
    state (val) {
      this.$emit('update:state', val)
    },
    shiftAmount () {
      this.scheduleAutoDismissKeyboard()
    },
    settleAmount () {
      this.scheduleAutoDismissKeyboard()
    },
    amountLoaded () {
      this.scheduleAutoDismissKeyboard()
    },
    convertionRate () {
      this.scheduleAutoDismissKeyboard()
    }
  },
  emits: ['update:state', 'shift-created'],
  methods: {
    iconSrc,
    getDarkModeClass,
    tokenName (token) {
      return token ? (token.name || token.coin || '') : ''
    },
    tokenNetworkLabel (token) {
      if (!token) return ''
      return token.networkLabel || String(token.network || '').toUpperCase()
    },
    tokenSubtitle (token) {
      if (!token) return ''
      const chain = this.tokenNetworkLabel(token)
      const name = this.tokenName(token)
      const redundant = chain && chain.toLowerCase() === name.toLowerCase()
      return redundant || !chain ? token.coin : token.coin + ' · ' + chain
    },
    describeNetwork (coin, network) {
      const key = String(network || '').toLowerCase()
      const chain = CHAIN_LABELS[key] || (key ? key.charAt(0).toUpperCase() + key.slice(1) : '')
      const standard = TOKEN_STANDARDS[key]

      if (standard && String(coin || '').toLowerCase() !== NATIVE_COINS[key]) {
        return standard + ' on ' + chain
      }
      return chain
    },
    refreshSelectedTokenInfo () {
      const enrich = token => {
        const match = this.tokenList.find(item => item.coin === token.coin && item.network === token.network)
        if (!match) return token
        return { ...token, name: token.name || match.name, networkLabel: match.networkLabel, subtitle: match.subtitle }
      }
      this.deposit = enrich(this.deposit)
      this.settle = enrich(this.settle)
    },
    shiftCreated (data) {
      const vm = this
      vm.shiftData = data
      vm.$emit('shift-created', data)
      vm.updateState('deposit')
    },
    goToShiftStatus (shift) {
      const shiftId = shift?.shift_id
      if (!shiftId) return
      this.$router.push({
        name: 'app-crypto-swap-order',
        params: { shiftId }
      })
    },
    onShiftRedirect (shift) {
      if (this.mode !== 'swap') return
      this.goToShiftStatus(shift || this.shiftData)
    },
    onShiftSent (shift) {
      if (this.mode !== 'swap') return
      const data = shift || this.shiftData
      markSwapOrderPaid(data?.shift_id)
      this.goToShiftStatus(data)
    },
    onKeyboardInput (e) {
      e.preventDefault()
      this.showKeyboardTooltip()
    },
    openCustomKeyboard (field = 'deposit') {
      const nextField = field === 'settle' ? 'settle' : 'deposit'
      const fieldChanged = nextField !== this.editingField
      this.editingField = nextField
      this.readonlyState = true
      this.customKeyboardState = 'show'
      this.autoDismissArmed = false
      this.clearAutoDismissKeyboardTimer()
      if (fieldChanged && this.errorMsg) this.checkErrorMsg()
    },
    onAmountFocus (field) {
      if (this.customKeyboardState === 'show' && this.editingField === field) return
      this.openCustomKeyboard(field)
    },
    markAmountEdited () {
      if (this.customKeyboardState !== 'show') return
      this.autoDismissArmed = true
      this.scheduleAutoDismissKeyboard()
    },
    appendAmountKey (current, key) {
      const amount = current === null || current === undefined ? '' : current.toString()
      if (key === '.' && amount === '') return '0.'
      const hasPeriod = amount.indexOf('.') >= 0
      if (!hasPeriod) {
        if (Number(amount) === 0 && Number(key) > 0) return key.toString()
        if (Number(amount) === 0 && Number(key) === 0) return '0'
        return amount + key.toString()
      }
      return key !== '.' ? amount + key.toString() : amount
    },
    setAmount (key) {
      const field = this.editingField
      const amountKey = field === 'settle' ? 'settleAmount' : 'shiftAmount'
      this[amountKey] = this.appendAmountKey(this[amountKey], key)
      this.hideKeyboardTooltip()
      this.markAmountEdited()
      this.updateConvertionRate(field)
    },
    makeKeyAction (action) {
      this.hideKeyboardTooltip()
      const field = this.editingField
      const amountKey = field === 'settle' ? 'settleAmount' : 'shiftAmount'
      if (action === 'backspace') {
        this[amountKey] = String(this[amountKey] ?? '').slice(0, -1)
        this.markAmountEdited()
        this.updateConvertionRate(field)
      } else if (action === 'delete') {
        this[amountKey] = '0'
        this.markAmountEdited()
        this.updateConvertionRate(field)
      } else {
        this.dismissCustomKeyboard()
      }
    },
    dismissCustomKeyboard () {
      this.clearAutoDismissKeyboardTimer()
      this.autoDismissArmed = false
      this.customKeyboardState = 'dismiss'
      this.readonlyState = false
    },
    scheduleAutoDismissKeyboard () {
      this.clearAutoDismissKeyboardTimer()
      if (!this.autoDismissArmed || this.customKeyboardState !== 'show' || !this.bothAmountsSet) return
      this.autoDismissKeyboardTimer = setTimeout(() => {
        this.autoDismissKeyboardTimer = null
        if (this.autoDismissArmed && this.customKeyboardState === 'show' && this.bothAmountsSet) {
          this.dismissCustomKeyboard()
        }
      }, 2000)
    },
    clearAutoDismissKeyboardTimer () {
      if (!this.autoDismissKeyboardTimer) return
      clearTimeout(this.autoDismissKeyboardTimer)
      this.autoDismissKeyboardTimer = null
    },
    selectSourceToken () {
      if (this.mode === 'swap' || !this.isFromBCH) {
        this.$q.dialog({
          component: RampShiftTokenSelectDialog,
          componentProps: {
            tokenList: this.selectableDepositTokens,
            title: this.$t('SelectSource'),
            type: 'source'
          }
        })
          .onOk(coin => {
            if (!this.isSettleLocked && coin.coin === this.settle.coin && coin.network === this.settle.network) {
              this.swapCoin()
            } else {
              this.deposit = coin
            }
            this.refundAddress = ''
            this.updateConvertionRate(this.editingField)
          })
      }
      this.setBCHAddress()
    },
    selectSettleToken () {
      if (this.isSettleLocked) return
      this.$q.dialog({
        component: RampShiftTokenSelectDialog,
        componentProps: {
          tokenList: this.tokenList,
          title: this.$t('SelectDestination', {}, 'Select Destination'),
          type: 'settle'
        }
      })
        .onOk(coin => {
          //check token

          if (coin.coin === this.deposit.coin && coin.network === this.deposit.network) {
            this.swapCoin()
          } else {
            this.settle = coin
          }
          this.settleAddress = ''
          this.updateConvertionRate(this.editingField)
        })
      this.setBCHAddress()
    },
    reset () {
      const vm = this

      vm.updateState('form')

      vm.shiftAmount = 0
      vm.settleAmount = 0
      vm.convertionRate = ''
      vm.minimum = '~'
      vm.maximum = '~'
      vm.pairUnavailable = false
      vm.rateErrorMessage = ''
      vm.invalidAmount = false
      vm.errorMsg = ''
      vm.hasError = false
      vm.amountLoaded = true
      vm.settleAddress = ''
      vm.refundAddress = ''
      vm.editingField = 'deposit'
      vm.quoteRequestId++
      vm.dismissCustomKeyboard()
    },
    swapCoin () {
      const vm = this
      if (vm.isSettleLocked) return

      const temp = vm.deposit

      vm.deposit = vm.settle
      vm.settle = temp

      vm.settleAddress = ''
      vm.refundAddress = ''
      vm.editingField = 'deposit'
      vm.setBCHAddress()
      vm.updateConvertionRate('deposit')
    },
    checkData () {
      const vm = this

      vm.settleInfo = {
        deposit: vm.deposit,
        settle: vm.settle,
        depositAmount: vm.shiftAmount,
        settleAmount: vm.settleAmount,
        settleAddress: vm.settleAddress,
        refundAddress: vm.refundAddress
      }

      vm.state = 'confirmation'
    },
    isAmountValid (value) {
      // amount with comma and decimal regex
      const regex = /^(\d*[.]\d+)$|^(\d+)$|^((\d{1,3}[,]\d{3})+(\.\d+)?)$/

      if (regex.test(value)) {
        return true
      } else {
        return false
      }
    },
    updateState (state) {
      this.state = state
    },
    openDepositInfo (info) {
      this.updateState('deposit')
      this.shiftData = info
    },
    openScanner (target) {
      this.scanTarget = target
      this.showQrScanner = true
    },
    normalizeAddress (value) {
      let address = String(value || '').trim()
      address = address.replace(/^[a-z][a-z0-9+.-]*:/i, '')
      address = address.replace(/^\/\//, '')
      address = address.split(/[?#]/)[0]
      address = address.split('@')[0]
      return address.trim()
    },
    onScannerDecode (content) {
      const vm = this
      vm.showQrScanner = false
      const address = vm.normalizeAddress(content)

      if (vm.scanTarget === 'settle') {
        vm.settleAddress = address
        if (vm.amountLoaded) vm.checkErrorMsg()
      } else {
        vm.refundAddress = address
      }
    },
    onSettleAddressChange: debounce(function () {
      if (this.amountLoaded) this.checkErrorMsg()
    }, 300),
    async getBchAddress () {
      try {
        const addressIndex = this.$store.getters['global/getLastAddressIndex']('bch')
        const validAddressIndex = typeof addressIndex === 'number' && addressIndex >= 0 ? addressIndex : 0
        const address = await generateReceivingAddress({
          walletIndex: this.$store.getters['global/getWalletIndex'],
          derivationPath: getDerivationPathForWalletType('bch'),
          addressIndex: validAddressIndex,
          isChipnet: this.$store.getters['global/isChipnet']
        })
        return address
      } catch (error) {
        console.error('Error generating BCH address:', error)
        return null
      }
    },
    async setBCHAddress () {
      const vm = this
      let bchAddress = null
      const loadAddress = async () => {
        if (bchAddress) return bchAddress
        bchAddress = await vm.getBchAddress()
        if (!bchAddress) {
          vm.$q.notify({
            message: vm.$t('FailedToGenerateAddress') || 'Failed to generate address. Please try again.',
            color: 'negative',
            icon: 'warning'
          })
        }
        return bchAddress
      }

      if (vm.deposit.coin === 'BCH' && !vm.refundAddress) {
        const address = await loadAddress()
        if (address) vm.refundAddress = address
      }
      if (vm.settleAddressOverride && vm.settle.coin === 'BCH' && vm.deposit.coin !== 'BCH') {
        vm.settleAddress = vm.settleAddressOverride
        return
      }
      // A non-BCH destination is user-supplied (typed or scanned); never overwrite it.
      if (vm.settle.coin !== 'BCH') return
      const address = await loadAddress()
      if (address) vm.settleAddress = address
    },
    async checkErrorMsg () {
      const vm = this
      const min = parseFloat(vm.minimum)
      const max = parseFloat(vm.maximum)
      const amount = parseFloat(vm.shiftAmount)
      vm.errorMsg = ''
      vm.hasError = false

      const formatLimitError = (limit, key, fallback) => {
        let displayLimit = String(limit)
        let coin = vm.deposit.coin
        if (vm.editingField === 'settle' && Number(vm.convertionRate) > 0) {
          const converted = depositToSettleAmount(limit, vm.convertionRate)
          if (converted) {
            displayLimit = converted
            coin = vm.settle.coin
          }
        }
        return vm.$t(key, { amount: formatWithLocale(displayLimit, { max: 8 }), coin }, fallback)
      }

      if (vm.pairUnavailable) {
        vm.errorMsg = vm.$t('PairNotAvailable', {}, 'This pair is not available right now. Choose another coin.')
        vm.hasError = true
        vm.amountLoaded = true
        return
      }

      if (vm.rateErrorMessage) {
        vm.errorMsg = vm.rateErrorMessage
      } else if (vm.invalidAmount) {
        vm.errorMsg = vm.$t('InvalidAmount', {}, 'Invalid amount')
      } else if (!isNaN(min) && !isNaN(amount) && min > amount) {
        vm.errorMsg = formatLimitError(vm.minimum, 'RampMinimumAmount', 'Minimum {amount} {coin}')
      } else if (!isNaN(max) && !isNaN(amount) && max < amount) {
        vm.errorMsg = formatLimitError(vm.maximum, 'RampMaximumAmount', 'Maximum {amount} {coin}')
      }

      // balance checking - compare with dynamically generated address
      if (!vm.errorMsg && vm.deposit.coin === 'BCH') {
        const bchAddress = await vm.getBchAddress()
        if (bchAddress && amount > vm.bchBalance && vm.refundAddress === bchAddress) {
          vm.errorMsg = vm.$t('RampBalanceInsufficient', {}, 'Wallet balance is not enough')
        }
      }

      if (!vm.errorMsg && !vm.isToBCH && !vm.settleAddress) {
        vm.errorMsg = vm.$t('ReceivingAddressRequired', {}, 'Enter the receiving address for the destination currency')
      }

      if (vm.errorMsg) {
        vm.hasError = true
        vm.amountLoaded = true
      }
    },
    updateConvertionRate: debounce(async function (field) {
      const vm = this
      const source = field === 'settle' ? 'settle' : 'deposit'
      const typedAmount = source === 'settle' ? vm.settleAmount : vm.shiftAmount
      const requestId = ++vm.quoteRequestId
      const clearCounterAmount = () => {
        if (source === 'deposit') vm.settleAmount = ''
        else vm.shiftAmount = ''
      }

      vm.invalidAmount = false
      vm.pairUnavailable = false
      vm.rateErrorMessage = ''
      vm.amountLoaded = false
      vm.hasError = false
      vm.minimum = '~'
      vm.maximum = '~'

      if (!typedAmount) {
        clearCounterAmount()
        vm.amountLoaded = true
      } else if (!vm.isAmountValid(typedAmount)) {
        vm.invalidAmount = true
        clearCounterAmount()
        vm.amountLoaded = true
      } else {
        vm.convertionRate = 0.0
        const amount = String(typedAmount).replace(/,/g, '')
        let url = 'https://sideshift.ai/api/v2/pair/' + vm.deposit.coin + '-' + vm.deposit.network + '/' + vm.settle.coin + '-' + vm.settle.network
        if (source === 'deposit') url += '?amount=' + amount
        const resp = await vm.$axios.get(url).catch(function (err) {
          if (requestId !== vm.quoteRequestId) return null
          const response = err && err.response
          if (!response) {
            vm.rateErrorMessage = vm.$t('RampQuoteNetworkError', {}, "Couldn't reach SideShift. Check your internet connection and try again.")
          } else {
            const body = response.data || {}
            const sideShiftError = body.error || {}
            if (response.status === 400 && sideShiftError.code === 'QUOTE_UNAVAILABLE') {
              if (sideShiftError.depositRangeMin) vm.minimum = sideShiftError.depositRangeMin
              if (sideShiftError.depositRangeMax) vm.maximum = sideShiftError.depositRangeMax
              if (!sideShiftError.depositRangeMin && !sideShiftError.depositRangeMax) {
                vm.rateErrorMessage = sideShiftError.message || vm.$t('RampQuoteUnavailable', {}, 'This amount is outside the allowed range for this pair.')
              }
            } else if (response.status === 400) {
              vm.pairUnavailable = true
            } else if (response.status === 429) {
              vm.rateErrorMessage = vm.$t('RampTooManyRequests', {}, 'Too many requests. Please wait a moment and try again.')
            } else {
              vm.rateErrorMessage = vm.$t('RampServiceUnavailable', {}, 'SideShift is temporarily unavailable. Please try again in a moment.')
            }
          }
          vm.convertionRate = ''
          clearCounterAmount()
          vm.amountLoaded = true
          return null
        })

        if (requestId !== vm.quoteRequestId) return
        if (resp) {
          const rate = parseFloat(resp.data?.rate)
          if (!Number.isFinite(rate) || rate <= 0) {
            vm.convertionRate = ''
            clearCounterAmount()
            vm.rateErrorMessage = vm.$t('RampQuoteUnavailable', {}, 'This amount is outside the allowed range for this pair.')
          } else {
            vm.convertionRate = rate
            if (source === 'deposit') {
              vm.settleAmount = depositToSettleAmount(amount, rate)
            } else {
              vm.shiftAmount = settleToDepositAmount(amount, rate)
            }
            vm.minimum = resp.data.min
            vm.maximum = resp.data.max
          }
          vm.amountLoaded = true
        }
      }
      await vm.checkErrorMsg()
      vm.setBCHAddress()
    }, 500),
    async loadIcon () {
      const vm = this
      const unstableIcon = ['MANA', 'ARB']
      const unstableIconImg = [
        'https://cryptologos.cc/logos/decentraland-mana-logo.png?v=024',
        'https://offchainlabs.com/wp-content/themes/offchain/images/home/arbitrum/arbirtum_logo.svg'
      ]

      for (const item in vm.tokenList) {
        const token = vm.tokenList[item]

        if (unstableIcon.includes(vm.tokenList[item].coin)) {
          const index = unstableIcon.indexOf(vm.tokenList[item].coin)
          vm.tokenList[item].icon = unstableIconImg[index]
        } else {
          if (item === '0') {
            vm.tokenList[item].icon = await vm.getCoinImage(token.coin, token.network)
          } else {
            const last = vm.tokenList[item - 1]
            if (last) {
              if (vm.tokenList[item].coin === vm.tokenList[item - 1].coin) {
                vm.tokenList[item].icon = vm.tokenList[item - 1].icon
              } else {
                vm.tokenList[item].icon = await vm.getCoinImage(token.coin, token.network)
              }
            }
          }
          //remove: width + height
          let icon = vm.tokenList[item].icon
          const heightRegex = /height="\d+"\s/
          const widthRegex = /width="\d+"\s/

          if (heightRegex.test(icon)) {
            icon = icon.replace(heightRegex, '')
          }
          if (widthRegex.test(icon)) {
            icon = icon.replace(widthRegex, '')
          }

          vm.tokenList[item].icon = icon
        }
      }
    },
    networkRequiresMemo (coinData, network) {
      if (!coinData) return false
      const memoNetworks = Array.isArray(coinData.networksWithMemo) ? coinData.networksWithMemo : []
      if (memoNetworks.length) return memoNetworks.includes(network)
      return coinData.hasMemo === true
    },
    checkCoinOffline (network, coinData) {
      let depositOffline, settleOffline
      if (typeof coinData.depositOffline === 'boolean') {
        depositOffline = coinData.depositOffline
      } else if (typeof coinData.depositOffline === 'object') {
        depositOffline = coinData.depositOffline.indexOf(network) > -1
      }

      if (typeof coinData.settleOffline === 'boolean') {
        settleOffline = coinData.settleOffline
      } else if (typeof coinData.settleOffline === 'object') {
        settleOffline = coinData.settleOffline.indexOf(network) > -1
      }
      return depositOffline || settleOffline
    },
    retryTokenList () {
      this.error = false
      this.pageErrorMsg = ''
      this.isloaded = false
      this.getTokenList()
    },
    async getTokenList () {
      const vm = this
      const url = 'https://sideshift.ai/api/v2/coins'

      vm.tokenList = []
      vm.error = false

      const resp = await vm.$axios.get(url).catch(function (err) {
        const response = err && err.response
        if (!response) {
          vm.pageErrorMsg = vm.$t('RampQuoteNetworkError', {}, "Couldn't reach SideShift. Check your internet connection and try again.")
        } else if (response.status === 429) {
          vm.pageErrorMsg = vm.$t('RampTooManyRequests', {}, 'Too many requests. Please wait a moment and try again.')
        } else {
          vm.pageErrorMsg = vm.$t('RampServiceUnavailable', {}, 'SideShift is temporarily unavailable. Please try again in a moment.')
        }
        vm.error = true
        vm.isloaded = true
        return null
      })

      if (resp) {
        for (const item in resp.data) {
          const coinData = resp.data[item]

          // check if has offline network
          let offlineNetwork = []
          if (coinData.depositOffline.length) {
            offlineNetwork = coinData.depositOffline
          }

          for (const item2 in coinData.networks) {
            // remove offline network
            let cont = true
            if (offlineNetwork.length !== 0) {
              if (offlineNetwork.includes(coinData.networks[item2])) {
                cont = false
              }
            }

            if (cont && !this.networkRequiresMemo(coinData, coinData.networks[item2])) {
              const network = coinData.networks[item2]
              const temp = {
                coin: coinData.coin,
                name: coinData.name,
                network: network,
                networkLabel: this.describeNetwork(coinData.coin, network),
                icon: '',
                offline: this.checkCoinOffline(network, coinData)
              }
              temp.subtitle = this.tokenSubtitle(temp)
              vm.tokenList.push(temp)
            }
          }
        }
        vm.refreshSelectedTokenInfo()
        vm.isloaded = true
        // vm.tokenList.sort()

        await this.loadIcon()
      }
    },
    async getCoinImage (coin, network) {
      const vm = this
      const url = 'https://sideshift.ai/api/v2/coins/icon/' + coin + '-' + network

      let icon = null
      const resp = await vm.$axios.get(url)
        .catch(error => {
          console.log(error)
        })

      if (resp) {
        icon = resp.data

        if (icon.includes('svg')) {
          // update height-width
          const pattern = [/width="([^"]*)"/, /height="([^"]*)"/]
          const match = [icon.match(pattern[0]), icon.match(pattern[1])]

          if (match[0]) {
            if (/\D/.test(match[0][1])) {
              icon = icon.replace(match[0][0], 'width="50px"')
            }
          }
          if (match[1]) {
            if (/\D/.test(match[1][1])) {
              icon = icon.replace(match[1][0], 'height="50px"')
            }
          }

          // add missing viewBox
          if (!icon.includes('viewBox') && match[0] && match[1]) {
            const startIndex = icon.indexOf(match[1][0])
            const lastIndex = startIndex + match[1][0].length + 1

            // if (!/\D/.test(match[0][1]) && !/\D/.test(match[1][1])) {
            const viewBox = `viewBox="0 0 ${match[0][1]} ${match[1][1]}" `

            icon = icon.slice(0, lastIndex) + viewBox + icon.slice(lastIndex)
            // }
          }
        } else {
          icon = url
        }
      }

      return icon
    }
  },
  computed: {
    theme () {
      return this.$store.getters['global/theme']
    },
    bchBalance () {
      return this.$store.getters['assets/getAssets'][0].balance
    },
    isFromBCH () {
      const vm = this
      if (vm.deposit.coin === 'BCH') {
        return true
      }
      return false
    },
    isToBCH () {
      if (this.settle.coin === 'BCH') {
        return true
      }
      return false
    },
    isSettleLocked () {
      return this.mode === 'cashin' || (this.lockSettle && this.isToBCH)
    },
    canSelectSettle () {
      return !this.isSettleLocked
    },
    formattedRate () {
      if (!this.convertionRate) return ''
      return formatWithLocale(parseFloat(this.convertionRate).toFixed(8), { max: 8 })
    },
    shiftAmountDisplay () {
      const amount = this.shiftAmount
      if (amount === '' || amount === null || amount === undefined) return ''
      return formatWithLocale(amount, { preserveTrailingDecimals: true })
    },
    settleAmountDisplay () {
      const amount = this.settleAmount
      if (amount === '' || amount === null || amount === undefined) return ''
      return formatWithLocale(amount, { preserveTrailingDecimals: true })
    },
    activeAmountField () {
      return this.customKeyboardState === 'show' ? this.editingField : ''
    },
    bothAmountsSet () {
      return Boolean(this.amountLoaded) &&
        Number(this.convertionRate) > 0 &&
        Number(this.shiftAmount) > 0 &&
        Number(this.settleAmount) > 0
    },
    canSwitchDirection () {
      return !this.isSettleLocked
    },
    selectableDepositTokens () {
      return (this.tokenList || []).filter(token => {
        if (this.mode !== 'swap' && token.coin === 'BCH') return false
        if (this.allowedDepositCoins && !this.allowedDepositCoins.includes(token.coin)) return false
        return true
      })
    }
  },
  async mounted () {
    // console.log('mounted RampShiftForm')
    const vm = this

    //initial
    vm.deposit.icon = await vm.getCoinImage(vm.deposit.coin, vm.deposit.network)
    vm.settle.icon = await vm.getCoinImage(vm.settle.coin, vm.settle.network)

    await vm.setBCHAddress()

    vm.getTokenList()
  },
  beforeUnmount () {
    this.clearAutoDismissKeyboardTimer()
  }
}
</script>
<style lang="scss" scoped>
  .pt-internet-required {
    text-align: center;
    width: 100%;
    font-size: 24px;
    padding: 30px;
    color: gray;
  }

  /* ==================== SWAP CARD ==================== */
  .swap-stack {
    display: flex;
    flex-direction: column;
  }

  .swap-panel {
    border: 1px solid rgba(0, 0, 0, 0.08);
    border-radius: 16px;
    padding: 12px 14px;
    background: rgba(0, 0, 0, 0.02);
    transition: border-color 0.2s ease, background 0.2s ease, box-shadow 0.2s ease;

    &.dark {
      border-color: rgba(255, 255, 255, 0.1);
      background: rgba(255, 255, 255, 0.04);
    }

    &.swap-panel--active {
      border-color: var(--q-primary);
      background: color-mix(in srgb, var(--q-primary) 8%, rgba(0, 0, 0, 0.02));
      box-shadow: 0 0 0 2px color-mix(in srgb, var(--q-primary) 20%, transparent);

      &.dark {
        background: color-mix(in srgb, var(--q-primary) 14%, rgba(255, 255, 255, 0.04));
      }
    }
  }

  .swap-panel-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    margin-bottom: 8px;
  }

  .swap-panel-title {
    font-size: 13px;
    font-weight: 600;
    color: #6b7280;

    .dark & {
      color: rgba(255, 255, 255, 0.7);
    }
  }

  .swap-panel-balance {
    font-size: 12px;
    color: #9ca3af;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;

    .dark & {
      color: rgba(255, 255, 255, 0.5);
    }
  }

  .swap-panel-body {
    display: flex;
    align-items: center;
    gap: 10px;
  }

  .asset-chip {
    display: flex;
    align-items: center;
    flex: 0 0 auto;
    max-width: 55%;
    min-height: 40px;
    padding: 4px 10px;
    border: 0;
    border-radius: 20px;
    background: rgba(0, 0, 0, 0.04);
    color: inherit;
    font: inherit;
    font-weight: 600;
    text-align: left;
    cursor: pointer;

    &:not(.asset-chip--static) {
      transition: background-color 0.2s ease;

      &:hover {
        background: rgba(0, 0, 0, 0.07);
      }

      &:focus-visible {
        outline: 2px solid currentColor;
        outline-offset: 2px;
      }
    }

    &.asset-chip--static {
      cursor: default;
    }

    &:disabled {
      cursor: default;
      opacity: 0.75;
    }
  }

  .dark .asset-chip {
    background: rgba(255, 255, 255, 0.08);

    &:not(.asset-chip--static):hover {
      background: rgba(255, 255, 255, 0.12);
    }
  }

  .token-avatar {
    display: flex;
    align-items: center;
    justify-content: center;
    flex: 0 0 28px;
    width: 28px;
    height: 28px;
    border-radius: 50%;
    background-color: rgba(0, 0, 0, 0.05);

    &.is-dark {
      background-color: rgba(255, 255, 255, 0.1);
    }
  }

  .token-icon {
    width: 24px;
    height: 24px;
    border-radius: 50%;
    object-fit: contain;
  }

  .token-text {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }

  .token-name {
    font-size: 14px;
    font-weight: 600;
    line-height: 1.2;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .token-meta {
    font-size: 10px;
    line-height: 1.2;
    opacity: 0.6;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .token-chevron {
    margin-left: 4px;
    font-size: 18px;
    opacity: 0.45;
  }

  .swap-amount {
    flex: 1 1 auto;
    min-width: 0;
    display: flex;
    align-items: center;
    justify-content: flex-end;

    :deep(.q-field) {
      width: 100%;
    }

    :deep(.q-field__control) {
      min-height: 40px;
      padding: 0;
    }

    :deep(.q-field__native) {
      padding: 0;
    }

    :deep(input.swap-amount-field) {
      padding: 0;
      font-size: 22px;
      font-weight: 700;
      line-height: 1.2;
      letter-spacing: -0.01em;
      text-align: right;
    }
  }

  .swap-amount-ticker {
    margin-left: 6px;
    font-size: 14px;
    font-weight: 600;
    opacity: 0.55;
    white-space: nowrap;
  }

  .swap-error {
    margin-top: 6px;
    font-size: 12px;
    text-align: right;
    color: #f54270;
  }

  .swap-arrow-wrapper {
    display: flex;
    justify-content: center;
    margin: -14px 0;
    position: relative;
    z-index: 1;
  }

  .swap-arrow-btn {
    width: 40px;
    height: 40px;
    min-height: 40px;
  }

  .swap-arrow-placeholder {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 40px;
    height: 40px;
    border-radius: 50%;
    background-color: rgba(0, 0, 0, 0.05);
    opacity: 0.55;

    &.dark {
      background-color: rgba(255, 255, 255, 0.1);
    }
  }

  .swap-received-rate {
    margin-top: 6px;
    font-size: 12px;
    text-align: right;
    opacity: 0.6;
  }

  .swap-rate-info {
    margin-left: 4px;
    vertical-align: middle;
    cursor: help;
  }

  .address-panel {
    padding: 12px 14px;

    :deep(.q-field--outlined .q-field__control) {
      border-radius: 10px;
    }
  }
  /* ==================== FONT SIZES ==================== */
  .sm-font-size {
    font-size: small;
  }
  .md-font-size {
    font-size: medium;
  }

  /* ==================== UTILITIES ==================== */
  .subtext {
    opacity: .5;
  }

  .br-15 {
    border-radius: 15px;
  }

  /* ==================== GLASSMORPHIC ENHANCEMENTS ==================== */
  .bg-grad.button {
    transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
    
    &:hover:not(:disabled) {
      transform: translateY(-3px);
    }
    
    &:active:not(:disabled) {
      transform: translateY(-1px);
    }
  }


  /* ==================== ANIMATIONS ==================== */
  @keyframes pulse-warning {
    0% {
      transform: scale(1);
      box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15);
    }
    50% {
      transform: scale(1.02);
      box-shadow: 0 6px 20px rgba(255, 152, 0, 0.3);
    }
    100% {
      transform: scale(1);
      box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15);
    }
  }

  @keyframes pulse-info {
    0% {
      transform: scale(1);
      box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15);
    }
    50% {
      transform: scale(1.015);
      box-shadow: 0 6px 20px rgba(33, 150, 243, 0.25);
    }
    100% {
      transform: scale(1);
      box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15);
    }
  }

  /* ==================== RESPONSIVE ADJUSTMENTS ==================== */
  /* ==================== SKELETON LOADER STYLES ==================== */
  .skeleton-form-container {
    animation: fadeIn 0.3s ease-out;
    
    .q-skeleton {
      animation: shimmer 1.5s infinite;
    }
  }

  @keyframes shimmer {
    0% {
      opacity: 1;
    }
    50% {
      opacity: 0.5;
    }
    100% {
      opacity: 1;
    }
  }

  @keyframes fadeIn {
    from {
      opacity: 0;
    }
    to {
      opacity: 1;
    }
  }

</style>
