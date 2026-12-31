<template>
  <q-pull-to-refresh
    id="app-container"
    :class="getDarkModeClass(darkMode)"
    @refresh="refreshPage"
  >
    <header-nav
      :title="$t('SwapStatus', {}, 'Swap status')"
      backnavpath="/apps/crypto-swap"
      class="apps-header"
    />
    <div class="q-pa-md text-bow" :class="getDarkModeClass(darkMode)">
      <div v-if="loading" class="q-pt-sm">
        <q-card class="br-15 pt-card-2 q-pa-lg" :class="getDarkModeClass(darkMode)">
          <div class="text-center">
            <q-skeleton type="circle" size="56px" class="q-mb-sm" />
            <q-skeleton type="text" width="50%" height="28px" class="q-mx-auto" />
            <q-skeleton type="text" width="70%" class="q-mx-auto" />
            <q-skeleton type="text" width="40%" class="q-mx-auto" />
          </div>
        </q-card>
        <q-card class="br-15 q-mt-md q-pa-lg" :class="getDarkModeClass(darkMode)">
          <q-skeleton type="text" width="40%" />
          <q-skeleton type="text" width="70%" height="30px" />
          <q-skeleton type="text" width="100%" />
          <q-skeleton type="rect" height="180px" class="br-15 q-mt-md" />
        </q-card>
      </div>

      <div v-else-if="loadError" class="q-pt-sm">
        <q-card class="br-15 pt-card-2 q-pa-lg text-center" :class="getDarkModeClass(darkMode)">
          <q-icon name="error_outline" size="48px" color="grey-6" />
          <div class="text-weight-bold lg-font-size q-mt-sm">{{ loadError }}</div>
          <q-btn
            rounded
            class="button full-width q-mt-lg"
            :label="$t('TryAgain', {}, 'Try again')"
            @click="fetchShift(true)"
          />
          <q-btn
            flat
            rounded
            class="full-width q-mt-sm"
            :label="$t('BackToSwap', {}, 'Back to swap')"
            @click="goToSwap"
          />
        </q-card>
      </div>

      <template v-else-if="shift">
        <q-card class="br-15 pt-card-2 q-pa-lg text-center" :class="getDarkModeClass(darkMode)">
          <q-spinner-dots v-if="!isTerminal" size="42px" color="primary" />
          <q-icon v-else :name="statusInfo.icon" size="56px" :color="statusColor" />
          <div class="status-title q-mt-sm">{{ statusInfo.title }}</div>
          <q-badge
            rounded
            outline
            class="q-mt-sm"
            :color="statusColor"
            :label="shiftStatus.toUpperCase()"
          />
          <div class="status-description q-mt-sm">{{ statusInfo.description }}</div>
          <div v-if="shift.issue" class="issue-note q-mt-sm text-warning">
            {{ $t('SwapIssue', {}, 'Issue') }}: {{ shift.issue }}
          </div>
          <div class="order-id q-mt-sm">
            {{ $t('OrderID', {}, 'Order ID') }}: {{ shift.id }}
          </div>
        </q-card>

        <q-card
          v-if="showDepositInstructions"
          class="br-15 q-mt-md q-pa-lg"
          :class="getDarkModeClass(darkMode)"
        >
          <div class="text-center">
            <div class="section-label">
              {{ $t('SendExactly', {}, 'Send exactly') }}
            </div>
            <div class="deposit-amount text-grad q-mt-xs">
              {{ formatAmount(shift.depositAmount) }} {{ shift.depositCoin }}
            </div>
            <div v-if="shift.depositNetwork" class="subtext sm-font-size q-mt-xs">
              {{ networkName(shift.depositNetwork) }}
            </div>
            <div class="qr-wrap q-mt-md">
              <qr-code
                border-width="5px"
                :border-color="themeColor"
                :text="shift.depositAddress"
                :size="200"
              />
            </div>
            <div class="deposit-address q-mt-sm" @click="copyToClipboard(shift.depositAddress)">
              {{ shift.depositAddress }}
            </div>
            <q-btn
              outline
              no-caps
              rounded
              color="grey-6"
              icon="content_copy"
              class="q-mt-sm"
              :label="$t('ClickToCopyAddress', {}, 'Click to copy address')"
              @click="copyToClipboard(shift.depositAddress)"
            />
            <div class="countdown q-mt-md" :class="{ 'countdown-urgent': countdownUrgent }">
              {{ countdownText }}
            </div>
            <div class="subtext sm-font-size">
              {{ $t('SendBeforeTimerEnds', {}, 'Send amount before the timer ends...') }}
            </div>
          </div>
        </q-card>

        <q-card
          v-if="depositExpired && shiftStatus === 'waiting' && !paidFromWallet"
          class="br-15 q-mt-md q-pa-md text-center"
          :class="getDarkModeClass(darkMode)"
        >
          <div class="subtext">
            {{ $t('SwapOrderExpiredWaiting', {}, 'This order has expired. Waiting for SideShift to update the status.') }}
          </div>
        </q-card>

        <q-card class="br-15 q-mt-md q-pa-lg" :class="getDarkModeClass(darkMode)">
          <div class="summary-row">
            <div class="column">
              <span class="subtext sm-font-size">{{ $t('YouSend', {}, 'You send') }}</span>
              <span class="text-weight-bold">{{ formatAmount(shift.depositAmount) }} {{ shift.depositCoin }}</span>
              <span v-if="shift.depositNetwork" class="subtext sm-font-size">{{ networkName(shift.depositNetwork) }}</span>
            </div>
            <q-icon name="arrow_downward" size="20px" class="subtext" />
            <div class="column">
              <span class="subtext sm-font-size">{{ receiveLabel }}</span>
              <span class="text-weight-bold">{{ receiveAmountText || '—' }} {{ receiveCoin }}</span>
              <span v-if="!isRefund && shift.settleNetwork" class="subtext sm-font-size">{{ networkName(shift.settleNetwork) }}</span>
            </div>
          </div>
          <div v-if="rateText" class="rate-line q-mt-sm text-center subtext sm-font-size">
            {{ rateText }}
          </div>
          <q-separator class="q-my-md" />
          <div v-if="shift.settleAddress" class="detail-row">
            <span class="subtext sm-font-size">{{ $t('ReceivingAddress', {}, 'Receiving address') }}</span>
            <span class="detail-value" @click="copyToClipboard(shift.settleAddress)">
              {{ shift.settleAddress }}
            </span>
          </div>
          <div v-if="shift.refundAddress" class="detail-row q-mt-sm">
            <span class="subtext sm-font-size">{{ $t('RefundAddress', {}, 'Refund address') }}</span>
            <span class="detail-value" @click="copyToClipboard(shift.refundAddress)">
              {{ shift.refundAddress }}
            </span>
          </div>
        </q-card>

        <q-card
          v-if="settlementTxid"
          class="br-15 q-mt-md q-pa-lg text-center"
          :class="getDarkModeClass(darkMode)"
        >
          <div class="subtext sm-font-size">{{ txLabel }}</div>
          <div class="txid q-mt-xs" @click="copyToClipboard(settlementTxid)">
            {{ settlementTxid }}
          </div>
          <q-btn
            flat
            dense
            no-caps
            color="primary"
            icon="content_copy"
            :label="$t('Copy', {}, 'Copy')"
            class="q-mt-xs"
            @click="copyToClipboard(settlementTxid)"
          />
          <div v-if="updatedAtText" class="subtext sm-font-size q-mt-sm">
            {{ updatedAtText }}
          </div>
        </q-card>

        <div v-if="!isTerminal" class="text-center q-mt-md">
          <div v-if="pollError" class="poll-warning q-mb-sm">
            {{ pollError }}
          </div>
          <div class="subtext sm-font-size">
            {{ $t('SwapStatusAutoUpdates', {}, 'This page updates automatically.') }}
          </div>
        </div>

        <q-btn
          v-if="isTerminal"
          rounded
          class="button full-width q-mt-lg"
          :label="terminalActionLabel"
          @click="goToSwap"
        />
      </template>
    </div>
  </q-pull-to-refresh>
</template>

<script>
import HeaderNav from 'src/components/header-nav'
import { getDarkModeClass } from 'src/utils/theme-darkmode-utils'
import { formatWithLocale } from 'src/utils/denomination-utils'

const TERMINAL_STATUSES = ['settled', 'refunded', 'expired']
const REFUND_STATUSES = ['refund', 'refunding', 'refunded']

export default {
  name: 'CryptoSwapStatusPage',
  components: {
    HeaderNav
  },
  props: {
    shiftId: {
      type: String,
      default: ''
    }
  },
  data () {
    return {
      shift: null,
      loading: true,
      loadError: '',
      pollError: '',
      pollTimer: null,
      countdownTimer: null,
      now: Date.now(),
      fetching: false,
      requestId: 0
    }
  },
  watch: {
    shiftId (value, oldValue) {
      if (String(value || '') === String(oldValue || '')) return
      this.stopPolling()
      this.stopCountdown()
      this.requestId++
      this.fetching = false
      this.shift = null
      this.loading = true
      this.loadError = ''
      this.pollError = ''
      this.fetchShift(true)
    }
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
    paidFromWallet () {
      return String(this.$route?.query?.paid || '') === '1'
    },
    rawStatus () {
      return String(this.shift?.status || '').toLowerCase()
    },
    shiftStatus () {
      if (this.rawStatus !== 'multiple') return this.rawStatus
      const deposits = Array.isArray(this.shift?.deposits) ? this.shift.deposits : []
      if (!deposits.length) return this.rawStatus
      const statuses = deposits.map(deposit => String(deposit?.status || '').toLowerCase())
      if (statuses.some(status => !TERMINAL_STATUSES.includes(status))) return this.rawStatus
      if (statuses.includes('settled')) return 'settled'
      if (statuses.includes('refunded')) return 'refunded'
      if (statuses.includes('expired')) return 'expired'
      return this.rawStatus
    },
    isTerminal () {
      return TERMINAL_STATUSES.includes(this.shiftStatus)
    },
    isRefund () {
      return REFUND_STATUSES.includes(this.shiftStatus)
    },
    statusColor () {
      if (this.shiftStatus === 'settled') return 'positive'
      if (REFUND_STATUSES.includes(this.shiftStatus)) return 'warning'
      if (this.shiftStatus === 'expired') return 'grey-7'
      if (this.shiftStatus === 'review') return 'info'
      return 'primary'
    },
    statusInfo () {
      const waitingDescription = this.paidFromWallet
        ? this.$t('SwapWaitingForDepositPaidDesc', {}, 'Your payment has been sent. Waiting for SideShift to detect your deposit.')
        : this.$t('SwapWaitingForDepositDesc', {}, 'Send the deposit to the address below. This page updates automatically.')

      const statusMap = {
        waiting: {
          title: this.$t('SwapWaitingForDeposit', {}, 'Waiting for deposit'),
          description: waitingDescription,
          icon: 'schedule'
        },
        pending: {
          title: this.$t('SwapDepositDetected', {}, 'Deposit detected'),
          description: this.$t('SwapDepositDetectedDesc', {}, 'Waiting for network confirmation.'),
          icon: 'hourglass_empty'
        },
        processing: {
          title: this.$t('SwapProcessing', {}, 'Processing swap'),
          description: this.$t('SwapProcessingDesc', {}, 'Deposit confirmed. SideShift is processing your swap.'),
          icon: 'sync'
        },
        review: {
          title: this.$t('SwapUnderReview', {}, 'Under review'),
          description: this.$t('SwapUnderReviewDesc', {}, 'This swap is under review by SideShift. This page updates automatically.'),
          icon: 'manage_search'
        },
        settling: {
          title: this.$t('SwapSettling', {}, 'Settling swap'),
          description: this.$t('SwapSettlingDesc', {}, 'Your swap is settling. Waiting for confirmation on the receiving network.'),
          icon: 'send'
        },
        settled: {
          title: this.$t('SwapSettled', {}, 'Swap complete'),
          description: this.$t('SwapSettledDesc', {}, 'Your swap is complete.'),
          icon: 'check_circle'
        },
        refund: {
          title: this.$t('SwapRefundQueued', {}, 'Refund queued'),
          description: this.$t('SwapRefundQueuedDesc', {}, 'A refund is queued for this swap.'),
          icon: 'undo'
        },
        refunding: {
          title: this.$t('SwapRefunding', {}, 'Refund in progress'),
          description: this.$t('SwapRefundingDesc', {}, 'Your refund is in progress.'),
          icon: 'sync'
        },
        refunded: {
          title: this.$t('SwapRefunded', {}, 'Refunded'),
          description: this.$t('SwapRefundedDesc', {}, 'Your deposit has been refunded.'),
          icon: 'undo'
        },
        expired: {
          title: this.$t('Expired', {}, 'Expired'),
          description: this.$t('SwapExpiredDesc', {}, 'This order expired before a deposit was received.'),
          icon: 'timer_off'
        },
        multiple: {
          title: this.$t('SwapMultipleDeposits', {}, 'Multiple deposits'),
          description: this.$t('SwapMultipleDepositsDesc', {}, 'Multiple deposits were detected for this order. This page updates automatically.'),
          icon: 'layers'
        }
      }

      if (statusMap[this.shiftStatus]) return statusMap[this.shiftStatus]

      return {
        title: this.shiftStatus
          ? this.shiftStatus.charAt(0).toUpperCase() + this.shiftStatus.slice(1)
          : this.$t('Loading', {}, 'Loading'),
        description: this.$t('SwapStatusAutoUpdates', {}, 'This page updates automatically.'),
        icon: 'hourglass_empty'
      }
    },
    remainingMs () {
      const expiresAt = Date.parse(this.shift?.expiresAt || '')
      if (!Number.isFinite(expiresAt)) return null
      return expiresAt - this.now
    },
    depositExpired () {
      return this.remainingMs !== null && this.remainingMs <= 0
    },
    showDepositInstructions () {
      return (
        this.shiftStatus === 'waiting' &&
        !this.paidFromWallet &&
        Boolean(this.shift?.depositAddress) &&
        !this.depositExpired
      )
    },
    countdownText () {
      const remaining = this.remainingMs
      if (remaining === null) return ''
      if (remaining <= 0) return this.$t('Expired', {}, 'Expired')
      const totalSeconds = Math.floor(remaining / 1000)
      const hours = Math.floor(totalSeconds / 3600)
      const minutes = Math.floor((totalSeconds % 3600) / 60)
      const seconds = totalSeconds % 60
      const pad = value => String(value).padStart(2, '0')
      if (hours > 0) return `${hours}:${pad(minutes)}:${pad(seconds)}`
      return `${minutes}:${pad(seconds)}`
    },
    countdownUrgent () {
      return this.remainingMs !== null && this.remainingMs > 0 && this.remainingMs <= 60000
    },
    settleAmountText () {
      if (this.shift?.settleAmount) return this.formatAmount(this.shift.settleAmount)
      const amount = Number(this.shift?.depositAmount)
      const rate = Number(this.shift?.rate)
      if (Number.isFinite(amount) && amount > 0 && Number.isFinite(rate) && rate > 0) {
        return this.formatAmount(amount * rate)
      }
      return ''
    },
    receiveLabel () {
      return this.isRefund
        ? this.$t('Refund', {}, 'Refund')
        : this.$t('YouReceive', {}, 'You receive')
    },
    receiveAmountText () {
      if (this.isRefund) return this.formatAmount(this.shift?.depositAmount)
      return this.settleAmountText
    },
    receiveCoin () {
      return this.isRefund ? (this.shift?.depositCoin || '') : (this.shift?.settleCoin || '')
    },
    rateText () {
      if (this.isRefund) return ''
      if (!this.shift?.depositCoin || !this.shift?.settleCoin) return ''
      const rate = Number(this.shift?.rate)
      if (!Number.isFinite(rate) || rate <= 0) return ''
      return `1 ${this.shift.depositCoin} = ${this.formatAmount(rate)} ${this.shift.settleCoin}`
    },
    settlementTxid () {
      if (!this.shift) return ''
      if (this.shift.settleHash) return this.shift.settleHash
      const deposits = Array.isArray(this.shift.deposits) ? this.shift.deposits : []
      const target = this.shiftStatus === 'refunded' ? 'refunded' : 'settled'
      const deposit = deposits.find(item => String(item?.status || '').toLowerCase() === target && item?.settleHash)
      return deposit?.settleHash || ''
    },
    txLabel () {
      return REFUND_STATUSES.includes(this.shiftStatus)
        ? this.$t('RefundTransaction', {}, 'Refund transaction')
        : this.$t('SettlementTransaction', {}, 'Settlement transaction')
    },
    updatedAtText () {
      if (!this.shift?.updatedAt) return ''
      const formatted = this.formatDate(this.shift.updatedAt)
      if (!formatted) return ''
      return `${this.$t('LastUpdated', {}, 'Last updated')}: ${formatted}`
    },
    terminalActionLabel () {
      return this.shiftStatus === 'expired'
        ? this.$t('TryAgain', {}, 'Try again')
        : this.$t('NewSwap', {}, 'New swap')
    }
  },
  methods: {
    getDarkModeClass,
    formatAmount (value) {
      if (value === '' || value === null || value === undefined) return ''
      return formatWithLocale(value, { max: 8 })
    },
    networkName (network) {
      const key = String(network || '').toLowerCase()
      const names = {
        bitcoin: 'Bitcoin',
        bitcoincash: 'Bitcoin Cash',
        ethereum: 'Ethereum',
        litecoin: 'Litecoin',
        bsc: 'BNB Smart Chain',
        polygon: 'Polygon',
        tron: 'Tron',
        solana: 'Solana',
        arbitrum: 'Arbitrum',
        optimism: 'Optimism',
        base: 'Base',
        avalanche: 'Avalanche'
      }
      return names[key] || key.toUpperCase()
    },
    formatDate (date) {
      const dateObj = new Date(date)
      if (Number.isNaN(dateObj.getTime())) return ''
      const language = this.$store.getters['global/language'] || 'en-US'
      const options = {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
        timeZoneName: 'short'
      }
      try {
        return new Intl.DateTimeFormat([language, 'en-US'], options).format(dateObj)
      } catch {
        return new Intl.DateTimeFormat('en-US', options).format(dateObj)
      }
    },
    copyToClipboard (value) {
      if (!value) return
      this.$copyText(value)
      this.$q.notify({
        color: 'blue-9',
        message: this.$t('CopiedToClipboard', {}, 'Copied to clipboard'),
        icon: 'mdi-clipboard-check',
        timeout: 800
      })
    },
    startPolling () {
      if (this.pollTimer) return
      this.pollTimer = setInterval(() => {
        this.fetchShift(false)
      }, 10000)
    },
    stopPolling () {
      if (this.pollTimer) {
        clearInterval(this.pollTimer)
        this.pollTimer = null
      }
    },
    startCountdown () {
      if (this.countdownTimer) return
      this.now = Date.now()
      this.countdownTimer = setInterval(() => {
        this.now = Date.now()
      }, 1000)
    },
    stopCountdown () {
      if (this.countdownTimer) {
        clearInterval(this.countdownTimer)
        this.countdownTimer = null
      }
    },
    async fetchShift (showSkeleton = true) {
      if (this.fetching) return
      const shiftId = String(this.shiftId || '').trim()

      if (showSkeleton) {
        this.loading = true
        this.loadError = ''
      }

      if (!shiftId) {
        this.loading = false
        this.loadError = this.$t('SwapOrderNotFound', {}, 'Swap order not found.')
        return
      }

      const requestId = ++this.requestId
      this.fetching = true
      try {
        const response = await this.$axios.get('https://sideshift.ai/api/v2/shifts/' + encodeURIComponent(shiftId))
        if (requestId !== this.requestId) return
        const data = response?.data
        if (!data || !data.id) throw new Error('Invalid swap order response')

        this.shift = data
        this.loadError = ''
        this.pollError = ''

        if (this.isTerminal) {
          this.stopPolling()
          this.stopCountdown()
        } else {
          this.startPolling()
          if (this.shiftStatus === 'waiting' && !this.paidFromWallet) {
            this.startCountdown()
          } else {
            this.stopCountdown()
          }
        }
      } catch (error) {
        if (requestId !== this.requestId) return
        const status = error?.response?.status
        const code = error?.response?.data?.error?.code
        const notFound = status === 404 || code === 'NOT_FOUND'

        if (showSkeleton || !this.shift) {
          this.loadError = notFound
            ? this.$t('SwapOrderNotFound', {}, 'Swap order not found.')
            : this.$t('SwapStatusLoadFailed', {}, "Couldn't load swap status. Check your connection and try again.")
          this.stopPolling()
          this.stopCountdown()
        } else if (notFound) {
          this.pollError = this.$t('SwapOrderNotFound', {}, 'Swap order not found.')
          this.stopPolling()
        } else {
          this.pollError = this.$t('SwapStatusRefreshFailed', {}, "Couldn't refresh status. Retrying...")
        }
      } finally {
        if (requestId === this.requestId) {
          this.fetching = false
          if (showSkeleton) this.loading = false
        }
      }
    },
    async refreshPage (done = () => {}) {
      try {
        await this.fetchShift(!this.shift)
      } finally {
        done()
      }
    },
    goToSwap () {
      this.$router.push({ name: 'app-crypto-swap' })
    }
  },
  async mounted () {
    await this.fetchShift(true)
  },
  beforeUnmount () {
    this.requestId++
    this.fetching = false
    this.stopPolling()
    this.stopCountdown()
  }
}
</script>

<style lang="scss" scoped>
.subtext {
  opacity: 0.65;
}
.sm-font-size {
  font-size: 12px;
}
.lg-font-size {
  font-size: 17px;
}
.status-title {
  font-size: 22px;
  font-weight: 700;
  line-height: 1.3;
  overflow-wrap: break-word;
}
.status-description {
  font-size: 14px;
  line-height: 1.4;
  opacity: 0.8;
}
.issue-note {
  font-size: 13px;
  font-weight: 500;
}
.order-id {
  font-size: 12px;
  opacity: 0.55;
  overflow-wrap: anywhere;
}
.section-label {
  font-size: 14px;
  opacity: 0.75;
}
.deposit-amount {
  font-size: 24px;
  font-weight: 700;
}
.qr-wrap {
  display: flex;
  justify-content: center;
}
.deposit-address {
  font-family: 'Courier New', monospace;
  font-size: 13px;
  line-height: 1.4;
  overflow-wrap: anywhere;
  cursor: pointer;
}
.countdown {
  font-size: 28px;
  font-weight: 700;
  color: var(--q-primary);
}
.countdown-urgent {
  color: var(--q-negative);
}
.summary-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  text-align: center;
}
.summary-row .column {
  flex: 1;
  align-items: center;
}
.detail-row {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.detail-value {
  font-size: 13px;
  overflow-wrap: anywhere;
  cursor: pointer;
  opacity: 0.85;
}
.txid {
  font-family: 'Courier New', monospace;
  font-size: 13px;
  overflow-wrap: anywhere;
  word-break: break-all;
  cursor: pointer;
}
.poll-warning {
  font-size: 12px;
  color: var(--q-warning);
}
</style>
