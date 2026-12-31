<template>
  <div class="static-container">
    <QrScanner
      v-model="showQrScanner"
      @decode="onScannerDecode"
    />
    <QRUploader ref="qr-upload" @detect-upload="onScannerDecode" />
    <div id="app-container" class="sticky-header-container" :class="getDarkModeClass(darkMode)">
      <header-nav
        v-if="isSLP || !showSendSuccessPage"
        :title="$t('Send') + ' ' + (asset?.symbol || name || '')"
        :backnavpath="backNavigationPath"
        class="header-nav"
      />
      <q-banner
        v-if="isSLP"
        inline-actions
        class="bg-red text-center q-mt-lg text-bow slp-disabled-banner"
        :class="getDarkModeClass(darkMode)"
      >
        {{ $t('SLPSendWarning') }}
      </q-banner>
      <template v-else>
        <SendSuccessPage
          v-if="showSendSuccessPage"
          :txid="txid"
          :amount-sent="formattedAmountSent"
          :asset-symbol="asset?.symbol || symbol || 'BCH'"
          :fiat-amount="formattedFiatAmountSent"
          :is-cash-token="isCashToken"
          :back-path="backPath || validRedirect"
        />
        <div v-else-if="jpp" class="jpp-panel-container">
          <JppPaymentPanel
            v-if="!jpp.txids?.length"
            :jpp="jpp"
            :wallet="wallet"
            class="q-mx-md"
            @paid="onJppPaymentSucess()"
          />
          <JppPaymentSuccessPanel
            v-else
            :jpp="jpp"
          />
        </div>
        <div
          v-else
          class="send-form-container text-bow"
          :class="['q-mt-xs', getDarkModeClass(darkMode)]"
        >
          <div class="q-pa-md enter-address-container">
            <div v-if="isNFT" class="nft-container">
              <q-img v-if="!image || forceUseDefaultNftImage" :src="defaultNftImage" width="150"/>
              <q-img v-else :src="image" width="150" @error="() => forceUseDefaultNftImage = true"/>
              <div
                class="q-mt-md text-center text-bow"
                :class="getDarkModeClass(darkMode)"
                v-if="tokenType === 'CT-NFT'"
              >
                <span>{{ nftDisplayName }}</span>
                <p style="word-break: break-all;">{{ $t('Commitment') }}: {{ commitment }}</p>
              </div>
            </div>
            <div v-if="scanner.error" class="text-center bg-red-1 text-red q-pa-lg">
              <q-icon name="error" left/> {{ scanner.error }}
            </div>
            <div
              class="send-options-container"
              :class="{ 'is-resolving': resolvingOtherWallet }"
              v-if="!scanner.show && recipients[0]?.recipientAddress === ''"
            >
              <transition name="send-options-fade" @after-leave="centerOtherWalletCard">
                <div v-if="!resolvingOtherWallet" class="send-options-group">
                  <!-- Title Section -->
                  <div class="send-options-header q-mb-lg">
                    <div class="text-h6 text-weight-bold text-center" :class="getDarkModeClass(darkMode)">
                      {{ $t('HowToSend', {}, 'How would you like to send?') }}
                    </div>
                    <div class="text-caption text-center q-mt-xs" :class="getDarkModeClass(darkMode)" style="opacity: 0.7">
                      {{ $t('ChooseMethod', { symbol: isNFT ? 'NFT' : (asset?.symbol || 'BCH') }, `Choose a method to send your ${isNFT ? 'NFT' : (asset?.symbol || 'BCH')}`) }}
                    </div>
                  </div>

                  <!-- Paste Address Option -->
                  <div class="send-option-card pt-card q-mb-md" :class="getDarkModeClass(darkMode)">
                    <div class="send-option-header">
                      <q-icon name="mdi-inbox" size="28px" class="text-grad"/>
                      <div class="send-option-title">
                        <div class="text-subtitle1 text-weight-medium" :class="getDarkModeClass(darkMode)">
                          {{ $t('SendToAddress', {}, 'Send to Address') }}
                        </div>
                        <div class="text-caption" :class="getDarkModeClass(darkMode)" style="opacity: 0.7">
                          {{ $t('EnterOrPasteRecipient', {}, 'Enter or paste recipient address') }}
                        </div>
                      </div>
                    </div>
                
                    <q-input
                      bottom-slots
                      filled
                      :dark="darkMode"
                      v-model="manualAddress"
                      :placeholder="$t('PasteAddressHere')"
                      class="q-mt-md"
                    >
                      <template v-slot:prepend>
                        <q-icon 
                          name="mdi-content-paste" 
                          class="cursor-pointer"
                          @click="pasteFromClipboard"
                        />
                      </template>
                      <template v-slot:append>
                        <q-icon
                          name="mdi-arrow-right"
                          class="cursor-pointer"
                          @click="onScannerDecode(manualAddress, false)"
                        />
                      </template>
                    </q-input>

                    <div
                      v-if="isLegacyAddress"
                      class="warning-banner legacy-warning q-mt-sm"
                      :class="getDarkModeClass(darkMode)"
                      v-html="$t('LegacyAddressWarning')"
                    />
                    <div
                      v-if="isWalletAddress"
                      class="warning-banner wallet-warning q-mt-sm"
                      :class="getDarkModeClass(darkMode)"
                    >
                      {{ $t('SameWalletAddressWarning') }}
                    </div>

                    <q-slide-transition :duration="750">
                      <div v-if="manualAddress && validateAddress(manualAddress)?.valid" class="q-mt-md">
                        <q-btn
                          id="send-to"
                          unelevated
                          no-caps
                          class="full-width bg-grad send-to-btn text-white"
                          size="lg"
                          @click="() => onScannerDecode(manualAddress, false)"
                        >
                          <q-icon name="mdi-send" size="20px" class="q-mr-xs"/>
                          <div class="ellipsis" style="max-width: 80%;">
                            {{ $t('SendTo', {}, 'Send to') }} {{ shortenAddress(manualAddress) }}
                          </div>
                        </q-btn>
                      </div>
                    </q-slide-transition>
                  </div>

                  <!-- Scan QR Options -->
                  <div class="send-option-card pt-card q-mb-md" :class="getDarkModeClass(darkMode)">
                    <div class="send-option-header">
                      <q-icon name="mdi-qrcode-scan" size="28px" class="text-grad"/>
                      <div class="send-option-title">
                        <div class="text-subtitle1 text-weight-medium" :class="getDarkModeClass(darkMode)">
                          {{ $t('ScanQRCode', {}, 'Scan QR Code') }}
                        </div>
                        <div class="text-caption" :class="getDarkModeClass(darkMode)" style="opacity: 0.7">
                          {{ $t('ScanOrUploadQR', {}, 'Scan with camera or upload QR image') }}
                        </div>
                      </div>
                    </div>

                    <div class="row q-gutter-sm q-mt-md">
                      <div class="col">
                        <q-btn
                          unelevated
                          no-caps
                          class="full-width scan-option-btn"
                          :style="`border: 2px solid ${getThemeColor()}; color: ${getThemeColor()};`"
                          @click="showQrScanner = true"
                        >
                          <div class="column items-center q-py-sm">
                            <q-icon name="mdi-qrcode-scan" size="32px"/>
                            <div class="text-caption q-mt-xs">{{ $t('Camera', {}, 'Camera') }}</div>
                          </div>
                        </q-btn>
                      </div>
                      <div class="col">
                        <q-btn
                          unelevated
                          no-caps
                          class="full-width scan-option-btn"
                          :style="`border: 2px solid ${getThemeColor()}; color: ${getThemeColor()};`"
                          @click="$refs['qr-upload'].$refs['q-file'].pickFiles()"
                        >
                          <div class="column items-center q-py-sm">
                            <q-icon name="mdi-upload" size="32px"/>
                            <div class="text-caption q-mt-xs">{{ $t('Upload', {}, 'Upload') }}</div>
                          </div>
                        </q-btn>
                      </div>
                    </div>
                  </div>
                </div>
              </transition>

              <!-- Send to Other Wallets Option -->
              <div ref="otherWalletCard" v-if="otherWallets.length > 0" class="send-option-card pt-card q-mb-md" :class="getDarkModeClass(darkMode)">
                <div class="send-option-header">
                  <q-icon name="mdi-wallet" size="28px" class="text-grad"/>
                  <div class="send-option-title">
                    <div class="text-subtitle1 text-weight-medium" :class="getDarkModeClass(darkMode)">
                      {{ $t('SendToYourOtherWallets', {}, 'Send to Your Other Wallets') }}
                    </div>
                    <div class="text-caption" :class="getDarkModeClass(darkMode)" style="opacity: 0.7">
                      {{ $t('SelectWalletToSend', {}, 'Select a wallet to send funds to') }}
                    </div>
                  </div>
                </div>

                <q-select
                  v-model="selectedOtherWallet"
                  :options="otherWallets"
                  option-label="name"
                  :dark="darkMode"
                  filled
                  :loading="generatingOtherWalletAddress"
                  :disable="generatingOtherWalletAddress"
                  class="q-mt-md"
                  :placeholder="$t('SelectWallet', {}, 'Select a wallet')"
                  @update:model-value="onOtherWalletSelected"
                >
                  <template v-slot:option="scope">
                    <q-item v-bind="scope.itemProps" class="text-bow" :class="getDarkModeClass(darkMode)">
                      <q-item-section>
                        <q-item-label>{{ scope.opt.name }}</q-item-label>
                      </q-item-section>
                    </q-item>
                  </template>
                </q-select>
              </div>

              <transition name="send-options-fade">
                <div v-if="!resolvingOtherWallet" class="send-options-group">
                  <!-- Select from Address Book Option -->
                  <div class="send-option-card pt-card q-mb-md" :class="getDarkModeClass(darkMode)">
                    <div class="send-option-header">
                      <q-icon name="mdi-book-open-variant" size="28px" class="text-grad"/>
                      <div class="send-option-title">
                        <div class="text-subtitle1 text-weight-medium" :class="getDarkModeClass(darkMode)">
                          {{ $t('SelectFromAddressBook', {}, 'Select from Address Book') }}
                        </div>
                        <div class="text-caption" :class="getDarkModeClass(darkMode)" style="opacity: 0.7">
                          {{ $t('SelectContactFromAddressBook', {}, 'Choose a contact from your address book') }}
                        </div>
                      </div>
                    </div>

                    <q-btn
                      unelevated
                      no-caps
                      class="full-width bg-grad q-mt-md text-white"
                      size="lg"
                      @click="navigateToAddressBook"
                    >
                      <q-icon name="mdi-book-open-variant" size="20px" class="q-mr-xs"/>
                      {{ $t('OpenAddressBook', {}, 'Open Address Book') }}
                    </q-btn>
                  </div>

                  <!-- Gift Link Option (only for BCH) -->
                  <div v-if="asset.id === 'bch'" class="send-option-card pt-card gift-option-card" :class="getDarkModeClass(darkMode)">
                    <div class="send-option-header">
                      <q-icon name="mdi-gift" size="28px" class="text-grad"/>
                      <div class="send-option-title">
                        <div class="text-subtitle1 text-weight-medium" :class="getDarkModeClass(darkMode)">
                          {{ $t('ShareableGiftLink', {}, 'Shareable Gift Link') }}
                        </div>
                        <div class="text-caption" :class="getDarkModeClass(darkMode)" style="opacity: 0.7">
                          {{ $t('CreateLinkAnyone', {}, 'Create a link that anyone can claim') }}
                        </div>
                      </div>
                    </div>

                    <q-btn
                      unelevated
                      no-caps
                      class="full-width bg-grad q-mt-md text-white"
                      size="lg"
                      @click="navigateToCreateGift"
                    >
                      <q-icon name="mdi-gift-open" size="20px" class="q-mr-xs"/>
                      {{ $t('CreateGiftLink', {}, 'Create Gift Link') }}
                    </q-btn>

                    <div class="gift-benefits q-mt-md">
                      <div class="benefit-item" :class="getDarkModeClass(darkMode)">
                        <q-icon name="mdi-share-variant" size="16px" class="q-mr-xs"/>
                        <span class="text-caption">{{ $t('ShareViaLink', {}, 'Share via link') }}</span>
                      </div>
                      <div class="benefit-item" :class="getDarkModeClass(darkMode)">
                        <q-icon name="mdi-account-multiple" size="16px" class="q-mr-xs"/>
                        <span class="text-caption">{{ $t('AnyoneCanClaim', {}, 'Anyone can claim') }}</span>
                      </div>
                      <div class="benefit-item" :class="getDarkModeClass(darkMode)">
                        <q-icon name="mdi-recycle" size="16px" class="q-mr-xs"/>
                        <span class="text-caption">{{ $t('RecoverIfUnclaimed', {}, 'Recover if unclaimed') }}</span>
                      </div>
                    </div>
                  </div>
                </div>
              </transition>
            </div>
            <div class="q-pa-md text-center text-weight-medium">
              {{ scanner.decodedContent }}
            </div>
          </div>
          <div
            v-if="recipients[0].recipientAddress !== ''"
            class="q-px-lg"
            :style="isNFT ? 'margin-top: 25px' : ''"
          >
            <form class="q-pa-sm send-form" @submit.prevent="handleSubmit">
              <div
                class="recipients-pager"
                ref="recipientsPager"
                @scroll.passive="onRecipientsScroll"
              >
                <div
                  v-for="(recipient, index) in recipients"
                  v-bind:key="index"
                  class="recipient-slide"
                >
                  <div class="recipient-slide-inner" :class="getDarkModeClass(darkMode)">
                    <div class="recipient-card-header row items-center no-wrap">
                      <span class="recipient-card-title">
                        {{ $t('Recipient') }} #{{ index + 1 }}
                      </span>
                      <q-icon
                        v-if="inputExtras[index].incorrectAddress"
                        name="error"
                        size="16px"
                        color="negative"
                        class="q-ml-xs"
                      />
                      <q-space />
                      <div class="recipient-header-actions row items-center no-wrap">
                        <q-btn
                          v-if="index === recipients.length - 1 && recipients.length < 10 && !sending && !isCauldronSend"
                          icon="add"
                          round
                          unelevated
                          size="sm"
                          color="primary"
                          class="recipient-action-btn"
                          @click="addAnotherRecipient"
                        />
                        <div
                          v-if="recipients.length > 1"
                          class="recipients-nav row items-center no-wrap"
                        >
                          <q-btn
                            icon="chevron_left"
                            round
                            unelevated
                            size="sm"
                            color="primary"
                            class="recipient-action-btn"
                            :disable="currentRecipientIndex === 0"
                            @click="scrollToRecipient(currentRecipientIndex - 1)"
                          />
                          <div class="recipients-dots row items-center">
                            <span
                              v-for="(recipient, dotIndex) in recipients"
                              v-bind:key="`dot-${dotIndex}`"
                              class="recipients-dot"
                              :class="{ active: dotIndex === currentRecipientIndex }"
                              @click="scrollToRecipient(dotIndex)"
                            />
                          </div>
                          <q-btn
                            icon="chevron_right"
                            round
                            unelevated
                            size="sm"
                            color="primary"
                            class="recipient-action-btn"
                            :disable="currentRecipientIndex === recipients.length - 1"
                            @click="scrollToRecipient(currentRecipientIndex + 1)"
                          />
                        </div>
                        <q-btn
                          v-if="recipients.length > 1 && !sending"
                          icon="close"
                          round
                          unelevated
                          size="sm"
                          color="negative"
                          class="recipient-action-btn"
                          @click="confirmRemoveRecipient(index)"
                        />
                      </div>
                    </div>

                    <template v-if="!isNFT">
                      <SendPageForm
                        :recipient="recipients[index]"
                        :inputExtras="inputExtras[index]"
                        :asset="asset"
                        :index="index"
                        :showQrScanner="showQrScanner"
                        :computingMax="computingMax"
                        :calculatingCauldronTrade="calculatingCauldronTrade"
                        :selectedAssetMarketPrice="selectedAssetMarketPrice"
                        :isNFT="isNFT"
                        :currentWalletBalance="currentWalletBalances[index].balance"
                        :currentWalletBalanceAssetId="currentWalletBalances[index].assetId"
                        :cauldronErrorMessage="resolveCauldronTradePrepErrorMessageFromIndex(index)"
                        :cauldronStatusMessage="getPoolTrackerStatus(index)?.statusMessage"
                        :currentSendPageCurrency="currentSendPageCurrency"
                        :setMaximumSendAmount="setMaximumSendAmount"
                        :defaultSelectedFtChangeAddress="userSelectedChangeAddress"
                        :ensureChangeAddressOptions="ensureFtChangeAddressData"
                        :walletType="walletType"
                        @on-qr-scanner-click="onQRScannerClick"
                        @on-input-focus="onInputFocus"
                        @on-input-blur="onInputBlur"
                        @on-recipient-input="onRecipientInput"
                        @on-address-set="onAddressSet"
                        @on-empty-recipient="onEmptyRecipient"
                        @on-selected-denomination-change="onSelectedDenomination"
                        @on-qr-uploader-click="onQRUploaderClick"
                        @on-selected-change-address="onUserSelectedChangeAddress"
                        @on-cauldron-toggle="onCauldronToggle"
                        :cauldron-tokens="cauldronPayWithTokens"
                        :cauldron-disabled="recipients.length > 1"
                        :trade-results="tradeResults"
                        :sending="sending"
                        :focused-field="currentRecipientIndex === index ? focusedInputField : ''"
                        ref="sendPageRef"
                      />
                    </template>

                    <template v-else>
                      <SendPageForm
                        :recipient="recipients[index]"
                        :inputExtras="inputExtras[index]"
                        :asset="asset"
                        :index="index"
                        :showQrScanner="showQrScanner"
                        :computingMax="computingMax"
                        :selectedAssetMarketPrice="selectedAssetMarketPrice"
                        :isNFT="isNFT"
                        :currentWalletBalance="currentWalletBalances[index].balance"
                        :currentWalletBalanceAssetId="currentWalletBalances[index].assetId"
                        :cauldronErrorMessage="resolveCauldronTradePrepErrorMessageFromIndex(index)"
                        :cauldronStatusMessage="getPoolTrackerStatus(index)?.statusMessage"
                        :currentSendPageCurrency="currentSendPageCurrency"
                        :setMaximumSendAmount="setMaximumSendAmount"
                        :walletType="walletType"
                        :sending="sending"
                        @on-qr-scanner-click="onQRScannerClick"
                        @on-input-focus="onInputFocus"
                        @on-input-blur="onInputBlur"
                        @on-recipient-input="onRecipientInput"
                        @on-address-set="onAddressSet"
                        @on-empty-recipient="onEmptyRecipient"
                        @on-selected-denomination-change="onSelectedDenomination"
                        @on-qr-uploader-click="onQRUploaderClick"
                        @on-selected-change-address="onUserSelectedChangeAddress"
                        @on-cauldron-toggle="onCauldronToggle"
                        ref="sendPageRef"
                      />
                    </template>
                  </div>
                </div>
              </div>

              <div class="row" v-if="sending">
                <div class="col-12 text-center">
                  <ProgressLoader />
                </div>
              </div>
            </form>
          </div>

        </div>
      </template>

      <KeyboardSlidePanel
        :panel-visible="(customKeyboardState === 'show' || (formActive && !disableSending)) && !sending"
        :keyboard-state="customKeyboardState"
        slide-only
        hide-check-key
        @addKey="setAmount"
        @makeKeyAction="makeKeyAction"
        @backPressed="customKeyboardState = 'dismiss'"
      >
        <template #slide>
          <DragSlide
            :disable="!canSlide"
            :amount-bch="totalBchAmountToSend"
            disable-absolute-bottom
            @swiped="slideToSubmit"
            @large-send-dialog="onLargeSendDialog"
          />
        </template>
      </KeyboardSlidePanel>
    </div>

    <Pin
      v-model:pin-dialog-action="pinDialogAction"
      @nextAction="pinDialogNextAction"
    />
    <BiometricWarningAttempt
      :warning-attempts="warningAttemptsStatus"
      @closeBiometricWarningAttempts="verifyBiometric()"
    />
  </div>
</template>

<script>
import { markRaw } from 'vue'
import { pushNotificationsManager } from 'src/boot/push-notifications'
import { getMnemonic, Wallet, Address } from 'src/wallet'
import { getNetworkTimeDiff } from 'src/utils/time'
import { getCashbackAmount } from 'src/utils/engagementhub-utils/engagementhub-utils'
import { getDarkModeClass } from 'src/utils/theme-darkmode-utils'
import { parsePaymentUri } from 'src/wallet/payment-uri'
import Watchtower from 'watchtower-cash-js'
import WatchtowerExtended from 'src/lib/watchtower'
import {
  generateReceivingAddress,
  getDerivationPathForWalletType,
  generateAddressSetWithoutSubscription
} from 'src/utils/address-generation-utils'
import { toTokenAddress } from 'src/utils/crypto'
import axios from 'axios'
import {
  getWalletByNetwork,
  convertTokenAmount
} from 'src/wallet/chipnet'
import {
  getAssetDenomination,
  parseFiatCurrency,
  convertToBCH,
  customNumberFormatting,
  formatWithLocale,
  getDenomDecimals,
  getLocaleSeparators
} from 'src/utils/denomination-utils'
import {
  parseKey,
  adjustSplicedAmount,
  formatWithLocaleSelective
} from 'src/utils/custom-keyboard-utils'
import * as sendPageUtils from 'src/utils/send-page-utils'
import { parseRouteString, stringifyRoute } from 'src/router/utils'
import { processMerchantOtcPoints } from 'src/utils/engagementhub-utils/rewards'
import { updateAssetBalanceOnLoad } from 'src/utils/asset-utils'
import { fetchSwapMarkets } from 'src/wallet/cauldron/tokens'
import { fetchFavorites } from 'src/utils/asset-settings'
import { raiseNotifyError } from 'src/utils/notify-utils'

import DragSlide from 'src/components/drag-slide.vue'
import Pin from 'src/components/pin/index.vue'
import BiometricWarningAttempt from 'src/components/authOption/biometric-warning-attempt.vue'
import { NativeBiometric } from 'capacitor-native-biometric'
import JppPaymentPanel from 'src/components/JppPaymentPanel.vue'
import ProgressLoader from 'src/components/ProgressLoader'
import HeaderNav from 'src/components/header-nav'
import KeyboardSlidePanel from 'src/components/KeyboardSlidePanel.vue'
import QrScanner from 'src/components/qr-scanner.vue'
import SendPageForm from 'src/components/send-page/SendPageForm.vue'
import QRUploader from 'src/components/QRUploader'
import PointsReceivedDialog from 'src/components/rewards/dialogs/PointsReceivedDialog.vue'
import SendSuccessPage from 'src/components/send-page/SendSuccessPage.vue'
import JppPaymentSuccessPanel from 'src/components/send-page/JppPaymentSuccessPanel.vue'
import { hexToRef } from 'src/utils/reference-id-utils'
import { MultiCauldronPoolTracker } from 'src/wallet/cauldron/pool-tracker'
import { executeSendWithCauldron, prepareSendWithCauldron, CauldronSendError, calculateMaxSpendableForCauldron, TradePrepErrorCode } from 'src/wallet/cauldron/send'
import { debounce } from 'quasar'
import { processEliteEligibility } from 'src/utils/engagementhub-utils/elite-program'
import { buildEliteOtcClaim } from 'src/utils/engagementhub-utils/elite-claim'

const erc721IdRegexp = /erc721\/(0x[0-9a-f]{40}):(\d+)/i
const SEND_SUCCESS_PENDING_KEY = 'paytaca-send-success-pending'
// Maximum age for pending success state (24 hours in milliseconds)
const SEND_SUCCESS_PENDING_MAX_AGE_MS = 24 * 60 * 60 * 1000
// Cap BCH inputs so wallets with thousands of UTXOs select the largest
// handful server-side instead of building an unbounded transaction.
const BCH_SEND_MAX_INPUTS = 400
const BCH_FEE_RATE = 1.2
const TX_OVERHEAD_SIZE = 10
const P2PKH_INPUT_SIZE = 148
const P2PKH_OUTPUT_SIZE = 34
const TOKEN_INPUT_SIZE = 192
const TOKEN_OUTPUT_SIZE = 77
const TOKEN_OUTPUT_DUST = 1000

function getProjectedSendFee ({ inputCount = 0, outputCount = 0, tokenInputCount = 0, tokenOutputCount = 0 }) {
  const size = TX_OVERHEAD_SIZE +
    inputCount * P2PKH_INPUT_SIZE +
    outputCount * P2PKH_OUTPUT_SIZE +
    tokenInputCount * TOKEN_INPUT_SIZE +
    tokenOutputCount * TOKEN_OUTPUT_SIZE
  return Math.ceil(size * BCH_FEE_RATE)
}

export default {
  name: 'Send-page',

  components: {
    DragSlide,
    JppPaymentPanel,
    ProgressLoader,
    HeaderNav,
    KeyboardSlidePanel,
    QrScanner,
    SendPageForm,
    QRUploader,
    PointsReceivedDialog,
    Pin,
    BiometricWarningAttempt,
    SendSuccessPage,
    JppPaymentSuccessPanel,
  },

  props: {
    network: {
      type: String,
      default: 'BCH'
    },
    assetId: {
      type: String,
      required: true
    },
    tokenType: {
      type: [Number, String],
      required: false,
      default: 1
    },
    simpleNft: {
      type: Boolean,
      required: false,
      default: false
    },
    symbol: {
      type: String,
      required: false
    },
    amount: {
      type: Number,
      required: false
    },
    fungible: {
      type: String,
      required: false
    },
    fixed: {
      type: Boolean,
      required: false
    },
    recipient: {
      type: String,
      required: false
    },
    /** For NFTs; image url of nft */
    image: {
      type: String,
      required: false
    },
    /** For NFTs; name of nft */
    name: {
      type: String,
      required: false
    },
    /** For Cashtoken NFTs */
    commitment: {
      type: String,
      required: false
    },
    /** For Cashtoken NFTs */
    capability: {
      type: String,
      required: false
    },
    paymentUrl: {
      type: String,
      required: false
    },
    backPath: {
      type: String,
      default: null
    },
    chatRoomId: {
      type: String,
      default: null
    }
  },

  data () {
    return {
      asset: {
        id: '',
        name: '',
        symbol: '',
        decimals: 0,
        logo: null,
        balance: 0
      },
      scanner: {
        show: false,
        frontCamera: false,
        error: '',
        decodedContent: ''
      },

      currentRecipientIndex: 0,
      recipients: [{
        amount: '',
        fiatAmount: '',
        cauldronAmount: '',
        fixedAmount: false,
        recipientAddress: '',
        paymentAckMemo: ''
      }],
      inputExtras: [{
        amountFormatted: '0',
        fiatFormatted: '0',
        balanceExceeded: false,
        setMax: false,
        emptyRecipient: false,
        selectedDenomination: 'BCH',
        isBip21: false,
        isLegacyAddress: false,
        isWalletAddress: false,
        cashbackData: null,
        merchantData: null,
        incorrectAddress: false,
        cauldron: {
          enable: false,
          token: null,
          amountFormatted: '0',
        }
      }],
      currentWalletBalances: [{ balance: 0, assetId: '' }],
      pinDialogAction: '',
      warningAttemptsStatus: 'dismiss',

      calculatingCauldronTrade: false,
      poolTracker: new MultiCauldronPoolTracker({
        enableGuanaco: () => !this.$store.getters['global/isChipnet'],
        reconnectionOpts: { enable: true, baseInterval: 3000, exponentialBackoff: 1.25, maxAttempts: 10 },
      }),
      /** @type {(import("@cashlab/cauldron").TradeResult | undefined)[]} */
      tradeResults: [],
      approvedConversion: null,
      preparedConversion: null,
      /** @type {(import("src/wallet/cauldron/send").TradePrepErrorCode | undefined)[]} */
      cauldronTradePrepErrors: [],
      swapMarkets: [],
      chipnetPayWithTokens: [],

      /** @type {Wallet} */
      wallet: null,
      walletType: '',
      isSLP: this.assetId?.startsWith?.('slp/'),
      isCashToken: this.assetId?.startsWith?.('ct/'),
      forceUseDefaultNftImage: false,
      manualAddress: '',
      networkTimeDiff: 0,
      disableSending: false,
      jpp: null,
      bip21Expires: null,
      sending: false,
      txid: '',
      txTimestamp: Date.now(),
      customKeyboardState: 'dismiss',
      showQrScanner: false,
      computingMax: false,
      paymentCurrency: null,
      selectedDenomination: 'BCH',
      payloadAmount: 0,
      totalAmountSent: 0,
      totalFiatAmountSent: 0,
      isLegacyAddress: false,
      isWalletAddress: false,
      userSelectedChangeAddress: '',
      ftConnectedAppsLoaded: false,
      ftConnectedAppsLoadPromise: null,
      ftWalletAddressesLoadPromise: null,
      focusedInputField: '',
      isScrolledToBottom: false,
      priceId: null,
      priceIdPrice: null,
      priceIdCurrency: null,
      selectedOtherWallet: null,
      generatingOtherWalletAddress: false,
      resolvingOtherWallet: false,
      showSendSuccessPage: false,
      autoFocusTriggered: false
    }
  },

  computed: {
    cauldronPayWithTokens () {
      if (this.isChipnet) return this.chipnetPayWithTokens
      const assets = new Map(this.$store.getters['assets/getAssets']
        .filter(asset => asset?.balance > 0)
        .map(asset => [asset.id, asset]))
      return this.swapMarkets.flatMap(market => {
        const asset = assets.get('ct/' + market.token_id)
        if (!asset) return []
        const registryDecimals = market.bcmr?.token?.decimals
        if (asset.decimals != null && registryDecimals != null && Number(asset.decimals) !== registryDecimals) return []
        const decimals = asset.decimals == null ? registryDecimals : Number(asset.decimals)
        return Number.isInteger(decimals) && decimals >= 0 && decimals <= 100 ? [{ ...asset, decimals }] : []
      })
    },
    darkMode () {
      return this.$store.getters['darkmode/getStatus']
    },
    denomination () {
      if (this.isSLP || this.isCashToken) return 'BCH'
      return this.$store.getters['global/denomination']
    },
    backNavigationPath () {
      if (this.backPath) {
        const parsed = parseRouteString(this.backPath)
        if (parsed) return parsed
      }
      return '/'
    },
    theme () {
      return this.$store.getters['global/theme']
    },
    isChipnet () {
      return this.$store.getters['global/isChipnet']
    },
    hideFooter () {
      if (this.customKeyboardState === 'show') return true
      if (this.formActive && this.customKeyboardState !== 'show') return true
      if (this.sending) return true
      if (this.isScrolledToBottom) return true

      return false
    },
    isFungibleCashtoken() {
      return this.asset?.id?.startsWith?.('ct/') && this.asset?.is_nft;
    },
    isNFT () {
      if (erc721IdRegexp.test(this.assetId)) return true
      if (this.tokenType === 1 && this.simpleNft) return true

      return this.tokenType === 65 || this.tokenType === 'CT-NFT'
    },
    nftDisplayName () {
      // Check name prop first
      if (this.name && this.name.trim()) {
        return this.name
      }
      
      // Check asset.name as fallback (might be populated from assetData or metadata)
      if (this.asset?.name && this.asset.name.trim()) {
        return this.asset.name
      }
      
      // Otherwise, extract and truncate category ID from assetId
      if (this.assetId && this.assetId.startsWith('ct/')) {
        const categoryId = this.assetId.split('/')[1]
        if (categoryId) {
          // Truncate category ID: first 6 chars + ... + last 6 chars
          if (categoryId.length > 12) {
            return `${categoryId.substring(0, 6)}...${categoryId.substring(categoryId.length - 6)}`
          }
          return categoryId
        }
      }
      
      // Fallback
      return 'NFT'
    },
    defaultNftImage () {
      if (!this.isNFT) return ''
      if (this.image && !this.forceUseDefaultNftImage) return ''

      const tokenId = this.assetId.split('slp/')[1]
      return this.$store.getters['global/getDefaultAssetLogo']?.(tokenId)
    },
    selectedAssetMarketPrice () {
      if (!this.assetId) return
      return this.$store.getters['market/getAssetPrice'](this.assetId, this.currentSendPageCurrency())
    },
    currencyOptions () {
      return this.$store.getters['market/currencyOptions']
    },
    selectedMarketCurrency () {
      const currency = this.$store.getters['market/selectedCurrency']
      return currency && currency.symbol
    },
    totalBchAmountToSend () {
      if (this.assetId !== 'bch' || this.isNFT) return 0
      return this.recipients.reduce(
        (sum, recipient) => sum + Math.round((Number(recipient.amount) || 0) * 1e8),
        0
      ) / 1e8
    },
    canSlide () {
      if (this.sending || this.disableSending) return false
      if (this.calculatingCauldronTrade) {
        if (this.inputExtras.some(extra => extra?.cauldron?.enable)) return false;
      }
      if (this.isNFT) return true
      return (
        // check if amount is greater than zero
        this.recipients.map(a => a.amount > 0).findIndex(i => !i) < 0 &&
        // check if there are any amount that exceeded current balance
        this.inputExtras.map(a => a.balanceExceeded).findIndex(i => i) < 0 &&
        // check if there are any empty recipients
        (
          this.inputExtras.map(a => a.emptyRecipient).findIndex(i => i) < 0 &&
          this.recipients.map(a => !!a.recipientAddress).findIndex(i => !i) < 0
        )
      )
    },
    formActive () {
      return this.recipients.some(r => !!r.recipientAddress)
    },
    connectedApps () {
      const distinct = (value, index, list) => {
        return list.findIndex(
          (item) => item.address === value.address && item.app_url === value.app_url
        ) === index
      }

      return this.$store.getters['global/walletConnectedApps']?.filter(distinct)
    },
    otherWallets () {
      const vault = this.$store.getters['global/getVault'] || []
      const currentWalletIndex = this.$store.getters['global/getWalletIndex']
      
      return vault
        .map((wallet, index) => {
          // Skip deleted wallets and current wallet
          if (wallet?.deleted === true || index === currentWalletIndex) {
            return null
          }
          
          // Get wallet name or fallback to 'Personal Wallet'
          const name = wallet?.name || 'Personal Wallet'
          
          // Get wallet hash based on network (mainnet vs chipnet)
          const walletData = this.isChipnet ? wallet?.chipnet : wallet?.wallet
          const walletHash = walletData?.bch?.walletHash || 
                            walletData?.BCH?.walletHash ||
                            null
          
          return {
            index,
            name,
            walletHash
          }
        })
        .filter(wallet => wallet !== null && wallet.walletHash !== null)
    },
    formattedAmountSent () {
      if (!this.totalAmountSent || this.totalAmountSent <= 0) return ''
      const assetSymbol = this.asset?.symbol || this.symbol || 'BCH'
      if (this.isNFT) return ''
      
      // Format amount based on denomination
      if (this.assetId === 'bch') {
        return getAssetDenomination(this.selectedDenomination, this.totalAmountSent)
      }
      
      // For tokens, show the amount with symbol
      return `${this.totalAmountSent} ${assetSymbol}`
    },
    formattedFiatAmountSent () {
      if (!this.totalFiatAmountSent || this.totalFiatAmountSent <= 0) return null
      if (this.isNFT) return null
      
      const currency = this.priceIdCurrency || this.selectedMarketCurrency || 'USD'
      return parseFiatCurrency(this.totalFiatAmountSent, currency)
    },
    // Get asset from store reactively to ensure balance updates are reflected
    storeAsset () {
      return sendPageUtils.getAsset(this.assetId, this.symbol)
    },
    isCauldronSend() {
      return this.inputExtras.some(extra => extra?.cauldron?.enable);
    }
  },

  watch: {
    /** Re-run restore when route query changes (e.g. send asset A -> send asset B) */
    '$route' () {
      this.restoreSendSuccessPending()
    },
    customKeyboardState (state) {
      if (state === 'show') this.$nextTick(() => this.scheduleRepositionActiveInput())
      else this.resetKeyboardSpace()
    },
    focusedInputField () {
      if (this.customKeyboardState === 'show') this.$nextTick(() => this.scheduleRepositionActiveInput())
    },
    selectedAssetMarketPrice () {
      if (!this.bip21Expires && !this.priceIdPrice) {
        if (!this.selectedAssetMarketPrice) {
          this.$store.dispatch('market/updateAssetPrices', { assetId: this.assetId, customCurrency: this.paymentCurrency })
        }

        for (let i = 0; i < this.recipients.length; i++) {
          const amount = this.recipients[i]?.amount
          if (!amount || amount <= 0) return

          this.recipients[i].fiatAmount = this.convertToFiatAmount(amount)
          this.inputExtras[i].fiatFormatted = formatWithLocale(
            this.recipients[i].fiatAmount, this.decimalObj(true)
          )
          this.inputExtras[i].amountFormatted = formatWithLocale(
            this.recipients[i].amount, this.decimalObj(false)
          )
        }
      }
    },
    // Watch store asset fields (store updates can mutate the same object reference)
    'storeAsset.balance' (balance) {
      if (balance === undefined) return
      this.asset = { ...this.asset, balance }
      this.adjustWalletBalance()
    },
    'storeAsset.spendable' (spendable) {
      if (spendable === undefined) return
      this.asset = { ...this.asset, spendable }
      this.adjustWalletBalance()
    },
    'storeAsset.yield' (yieldData) {
      if (yieldData === undefined) return
      this.asset = { ...this.asset, yield: yieldData }
    },
    'storeAsset.decimals' (decimals) {
      if (decimals === undefined) return
      this.asset = { ...this.asset, decimals }
    },
    // Keep displayed balance in sync with BCH spendable/balance updates
    'asset.spendable' () {
      this.adjustWalletBalance()
    },
    'asset.balance' () {
      this.adjustWalletBalance()
    },
    manualAddress (address) {
      const [isLegacy, isDuplicate, isWalletAddress] = sendPageUtils.addressPrechecks(
        address,
        this.recipients.map(a => a.recipientAddress),
        sendPageUtils.getWallet('bch')?.lastAddress
      )

      if (isDuplicate) raiseNotifyError(this.$t('AddressAlreadyAdded'))
      this.updateAddressPrecheckValues(isLegacy, isWalletAddress)
    },
    recipients: {
      deep: true,
      handler () {
        const hasAddress = this.recipients.some(r => !!r.recipientAddress)
        if (!hasAddress) {
          this.autoFocusTriggered = false
          return
        }
        if (this.autoFocusTriggered) return
        this.autoFocusTriggered = true
        this.$nextTick(() => {
          this.$nextTick(() => this.autoFocusAmount())
        })
      }
    }
  },

  methods: {
    // ========== send-success state persistence (for background/foreground) ==========
    /** Persist success state so it survives background / app lock / process recreation */
    saveSendSuccessPending () {
      try {
        const walletHash = sendPageUtils.getWallet('bch')?.walletHash || null
        const payload = {
          assetId: this.assetId || '',
          symbol: this.asset?.symbol || this.symbol || 'BCH',
          txid: this.txid || '',
          txTimestamp: this.txTimestamp || 0,
          totalAmountSent: this.totalAmountSent || 0,
          totalFiatAmountSent: this.totalFiatAmountSent || 0,
          walletHash: walletHash || '',
          isChipnet: this.isChipnet || false,
          savedAt: Date.now() // Timestamp when this entry was saved
        }
        if (payload.txid) {
          sessionStorage.setItem(SEND_SUCCESS_PENDING_KEY, JSON.stringify(payload))
        }
      } catch (e) {
        console.warn('[Send] saveSendSuccessPending failed:', e)
      }
    },
    /** Clear persisted success state (e.g. when leaving send page) */
    clearSendSuccessPending () {
      try {
        sessionStorage.removeItem(SEND_SUCCESS_PENDING_KEY)
      } catch (e) {
        console.warn('[Send] clearSendSuccessPending failed:', e)
      }
    },
    /** Restore success screen if we have a pending success for the current asset, wallet, and network */
    restoreSendSuccessPending () {
      try {
        const raw = sessionStorage.getItem(SEND_SUCCESS_PENDING_KEY)
        if (!raw) return
        const pending = JSON.parse(raw)
        if (!pending || !pending.txid || !pending.assetId) return
        
        // Check age of stored entry - reject if too old
        const savedAt = pending.savedAt || 0
        const ageMs = Date.now() - savedAt
        if (ageMs > SEND_SUCCESS_PENDING_MAX_AGE_MS || ageMs < 0) {
          // Entry is too old (or invalid timestamp) - clear it
          sessionStorage.removeItem(SEND_SUCCESS_PENDING_KEY)
          if (this.showSendSuccessPage) {
            this.showSendSuccessPage = false
            this.txid = ''
            this.txTimestamp = Date.now()
            this.totalAmountSent = 0
            this.totalFiatAmountSent = 0
          }
          return
        }
        
        const currentWalletHash = sendPageUtils.getWallet('bch')?.walletHash || null
        const currentIsChipnet = this.isChipnet || false
        const currentAssetId = this.assetId || ''
        
        // Reject old data that doesn't have wallet/network scoping (for security)
        // Old data without these fields could belong to a different wallet/network
        if (pending.walletHash === undefined || pending.isChipnet === undefined) {
          // Old format data - clear it to prevent cross-wallet/network issues
          if (this.showSendSuccessPage) {
            this.showSendSuccessPage = false
            this.txid = ''
            this.txTimestamp = Date.now()
            this.totalAmountSent = 0
            this.totalFiatAmountSent = 0
          }
          // Optionally clear the old data from storage
          sessionStorage.removeItem(SEND_SUCCESS_PENDING_KEY)
          return
        }
        
        // Validate assetId, walletHash, and network match
        const assetMatches = pending.assetId === currentAssetId
        const walletMatches = String(pending.walletHash || '') === String(currentWalletHash || '')
        const networkMatches = Boolean(pending.isChipnet) === Boolean(currentIsChipnet)
        
        // If any validation fails, clear the success state if currently showing
        if (!assetMatches || !walletMatches || !networkMatches) {
          // Different asset/wallet/network: if we're currently showing success, reset so we don't show wrong context
          if (this.showSendSuccessPage) {
            this.showSendSuccessPage = false
            this.txid = ''
            this.txTimestamp = Date.now()
            this.totalAmountSent = 0
            this.totalFiatAmountSent = 0
          }
          return
        }
        
        // All validations passed - restore the success state
        this.txid = pending.txid
        this.txTimestamp = pending.txTimestamp || Date.now()
        this.totalAmountSent = pending.totalAmountSent || 0
        this.totalFiatAmountSent = pending.totalFiatAmountSent || 0
        this.showSendSuccessPage = true
      } catch (e) {
        console.warn('[Send] restoreSendSuccessPending failed:', e)
      }
    },

    // ========== imported methods ==========
    convertTokenAmount,
    getAssetDenomination,
    parseFiatCurrency,
    convertToBCH,
    customNumberFormatting,
    getDarkModeClass,

    // ========== clipboard methods ==========
    async pasteFromClipboard() {
      try {
        if (navigator.clipboard && navigator.clipboard.readText) {
          const text = await navigator.clipboard.readText()
          if (text) {
            this.manualAddress = text.trim()
          }
        } else {
          // Fallback for older browsers or environments without Clipboard API
          this.$q.notify({
            message: this.$t('ClipboardNotSupported', {}, 'Clipboard access not supported'),
            color: 'warning',
            icon: 'warning'
          })
        }
      } catch (error) {
        console.error('Error pasting from clipboard:', error)
        this.$q.notify({
          message: this.$t('PasteFailed', {}, 'Failed to paste from clipboard'),
          color: 'negative',
          icon: 'error'
        })
      }
    },

    // ========== navigation methods ==========
    navigateToCreateGift() {
      this.$router.push({ name: 'create-gift' })
    },
    navigateToAddressBook() {
      this.$router.push({
        name: 'app-address-book',
        query: {
          fromSendPage: 'true',
          assetId: this.assetId,
          network: this.network,
          backPath: this.$route.path,
          backQuery: JSON.stringify(this.$route.query)
        }
      })
    },
    /**
     * Build query and state for navigating to transaction-detail after a send.
     * Pass state so TransactionDetail can show the tx immediately without waiting for watchtower.
     * @param {string} txid - Transaction id
     * @param {{ timestamp?: number, amount?: number, assetIds?: string[], asset?: object, symbol?: string, useSummaryPage?: boolean }} [opts] - Optional overrides
     * @returns {{ route: '', query: object, state: { tx: object, fromWebsocket: true } }}
     */
    buildTransactionDetailState (txid, opts = {}) {
      const timestamp = opts.timestamp ?? Date.now()
      const amount = opts.amount ?? Math.abs(this.totalAmountSent || 0)

      // Extract assetIds used to supply the send transaction
      const assetIds = (opts.assetIds ?? this.inputExtras.map(extra => {
        // If not cauldron, the usual send that asset used to send is the asset being sent
        if (!extra?.cauldron?.enable) return this.assetId;

        // If cauldron enabled, bch is used to send cashtokens
        if (this.assetId !== 'bch' && this.assetId?.startsWith?.('ct/')) return 'bch'

        // At this point it assumes it is cauldron enabled and bch is being sent
        if (!extra.cauldron?.token?.token_id) return '';
        return `ct/${extra.cauldron?.token?.token_id}`;
      }))
        .filter(Boolean)
        .filter((assetId, index, list) => list.indexOf(assetId) === index)
      if (!assetIds.length && this.assetId) assetIds.push(this.assetId)

      // Determine if we need summary page (multiple assets involved)
      const useSummaryPage = opts.useSummaryPage ?? assetIds.length > 1

      if (useSummaryPage) {
        // Use transaction-summary page for multiple assets
        const query = {
          from: 'send',
          assetIds: assetIds.join(','),
          new: 'true'
        }
        const redirectFrom = stringifyRoute(this.backPath)
        if (redirectFrom) query.from = redirectFrom
        // Add recipient address for "Add to Address Book" feature
        if (this.recipients?.length === 1 && this.recipients[0]?.recipientAddress) {
          query.recipient = this.recipients[0].recipientAddress
        }

        if (this.commitment) {
          query.commitment = this.commitment
        }

        return {
          route: 'transaction-summary',
          query,
          state: { fromWebsocket: true }
        }
      }

      // Single asset - use transaction-detail as before
      const effectiveAssetId = assetIds[0];
      const asset = opts.asset ?? sendPageUtils.getAsset(effectiveAssetId, opts.symbol ?? this.symbol) ?? this.asset;
      const sendTx = {
        txid,
        record_type: 'outgoing',
        amount,
        asset,
        tx_timestamp: timestamp,
        date_created: timestamp,
        _fromWebsocket: true
      }
      if (this.commitment) {
        sendTx.token = { commitment: this.commitment }
      }
      const query = {
        from: 'send-page',
        assetID: effectiveAssetId,
        new: 'true'
      }
      const redirectFrom = stringifyRoute(this.backPath)
      if (redirectFrom) query.from = redirectFrom
      // Add recipient address for "Add to Address Book" feature
      if (this.recipients?.length === 1 && this.recipients[0]?.recipientAddress) {
        query.recipient = this.recipients[0].recipientAddress
      }

      // Only add category for token assets
      const shouldAddCategory = effectiveAssetId.startsWith('ct/') || effectiveAssetId.startsWith('slp/')
      if (shouldAddCategory) {
        query.category = effectiveAssetId.split('/')[1]
      }

      if (this.commitment) {
        query.commitment = this.commitment
      }
      return {
        route: 'transaction-detail',
        query,
        state: { tx: sendTx, fromWebsocket: true }
      }
    },

    // ========== utility methods ==========
    shortenAddress(address) {
      if (!address || address.length < 20) return address
      return `${address.substring(0, 10)}...${address.substring(address.length - 8)}`
    },
    getThemeColor() {
      const theme = this.$store.getters['global/theme']
      const themeMap = {
        'glassmorphic-blue': '#42a5f5',
        'glassmorphic-green': '#4caf50',
        'glassmorphic-gold': '#ffa726',
        'glassmorphic-red': '#f54270'
      }
      return themeMap[theme] || '#42a5f5'
    },

    handleScroll() {
      const container = document.querySelector('.send-form-container')
      if (!container) return

      const scrollTop = container.scrollTop
      const scrollHeight = container.scrollHeight
      const clientHeight = container.clientHeight
      
      // Check if scrolled to bottom (with small threshold)
      const threshold = 10
      this.isScrolledToBottom = (scrollTop + clientHeight >= scrollHeight - threshold)
    },

    // Fetch price by price_id
    async fetchPriceById(priceId) {
      if (!priceId) return null
      try {
        const watchtower = new Watchtower(this.isChipnet)
        const response = await watchtower.BCH._api.get(`asset-price-log/${priceId}/`)
        if (response?.data?.price_value) {
          return {
            price: parseFloat(response.data.price_value),
            currency: response.data.currency || null
          }
        }
      } catch (error) {
        console.error('Error fetching price by price_id:', error)
      }
      return null
    },


    // ========== main methods ==========
    // on component mount
    async initWallet () {
      const walletIndex = this.$store.getters['global/getWalletIndex']
      const mnemonic = await getMnemonic(walletIndex).catch(() => null)
      const wallet = new Wallet(mnemonic, this.network)
      this.wallet = markRaw(wallet)
      return { wallet }
    },

    // handling recipient address input
    async onScannerDecode (content, isQr=true) {
      const vm = this

      vm.disableSending = false
      vm.bip21Expires = null
      vm.showQrScanner = false
      vm.clearPriceIdState()

      content = Array.isArray(content) ? content[0].rawValue : content
      let amount = null
      let address = null
      let amountValue = null
      let currency = null
      let fungibleTokenAmount = null
      const currentRecipient = vm.recipients[vm.currentRecipientIndex]
      const currentInputExtras = vm.inputExtras[vm.currentRecipientIndex]

      // check if address is a legacy address, it is a duplicate,
      // or if it is the same as the current wallet's address
      const [isLegacy, isDuplicate, isWalletAddress] = sendPageUtils.addressPrechecks(
        content,
        vm.recipients.map(a => a.recipientAddress),
        sendPageUtils.getWallet('bch')?.lastAddress
      )

      if (isDuplicate) {
        raiseNotifyError(vm.$t('AddressAlreadyAdded'))
        return
      }

      if (isWalletAddress) {
        currentInputExtras.isWalletAddress = isWalletAddress
        vm.isWalletAddress = isWalletAddress
      }

      if (isLegacy) {
        currentRecipient.recipientAddress = content.split('?')[0]
        currentInputExtras.emptyRecipient = false
        currentInputExtras.isLegacyAddress = isLegacy
        return
      }

      const paymentUriData = await vm.handlePaymentUri(content, isQr)
      if (paymentUriData) {
        [address, amountValue, currency, fungibleTokenAmount] = paymentUriData
      } else return

      const valid = vm.checkAddressValidity(address)
      if (valid) {
        vm.setDefaultFtChangeAddress()

        // check for BIP21
        vm.onBIP21Amount(content)

        currentRecipient.recipientAddress = address
        currentInputExtras.emptyRecipient = false

        if (typeof currency === 'string') {
          const newSelectedCurrency = vm.currencyOptions.find(_currency => _currency?.symbol === currency)
          if (newSelectedCurrency?.symbol) {
            // Use priceIdPrice if available, otherwise use selectedAssetMarketPrice
            const priceToUse = vm.priceIdPrice || vm.selectedAssetMarketPrice
            
            // Validate price exists and is a valid number before division
            if (!priceToUse || typeof priceToUse !== 'number' || priceToUse <= 0 || !isFinite(priceToUse)) {
              raiseNotifyError(
                vm.$t('NoPriceDataFound', 'No price data found for currency conversion')
              )
              currentRecipient.recipientAddress = ''
              return
            }
            
            amount = (amountValue / priceToUse).toFixed(8)

            currentRecipient.amount = amount
            // When priceId is available, use the original fiat amount from the URI
            // to ensure the displayed fiat amount matches exactly what was requested
            currentRecipient.fiatAmount = vm.priceIdPrice ? amountValue : this.convertToFiatAmount(amount)
            currentInputExtras.amountFormatted = formatWithLocale(
              currentRecipient.amount, this.decimalObj(false)
            )
            currentInputExtras.fiatFormatted = formatWithLocale(
              currentRecipient.fiatAmount, this.decimalObj(true)
            )
            currentRecipient.fixedAmount = true
          } else if (!newSelectedCurrency?.symbol && amount) {
            raiseNotifyError(
              vm.$t('DetectedUnknownCurrency', currency, `Detected unknown currency: ${currency}`)
            )
            currentRecipient.recipientAddress = ''
            return
          }
        }

        // POS/BIP21 requests carrying a price_id (no explicit currency param) are
        // denominated in the currency recorded on that price log entry.
        if (vm.priceIdPrice && typeof currency !== 'string' && vm.priceIdCurrency) {
          vm.paymentCurrency = vm.priceIdCurrency
        }

        if (vm.fungible || fungibleTokenAmount) {
          const tokenAmount = parseInt(vm.fungible || fungibleTokenAmount) / (10 ** (vm.asset?.decimals || 0)) || 0
          currentRecipient.amount = tokenAmount
          currentInputExtras.amountFormatted = tokenAmount.toLocaleString(
            'en-us', { maximumFractionDigits: vm.asset?.decimals || 0 }
          )
          currentRecipient.fixedAmount = true
        }

        // call cashback API to check if merchant is part of campaign
        // and check and compute if customer is eligible for cashback
        if (!this.isNFT) {
          const payloadAmount = parseFloat(parseFloat(`${currentRecipient.amount}`) * (10 ** 8)).toFixed(2)
          const payload = {
            token: 'bch',
            txid: '-',
            recipient: currentRecipient.recipientAddress,
            sender_0: sendPageUtils.getWallet('bch')?.lastAddress,
            decimals: 8,
            value: payloadAmount,
            device_id: pushNotificationsManager.deviceId ? [pushNotificationsManager.deviceId] : []
          }
          const response = await getCashbackAmount(payload)
          currentInputExtras.cashbackData = response
        }

        // Look up merchant by address
        vm.lookupMerchantForCurrentRecipient()

        // Bring up the amount keyboard for the card whose address was just set
        vm.onAddressSet({ index: vm.currentRecipientIndex })
      }
    },

    // payment uri
    async handlePaymentUri (content, isQr) {
      const vm = this

      let address = content
      let amountValue = null
      let currency = null
      let fungibleTokenAmount = null
      let paymentUriData = null

      // Only parse as prefixless address if content doesn't have query params
      // Query params indicate BIP21 URI that needs full parsing
      if (!content.includes('?')) {
        const prefixlessAddressValidation = sendPageUtils.parseAddressWithoutPrefix(content)
        if (prefixlessAddressValidation.valid) {
          return [
            prefixlessAddressValidation.address,
            null,
            null,
            null,
          ]
        }
      }

      try {
        paymentUriData = parsePaymentUri(
          content,
          { chain: 'main', networkTimeDiff: vm.networkTimeDiff }
        )

        if (paymentUriData?.outputs?.length > 1) throw new Error('InvalidOutputCount')
      } catch (error) {
        console.error(error)
        sendPageUtils.paymentUriPromiseResponseHandler(
          error,
          { defaultError: this.$t(isQr ? 'UnidentifiedQRCode' : 'UnidentifiedAddress') },
        )
        return
      }

      if (paymentUriData?.outputs?.[0] && !this.isNFT) {
        if (vm.asset?.symbol === undefined) {
          vm.$router.push({
            name: 'transaction-send-select-asset',
            query: { error: 'token-not-found' }
          })
        }

        if (paymentUriData?.otherParams?.c) {
          if (paymentUriData?.otherParams?.c !== vm.asset.id.split('ct/')[1]) {
            vm.$router.push({
              name: 'transaction-send-select-asset',
              query: { error: 'token-mismatch' }
            })
          }
        }

        if (paymentUriData?.otherParams?.f) fungibleTokenAmount = paymentUriData?.otherParams?.f

        currency = paymentUriData.outputs[0].amount?.currency
        vm.paymentCurrency = currency
        vm.$store.dispatch('market/updateAssetPrices', { assetId: vm.assetId, customCurrency: currency })

        amountValue = paymentUriData.outputs[0].amount?.value
        vm.payloadAmount = paymentUriData.outputs[0].amount?.value
        address = paymentUriData.outputs[0].address
      }

      // Extract price_id from payment URI if present
      if (paymentUriData?.otherParams?.price_id) {
        vm.priceId = paymentUriData.otherParams.price_id
        // Fetch price using price_id
        const priceMeta = await vm.fetchPriceById(vm.priceId)
        vm.priceIdPrice = priceMeta?.price ?? null
        vm.priceIdCurrency = priceMeta?.currency ?? null
      }

      // skip the usual route when found a valid JSON payment protocol url
      if (paymentUriData?.jpp?.valid) {
        this.jpp = await sendPageUtils.handleJpp(paymentUriData.jpp.paymentUri, this.darkMode)
        return
      }

      return [address, amountValue, currency, fungibleTokenAmount]
    },

    getJppAssetTransfers () {
      const outputs = this.jpp?.parsed?.outputs || []
      const tokenTotals = new Map()
      const assetIds = []
      let bchSats = 0
      let hasBchOutput = false
      let hasNft = false

      for (const output of outputs) {
        const category = output?.token?.category
        if (category) {
          const assetId = `ct/${category}`
          if (!assetIds.includes(assetId)) assetIds.push(assetId)
          if (output?.token?.nft?.capability) {
            hasNft = true
            continue
          }
          const amount = Number(output?.token?.amount || 0)
          if (amount) tokenTotals.set(category, (tokenTotals.get(category) || 0) + amount)
        } else {
          hasBchOutput = true
          bchSats += Number(output?.amount || 0)
          if (!assetIds.includes('bch')) assetIds.push('bch')
        }
      }

      const transfers = []
      tokenTotals.forEach((amount, category) => {
        transfers.push({ assetId: `ct/${category}`, amount })
      })
      if (hasBchOutput) transfers.push({ assetId: 'bch', amount: bchSats / 10 ** 8 })

      return { transfers, assetIds, hasNft }
    },

    async resolveTokenAsset (assetId) {
      const assets = this.$store.getters['assets/getAssets'] || []
      let asset = assets.find(item => item?.id === assetId)

      if (!asset || !asset.symbol || asset.decimals === undefined || asset.decimals === null || Number(asset.decimals) === 0) {
        try {
          const metadata = await this.$store.dispatch('assets/getAssetMetadata', assetId)
          if (metadata) asset = { ...(asset || {}), ...metadata }
        } catch {}
      }

      const fallbackSymbol = assetId.split('/')[1]?.slice(0, 8)?.toUpperCase() || 'TOKEN'
      return {
        ...(asset || {}),
        id: assetId,
        symbol: asset?.symbol || fallbackSymbol,
        decimals: Number(asset?.decimals) || 0
      }
    },

    // jpp
    async onJppPaymentSucess () {
      this.$forceUpdate()
      const txid = this.jpp?.txids?.[0]
      if (!txid) return
      
      this.txid = txid
      this.txTimestamp = Date.now()

      // Set amount and recipient data from JPP so showSendSuccess displays correctly
      const totalSats = this.jpp?.totalSendAmountSats ?? this.jpp?.total ?? 0
      if (totalSats > 0) {
        const bchAmount = totalSats / 10 ** 8
        this.totalAmountSent = bchAmount
        this.totalFiatAmountSent = Number(this.convertToFiatAmount(bchAmount))
      }
      if (this.jpp?.parsed?.outputs?.length) {
        const walletAddress = sendPageUtils.getWallet('bch')?.lastAddress
        this.recipients = this.jpp.parsed.outputs.map((output) => {
          const amountBch = (output.amount || 0) / 10 ** 8
          return {
            amount: amountBch,
            fiatAmount: this.convertToFiatAmount(amountBch),
            fixedAmount: true,
            recipientAddress: output.address ?? '',
            paymentAckMemo: ''
          }
        })
        this.inputExtras = this.jpp.parsed.outputs.map((output) => {
          const [, , isWalletAddress] = sendPageUtils.addressPrechecks(
            output.address ?? '',
            [],
            walletAddress
          )
          const amountBch = (output.amount || 0) / 10 ** 8
          return {
            amountFormatted: formatWithLocale(amountBch, this.decimalObj(false)),
            fiatFormatted: formatWithLocale(
              this.convertToFiatAmount(amountBch),
              this.decimalObj(true)
            ),
            balanceExceeded: false,
            setMax: false,
            emptyRecipient: false,
            selectedDenomination: this.denomination,
            isBip21: false,
            isLegacyAddress: false,
            isWalletAddress,
            cashbackData: null,
            merchantData: null,
            incorrectAddress: false
          }
        })
      }
      
      // Show send success only for consolidation (own-wallet) sends; otherwise go to transaction detail.
      const isConsolidation = await this.checkConsolidationViaAddressInfo()

      if (this.chatRoomId) {
        this.redirectToChatAfterTip(txid)
      } else if (isConsolidation) {
        this.showSendSuccess()
      } else {
        const { transfers, assetIds, hasNft } = this.getJppAssetTransfers()
        const singleAsset = !hasNft && transfers.length === 1 ? transfers[0] : null
        let detailOpts = {
          timestamp: this.txTimestamp,
          assetIds,
          useSummaryPage: hasNft || !singleAsset
        }

        if (singleAsset) {
          const asset = singleAsset.assetId === 'bch'
            ? sendPageUtils.getAsset('bch', 'BCH')
            : await this.resolveTokenAsset(singleAsset.assetId)
          detailOpts = {
            ...detailOpts,
            amount: singleAsset.amount,
            assetIds: [singleAsset.assetId],
            asset
          }
        }

        // Redirect to transaction detail with state so it can show tx before watchtower indexes
        const { route, query, state } = this.buildTransactionDetailState(txid, detailOpts)
        this.$router.push({
          name: route,
          params: { txid },
          query,
          state
        })
      }
    },

    // bip21
    onBIP21Amount (value) {
      const amount = sendPageUtils.getBIP21Amount(value)
      if (!Number.isNaN(amount)) {
        const currentRecipient = this.recipients[this.currentRecipientIndex]
        const currentInputExtras = this.inputExtras[this.currentRecipientIndex]

        currentRecipient.amount = amount
        // When the QR carries a price_id, use the POS's recorded rate so the
        // displayed fiat matches exactly what was requested.
        const usePriceId = !!this.priceIdCurrency && typeof this.priceIdPrice === 'number' && isFinite(this.priceIdPrice) && this.priceIdPrice > 0
        currentRecipient.fiatAmount = usePriceId
          ? Number((amount * this.priceIdPrice).toFixed(2))
          : this.convertToFiatAmount(amount)
        currentInputExtras.amountFormatted = formatWithLocale(
          currentRecipient.amount, this.decimalObj(false)
        )
        currentInputExtras.fiatFormatted = formatWithLocale(
          currentRecipient.fiatAmount, this.decimalObj(true)
        )

        currentRecipient.fixedAmount = true
        currentRecipient.recipientAddress = value.split('?')[0]
        currentInputExtras.isBip21 = true
        currentInputExtras.emptyRecipient = false

        const addressParse = new URLSearchParams(value.split('?')[1])
        if (addressParse.has('expires')) {
          const expires = parseInt(addressParse.get('expires'))
          this.bip21Expires = expires
          const now = Math.floor(Date.now() / 1000) + (this.networkTimeDiff / 1000)
          if (now >= expires) {
            this.disableSending = true
            raiseNotifyError(this.$t('PaymentRequestIsExpired'))
          }
          return false
        }

        this.disableSending = false
        return true
      }

      return false
    },

    // max button
    async setMaximumSendAmount () {
      const currentRecipient = this.recipients[this.currentRecipientIndex]
      const currentInputExtras = this.inputExtras[this.currentRecipientIndex]
      currentInputExtras.setMax = true
      
      if (currentInputExtras.cauldron.enable) {
        const isBch = this.asset.id === 'bch';
        const assetId = isBch ? `ct/${currentInputExtras.cauldron?.token?.token_id}` : 'bch';
        const asset = sendPageUtils.getAsset(assetId);

        const tokenId = isBch ? currentInputExtras.cauldron?.token?.token_id : this.asset.id.replace('ct/', '');
        const pools = this.poolTracker.getPoolsForToken(tokenId);
        currentRecipient.cauldronAmount = calculateMaxSpendableForCauldron(asset, pools);

        currentInputExtras.cauldron.amountFormatted = currentRecipient.cauldronAmount;

        currentRecipient.amount = '';
        currentRecipient.fiatAmount = '';
        currentInputExtras.amountFormatted = '';
        currentInputExtras.fiatFormatted = '';
      } else {
        if (this.asset.id === 'bch') {
          currentRecipient.amount = this.asset.spendable
          currentRecipient.fiatAmount = this.convertToFiatAmount(this.asset.spendable)
          
          currentInputExtras.amountFormatted = formatWithLocale(
            currentRecipient.amount, this.decimalObj(false)
          )
          currentInputExtras.fiatFormatted = formatWithLocale(
            currentRecipient.fiatAmount, this.decimalObj(true)
          )
        } else {
          if (this.asset?.id?.startsWith('ct/')) {
            currentRecipient.amount = (this.asset?.balance || 0) / (10 ** (this.asset?.decimals || 0))
          } else {
            currentRecipient.amount = this.asset?.balance || 0
          }
          currentInputExtras.amountFormatted = currentRecipient.amount
        }
      }

      // remove recipients except for the one where MAX was clicked
      const remainingRecipient = this.recipients.filter((_a, i) => i === this.currentRecipientIndex)
      const remainingInputExtras = this.inputExtras.filter((_a, i) => i === this.currentRecipientIndex)
      const currentWalletBalances = this.currentWalletBalances.filter((_a, i) => i === this.currentRecipientIndex)

      this.recipients = remainingRecipient
      this.inputExtras = remainingInputExtras
      this.currentWalletBalances = currentWalletBalances;
      this.currentRecipientIndex = 0
      if (currentInputExtras.cauldron.enable) {
        this.prepareCauldronTrade()
        this.adjustWalletBalance()
      } else {
        this.updateCauldronAndRemainingBalance()
      }
    },
    autoFocusAmount () {
      const index = this.currentRecipientIndex
      const recipient = this.recipients[index]
      if (recipient?.fixedAmount) return

      // When paying for a CashToken send by swapping BCH, the receive amount is
      // computed from the swap; don't auto-focus the amount input / show the keyboard.
      if (this.asset?.id !== 'bch' && this.inputExtras?.[index]?.cauldron?.enable) return

      const sendPageForm = this.$refs.sendPageRef?.[index]
      if (!sendPageForm) return

      const field = this.asset?.id === 'bch' ? 'fiat' : 'bch'
      const inputRef = field === 'fiat' ? sendPageForm.$refs.fiatInput : sendPageForm.$refs.amountInput

      if (inputRef && typeof inputRef.focus === 'function') {
        inputRef.focus()
        this.currentRecipientIndex = index
        this.focusedInputField = field
        this.customKeyboardState = 'show'
      }
    },

    // recipient pager
    scrollToRecipient (index) {
      if (index < 0 || index >= this.recipients.length) return
      this.currentRecipientIndex = index
      this.$nextTick(() => this.scrollToRecipientIndex(index))
    },
    scrollToRecipientIndex (index) {
      const pager = this.$refs.recipientsPager
      if (!pager || typeof pager.scrollTo !== 'function' || !pager.clientWidth) return
      pager.scrollTo({ left: index * pager.clientWidth, behavior: 'smooth' })
    },
    onRecipientsScroll () {
      const pager = this.$refs.recipientsPager
      if (!pager || !this.recipients.length || !pager.clientWidth) return
      const index = Math.round(pager.scrollLeft / pager.clientWidth)
      if (index !== this.currentRecipientIndex && index >= 0 && index < this.recipients.length) {
        this.currentRecipientIndex = index
      }
    },
    onAddressSet (value) {
      const index = (value && typeof value.index === 'number') ? value.index : this.currentRecipientIndex
      const recipient = this.recipients[index]
      if (!recipient || !recipient.recipientAddress || recipient.fixedAmount) return
      if (!this.checkAddressValidity(recipient.recipientAddress)) return
      this.currentRecipientIndex = index
      this.$nextTick(() => {
        this.scrollToRecipientIndex(index)
        this.autoFocusAmount()
      })
    },

    // keyboard
    setAmount (key) {
      const currentRecipient = this.recipients[this.currentRecipientIndex]
      const currentInputExtras = this.inputExtras[this.currentRecipientIndex]
      const currentRefs = this.$refs.sendPageRef[this.currentRecipientIndex].$refs

      currentInputExtras.setMax = false;

      let caret = null
      if (this.focusedInputField === 'fiat')
        caret = currentRefs.fiatInput?.nativeEl.selectionStart
      else if (this.focusedInputField === 'bch')
        caret = currentRefs.amountInput.nativeEl.selectionStart

      let currentSendAmount
      if (this.focusedInputField === 'fiat')
        currentSendAmount = currentRecipient.fiatAmount
      else if (this.focusedInputField === 'bch')
        currentSendAmount = currentRecipient.amount
      else currentSendAmount = ''

      const currentAmount = parseKey(key, currentSendAmount, caret, this.asset)

      if (this.focusedInputField === 'fiat') {
        currentRecipient.fiatAmount = currentAmount
        currentRecipient.amount = sendPageUtils.convertFiatToSelectedAsset(
          currentAmount, this.selectedAssetMarketPrice,
          this.assetId === 'bch' ? 8 : (this.asset?.decimals ?? 0)
        )
      } else if (this.focusedInputField === 'bch') {
        currentRecipient.amount = currentAmount
        currentRecipient.fiatAmount = this.convertToFiatAmount(currentAmount)
      }

      if (String(key) === '.' || String(key) === '0') {
        currentInputExtras.fiatFormatted = formatWithLocaleSelective(
          currentRecipient.fiatAmount, currentInputExtras.fiatFormatted,
          String(key), this.decimalObj(true)
        )
        currentInputExtras.amountFormatted = formatWithLocaleSelective(
          currentRecipient.amount, currentInputExtras.amountFormatted,
          String(key), this.decimalObj(false)
        )
      } else {
        currentInputExtras.fiatFormatted = formatWithLocale(
          currentRecipient.fiatAmount,
          { ...this.decimalObj(true), preserveTrailingDecimals: true },
        )
        currentInputExtras.amountFormatted = formatWithLocale(
          currentRecipient.amount,
          { ...this.decimalObj(false), preserveTrailingDecimals: true },
        )
      }

      this.updateCauldronAndRemainingBalance();
    },

    makeKeyAction (action) {
      const currentRecipient = this.recipients[this.currentRecipientIndex]
      const currentInputExtras = this.inputExtras[this.currentRecipientIndex]
      const currentRefs = this.$refs.sendPageRef[this.currentRecipientIndex].$refs

      currentInputExtras.setMax = false;

      let amountCaretPosition = currentRefs.amountInput.nativeEl.selectionStart - 1
      if (amountCaretPosition >= currentRecipient.amount.length)
        amountCaretPosition = currentRecipient.amount.length - 1

      let fiatCaretPosition = currentRefs.fiatInput?.nativeEl.selectionStart - 1
      if (fiatCaretPosition >= currentRecipient.fiatAmount.length)
        fiatCaretPosition = currentRecipient.fiatAmount.length - 1

      if (action === 'backspace') {
        try {
          if (this.focusedInputField === 'fiat' && fiatCaretPosition > -1) {
            currentRecipient.fiatAmount = adjustSplicedAmount(
              currentRecipient.fiatAmount, fiatCaretPosition
            )
            currentRecipient.amount = sendPageUtils.convertFiatToSelectedAsset(
              currentRecipient.fiatAmount, this.selectedAssetMarketPrice,
              this.assetId === 'bch' ? 8 : (this.asset?.decimals ?? 0)
            )
          } else if (this.focusedInputField === 'bch' && amountCaretPosition > -1) {
            currentRecipient.amount = adjustSplicedAmount(
              currentRecipient.amount, amountCaretPosition
            )
            currentRecipient.fiatAmount = this.convertToFiatAmount(currentRecipient.amount)
          }
  
          currentInputExtras.fiatFormatted = formatWithLocale(
            currentRecipient.fiatAmount,
            { ...this.decimalObj(true), preserveTrailingDecimals: true },
          )
          currentInputExtras.amountFormatted = formatWithLocale(
            currentRecipient.amount,
            { ...this.decimalObj(false), preserveTrailingDecimals: true },
          )
        } catch {
          currentRecipient.fiatAmount = ''
          currentRecipient.amount = ''
          currentInputExtras.fiatFormatted = '0'
          currentInputExtras.amountFormatted = '0'
        }
      } else if (action === 'delete') {
        currentRecipient.fiatAmount = ''
        currentRecipient.amount = ''
        currentInputExtras.fiatFormatted = '0'
        currentInputExtras.amountFormatted = '0'
      } else {
        // No-op: checkmark key is hidden in the new combined keyboard+slide layout
      }

      this.updateCauldronAndRemainingBalance();
    },

    /**
     * This function is meant to ensure `this.adjustWalletBalance()` doesnt run on stale data.
     * In the future, some asynchronous merchanism for updating amounts (like cauldron's trade calculations) might be added,
     * might want to change names later on if functionality expands
     */
    updateCauldronAndRemainingBalance: debounce(function () {
      this.prepareCauldronTrade();
      this.adjustWalletBalance();
    }, 500),

    // add/remove recipient
    addAnotherRecipient () {
      const recipientsLength = this.recipients.length

      if (recipientsLength < 10) {
        this.recipients.push({
          amount: '',
          fiatAmount: '',
          cauldronAmount: '',
          fixedAmount: false,
          recipientAddress: '',
          paymentAckMemo: ''
        })
        this.inputExtras.push({
          amountFormatted: '0',
          fiatFormatted: '0',
          balanceExceeded: false,
          setMax: false,
          emptyRecipient: true,
          selectedDenomination: this.denomination,
          isBip21: false,
          isLegacyAddress: false,
          cashbackData: null,
          incorrectAddress: false,
          cauldron: { enable: false, token: null, amountFormatted: '' },
          merchantData: null,
        })
        this.currentWalletBalances.push({ balance: 0, assetId: this.asset.id })
        this.adjustWalletBalance();
        this.scrollToRecipient(this.recipients.length - 1)
      } else raiseNotifyError(this.$t('CannotAddRecipient'))
    },
    confirmRemoveRecipient (index) {
      const vm = this
      vm.$q.dialog({
        title: vm.$t('RemoveRecipient'),
        message: `${vm.$t('RemoveRecipient')} #${index + 1}?`,
        persistent: false,
        class: `pt-card text-bow ${vm.getDarkModeClass(vm.darkMode)}`,
        ok: {
          label: vm.$t('Remove'),
          color: 'negative'
        },
        cancel: {
          label: vm.$t('Cancel'),
          flat: true
        }
      }).onOk(() => {
        vm.removeLastRecipient(index)
      })
    },
    removeLastRecipient (index) {
      this.recipients.splice(index, 1)
      this.inputExtras.splice(index, 1)
      this.currentWalletBalances.splice(index, 1)
      // Show the last card after deletion
      this.scrollToRecipient(Math.max(0, this.recipients.length - 1))
    },

    // sending
    conversionApprovalKey () {
      return JSON.stringify([
        this.$store.getters['global/getWalletIndex'], this.isChipnet, getWalletByNetwork(this.wallet, 'bch')?.walletHash,
        this.asset?.id, this.asset?.decimals, this.bip21Expires,
        this.recipients.map((recipient, index) => {
          const extra = this.inputExtras[index]
          const result = this.tradeResults[index]
          return [recipient.recipientAddress, recipient.amount, recipient.cauldronAmount, extra?.setMax,
            extra?.cauldron?.enable, extra?.cauldron?.token?.token_id, extra?.cauldron?.token?.bcmr?.token?.decimals,
            result?.entries.map(entry => [Array.from(entry.pool.outpoint.txhash), entry.pool.outpoint.index,
              String(entry.supply), String(entry.demand)])]
        }),
      ])
    },
    onLargeSendDialog (isOpen) {
      if (isOpen && this.customKeyboardState === 'show') {
        this.customKeyboardState = 'dismiss'
      }
    },
    async slideToSubmit (reset = () => {}) {
      const vm = this

      if (vm.sending) return
      vm.approvedConversion = null
      if (vm.inputExtras.some(extra => extra.cauldron.enable)) {
        const key = vm.conversionApprovalKey()
        if (key !== vm.preparedConversion || vm.inputExtras.some((extra, i) => extra.cauldron.enable && !vm.tradeResults[i])) {
          reset()
          raiseNotifyError(vm.$t('InvalidTradeResult'))
          return
        }
        vm.approvedConversion = key
      }
      if (vm.bip21Expires) {
        const expires = parseInt(vm.bip21Expires)
        const now = Math.floor(Date.now() / 1000) + (vm.networkTimeDiff / 1000)
        if (now >= expires) {
          vm.disableSending = true
          raiseNotifyError(vm.$t('PaymentRequestIsExpired'))
          return
        }
      }

      // Directly execute security checking without intermediate dialog
      vm.customKeyboardState = 'dismiss'
      vm.executeSecurityChecking(reset)
    },
    executeSecurityChecking (reset = () => {}) {
      const vm = this
      setTimeout(() => {
        const preferredSecurity = vm.$store?.getters?.['global/preferredSecurity']
        if (preferredSecurity === 'pin') {
          // Reset first to ensure watcher is triggered
          vm.pinDialogAction = ''
          vm.$nextTick(() => {
            vm.pinDialogAction = 'VERIFY'
          })
        } else {
          vm.verifyBiometric(reset)
        }
      }, 300)
    },
    verifyBiometric (reset = () => {}) {
      const vm = this
      NativeBiometric.verifyIdentity({
        reason: vm.$t('NativeBiometricReason2'),
        title: vm.$t('SecurityAuthentication'),
        subtitle: vm.$t('NativeBiometricSubtitle'),
        description: '',
        useFallback: true
      }).then(
        () => {
          // Authentication successful
          vm.customKeyboardState = 'dismiss'
          vm.handleSubmit()
        },
        (error) => {
          // Failed to authenticate
          vm.warningAttemptsStatus = 'dismiss'
          if (error.message.includes('Cancel') || error.message.includes('Authentication cancelled') || error.message.includes('Fingerprint operation cancelled')) {
            reset?.()
          } else if (error.message.includes('Too many attempts. Try again later.')) {
            vm.warningAttemptsStatus = 'show'
          } else {
            vm.verifyBiometric(reset)
          }
        }
      )
    },
    pinDialogNextAction (action) {
      const vm = this
      if (action === 'proceed') {
        vm.pinDialogAction = ''
        vm.customKeyboardState = 'dismiss'
        vm.handleSubmit()
      } else {
        vm.pinDialogAction = ''
      }
    },
    async handleSubmit () {
      const vm = this
      const hasCauldronEnabled = vm.inputExtras.some(inputExtra => inputExtra.cauldron.enable);
      if (vm.sending) return
      const approval = vm.approvedConversion
      vm.approvedConversion = null
      const stillAuthorized = () => approval === vm.conversionApprovalKey() && vm.$route.name === 'transaction-send' &&
        (!vm.bip21Expires || Number(vm.bip21Expires) > Date.now() / 1000 + vm.networkTimeDiff / 1000)
      if ((approval || hasCauldronEnabled) && !stillAuthorized()) {
        raiseNotifyError(vm.$t('InvalidTradeResult'))
        return
      }
      const toSendData = vm.recipients

      // check if total amount being sent is greater than current wallet amount
      // Skip this check for NFTs - they have different validation (commitment/capability/utxo)
      if (!vm.isNFT) {
        const totalAmount = toSendData
          .map(a => Number(a.amount))
          .reduce((acc, curr) => acc + curr, 0)
          .toFixed(8)

        const decimals = vm.assetId === 'bch' ? 8 : (vm.asset?.decimals ?? 0)
        const comparableBalance = vm.assetId === 'bch'
          ? vm.asset.balance
          : (Number(vm.asset?.balance) || 0) / (10 ** decimals)

        if (Number(totalAmount) > comparableBalance && !hasCauldronEnabled) {
          raiseNotifyError(vm.$t('TotalAmountError'))
          return
        }

        vm.totalAmountSent = parseFloat(totalAmount)
      } else {
        // For NFTs, set totalAmountSent to 0 (NFTs don't have fungible amounts)
        vm.totalAmountSent = 0
      }
      if (vm.asset.id === 'bch') {
        vm.totalFiatAmountSent = toSendData
          .map(a => Number(a.fiatAmount))
          .reduce((acc, curr) => acc + curr, 0)
          .toFixed(2)
      } else vm.totalFiatAmountSent = Number(vm.convertToFiatAmount(vm.totalAmountSent))

      // Check if send will require cauldron trade
      // this condition will trigger early exit of the main function
      // Placed here to include calculation `totalFiatAmountSent` and `totalAmountSend`, although;
      // this data will be lacking since there's potentially bch & one or more cashtokens actually sent
      if (hasCauldronEnabled) {
        const cauldronBalanceBefore = { balance: vm.asset.balance, spendable: vm.asset.spendable }
        try {
          vm.customKeyboardState = 'dismiss'
          vm.sending = true
          const broadcastResult = await sendPageUtils.withTimeout(
            executeSendWithCauldron({
              asset: vm.asset,
              recipients: vm.recipients,
              inputExtras: vm.inputExtras,
              tradeResults: vm.tradeResults,
              bchWallet: getWalletByNetwork(vm.wallet, 'bch'),
              walletIndex: vm.$store.getters['global/getWalletIndex'],
              stillAuthorized,
            })
          );
          await vm.submitPromiseResponseHandler(broadcastResult, vm.walletType);
        } catch(error) {
          if (error?.message === 'Broadcast request timed out') {
            vm.handleBroadcastError(error, cauldronBalanceBefore)
          } else {
            vm.handleCauldronError(error);
          }
        } finally {
          vm.sending = false;
        }
        return;
      }

      let token = null // bch token
      let toSendBchRecipients = []
      let toSendSlpRecipients = []
      let hasError = false
      switch (vm.walletType) {
        case 'slp': {
          const [slpData, error] = vm.processSlpData(toSendData)
          toSendSlpRecipients = slpData
          hasError = error
          break
        } case 'bch': {
          const [bchToken, bchData, error] = vm.processBchData(toSendData)
          token = bchToken
          toSendBchRecipients = bchData
          hasError = error
          break
        } default:
          await vm.processTestWallet(toSendData)
          break
      }

      if (!hasError) {
        if (toSendBchRecipients.length > 0) {
          // Get change address dynamically (now async). Skipped when a change
          // address was explicitly chosen, so the address cursor is not
          // advanced for a send that will not use it.
          let changeAddress
          if (token?.tokenId && this.userSelectedChangeAddress) {
            changeAddress = this.userSelectedChangeAddress
          } else {
            changeAddress = await sendPageUtils.getChangeAddress('bch')
          }

          // Extract fiat amounts for BCH transactions (including tokens)
          let fiatAmounts = null
          let fiatCurrency = null
          let priceIdToUse = vm.priceId // Use priceId from BIP21 if available
          
          if (vm.asset.id === 'bch') {
            // Build a map of normalized addresses to fiat amounts from toSendData
            const addressToFiatMap = new Map()
            toSendData.forEach(sendData => {
              if (sendData.fiatAmount && sendData.recipientAddress) {
                try {
                  const addressObj = new Address(sendData.recipientAddress.trim())
                  const normalizedAddress = addressObj.toCashAddress().toLowerCase()
                  addressToFiatMap.set(normalizedAddress, sendData.fiatAmount)
                } catch (e) {
                  // Skip invalid addresses
                }
              }
            })

            // Map fiat amounts to match the order of toSendBchRecipients
            fiatAmounts = []
            toSendBchRecipients.forEach(recipient => {
              const normalizedRecipientAddr = recipient.address.toLowerCase()
              const fiatAmount = addressToFiatMap.get(normalizedRecipientAddr)
              fiatAmounts.push(fiatAmount || null)
            })

            // Only include fiat amounts if at least one is available
            if (fiatAmounts.some(amount => amount !== null && amount !== '')) {
              fiatCurrency = vm.priceIdCurrency || vm.currentSendPageCurrency()
              
              // If no priceId from BIP21, get the price_id from the market store
              if (!priceIdToUse && fiatCurrency) {
                priceIdToUse = vm.$store.getters['market/getAssetPriceId'](vm.assetId, fiatCurrency)
              }
            } else {
              fiatAmounts = null
            }
          }

          const bchBalanceBefore = { balance: vm.asset.balance, spendable: vm.asset.spendable }
          const isTokenSend = Boolean(token?.tokenId)
          const tokenChangeOutputs = isTokenSend && !vm.isNFT ? 1 : 0
          const recipientCount = toSendBchRecipients.length
          const projectedFee = isTokenSend
            ? getProjectedSendFee({
              inputCount: 1,
              outputCount: 1,
              tokenInputCount: 1,
              tokenOutputCount: recipientCount + tokenChangeOutputs
            })
            : getProjectedSendFee({
              inputCount: 1,
              outputCount: recipientCount + 1
            })
          const utxoSelection = {
            maxInputs: BCH_SEND_MAX_INPUTS,
            order: 'desc',
            amount: (isTokenSend
              ? (recipientCount + tokenChangeOutputs) * TOKEN_OUTPUT_DUST
              : toSendBchRecipients.reduce((total, recipient) => {
                return total + Math.round(Number(recipient.amount || 0) * 1e8)
              }, 0)
            ) + projectedFee
          }
          sendPageUtils.withTimeout(
            getWalletByNetwork(vm.wallet, 'bch')
              .sendBch(0, '', changeAddress, token, undefined, toSendBchRecipients, priceIdToUse, fiatAmounts, fiatCurrency, utxoSelection)
          )
            .then(result => vm.submitPromiseResponseHandler(result, vm.walletType))
            .catch(error => vm.handleBroadcastError(error, bchBalanceBefore))
        } else if (toSendSlpRecipients.length > 0) {
          const tokenId = vm.assetId.split('slp/')[1]
          const bchWallet = sendPageUtils.getWallet('bch')
          const feeFunder = {
            walletHash: bchWallet.walletHash,
            mnemonic: vm.wallet.mnemonic,
            derivationPath: bchWallet.derivationPath
          }
          // Get change addresses dynamically (now async)
          const changeAddresses = {
            bch: await sendPageUtils.getChangeAddress('bch'),
            slp: await sendPageUtils.getChangeAddress('slp')
          }
  
          const slpBalanceBefore = { balance: vm.asset.balance, spendable: vm.asset.spendable }
          sendPageUtils.withTimeout(
            getWalletByNetwork(vm.wallet, 'slp')
              .sendSlp(tokenId, vm.tokenType, feeFunder, changeAddresses, toSendSlpRecipients)
          )
            .then(result => vm.submitPromiseResponseHandler(result, vm.walletType))
            .catch(error => vm.handleBroadcastError(error, slpBalanceBefore))
        }
      } else {
        vm.sending = false
      }
    },
    processSlpData (toSendData) {
      const vm = this
      const toSendSlpRecipients = []
      let errorCount = 0

      toSendData.forEach((sendData, index) => {
        const address = sendData.recipientAddress.trim()
        const addressObj = new Address(address)
        const addressIsValid = this.validateAddress(address).valid
        const amountIsValid = sendData.amount > 0

        if (addressIsValid && amountIsValid) {
          vm.sending = true

          const recipientAddress = addressObj.toSLPAddress()
          toSendSlpRecipients.push({
            address: recipientAddress,
            amount: sendData.amount
          })
        } else {
          vm.sendingPromiseResponseHandler(addressIsValid, amountIsValid)
          errorCount += 1
          vm.inputExtras[index].incorrectAddress = true
        }
      })

      if (errorCount > 0) return [[], true]
      return [toSendSlpRecipients, false]
    },
    processBchData (toSendData) {
      const vm = this
      const toSendBchRecipients = []
      const tokenId = vm.assetId.split('ct/')[1]
      let token = null
      let errorCount = 0

      toSendData.forEach((sendData, index) => {
        const address = sendData.recipientAddress.trim()
        const addressObj = new Address(address)
        const addressIsValid = this.validateAddress(address).valid
        const amountIsValid = sendData.amount > 0

        if (addressIsValid && amountIsValid) {
          vm.sending = true

          const recipientAddress = addressObj.toCashAddress()
          if (tokenId) {
            const tokenAmount = (vm.commitment && vm.capability) ? 0 : sendData.amount
            token = {
              tokenId: tokenId,
              // empty-string is valid for an NFT commitment so should not be collapsed to undefined
              commitment: vm.commitment ?? undefined,
              capability: vm.capability || undefined,
              txid: vm.$route.query.txid,
              vout: vm.$route.query.vout
            }
            toSendBchRecipients.push({
              address: recipientAddress,
              amount: sendData.amount,
              tokenAmount: Math.round(tokenAmount * (10 ** (vm.asset?.decimals || 0)) || 0)
            })
          } else {
            toSendBchRecipients.push({
              address: recipientAddress,
              amount: sendData.amount,
              tokenAmount: undefined
            })
          }
        } else {
          vm.sendingPromiseResponseHandler(addressIsValid, amountIsValid)
          errorCount += 1
          vm.inputExtras[index].incorrectAddress = true
        }
      })

      if (errorCount > 0) return [token, [], true]
      return [token, toSendBchRecipients, false]
    },
    async processTestWallet (toSendData) {
      const vm = this

      toSendData.forEach(async sendData => {
        const address = sendData.recipientAddress
        const addressIsValid = this.validateAddress(address).valid
        const amountIsValid = sendData.amount > 0

        if (addressIsValid && amountIsValid) {
          vm.sending = true

          try {
            const w = await window.TestNetWallet.named('mywallet')
            const { txId } = await w.send([
              // eslint-disable-next-line no-undef
              new TokenSendRequest({
                cashaddr: address,
                amount: sendData.amount,
                tokenId: vm.assetId.split('/')[1]
              })
            ])
            vm.txid = txId
            vm.txTimestamp = Date.now()
            
            // Show send success only for consolidation; otherwise go to transaction detail.
            const isConsolidation = await vm.checkConsolidationViaAddressInfo()

            if (vm.chatRoomId) {
              vm.redirectToChatAfterTip(txId)
            } else if (isConsolidation) {
              vm.showSendSuccess()
            } else {
              // Redirect to transaction detail with state so it can show tx before watchtower indexes
              const { route, query, state } = vm.buildTransactionDetailState(txId, { timestamp: vm.txTimestamp })
              vm.$router.push({
                name: route,
                params: { txid: txId },
                query,
                state
              })
            }
          } catch (e) {
            raiseNotifyError(e.message)
          }
        } else vm.sendingPromiseResponseHandler(addressIsValid, amountIsValid)
      })

      vm.sending = false
    },

    // emitted methods
    onInputFocus (value) {
      this.currentRecipientIndex = value.index
      this.focusedInputField = value.field
      this.customKeyboardState = value.field !== '' ? 'show' : 'dismiss'
    },
    onInputBlur () {
      clearTimeout(this._keyboardBlurCheckTimer)
      this._keyboardBlurCheckTimer = setTimeout(() => {
        this._keyboardBlurCheckTimer = null
        const active = document.activeElement
        if (active && typeof active.closest === 'function') {
          if (active.closest('.keyboard-slide-panel') ||
              active.closest('.bch-input-field') ||
              active.closest('.fiat-input-field')) return
        }
        if (this.customKeyboardState === 'show') {
          this.focusedInputField = ''
          this.customKeyboardState = 'dismiss'
        }
      }, 80)
    },
    onDocumentPointerDown (event) {
      if (this.customKeyboardState !== 'show') return
      const target = event.target
      if (!target || typeof target.closest !== 'function') return
      if (target.closest('.keyboard-slide-panel') ||
          target.closest('.bch-input-field') ||
          target.closest('.fiat-input-field')) return
      const active = document.activeElement
      if (active && typeof active.blur === 'function' && typeof active.closest === 'function' &&
          (active.closest('.bch-input-field') || active.closest('.fiat-input-field'))) {
        active.blur()
      }
      this.focusedInputField = ''
      this.customKeyboardState = 'dismiss'
    },
    scheduleRepositionActiveInput () {
      clearTimeout(this._repositionInputTimer)
      this._repositionInputTimer = setTimeout(() => {
        this._repositionInputTimer = null
        this.repositionActiveInput()
      }, 60)
    },
    repositionActiveInput () {
      const field = this.focusedInputField
      if (field !== 'bch' && field !== 'fiat') return

      const form = this.$refs.sendPageRef?.[this.currentRecipientIndex]
      const inputRef = field === 'fiat' ? form?.$refs?.fiatInput : form?.$refs?.amountInput
      const inputEl = inputRef?.$el
      const container = document.querySelector('.send-form-container')
      const panel = document.querySelector('.keyboard-slide-panel')
      if (!inputEl || !container || !panel) return

      const margin = 20
      const panelRect = panel.getBoundingClientRect()
      container.style.setProperty('--send-form-keyboard-space', `${Math.round(panelRect.height + margin)}px`)

      const delta = inputEl.getBoundingClientRect().bottom - (panelRect.top - margin)
      if (delta > 0) {
        container.scrollBy({ top: delta, behavior: 'smooth' })
      }
    },
    resetKeyboardSpace () {
      const container = document.querySelector('.send-form-container')
      if (container) container.style.removeProperty('--send-form-keyboard-space')
    },
    onQRScannerClick (value) {
      this.showQrScanner = value
    },
    async lookupMerchantForCurrentRecipient (index = this.currentRecipientIndex) {
      const currentRecipient = this.recipients[index]
      const address = currentRecipient?.recipientAddress
      if (!address) return
      const valid = this.checkAddressValidity(address)
      if (!valid) return
      const merchantData = await sendPageUtils.lookupMerchantByAddress(address, this.isChipnet)
      this.inputExtras[index].merchantData = merchantData
    },
    clearPriceIdState () {
      this.priceId = null
      this.priceIdPrice = null
      this.priceIdCurrency = null
    },
    onRecipientInput (payload) {
      // A manually edited address must not inherit a price_id from a prior POS scan
      this.clearPriceIdState()
      const index = (payload && typeof payload.index === 'number')
        ? payload.index
        : this.currentRecipientIndex
      const value = (payload && typeof payload === 'object' && 'value' in payload)
        ? payload.value
        : payload
      const [isLegacy, isDuplicate, isWalletAddress] = sendPageUtils.addressPrechecks(
        value ?? '',
        this.recipients.map(a => a.recipientAddress),
        sendPageUtils.getWallet('bch')?.lastAddress
      )

      if (isDuplicate) {
        raiseNotifyError(this.$t('AddressAlreadyAdded'))
        this.recipients[index].recipientAddress = ''
        return
      }

      this.recipients[index].recipientAddress = value
      this.inputExtras[index].emptyRecipient = value === ''
      this.inputExtras[index].incorrectAddress = false
      this.inputExtras[index].merchantData = null
      this.updateAddressPrecheckValues(isLegacy, isWalletAddress)
      if (value === '') {
        this.customKeyboardState = 'dismiss'
      }
    },
    onEmptyRecipient (payload) {
      const index = (payload && typeof payload.index === 'number')
        ? payload.index
        : this.currentRecipientIndex
      const value = (payload && typeof payload === 'object' && 'value' in payload)
        ? payload.value
        : payload
      this.inputExtras[index].emptyRecipient = value
      if (value) this.clearPriceIdState()
      if (!value) {
        this.lookupMerchantForCurrentRecipient(index)
      }
    },
    onSelectedDenomination (value) {
      this.inputExtras[this.currentRecipientIndex].selectedDenomination = value.denomination
      this.inputExtras[this.currentRecipientIndex].amountFormatted = value.amountFormatted
    },
    onQRUploaderClick () {
      this.$refs['qr-upload'].$refs['q-file'].pickFiles()
    },
    onUserSelectedChangeAddress (changeAddress) {
      this.userSelectedChangeAddress = changeAddress
    },

    // ========= cauldron related ==========
    onCauldronToggle (cauldronData) {
      this.currentRecipientIndex = cauldronData.index;
      this.inputExtras[this.currentRecipientIndex].cauldron = {
        enable: cauldronData.enable,
        token: cauldronData.token,
        amountFormatted: cauldronData.amountFormatted || '',
      }
      if (!cauldronData.enable) {
        this.inputExtras[this.currentRecipientIndex].cauldron.amountFormatted = '';
        this.recipients[this.currentRecipientIndex].cauldronAmount = '';
      }

      let tokenId
      if (this.asset.id === 'bch') tokenId = cauldronData.token?.token_id;
      else if (this.asset.id.startsWith('ct/') && !this.isNFT) tokenId = this.asset.id.replace('ct/', '');

      if (tokenId) {
        this.calculatingCauldronTrade = true;
        this.poolTracker.subscribeToken(tokenId);
        setTimeout(() => this.checkCauldronPoolsForFallback(), 15_000);

        // This could be added in `mounted`. But for readability, placed here to be close to related code
        // this.poolTracker.cleanup() is in `unmounted` since can't find a way to do it here
        if (!this._poolTrackerUpdateHooked) {
          this.poolTracker.on('pool-updated', () => this.updateCauldronAndRemainingBalance());
          this._poolTrackerUpdateHooked = true;
        }
      }

      if (this.inputExtras[this.currentRecipientIndex].setMax) {
        // This function calls `updateCauldronAndRemainingBalance` as well
        this.setMaximumSendAmount();
      } else {
        this.updateCauldronAndRemainingBalance();
      }
    },
    async loadCauldronPayWithTokens () {
      if (this.isNFT || this.assetId !== 'bch') return
      try {
        if (!this.isChipnet) {
          this.swapMarkets = await fetchSwapMarkets()
          return
        }
        const favorites = await fetchFavorites()
        if (!Array.isArray(favorites)) return
        const tokens = favorites
          .filter(favorite => favorite && (favorite.favorite === 1 || favorite.favorite === true))
          .map(favorite => favorite.id)
          .filter(id => typeof id === 'string' && id.startsWith('ct/'))
          .map(id => {
            const match = this.$store.getters['assets/getAsset'](id)
            const asset = Array.isArray(match) ? match[0] : match
            if (!asset) return null
            return {
              id,
              name: asset.name,
              symbol: asset.symbol,
              decimals: asset.decimals,
              logo: asset.logo,
              balance: asset.balance,
            }
          })
          .filter(Boolean)
        this.chipnetPayWithTokens = tokens
      } catch (error) {
        console.warn('[Send] Failed to load favorite tokens for Cauldron:', error)
      }
    },
    checkCauldronPoolsForFallback() {
      for (var index = 0; index < this.inputExtras.length; index++) {
        const status = this.getPoolTrackerStatus(index);
        if (!status) continue;

        if (status.shouldSubscribe) {
          this.poolTracker.subscribeToken(status.tokenId);
        }

        if (status.shouldFallback) {
          if (!this.poolTracker.getPoolsForToken(status.tokenId).length) {
            this.poolTracker.updatePoolsViaAPI(status.tokenId);
          }
        }
      }
    },
    prepareCauldronTrade() {
      this.checkCauldronPoolsForFallback();
      const hasCauldron = this.inputExtras.some(inputExtra => inputExtra.cauldron.enable);
      if (!hasCauldron) {
        this.tradeResults = [];
        this.calculatingCauldronTrade = false;
        return;
      }

      this.calculatingCauldronTrade = true;

      // This function is passed for cauldron enabled recipients with supply mode(i.e. setMax)
      // Since supply mode sets the amount & fiatAmount using cauldronAmount
      const amountToFiat = (amount) => {
        const fiatAmount = this.convertToFiatAmount(amount);
        const fiatFormatted = formatWithLocale(fiatAmount, this.decimalObj(true));
        return { fiatAmount, fiatFormatted };
      }

      // This function actually modifies the passed parameters: recipients, inputExtras
      // And returns it
      const { recipients, inputExtras, tradeResults, tradeErrors } = prepareSendWithCauldron(
        this.asset,
        this.recipients,
        this.inputExtras,
        this.poolTracker.getTokenPoolsMap(),
        amountToFiat,
      );

      this.tradeResults = tradeResults;
      this.preparedConversion = this.conversionApprovalKey();
      this.cauldronTradePrepErrors = tradeErrors;
      this.calculatingCauldronTrade = !this.inputExtras.every((inputExtra, index) => {
        if (!inputExtra.cauldron.enable) return true;
        return Boolean(this.tradeResults[index]);
      });
    },
    /**
     * @param {CauldronSendError} error
     */
    handleCauldronError(error) {
      const isCauldronError = error instanceof CauldronSendError;
      if (!isCauldronError) throw error;

      const code = error.code;
      if (code == CauldronSendError.MISSING_RECIPIENT) {
        // Some recipients have missing address
        raiseNotifyError(this.$t('EmptyRecipient'));
      } else if (code == CauldronSendError.INVALID_ADDRESS) {
        // Some recipients have invalid address
        raiseNotifyError(this.$t('InvalidAddress'));
      } else if (code == CauldronSendError.INSUFFICIENT_BALANCE) {
        // It's either BCH or token that's lacking balance
        let errorMessage = this.$t('InsufficientBalance');
        if (error.message) errorMessage += ': ' + error.message;
        raiseNotifyError(errorMessage);
      } else if (code == CauldronSendError.INVALID_ASSET) {
        // Some of the supply or demand asset is not a bch or cashtoken asset
        raiseNotifyError(this.$t('InvalidAssetError'));
      } else {
        // A fallback case for unknown errors
        let errorMessage = String(error?.message ?? error);
        if (errorMessage) errorMessage = ': ' + errorMessage;
        raiseNotifyError(this.$t('UnknownError') + errorMessage);
      }
    },
    getPoolTrackerStatus(index) {
      if (!this.inputExtras[index]?.cauldron?.enable) return;

      let tokenId = '';
      if (this.assetId === 'bch') {
        tokenId = this.inputExtras[index]?.cauldron?.token?.token_id;
      } else if (this.assetId.startsWith('ct/')) {
        tokenId = this.assetId.replace('ct/', '');
      }

      if (!tokenId) return;

      const isSubscribed = this.poolTracker.isSubscribed(tokenId);
      const isPending = this.poolTracker.isPending(tokenId);
      const isFetchingFromApi = this.poolTracker.isFetchingPoolsFromApi(tokenId);
      let status = this.poolTracker.getConnectionState();

      const shouldSubscribe = !isSubscribed && !isPending;
      let shouldFallback = false;

      // Fallback trigger conditions:
      if (status === 'disconnected') shouldFallback = true
      if (status === 'reconnecting') shouldFallback = this.poolTracker.getReconnectAge() > 15_000;

      let statusMessage = '';
      
      if (isFetchingFromApi) statusMessage = this.$t('FetchingLiquidityPools');
      if (status === 'connected' && isPending) statusMessage = this.$t('SubscribingToPoolUpdates');
      if (status === 'reconnecting') statusMessage = this.$t('PoolTrackerReconnecting');
      if (status === 'disconnected') statusMessage = this.$t('PoolTrackerDisconnected');

      return { status, shouldFallback, shouldSubscribe, tokenId, statusMessage };
    },
    resolveCauldronTradePrepErrorMessageFromIndex(index) {
      const errorCode = this.cauldronTradePrepErrors[index];
      if (!errorCode) return '';

      if (errorCode === TradePrepErrorCode.InsufficientLiquidity) {
        return this.$t('InsufficientLiquidity');
      }

      if (errorCode === TradePrepErrorCode.MissingPools) {
        const tokenId = this.assetId === 'bch' ? this.inputExtras[index].cauldron?.token?.token_id : this.assetId.replace('ct/', '');
        if (this.poolTracker.getSubscribedTokenIds().includes(tokenId)) {
          return this.$t('NoLiquidity');
        }
      }

      if (errorCode === TradePrepErrorCode.InvalidAmount) {
        if (!this.recipients[index].cauldronAmount) {
          // Assuming no errors to be consistent with this page's behavior where empty amount shows no error
          return '';
        }
        return this.$t('InvalidAmount');
      }

      if (errorCode === TradePrepErrorCode.InvalidTrade) {
        return this.$t('InvalidTradeResultForSend')
      }

      if (errorCode === TradePrepErrorCode.UnknownError) {
        return this.$t('UnknownError');
      }

      return '';
    },


    // ========== util methods ==========
    // getters
    currentSendPageCurrency () {
      return this.paymentCurrency ?? this.selectedMarketCurrency
    },

    // setters
    updateNetworkDiff () {
      return getNetworkTimeDiff().then(result => {
        if (!result?.timeDifference) return result
        this.networkTimeDiff = result.timeDifference
      })
    },
    setDefaultFtChangeAddress () {
      if (this.connectedApps?.[0] && !this.userSelectedChangeAddress) {
        this.userSelectedChangeAddress = this.connectedApps[0].wallet_address
      }
    },
    ensureFtConnectedApps () {
      if (!this.isCashToken || this.isNFT || this.ftConnectedAppsLoaded) {
        return Promise.resolve()
      }
      if (this.ftConnectedAppsLoadPromise) return this.ftConnectedAppsLoadPromise

      if (this.$store.getters['global/walletConnectedApps']?.length) {
        this.ftConnectedAppsLoaded = true
        this.setDefaultFtChangeAddress()
        return Promise.resolve()
      }

      const loadPromise = this.$store.dispatch('global/loadWalletConnectedApps')
        .then(() => {
          this.ftConnectedAppsLoaded = true
          this.setDefaultFtChangeAddress()
        })
        .catch(error => {
          console.error('Error loading connected apps:', error)
        })
        .finally(() => {
          if (this.ftConnectedAppsLoadPromise === loadPromise) {
            this.ftConnectedAppsLoadPromise = null
          }
        })

      this.ftConnectedAppsLoadPromise = markRaw(loadPromise)
      return this.ftConnectedAppsLoadPromise
    },
    async ensureFtChangeAddressData () {
      if (!this.isCashToken || this.isNFT) return
      await this.ensureFtConnectedApps()
      if (!this.connectedApps?.length || this.$store.getters['global/walletAddresses']?.length) {
        return
      }
      if (!this.ftWalletAddressesLoadPromise) {
        const loadPromise = this.$store.dispatch('global/loadWalletAddresses')
          .catch(error => {
            console.error('Error loading wallet addresses:', error)
          })
          .finally(() => {
            if (this.ftWalletAddressesLoadPromise === loadPromise) {
              this.ftWalletAddressesLoadPromise = null
            }
          })
        this.ftWalletAddressesLoadPromise = markRaw(loadPromise)
      }
      await this.ftWalletAddressesLoadPromise
    },

    // amount and balance conversion and adjustment
    convertToFiatAmount (amount) {
      return sendPageUtils.convertToFiatAmount(amount, this.selectedAssetMarketPrice)
    },
    adjustWalletBalance () {
      const amountsData = this.recipients.map((recipient, index) => {
        const data = {
          ...recipient,
          cauldronEnabled: this.inputExtras[index]?.cauldron?.enable,
          cauldronTokenId: this.inputExtras[index]?.cauldron?.token?.token_id ,
        }
        if (!this.inputExtras[index]?.cauldron?.enable) {
          data.cauldronAmount = '';
          data.cauldronTokenId = '';
        }
        return data
      })
      this.currentWalletBalances = sendPageUtils.adjustWalletBalances(
        this.asset,
        amountsData,
      )

      // Auto check balance exceeded when adjusting wallet balances
      // Exceeded balances are dependent on remaining balances
      this.inputExtras.forEach((extra, index) => {
        extra.balanceExceeded =  this.currentWalletBalances[index].balance < 0;
      })
    },

    // address checking/validation
    checkAddressValidity (address) {
      const currentRecipient = this.recipients[this.currentRecipientIndex]

      if (address.indexOf('?') > -1) {
        const amount = sendPageUtils.getBIP21Amount(address)
        address = address.split('?')[0]

        if (!Number.isNaN(amount)) currentRecipient.amount = amount
      }

      const addressValidation = this.validateAddress(address)
      if (addressValidation.valid) {
        currentRecipient.recipientAddress = addressValidation.address
        return true
      } else {
        raiseNotifyError(this.$t('InvalidAddress'))
        return false
      }
    },
    validateAddress (address) {
      return sendPageUtils.validateAddress(address, this.walletType, this.isCashToken)
    },

    // error handling
    sendingPromiseResponseHandler (addressIsValid, amountIsValid) {
      const vm = this

      vm.sending = false

      if (!addressIsValid) {
        raiseNotifyError(vm.$t(
          'InvalidRecipient',
          { walletType: vm.walletType.toUpperCase() },
          `Recipient should be a valid ${vm.walletType.toUpperCase()} address`
        ))
      }
      if (!amountIsValid) {
        raiseNotifyError(vm.$t('SendAmountGreaterThanZero'))
      }
    },
    /**
     * Check if the send is consolidation (exactly one recipient that belongs to this wallet)
     * via Watchtower address-info API. Used for routing to SendSuccessPage vs transaction-detail.
     * @returns {Promise<boolean>}
     */
    async checkConsolidationViaAddressInfo () {
      if (!this.recipients?.length || this.recipients.length !== 1) return false
      const raw = this.recipients[0].recipientAddress ?? ''
      const recipientAddress = raw.indexOf('?') > -1 ? raw.split('?')[0] : raw
      if (!recipientAddress) return false
      const walletHash = sendPageUtils.getWallet('bch')?.walletHash
      if (!walletHash) return false
      return sendPageUtils.addressBelongsToWallet(
        recipientAddress,
        walletHash,
        this.$store.getters['global/isChipnet']
      )
    },

    redirectToChatAfterTip (txid) {
      const symbol = this.asset?.symbol || this.symbol || 'BCH'
      const amount = this.totalAmountSent
      const logo = this.asset?.logo || ''
      const assetId = this.asset?.id || ''
      let url = `/apps/chat/${this.chatRoomId}?tipTxid=${txid}&tipAmount=${amount}&tipSymbol=${symbol}`
      if (logo) url += `&tipLogo=${encodeURIComponent(logo)}`
      if (assetId && assetId.startsWith('ct/')) url += `&tipAssetId=${assetId.replace('ct/', '')}`
      const tipRecipient = this.$route.query?.tipRecipient
      if (tipRecipient) url += `&tipRecipient=${encodeURIComponent(tipRecipient)}`
      this.$router.replace(url)
    },
    /**
     * Show send success page for consolidation transactions.
     * Persists state so it survives background / app lock / process recreation.
     */
    showSendSuccess () {
      this.showSendSuccessPage = true
      this.saveSendSuccessPending()
    },

    claimEliteEligibility (txid, { isConsolidation = false } = {}) {
      const payload = buildEliteOtcClaim({
        isChipnet: this.isChipnet,
        isConsolidation,
        txid,
        assetId: this.assetId,
        isNFT: this.isNFT,
        recipients: this.recipients,
        inputExtras: this.inputExtras,
        customerAddress: sendPageUtils.getWallet('bch')?.lastAddress
      })
      if (!payload) return

      processEliteEligibility(payload).catch(error => {
        console.warn('[Send] Elite eligibility API failed:', error)
      })
    },

    async submitPromiseResponseHandler (result, walletType) {
      const vm = this

      if (result.success) {
        vm.customKeyboardState = 'dismiss'
        vm.txid = result.txid
        vm.txTimestamp = Date.now()

        // Show send success immediately (don't wait for points API)
        const isConsolidation = await vm.checkConsolidationViaAddressInfo()
        if (vm.chatRoomId) {
          vm.redirectToChatAfterTip(result.txid)
          return
        }

        vm.claimEliteEligibility(result.txid, { isConsolidation })

        if (isConsolidation) {
          vm.showSendSuccess()
          return
        }

        // Redirect to transaction detail with state so it can show tx before watchtower indexes
        try {
          const { route, query, state } = vm.buildTransactionDetailState(result.txid, { timestamp: vm.txTimestamp })
          await vm.$router.push({
            name: route,
            params: { txid: result.txid },
            query,
            state
          })

          // Handle points in background (non-blocking) – do not delay success feedback
          processMerchantOtcPoints({
            ref_id: hexToRef(result.txid.substring(0, 6)),
            tx_id: result.txid,
            customer_address: sendPageUtils.getWallet('bch')?.lastAddress,
            merchant_address: this.recipients[0].recipientAddress,
            bch_spent: Number(this.recipients[0].amount)
          }).then(resp => {
            if (resp) {
              vm.$q.dialog({
                component: PointsReceivedDialog,
                componentProps: {
                  merchantName: resp.merchant_name ?? ''
                }
              })
            }
          }).catch(err => {
            console.warn('[Send] Points API failed:', err)
          })
        } catch (e) {
          console.error('[Send] redirect failed:', e)
          vm.sending = false
          raiseNotifyError(vm.$t('NavigationError', {}, 'Navigation error'))
        }
      } else sendPageUtils.submitPromiseErrorResponseHandler(result, walletType)
    },

    async handleBroadcastError (error, balanceBefore) {
      const vm = this
      vm.sending = false

      const errorMessage = error?.message || ''
      const isTimeout = errorMessage === 'Broadcast request timed out'

      if (isTimeout) {
        raiseNotifyError(vm.$t('BroadcastTimedOut', {}, 'Broadcast timed out. The backend took too long to respond.'))
      } else if (errorMessage) {
        console.warn('[Send] Broadcast error:', error)
        raiseNotifyError(vm.$t('BroadcastFailed', {}, 'Failed to broadcast transaction.') + ': ' + errorMessage)
      }

      // Check if the transaction was actually broadcast despite the error/timeout
      const txSent = await vm.checkIfTransactionWasBroadcast(balanceBefore)
      if (txSent) {
        raiseNotifyError(vm.$t('TxAlreadySent', {}, 'The transaction was already sent. Please check your balance.'))
      }
    },

    async checkIfTransactionWasBroadcast (balanceBefore) {
      try {
        await updateAssetBalanceOnLoad(this.assetId, this.wallet, this.$store)
        const refreshed = sendPageUtils.getAsset(this.assetId, this.symbol)
        const currentBalance = Number(refreshed?.balance ?? this.asset.balance)
        const prevBalance = Number(balanceBefore?.balance ?? 0)

        if (prevBalance === 0) {
          // For a zero-balance wallet, check if the balance increased (receive-change scenario)
          // or check the mempool for the pending transaction
          if (currentBalance > 0) return true
          try {
            const watchtower = new Watchtower(this.isChipnet)
            const txs = await watchtower.BCH.getTransactions({ address: sendPageUtils.getWallet('bch')?.lastAddress })
            return txs?.length > 0
          } catch {
            return false
          }
        }

        return currentBalance < prevBalance
      } catch (err) {
        console.warn('[Send] Failed to check balance after broadcast error:', err)
        return false
      }
    },

    // uncategorized
    updateAddressPrecheckValues (isLegacy, isWalletAddress) {
      this.isLegacyAddress = isLegacy
      this.isWalletAddress = isWalletAddress
      this.inputExtras[this.currentRecipientIndex].isLegacyAddress = isLegacy
      this.inputExtras[this.currentRecipientIndex].isWalletAddress = isWalletAddress
    },
    decimalObj (isFiat) {
      if (isFiat) return { min: 0, max: 4 }
      if (this.assetId === 'bch') {
        return { min: 0, max: getDenomDecimals(this.selectedDenomination).decimal }
      }
      const tokenDecimals = this.asset?.decimals ?? 0
      return { min: 0, max: tokenDecimals || 8 }
    },

    // ========== other wallets methods ==========
    /**
     * Get the last address index for a specific wallet
     * @param {number} walletIndex - The vault index of the wallet
     * @param {string} assetType - The asset type: 'bch' or 'slp' (defaults to 'bch')
     * @returns {Promise<number>} The last address index or 0 if not available
     */
    async getLastAddressIndexForWallet (walletIndex, assetType = 'bch') {
      try {
        // Get the correct wallet hash based on asset type
        // BCH and SLP have different derivation paths and wallet hashes
        const vault = this.$store.getters['global/getVault'] || []
        const wallet = vault?.[walletIndex]
        
        if (!wallet) {
          console.warn(`No wallet found for wallet index ${walletIndex}`)
          return 0
        }

        // Get wallet hash based on asset type and network (mainnet vs chipnet)
        let walletHash = null
        const walletData = this.isChipnet ? wallet?.chipnet : wallet?.wallet
        
        if (assetType === 'slp') {
          walletHash = walletData?.slp?.walletHash || 
                      walletData?.SLP?.walletHash ||
                      null
        } else {
          // Default to BCH
          walletHash = walletData?.bch?.walletHash || 
                      walletData?.BCH?.walletHash ||
                      null
        }

        if (!walletHash) {
          console.warn(`No ${assetType} wallet hash found for wallet index ${walletIndex}`)
          return 0
        }

        const watchtower = new WatchtowerExtended(this.isChipnet)
        const lastAddressAndIndex = await watchtower.getLastExternalAddressIndex(walletHash)
        
        if (lastAddressAndIndex && typeof lastAddressAndIndex.address_index === 'number') {
          return lastAddressAndIndex.address_index
        }
        
        return 0
      } catch (error) {
        console.error(`Error getting last address index for wallet ${walletIndex} (${assetType}):`, error)
        return 0
      }
    },

    /**
     * Ensure address index is not 0 (reserved for message encryption)
     * @param {number} index - The address index to validate
     * @returns {number} - The validated address index (never 0)
     */
    ensureAddressIndexNotZero (index) {
      if (typeof index !== 'number' || index < 0) {
        return 1 // Default to 1 if invalid
      }
      return index === 0 ? 1 : index
    },

    /**
     * Get wallet type (bch or slp) from vault wallet object
     * Note: All wallets support both BCH and SLP, but this can be used for validation
     * @param {number} walletIndex - The vault index of the wallet
     * @returns {string} 'bch' or 'slp' based on wallet structure, defaults to 'bch'
     */
    getWalletTypeFromVault (walletIndex) {
      try {
        const vault = this.$store.getters['global/getVault'] || []
        const wallet = vault?.[walletIndex]
        
        if (!wallet) {
          return 'bch' // Default to BCH
        }
        
        // Check if wallet has SLP structure (indicating it's an SLP wallet)
        // If both exist, default to BCH as it's more common
        const hasSlp = !!(wallet?.wallet?.slp || wallet?.SLP)
        const hasBch = !!(wallet?.wallet?.bch || wallet?.wallet?.BCH || wallet?.BCH || wallet?.bch)
        
        // For address generation, we use the asset type, not wallet type
        // But return 'bch' as default since all wallets support BCH
        return hasBch ? 'bch' : (hasSlp ? 'slp' : 'bch')
      } catch (error) {
        console.error(`Error getting wallet type for wallet ${walletIndex}:`, error)
        return 'bch' // Default to BCH on error
      }
    },

    /**
     * Check if an address has been used (balance or prior transaction history)
     * @param {string} address - The address to check
     * @param {string} walletType - 'bch' or 'slp'
     * @returns {Promise<boolean>} True if address has been used, false otherwise
     */
    async isAddressUsed (address, walletType) {
      try {
        const baseUrl = this.isChipnet ? 'https://chipnet.watchtower.cash' : 'https://watchtower.cash'
        
        const promises = []

        if (walletType === 'slp') {
          promises.push(
            axios.get(`${baseUrl}/api/balance/bch/${address}/`).catch(() => ({ data: { balance: 0 } }))
          )
          promises.push(
            axios.get(`${baseUrl}/api/balance/slp/${address}/`).catch(() => ({ data: { balance: 0 } }))
          )
        } else {
          promises.push(
            axios.get(`${baseUrl}/api/balance/bch/${address}/?include_token_sats=true`)
          )
        }

        promises.push(
          axios.get(`${baseUrl}/api/address-info/bch/${encodeURIComponent(address)}/isused/`).catch(() => ({ data: { is_used: false } }))
        )

        const results = await Promise.all(promises)
        const isUsedResponse = results[results.length - 1]
        const isUsed = isUsedResponse?.data?.is_used === true

        const hasBalance = results.slice(0, -1).some(r => (r?.data?.balance || 0) > 0)

        return hasBalance || isUsed
      } catch (error) {
        console.error('Error checking if address is used:', error)
        return true
      }
    },

    centerOtherWalletCard () {
      this.$nextTick(() => {
        this.$refs.otherWalletCard?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      })
    },

    /**
     * Handle wallet selection from dropdown
     * @param {Object} selectedWallet - The selected wallet object with { index, name, walletHash }
     */
    async onOtherWalletSelected (selectedWallet) {
      const vm = this
      if (!selectedWallet || typeof selectedWallet.index !== 'number') {
        vm.resolvingOtherWallet = false
        return
      }

      vm.resolvingOtherWallet = true
      vm.generatingOtherWalletAddress = true

      try {
        // Derive asset type directly from the asset being sent, not from vm.walletType
        // This ensures we use the correct derivation path regardless of the current wallet context
        const assetId = vm.asset?.id || vm.assetId
        if (!assetId) {
          throw new Error('Asset ID is required to determine derivation path')
        }
        
        // Determine asset type: 'slp' for SLP tokens, 'bch' for BCH and CashTokens
        const assetType = assetId.indexOf('slp/') > -1 ? 'slp' : 'bch'
        
        if (assetType !== 'bch' && assetType !== 'slp') {
          throw new Error(`Invalid asset type: ${assetType}. Must be 'bch' or 'slp'.`)
        }

        // Get the last address index for the selected wallet using the correct asset type
        // This ensures we use the correct wallet hash (BCH vs SLP) for the watchtower query
        const lastAddressIndex = await vm.getLastAddressIndexForWallet(selectedWallet.index, assetType)
        
        // Ensure address index is valid and not 0
        let validAddressIndex = typeof lastAddressIndex === 'number' && lastAddressIndex >= 0 ? lastAddressIndex : 1
        validAddressIndex = vm.ensureAddressIndexNotZero(validAddressIndex)

        // Respect the Auto-generate setting:
        // - If disabled, ALWAYS reuse the lastAddressIndex as-is
        // - Do NOT check balance of that address
        // - Do NOT increment lastAddressIndex
        const autoGenerateAddress = vm.$store.getters['global/autoGenerateAddress']

        // IMPORTANT: Address reuse strategy
        // We use lastAddressIndex directly (not lastAddressIndex + 1) to check if the last address
        // has been used (balance or prior transaction history). This allows us to:
        // 1. Reuse addresses that have never been used (fresh addresses)
        //    - This prevents unnecessary address index growth
        // 2. Only increment to a new address if the last address has been used
        //    - This ensures we never reuse an address that has any on-chain history
        // This behavior is intentional and correct - we check both balance and tx history, then
        // decide whether to reuse or increment, rather than always incrementing.

        // IMPORTANT: Use the asset type being sent for derivation path, not the selected wallet's type
        // The asset type determines whether we need a BCH address (m/44'/145'/0') or SLP address (m/44'/245'/0')
        // All wallets support both BCH and SLP addresses, so we use the asset type being sent
        const derivationPath = getDerivationPathForWalletType(assetType)

        let finalAddress = null

        if (!autoGenerateAddress) {
          // Auto-generate disabled: always use last index as-is (no balance checks, no increment)
          const subscribeResult = await generateReceivingAddress({
            walletIndex: selectedWallet.index,
            derivationPath: derivationPath,
            addressIndex: validAddressIndex,
            isChipnet: vm.isChipnet
          })
          if (!subscribeResult) {
            throw new Error('Failed to subscribe address to watchtower')
          }
          finalAddress = subscribeResult
        } else {
          // Step 1: Generate address from lastAddressIndex WITHOUT subscribing (just to check if used)
          const addressResult = await generateAddressSetWithoutSubscription({
            walletIndex: selectedWallet.index,
            derivationPath: derivationPath,
            addressIndex: validAddressIndex,
            isChipnet: vm.isChipnet
          })
          
          if (!addressResult.success) {
            throw new Error('Failed to generate address: ' + (addressResult.error || 'Unknown error'))
          }
          
          const address = addressResult.addresses.receiving
          
          // Step 2: Check if that address has been used (balance or tx history)
          const isUsed = await vm.isAddressUsed(address, assetType)
          
          if (!isUsed) {
            // Step 3: If address is unused, subscribe and use that address
            const subscribeResult = await generateReceivingAddress({
              walletIndex: selectedWallet.index,
              derivationPath: derivationPath,
              addressIndex: validAddressIndex,
              isChipnet: vm.isChipnet
            })
            
            if (!subscribeResult) {
              throw new Error('Failed to subscribe address to watchtower')
            }
            
            finalAddress = subscribeResult
          } else {
            // Step 4: If address has been used, generate a new address by incrementing
            let newAddressIndex = validAddressIndex + 1
            // Skip address 0/0 (reserved for message encryption)
            newAddressIndex = vm.ensureAddressIndexNotZero(newAddressIndex)
            
            // Step 5: Generate and subscribe the new address
            const newAddress = await generateReceivingAddress({
              walletIndex: selectedWallet.index,
              derivationPath: derivationPath,
              addressIndex: newAddressIndex,
              isChipnet: vm.isChipnet
            })
            
            if (!newAddress) {
              throw new Error('Failed to generate and subscribe new address')
            }
            
            finalAddress = newAddress
          }
        }

        // Convert address to the appropriate format based on asset type
        // For SLP tokens, convert to SLP address format
        // For CashTokens, convert to token address format
        // For regular BCH, use as-is (already in cash address format)
        let formattedAddress = finalAddress
        if (assetType === 'slp') {
          // Convert to SLP address format for SLP tokens
          const addressObj = new Address(finalAddress)
          formattedAddress = addressObj.toSLPAddress()
        } else if (assetId.indexOf('ct/') > -1) {
          // Convert to token address format for CashTokens
          try {
            formattedAddress = toTokenAddress(finalAddress)
          } catch (error) {
            console.error('Error converting address to token format:', error)
            // If conversion fails, use the original address and let validation handle it
            formattedAddress = finalAddress
          }
        }
        // For regular BCH, the address is already in the correct format

        // Use the generated and formatted address as recipient address
        // This will trigger the normal send flow
        await vm.onScannerDecode(formattedAddress, false)
        
        // Keep selection visible to show which wallet was chosen
      } catch (error) {
        console.error('Error generating address for other wallet:', error)
        raiseNotifyError(
          vm.$t('FailedToGenerateAddress', {}, 'Failed to generate address. Please try again.')
        )
        // Reset selection on error to allow retry
        vm.selectedOtherWallet = null
      } finally {
        vm.generatingOtherWalletAddress = false
        vm.resolvingOtherWallet = false
      }
    }
  },

  async mounted () {
    const vm = this
    vm.updateNetworkDiff()

    if (vm.isCashToken && !vm.isNFT) {
      vm.ensureFtConnectedApps()
    }
    
    // Check if asset data was passed from select-asset page
    // This allows immediate rendering with correct logo and details
    if (vm.$route.query.assetData) {
      try {
        const passedAsset = JSON.parse(vm.$route.query.assetData)

        if (passedAsset && passedAsset.id) {
          // Use the passed asset data immediately
          // Ensure symbol has a value - use fallback if empty
          let symbol = passedAsset.symbol || passedAsset.name || ''

          // If still no symbol, extract from ID (e.g., "ct/abc123" -> use token name or "TOKEN")
          if (!symbol && passedAsset.id.startsWith('ct/')) {
            symbol = passedAsset.name || 'TOKEN'
          }

          // BCH decimals should always be 8; some callers omit it.
          const normalizedDecimals = passedAsset.id === 'bch'
            ? 8
            : (passedAsset.decimals !== undefined ? passedAsset.decimals : 0)

          vm.asset = {
            id: passedAsset.id,
            name: passedAsset.name || 'Unknown Token',
            symbol: symbol,
            decimals: normalizedDecimals,
            logo: passedAsset.logo || null,
            balance: passedAsset.balance !== undefined ? passedAsset.balance : undefined
          }

          // Ensure the asset exists in the `assets` store so balance refreshes
          // (`updateAssetBalanceOnLoad` -> `assets/updateAssetBalance`) can update it.
          // This is important for tokens that aren't already present in the asset list (e.g. non-favorites).
          try {
            const existing = vm.$store.getters['assets/getAsset']?.(passedAsset.id)
            if (!Array.isArray(existing) || existing.length === 0) {
              vm.$store.commit('assets/addNewAsset', {
                id: passedAsset.id,
                name: passedAsset.name || 'Unknown Token',
                symbol: symbol,
                decimals: normalizedDecimals,
                logo: passedAsset.logo || '',
                balance: passedAsset.balance !== undefined ? passedAsset.balance : 0,
                spendable: passedAsset.balance !== undefined ? passedAsset.balance : 0,
                is_nft: false,
              })
            }
          } catch (e) {
            console.warn('[Send] Failed to ensure asset exists in store:', e)
          }

          // Don't fall through to the default logic - we have everything we need
          // Continue with the rest of mounted() logic below
        } else {
          // Fallback to default logic
          vm.asset = sendPageUtils.getAsset(vm.assetId, vm.symbol)
        }
      } catch (error) {
        console.warn('[Send] Failed to parse passed asset data:', error)
        // Fallback to default logic
        vm.asset = sendPageUtils.getAsset(vm.assetId, vm.symbol)
      }
    } else {
      // No asset data passed, use default logic
      vm.asset = sendPageUtils.getAsset(vm.assetId, vm.symbol)
      // Ensure the asset exists in the `assets` store so balance refresh works for deep-linked tokens.
      // Without this, `updateAssetBalanceOnLoad` is a no-op for non-favorite/non-listed tokens, leaving balance stuck at 0.
      try {
        const existing = vm.$store.getters['assets/getAsset']?.(vm.assetId)
        if (!Array.isArray(existing) || existing.length === 0) {
          const fallbackSymbol = vm.asset?.symbol || vm.symbol || vm.assetId?.split?.('/')?.[1]?.slice?.(0, 4) || ''
          const normalizedDecimals = vm.assetId === 'bch'
            ? 8
            : (vm.asset?.decimals !== undefined ? vm.asset.decimals : 0)
          vm.$store.commit('assets/addNewAsset', {
            id: vm.assetId,
            name: vm.asset?.name || fallbackSymbol || 'Unknown',
            symbol: fallbackSymbol,
            decimals: normalizedDecimals,
            logo: vm.asset?.logo || '',
            balance: 0,
            spendable: 0,
            is_nft: false,
          })
        }
        // Best-effort: load CT metadata so decimals/name/logo are accurate for deep links.
        if (vm.assetId?.startsWith?.('ct/')) {
          vm.$store.dispatch('assets/getAssetMetadata', vm.assetId)
            .then(metadata => {
              if (metadata && Number.isFinite(metadata.decimals)) {
                vm.asset = { ...vm.asset, decimals: metadata.decimals, symbol: metadata.symbol || vm.asset.symbol, name: metadata.name || vm.asset.name, logo: metadata.logo || vm.asset.logo }
              }
            })
            .catch(() => {}) // best-effort only
        }
      } catch (e) {
        console.warn('[Send] Failed to ensure asset exists in store:', e)
      }
    }

    // Restore send-success screen after background / app lock / process recreation
    vm.restoreSendSuccessPending()

    if (vm.assetId.indexOf('slp/') > -1) vm.walletType = 'slp'
    else {
      if (vm.assetId.indexOf('ct/') > -1) vm.isCashToken = true
      vm.walletType = 'bch'
    }

    if (!vm.isNFT && vm.assetId === 'bch') vm.loadCauldronPayWithTokens()

    // Fetch latest price for the selected asset
    vm.$store.dispatch('market/updateAssetPrices', { assetId: vm.assetId })

    vm.selectedDenomination = vm.denomination
    // Load wallets and fetch balance
    vm.initWallet().then(async () => {
      // Fetch and update asset balance from wallet
      try {
        await updateAssetBalanceOnLoad(vm.assetId, vm.wallet, vm.$store)
        // Refresh asset from store after balance update, but avoid clobbering
        // route-provided balance/logo/name when store doesn't have the token yet.
        const refreshed = sendPageUtils.getAsset(vm.assetId, vm.symbol)
        const keepLocalBalance = (
          (refreshed?.balance === undefined || refreshed?.balance === null) ||
          (refreshed?.balance === 0 && (vm.asset?.balance || 0) > 0)
        )
        vm.asset = {
          ...vm.asset,
          ...refreshed,
          balance: keepLocalBalance ? vm.asset?.balance : refreshed?.balance,
          spendable: refreshed?.spendable ?? vm.asset?.spendable,
        }
      } catch (error) {
        console.error('Error fetching asset balance:', error)
      }
      // Calculate wallet balance after asset balance is loaded
      vm.adjustWalletBalance()
    })

    if (vm.paymentUrl) vm.onScannerDecode(vm.paymentUrl)

    // check query if address is not empty (from qr reader redirection)
    if (typeof vm.$route.query.address === 'string' && vm.$route.query.address) {
      vm.onScannerDecode(vm.$route.query.address)
    }

    if (this.inputExtras.length === 1) {
      this.inputExtras[0].selectedDenomination = this.denomination
    }

    // Add scroll listener for hiding footer at bottom
    this.$nextTick(() => {
      const container = document.querySelector('.send-form-container')
      if (container) {
        container.addEventListener('scroll', this.handleScroll)
      }
      document.addEventListener('pointerdown', this.onDocumentPointerDown)

      // Auto-focus the amount input and show custom keyboard when recipient is pre-filled
      if (vm.recipient && vm.assetId) {
        this.$nextTick(() => {
          const recipient = this.recipients[0]
          if (recipient?.fixedAmount) return

          const sendPageForm = this.$refs.sendPageRef?.[0]
          if (!sendPageForm) return
          const field = vm.assetId === 'bch' ? 'fiat' : 'bch'
          const inputRef = field === 'fiat' ? sendPageForm.$refs.fiatInput : sendPageForm.$refs.amountInput
          if (inputRef && inputRef.focus) {
            inputRef.focus()
            this.focusedInputField = field
            this.customKeyboardState = 'show'
          }
        })
      }
    })
  },

  beforeRouteLeave (to, from, next) {
    // Preserve pending success state when navigating to lock screen
    // so it can be restored after unlock. Clear it for all other routes.
    if (to?.path !== '/lock') {
      this.clearSendSuccessPending()
    }
    next()
  },

  unmounted () {
    
    // Remove scroll listener
    const container = document.querySelector('.send-form-container')
    if (container) {
      container.removeEventListener('scroll', this.handleScroll)
    }

    document.removeEventListener('pointerdown', this.onDocumentPointerDown)

    clearTimeout(this._repositionInputTimer)
    clearTimeout(this._keyboardBlurCheckTimer)

    this.poolTracker.cleanup();
  },

  created () {
    const vm = this

    if (vm.assetId && vm.recipient) {
      if (vm.amount) {
        vm.recipients[0].amount = vm.amount
        vm.recipients[0].fixedAmount = vm.fixed
      }

      if (vm.assetId?.startsWith?.('ct/')) {
        const addressObj = new Address(vm.recipient)
        vm.recipients[0].recipientAddress = toTokenAddress(addressObj.toCashAddress(vm.recipient))
      } else {
        vm.recipients[0].recipientAddress = vm.recipient
      }

      vm.scanner.show = false
      vm.autoFocusTriggered = true

      vm.$nextTick(() => vm.autoFocusAmount())
    }

    if (vm.isNFT) vm.recipients[0].amount = 0.00001
  }
}
</script>

<style lang="scss">
  @keyframes fadein {
    from{ opacity:0; }
    to{ opacity:1; }
  }
  .jpp-panel-container {
    padding-top: 1rem;
    padding-bottom:120px;
    position: relative;
  }
  .q-expansion-item-recipient {
    font-size: 18px;
    &.light {
      color: black
    }
  }
  .send-form-container {
    max-height: calc(100vh - 60px);
    overflow-y: auto;
    .enter-address-container {
      .nft-container {
        width: 150px;
        margin: 0 auto;
      }
    }

    // Send Options Container
    .send-options-container {
      padding: 0 16px 40px 16px;
      max-width: 600px;
      margin: 0 auto;
      animation: fadeIn 0.4s ease-out;

      &.is-resolving {
        display: flex;
        flex-direction: column;
        justify-content: center;
        min-height: calc(100vh - 60px);
      }
    }

    .send-options-header {
      animation: slideDown 0.4s ease-out;
    }

    .send-options-group {
      width: 100%;
    }

    .send-options-fade-enter-active,
    .send-options-fade-leave-active {
      transition: opacity 0.22s ease, transform 0.22s ease;
    }

    .send-options-fade-enter-from,
    .send-options-fade-leave-to {
      opacity: 0;
      transform: translateY(8px);
    }

    .send-options-fade-leave-active {
      pointer-events: none;
    }

    // Send Option Cards
    .send-option-card {
      padding: 20px;
      border-radius: 16px;
      transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
      animation: slideUp 0.4s ease-out backwards;
      
      &:nth-child(2) { animation-delay: 0.1s; }
      &:nth-child(3) { animation-delay: 0.2s; }
      &:nth-child(4) { animation-delay: 0.3s; }
      
      &:hover {
        transform: translateY(-2px);
        box-shadow: 0 8px 16px rgba(0, 0, 0, 0.12);
      }
    }

    .send-option-header {
      display: flex;
      align-items: flex-start;
      gap: 12px;
    }

    .send-option-title {
      flex: 1;
    }

    // Warning Banners
    .warning-banner {
      padding: 12px;
      border-radius: 8px;
      font-size: 13px;
      border-left: 3px solid;
      
      &.legacy-warning {
        border-color: #ff9800;
        background: rgba(255, 152, 0, 0.1);
      }
      
      &.wallet-warning {
        border-color: #ff9800;
        background: rgba(255, 152, 0, 0.1);
      }
    }

    // Send To Button
    .send-to-btn {
      border-radius: 28px;
      height: 50px;
      font-weight: 600;
      transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
      
      &:hover {
        transform: translateY(-2px);
        box-shadow: 0 8px 20px rgba(0, 0, 0, 0.18);
      }
    }

    // Scan Option Buttons
    .scan-option-btn {
      border-radius: 12px;
      min-height: 100px;
      transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
      
      &:hover {
        transform: translateY(-2px);
        box-shadow: 0 4px 12px rgba(0, 0, 0, 0.12);
      }
      
      &:active {
        transform: translateY(0);
      }
    }

    // Gift Option Card
    .gift-option-card {
      background: linear-gradient(135deg, rgba(66, 165, 245, 0.05) 0%, rgba(66, 165, 245, 0.02) 100%);
      
      .dark & {
        background: linear-gradient(135deg, rgba(66, 165, 245, 0.08) 0%, rgba(66, 165, 245, 0.03) 100%);
      }
    }

    .gift-link-btn {
      border-radius: 28px;
      height: 50px;
      font-weight: 600;
      letter-spacing: 0.3px;
      transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
      
      &:hover {
        transform: translateY(-2px);
        box-shadow: 0 8px 24px rgba(0, 0, 0, 0.2);
      }
      
      &:active {
        transform: translateY(0);
      }
    }

    .gift-benefits {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .benefit-item {
      display: flex;
      align-items: center;
      opacity: 0.8;
      
      &.dark {
        color: rgba(255, 255, 255, 0.87);
      }
      
      &.light {
        color: rgba(0, 0, 0, 0.7);
      }
    }

    // Animations
    @keyframes fadeIn {
      from {
        opacity: 0;
      }
      to {
        opacity: 1;
      }
    }

    @keyframes slideUp {
      from {
        opacity: 0;
        transform: translateY(20px);
      }
      to {
        opacity: 1;
        transform: translateY(0);
      }
    }

    @keyframes slideDown {
      from {
        opacity: 0;
        transform: translateY(-10px);
      }
      to {
        opacity: 1;
        transform: translateY(0);
      }
    }
    .send-form {
      font-size: 26px !important;
      margin-top: -100px;
      padding-top: 60px;
      .set-amount-button {
        font-size: 16px;
        text-decoration: none;
      }
      .recipients-pager {
        display: flex;
        overflow-x: auto;
        overflow-y: hidden;
        scroll-snap-type: x mandatory;
        -webkit-overflow-scrolling: touch;
        scrollbar-width: none;
        -ms-overflow-style: none;
        &::-webkit-scrollbar {
          display: none;
        }
        .recipient-slide {
          flex: 0 0 100%;
          width: 100%;
          scroll-snap-align: start;
          scroll-snap-stop: always;
          box-sizing: border-box;
        }
      }
      .recipient-card-header {
        justify-content: space-between;
        margin-bottom: 8px;
        .recipient-card-title {
          font-size: 18px;
          font-weight: 500;
        }
      }
      .recipient-header-actions {
        gap: 4px;
      }
      .recipient-action-btn {
        min-width: 32px;
        min-height: 32px;
      }
      .recipients-nav {
        gap: 2px;
        margin: 0 2px;
      }
      .recipients-dots {
        gap: 6px;
        margin: 0 4px;
        .recipients-dot {
          width: 7px;
          height: 7px;
          border-radius: 50%;
          background: rgba(128, 128, 128, 0.45);
          cursor: pointer;
          transition: transform 0.2s ease, background-color 0.2s ease;
          &.active {
            background: var(--q-primary);
            transform: scale(1.3);
          }
        }
      }
    }
  }
  .highlighted-word {
    font-weight: bold;
    color: orange;
  }
  .expansion-item-error {
    color: #e57373
  }

  /* Ensure DragSlide is visible on iOS */
  .send-form-container {
    position: relative;

    /* Scroll room above the fixed keyboard panel (~250px keyboard + ~80px slide).
       `--send-form-keyboard-space` is updated at runtime to the panel's real height. */
    padding-bottom: var(--send-form-keyboard-space, 340px) !important;
  }

  /* iOS-specific fixes for DragSlide positioning */
  body.platform-ios {
    #app-container.sticky-header-container {
      position: relative;
    }
  }

  /* Footer menu animation */
  .send-page-footer-hidden {
    transform: translateX(-50%) translateY(120px) !important;
    opacity: 0 !important;
    pointer-events: none !important;
    transition: transform 0.3s cubic-bezier(0.4, 0, 0.2, 1), opacity 0.3s ease !important;
  }
</style>
