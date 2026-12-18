<template>
  <div class="transaction-detail-wrapper" :class="getDarkModeClass(darkMode)" :style="wrapperBackgroundStyle">
    <div class="transaction-detail-header-wrapper">
      <header-nav :title="$t('Transaction', {}, 'Transaction')" :backnavpath="backNavPath" class="header-nav apps-header" @click:left="goBack" />
    </div>
    <div class="transaction-detail-content-wrapper" :class="getDarkModeClass(darkMode)">
      <!-- Skeleton Loading State -->
      <div v-if="isLoading" class="tx-detail-page">
        <div class="text-bow content-container-ss" :class="getDarkModeClass(darkMode)">
          <section class="tx-receipt-card" :class="getDarkModeClass(darkMode)">
            <div class="tx-receipt-status">
              <q-skeleton type="circle" size="30px" class="bg-white" />
            </div>

            <div class="tx-receipt-hero">
              <div class="row justify-center">
                <q-skeleton type="text" width="72px" height="12px" />
              </div>
              <div class="row justify-center items-center q-gutter-sm q-mt-md">
                <q-skeleton type="circle" size="48px" />
                <div>
                  <q-skeleton type="text" width="150px" height="22px" />
                  <q-skeleton type="text" width="100px" height="12px" class="q-mt-xs" />
                </div>
              </div>
              <div class="row justify-center q-mt-md">
                <q-skeleton type="text" width="160px" height="12px" />
              </div>
            </div>

            <div class="tx-receipt-amounts">
              <div v-for="n in 3" :key="n" class="tx-receipt-row">
                <q-skeleton type="text" width="72px" height="14px" />
                <q-skeleton type="text" width="120px" height="14px" />
              </div>
            </div>

            <div class="tx-receipt-meta">
              <div v-for="n in 2" :key="n" class="tx-receipt-meta-row">
                <q-skeleton type="text" width="80px" height="12px" />
                <q-skeleton type="text" width="110px" height="12px" />
              </div>
            </div>

            <div class="tx-receipt-txid">
              <q-skeleton type="text" width="96px" height="10px" />
              <q-skeleton type="text" width="180px" height="14px" class="q-mt-sm" />
            </div>

            <div class="tx-receipt-callout">
              <q-skeleton type="circle" size="22px" />
              <div class="full-width">
                <q-skeleton type="text" width="140px" height="12px" />
                <q-skeleton type="text" width="220px" height="10px" class="q-mt-xs" />
              </div>
            </div>
          </section>
        </div>
      </div>

      <!-- Error State -->
      <div v-else-if="loadError && !isLoading" class="q-pa-md text-center">
        <div class="text-subtitle1 q-mb-sm">{{ loadError }}</div>
        <q-btn outline color="primary" no-caps @click="retryFetch" class="q-mr-sm">{{ $t('Retry', {}, 'Retry') }}</q-btn>
        <q-btn outline color="primary" no-caps @click="goBack">{{ $t('Back', {}, 'Back') }}</q-btn>
      </div>

      <!-- Transaction Content -->
      <div v-else-if="tx && tx.asset && transactionId" class="tx-detail-page">
        <div class="text-bow content-container-ss" :class="getDarkModeClass(darkMode)">

          <section class="tx-receipt-card" :class="getDarkModeClass(darkMode)">
            <div
              class="tx-receipt-status"
              :class="tx.record_type === 'incoming' ? 'is-incoming' : 'is-outgoing'"
            >
              <q-icon name="check" size="30px" />
            </div>

            <div class="tx-receipt-hero">
              <div class="tx-receipt-kicker">
                <template v-if="tx.record_type === 'incoming'">{{ $t('Received') }}</template>
                <template v-else>{{ $t('Sent') }}</template>
              </div>

              <div class="tx-receipt-party">
                <q-avatar size="48px" class="tx-receipt-party-avatar">
                  <img
                    v-if="receiptPartyLogo"
                    :src="receiptPartyLogo"
                    alt="asset-logo"
                    @contextmenu.prevent
                    @selectstart.prevent
                  />
                  <q-icon v-else name="collections" size="26px" />
                </q-avatar>
                <div class="tx-receipt-party-text">
                  <div
                    v-if="showRecipientLabelAbove"
                    class="tx-receipt-party-meta tx-receipt-party-meta-above"
                  >
                    <span>{{ receiptPartyMeta }}</span>
                  </div>
                  <div class="tx-receipt-party-name">{{ receiptPartyName }}</div>
                  <div v-if="!showRecipientLabelAbove" class="tx-receipt-party-meta">
                    <span>{{ receiptPartyMeta }}</span>
                    <q-badge
                      v-if="merchantData"
                      :color="merchantData.verified ? 'positive' : 'grey-6'"
                      class="tx-receipt-verified-badge"
                      align="middle"
                      transparent
                    >
                      <q-icon
                        :name="merchantData.verified ? 'mdi-shield-check' : 'mdi-shield-off'"
                        size="13px"
                        class="q-mr-xs"
                      />
                      {{ merchantData.verified ? $t('VerifiedMerchant', {}, 'Verified') : $t('UnverifiedMerchant', {}, 'Unverified') }}
                    </q-badge>
                  </div>
                </div>
              </div>

              <div class="tx-receipt-via">
                {{ tx.record_type === 'incoming' ? $t('ReceivedViaPaytaca', {}, 'Received via Paytaca') : $t('SentViaPaytaca', {}, 'Sent via Paytaca') }}
              </div>
            </div>

            <!-- NFT Image Display -->
            <div v-if="isNft && (fetchingNftMetadata || nftImageUrl)" class="tx-receipt-nft">
              <q-skeleton
                v-if="fetchingNftMetadata"
                type="rect"
                height="260px"
                class="tx-receipt-nft-image"
              />
              <q-img
                v-if="nftImageUrl"
                :src="nftImageUrl"
                :alt="nftName || tx.asset.name || 'NFT'"
                fit="contain"
                class="tx-receipt-nft-image"
                style="height: 260px;"
                @error="nftImageError = true"
              >
                <template v-slot:error>
                  <div class="absolute-full flex flex-center bg-grey-3 text-grey-8">
                    <div class="text-center">
                      <q-icon name="image" size="48px" />
                      <div class="text-caption q-mt-sm">{{ $t('ImageNotAvailable', {}, 'Image not available') }}</div>
                    </div>
                  </div>
                </template>
              </q-img>
            </div>

            <div class="tx-receipt-amounts">
              <div class="tx-receipt-row">
                <span class="tx-receipt-row-label">{{ receiptAmountLabel }}</span>
                <span
                  v-if="!isNft"
                  class="tx-receipt-row-value"
                  v-bch-amount="{ denomination: displayDenomination }"
                >{{ displayAmountText }}</span>
                <span v-else class="tx-receipt-row-value">{{ displayAmountText }}</span>
              </div>
              <div
                v-if="!isNft && displayFiatAmount !== null && displayFiatAmount !== undefined"
                class="tx-receipt-row"
              >
                <span class="tx-receipt-row-label">{{ $t('ValueAtTime', {}, 'Value at the time') }}</span>
                <span class="tx-receipt-row-value">
                  {{ parseFiatCurrency(displayFiatAmount, selectedMarketCurrency) }}
                  <q-icon
                    name="info"
                    size="15px"
                    class="tx-receipt-info-icon"
                    @click="showConversionInfo"
                  >
                    <q-tooltip v-if="!isMobile" :delay="300" class="text-body2" :class="getDarkModeClass(darkMode)">
                      {{ fiatConversionTooltip }}
                    </q-tooltip>
                  </q-icon>
                </span>
              </div>
              <div
                v-if="txFee !== null && !Number.isNaN(txFee) && txFee > 0"
                class="tx-receipt-row"
              >
                <span class="tx-receipt-row-label">{{ $t('NetworkFee') }}</span>
                <span class="tx-receipt-row-value">
                  <span v-bch-amount="{ denomination: displayDenomination }">{{ txFeeFormatted }}</span>
                  <span v-if="txFeeInFiat !== null && !Number.isNaN(txFeeInFiat)" class="tx-receipt-row-sub">
                    ({{ formatTxFeeInFiat(txFeeInFiat) }})
                  </span>
                </span>
              </div>
              <div v-if="receiptTotalText" class="tx-receipt-row tx-receipt-total-row">
                <span class="tx-receipt-row-label">
                  {{ tx.record_type === 'incoming' ? $t('TotalReceived', {}, 'Total received') : $t('TotalSent', {}, 'Total sent') }}
                </span>
                <span class="tx-receipt-total-value" v-bch-amount="{ denomination: displayDenomination }">{{ receiptTotalText }}</span>
              </div>
              <div
                v-if="gainLossAmount !== null && gainLossAmount !== undefined && Math.abs(gainLossAmount) > 0.01"
                class="tx-receipt-row tx-receipt-gain-loss"
              >
                <span class="tx-receipt-row-label">{{ $t('MarketMovement', {}, 'Market movement') }}</span>
                <span class="tx-receipt-row-value" :class="gainLossClass">
                  <q-icon :name="gainLossAmount >= 0 ? 'trending_up' : 'trending_down'" size="16px" class="q-mr-xs" />
                  {{ gainLossText }}
                </span>
              </div>
            </div>

            <div class="tx-receipt-meta">
              <div class="tx-receipt-meta-row">
                <span>{{ $t('ReferenceId', {}, 'Reference No.') }}</span>
                <span class="tx-receipt-meta-value">{{ transactionId ? hexToRef(transactionId.substring(0, 6)) : '' }}</span>
              </div>
              <div class="tx-receipt-meta-row">
                <span>{{ $t('DateAndTime', {}, 'Date & Time') }}</span>
                <span class="tx-receipt-meta-value">{{ formatDate(tx.tx_timestamp || tx.date_created) }}</span>
              </div>
            </div>

            <div class="tx-receipt-txid">
              <div class="tx-receipt-txid-label">{{ $t('TransactionId') }}</div>
              <button
                type="button"
                class="tx-receipt-txid-value"
                @click="transactionId && copyToClipboard(transactionId)"
              >
                <span>{{ transactionId ? `${transactionId.slice(0, 8)}...${transactionId.slice(-8)}` : '' }}</span>
                <q-icon name="content_copy" size="16px" />
              </button>
              <a class="tx-receipt-explorer" :href="explorerLink" target="_blank" rel="noopener noreferrer">
                {{ $t('ViewInExplorer') }}
                <q-icon name="open_in_new" size="14px" />
              </a>
            </div>

            <div v-if="hasMemo && !editingMemo" class="tx-receipt-memo">
              <div class="tx-receipt-memo-label">{{ $t('Memo') }}</div>
              <div class="memo-display-container" :class="getDarkModeClass(darkMode)">
                <div class="memo-text">{{ transactionMemo }}</div>
                <div class="memo-actions">
                  <q-btn flat icon="edit" size="sm" padding="xs sm" @click="openMemo()"/>
                  <q-separator vertical :dark="darkMode"/>
                  <q-btn flat icon="delete" size="sm" padding="xs sm" color="red-7" @click="confirmDelete()"/>
                </div>
              </div>
            </div>

            <div v-if="editingMemo" class="tx-receipt-memo">
              <div class="tx-receipt-memo-label">{{ $t('Memo') }}</div>
              <div class="memo-edit-container" :class="getDarkModeClass(darkMode)">
                <input ref="memoInputRef" v-model="memoInput" type="text" class="memo-input" :class="darkMode ? 'memo-input-dark' : 'memo-input-light'" :placeholder="`${$t('EnterMemo', {}, 'Enter memo')}...`" @keyup.enter="saveMemo()" @keyup.esc="cancelEditMemo()"/>
                <div class="memo-edit-actions">
                  <q-btn flat icon="check" size="sm" padding="xs sm" color="primary" :disable="!memoInput || memoInput === transactionMemo" @click="saveMemo()"/>
                  <q-separator vertical :dark="darkMode"/>
                  <q-btn flat icon="close" size="sm" padding="xs sm" @click="cancelEditMemo()"/>
                </div>
              </div>
            </div>

            <template v-if="metadataBadges?.length || attributeDetails?.length">
              <q-separator class="q-mt-lg q-mb-md"/>
              <div class="tx-receipt-metadata">
                <div class="tx-receipt-metadata-header">
                  <div class="tx-receipt-metadata-title">{{ $t('TransactionMetadata', {}, 'Transaction metadata') }}</div>
                  <q-btn flat icon="more_vert" size="sm" padding="xs" round dense>
                    <q-menu class="pt-card-2 text-bow" :class="getDarkModeClass(darkMode)">
                      <q-item
                        :active="displayRawAttributes"
                        clickable v-close-popup
                        @click="() => displayRawAttributes = true"
                      >
                        <q-item-section>
                          <q-item-label>{{ $t('DisplayRawData', {}, 'Display raw data') }}</q-item-label>
                        </q-item-section>
                      </q-item>
                      <q-item
                        :active="!displayRawAttributes"
                        clickable v-close-popup
                        @click="() => displayRawAttributes = false"
                      >
                        <q-item-section>
                          <q-item-label>{{ $t('DisplayRefinedData', {}, 'Display refined data') }}</q-item-label>
                        </q-item-section>
                      </q-item>
                    </q-menu>
                  </q-btn>
                </div>
                <q-slide-transition>
                  <div v-if="!displayRawAttributes" class="transaction-metadata-badges">
                    <q-badge
                      v-for="(badge, index) in metadataBadges" :key="index"
                      class="badge-item"
                      :color="badgeColor"
                      rounded
                      @click.stop
                    >
                      <img v-if="badge?.icon && badge?.icon.startsWith('img:')" :src="badge.icon.replace('img:', '')" class="badge-icon-img q-mr-xs"/>
                      <q-icon v-else-if="badge?.icon" :name="badge?.icon" class="q-mr-xs" size="14px"/>
                      <span class="badge-text">
                        {{ badge?.text }}
                      </span>
                      <q-popup-proxy :breakpoint="0">
                        <div class="badge-popup pt-card pt-label" :class="getDarkModeClass(darkMode)">
                          <div v-if="badge?.text?.length >= 14">
                            {{ badge?.text }}
                          </div>
                          <div class="text-caption">{{ badge?.description }}</div>
                        </div>
                      </q-popup-proxy>
                    </q-badge>
                  </div>
                </q-slide-transition>
                <q-slide-transition>
                  <div v-if="displayRawAttributes" class="tx-receipt-metadata-raw">
                    <q-item
                      v-for="(attribute, index) in tx?.attributes" :key="index"
                      class="tx-receipt-metadata-raw-item"
                    >
                      <q-item-section side top>
                        <q-item-label caption class="text-grey">
                          #{{ index + 1 }}
                        </q-item-label>
                      </q-item-section>
                      <q-item-section>
                        <q-item-label caption class="text-grey row items-center justify-left">
                          <div>{{ attribute?.key }}</div>
                          <template v-if="attribute?.description">
                            <q-icon size="1.25em" name="description" class="q-ml-xs"/>
                            <q-menu class="pt-card-2 text-bow q-pa-sm" :class="getDarkModeClass(darkMode)">
                              {{ attribute?.description }}
                            </q-menu>
                          </template>
                        </q-item-label>
                        <q-item-label class="text-left" style="word-break:break-all;">
                          {{ attribute?.value }}
                        </q-item-label>
                      </q-item-section>
                      <q-item-section side top>
                        <q-btn
                          flat icon="content_copy"
                          size="sm" padding="xs sm"
                          @click="() => copyToClipboard(JSON.stringify(attribute))"
                        />
                      </q-item-section>
                    </q-item>
                  </div>
                </q-slide-transition>
              </div>
            </template>

            <div class="tx-receipt-callout">
              <div class="tx-receipt-callout-icon">
                <q-icon name="verified_user" size="22px" />
              </div>
              <div>
                <div class="tx-receipt-callout-title">{{ $t('SecuredOnBitcoinCash', {}, 'Secured on Bitcoin Cash') }}</div>
                <div class="tx-receipt-callout-text">
                  {{ $t('SecuredOnBitcoinCashDescription', {}, 'This transaction is recorded on the Bitcoin Cash blockchain.') }}
                </div>
              </div>
            </div>
          </section>

          <div
            v-if="walletHistoryCount > 1 || isReceivedNft || showAddToFavoritesButton"
            class="tx-receipt-quick-links"
          >
            <q-btn
              v-if="walletHistoryCount > 1"
              no-caps
              rounded
              outline
              color="pt-primary1"
              :label="$t('ViewAllAssets', {}, 'View All Assets')"
              icon="list"
              @click="goToTransactionSummary"
              class="view-all-assets-btn"
            />
            <q-btn
              v-if="isReceivedNft"
              no-caps
              rounded
              color="pt-primary1"
              :label="$t('ViewInCollectibles', {}, 'View in Collectibles')"
              icon="collections"
              @click="viewInCollectibles"
              class="view-in-collectibles-btn"
            />
            <q-btn
              v-if="showAddToFavoritesButton"
              no-caps
              rounded
              color="pt-primary1"
              :label="$t('AddToFavorites', {}, 'Add this token to Favorites')"
              icon="star_border"
              @click.stop="addTokenToFavorites"
              :loading="addingToFavorites"
              class="add-to-favorites-btn"
            />
          </div>

          <section class="tx-receipt-extras" :class="getDarkModeClass(darkMode)">

        <!-- Quick Actions Section (hidden when editing memo) -->
        <template v-if="!editingMemo">
          <div class="quick-actions-collapsed q-mt-md q-mb-md" v-if="!showQuickActions">
            <q-btn
              flat
              no-caps
              dense
              class="quick-actions-toggle"
              :class="getDarkModeClass(darkMode)"
              @click="showQuickActions = true"
            >
              <q-icon name="expand_more" size="18px" class="q-mr-xs" />
              <span class="text-caption">{{ $t('QuickActions', {}, 'Quick Actions') }}</span>
            </q-btn>
          </div>

          <q-slide-transition v-else>
            <div class="quick-actions-expanded q-mt-lg q-mb-lg">
              <div class="quick-actions-header">
                <span class="text-grey text-weight-medium text-caption">{{ $t('QuickActions', {}, 'Quick Actions') }}</span>
                <q-btn flat dense round icon="expand_less" size="sm" @click="showQuickActions = false" />
              </div>
              <div class="quick-actions-grid">
                <!-- Save Receipt Action -->
                <q-btn
                  flat
                  no-caps
                  class="quick-action-btn"
                  :class="[`theme-${theme}`, getDarkModeClass(darkMode), savingReceipt ? 'is-saving' : '']"
                  :loading="savingReceipt"
                  :disable="savingReceipt"
                  @click="saveReceiptImage"
                >
                  <template v-slot:loading>
                    <q-spinner-dots color="primary" size="20px" />
                  </template>
                  <div class="quick-action-content" v-if="!savingReceipt">
                    <q-icon name="receipt_long" size="22px" class="quick-action-icon" />
                    <div class="quick-action-label">{{ $t('SaveReceipt', {}, 'Save') }}</div>
                  </div>
                </q-btn>

                <!-- Add/Edit Memo Action -->
                <q-btn
                  flat
                  no-caps
                  class="quick-action-btn"
                  :class="[`theme-${theme}`, getDarkModeClass(darkMode), hasMemo ? 'has-memo' : '']"
                  :disable="networkError || usingWebsocketData || editingMemo"
                  @click="openMemo()"
                >
                  <div class="quick-action-content">
                    <q-icon :name="hasMemo ? 'edit_note' : 'add_comment'" size="22px" class="quick-action-icon" />
                    <div class="quick-action-label">{{ hasMemo ? $t('EditMemo', {}, 'Edit Memo') : $t('AddMemo', {}, 'Add Memo') }}</div>
                  </div>
                </q-btn>

                <!-- Add to Address Book Action (only for outgoing transactions) -->
                <q-btn
                  v-if="canAddToAddressBook"
                  flat
                  no-caps
                  class="quick-action-btn"
                  :class="[`theme-${theme}`, getDarkModeClass(darkMode)]"
                  @click="onAddToAddressBook"
                >
                  <div class="quick-action-content">
                    <q-icon name="person_add" size="22px" class="quick-action-icon" />
                    <div class="quick-action-label">{{ $t('AddToAddressBook', {}, 'Add to Address Book') }}</div>
                  </div>
                </q-btn>
              </div>
            </div>
          </q-slide-transition>
        </template>
          </section>
        </div>
      </div>
    </div>
  </div>


  <receipt-template
    ref="receiptTemplate"
    v-show="false"
    :is-received="tx && tx.record_type === 'incoming'"
    :party-name="receiptPartyName"
    :party-meta="receiptPartyMeta"
    :show-party-label-above="showRecipientLabelAbove"
    :party-logo-src="receiptPartyLogo"
    :via-text="tx && tx.record_type === 'incoming' ? $t('ReceivedViaPaytaca', {}, 'Received via Paytaca') : $t('SentViaPaytaca', {}, 'Sent via Paytaca')"
    :amount-label="receiptAmountLabel"
    :amount="displayAmountText"
    :fiat-amount="fiatAmountForReceipt"
    :date-time="formattedDateForReceipt"
    :reference-id="referenceIdForReceipt"
    :explorer-link="explorerLink"
    :tx-fee-formatted="txFeeFormatted"
    :has-fee="hasFeeForReceipt"
    :tx-fee-in-fiat-formatted="txFeeInFiatFormatted"
    :total-amount="receiptTotalText"
    :market-movement-text="receiptMarketMovementText"
    :market-movement-positive="gainLossAmount >= 0"
    :merchant-data="merchantData"
    :has-memo="hasMemo"
    :transaction-memo="transactionMemo"
    :transaction-id="transactionId"
    :is-nft="isNft"
    :nft-image-url="nftImageUrl"
    :wrapper-background="receiptWrapperBackground"
  />
</template>

<script>
import ReceiptTemplate from 'src/components/receipt/ReceiptTemplate.vue'
import headerNav from 'src/components/header-nav'
import { cachedLoadWallet } from 'src/wallet'
import axios from 'axios'
import { getWatchtowerApiUrl } from 'src/wallet/chipnet'
import { getAssetDenomination, parseAssetDenomination, parseFiatCurrency, formatWithLocale } from 'src/utils/denomination-utils'
import { getDarkModeClass } from 'src/utils/theme-darkmode-utils'
import { getExplorerLink, lookupMerchantByAddress } from 'src/utils/send-page-utils'
import * as memoService from 'src/utils/memo-service'
import { hexToRef as hexToRefUtil } from 'src/utils/reference-id-utils'
import confetti from 'canvas-confetti'
import { NativeAudio } from '@capacitor-community/native-audio'
import { Capacitor } from '@capacitor/core'
import AudioMode from 'src/utils/audio-mode'
import { captureElementAsImage, saveImageBlob } from 'src/utils/image-export'
import { parseAttributesToGroups, parseAttributeToBadge } from 'src/utils/tx-attributes'
import { anyhedgeBackend } from 'src/wallet/anyhedge/backend'
import { parseHedgePositionData } from 'src/wallet/anyhedge/formatters'
import HedgeContractDetailDialog from 'src/components/anyhedge/HedgeContractDetailDialog.vue'
import { JSONPaymentProtocol } from 'src/wallet/payment-uri'
import JppDetailDialog from 'src/components/JppDetailDialog.vue'
import * as assetSettings from 'src/utils/asset-settings'
import { getBcmrBackend, convertIpfsUrl } from 'src/wallet/cashtokens'
import { binToHex } from 'bitauth-libauth-v3'
import { showLimitDialogWithDeps } from 'src/composables/useTieredLimitGate'
import { parseRouteString } from 'src/router/utils'

export default {
  name: 'TransactionDetailPage',
  components: { headerNav, ReceiptTemplate },
  props: {
    txid: String,
    category: String,
    from: String,
    assetID: String,
    new: String,
    recipient: String,
    roomId: String
  },
  data () {
    return {
      wallet: null,
      denominationTabSelected: 'BCH',
      loadError: '',
      tx: null,
      walletHistoryCount: 0,
      isLoading: false,
      retryCount: 0,
      maxRetries: 7,
      audioPreloaded: false,
      successfulAudioPath: null,
      // memo state
      transactionMemo: '',
      memoInput: '',
      editingMemo: false,
      hasMemo: false,
      networkError: false,
      keypair: null,
      usingWebsocketData: false, // Track if we're using websocket data as fallback
      backgroundFetchActive: false, // Track if background fetch is active
      newTxEffectsPlayed: false, // Track if confetti/audio has been played for this new tx
      displayRawAttributes: false,
      favorites: [],
      addingToFavorites: false,
      favoritesEvaluated: false, // Track if favorites have been evaluated in background
      nftImageError: false, // Track if NFT image failed to load
      nftImageUrl: null, // NFT image URL from BCMR type_metadata
      nftName: null, // NFT name from BCMR type_metadata
      fetchingNftMetadata: false, // Track if NFT metadata is being fetched
      savingReceipt: false,
      txDetails: null, // Raw transaction details with outputs
      loadingTxDetails: false,
      showQuickActions: false, // Collapsed by default
      merchantData: null,
    }
  },
  computed: {
    darkMode () {
      return this.$store.getters['darkmode/getStatus']
    },
    selectedMarketCurrency () {
      const currency = this.$store.getters['market/selectedCurrency']
      return currency && currency.symbol
    },
    transactionId () {
      // Normalize transaction ID from various possible property names
      if (!this.tx) return ''
      return this.tx.txid || this.tx.tx_hash || this.tx.hash || ''
    },
    explorerLink () {
      return getExplorerLink(this.transactionId || '')
    },
    displayDenomination () {
      return (this.denominationTabSelected === this.$t('DEEM') || this.denominationTabSelected === 'BCH')
        ? this.denominationTabSelected
        : this.$store.getters['global/denomination']
    },
    displayAmountText () {
      if (!this.tx) return ''
      
      // For NFT transactions, show type name instead of amount and symbol
      if (this.isNft) {
        return this.nftName || this.tx.asset?.name || this.nftTokenId?.slice(0, 8) || 'NFT'
      }
      
      return `${parseAssetDenomination(this.displayDenomination, { ...this.tx.asset, balance: Math.abs(Number(this.tx.amount)) })}`
    },
    hasHistoricalPrice () {
      if (!this.tx) return false
      const code = this.selectedMarketCurrency
      if (!code) return false
      
      // Check if we have fiat_amounts (historical data)
      if (code && this.tx?.fiat_amounts && this.tx.fiat_amounts[code] !== undefined) {
        return true
      }
      
      // Check if we have historical prices
      if (this.tx.usd_price && code === 'USD') {
        return true
      }
      
      if (this.tx.market_prices && this.tx.market_prices[code]) {
        return true
      }
      
      return false
    },
    historicalPrice() {
      if (!this.tx) return null
      const code = this.selectedMarketCurrency
      if (!code) return null
      
      if (this.tx?.market_prices?.[code]) return this.tx.market_prices[code];
      if (code === 'USD' && this.tx.usd_price) return this.tx.usd_price;

      return null;
    },
    displayFiatAmount () {
      if (!this.tx) return null
      const code = this.selectedMarketCurrency
      if (!code) return null
      
      // Access assetPrices to ensure reactivity when prices are updated
      const _ = this.$store.getters['market/assetPrices']
      
      // First, try to use provided fiat_amounts
      const provided = code && this.tx?.fiat_amounts ? this.tx.fiat_amounts[code] : undefined
      const numeric = Number(provided)
      if (Number.isFinite(numeric)) return Math.abs(numeric)
      
      // Second, try historical prices (usd_price or market_prices)
      const price = (this.tx.usd_price && code === 'USD')
        ? this.tx.usd_price
        : (this.tx.market_prices && this.tx.market_prices[code])
      
      // Third, fallback to current market price from store if historical price is not available
      const assetId = this.tx?.asset?.id || 'bch'
      const currentPrice = price || this.$store.getters['market/getAssetPrice'](assetId, code)
      if (!currentPrice || currentPrice === 0) return null
      
      let base = Math.abs(Number(this.tx.amount)) * Number(currentPrice)
      // Adjust for token decimals similar to list item computation
      const assetIdStr = String(assetId)
      if (assetIdStr && assetIdStr !== 'bch') {
        const decimals = parseInt(this.tx?.asset?.decimals) || 0
        if (decimals > 0) base = base / (10 ** decimals)
      }
      return base
    },
    currentFiatAmount () {
      if (!this.tx || !this.displayFiatAmount) return null
      const code = this.selectedMarketCurrency
      if (!code) return null
      
      // Access assetPrices to ensure reactivity when prices are updated
      const _ = this.$store.getters['market/assetPrices']
      
      // Get current price
      const assetId = this.tx?.asset?.id || 'bch'
      const currentPrice = this.$store.getters['market/getAssetPrice'](assetId, code)
      if (!currentPrice || currentPrice === 0) return null
      
      // Calculate current fiat value
      let base = Math.abs(Number(this.tx.amount)) * Number(currentPrice)
      // Adjust for token decimals
      const assetIdStr = String(assetId)
      if (assetIdStr && assetIdStr !== 'bch') {
        const decimals = parseInt(this.tx?.asset?.decimals) || 0
        if (decimals > 0) base = base / (10 ** decimals)
      }
      return base
    },
    gainLossAmount () {
      // Only calculate gain/loss if we have historical price data
      // If we're using current price as fallback, don't show gain/loss
      if (!this.hasHistoricalPrice) return null
      if (!this.displayFiatAmount || !this.currentFiatAmount) return null
      return this.currentFiatAmount - this.displayFiatAmount
    },
    gainLossText () {
      if (this.gainLossAmount === null || this.gainLossAmount === undefined) return ''
      const code = this.selectedMarketCurrency
      if (!code) return ''
      
      const absAmount = Math.abs(this.gainLossAmount)
      const formatted = this.parseFiatCurrency(absAmount, code)
      const sign = this.gainLossAmount >= 0 ? '+' : '-'
      const label = this.gainLossAmount >= 0 
        ? this.$t('Gain', {}, 'Gain')
        : this.$t('Loss', {}, 'Loss')
      
      return `${sign}${formatted} (${label})`
    },
    gainLossClass () {
      if (this.gainLossAmount === null || this.gainLossAmount === undefined) return ''
      return this.gainLossAmount >= 0 ? 'text-green' : 'text-red'
    },
    txFee() {
      if (!this.tx || this.tx.tx_fee === null || this.tx.tx_fee === undefined) return null;
      if (Number.isNaN(this.tx.tx_fee)) return null;
      return (this.tx.tx_fee / 10 ** 8);
    },
    txFeeInFiat() {
      const assetId = this.tx?.asset?.id
      const code = this.selectedMarketCurrency
      if (!assetId || !code) return null;

      if (this.txFee === null || Number.isNaN(this.txFee)) return null;
      let price = null;
      if (this.historicalPrice !== null && assetId === 'bch') {
        price = this.historicalPrice;
      } else {
        price = this.$store.getters['market/getAssetPrice']('bch', code)
      }
      if (!price) return null;

      const fiatValue = this.txFee * price;
      return fiatValue;
    },
    txFeeInFiatFormatted() {
      if (this.txFeeInFiat === null || this.txFeeInFiat === undefined) return ''
      return this.formatTxFeeInFiat(this.txFeeInFiat)
    },
    txFeeFormatted() {
      if (this.txFee === null || Number.isNaN(this.txFee)) return '';
      return parseAssetDenomination(this.displayDenomination, { id: 'bch', symbol: 'BCH', balance: this.txFee })
    },
    isBchTransaction () {
      if (!this.tx || !this.tx.asset) return false
      const assetId = String(this.tx.asset.id || '')
      return assetId === 'bch' || assetId === ''
    },
    isTokenTransaction () {
      if (!this.tx || !this.tx.asset) return false
      const assetId = String(this.tx.asset.id || '')
      return assetId !== 'bch' && assetId !== ''
    },
    tokenAssetId () {
      if (!this.isTokenTransaction) return null
      return this.tx.asset.id
    },
    isIncoming () {
      return this.tx?.record_type === 'incoming'
    },
    receiptPartyName () {
      if (this.merchantData?.name) return this.merchantData.name
      if (this.recipientAddress) return this.shortenAddress(this.recipientAddress)
      if (this.isNft) return this.nftName || this.tx?.asset?.name || this.nftTokenId?.slice(0, 8) || 'NFT'
      return this.tx?.asset?.name || 'Bitcoin Cash'
    },
    showRecipientLabelAbove () {
      return !this.isIncoming && Boolean(this.recipientAddress) && !this.merchantData
    },
    receiptPartyMeta () {
      if (this.merchantData) {
        return this.merchantData.verified
          ? this.$t('VerifiedMerchant', {}, 'Verified merchant')
          : this.$t('Merchant', {}, 'Merchant')
      }
      if (this.recipientAddress) {
        return this.isIncoming
          ? this.$t('FromAddress', {}, 'From address')
          : this.$t('ToAddress', {}, 'To address')
      }
      return this.isIncoming
        ? this.$t('IncomingPayment', {}, 'Incoming payment')
        : this.$t('OutgoingPayment', {}, 'Outgoing payment')
    },
    receiptPartyLogo () {
      if (this.merchantData?.logoData) return this.merchantData.logoData
      if (this.merchantData?.logo) return this.merchantData.logo
      if (this.isNft) return this.nftImageUrl || ''
      if (this.tx?.asset) return this.getImageUrl(this.tx.asset)
      return 'bch-logo.png'
    },
    receiptAmountLabel () {
      return this.isNft ? this.$t('Nft', {}, 'NFT') : this.$t('Amount')
    },
    receiptTotalText () {
      if (!this.tx || this.isNft || this.isIncoming || !this.isBchTransaction) return ''
      const amount = Math.abs(Number(this.tx.amount) || 0)
      const fee = this.txFee || 0
      return parseAssetDenomination(this.displayDenomination, {
        id: 'bch',
        symbol: 'BCH',
        balance: amount + fee
      })
    },
    receiptMarketMovementText () {
      if (this.gainLossAmount === null || this.gainLossAmount === undefined) return ''
      if (Math.abs(this.gainLossAmount) <= 0.01) return ''
      return this.gainLossText
    },
    fiatConversionTooltip () {
      const currency = this.selectedMarketCurrency || 'USD'
      return this.$t('ConversionInfo', { currency }, `Conversion to ${currency} at the time of the transaction. Gain/loss is shown below when compared to current price.`)
    },
    isMobile () {
      return this.$q.platform.is.mobile || this.$q.platform.is.android || this.$q.platform.is.ios
    },
    isNft () {
      if (!this.tx) return false
      // Check if is_nft is directly on tx or tx.asset
      if (this.tx.is_nft === true || this.tx.is_nft === 'true') return true
      if (this.tx.asset?.is_nft === true || this.tx.asset?.is_nft === 'true') return true
      // Check if is_nft is in attributes array
      if (Array.isArray(this.tx.attributes)) {
        const nftAttribute = this.tx.attributes.find(attr => {
          if (attr.key === 'is_nft') {
            return attr.value === true || attr.value === 'true' || String(attr.value).toLowerCase() === 'true'
          }
          // Also check if key-value pair is stored as a string like "is_nft=true"
          if (typeof attr.key === 'string' && attr.key.includes('is_nft')) {
            return attr.value === true || attr.value === 'true' || String(attr.value).toLowerCase() === 'true'
          }
          return false
        })
        if (nftAttribute) return true
      }
      return false
    },
    isReceivedNft () {
      return this.isNft && this.tx && this.tx.record_type === 'incoming'
    },
    nftTokenId () {
      if (!this.isNft || !this.tx) return null
      // Extract category from token field
      // Priority: token.id (category) > token.asset_id (ct/category) > asset.id
      let tokenId = null
      
      // First try token.id (this is the category ID)
      if (this.tx.token?.id) {
        tokenId = this.tx.token.id
      }
      // Then try token.asset_id (format: "ct/category")
      else if (this.tx.token?.asset_id) {
        tokenId = this.tx.token.asset_id
      }
      // Fallback to asset.id
      else if (this.tx.asset?.id) {
        tokenId = this.tx.asset.id
      }
      
      if (!tokenId) return null
      
      // If it's in format "ct/..." or "slp/...", extract just the category part
      if (typeof tokenId === 'string' && tokenId.includes('/')) {
        const parts = tokenId.split('/')
        if (parts.length === 2 && (parts[0] === 'ct' || parts[0] === 'slp')) {
          return parts[1] // Return just the category ID
        }
      }
      
      // Otherwise return as-is (should be just the category ID)
      return tokenId
    },
    nftCommitment () {
      if (!this.isNft || !this.tx) return null
      // Try to get commitment from token field first
      let commitment = this.tx.token?.commitment
      
      // If not found, try to get from attributes
      if (!commitment && Array.isArray(this.tx.attributes)) {
        const commitmentAttr = this.tx.attributes.find(attr => attr.key === 'commitment')
        if (commitmentAttr && commitmentAttr.value) {
          commitment = commitmentAttr.value
        }
      }

      // If not found, try route query
      if (!commitment) {
        const queryCommitment = this.$route?.query?.commitment
        if (queryCommitment) {
          commitment = queryCommitment
        }
      }
      
      // Convert commitment to hex string if it's a Uint8Array or Buffer
      if (commitment) {
        if (commitment instanceof Uint8Array || (commitment.constructor && commitment.constructor.name === 'Uint8Array')) {
          return binToHex(commitment)
        }
        if (Buffer && Buffer.isBuffer(commitment)) {
          return commitment.toString('hex')
        }
        // If it's already a string, return as is
        if (typeof commitment === 'string') {
          return commitment
        }
      }
      
      return null
    },
    showAddToFavoritesButton () {
      // Hide by default until favorites are evaluated
      if (!this.favoritesEvaluated) return false
      // Don't show button for NFTs
      if (this.isNft) return false
      if (!this.isTokenTransaction || !this.tokenAssetId) return false
      // Check if token is not in favorites
      const favoriteIds = this.favorites
        .filter(fav => fav.favorite === 1 || fav.favorite === true)
        .map(fav => fav.id)
      return !favoriteIds.includes(this.tokenAssetId)
    },
    txFeeMarketValue () {
      if (!this.tx || this.tx.tx_fee === null || this.tx.tx_fee === undefined) return ''
      const bchMarketValue = this.$store.getters['market/getAssetPrice']('bch', this.selectedMarketCurrency)
      if (!bchMarketValue) return ''
      const gas = this.tx.tx_fee / (10 ** 8)
      return (Number(gas) * Number(bchMarketValue))
    },
    theme () {
      return this.$store.getters['global/theme']
    },
    badgeColor () {
      if (this.darkMode) return 'grey-8'
      const themeMap = {
        'glassmorphic-blue': 'blue-3',
        'glassmorphic-green': 'green-3',
        'glassmorphic-gold': 'amber-3',
        'glassmorphic-red': 'pink-3'
      }
      return themeMap[this.theme] || 'grey-4'
    },
    themeBackgrounds () {
      return {
        'glassmorphic-blue': {
          dark: '#273746',
          light: '#ecf3f3'
        },
        'glassmorphic-gold': {
          dark: '#3d3224',
          light: '#fff8e1'
        },
        'glassmorphic-green': {
          dark: '#263d32',
          light: '#e8f5e9'
        },
        'glassmorphic-red': {
          dark: '#462733',
          light: '#f3ecec'
        }
      }
    },
    wrapperBackgroundStyle () {
      const bgColors = this.themeBackgrounds[this.theme] || this.themeBackgrounds['glassmorphic-blue']
      return {
        backgroundColor: this.darkMode ? bgColors.dark : bgColors.light
      }
    },
    receiptWrapperBackground () {
      const bgColors = this.themeBackgrounds[this.theme] || this.themeBackgrounds['glassmorphic-blue']
      return bgColors.light
    },
    attributeDetails () {
      if (!Array.isArray(this.tx?.attributes)) return []
      return parseAttributesToGroups({ attributes: this.tx?.attributes })
    },
    metadataBadges () {
      if (!Array.isArray(this.tx?.attributes)) return []
      return this.tx.attributes.map(parseAttributeToBadge)
        .filter(badge => badge?.custom)
    },
    backNavPath () {
      // Return the appropriate back path based on where we came from
      const fromParam = this.$route?.query?.from
      if (fromParam === 'chat') {
        const roomId = this.$route?.query?.roomId
        if (roomId) {
          return {
            name: 'app-chat-conversation',
            params: { roomId },
          }
        }
        return '/apps/chat'
      }
      if (fromParam === 'transactions') {
        // Preserve the original assetID from query params if it exists
        // This ensures we return to the same filter (e.g., "all" or specific asset)
        // Check both the route query and the transaction asset to ensure we have the correct assetID
        const routeAssetID = this.$route?.query?.assetID
        const txAssetID = this.tx?.asset?.id
        const assetId = routeAssetID || txAssetID || 'bch'
        
        // Return a route object (not a string) so Vue Router handles query params correctly
        // The header-nav component will use this object directly for navigation
        return {
          path: '/transaction/list',
          query: { assetID: assetId }
        }
      }
      const fromPathNames = ['app-rewards-transaction-history', 'user-rewards', 'app-rewards-elite-history']
      if (fromPathNames.includes(fromParam)) {
        return -1
      }
      if (fromParam?.includes('apps/multisig')) { 
        return {
          path: this.$route?.query?.from,
          query: { asset: this.$route?.query?.asset }
        }
      }

      if (fromParam === 'summary') {
        return {
          name: 'transaction-summary',
          params: { txid: this.txid },
          query: { assetIds: this.$route?.query?.summaryAssetIds }
        }
      }

      const dynamicRoute = parseRouteString(fromParam)
      if (dynamicRoute) return dynamicRoute

      return '/'
    },
    canAddToAddressBook () {
      // Only show for outgoing transactions
      if (!this.tx) return false
      if (this.tx.record_type !== 'outgoing') return false
      // Check if we have recipient from query param or can extract from transaction
      const recipient = this.recipientAddress
      if (!recipient) return false
      return true
    },
    recipientAddress () {
      // First check query param (from send page)
      if (this.$route.query.recipient) {
        return this.$route.query.recipient
      }
      // Otherwise use extracted address from transaction data
      return this.extractedRecipientAddress
    },
    extractedRecipientAddress () {
      // Extract recipient from transaction outputs data if available
      if (!this.tx || this.tx.record_type !== 'outgoing') return null
      
      // Use txDetails if available (from API fetch)
      // The API returns {valid: true, details: {outputs: [...]}}
      const outputs = this.txDetails?.details?.outputs || this.txDetails?.outputs || this.tx?.outputs
      
      if (outputs && Array.isArray(outputs)) {
        // First output (index 0) is normally the main recipient
        // Filter out change outputs, then take the first one by position
        const nonChangeOutputs = outputs.filter(output =>
          !output.is_change && output.address
        )

        if (nonChangeOutputs.length >= 1) {
          return nonChangeOutputs[0].address
        }
      }
      return null
    },
    fiatAmountForReceipt () {
      if (this.displayFiatAmount === null || this.displayFiatAmount === undefined) return null
      return this.parseFiatCurrency(this.displayFiatAmount, this.selectedMarketCurrency)
    },
    formattedDateForReceipt () {
      return this.formatDate(this.tx?.tx_timestamp || this.tx?.date_created)
    },
    referenceIdForReceipt () {
      return this.transactionId ? this.hexToRef(this.transactionId.substring(0, 6)) : ''
    },
    hasFeeForReceipt () {
      return this.txFee !== null && !Number.isNaN(this.txFee) && this.txFee > 0
    }
  },
  async mounted () {

    if (this.$route.query?.walletHash && this.$route.query?.from?.includes('apps/multisig')) {
      this.walletHash = this.$route.query.walletHash
    }

    if (!this.$route.query?.from?.includes('apps/multisig')) {
      await this.initWallet()
    }

    // Ensure HTML and body have the correct background color to match our wrapper
    this.updateBackgroundColors()
    
    // Check if this is a new transaction from receive page
    // Handle both properly formatted query and malformed URLs with double ?
    const query = this.$route?.query || {}
    const isNewTransaction = query.new === 'true' || 
                             (typeof query.category === 'string' && query.category.includes('?new=true')) ||
                             (window.location.search && window.location.search.includes('new=true'))

    // Only preload audio for new transactions.
    // iOS audio preload can interrupt other apps' background audio.
    // Don't block on audio errors - confetti should still work.
    if (isNewTransaction) {
      this.preloadAudio()
        .then(() => {
          this.audioPreloaded = true
        })
        .catch(() => {
          this.audioPreloaded = false
        })
    }
    
    // Extract category parameter from query string
    let categoryParam = query.category || ''
    // Handle malformed URLs where category might include ?new=true
    if (typeof categoryParam === 'string' && categoryParam.includes('?new=true')) {
      categoryParam = categoryParam.split('?')[0]
    }
    
    const preloaded = (window && window.history && window.history.state && window.history.state.tx) || null
    if (preloaded) {
      // Verify preloaded transaction matches the route param txid
      const routeTxid = this.$route?.params?.txid
      const preloadedTxid = preloaded.txid || preloaded.tx_hash || preloaded.hash
      if (routeTxid && preloadedTxid && String(preloadedTxid) !== String(routeTxid)) {
        await this.fetchAndShow()
        return
      }

      // Check if preloaded is already corrupted (has numeric string keys like "0", "1", etc.)
      const preloadedKeys = Object.keys(preloaded)
      if (preloadedKeys.length > 0 && preloadedKeys.every(k => /^\d+$/.test(k))) {
        // Don't use corrupted data, fetch from API instead
        await this.fetchAndShow()
        return
      }
      
      // Create a mutable copy since router state objects are readonly
      let mutableTx = this.createMutableCopy(preloaded)
      
      // Check if copy is corrupted
      const mutableKeys = Object.keys(mutableTx)
      if (mutableKeys.length > 0 && mutableKeys.every(k => /^\d+$/.test(k))) {
        // Fetch from API instead of using corrupted copy
        await this.fetchAndShow(0)
        return
      }
      
      // Ensure the transaction object itself is not frozen
      if (Object.isFrozen(mutableTx)) {
        mutableTx = { ...mutableTx }
      }
      // Pass category parameter to ensure correct asset is attached
      await this.attachAssetIfMissing(mutableTx, categoryParam)
      this.tx = mutableTx
      this.$nextTick(() => {
        this.loadMemo()
        this.loadFavorites()
        this.fetchTokenPrice()
        this.fetchWalletHistoryCount()
        // Launch confetti if this is a new transaction
        // Wait for DOM to be fully rendered before triggering
        if (isNewTransaction) {
          this.waitForRenderAndLaunchConfetti()
        }
      })
      // Fetch complete transaction data from API in background
      // to populate fields missing from the preloaded object (e.g. tx_fee)
      this.startBackgroundFetch()
      return
    }

    await this.fetchAndShow()
    
    // Note: Confetti is launched inside fetchAndShow after transaction loads successfully
    // Don't launch it here to avoid launching before transaction data is available
    
    // Also fetch transaction details for address book feature if tx is already loaded
    if (this.tx && this.tx.record_type === 'outgoing' && !this.$route.query.recipient) {
      this.fetchTransactionDetails()
    }
  },
  beforeUnmount () {
    // Reset background colors
    const htmlEl = document.documentElement
    const bodyEl = document.body
    if (htmlEl) {
      htmlEl.style.backgroundColor = ''
    }
    if (bodyEl) {
      bodyEl.style.backgroundColor = ''
    }
    
    // Stop background fetch
    this.backgroundFetchActive = false
    
    // Unload sound (only if we preloaded/used it)
    if (this.audioPreloaded) {
      NativeAudio.unload({
        assetId: 'send-success'
      })
    }
  },
  watch: {
    theme () {
      this.updateBackgroundColors()
    },
    darkMode () {
      this.updateBackgroundColors()
    },
    recipientAddress: {
      handler (addr) {
        if (addr) this.fetchMerchantData()
      },
      immediate: true
    },
    'tx.asset.id' () {
      // Fetch token price when asset changes
      this.fetchTokenPrice()
    },
    'tx.encrypted_memo' () {
      // Reload memo when encrypted_memo changes (including when it becomes null/empty)
      // loadMemo() handles null/empty memos correctly by clearing the displayed memo
      this.$nextTick(() => {
        this.loadMemo()
      })
    },
    tx (newTx, oldTx) {
      // Reload memo when transaction object is first set or txid changes
      if (newTx && newTx.txid && (!oldTx || oldTx.txid !== newTx.txid)) {
        this.$nextTick(() => {
          this.loadMemo()
          this.fetchWalletHistoryCount()
        })
      }
      // Fetch NFT metadata when transaction changes and it's an NFT
      if (newTx) {
        this.$nextTick(() => {
          // Reset NFT image and name when transaction changes
          this.nftImageUrl = null
          this.nftName = null
          this.nftImageError = false
          // Fetch metadata if it's an NFT
          if (this.isNft) {
            this.fetchNftMetadata()
          }
          // Fetch transaction details to get outputs for address book feature
          if (newTx.record_type === 'outgoing' && !this.$route.query.recipient) {
            this.fetchTransactionDetails()
          }
        })
      }
    }
  },
  methods: {
    async fetchMerchantData () {
      const addr = this.recipientAddress
      if (!addr) return
      const data = await lookupMerchantByAddress(addr, this.$store.getters['global/isChipnet'])
      this.merchantData = data
    },
    async ensureAssetSettingsAuth () {
      // `fetchFavorites()` works without auth, but `saveFavorites()` / `saveCustomList()` require it.
      // Asset list page calls `assetSettings.authToken()` before saving; do the same here.
      try {
        const token = await assetSettings.getAuthToken()
        if (token) return true
        await assetSettings.authToken()
        const tokenAfter = await assetSettings.getAuthToken()
        return !!tokenAfter
      } catch (e) {
        console.warn('[TransactionDetail] Failed to initialize asset settings auth token:', e)
        return false
      }
    },
    getDarkModeClass,
    parseFiatCurrency,
    formatTxFeeInFiat (value) {
      if (value === null || value === undefined || Number.isNaN(Number(value))) return ''
      const num = Number(value)
      const code = String(this.selectedMarketCurrency || '').toUpperCase()
      if (num < 0.001) return `< 0.001 ${code}`
      if (num < 0.01) return `${formatWithLocale(num, { min: 0, max: 3 })} ${code}`
      return this.parseFiatCurrency(num, code)
    },
    getAssetDenomination,
    parseAssetDenomination,
    createMutableCopy (obj) {
      // Create a deep mutable copy of an object
      // This is needed because objects from router state or API responses may be readonly/frozen
      if (!obj) return obj
      
      // Check if object is already corrupted (has numeric string keys like "0", "1", etc.)
      const keys = Object.keys(obj)
      if (keys.length > 0 && keys.every(k => /^\d+$/.test(k))) {
        // Object appears corrupted, return original to let caller handle it
        return obj
      }
      
      // Use structuredClone if available (better for complex objects)
      if (typeof structuredClone !== 'undefined') {
        try {
          return structuredClone(obj)
        } catch (error) {
          // structuredClone might fail for some objects, fall back to JSON
        }
      }
      
      // Fallback to JSON serialization
      try {
        const jsonString = JSON.stringify(obj)
        if (!jsonString || jsonString === '{}' || jsonString === 'null') {
          return { ...obj }
        }
        const copied = JSON.parse(jsonString)
        // Ensure the object is not frozen
        if (Object.isFrozen(copied)) {
          return { ...copied }
        }
        return copied
      } catch (error) {
        // Final fallback: shallow copy with unfreeze attempt
        const shallow = { ...obj }
        // Try to unfreeze nested objects
        for (const key in shallow) {
          if (shallow[key] && typeof shallow[key] === 'object' && !Array.isArray(shallow[key]) && Object.isFrozen(shallow[key])) {
            shallow[key] = { ...shallow[key] }
          }
        }
        return shallow
      }
    },
    updateBackgroundColors () {
      this.$nextTick(() => {
        const backgroundColor = this.wrapperBackgroundStyle.backgroundColor
        const htmlEl = document.documentElement
        const bodyEl = document.body
        if (htmlEl) {
          htmlEl.style.backgroundColor = backgroundColor
        }
        if (bodyEl) {
          bodyEl.style.backgroundColor = backgroundColor
        }
      })
    },
    hexToRef (hex6) {
      return hexToRefUtil(hex6)
    },
    async fetchWalletHistoryCount() {
      /**
       * Checks from backend if the current txid has more than one wallet histories,
       * this is an indicator to show a button that redirects to transaction summary
       */
      const effectiveWalletHash = this.walletHash || this.$store.getters['global/getWallet']('bch')?.walletHash
      const effectiveTxid = this.txid || this.$route?.params?.txid
      if (!effectiveWalletHash || !effectiveTxid) {
        this.walletHistoryCount = -1;
        return;
      }

      const baseUrl = getWatchtowerApiUrl(this.$store.getters['global/isChipnet']);
      const url = `${baseUrl}/history/wallet/${encodeURIComponent(effectiveWalletHash)}/`
      const params = { txids: effectiveTxid, all: true, page_size: 1 };
      const { data } = await axios.get(url, { params });
      this.walletHistoryCount = data.num_pages;
    },
    async goToTransactionSummary () {
      const txid = this.txid || this.$route?.params?.txid
      if (!txid) return


      let backNavQueryData;
      try {
        backNavQueryData = btoa(JSON.stringify(this.$route.query));
      } catch (error) {
        console.error(error);
      }

      this.$router.push({
        name: 'transaction-summary',
        params: { txid },
        query: { from: 'detail', backNavQueryData },
      })
    },
    async fetchAndShow (retryAttempt = 0) {
      this.isLoading = true
      this.loadError = ''
      
      try {
        const effectiveWalletHash = this.walletHash || this.$store.getters['global/getWallet']('bch')?.walletHash
        // Get txid from prop first, then fallback to route params (for redirects from receive page)
        const effectiveTxid = this.txid || this.$route?.params?.txid
        
        if (!effectiveWalletHash || !effectiveTxid) {
          console.error('[TransactionDetail] Missing walletHash or txid:', { effectiveWalletHash, effectiveTxid, propTxid: this.txid, routeParams: this.$route?.params })
          this.isLoading = false
          this.loadError = this.$t('TransactionNotFound', {}, 'Transaction not found')
          return
        }
        
        // Check for websocket data as fallback
        const wsData = (window && window.history && window.history.state && window.history.state.tx) || null
        const isFromWebsocket = window?.history?.state?.fromWebsocket || false
        
        const baseUrl = getWatchtowerApiUrl(this.$store.getters['global/isChipnet'])
        // Prefer explicit query param; fallback to preloaded tx.asset.id (ct/{cat} | slp/{cat})
        let categoryParam = this.$route?.query?.category || ''
        // Handle malformed URLs where category might include ?new=true
        if (typeof categoryParam === 'string' && categoryParam.includes('?new=true')) {
          categoryParam = categoryParam.split('?')[0]
        }
        if (!categoryParam) {
          const preloaded = (window && window.history && window.history.state && window.history.state.tx) || null
          const assetId = String(preloaded?.asset?.id || '')
          const parts = assetId.split('/')
          if (parts.length === 2 && (parts[0] === 'ct' || parts[0] === 'slp')) {
            categoryParam = parts[1]
          }
        }
        const categoryPath = categoryParam ? `/${categoryParam}` : ''
        const url = `${baseUrl}/history/wallet/${encodeURIComponent(effectiveWalletHash)}${categoryPath}/`
        const { data } = await axios.get(url, { params: { txids: effectiveTxid } })
        const tx = Array.isArray(data?.history) ? data.history[0] : (Array.isArray(data) ? data[0] : data)

        if (tx) {
          // Prefer preloaded asset metadata (logo, symbol) if available
          const preloaded = (window && window.history && window.history.state && window.history.state.tx) || null
          // Create a mutable copy since objects from API or router state may be readonly
          let mutableTx = this.createMutableCopy(tx)
          // Ensure the transaction object itself is not frozen
          if (Object.isFrozen(mutableTx)) {
            mutableTx = { ...mutableTx }
          }
          if (preloaded?.asset) {
            // Create a mutable copy of the asset as well
            let assetCopy = this.createMutableCopy(preloaded.asset)
            if (Object.isFrozen(assetCopy)) {
              assetCopy = { ...assetCopy }
            }
            mutableTx.asset = assetCopy
          }
          await this.attachAssetIfMissing(mutableTx, categoryParam)
          this.tx = mutableTx
          this.isLoading = false
          this.retryCount = 0
          
          // Check if this is a new transaction and launch confetti/sound
          const query = this.$route?.query || {}
          const isNewTransaction = query.new === 'true' || 
                                   (typeof query.category === 'string' && query.category.includes('?new=true')) ||
                                   (window.location.search && window.location.search.includes('new=true'))
          
          this.$nextTick(() => {
            // Ensure tx is set before loading memo
            if (this.tx && this.tx.txid) {
              this.loadMemo()
            }
            this.loadFavorites()
            this.fetchTokenPrice()
            this.fetchWalletHistoryCount();
            // Launch confetti if this is a new transaction
            // Wait for DOM to be fully rendered before triggering
            if (isNewTransaction) {
              this.waitForRenderAndLaunchConfetti()
            }
          })
        } else {
          // Transaction not found, retry with exponential backoff
          // After 2 retries, if we have websocket data, use it as fallback
          if (retryAttempt >= 2 && wsData && isFromWebsocket) {
            const mutableTx = this.createMutableCopy(wsData)
            await this.attachAssetIfMissing(mutableTx, categoryParam)
            this.tx = mutableTx
            this.isLoading = false
            this.retryCount = 0
            this.usingWebsocketData = true // Mark that we're using websocket data
            
            // Start background fetch to get real API data
            this.startBackgroundFetch()
            
            // Check if this is a new transaction and launch confetti/sound
            const query = this.$route?.query || {}
            const isNewTransaction = query.new === 'true' || 
                                     (typeof query.category === 'string' && query.category.includes('?new=true')) ||
                                     (window.location.search && window.location.search.includes('new=true'))
            
            this.$nextTick(() => {
              this.loadMemo()
              this.loadFavorites()
              this.fetchTokenPrice()
              this.fetchWalletHistoryCount()
              if (isNewTransaction) {
                this.waitForRenderAndLaunchConfetti()
              }
            })
            return
          }
          
          if (retryAttempt < this.maxRetries) {
            const delay = Math.min(1000 * Math.pow(2, retryAttempt), 30000) // Cap at 30 seconds
            this.retryCount = retryAttempt + 1
            setTimeout(() => {
              this.fetchAndShow(retryAttempt + 1)
            }, delay)
          } else {
            // All retries exhausted
            // If we have websocket data, use it as final fallback
            if (wsData && isFromWebsocket) {
              const mutableTx = this.createMutableCopy(wsData)
              await this.attachAssetIfMissing(mutableTx, categoryParam)
              this.tx = mutableTx
              this.isLoading = false
              this.retryCount = 0
              this.usingWebsocketData = true // Mark that we're using websocket data
              
              // Start background fetch to get real API data
              this.startBackgroundFetch()
              
              const query = this.$route?.query || {}
              const isNewTransaction = query.new === 'true' || 
                                       (typeof query.category === 'string' && query.category.includes('?new=true')) ||
                                       (window.location.search && window.location.search.includes('new=true'))
              
              this.$nextTick(() => {
                this.loadMemo()
                this.fetchWalletHistoryCount()
                if (isNewTransaction) {
                  this.waitForRenderAndLaunchConfetti()
                }
              })
              return
            }
            
            this.isLoading = false
            this.loadError = this.$t('TransactionNotFound', {}, 'Transaction not found')
          }
        }
      } catch (err) {
        // Retry on error with exponential backoff
        // Check for websocket fallback after 2 retries
        const wsData = (window && window.history && window.history.state && window.history.state.tx) || null
        const isFromWebsocket = window?.history?.state?.fromWebsocket || false
        
        if (retryAttempt >= 2 && wsData && isFromWebsocket) {
          const categoryParam = this.$route?.query?.category || ''
          const mutableTx = this.createMutableCopy(wsData)
          await this.attachAssetIfMissing(mutableTx, categoryParam)
          this.tx = mutableTx
          this.isLoading = false
          this.retryCount = 0
          this.usingWebsocketData = true // Mark that we're using websocket data
          
          // Start background fetch to get real API data
          this.startBackgroundFetch()
          
          const query = this.$route?.query || {}
          const isNewTransaction = query.new === 'true' || 
                                   (typeof query.category === 'string' && query.category.includes('?new=true')) ||
                                   (window.location.search && window.location.search.includes('new=true'))
          
          this.$nextTick(() => {
            this.loadMemo()
            this.loadFavorites()
            this.fetchTokenPrice()
            this.fetchWalletHistoryCount()
            if (isNewTransaction) {
              this.waitForRenderAndLaunchConfetti()
            }
          })
          return
        }
        
        if (retryAttempt < this.maxRetries) {
          const delay = Math.min(1000 * Math.pow(2, retryAttempt), 30000) // Cap at 30 seconds
          this.retryCount = retryAttempt + 1
          setTimeout(() => {
            this.fetchAndShow(retryAttempt + 1)
          }, delay)
        } else {
          // All retries exhausted
          // If we have websocket data, use it as final fallback
          const wsData = (window && window.history && window.history.state && window.history.state.tx) || null
          const isFromWebsocket = window?.history?.state?.fromWebsocket || false
          
          if (wsData && isFromWebsocket) {
            const categoryParam = this.$route?.query?.category || ''
            const mutableTx = this.createMutableCopy(wsData)
            await this.attachAssetIfMissing(mutableTx, categoryParam)
            this.tx = mutableTx
            this.isLoading = false
            this.retryCount = 0
            this.usingWebsocketData = true // Mark that we're using websocket data
            
            // Start background fetch to get real API data
            this.startBackgroundFetch()
            
            const query = this.$route?.query || {}
            const isNewTransaction = query.new === 'true' || 
                                     (typeof query.category === 'string' && query.category.includes('?new=true')) ||
                                     (window.location.search && window.location.search.includes('new=true'))
            
            this.$nextTick(() => {
              this.loadMemo()
              this.fetchWalletHistoryCount()
              if (isNewTransaction) {
                this.waitForRenderAndLaunchConfetti()
              }
            })
            return
          }
          
          this.isLoading = false
          this.loadError = this.$t('FailedToLoadTransaction', {}, 'Failed to load transaction')
        }
      }
    },
    retryFetch () {
      this.retryCount = 0
      this.fetchAndShow(0)
    },
    /**
     * Start background fetch to get real API data when using websocket fallback
     * This continues fetching with exponential backoff until transaction is found
     */
    async startBackgroundFetch (retryAttempt = 0) {
      if (this.backgroundFetchActive) {
        return
      }
      
      this.backgroundFetchActive = true
      const maxBackgroundRetries = 10 // More retries for background fetch
      
      const fetchInBackground = async (attempt = 0) => {
        // Check if component is still mounted and background fetch should continue
        if (!this.backgroundFetchActive) {
          return
        }
        
        try {
          const effectiveWalletHash = this.walletHash || this.$store.getters['global/getWallet']('bch')?.walletHash
          const effectiveTxid = this.txid || this.$route?.params?.txid
          
          if (!effectiveWalletHash || !effectiveTxid) {
            this.backgroundFetchActive = false
            return
          }
          
          const baseUrl = getWatchtowerApiUrl(this.$store.getters['global/isChipnet'])
          let categoryParam = this.$route?.query?.category || ''
          // Handle malformed URLs where category might include ?new=true
          if (typeof categoryParam === 'string' && categoryParam.includes('?new=true')) {
            categoryParam = categoryParam.split('?')[0]
          }
          if (!categoryParam && this.tx?.asset?.id) {
            const assetId = String(this.tx.asset.id)
            const parts = assetId.split('/')
            if (parts.length === 2 && (parts[0] === 'ct' || parts[0] === 'slp')) {
              categoryParam = parts[1]
            }
          }
          const categoryPath = categoryParam ? `/${categoryParam}` : ''
          const url = `${baseUrl}/history/wallet/${encodeURIComponent(effectiveWalletHash)}${categoryPath}/`
          
          const { data } = await axios.get(url, { params: { txids: effectiveTxid } })
          const tx = Array.isArray(data?.history) ? data.history[0] : (Array.isArray(data) ? data[0] : data)
          
          if (tx) {
            // Transaction found! Update with real API data
            let mutableTx = this.createMutableCopy(tx)
            if (Object.isFrozen(mutableTx)) {
              mutableTx = { ...mutableTx }
            }
            
            // Preserve asset if we have it
            if (this.tx?.asset) {
              mutableTx.asset = this.tx.asset
            }
            
            await this.attachAssetIfMissing(mutableTx, categoryParam)
            this.tx = mutableTx
            this.usingWebsocketData = false // Enable memo button now
            this.backgroundFetchActive = false
            
            // Reload memo with real transaction data
            this.$nextTick(() => {
              this.loadMemo()
              this.loadFavorites()
              this.fetchTokenPrice()
              this.fetchWalletHistoryCount()
            })
          } else {
            // Not found yet, retry with exponential backoff
            if (attempt < maxBackgroundRetries) {
              const delay = Math.min(1000 * Math.pow(2, attempt), 30000) // Cap at 30 seconds
              setTimeout(() => {
                fetchInBackground(attempt + 1)
              }, delay)
            } else {
              this.backgroundFetchActive = false
            }
          }
        } catch (err) {
          console.error('[TransactionDetail] Background fetch error:', err)
          // Retry on error
          if (attempt < maxBackgroundRetries) {
            const delay = Math.min(1000 * Math.pow(2, attempt), 30000)
            setTimeout(() => {
              fetchInBackground(attempt + 1)
            }, delay)
          } else {
            this.backgroundFetchActive = false
          }
        }
      }
      
      // Start with a small delay to not interfere with initial render
      setTimeout(() => {
        fetchInBackground(0)
      }, 1000)
    },
    async loadMemo () {
      try {
        const txid = this.transactionId
        if (!txid) return

        // Use memo service to load and decrypt memo
        const result = await memoService.loadMemo(txid, this.tx?.encrypted_memo)

        if (result.success) {
          if (result.memo) {
            // Memo successfully decrypted
            this.transactionMemo = result.memo
            this.memoInput = result.memo
            this.hasMemo = true
            this.editingMemo = false
          } else {
            // No memo found (not an error)
            this.hasMemo = false
            this.editingMemo = false
          }
        } else {
          // Error loading/decrypting memo
          console.error('[TransactionDetail] loadMemo error:', result.error)
          this.networkError = true
          this.hasMemo = false
          this.editingMemo = false
        }
      } catch (error) {
        console.error('[TransactionDetail] loadMemo: Unexpected error:', error)
        this.networkError = true
        this.hasMemo = false
        this.editingMemo = false
      }
    },
    openMemo () {
      this.editingMemo = true
      this.$nextTick(() => {
        if (this.$refs.memoInputRef) this.$refs.memoInputRef.focus()
      })
    },
    cancelEditMemo () {
      this.memoInput = this.transactionMemo
      this.editingMemo = false
      // Collapse Quick Actions after canceling memo edit
      this.showQuickActions = false
    },
    async saveMemo () {
      try {
        const txid = this.transactionId
        if (!txid) return

        const trimmedMemo = String(this.memoInput || '').trim()
        if (!trimmedMemo) return

        // Use memo service to save memo
        const result = await memoService.saveMemo(txid, trimmedMemo, this.hasMemo)

        if (result.success) {
          this.transactionMemo = trimmedMemo
          this.memoInput = trimmedMemo
          this.hasMemo = true
          this.editingMemo = false
          // Collapse Quick Actions after successful memo creation
          this.showQuickActions = false
          
          this.$q.notify({
            message: this.$t('MemoSaved', {}, 'Memo saved'),
            color: 'positive',
            icon: 'check_circle',
            position: 'top',
            timeout: 2000
          })
        } else {
          this.networkError = true
          this.$q.notify({
            message: this.$t('ErrorSavingMemo', {}, 'Error saving memo'),
            color: 'negative',
            icon: 'error',
            position: 'top',
            timeout: 2000
          })
        }
      } catch (error) {
        console.error('[TransactionDetail] saveMemo: Unexpected error:', error)
        this.networkError = true
        this.$q.notify({
          message: this.$t('ErrorSavingMemo', {}, 'Error saving memo'),
          color: 'negative',
          icon: 'error',
          position: 'top',
          timeout: 2000
        })
      }
    },
    async confirmDelete () {
      // Show confirmation dialog before deleting
      this.$q.dialog({
        title: this.$t('DeleteMemo', {}, 'Delete Memo'),
        message: this.$t('ConfirmDeleteMemo', {}, 'Are you sure you want to delete this memo? This action cannot be undone.'),
        ok: {
          push: true,
          color: 'negative',
          label: this.$t('Delete', {}, 'Delete')
        },
        cancel: {
          push: true,
          color: 'grey',
          label: this.$t('Cancel', {}, 'Cancel')
        },
        persistent: true,
        class: `br-15 pt-card text-bow ${this.getDarkModeClass(this.darkMode)}`
      }).onOk(async () => {
        // User confirmed deletion
        try {
          const txid = this.transactionId
          if (!txid) return

          const result = await memoService.deleteMemo(txid)

          if (result.success) {
            this.hasMemo = false
            this.transactionMemo = ''
            this.memoInput = ''
            this.editingMemo = false
            // Collapse Quick Actions after successful memo deletion
            this.showQuickActions = false
            
            this.$q.notify({
              message: this.$t('MemoDeleted', {}, 'Memo deleted'),
              color: 'positive',
              icon: 'check_circle',
              position: 'top',
              timeout: 2000
            })
          } else {
            this.networkError = true
            this.$q.notify({
              message: this.$t('ErrorDeletingMemo', {}, 'Error deleting memo'),
              color: 'negative',
              icon: 'error',
              position: 'top',
              timeout: 2000
            })
          }
        } catch (error) {
          console.error('[TransactionDetail] confirmDelete: Unexpected error:', error)
          this.networkError = true
          this.$q.notify({
            message: this.$t('ErrorDeletingMemo', {}, 'Error deleting memo'),
            color: 'negative',
            icon: 'error',
            position: 'top',
            timeout: 2000
          })
        }
      })
    },
    async initWallet () {
      // Load BCH wallet (consistent with transactions page)
      const wallet = await cachedLoadWallet('BCH', this.$store.getters['global/getWalletIndex'])
      this.wallet = wallet
    },
    async loadFavorites () {
      try {
        // Best-effort: ensure auth is ready so follow-up actions (save favorites) won't fail.
        // (Fetching favorites itself is unauthenticated.)
        await this.ensureAssetSettingsAuth()
        const favorites = await assetSettings.fetchFavorites()
        if (favorites && Array.isArray(favorites)) {
          this.favorites = favorites
        } else {
          this.favorites = []
        }
        // Mark favorites as evaluated after successful load
        this.favoritesEvaluated = true
      } catch (error) {
        console.error('Error loading favorites:', error)
        this.favorites = []
        // Still mark as evaluated even on error to prevent infinite waiting
        this.favoritesEvaluated = true
      }
    },
    async fetchTokenPrice () {
      // Only fetch price for tokens (not BCH)
      if (!this.tx || !this.tx.asset || !this.tx.asset.id) return
      
      const assetId = String(this.tx.asset.id)
      // Skip if it's BCH or if price already exists in store
      if (assetId === 'bch' || assetId === '') return
      
      // Check if price already exists
      const code = this.selectedMarketCurrency
      if (!code) return
      
      const existingPrice = this.$store.getters['market/getAssetPrice'](assetId, code)
      if (existingPrice && existingPrice !== 0) {
        // Price already exists, no need to fetch
        return
      }
      
      // Fetch price for this token
      try {
        await this.$store.dispatch('market/updateAssetPrices', {
          assetId: assetId,
          clearExisting: false
        })
      } catch (error) {
        // Price might not be available for this token
      }
    },
    async fetchNftMetadata () {
      if (!this.isNft) return
      if (this.fetchingNftMetadata || this.nftImageUrl) return

      this.fetchingNftMetadata = true
      try {
        const category = this.nftTokenId
        if (!category) {
          this.fetchingNftMetadata = false
          return
        }

        const commitment = this.nftCommitment
        let url = `tokens/${category}/`
        if (commitment) {
          url = `tokens/${category}/${commitment}/`
        }

        const response = await getBcmrBackend().get(url)
        const metadata = response?.data

        if (commitment && metadata?.type_metadata?.uris) {
          const typeUris = metadata.type_metadata.uris
          const imageUrl = typeUris.icon || typeUris.image || typeUris.asset
          if (imageUrl) {
            this.nftImageUrl = this.appendIpfsGatewayToken(convertIpfsUrl(imageUrl))
          }
          if (metadata.type_metadata.name) {
            this.nftName = metadata.type_metadata.name
          }
        } else if (metadata?.uris?.icon) {
          this.nftImageUrl = this.appendIpfsGatewayToken(convertIpfsUrl(metadata.uris.icon))
        } else if (metadata?.token?.uris?.icon) {
          this.nftImageUrl = this.appendIpfsGatewayToken(convertIpfsUrl(metadata.token.uris.icon))
        }
        if (!this.nftName) {
          this.nftName = metadata?.type_metadata?.name || metadata?.name || metadata?.token?.name || null
        }
      } catch (error) {
        console.error('[TransactionDetail] Error fetching NFT metadata:', error)
      } finally {
        this.fetchingNftMetadata = false
      }
    },
    async fetchTransactionDetails () {
      // Fetch raw transaction data to get outputs
      if (!this.tx || this.tx.record_type !== 'outgoing') return
      if (this.loadingTxDetails || this.txDetails) return
      if (this.$route.query.recipient) return // Already have recipient from query

      const txid = this.transactionId
      if (!txid) return

      this.loadingTxDetails = true
      try {
        // Fetch transaction details from watchtower
        const baseUrl = getWatchtowerApiUrl(this.$store.getters['global/isChipnet'])
        const url = `${baseUrl}/transactions/${txid}/`
        
        const { data } = await axios.get(url)
        
        if (data) {
          this.txDetails = data
          // The API returns {valid: true, details: {outputs: [...], inputs: [...]}}
          const details = data.details || data
          // Merge outputs into tx object for computed property
          if (details.outputs && !this.tx.outputs) {
            this.tx = { ...this.tx, outputs: details.outputs }
          }
        }
      } catch (error) {
        console.error('[TransactionDetail] Error fetching transaction details:', error)
      } finally {
        this.loadingTxDetails = false
      }
    },
    viewInCollectibles () {
      // Navigate to collectibles page with category parameter if available
      const category = this.nftTokenId
      const query = category ? { category } : {}
      this.$router.push({
        name: 'app-collectibles',
        query
      })
    },
    async addTokenToFavorites () {
      if (this.addingToFavorites) return
      if (!this.tokenAssetId || !this.tx || !this.tx.asset) return

      this.addingToFavorites = true
      try {
        // Fetch current favorites to check count
        let currentFavorites = await assetSettings.fetchFavorites()
        if (!Array.isArray(currentFavorites)) {
          currentFavorites = []
        }

        // Count current favorites (where favorite === 1)
        const currentFavoriteCount = currentFavorites.filter(fav => fav.favorite === 1 || fav.favorite === true).length

        // Check if this token is already a favorite
        const isAlreadyFavorite = currentFavorites.some(fav => fav.id === this.tokenAssetId && (fav.favorite === 1 || fav.favorite === true))

        // If not already a favorite, check limit
        if (!isAlreadyFavorite) {
          const limit = this.$store.getters['subscription/getLimit']('favoriteTokens')
          if (currentFavoriteCount >= limit) {
            await showLimitDialogWithDeps(
              { $q: this.$q, $store: this.$store },
              'favoriteTokens',
              { darkMode: this.darkMode, forceRefresh: true }
            )
            return
          }
        }

        const hasAuth = await this.ensureAssetSettingsAuth()
        if (!hasAuth) {
          throw new Error('Asset settings auth token missing')
        }
        const selectedNetwork = 'BCH'
        
        // Fetch custom list (same as asset list page)
        let customList = await assetSettings.fetchCustomList()
        
        // Get all assets from store for BCH network
        const allAssets = this.$store.getters['assets/getAssets']
        
        // Filter out BCH from the list
        const assets = allAssets.filter(asset => asset && asset.id !== 'bch')
        
        // Initialize custom list if needed (same as asset list page)
        if (!customList || 'error' in customList || Object.keys(customList).length === 0) {
          const assetIDs = assets.map((asset) => asset.id)
          await assetSettings.initializeCustomList(assetIDs)
          customList = await assetSettings.fetchCustomList()
        }
        
        // Get asset IDs from custom list for the current network
        let assetIds = customList[selectedNetwork] || []
        
        // Ensure the token is in the custom list (add to beginning if not present)
        if (!assetIds.includes(this.tokenAssetId)) {
          assetIds.unshift(this.tokenAssetId)
          customList[selectedNetwork] = assetIds
          const savedCustom = await assetSettings.saveCustomList(customList)
          if (savedCustom && typeof savedCustom === 'object' && (savedCustom.detail || savedCustom.error)) {
            throw new Error(savedCustom.detail || savedCustom.error)
          }
        }
        
        // Create a map of existing favorites for quick lookup
        const favoritesMap = new Map()
        currentFavorites.forEach(fav => {
          favoritesMap.set(fav.id, { favorite: fav.favorite, favorite_order: fav.favorite_order || null })
        })
        
        // Update or add the token to favorites (preserving all existing favorites and favorite_order)
        if (favoritesMap.has(this.tokenAssetId)) {
          // Update existing favorite status, preserve favorite_order if it exists
          const index = currentFavorites.findIndex(fav => fav.id === this.tokenAssetId)
          if (index !== -1) {
            const existingOrder = currentFavorites[index].favorite_order
            currentFavorites[index].favorite = 1
            // If favorite_order doesn't exist, assign it position 1 and shift others
            if (existingOrder === null || existingOrder === undefined) {
              // Get all existing favorites with order
              const existingFavorites = currentFavorites.filter(fav => (fav.favorite === 1 || fav.favorite === true) && fav.id !== this.tokenAssetId && fav.favorite_order !== null && fav.favorite_order !== undefined)
              const maxOrder = existingFavorites.length > 0 
                ? Math.max(...existingFavorites.map(f => f.favorite_order))
                : 0
              currentFavorites[index].favorite_order = maxOrder + 1
            }
          }
        } else {
          // Add new favorite at position 1, increment all existing favorites' favorite_order by 1
          // First, increment all existing favorites' favorite_order
          currentFavorites.forEach(fav => {
            if ((fav.favorite === 1 || fav.favorite === true) && fav.favorite_order !== null && fav.favorite_order !== undefined) {
              fav.favorite_order = fav.favorite_order + 1
            }
          })
          // Add new favorite with favorite_order: 1
          currentFavorites.unshift({ id: this.tokenAssetId, favorite: 1, favorite_order: 1 })
        }
        
        // Ensure all non-favorites have favorite_order: null
        currentFavorites.forEach(fav => {
          if (fav.favorite === 0 || fav.favorite === null || fav.favorite === undefined) {
            fav.favorite_order = null
          }
        })
        
        // Save the full favorites list (preserving favorites from all networks and favorite_order)
        const saved = await assetSettings.saveFavorites(currentFavorites)
        if (saved && typeof saved === 'object' && (saved.detail || saved.error)) {
          // asset-settings returns error payloads instead of throwing; normalize to exception
          throw new Error(saved.detail || saved.error)
        }
        
        // Update local favorites array immediately so button disappears right away
        this.favorites = currentFavorites
        
        // Reload favorites from server to ensure consistency
        await this.loadFavorites()
        
        this.$q.notify({
          message: this.$t('TokenAddedToFavorites', {}, 'Token added to favorites'),
          color: 'positive',
          icon: 'star',
          position: 'top',
          timeout: 2000
        })
      } catch (error) {
        console.error('Error adding token to favorites:', error)
        this.$q.notify({
          message: this.$t('ErrorAddingToFavorites', {}, 'Error adding token to favorites'),
          color: 'negative',
          icon: 'error',
          position: 'top',
          timeout: 2000
        })
      } finally {
        this.addingToFavorites = false
      }
    },
    async attachAssetIfMissing (tx, categoryParam) {
      if (!tx) return
      
      // If category parameter is provided, check if current asset matches it
      if (categoryParam) {
        const currentAssetId = String(tx.asset?.id || '')
        const expectedAssetId = `ct/${categoryParam}`
        const expectedSlpAssetId = `slp/${categoryParam}`
        
        // If current asset already matches, no need to change
        if (currentAssetId === expectedAssetId || currentAssetId === expectedSlpAssetId) {
          return
        }
        
        // Current asset doesn't match the category, try to find the correct asset
        try {
          const assets = this.$store.getters['assets/getAssets'] || []
          const match = assets.find(a => {
            const assetId = String(a?.id || '')
            return assetId.endsWith(`/${categoryParam}`) && 
                   (assetId.startsWith('ct/') || assetId.startsWith('slp/'))
          })
          if (match) {
            // Create a mutable copy of the asset to avoid readonly issues
            let assetCopy = this.createMutableCopy(match)
            // Ensure the asset object itself is not frozen
            if (Object.isFrozen(assetCopy)) {
              assetCopy = { ...assetCopy }
            }
            tx.asset = assetCopy
            return
          }
        } catch {}
        
        // Asset not found in store, but category is provided - try to fetch metadata
        // Default to ct (CashToken) as it's more common
        const assetId = `ct/${categoryParam}`
        let basicAsset = {
          id: assetId,
          symbol: categoryParam.substring(0, 8).toUpperCase(), // Use first 8 chars as symbol
          name: `Token ${categoryParam.substring(0, 8)}`,
          logo: '',
          decimals: 0,
          balance: 0
        }
        
        // Try to fetch asset metadata from BCMR
        try {
          const metadata = await this.$store.dispatch('assets/getAssetMetadata', assetId)
          if (metadata) {
            basicAsset = {
              id: assetId,
              symbol: metadata.symbol || basicAsset.symbol,
              name: metadata.name || basicAsset.name,
              logo: metadata.logo || '',
              decimals: metadata.decimals || 0,
              balance: 0
            }
          }
        } catch (error) {
          // Asset metadata fetch failed, continue without it
        }
        
        tx.asset = basicAsset
        return
      }
      
      // If no asset exists, try to resolve from category
      if (!tx.asset || !tx.asset.id) {
        // Try to resolve token asset from category
        if (categoryParam) {
          try {
            const assets = this.$store.getters['assets/getAssets'] || []
            const match = assets.find(a => {
              const assetId = String(a?.id || '')
              return assetId.endsWith(`/${categoryParam}`) && 
                     (assetId.startsWith('ct/') || assetId.startsWith('slp/'))
            })
            if (match) {
              // Create a mutable copy of the asset to avoid readonly issues
              let assetCopy = this.createMutableCopy(match)
              // Ensure the asset object itself is not frozen
              if (Object.isFrozen(assetCopy)) {
                assetCopy = { ...assetCopy }
              }
              tx.asset = assetCopy
              return
            }
          } catch {}
          
          // Category provided but asset not found - try to fetch metadata
          const assetId = `ct/${categoryParam}`
          let basicAsset = {
            id: assetId,
            symbol: categoryParam.substring(0, 8).toUpperCase(),
            name: `Token ${categoryParam.substring(0, 8)}`,
            logo: '',
            decimals: 0,
            balance: 0
          }
          
          // Try to fetch asset metadata from BCMR
          try {
            const metadata = await this.$store.dispatch('assets/getAssetMetadata', assetId)
            if (metadata) {
              basicAsset = {
                id: assetId,
                symbol: metadata.symbol || basicAsset.symbol,
                name: metadata.name || basicAsset.name,
                logo: metadata.logo || '',
                decimals: metadata.decimals || 0,
                balance: 0
              }
            }
          } catch (error) {
            // Asset metadata fetch failed, continue without it
          }
          
          tx.asset = basicAsset
          return
        }

        // Fallback to BCH
        let bchAsset = this.$store.getters['assets/getAsset'] && this.$store.getters['assets/getAsset']('bch')
        if (Array.isArray(bchAsset)) bchAsset = bchAsset[0]
        if (!bchAsset) {
          bchAsset = { id: 'bch', symbol: 'BCH', name: 'Bitcoin Cash', logo: 'bch-logo.png', balance: 0 }
        } else {
          // Create a mutable copy of the asset to avoid readonly issues
          bchAsset = this.createMutableCopy(bchAsset)
          // Ensure the asset object itself is not frozen
          if (Object.isFrozen(bchAsset)) {
            bchAsset = { ...bchAsset }
          }
        }
        tx.asset = bchAsset
      }
    },
    goBack () {
      // Check if we came from transactions page
      const fromParam = this.$route?.query?.from
      if (fromParam === 'chat') {
        const roomId = this.$route?.query?.roomId
        if (roomId) {
          this.$router.push({
            name: 'app-chat-conversation',
            params: { roomId },
          })
        } else {
          this.$router.push('/apps/chat')
        }
        return
      }
      if (fromParam === 'transactions') {
        // Preserve the original assetID from query params if it exists
        // This ensures we return to the same filter (e.g., "all" or specific asset)
        // Priority: route query assetID (most reliable) > transaction asset ID
        // The route query assetID is the exact filter the user was viewing
        const routeAssetID = this.$route?.query?.assetID
        const txAssetID = this.tx?.asset?.id
        const assetId = routeAssetID || txAssetID || 'bch'
        
        // Navigate back to transactions page with the corresponding asset filter
        this.$router.push({
          path: '/transaction/list',
          query: { assetID: assetId }
        })
      } else {
        const dynamicRoute = parseRouteString(fromParam)
        this.$router.push(dynamicRoute || '/')
      }
    },
    onAddToAddressBook () {
      const recipient = this.recipientAddress
      if (!recipient) return
      this.$router.push({
        name: 'app-address-book-add-record',
        query: { address: recipient }
      })
    },
    formatDate (date) {
      if (!date) return ''
      const dateObj = new Date(date)
      if (isNaN(dateObj.getTime())) return ''
      const langs = [this.$store.getters['global/language'], 'en-US']
      return new Intl.DateTimeFormat(langs, {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
        second: '2-digit',
        timeZoneName: 'short'
      }).format(dateObj)
    },
    copyToClipboard (value) {
      this.$copyText(value)
      this.$q.notify({ color: 'blue-9', message: this.$t('CopiedToClipboard'), icon: 'mdi-clipboard-check', timeout: 200 })
    },
    async saveReceiptImage () {
      if (!this.tx || !this.transactionId) return
      if (this.savingReceipt) return

      this.savingReceipt = true
      let wrapper = null

      try {
        const templateEl = this.$refs.receiptTemplate?.$el
        if (!templateEl) throw new Error('Receipt template not found')

        wrapper = templateEl.cloneNode(true)
        wrapper.style.position = 'fixed'
        wrapper.style.top = '-9999px'
        wrapper.style.left = '-9999px'
        wrapper.style.display = 'flex'
        wrapper.style.flexDirection = 'column'
        wrapper.style.visibility = 'visible'
        document.body.appendChild(wrapper)

        await this.$nextTick()
        await new Promise(resolve => setTimeout(resolve, 200))

        if (!wrapper.offsetWidth || !wrapper.offsetHeight) {
          throw new Error('Receipt element has zero dimensions')
        }

        const blob = await captureElementAsImage(wrapper, {
          maxDimension: 2340,
          onclone: (clonedDoc) => {
            const cloned = clonedDoc.querySelector('.receipt-wrapper')
            if (cloned) {
              cloned.style.transform = 'scale(1)'
              cloned.style.transformOrigin = 'top left'
            }
          }
        })
        if (wrapper && document.body.contains(wrapper)) {
          document.body.removeChild(wrapper)
        }
        if (!blob) throw new Error('Failed to create receipt image blob: canvas export returned null')

        const shortTxId = this.transactionId.substring(0, 8)
        const destination = await saveImageBlob(blob, `receipt-${shortTxId}.jpg`)

        this.$q.notify({
          message: destination === 'gallery'
            ? this.$t('ReceiptSavedToPhotos', {}, 'Receipt saved to Photos')
            : this.$t('ReceiptSaved', {}, 'Receipt saved'),
          color: 'positive',
          icon: destination === 'gallery' ? 'check_circle' : 'download',
          position: 'top',
          timeout: 2000
        })
      } catch (error) {
        console.error('Error saving receipt:', error)
        this.$q.notify({
          message: this.$t('ErrorSavingReceipt', {}, 'Error saving receipt'),
          color: 'negative', icon: 'error', position: 'top', timeout: 2000
        })
      } finally {
        if (wrapper && document.body.contains(wrapper)) {
          document.body.removeChild(wrapper)
        }
        this.savingReceipt = false
      }
    },
    shortenAddress (address) {
      if (!address || address.length <= 24) return address
      return `${address.slice(0, 14)}…${address.slice(-6)}`
    },
    getImageUrl (asset) {
      if (this.denominationTabSelected === this.$t('DEEM') && asset.symbol === 'BCH') {
        return 'assets/img/theme/payhero/deem-logo.png'
      } else {
        if (asset.logo) {
          if (asset.logo.startsWith('https://ipfs.paytaca.com/ipfs')) {
            return asset.logo + '?pinataGatewayToken=' + process.env.PINATA_GATEWAY_TOKEN
          } else {
            return asset.logo
          }
        } else {
          return 'bch-logo.png'
        }
      }
    },
    appendIpfsGatewayToken (url) {
      if (typeof url !== 'string') return url
      if (url.startsWith('https://ipfs.paytaca.com/ipfs')) {
        const separator = url.includes('?') ? '&' : '?'
        return url + separator + 'pinataGatewayToken=' + process.env.PINATA_GATEWAY_TOKEN
      }
      return url
    },
    async preloadAudio () {
      console.log('[NativeAudio] preloadAudio started')
      // Configure NativeAudio to not take audio focus, allowing other apps
      // (e.g. Spotify) to continue playing in the background
      try {
        console.log('[NativeAudio] calling configure...')
        await NativeAudio.configure({ focus: false, fade: false })
        console.log('[NativeAudio] configure success')
      } catch (e) {
        console.warn('[NativeAudio] configure error:', e)
      }

      // Try different path formats for iOS
      let paths = ['send-success.mp3']
      if (this.$q.platform.is.ios) {
        // Try multiple iOS path formats - iOS Native Audio looks for files in the bundle
        // The file is at public/assets/sounds/send-success.mp3 which becomes www/assets/sounds/send-success.mp3
        paths = [
          'assets/sounds/send-success.mp3',  // Relative to www
          'send-success.mp3',  // Just filename (if in root)
          '/assets/sounds/send-success.mp3',  // Absolute from www root
          Capacitor.convertFileSrc('assets/sounds/send-success.mp3'),  // Capacitor URL conversion
          Capacitor.convertFileSrc('/assets/sounds/send-success.mp3')  // Capacitor URL with leading slash
        ]
      }
      
      for (const path of paths) {
        try {
          console.log('[NativeAudio] trying preload path:', path)
          await NativeAudio.preload({
            assetId: 'send-success',
            assetPath: path,
            audioChannelNum: 1,
            volume: 1.0,
            isUrl: this.$q.platform.is.ios && (path.startsWith('http') || path.startsWith('capacitor'))
          })
          // Store the successful path for later use
          this.successfulAudioPath = path
          console.log('[NativeAudio] preload success with path:', path)
          return // Success, exit
        } catch (error) {
          console.warn('[NativeAudio] preload failed for path:', path, error)
        }
      }
      throw new Error('All audio preload attempts failed')
    },
    async playSound (success) {
      console.log('[NativeAudio] playSound called, success:', success)
      if (!success) return

      // Only allow audio for new-transaction views.
      // Prevents preloading/playing from interrupting background audio on iOS
      // when viewing older transactions.
      const query = this.$route?.query || {}
      const isNewTransaction = query.new === 'true' || 
                               (typeof query.category === 'string' && query.category.includes('?new=true')) ||
                               (window.location.search && window.location.search.includes('new=true'))
      console.log('[NativeAudio] isNewTransaction:', isNewTransaction, 'query:', query)
      if (!isNewTransaction) return

      // Respect DND/silent mode on native platforms
      if (Capacitor.isNativePlatform()) {
        try {
          const { isSilentOrDnd } = await AudioMode.isSilentOrDnd()
          if (isSilentOrDnd) {
            console.log('[NativeAudio] skipping sound - device is in silent/DND mode')
            return
          }
        } catch (e) {
          console.warn('[NativeAudio] could not check audio mode:', e)
        }
      }
      
      try {
        // Ensure audio is preloaded before playing
        if (!this.audioPreloaded) {
          console.log('[NativeAudio] audio not preloaded, preloading...')
          await this.preloadAudio()
          this.audioPreloaded = true
        }
        
        console.log('[NativeAudio] calling play()')
        await NativeAudio.play({
          assetId: 'send-success'
        })
        console.log('[NativeAudio] play() completed')
      } catch (error) {
        console.error('[NativeAudio] play error:', error)
        // Try to preload and play again (non-blocking)
        this.preloadAudio()
          .then(() => {
            this.audioPreloaded = true
            return NativeAudio.play({ assetId: 'send-success' })
          })
          .catch(() => {
            // Ignore retry errors
          })
      }
    },
    /**
     * Wait for the transaction content to be rendered in the DOM before launching confetti
     * Uses requestAnimationFrame to wait for the next paint cycle
     */
    async waitForRenderAndLaunchConfetti (maxAttempts = 10) {
      let attempts = 0
      
      const checkAndLaunch = () => {
        attempts++
        
        // Check if transaction content is actually rendered in the DOM
        // Look for a key element that should exist when transaction is displayed
        const transactionContent = document.querySelector('.content-container-ss')
        const hasTransactionId = this.transactionId && this.transactionId.length > 0
        
        if (transactionContent && hasTransactionId && this.tx && this.tx.asset) {
          // Content is rendered, wait for next animation frame to ensure paint is complete
          requestAnimationFrame(() => {
            requestAnimationFrame(async () => {
              // Double RAF ensures the browser has painted the content
              await this.launchConfetti()
            })
          })
        } else if (attempts < maxAttempts) {
          // Not ready yet, wait for next frame and check again
          requestAnimationFrame(checkAndLaunch)
        } else {
          // Max attempts reached, launch anyway (fallback)
          this.launchConfetti()
        }
      }
      
      // Start checking after next tick
      this.$nextTick(() => {
        requestAnimationFrame(checkAndLaunch)
      })
    },
    async launchConfetti () {
      // Only play confetti and audio once per transaction
      if (this.newTxEffectsPlayed) return
      this.newTxEffectsPlayed = true

      // Play sound for new transaction (non-blocking - don't wait for it)
      // Ensure audio is ready by waiting for next frame (allows preload to complete)
      requestAnimationFrame(() => {
        this.playSound(true).catch(() => {
          // Ignore sound errors
        })
      })
      
      // Launch basic cannon confetti from middle lower half of page
      // Origin: center horizontally (0.5), 75% down vertically (0.75)
      // iOS WebView needs special handling for canvas rendering
      try {
        if (this.$q.platform.is.ios) {
          // For iOS, wait a bit longer and ensure canvas is ready
          await new Promise(resolve => setTimeout(resolve, 100))
          // Force canvas initialization on iOS with explicit dimensions
          const canvas = document.createElement('canvas')
          canvas.width = window.innerWidth
          canvas.height = window.innerHeight
          canvas.style.position = 'fixed'
          canvas.style.top = '0'
          canvas.style.left = '0'
          canvas.style.width = '100%'
          canvas.style.height = '100%'
          canvas.style.pointerEvents = 'none'
          canvas.style.zIndex = '9999'
          document.body.appendChild(canvas)
          
          // Use the canvas for confetti
          const myConfetti = confetti.create(canvas, { resize: true, useWorker: false })
          myConfetti({
            particleCount: 100,
            spread: 70,
            origin: { x: 0.5, y: 0.75 },
            startVelocity: 55,
            gravity: 0.8,
            decay: 0.9,
            scalar: 0.8,
            colors: ['#ff6b6b', '#4ecdc4', '#45b7d1', '#f9ca24', '#6c5ce7', '#a29bfe', '#fd79a8', '#fdcb6e']
          })
          
          // Clean up canvas after animation
          setTimeout(() => {
            if (canvas.parentNode) {
              canvas.parentNode.removeChild(canvas)
            }
          }, 3000)
        } else {
          confetti({
            particleCount: 100,
            spread: 70,
            origin: { x: 0.5, y: 0.75 },
            startVelocity: 55,
            gravity: 0.8,
            decay: 0.9,
            scalar: 0.8,
            colors: ['#ff6b6b', '#4ecdc4', '#45b7d1', '#f9ca24', '#6c5ce7', '#a29bfe', '#fd79a8', '#fdcb6e']
          })
        }
      } catch (error) {
        // Ignore confetti errors
      }
    },
    /**
     * @param {{type: String, args?: any[]}} action
     */
    handleAttributeAction (action) {
      const args = Array.isArray(action?.args) ? action?.args : []
      if (action?.type === 'copy_to_clipboard') {
        return this.copyToClipboard(...args)
      } else if (action?.type === 'open_anyhedge_contract') {
        return this.displayAnyhedgeContract(...args)
      } else if (action?.type === 'open_jpp_invoice') {
        return this.displayJppInvoice(...args)
      }
    },
    displayAnyhedgeContract (contractAddress) {
      const walletHash = this.walletHash || this.$store.getters['global/getWallet']('bch')?.walletHash
      const dialog = this.$q.dialog({
        title: 'AnyHedge Contract',
        message: 'Fetching contract',
        ok: false,
        seamless: true,
        progress: true,
        class: `br-15 pt-card text-bow ${this.getDarkModeClass(this.darkMode)}`
      })
      anyhedgeBackend.get(`anyhedge/hedge-positions/${contractAddress}/`)
        .then(async (response) => {
          if (!response?.data?.address) return Promise.reject({ response })
          const parsedContractData = await parseHedgePositionData(response?.data)
          dialog.hide()

          let viewAs
          if (parsedContractData?.shortWalletHash === walletHash) viewAs = 'short'
          if (parsedContractData?.longWalletHash === walletHash) viewAs = 'long'
          this.$q.dialog({
            component: HedgeContractDetailDialog,
            componentProps: {
              contract: parsedContractData,
              wallet: this.wallet,
              viewAs: viewAs,
              viewPositionInTitle: true,
            },
          })
          return Promise.resolve(response)
        })
        .catch(error => {
          console.error(error)
          dialog.update({ message: 'Unable to fetch contract data' })
        })
    },
    displayJppInvoice (uuid) {
      const dialog = this.$q.dialog({
        title: 'Invoice',
        message: 'Fetching data',
        ok: false,
        seamless: true,
        progress: true,
        class: `br-15 pt-card text-bow ${this.getDarkModeClass(this.darkMode)}`
      })
      return JSONPaymentProtocol.fetch(`https://watchtower.cash/api/jpp/invoices/${uuid}/`)
        .then(response => {
          dialog.hide()
          this.$q.dialog({
            component: JppDetailDialog,
            componentProps: {
              jpp: response,
            },
          })
          return response
        })
        .catch(error => {
          console.error(error)
          dialog.update({ message: 'Unable to fetch data' })
        })
    },
    showConversionInfo () {
      if (this.isMobile) {
        this.$q.dialog({
          title: this.$t('ConversionInformation', {}, 'Conversion Information'),
          message: this.fiatConversionTooltip,
          ok: true,
          class: `br-15 pt-card text-bow ${this.getDarkModeClass(this.darkMode)}`
        })
      }
    }
  }
}
</script>

<style scoped>
.content-container-ss { min-width: min(320px, 100%); max-width: 700px; margin: 0 auto; padding-top: 8px; }

/* New wrapper structure - completely independent of sticky-header-container */
.transaction-detail-wrapper {
  display: flex;
  flex-direction: column;
  width: 100%;
  position: relative;
  /* Constrain to viewport and enable scrolling */
  height: 100vh;
  max-height: 100vh;
  overflow-y: auto;
  overflow-x: hidden;
  scrollbar-width: none;
  -ms-overflow-style: none;
  /* Background color is set dynamically via :style binding based on theme */
}

.transaction-detail-wrapper::-webkit-scrollbar {
  display: none;
  width: 0;
  height: 0;
}


.transaction-detail-header-wrapper {
  position: sticky;
  top: 0;
  z-index: 100;
  width: 100%;
  flex-shrink: 0;
  background: inherit; /* Ensure header has background to cover scrolling content */
}

.transaction-detail-content-wrapper {
  flex: 1;
  width: 100%;
  padding-bottom: 20px;
  display: flex;
  flex-direction: column;
  min-height: 0; /* Important for flex children */
}

.transaction-detail-content-wrapper .content-container-ss {
  padding-bottom: 0;
}

.transaction-detail-content-wrapper .memo-section {
  margin-bottom: 20px;
}

/* Fix header title cut-off on mobile */
@media (max-width: 600px) {
  .transaction-detail-wrapper .apps-header .pt-header {
    padding-left: 2px !important;
    padding-right: 2px !important;
    overflow: visible !important;
    --pt-header-side: 44px;
  }
  
  .transaction-detail-wrapper .apps-header .pt-header .pt-header-title {
    flex: 1 1 auto !important;
    min-width: 0 !important;
    max-width: none !important;
    padding-left: 2px !important;
    padding-right: 2px !important;
    overflow: visible !important;
  }
  
  .transaction-detail-wrapper .apps-header .pt-header .pt-header-title p {
    line-height: 1.3 !important;
    white-space: normal !important;
    overflow: visible !important;
    word-break: break-word !important;
    max-width: 100% !important;
    margin: 0 !important;
    padding: 0 !important;
  }
}

/* Memo styles mirroring SendSuccessBlock */
.memo-display-container { display: flex; justify-content: center; margin-bottom: 12px; }
.memo-text { flex: 1; word-break: break-word; white-space: pre-wrap; font-size: 14px; line-height: 1.5; }
.memo-actions { display: flex; align-items: center; flex-shrink: 0; }
.memo-input.memo-input-dark { background-color: rgba(255, 255, 255, 0.1); color: white; }
.memo-input.memo-input-light { background-color: rgba(0, 0, 0, 0.05); color: black; }

.view-in-collectibles-btn {
  margin-top: 8px;
}

.add-to-favorites-btn {
  touch-action: manipulation;
}

/* Transaction Metadata Badges */
.tx-receipt-metadata-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.tx-receipt-metadata-title {
  font-size: 0.65rem;
  font-weight: 700;
  letter-spacing: 0.12em;
  opacity: 0.5;
  text-transform: uppercase;
}

.tx-receipt-metadata-raw {
  margin-top: 8px;
}

.tx-receipt-metadata-raw-item {
  padding-left: 0;
  padding-right: 0;
}

.transaction-metadata-badges {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 8px;
  justify-content: flex-start;
}

.transaction-metadata-badges .badge-item {
  padding: 6px 10px;
  font-size: 12px;
  font-weight: 500;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  cursor: pointer;
  border: 1px solid rgba(128, 128, 128, 0.15);
  transition: all 0.2s ease;
}

.transaction-metadata-badges .badge-item:hover {
  opacity: 0.8;
  transform: translateY(-1px);
}

.transaction-metadata-badges .badge-text {
  max-width: 8em;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.transaction-metadata-badges .badge-icon-img {
  width: 14px;
  height: 14px;
  object-fit: contain;
}

.transaction-metadata-badges .badge-popup {
  padding: 8px 12px;
  word-break: break-all;
  max-width: 280px;
}

/* Glassmorphic Save Receipt Button */
.glassmorphic-receipt-btn {
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  border: 1px solid rgba(255, 255, 255, 0.14);
  transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
  font-weight: 500;
  padding: 8px 18px;
  opacity: 0.9;
  
  &:hover {
    transform: translateY(-1px);
    box-shadow: 0 2px 8px 0 rgba(0, 0, 0, 0.10);
  }
  
  &:active {
    transform: translateY(0);
  }
  
  /* Blue theme */
  &.theme-glassmorphic-blue {
    background: linear-gradient(
      to right bottom,
      rgba(59, 123, 246, 0.35),
      rgba(54, 129, 232, 0.35),
      rgba(49, 139, 218, 0.35)
    ) !important;
    color: white !important;
    
    &.dark {
      background: linear-gradient(
        to right bottom,
        rgba(59, 123, 246, 0.30),
        rgba(54, 129, 232, 0.30),
        rgba(49, 139, 218, 0.30)
      ) !important;
    }
  }
  
  /* Green theme */
  &.theme-glassmorphic-green {
    background: linear-gradient(
      to right bottom,
      rgba(67, 160, 71, 0.35),
      rgba(62, 164, 74, 0.35),
      rgba(57, 168, 77, 0.35)
    ) !important;
    color: white !important;
    
    &.dark {
      background: linear-gradient(
        to right bottom,
        rgba(67, 160, 71, 0.30),
        rgba(62, 164, 74, 0.30),
        rgba(57, 168, 77, 0.30)
      ) !important;
    }
  }
  
  /* Gold theme */
  &.theme-glassmorphic-gold {
    background: linear-gradient(
      to right bottom,
      rgba(255, 167, 38, 0.35),
      rgba(255, 176, 56, 0.35),
      rgba(255, 184, 74, 0.35)
    ) !important;
    color: white !important;
    
    &.dark {
      background: linear-gradient(
        to right bottom,
        rgba(255, 167, 38, 0.30),
        rgba(255, 176, 56, 0.30),
        rgba(255, 184, 74, 0.30)
      ) !important;
    }
  }
  
  /* Red theme */
  &.theme-glassmorphic-red {
    background: linear-gradient(
      to right bottom,
      rgba(246, 59, 123, 0.35),
      rgba(232, 54, 96, 0.35),
      rgba(218, 49, 72, 0.35)
    ) !important;
    color: white !important;
    
    &.dark {
      background: linear-gradient(
        to right bottom,
        rgba(246, 59, 123, 0.30),
        rgba(232, 54, 96, 0.30),
        rgba(218, 49, 72, 0.30)
      ) !important;
    }
  }

  &.is-saving {
    cursor: wait;
  }
}

/* Quick Actions Section */

/* Collapsed State */
.quick-actions-collapsed {
  text-align: center;
}

.quick-actions-toggle {
  border-radius: 20px;
  padding: 6px 16px;
  opacity: 0.8;
  transition: all 0.2s ease;
  font-size: 14px;
  font-weight: 500;
  letter-spacing: 0.3px;

  &:hover {
    opacity: 1;
    background: rgba(128, 128, 128, 0.1);
  }

  &.dark:hover {
    background: rgba(255, 255, 255, 0.1);
  }
}

/* Expanded State */
.quick-actions-expanded {
  background: rgba(128, 128, 128, 0.03);
  border: 1px solid rgba(128, 128, 128, 0.1);
  border-radius: 16px;
  padding: 12px;
  margin-left: auto;
  margin-right: auto;
  max-width: 500px;

  &.dark {
    background: rgba(255, 255, 255, 0.03);
    border-color: rgba(255, 255, 255, 0.08);
  }
}

.quick-actions-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 10px;
  padding: 0 4px;
}

.quick-actions-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 8px;
}

@media (max-width: 360px) {
  .quick-actions-grid {
    grid-template-columns: 1fr;
    gap: 6px;
  }
}

.quick-action-btn {
  min-height: 56px;
  padding: 8px 4px;
  border-radius: 10px;
  background: transparent;
  border: 1px solid transparent;
  transition: all 0.2s ease;
  position: relative;

  &:hover:not(:disabled) {
    background: rgba(var(--q-primary), 0.06);
    border-color: rgba(var(--q-primary), 0.2);
  }

  &:active:not(:disabled) {
    background: rgba(var(--q-primary), 0.1);
  }

  &.dark {
    &:hover:not(:disabled) {
      background: rgba(255, 255, 255, 0.06);
      border-color: rgba(255, 255, 255, 0.15);
    }

    &:active:not(:disabled) {
      background: rgba(255, 255, 255, 0.1);
    }
  }

  &:disabled {
    opacity: 0.4;
    cursor: not-allowed;
  }
}

.quick-action-btn.has-memo {
  .quick-action-icon {
    color: var(--q-primary);
  }
}

.quick-action-content {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 4px;
  width: 100%;
}

.quick-action-icon {
  font-size: 20px;
  color: var(--q-primary);
  opacity: 0.8;
  transition: transform 0.15s ease;
}

.quick-action-btn:hover:not(:disabled) .quick-action-icon {
  transform: scale(1.05);
  opacity: 1;
}

.quick-action-label {
  font-size: 11px;
  font-weight: 500;
  line-height: 1.2;
  text-align: center;
  color: inherit;
  opacity: 0.85;
}

/* Memo Display */
.memo-display-container {
  background: rgba(128, 128, 128, 0.08);
  border: 1px solid rgba(128, 128, 128, 0.15);
  border-radius: 12px;
  padding: 16px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;

  &.dark {
    background: rgba(255, 255, 255, 0.05);
    border-color: rgba(255, 255, 255, 0.1);
  }
}

.memo-text {
  flex: 1;
  word-break: break-word;
  font-size: 14px;
  line-height: 1.5;
}

.memo-actions {
  display: flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
}

/* Memo Edit */
.memo-edit-container {
  background: rgba(128, 128, 128, 0.08);
  border: 1px solid rgba(128, 128, 128, 0.15);
  border-radius: 12px;
  padding: 12px 16px;
  display: flex;
  align-items: center;
  gap: 12px;

  &.dark {
    background: rgba(255, 255, 255, 0.05);
    border-color: rgba(255, 255, 255, 0.1);
  }
}

.memo-input {
  flex: 1;
  background: transparent;
  border: none;
  outline: none;
  font-size: 14px;
  padding: 0;
  font-family: inherit;
  color: inherit;

  &::placeholder {
    color: rgba(128, 128, 128, 0.6);
  }
}

.memo-edit-actions {
  display: flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
}

/* Receipt-style transaction layout */
.tx-detail-page {
  padding: 18px 16px 36px;
}

.tx-receipt-card {
  --receipt-card-bg: rgba(255, 255, 255, 0.28);
  --receipt-card-solid: #f4f8f8;
  position: relative;
  width: 100%;
  max-width: 620px;
  margin: 34px auto 0;
  padding: 30px 28px 0;
  background: var(--receipt-card-bg);
  border: 1px solid rgba(255, 255, 255, 0.42);
  border-radius: 28px;
  backdrop-filter: blur(14px) saturate(115%);
  -webkit-backdrop-filter: blur(14px) saturate(115%);
  box-shadow:
    0 18px 44px rgba(15, 23, 42, 0.08),
    0 2px 6px rgba(15, 23, 42, 0.03),
    inset 0 1px 0 rgba(255, 255, 255, 0.55);
}

.tx-receipt-card.dark {
  --receipt-card-bg: rgba(255, 255, 255, 0.045);
  --receipt-card-solid: #2f3f4c;
  border-color: rgba(255, 255, 255, 0.12);
  box-shadow:
    0 18px 44px rgba(0, 0, 0, 0.18),
    0 2px 6px rgba(0, 0, 0, 0.08),
    inset 0 1px 0 rgba(255, 255, 255, 0.1);
}

.tx-receipt-status {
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
  color: #fff;
  background: var(--q-primary);
  border: 4px solid var(--receipt-card-solid);
  box-shadow: 0 8px 20px color-mix(in srgb, var(--q-primary) 30%, transparent);
}

.tx-receipt-status.is-incoming {
  background: var(--q-positive);
  box-shadow: 0 8px 20px color-mix(in srgb, var(--q-positive) 30%, transparent);
}

.tx-receipt-hero {
  text-align: center;
  padding: 4px 0 20px;
}

.tx-receipt-kicker {
  color: var(--q-primary);
  font-size: 11px;
  font-weight: 800;
  letter-spacing: 0.16em;
  text-transform: uppercase;
}

.tx-receipt-party {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 12px;
  margin-top: 10px;
  text-align: left;
}

.tx-receipt-party-avatar {
  flex-shrink: 0;
  background: rgba(128, 128, 128, 0.08);
}

.tx-receipt-party-avatar img {
  width: 100%;
  height: 100%;
  object-fit: contain;
}

.tx-receipt-party-avatar .q-icon {
  color: var(--q-primary);
}

.tx-receipt-party-text {
  min-width: 0;
}

.tx-receipt-party-name {
  font-size: 1.25rem;
  font-weight: 700;
  line-height: 1.25;
  overflow-wrap: anywhere;
}

.tx-receipt-party-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  margin-top: 3px;
  font-size: 0.78rem;
  opacity: 0.62;
}

.tx-receipt-party-meta-above {
  margin-top: 0;
  margin-bottom: 2px;
}

.tx-receipt-verified-badge {
  font-size: 0.68rem;
}

.tx-receipt-via {
  margin-top: 8px;
  font-size: 0.75rem;
  opacity: 0.5;
}

.tx-receipt-nft {
  margin: 0 0 16px;
}

.tx-receipt-nft-image {
  display: block;
  width: 100%;
  border-radius: 16px;
  background: rgba(128, 128, 128, 0.08);
  overflow: hidden;
}

.tx-receipt-amounts {
  padding: 14px 0 4px;
  border-top: 1px dashed rgba(128, 128, 128, 0.25);
}

.tx-receipt-row {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 18px;
  padding: 8px 0;
  font-size: 0.9rem;
}

.tx-receipt-row-label {
  flex-shrink: 0;
  opacity: 0.6;
}

.tx-receipt-row-value {
  font-weight: 600;
  text-align: right;
  overflow-wrap: anywhere;
}

.tx-receipt-row-sub {
  margin-left: 2px;
  font-size: 0.76rem;
  font-weight: 400;
  opacity: 0.55;
}

.tx-receipt-total-row {
  align-items: center;
  margin-top: 6px;
  padding-top: 14px;
  border-top: 1px solid rgba(128, 128, 128, 0.18);
}

.tx-receipt-total-value {
  font-size: 1.18rem;
  font-weight: 800;
  text-align: right;
  overflow-wrap: anywhere;
}

.tx-receipt-gain-loss .tx-receipt-row-value {
  font-weight: 600;
}

.tx-receipt-info-icon {
  margin-left: 3px;
  opacity: 0.55;
  cursor: pointer;
  vertical-align: middle;
}

.tx-receipt-meta {
  margin: 16px -28px 0;
  padding: 14px 28px;
  background: rgba(128, 128, 128, 0.07);
  border-top: 1px solid rgba(128, 128, 128, 0.08);
  border-bottom: 1px solid rgba(128, 128, 128, 0.08);
}

.tx-receipt-card.dark .tx-receipt-meta {
  background: rgba(255, 255, 255, 0.04);
}

.tx-receipt-meta-row {
  display: flex;
  justify-content: space-between;
  gap: 18px;
  padding: 4px 0;
  font-size: 0.8rem;
}

.tx-receipt-meta-row > span:first-child {
  flex-shrink: 0;
  opacity: 0.6;
}

.tx-receipt-meta-value {
  font-weight: 600;
  text-align: right;
}

.tx-receipt-txid {
  padding: 16px 0 2px;
}

.tx-receipt-txid-label {
  font-size: 0.7rem;
  font-weight: 700;
  letter-spacing: 0.12em;
  opacity: 0.5;
  text-transform: uppercase;
}

.tx-receipt-txid-value {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 5px 0;
  border: 0;
  background: transparent;
  color: inherit;
  font-family: 'Courier New', monospace;
  font-size: 0.8rem;
  cursor: pointer;
}

.tx-receipt-explorer {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: var(--q-primary);
  font-size: 0.77rem;
  font-weight: 600;
  text-decoration: none;
}

.tx-receipt-memo {
  margin-top: 16px;
}

.tx-receipt-memo-label {
  margin-bottom: 6px;
  font-size: 0.65rem;
  font-weight: 700;
  letter-spacing: 0.12em;
  opacity: 0.5;
  text-transform: uppercase;
}

.tx-receipt-callout {
  display: flex;
  gap: 10px;
  margin: 16px 0 22px;
  padding: 12px 14px;
  border-radius: 14px;
  background: color-mix(in srgb, var(--q-positive) 10%, transparent);
  border: 1px solid color-mix(in srgb, var(--q-positive) 20%, transparent);
}

.tx-receipt-callout-icon {
  flex-shrink: 0;
  color: var(--q-positive);
}

.tx-receipt-callout-title {
  font-size: 0.8rem;
  font-weight: 700;
}

.tx-receipt-callout-text {
  margin-top: 2px;
  font-size: 0.74rem;
  line-height: 1.45;
  opacity: 0.62;
}

.tx-receipt-quick-links {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 8px;
  max-width: 620px;
  margin: 16px auto 0;
}

.tx-receipt-extras {
  max-width: 620px;
  margin: 0 auto;
}

@media (max-width: 599px) {
  .tx-detail-page {
    padding: 12px 8px 28px;
  }

  .tx-receipt-card {
    padding: 28px 18px 0;
    border-radius: 24px;
  }

  .tx-receipt-meta {
    margin-left: -18px;
    margin-right: -18px;
    padding-left: 18px;
    padding-right: 18px;
  }

  .tx-receipt-party {
    align-items: flex-start;
  }

  .tx-receipt-row {
    gap: 12px;
  }
}

</style>


