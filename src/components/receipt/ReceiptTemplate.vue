<template>
  <div class="receipt-wrapper" :style="wrapperStyle">
    <div class="receipt-card">
      <div class="receipt-status" :class="isReceived ? 'is-incoming' : 'is-outgoing'">
        <span class="receipt-check">✓</span>
      </div>

      <div class="receipt-hero">
        <div class="receipt-kicker" :class="isReceived ? 'is-incoming' : 'is-outgoing'">
          {{ isReceived ? 'RECEIVED' : 'SENT' }}
        </div>

        <div class="receipt-party">
          <div class="receipt-avatar">
            <img v-if="safePartyLogoSrc" :src="safePartyLogoSrc" alt="" crossorigin="anonymous" referrerpolicy="no-referrer" />
            <span v-else class="receipt-avatar-fallback">◈</span>
          </div>
          <div class="receipt-party-text">
            <div
              v-if="showPartyLabelAbove"
              class="receipt-party-meta receipt-party-meta-above"
            >{{ partyMeta }}</div>
            <div class="receipt-party-name">{{ partyName }}</div>
            <div v-if="!showPartyLabelAbove" class="receipt-party-meta">
              <span>{{ partyMeta }}</span>
              <span
                v-if="merchantData"
                class="receipt-badge"
                :class="merchantData.verified ? 'is-verified' : 'is-unverified'"
              >{{ merchantData.verified ? 'Verified' : 'Unverified' }}</span>
            </div>
          </div>
        </div>

        <div class="receipt-via">{{ viaText }}</div>
      </div>

      <div v-if="isNft && safeNftImageUrl" class="receipt-nft">
        <img :src="safeNftImageUrl" alt="" crossorigin="anonymous" referrerpolicy="no-referrer" />
      </div>

      <div class="receipt-amounts">
        <div class="receipt-row">
          <span class="receipt-row-label">{{ amountLabel }}</span>
          <span class="receipt-row-value">{{ amount }}</span>
        </div>

        <div v-if="!isNft && fiatAmount" class="receipt-row">
          <span class="receipt-row-label">Value at the time</span>
          <span class="receipt-row-value">{{ fiatAmount }}</span>
        </div>

        <div v-if="hasFee && txFeeString" class="receipt-row">
          <span class="receipt-row-label">Network fee</span>
          <span class="receipt-row-value">{{ txFeeString }}</span>
        </div>

        <div v-if="totalAmount" class="receipt-row receipt-total-row">
          <span class="receipt-row-label">{{ isReceived ? 'Total received' : 'Total sent' }}</span>
          <span class="receipt-total-value">{{ totalAmount }}</span>
        </div>

        <div
          v-if="marketMovementText"
          class="receipt-row receipt-market-row"
          :class="marketMovementPositive ? 'is-gain' : 'is-loss'"
        >
          <span class="receipt-row-label">Market movement</span>
          <span class="receipt-row-value">
            <span class="receipt-trend">{{ marketMovementPositive ? '↗' : '↘' }}</span>
            {{ marketMovementText }}
          </span>
        </div>
      </div>

      <div class="receipt-meta">
        <div class="receipt-meta-row">
          <span>Reference ID</span>
          <span class="receipt-meta-value">{{ referenceId }}</span>
        </div>
        <div class="receipt-meta-row">
          <span>Date &amp; Time</span>
          <span class="receipt-meta-value">{{ dateTime }}</span>
        </div>
      </div>

      <div class="receipt-txid">
        <div class="receipt-txid-main">
          <div class="receipt-txid-label">Transaction ID</div>
          <div class="receipt-txid-value">{{ truncatedTxId }}</div>
          <div v-if="explorerLink" class="receipt-explorer">
            View in explorer <span class="receipt-explorer-icon">↗</span>
          </div>
        </div>
        <div v-if="explorerLink && qrSvg" class="receipt-qr" v-html="qrSvg"></div>
      </div>

      <div v-if="hasMemo && transactionMemo" class="receipt-memo">
        <div class="receipt-memo-label">Memo</div>
        <div class="receipt-memo-text">{{ transactionMemo }}</div>
      </div>

      <div class="receipt-callout">
        <span class="receipt-callout-icon">✓</span>
        <div>
          <div class="receipt-callout-title">Secured on Bitcoin Cash</div>
          <div class="receipt-callout-text">This transaction is recorded on the Bitcoin Cash blockchain.</div>
        </div>
      </div>
    </div>

    <div class="receipt-footer">
      <img :src="logoSrc" alt="Paytaca" />
    </div>
  </div>
</template>

<script>
import paytacaLogoHorizontal from 'src/assets/paytaca_logo_horizontal.png'
import QRCode from 'qrcode-svg'

const RECEIPT_IMAGE_HOSTS = [
  'paytaca.com',
  'ipfs.io',
  'nftstorage.link',
  'cloudflare-ipfs.com',
  'gateway.pinata.cloud',
  'meta.riften.net'
]

function safeReceiptImage (url) {
  if (!url) return ''
  if (url.startsWith('data:image/')) return url
  if (!/^[a-z][a-z0-9+.-]*:/i.test(url)) {
    return url.startsWith('//') || url.includes('\\') ? '' : url
  }
  try {
    const parsed = new URL(url)
    if (parsed.protocol !== 'https:') return ''
    const host = parsed.hostname.toLowerCase()
    return RECEIPT_IMAGE_HOSTS.some(allowed => host === allowed || host.endsWith(`.${allowed}`)) ? url : ''
  } catch {
    return ''
  }
}

export default {
  name: 'receipt-template',
  props: {
    isReceived: Boolean,
    partyName: { type: String, default: '' },
    partyMeta: { type: String, default: '' },
    showPartyLabelAbove: Boolean,
    partyLogoSrc: { type: String, default: '' },
    viaText: { type: String, default: '' },
    amountLabel: { type: String, default: 'Amount' },
    amount: { type: String, default: '' },
    fiatAmount: { type: String, default: null },
    dateTime: { type: String, default: '' },
    referenceId: { type: String, default: '' },
    explorerLink: { type: String, default: '' },
    txFeeFormatted: { type: String, default: null },
    hasFee: Boolean,
    txFeeInFiatFormatted: { type: String, default: '' },
    totalAmount: { type: String, default: '' },
    marketMovementText: { type: String, default: '' },
    marketMovementPositive: Boolean,
    merchantData: { type: Object, default: null },
    hasMemo: Boolean,
    transactionMemo: { type: String, default: '' },
    transactionId: { type: String, default: '' },
    isNft: Boolean,
    nftImageUrl: { type: String, default: '' },
    wrapperBackground: { type: String, default: '' }
  },
  data () {
    return {
      logoSrc: paytacaLogoHorizontal
    }
  },
  computed: {
    safePartyLogoSrc () {
      return safeReceiptImage(this.partyLogoSrc)
    },
    safeNftImageUrl () {
      return safeReceiptImage(this.nftImageUrl)
    },
    wrapperStyle () {
      return this.wrapperBackground ? { background: this.wrapperBackground } : null
    },
    truncatedTxId () {
      if (!this.transactionId) return ''
      return `${this.transactionId.slice(0, 8)}...${this.transactionId.slice(-8)}`
    },
    txFeeString () {
      if (!this.txFeeFormatted) return ''
      if (this.txFeeInFiatFormatted) {
        return `${this.txFeeFormatted} (${this.txFeeInFiatFormatted})`
      }
      return this.txFeeFormatted
    },
    qrSvg () {
      if (!this.explorerLink) return ''
      const qrcode = new QRCode({
        content: this.explorerLink,
        width: 88,
        height: 88,
        padding: 2,
        color: '#000000',
        background: '#ffffff',
        ecl: 'M'
      })
      return qrcode.svg()
    }
  }
}
</script>

<style scoped>
.receipt-wrapper {
  width: 390px;
  min-height: 844px;
  display: flex;
  flex-direction: column;
  box-sizing: border-box;
  padding: 96px 16px 18px;
  background: linear-gradient(135deg, #e6f6f0 0%, #edf4f8 100%);
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', 'Roboto', 'Helvetica Neue', Arial, sans-serif;
  color: #1f2a30;
  line-height: 1.4;
}

.receipt-wrapper * {
  box-sizing: border-box;
}

.receipt-card {
  position: relative;
  width: 100%;
  padding: 34px 20px 0;
  background: #ffffff;
  border: 1px solid rgba(128, 128, 128, 0.16);
  border-radius: 28px;
  box-shadow:
    0 24px 60px rgba(15, 23, 42, 0.14),
    0 2px 8px rgba(15, 23, 42, 0.05);
}

.receipt-status {
  position: absolute;
  top: -31px;
  left: 50%;
  transform: translateX(-50%);
  width: 62px;
  height: 62px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #ffffff;
  background: #2f7cf6;
  border: 4px solid #ffffff;
  box-shadow: 0 8px 20px rgba(47, 124, 246, 0.3);
}

.receipt-status.is-incoming {
  background: #18b56b;
  box-shadow: 0 8px 20px rgba(24, 181, 107, 0.3);
}

.receipt-check {
  font-size: 30px;
  font-weight: 800;
  line-height: 1;
}

.receipt-hero {
  text-align: center;
  padding: 4px 0 20px;
}

.receipt-kicker {
  color: #2f7cf6;
  font-size: 11px;
  font-weight: 800;
  letter-spacing: 0.16em;
  text-transform: uppercase;
}

.receipt-kicker.is-incoming {
  color: #18b56b;
}

.receipt-party {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 12px;
  margin-top: 10px;
  text-align: left;
}

.receipt-avatar {
  width: 48px;
  height: 48px;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  overflow: hidden;
  background: rgba(128, 128, 128, 0.08);
}

.receipt-avatar img {
  width: 100%;
  height: 100%;
  object-fit: contain;
}

.receipt-avatar-fallback {
  color: #2f7cf6;
  font-size: 22px;
}

.receipt-party-text {
  min-width: 0;
}

.receipt-party-name {
  font-size: 20px;
  font-weight: 700;
  line-height: 1.25;
  overflow-wrap: anywhere;
}

.receipt-party-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  margin-top: 3px;
  font-size: 12.5px;
  color: #7b8790;
}

.receipt-party-meta-above {
  margin-top: 0;
  margin-bottom: 2px;
}

.receipt-badge {
  display: inline-flex;
  align-items: center;
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 10.5px;
  font-weight: 700;
  line-height: 1.4;
}

.receipt-badge.is-verified {
  color: #22543d;
  background: #c6f6d5;
}

.receipt-badge.is-unverified {
  color: #4a5568;
  background: #e2e8f0;
}

.receipt-via {
  margin-top: 8px;
  font-size: 12px;
  color: #99a3aa;
}

.receipt-nft {
  margin: 0 0 16px;
  border-radius: 16px;
  overflow: hidden;
  background: #f3f5f6;
}

.receipt-nft img {
  display: block;
  width: 100%;
  max-height: 280px;
  object-fit: contain;
}

.receipt-amounts {
  padding: 14px 0 4px;
  border-top: 1px dashed rgba(128, 128, 128, 0.25);
}

.receipt-row {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding: 8px 0;
  font-size: 14.5px;
}

.receipt-row-label {
  flex-shrink: 0;
  color: #7b8790;
  font-size: 13.5px;
}

.receipt-row-value {
  font-weight: 600;
  text-align: right;
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
}

.receipt-total-row {
  align-items: center;
  margin-top: 6px;
  padding-top: 14px;
  border-top: 1px solid rgba(128, 128, 128, 0.18);
}

.receipt-total-value {
  font-size: 19px;
  font-weight: 800;
  text-align: right;
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
}

.receipt-market-row {
  font-weight: 600;
}

.receipt-market-row .receipt-row-label,
.receipt-market-row .receipt-row-value {
  font-weight: 600;
}

.receipt-market-row.is-gain {
  color: #18a05f;
}

.receipt-market-row.is-loss {
  color: #e05252;
}

.receipt-trend {
  font-size: 15px;
  font-weight: 700;
}

.receipt-meta {
  margin: 16px -20px 0;
  padding: 14px 20px;
  background: #f5f7f8;
  border-top: 1px solid #eceff1;
  border-bottom: 1px solid #eceff1;
}

.receipt-meta-row {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  padding: 4px 0;
  font-size: 11.5px;
}

.receipt-meta-row > span:first-child {
  flex-shrink: 0;
  color: #7b8790;
}

.receipt-meta-value {
  font-weight: 600;
  text-align: right;
}

.receipt-txid {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  padding: 16px 0 2px;
}

.receipt-txid-main {
  min-width: 0;
}

.receipt-txid-label {
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: #8b959c;
}

.receipt-txid-value {
  margin-top: 4px;
  font-family: 'Courier New', monospace;
  font-size: 13px;
  color: #333f46;
  word-break: break-all;
}

.receipt-explorer {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  margin-top: 6px;
  color: #2f7cf6;
  font-size: 12.5px;
  font-weight: 600;
}

.receipt-explorer-icon {
  font-size: 13px;
}

.receipt-qr {
  width: 88px;
  height: 88px;
  flex-shrink: 0;
  padding: 0;
  background: #ffffff;
}

.receipt-qr svg {
  display: block;
  width: 88px;
  height: 88px;
}

.receipt-memo {
  margin: 14px 0 0;
  padding: 12px 14px;
  border-radius: 12px;
  background: #f7f8f9;
  border: 1px solid #e7eaec;
}

.receipt-memo-label {
  font-size: 10.5px;
  font-weight: 700;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: #8b959c;
}

.receipt-memo-text {
  margin-top: 4px;
  font-size: 13px;
  line-height: 1.5;
  overflow-wrap: anywhere;
}

.receipt-callout {
  display: flex;
  gap: 10px;
  margin: 16px 0 24px;
  padding: 12px 14px;
  border-radius: 14px;
  background: #eaf7ef;
  border: 1px solid #ccebd8;
}

.receipt-callout-icon {
  flex-shrink: 0;
  width: 22px;
  height: 22px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  background: #18b56b;
  color: #ffffff;
  font-size: 13px;
  font-weight: 800;
}

.receipt-callout-title {
  font-size: 13px;
  font-weight: 700;
}

.receipt-callout-text {
  margin-top: 2px;
  font-size: 11.8px;
  line-height: 1.45;
  color: #66737a;
}

.receipt-footer {
  display: flex;
  justify-content: center;
  margin-top: auto;
  padding-top: 18px;
}

.receipt-footer img {
  height: 34px;
  opacity: 0.9;
}
</style>
