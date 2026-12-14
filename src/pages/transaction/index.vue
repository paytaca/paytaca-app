<template>
  <q-pull-to-refresh id="app-container" :class="getDarkModeClass(darkMode)" @refresh="onRefresh">
    <div>
      <div ref="fixedSection" class="fixed-container" :style="{width: $q.platform.is.bex ? '390px' : '100%', margin: '0 auto'}">
          <q-resize-observer @resize="onFixedSectionResize" />
          <div >
            <div
              class="row q-px-sm q-pt-sm"
            >
              <div data-tour="wallet-opener" class="col">
                <MultiWalletDropdown/>
              </div>
              
              <div class="row items-center justify-end q-gutter-md">
                <div v-if="isReadOnlyWallet" class="row items-center">
                  <q-icon
                    name="key_off"
                    size="20px"
                    class="text-bow"
                    :class="getDarkModeClass(darkMode)"
                    color="warning"
                  >
                    <q-tooltip>{{ $t('ReadOnlyWallet', {}, 'Read Only Wallet') }}</q-tooltip>
                  </q-icon>
                </div>
                <q-btn
                  flat
                  round
                  icon="lightbulb"
                  class="text-bow"
                  :class="getDarkModeClass(darkMode)"
                  data-tour="home-tour-trigger"
                  @click="startHomeTour(false)"
                />
                <NotificationButton
                  @find-and-open-transaction="findAndOpenTransaction"
                />
              </div>
            </div>
            <div v-if="isReadOnlyWallet" class="row items-center justify-center q-mb-sm q-mt-sm q-mx-lg">
            <q-banner
            rounded
            class="col-12 q-mb-sm readonly-banner text-bow"
            :class="getDarkModeClass(darkMode)"
          >
            <q-icon name="key_off" color="warning" size="sm" class="q-mr-sm" />
            {{ $t('ReadOnlyWalletFeaturesDisabled', {}, 'This is a read-only wallet. Some features are disabled.') }}
          </q-banner>
          </div>

            <div v-if="isDenominationTabEnabled" class="row q-pt-sm">
              <q-tabs
                inline-label
                class="col-12 q-px-sm q-pb-md"
                :model-value="denominationTabSelected"
                @update:model-value="onDenominationTabSelected"
                style="margin-top: -15px;"
                indicator-color=""
              >
                <q-tab
                  name="BCH"
                  class="network-selection-tab denominations-tab main-tab"
                  :class="[getDarkModeClass(darkMode)]"
                  label="BCH &#x1F30F;"
                />
                <q-icon
                  name="sync_alt"
                  size="sm"
                  style="margin: 10px 10px 0px 10px;"
                  class="button button-icon"
                  :class="getDarkModeClass(darkMode)"
                />
                <q-tab
                  :name="$t('DEEM')"
                  class="network-selection-tab denominations-tab main-tab"
                  :class="[getDarkModeClass(darkMode)]"
                >
                  <template v-slot:default>
                    <div class="q-tab__content">
                      <div class="q-tab__label">
                        <span>{{ $t('ButtonDeem') }}</span>
                      </div>
                      <div class="q-tab__icon">
                        <q-icon name="img:assets/img/theme/payhero/hk-flag.png" />
                      </div>
                    </div>
                  </template>
                </q-tab>
              </q-tabs>
            </div>
            <div class="row q-mt-xs">
              <div class="col text-white" @click="showAssetInfo(bchAsset)" v-touch-hold.mouse="onBchCardTouchHold">
                <q-card id="bch-card" data-tour="bch-card">
                  <q-card-section horizontal>
                    <q-card-section class="col flex items-center" style="padding: 10px 5px 10px 16px; min-height: 80px; min-width: 0;">
                      <div v-if="!balanceLoaded && selectedAsset.id === 'bch'" style="min-height: 80px; display: flex; flex-direction: column; justify-content: space-between; width: 100%;">
                        <div>
                          <q-skeleton type="rect" width="120px" height="24px" class="q-mb-xs" />
                          <q-skeleton type="rect" width="100px" height="16px" class="q-mb-xs" />
                        </div>
                        <div>
                          <q-skeleton type="rect" width="180px" height="24px" />
                        </div>
                      </div>
                      <div v-else style="min-height: 80px; display: flex; flex-direction: column; justify-content: space-between; width: 100%;">
                        <div>
                          <p class="q-mb-none">
                            <span class="text-h5 bch-balance-text">
                              {{ bchBalanceText }}
                            </span>
                          </p>
                          <div v-if="getAssetMarketBalance(bchAsset)" class="bch-fiat-text">
                            {{ getAssetMarketBalance(bchAsset) }}
                          </div>
                          <div v-else-if="loadingBchPrice" class="row justify-start">
                            <q-skeleton type="rect" width="100px" height="16px" />
                          </div>
                        </div>
                        <div class="bch-card-controls row items-center no-wrap">
                          <div @click.stop class="balance-mode-control">
                            <q-btn
                              flat
                              no-caps
                              align="left"
                              padding="0"
                              class="balance-mode-trigger text-white"
                              @click="openBalanceModeDialog"
                            >
                              <span class="text-caption">{{ currentBalanceModeLabel }}</span>
                              <q-icon name="arrow_drop_down" size="sm" />
                            </q-btn>
                          </div>
                          <q-badge
                            rounded
                            class="flex justify-start items-center yield-container"
                            v-if="walletYield"
                          >
                            <q-icon
                              size="sm"
                              :name="walletYield > 0 ? 'arrow_drop_up' : 'arrow_drop_down'"
                              :color="walletYield > 0 ? 'green-5' : 'red-5'"
                            />
                            <span class="yield text-weight-bold" :class="walletYield > 0 ? 'positive' : 'negative'">
                              {{ `${walletYield} ${selectedMarketCurrency}` }}
                            </span>
                          </q-badge>
                        </div>
                      </div>
                    </q-card-section>
                    <q-card-section class="col-auto flex column items-center justify-center bch-card-icon" style="padding: 8px 8px; height: 100%;">
                      <img
                        :src="denominationTabSelected === $t('DEEM') ? 'assets/img/theme/payhero/deem-logo.png' : 'bch-logo.png'"
                        alt=""
                        class="asset-icon"
                        style="height: 75px;"
                        @contextmenu.prevent
                        @selectstart.prevent
                      />
                      <q-btn
                        v-if="!isReadOnlyWallet"
                        flat
                        no-caps
                        dense
                        class="bch-card-add-btn"
                        @click.stop="openCashInMethods"
                      >
                        <span class="bch-card-add-btn-plus" aria-hidden="true">
                          <svg viewBox="0 0 10 10">
                            <path d="M5 2.2V7.8M2.2 5H7.8" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" />
                          </svg>
                        </span>
                        <span
                          ref="bchAddBtnLabel"
                          class="bch-card-add-btn-label"
                          :class="{ 'is-overflowing': bchAddLabelOverflowing }"
                          :style="bchAddLabelStyle"
                        >
                          <span class="bch-card-add-btn-label-text">{{ $t('GetBCH', {}, 'Get BCH') }}</span>
                        </span>
                        <q-tooltip>{{ $t('GetBCH', {}, 'Get BCH') }}</q-tooltip>
                      </q-btn>
                    </q-card-section>
                  </q-card-section>
                </q-card>
              </div>
            </div>
          </div>

          <asset-options
            data-tour="quick-actions"
            :loaded="balanceLoaded"
            :selectedDenomination="selectedDenomination"
            @get-help="openSupport()"
            @chart="showBchPriceChart()"
          />
          
          <div class="row items-center justify-between q-mt-sm">
            <div class="q-ml-lg button button-text-primary" style="font-size: 20px;">
              {{ $t(isHongKong(currentCountry) ? 'Points' : 'Tokens') }}
              <q-btn
                flat
                no-caps
                :label="$t('ViewAll')"
                :color="darkMode ? 'blue-4' : 'blue-6'"
                @click="goToAssetList"
                padding="8px 10px"
                style="font-size: 13px"
                class="q-ml-sm"
              />
              <q-btn
                flat
                padding="none"
                v-if="manageAssets"
                size="sm"
                icon="close"
                class="settings-button"
                :style="assetsCloseButtonColor"
                :class="getDarkModeClass(darkMode)"
                @click="toggleManageAssets"
              />
            </div>
            <div class="row items-center">
              <AssetFilter 
                v-if="hasAssetFilter" 
                @filterTokens="isCT => isCashToken = isCT" 
              />
              <q-btn
                flat
                no-caps
                :label="$t('Swap')"
                :color="darkMode ? 'blue-4' : 'blue-6'"
                @click="goToCauldronDex"
                padding="8px 10px"
                style="font-size: 13px"
                class="q-mr-md"
              />
            </div>
          </div>
          <asset-info
            ref="asset-info"
            :network="selectedNetwork"
            @open-full-chart="showBchPriceChart()"
          ></asset-info>
          <bch-price-chart-dialog ref="bch-price-chart"></bch-price-chart-dialog>
          <cash-in-methods-dialog
            ref="cash-in-methods"
            :crypto-swap-enabled="cryptoSwapEnabled"
            @select="onSelectCashInMethod"
          ></cash-in-methods-dialog>
          <!-- Cards without drag scroll on mobile -->
          <template v-if="$q.platform.is.mobile">
            <asset-cards
              data-tour="token-cards"
              :assets="tokenCardsAssets"
              :manage-assets="manageAssets"
              :selected-asset="selectedAsset"
              :balance-loaded="balanceLoaded"
              :refreshing-token-ids="refreshingTokenIds"
              :network="selectedNetwork"
              :wallet="wallet"
              :isCashToken="isCashToken"
              :currentCountry="currentCountry"
              :has-more-tokens="hasMoreTokens"
              :is-loading-initial="isLoadingAssets && !hasTokensButNoFavorites"
              @select-asset="asset => setSelectedAsset(asset)"
              @show-asset-info="asset => showAssetInfo(asset)"
              @hide-asset-info="hideAssetInfo()"
              @request-asset-metadata="requestAssetMetadata"
              @removed-asset="selectBch()"
              @click="() => {txSearchActive = false; txSearchReference = ''}"
            >
            </asset-cards>
          </template>
          <!-- Cards with drag scroll on other platforms -->
          <template v-if="!$q.platform.is.mobile">
            <asset-cards
              data-tour="token-cards"
              :assets="tokenCardsAssets"
              :manage-assets="manageAssets"
              :selected-asset="selectedAsset"
              :balance-loaded="balanceLoaded"
              :refreshing-token-ids="refreshingTokenIds"
              v-dragscroll.x="true"
              :network="selectedNetwork"
              :wallet="wallet"
              :isCashToken="isCashToken"
              :currentCountry="currentCountry"
              :has-more-tokens="hasMoreTokens"
              :is-loading-initial="isLoadingAssets && !hasTokensButNoFavorites"
              @select-asset="asset => setSelectedAsset(asset)"
              @show-asset-info="asset => showAssetInfo(asset)"
              @hide-asset-info="hideAssetInfo()"
              @request-asset-metadata="requestAssetMetadata"
              @removed-asset="selectBch()"
              @click="() => {txSearchActive = false; txSearchReference = ''}"
            >
            </asset-cards>
          </template>

          <div v-if="!isCashToken && enableSLP" class="q-px-lg q-mt-sm text-center">
            <div class="text-body2" :class="darkMode ? 'text-grey-4' : 'text-grey-8'">
              {{ $t('SLPLimitedWarning') }}
            </div>
          </div>

          <div v-if="isCashToken && assets.length == 0 && !isLoadingAssets" class="q-mt-md" style="margin-bottom: 10px;">
            <div class="text-center">
              <q-btn
                outline
                no-caps
                class="br-15"
                color="grey-7"
                icon="qr_code"
                padding="xs md"
                label="Receive Tokens"
                @click="$router.push({ name: 'transaction-receive', query: { assetId: 'ct/unlisted', network: 'BCH' } })"
              />
            </div>
          </div>

          <div v-if="hasTokensButNoFavorites" class="q-px-lg q-py-md" :class="darkMode ? 'text-light' : 'text-dark'">
            <div class="text-center q-pa-md" :class="getDarkModeClass(darkMode)">
              <q-icon name="star_outline" size="48px" :color="darkMode ? 'grey-6' : 'grey-7'" class="q-mb-sm"/>
              <p class="text-body1 q-mb-md" :class="getDarkModeClass(darkMode)">
                {{ $t('MarkTokensAsFavorites', {}, 'Mark tokens as favorites to show them here') }}
              </p>
              <q-btn
                flat
                no-caps
                :color="darkMode ? 'blue-4' : 'blue-6'"
                :label="$t('Manage')"
                icon-right="arrow_forward"
                @click="goToAssetList"
                padding="xs md"
                class="br-15"
              />
            </div>
          </div>

          <PendingTransactions ref="pending-transactions" />

          <LatestTransactions 
            ref="latest-transactions"
            :wallet="wallet"
            :denominationTabSelected="denominationTabSelected"
            :favoriteTokenIds="favoriteTokenIds"
            data-tour="transactions"
            :tutorialMode="homeTour.active"
            :tutorialStepId="homeTour.steps?.[homeTour.stepIndex]?.id"
          />
        </div>

      <q-dialog v-model="showCardWithdrawalNotice" persistent @hide="releaseCardWithdrawalNotice">
        <q-card class="pt-card br-15 text-bow" :class="getDarkModeClass(darkMode)" style="width: 400px; max-width: 90vw;">
          <q-card-section>
            <div class="text-h6">{{ $t('PaytacaCard', {}, 'Paytaca Card') }}</div>
            <div class="q-mt-sm">{{ $t('CardMigrationWithdrawalNotice') }}</div>
          </q-card-section>
          <q-card-section class="q-pt-none">
            <div v-for="card in cardsToWithdraw" :key="card.id" class="q-mb-sm">
              <i18n-t keypath="CardWithdrawalBalanceNotice" scope="global">
                <template #amount>
                  <strong>{{ card.withdrawalBalanceBch }} BCH</strong>
                </template>
                <template #name>
                  <strong>{{ card.alias || $t('PaytacaCard', {}, 'Paytaca Card') }}</strong>
                </template>
              </i18n-t>
            </div>
          </q-card-section>
          <q-card-actions align="center" class="q-pb-md">
            <q-btn flat dense color="primary" :label="$t('Later')" v-close-popup />
            <q-btn
              v-for="card in cardsToWithdraw"
              :key="card.id"
              unelevated
              dense
              color="primary"
              class="q-px-lg"
              :label="cardsToWithdraw.length === 1 ? $t('Withdraw') : $t('CardWithdrawNamedCard', { name: card.alias || $t('PaytacaCard', {}, 'Paytaca Card') })"
              :to="{ name: 'card-details', params: { id: card.id }, query: { action: 'withdraw' } }"
              @click="setCardWithdrawalIntent(card.id); showCardWithdrawalNotice = false"
            />
          </q-card-actions>
        </q-card>
      </q-dialog>

      <!-- Backup Reminder Dialog -->
      <q-dialog
        v-model="showBackupAlert"
        persistent
        no-backdrop-dismiss
        :class="getDarkModeClass(darkMode)"
      >
        <q-card class="backup-reminder-dialog pt-card br-15 text-bow" :class="getDarkModeClass(darkMode)" style="min-width: min(320px, 100%); max-width: 400px;">
          <q-card-section class="q-pb-sm">
            <div class="row items-center q-gutter-sm">
              <q-icon name="shield" size="32px" class="backup-dialog-icon" color="primary" />
              <div class="col">
                <div class="text-h6 text-weight-medium">{{ $t('BackupYourWallet', {}, 'Backup Your Wallet') }}</div>
              </div>
            </div>
          </q-card-section>
          
          <q-card-section class="q-pt-sm">
            <div class="text-body2">
              {{ $t('BackupYourRecoveryPhraseToProtectFunds', {}, 'Backup your recovery phrase to protect your funds') }}
            </div>
          </q-card-section>
          
          <q-card-actions align="right" class="q-pa-md q-gutter-sm">
            <q-btn
              flat
              no-caps
              :label="$t('NotNow')"
              class="backup-dialog-button"
              @click="dismissAlertForSession"
              padding="sm md"
            />
            <q-btn
              unelevated
              no-caps
              :label="$t('ShowMeHow')"
              class="backup-dialog-button backup-dialog-button-primary"
              @click="goToBackupPage"
              padding="sm md"
            />
          </q-card-actions>
        </q-card>
      </q-dialog>
      <!-- Transaction list UI migrated; legacy network-specific code removed. -->
      <footer-menu ref="footerMenu" data-tour="main-menus" />
    </div>

    <securityOptionDialog :security-option-dialog-status="securityOptionDialogStatus" v-on:preferredSecurity="setPreferredSecurity" />
    <pinDialog v-model:pin-dialog-action="pinDialogAction" v-on:nextAction="executeActionTaken" />

    <teleport to="body">
      <div v-if="homeTour.active" class="home-tour-overlay" @click.self="endHomeTour">
        <template v-if="homeTour.scrims && homeTour.targetRect">
        <div
          v-for="(rect, key) in homeTour.scrims"
          :key="key"
          class="home-tour-scrim"
          :style="{
            top: rect.top + 'px',
            left: rect.left + 'px',
            width: rect.width + 'px',
            height: rect.height + 'px',
          }"
        />
        </template>

        <div
          v-if="homeTour.targetRect"
          class="home-tour-highlight"
          :style="{
            top: homeTour.targetRect.top + 'px',
            left: homeTour.targetRect.left + 'px',
            width: homeTour.targetRect.width + 'px',
            height: homeTour.targetRect.height + 'px',
          }"
        />

        <div
          class="home-tour-tooltip pt-card text-bow"
          :class="getDarkModeClass(darkMode)"
          :style="{
            top: homeTour.tooltipPos.top + 'px',
            left: homeTour.tooltipPos.left + 'px',
          }"
        >
          <div class="text-subtitle1 text-weight-medium q-mb-xs">
            {{ homeTour.steps[homeTour.stepIndex]?.title }}
          </div>
          <div class="text-body2">
            {{ homeTour.steps[homeTour.stepIndex]?.body }}
          </div>

          <div class="row items-center justify-between q-mt-md">
            <q-btn
              flat
              no-caps
              :label="$t('Skip', {}, 'Skip')"
              @click="endHomeTour"
            />
            <div class="row items-center q-gutter-sm">
              <q-btn
                flat
                no-caps
                :disable="homeTour.stepIndex === 0"
                :label="$t('Back', {}, 'Back')"
                @click="prevHomeTourStep"
              />
              <q-btn
                unelevated
                color="primary"
                no-caps
                :label="homeTour.stepIndex === homeTour.steps.length - 1 ? $t('Done', {}, 'Done') : $t('Next', {}, 'Next')"
                @click="nextHomeTourStep"
              />
            </div>
          </div>
        </div>
      </div>
    </teleport>
  </q-pull-to-refresh>
</template>

<script>
import { mapState } from 'vuex'
import { getWeb3Wallet, isWalletConnectInitialized } from 'src/wallet/walletconnect2'
import Watchtower from 'watchtower-cash-js'
import walletAssetsMixin from '../../mixins/wallet-assets-mixin.js'
import { markRaw } from 'vue'
import { bus } from 'src/wallet/event-bus'
import { getMnemonic, getPin } from '../../wallet'
import { isReadOnlyVaultEntry } from 'src/lib/readonly-wallet'
import { getWalletByNetwork } from 'src/wallet/chipnet'
import { dragscroll } from 'vue-dragscroll'
import { NativeBiometric } from 'capacitor-native-biometric'
import { getAssetDenomination, parseAssetDenomination, parseFiatCurrency } from 'src/utils/denomination-utils'
import { getDarkModeClass, isHongKong } from 'src/utils/theme-darkmode-utils'
import { getBackendWsUrl, backend } from 'src/exchange/backend'
import { WebSocketManager } from 'src/exchange/websocket/manager'
import { updateAssetBalanceOnLoad } from 'src/utils/asset-utils'
import { withTimeout } from 'src/utils/async-utils'
import { debounce } from 'quasar'
import { refToHex } from 'src/utils/reference-id-utils'
import { buildHomeTourSteps, HOME_TOUR_SEEN_KEY } from 'src/utils/home-tour'
import { requestHomeDialog, releaseHomeDialog, resetHomeDialogQueue, blockHomeDialogs, unblockHomeDialogs, setCardWithdrawalIntent } from 'src/utils/home-dialog-queue'

import Transaction from '../../components/transaction'
import AssetCards from '../../components/asset-cards'
import AssetInfo from '../../pages/transaction/dialog/AssetInfo.vue'
import BchPriceChartDialog from '../../pages/transaction/dialog/BchPriceChartDialog.vue'
import AddNewAsset from 'src/pages/transaction/dialog/AddNewAsset'
import securityOptionDialog from '../../components/authOption'
import pinDialog from '../../components/pin'
import AssetFilter from '../../components/AssetFilter'
import TransactionList from 'src/components/transactions/TransactionList'
import MultiWalletDropdown from 'src/components/transactions/MultiWalletDropdown'
import packageInfo from '../../../package.json'
import versionUpdate from './dialog/versionUpdate.vue'
import BalanceModeDialog from './dialog/BalanceModeDialog.vue'
import CashInMethodsDialog from 'src/components/cash-in/CashInMethodsDialog.vue'
import NotificationButton from 'src/components/notifications/NotificationButton.vue'
import AssetOptions from 'src/components/asset-options.vue'
import PendingTransactions from 'src/components/transactions/PendingTransactions.vue'
import LatestTransactions from 'src/components/transactions/LatestTransactions.vue'
import * as assetSettings from 'src/utils/asset-settings'
import { getHiddenAssetIds } from 'src/utils/hidden-assets'
import { asyncSleep } from 'src/wallet/transaction-listener'
import { cachedLoadWallet } from '../../wallet'
import axios from 'axios'
import { getWatchtowerApiUrl } from 'src/wallet/chipnet'
import { isNativeIOS } from 'src/utils/native-platform'
import { convertIpfsUrl } from 'src/wallet/cashtokens'
import { Translation } from 'vue-i18n'

const INITIAL_VISIBLE_TOKEN_COUNT = 3

const walletRecoveryMap = new Map()

function recoverWalletOnce (walletKey, task) {
  if (!walletKey) return task()
  if (!walletRecoveryMap.has(walletKey)) {
    walletRecoveryMap.set(
      walletKey,
      task().finally(() => walletRecoveryMap.delete(walletKey))
    )
  }
  return walletRecoveryMap.get(walletKey)
}

export default {
  name: 'Transaction-page',
  components: {
    I18nT: Translation,
    TransactionList,
    Transaction,
    AssetInfo,
    BchPriceChartDialog,
    AssetCards,
    pinDialog,
    securityOptionDialog,
    AssetFilter,
    MultiWalletDropdown,
    NotificationButton,
    AssetOptions,
    PendingTransactions,
    LatestTransactions,
    AddNewAsset,
    CashInMethodsDialog
  },
  directives: {
    dragscroll
  },
  mixins: [
    walletAssetsMixin
  ],
  data () {
    return {
      hideBalances: false,
      selectedAsset: {
        id: 'bch',
        symbol: 'BCH',
        name: 'Bitcoin Cash',
        logo: 'bch-logo.png',
        balance: 0
      },
      txSearchActive: false,
      txSearchReference: '',
      transactionsFilter: 'all',
      activeBtn: 'btn-all',
      balanceLoaded: false,
      refreshingTokenIds: [],
      wallet: null,
      cardsToWithdraw: [],
      cardNoticeRequest: 0,
      showCardWithdrawalNotice: false,
      cardWithdrawalDialogId: null,
      isLoadingAssets: true,
      manageAssets: false,
      assetInfoShown: false,
      pinDialogAction: '',
      securityOptionDialogStatus: 'dismiss',
      prevPath: null,
      isCashToken: true,
      settingsButtonIcon: 'settings',
      assetsCloseButtonColor: 'color: #3B7BF6;',
      denominationTabSelected: 'BCH',
      parsedBCHBalance: '0',
      walletYield: null,
      websocketManager: null,
      assetClickTimer: null,
      assetClickCounter: 0 ,
      loadingBchPrice: false,
      bchAddLabelOverflowing: false,
      bchAddLabelShift: 0,
      bchBalanceMode: localStorage.getItem('bchBalanceMode') || 'bch-only',
      favoriteTokenIds: [], // Store favorite token IDs for synchronous access (deprecated, kept for compatibility)
      allTokensFromAPI: [], // Store all tokens fetched from API with balances (includes favorites)
      allSlpTokensFromAPI: [], // Store all SLP tokens fetched from API (includes favorites)
      showBackupAlert: false,
      alertDismissedForSession: false,
      backupAlertTimeout: null,

      homeTour: {
        active: false,
        auto: false,
        stepIndex: 0,
        steps: [],
        targetRect: null,
        scrims: null,
        tooltipPos: { top: 0, left: 0 },
        lastAutoScrollStepIndex: null,
      },
    }
  },

  watch: {
    cardNoticeWallet: {
      immediate: true,
      handler () {
        this.loadCardWithdrawalNotices()
      }
    },
    online(newValue, oldValue) {
      this.onConnectivityChange(newValue)
    },
    '$i18n.locale' () {
      this.$nextTick(() => {
        this.measureBchAddLabel()
        this._bindBchAddLabelMeasure()
      })
    },
    lastBackupTimestamp (newValue, oldValue) {
      // Auto-start the home tour only after backup reminder is no longer needed.
      // This prevents the tour from competing with the backup reminder UI.
      if (!oldValue && newValue) {
        this._maybeAutoStartHomeTourAfterBackup()
      }
    },
    securityOptionDialogStatus (value) {
      // While the security preference dialog is up, hold off other home-load
      // dialogs so they don't stack on top of it.
      if (value === 'show' || value === 'show in settings') {
        blockHomeDialogs('security-preference')
      } else {
        unblockHomeDialogs('security-preference')
      }
    },
    async isCashToken (newValue, oldValue) {
      // Refetch token list when token type changes
      if (newValue) {
        // Switching to CashTokens
        await this.fetchAllTokensFromAPI()
      } else {
        // Switching to SLP
        await this.fetchSlpTokensFromServer()
      }
    },
    'assets.length': {
      handler(before, after) {
        // e.g. if one network has assets but the other has none then changes network,
        // the spacing becomes off
        const assetsWasEmpty = before == 0
        const assetsIsEmpty = after == 0
        if (assetsWasEmpty !== assetsIsEmpty) this.adjustTransactionsDivHeight({ timeout: 100 })
        
        // Mark assets as loaded once they're available
        if (this.isLoadingAssets) {
          this.$nextTick(() => {
            this.isLoadingAssets = false
          })
        }
      }
    },
    manageAssets() {
      // must adjust height when asset list is empty
      // the add button is hidden behind tx list & unclickable without this
      if (!this.assets?.length) this.adjustTransactionsDivHeight({ timeout: 100 })
    },
    selectedAsset () {
      this.transactions = []
    },
    balanceLoaded (val) {
      if (val) {
        this.formatBCHCardBalance(this.denomination)
      }
    }
  },

  computed: {
    cardNoticeWallet () {
      if (this.isChipnet || this.isReadOnlyWallet) return null
      return this.$store.getters['global/getWallet']('bch')?.walletHash || null
    },
    ...mapState('global', ['online']),
    bchAddLabelStyle () {
      if (!this.bchAddLabelOverflowing || !this.bchAddLabelShift) return null
      const duration = Math.min(12, Math.max(3, Math.abs(this.bchAddLabelShift) / 20))
      return {
        '--marquee-shift': `${this.bchAddLabelShift}px`,
        '--marquee-duration': `${duration.toFixed(1)}s`
      }
    },
    isMarketUpdating () {
      return Boolean(this.$store.getters['market/isUpdatingPrices'])
    },
    pendingCurrencySymbol () {
      return this.$store.getters['market/pendingCurrencySymbol']
    },
    darkMode () {
      return this.$store.getters['darkmode/getStatus']
    },
    isReadOnlyWallet () {
      const index = this.$store.getters['global/getWalletIndex']
      return isReadOnlyVaultEntry(this.$store.getters['global/getVault']?.[index])
    },
    lastBackupTimestamp () {
      return this.$store.getters['global/lastBackupTimestamp']
    },
    currentCountry () {
      return this.$store.getters['global/country'].code
    },
    denomination () {
      return this.$store.getters['global/denomination']
    },
    selectedDenomination() {
      return this.isDenominationTabEnabled
        ? this.denominationTabSelected
        : this.denomination
    },
    theme () {
      return this.$store.getters['global/theme']
    },
    isChipnet () {
      return this.$store.getters['global/isChipnet']
    },
    cryptoSwapEnabled () {
      return !this.isChipnet && !isNativeIOS()
    },
    enableSLP () {
      return this.$store.getters['global/enableSLP']
    },
    hasAssetFilter () {
      return this.enableSLP
    },
    isMobile () {
      return this.$q.platform.is.mobile || this.$q.platform.is.android || this.$q.platform.is.ios
    },
    isDenominationTabEnabled () {
      return ((this.denomination === this.$t('DEEM') || this.denomination === 'BCH') &&
        this.currentCountry === 'HK' &&
        this.selectedMarketCurrency === 'HKD')
    },

    selectedNetwork: {
      get () {
        return this.$store.getters['global/network']
      },
      set (value) {
        return this.$store.commit('global/setNetwork', value)
      }
    },
    bchAsset () {
      const asset = this.$store.getters['assets/getAssets'][0]
      return asset
    },
    bchBalanceText() {
      if (!this.balanceLoaded && this.selectedAsset?.id === this?.bchAsset?.id) return '0'
      const currentDenomination = this.selectedDenomination
      
      // Use aggregated balance if mode includes favorites, otherwise use BCH balance only
      const balance = this.bchBalanceMode !== 'bch-only' 
        ? this.aggregatedBchBalance 
        : this.bchAsset.balance

      const parsedBCHBalance = getAssetDenomination(currentDenomination, balance)

      if (currentDenomination === this.$t('DEEM')) {
        const commaBalance = parseFloat(parsedBCHBalance).toLocaleString('en-us', {
          minimumFractionDigits: 0,
          maximumFractionDigits: 0
        })
        return `${commaBalance} ${currentDenomination}`
      }

      return parsedBCHBalance
    },
    mainchainAssets() {
      return this.$store.getters['assets/getAssets'].filter(function (item) {
        return item && item.id !== 'bch'
      })
    },
    assets () {
      const vm = this

      // Number of token cards follows the wallet's subscription tier limit
      // (7 for Free, 24 for Plus). The API returns tokens ordered with
      // favorites first (by favorite_order) then non-favorites, so slicing the
      // first N naturally shows favorites first and fills with non-favorites.
      const limit = this.$store.getters['subscription/getLimit']('favoriteTokens') || 7

      const allTokens = vm.isCashToken
        ? (this.allTokensFromAPI || [])
        : (this.allSlpTokensFromAPI || [])

      // Filter out hidden tokens, then return the first N
      const bchWalletHash = this.wallet?.BCH?.walletHash || this.wallet?.bch?.walletHash || ''
      const hiddenIds = getHiddenAssetIds(bchWalletHash)
      if (hiddenIds.length) {
        return allTokens.filter(t => !hiddenIds.includes(t.id)).slice(0, limit)
      }
      return allTokens.slice(0, limit)
    },
    hasMoreTokens() {
      // The View All card is shown whenever the wallet holds more than 7 tokens
      // total, regardless of subscription tier.
      const allTokens = this.isCashToken
        ? (this.allTokensFromAPI || [])
        : (this.allSlpTokensFromAPI || [])
      return allTokens.length > 7
    },
    tokenCardsAssets () {
      // Show temporary dummy tokens ONLY while the tutorial is active
      // and ONLY when the token cards would otherwise be empty.
      if (!this.homeTour?.active) return this.assets
      // Only show dummy token cards when the tour is highlighting token cards.
      if (this.homeTour.steps?.[this.homeTour.stepIndex]?.id !== 'token-cards') return this.assets
      if (this.isLoadingAssets) return this.assets

      if (Array.isArray(this.assets) && this.assets.length === 0) {
        // Dummy favorites (uses `favorite` field so `asset-cards` will render them).
        return [
          {
            id: 'ct/tutorial-lift',
            symbol: 'LIFT',
            name: 'LIFT',
            decimals: 8,
            balance: 4200000000, // 42
            logo: null,
            favorite: 1,
          },
          {
            id: 'ct/tutorial-spice',
            symbol: 'SPICE',
            name: 'SPICE',
            decimals: 8,
            balance: 12345000000, // 123.45
            logo: null,
            favorite: 1,
          },
          {
            id: 'ct/tutorial-musd',
            symbol: 'MUSD',
            name: 'MUSD',
            decimals: 6,
            balance: 125750000, // 125.75
            logo: null,
            favorite: 1,
          },
        ]
      }

      return this.assets
    },
    hasTokensButNoFavorites () {
      // This is no longer used for the "mark as favorites" message since tokens
      // are now shown regardless of favorite status. The first N tokens (7 for Free, 
      // 24 for Plus) are displayed with favorites prioritized.
      // Keeping this computed property for backward compatibility but it will always return false.
      return false
    },
    selectedAssetMarketPrice () {
      if (!this.selectedAsset || !this.selectedAsset.id) return
      if (!this.selectedMarketCurrency) return
      return this.$store.getters['market/getAssetPrice'](this.selectedAsset.id, this.selectedMarketCurrency)
    },
    selectedMarketCurrency () {
      const currency = this.$store.getters['market/selectedCurrency']
      return currency && currency.symbol
    },
    transactionsFilterOpts() {
      return [
        { label: this.$t('All'), value: 'all' },
        { label: this.$t('Sent'), value: 'sent' },
        { label: this.$t('Received'), value: 'received' },
      ]
    },
    balanceModeOptions () {
      return [
        { label: this.$t('BCHOnly', {}, 'BCH only'), value: 'bch-only' },
        { label: this.$t('BCHPlusFavorites', {}, 'BCH + favorite tokens'), value: 'bch+favorites' },
        { label: this.$t('FavoritesOnly', {}, 'Favorite tokens only'), value: 'favorites-only' }
      ]
    },
    currentBalanceModeLabel () {
      const opt = this.balanceModeOptions.find(o => o.value === this.bchBalanceMode)
      return opt ? opt.label : this.$t('BCHOnly', {}, 'BCH only')
    },
    favoriteTokens () {
      // Always use API data only - never use Vuex store for favorite tokens
      if (this.isCashToken) {
        return (this.allTokensFromAPI || []).filter(token => token.favorite === 1 || token.favorite === true)
      }

      return (this.allSlpTokensFromAPI || []).filter(token => token.favorite === 1 || token.favorite === true)
    },
    aggregatedBchBalance () {
      if (this.bchBalanceMode === 'bch-only') {
        return Number(this.bchAsset?.balance || 0)
      }

      const bchPriceInFiat = this.$store.getters['market/getAssetPrice']('bch', this.selectedMarketCurrency)
      if (!bchPriceInFiat || bchPriceInFiat === 0) {
        return Number(this.bchAsset?.balance || 0)
      }

      const bchBalanceInBch = Number(this.bchAsset?.balance || 0)
      let totalBalanceInBch = this.bchBalanceMode === 'bch+favorites' ? bchBalanceInBch : 0

      const favoriteAssets = this.favoriteTokens

      for (const token of favoriteAssets) {
        try {
          let tokenBalance = Number(token.balance || 0)
          if (token.decimals) {
            const decimals = parseInt(token.decimals) || 0
            if (decimals > 0) {
              tokenBalance = tokenBalance / (10 ** decimals)
            }
          }

          const tokenPriceInFiat = this.$store.getters['market/getAssetPrice'](token.id, this.selectedMarketCurrency)
          if (!tokenPriceInFiat || tokenPriceInFiat === 0) {
            continue
          }

          const tokenValueInBch = (tokenBalance * tokenPriceInFiat) / bchPriceInFiat
          totalBalanceInBch += tokenValueInBch
        } catch (error) {
          console.debug('Error calculating token value for aggregated balance:', token.id, error)
          continue
        }
      }

      return totalBalanceInBch
    },
    aggregatedFiatValue () {
      if (this.bchBalanceMode === 'bch-only') {
        return this.getAssetMarketBalance(this.bchAsset)
      }

      const bchBalance = Number(this.bchAsset?.balance || 0)
      const bchPriceInFiat = this.$store.getters['market/getAssetPrice']('bch', this.selectedMarketCurrency)

      if (!bchPriceInFiat || bchPriceInFiat === 0) {
        if (this.isMarketUpdating || (this.pendingCurrencySymbol && this.pendingCurrencySymbol === String(this.selectedMarketCurrency || '').toUpperCase())) {
          return '—'
        }
        return ''
      }

      const bchBalanceInBch = bchBalance
      const bchFiatValue = bchBalanceInBch * Number(bchPriceInFiat)
      let totalFiatValue = this.bchBalanceMode === 'bch+favorites' ? bchFiatValue : 0

      const favoriteAssets = this.favoriteTokens

      for (const token of favoriteAssets) {
        try {
          let tokenBalance = Number(token.balance || 0)
          if (token.decimals) {
            const decimals = parseInt(token.decimals) || 0
            if (decimals > 0) {
              tokenBalance = tokenBalance / (10 ** decimals)
            }
          }

          const tokenPriceInFiat = this.$store.getters['market/getAssetPrice'](token.id, this.selectedMarketCurrency)
          if (!tokenPriceInFiat || tokenPriceInFiat === 0) {
            continue
          }

          const tokenValueInFiat = tokenBalance * tokenPriceInFiat
          totalFiatValue += tokenValueInFiat
        } catch (error) {
          console.debug('Error calculating token fiat value for aggregated balance:', token.id, error)
          continue
        }
      }

      return parseFiatCurrency(totalFiatValue.toFixed(2), this.selectedMarketCurrency)
    }
  },
  methods: {
    setCardWithdrawalIntent,
    releaseCardWithdrawalNotice () {
      if (this.cardWithdrawalDialogId) releaseHomeDialog(this.cardWithdrawalDialogId)
      this.cardWithdrawalDialogId = null
    },

    async loadCardWithdrawalNotices () {
      const walletHash = this.cardNoticeWallet
      const request = ++this.cardNoticeRequest
      this.showCardWithdrawalNotice = false
      this.releaseCardWithdrawalNotice()
      this.cardsToWithdraw = []
      if (!walletHash) return
      const isCurrent = () => !this._unmounted && request === this.cardNoticeRequest && walletHash === this.cardNoticeWallet
      try {
        const { backend: cardBackend } = await import('src/services/card/backend')
        if (!isCurrent()) return
        let page = 1
        let hasNext = true
        while (hasNext && isCurrent()) {
          const { data } = await cardBackend.get('/cards/', { params: { page, page_size: 50 } })
          if (!isCurrent()) return
          const candidates = (data.results || []).filter(card =>
            card.contract?.revision === 'v1_mutate' && card.contract.cash_in_allowed !== true
          )
          for (let index = 0; index < candidates.length && isCurrent(); index += 5) {
            const balances = await Promise.all(candidates.slice(index, index + 5).map(async card => {
              try {
                const { data } = await cardBackend.get(`/cards/${card.id}/bch-balance/`)
                const balanceSats = Number(data.bch_balance)
                if (!Number.isFinite(balanceSats) || balanceSats <= 0) return null
                return { ...card, withdrawalBalanceBch: (balanceSats / 100000000).toFixed(8).replace(/\.?0+$/, '') }
              } catch {
                return null
              }
            }))
            if (!isCurrent()) return
            this.cardsToWithdraw.push(...balances.filter(Boolean))
          }
          const totalCards = Number(data.count)
          hasNext = Boolean(data.next) && Number.isSafeInteger(totalCards) && totalCards > page
          page++
        }
        if (isCurrent() && this.cardsToWithdraw.length) {
          const noticeState = this.cardsToWithdraw.map(card => `${card.id}:${card.withdrawalBalanceBch}`).join('|')
          const id = 'card-withdrawal-' + walletHash + '-' + noticeState
          this.cardWithdrawalDialogId = id
          requestHomeDialog(id, done => {
            if (!isCurrent() || !this.cardsToWithdraw.length) {
              done()
              return
            }
            this.showCardWithdrawalNotice = true
          })
        }
      } catch {
        if (isCurrent()) this.cardsToWithdraw = []
      }
    },

    parseAssetDenomination,
    parseFiatCurrency,
    getDarkModeClass,
    isHongKong,

    // ---- Home guided tour (no dependency) ----
    async startHomeTour (auto = false) {
      const vm = this

      if (auto && localStorage.getItem(HOME_TOUR_SEEN_KEY) === 'true') return
      if (vm.homeTour.active) return

      vm.homeTour.auto = auto
      vm.homeTour.steps = buildHomeTourSteps((...args) => vm.$t(...args))
      vm.homeTour.stepIndex = 0
      vm.homeTour.active = true

      await vm.$nextTick()
      vm._homeTourBindListeners()
      await vm._homeTourGoTo(0)
    },

    _maybeAutoStartHomeTourAfterBackup () {
      // Only auto-run once backup is confirmed (lastBackupTimestamp exists).
      // If the reminder is currently showing/scheduled, do nothing.
      if (!this.lastBackupTimestamp) return
      if (this.showBackupAlert) return
      if (this.backupAlertTimeout) return

      // Let the UI settle first (assets + layout).
      setTimeout(() => {
        this.startHomeTour(true)
      }, 800)
    },

    endHomeTour () {
      this.homeTour.active = false
      this._homeTourUnbindListeners()
      localStorage.setItem(HOME_TOUR_SEEN_KEY, 'true')
    },

    nextHomeTourStep () {
      this._homeTourGoTo(this.homeTour.stepIndex + 1)
    },

    prevHomeTourStep () {
      this._homeTourGoTo(this.homeTour.stepIndex - 1)
    },

    async _homeTourGoTo (index) {
      const vm = this
      if (!vm.homeTour.active) return
      if (index < 0) return
      if (index >= vm.homeTour.steps.length) {
        vm.endHomeTour()
        return
      }

      vm.homeTour.stepIndex = index

      // Wait briefly for targets to exist (assets, etc.)
      for (let i = 0; i < 10; i++) {
        const el = vm._homeTourGetTargetEl()
        if (el) break
        // eslint-disable-next-line no-await-in-loop
        await new Promise(r => setTimeout(r, 150))
      }

      // If the target is off-screen (e.g. footer/main menus), scroll it into view first.
      const step = vm.homeTour.steps[vm.homeTour.stepIndex]
      const targetEl = vm._homeTourGetTargetEl()

      // Ensure footer is visible before measuring/highlighting.
      // The footer can auto-hide while scrolling, which makes the rect (and highlight) drift.
      if (step?.id === 'main-menus') {
        try {
          vm.$refs?.footerMenu?.showFooter?.()
        } catch (_) {}
        await vm.$nextTick()
        // Wait for the footer transition to settle.
        // eslint-disable-next-line no-await-in-loop
        await new Promise(r => setTimeout(r, 350))
      }

      if (targetEl && vm.homeTour.lastAutoScrollStepIndex !== index) {
        vm.homeTour.lastAutoScrollStepIndex = index
        vm._homeTourEnsureVisible(targetEl, step?.scroll)
        // Give the scroll a moment to settle before measuring/highlighting.
        await new Promise(r => setTimeout(r, 350))
      }

      vm._homeTourRecalc()
    },

    _homeTourGetTargetEl () {
      const step = this.homeTour.steps[this.homeTour.stepIndex]
      if (!step?.selector) return null
      return document.querySelector(step.selector)
    },

    _homeTourEnsureVisible (el, scrollMode = 'auto') {
      if (!el?.getBoundingClientRect) return

      if (scrollMode === 'top') {
        const scroller = document.scrollingElement || document.documentElement
        try {
          scroller.scrollTo({ top: 0, behavior: 'smooth' })
        } catch (_) {
          scroller.scrollTop = 0
        }
        return
      }

      const rect = el.getBoundingClientRect()
      const margin = 72

      const verticallyVisible = rect.top >= margin && rect.bottom <= (window.innerHeight - margin)
      const horizontallyVisible = rect.left >= 0 && rect.right <= window.innerWidth

      if (verticallyVisible && horizontallyVisible) return

      // Use center so the highlight fits comfortably inside the viewport.
      try {
        el.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' })
      } catch (_) {
        // Older browsers
        el.scrollIntoView(true)
      }
    },

    _homeTourRecalc () {
      const step = this.homeTour.steps[this.homeTour.stepIndex]
      const el = this._homeTourGetTargetEl()
      if (!el) {
        this.homeTour.targetRect = null
        this.homeTour.scrims = null
        this.homeTour.tooltipPos = { top: 24, left: 24 }
        return
      }

      // Use bounding rect of the target element.
      // Note: getBoundingClientRect() does NOT include visually protruding children
      // (e.g. absolutely positioned elements with negative offsets).
      // For the footer menu tour step, include the floating QR button in the highlight.
      let rect = el.getBoundingClientRect()
      if (step?.id === 'main-menus') {
        const qrEl = el.querySelector?.('#qr-button') || document.querySelector?.('#qr-button')
        if (qrEl?.getBoundingClientRect) {
          const qrRect = qrEl.getBoundingClientRect()
          const left = Math.min(rect.left, qrRect.left)
          const top = Math.min(rect.top, qrRect.top)
          const right = Math.max(rect.right, qrRect.right)
          const bottom = Math.max(rect.bottom, qrRect.bottom)
          rect = {
            left,
            top,
            right,
            bottom,
            width: right - left,
            height: bottom - top,
          }
        }
      }
      const pad = 8
      const targetRect = {
        top: Math.max(0, rect.top - pad),
        left: Math.max(0, rect.left - pad),
        width: Math.min(window.innerWidth, rect.width + pad * 2),
        height: Math.min(window.innerHeight, rect.height + pad * 2),
      }
      this.homeTour.targetRect = targetRect

      // Scrims: 4 rectangles around the highlight. This lets us dim + blur the
      // rest of the page while keeping the target area clear.
      const bottomTop = targetRect.top + targetRect.height
      const rightLeft = targetRect.left + targetRect.width
      this.homeTour.scrims = {
        top: {
          top: 0,
          left: 0,
          width: window.innerWidth,
          height: Math.max(0, targetRect.top),
        },
        bottom: {
          top: bottomTop,
          left: 0,
          width: window.innerWidth,
          height: Math.max(0, window.innerHeight - bottomTop),
        },
        left: {
          top: targetRect.top,
          left: 0,
          width: Math.max(0, targetRect.left),
          height: targetRect.height,
        },
        right: {
          top: targetRect.top,
          left: rightLeft,
          width: Math.max(0, window.innerWidth - rightLeft),
          height: targetRect.height,
        },
      }

      // Tooltip placement
      const tooltipW = 320
      const tooltipH = 160
      const margin = 12

      const availableBottom = window.innerHeight - (targetRect.top + targetRect.height)
      const availableTop = targetRect.top

      let place = step?.prefer || 'bottom'
      if (place === 'bottom' && availableBottom < tooltipH + margin && availableTop > availableBottom) place = 'top'
      if (place === 'top' && availableTop < tooltipH + margin && availableBottom > availableTop) place = 'bottom'

      let top = place === 'top'
        ? (targetRect.top - tooltipH - margin)
        : (targetRect.top + targetRect.height + margin)
      top = Math.max(margin, Math.min(window.innerHeight - tooltipH - margin, top))

      let left = targetRect.left + (targetRect.width / 2) - (tooltipW / 2)
      left = Math.max(margin, Math.min(window.innerWidth - tooltipW - margin, left))

      this.homeTour.tooltipPos = { top, left }
    },

    _homeTourBindListeners () {
      if (this._homeTourListenersBound) return
      this._homeTourListenersBound = true
      this._homeTourOnResize = () => this._homeTourRecalc()
      this._homeTourOnScroll = () => this._homeTourRecalc()
      window.addEventListener('resize', this._homeTourOnResize)
      window.addEventListener('scroll', this._homeTourOnScroll, true)
    },

    measureBchAddLabel () {
      const el = this.$refs.bchAddBtnLabel
      const text = el?.querySelector?.('.bch-card-add-btn-label-text')
      if (!el || !text) {
        this.bchAddLabelOverflowing = false
        this.bchAddLabelShift = 0
        return
      }
      const available = el.clientWidth
      const needed = text.getBoundingClientRect().width
      const overflowing = available > 0 && needed > available + 0.5
      this.bchAddLabelOverflowing = overflowing
      this.bchAddLabelShift = overflowing ? -(Math.ceil(needed - available) + 2) : 0
    },

    _bindBchAddLabelMeasure () {
      this._unbindBchAddLabelMeasure()
      if (typeof ResizeObserver === 'undefined') {
        this._bchAddLabelOnResize = () => this.measureBchAddLabel()
        window.addEventListener('resize', this._bchAddLabelOnResize)
        this.measureBchAddLabel()
        return
      }
      const el = this.$refs.bchAddBtnLabel
      const text = el?.querySelector?.('.bch-card-add-btn-label-text')
      if (!el || !text) return
      const observer = new ResizeObserver(() => this.measureBchAddLabel())
      observer.observe(el)
      observer.observe(text)
      this._bchAddLabelObserver = observer
      this.measureBchAddLabel()
    },

    _unbindBchAddLabelMeasure () {
      this._bchAddLabelObserver?.disconnect()
      this._bchAddLabelObserver = null
      if (this._bchAddLabelOnResize) {
        window.removeEventListener('resize', this._bchAddLabelOnResize)
        this._bchAddLabelOnResize = null
      }
    },

    _homeTourUnbindListeners () {
      if (!this._homeTourListenersBound) return
      this._homeTourListenersBound = false
      window.removeEventListener('resize', this._homeTourOnResize)
      window.removeEventListener('scroll', this._homeTourOnScroll, true)
      this._homeTourOnResize = null
      this._homeTourOnScroll = null
    },
    serializeTransaction (tx) {
      if (!tx) return null
      
      // Create a serializable copy of the transaction
      // Remove functions, circular references, and non-serializable objects
      try {
        const serialized = JSON.parse(JSON.stringify(tx, (key, value) => {
          // Skip functions
          if (typeof value === 'function') {
            return undefined
          }
          // Skip symbols
          if (typeof value === 'symbol') {
            return undefined
          }
          // Convert BigNumber-like objects to strings if they have toString
          if (value && typeof value === 'object' && 'toString' in value && typeof value.toString === 'function') {
            try {
              return value.toString()
            } catch (e) {
              return undefined
            }
          }
          return value
        }))
        return serialized
      } catch (error) {
        console.error('Error serializing transaction:', error)
        // Fallback: return only essential properties
        return {
          txid: tx.txid || tx.tx_hash || tx.hash,
          asset: tx.asset,
          record_type: tx.record_type,
          amount: tx.amount,
          date_created: tx.date_created,
          block: tx.block,
          from: tx.from,
          to: tx.to,
          senders: tx.senders,
          recipients: tx.recipients
        }
      }
    },
    onBalanceModeChange (value) {
      // Save to localStorage for persistence
      localStorage.setItem('bchBalanceMode', value)
      this.bchBalanceMode = value
    },
    openBalanceModeDialog () {
      this.$q.dialog({
        component: BalanceModeDialog,
        componentProps: {
          modelValue: this.bchBalanceMode,
          options: this.balanceModeOptions,
          darkMode: this.darkMode
        }
      }).onOk(value => {
        this.onBalanceModeChange(value)
      })
    },
    async fetchAllTokensFromAPI () {
      // Fetch favorite tokens directly from API for the home page tokens section
      if (!this.isCashToken) {
        // This method is CashTokens-only. For SLP, use `fetchSlpTokensFromServer()`.
        return []
      }

      if (!this.wallet) {
        console.warn('Wallet not loaded, cannot fetch tokens')
        return []
      }

      const walletHash = this.wallet.BCH?.walletHash || this.wallet.bch?.walletHash
      if (!walletHash) {
        console.warn('Wallet hash not available')
        return []
      }

      const isChipnet = this.$store.getters['global/isChipnet']
      const baseUrl = getWatchtowerApiUrl(isChipnet)

      const filterParams = {
        has_balance: true,
        token_type: 1,
        wallet_hash: walletHash,
        // Fetch all tokens, not just favorites - we display the first N tokens
        // (7 for Free, 24 for Plus) with favorites prioritized in the sort order
        limit: 100 // Fetch more tokens per page
      }

      try {
        const url = `${baseUrl}/cashtokens/fungible/`
        let allTokens = []
        let nextUrl = url
        let params = filterParams

        // Fetch all pages if there are more results
        while (nextUrl) {
          const response = await axios.get(nextUrl, { params })
          const data = response?.data

          // Check if response data exists and has results array
          if (!data) {
            console.warn('API response has no data:', response)
            break
          }

          if (!Array.isArray(data.results)) {
            console.warn('API response results is not an array:', data)
            break
          }

          // Map API response to asset format expected by the component
          const tokens = data.results.map(result => {
            if (!result || !result.id) {
              console.warn('Invalid token result:', result)
              return null
            }

            const logo = result.image_url ? convertIpfsUrl(result.image_url) : null

            // Check store for existing metadata (may be more complete than API response)
            const storeAssets = this.$store.getters['assets/getAsset'](result.id)
            const storeAsset = Array.isArray(storeAssets) && storeAssets.length > 0 ? storeAssets[0] : null

            const name = storeAsset?.name || result.name || 'Unknown Token'
            const symbol = storeAsset?.symbol || result.symbol || ''
            const decimals = result.decimals ?? storeAsset?.decimals ?? 0
            const effectiveLogo = storeAsset?.logo || logo
            this.$store.dispatch('assets/reconcileAssetDecimals', { id: result.id, decimals: result.decimals })

            return {
              id: result.id,
              name,
              symbol,
              decimals,
              logo: effectiveLogo,
              balance: result.balance !== undefined ? result.balance : 0,
              favorite: result.favorite === true || result.favorite === 1 ? 1 : 0,
              favorite_order: result.favorite_order !== null && result.favorite_order !== undefined ? result.favorite_order : null
            }
          }).filter(Boolean) // Remove any null entries from invalid results

          allTokens = [...allTokens, ...tokens]

          // Check if there's a next page
          if (data.next) {
            nextUrl = data.next
            params = {} // Don't send params again, URL already has them
          } else {
            nextUrl = null
          }
        }

        // Store the result in the component data for computed property access
        this.allTokensFromAPI = allTokens

        // Update favoriteTokenIds for backward compatibility (filter favorites from allTokens)
        const favorites = allTokens.filter(token => token.favorite === 1 || token.favorite === true)
        this.favoriteTokenIds = favorites.map(token => token.id).filter(id => id !== 'bch')

        // Only sync store assets for the tokens initially visible on the home
        // screen (the first INITIAL_VISIBLE_TOKEN_COUNT cards, favorites first).
        // The remaining cards in the strip are revealed on horizontal scroll and
        // their metadata is fetched on demand by the IntersectionObserver, so we
        // avoid touching every token the wallet holds on load.
        const visibleTokenIds = new Set(
          (this.assets || []).slice(0, INITIAL_VISIBLE_TOKEN_COUNT).map(asset => asset.id)
        )
        allTokens.forEach(token => {
          if (!visibleTokenIds.has(token.id)) return
          this.$store.commit('assets/updateAssetBalance', {
            id: token.id,
            balance: token.balance
          })
          if (token.logo) {
            this.$store.commit('assets/updateAssetMetadata', {
              id: token.id,
              name: token.name,
              symbol: token.symbol,
              decimals: token.decimals,
              logo: token.logo
            })
            this.$store.commit('assets/updateAssetImageUrl', {
              assetId: token.id,
              imageUrl: token.logo
            })
          }
        })

        allTokens.slice(0, INITIAL_VISIBLE_TOKEN_COUNT).forEach(token => this.requestAssetMetadata(token))

        console.log(`Fetched ${allTokens.length} tokens from API for wallet ${walletHash}`)
        return allTokens
      } catch (error) {
        console.error('Error fetching all tokens from API:', error)
        console.error('Error details:', {
          message: error.message,
          response: error.response?.data,
          status: error.response?.status,
          url: error.config?.url,
          params: error.config?.params
        })
        this.allTokensFromAPI = []
        return []
      }
    },

    async fetchSlpTokensFromServer () {
      // Trigger Watchtower request for SLP tokens with balance and add any missing tokens to the store.
      // This ensures switching the home page filter to SLP will fetch the wallet's SLP token list.
      if (this.isCashToken) return []

      const slpWalletHash = this.getWallet('slp')?.walletHash
      if (!slpWalletHash) {
        console.warn('SLP wallet hash not available')
        return []
      }

      try {
        // IMPORTANT: Fetch SLP fungible tokens for this wallet.
        // Use the dedicated endpoint instead of `/tokens/` (which is generic and may not include the same shape).
        const isChipnet = this.$store.getters['global/isChipnet']
        const baseUrl = getWatchtowerApiUrl(isChipnet)

        const filterParams = {
          wallet_hash: slpWalletHash,
          limit: 100
        }

        let allTokens = []
        let nextUrl = `${baseUrl}/slp-tokens/fungible/`
        let params = filterParams

        while (nextUrl) {
          const response = await axios.get(nextUrl, { params })
          const data = response?.data
          if (!data || !Array.isArray(data.results)) break

          allTokens = [...allTokens, ...data.results]
          if (data.next) {
            nextUrl = data.next
            params = {} // next URL already includes params
          } else {
            nextUrl = null
          }
        }

        if (!allTokens.length) {
          this.allSlpTokensFromAPI = []
          return []
        }

        // Normalize to the same asset shape used by the token cards.
        const mappedTokens = allTokens
          .map(token => {
            const tokenId = token?.id
            if (!tokenId) return null
            const assetId = String(tokenId).startsWith('slp/') ? String(tokenId) : `slp/${tokenId}`
            const logoRaw = token?.image_url || token?.logo || ''
            const logo = logoRaw ? convertIpfsUrl(logoRaw) : ''
            return {
              id: assetId,
              name: token?.name || 'Unknown Token',
              symbol: token?.symbol || '',
              decimals: token?.decimals || 0,
              logo: logo,
              balance: token?.balance !== undefined ? token.balance : 0,
              favorite: token?.favorite === true || token?.favorite === 1 ? 1 : 0,
              favorite_order: token?.favorite_order !== null && token?.favorite_order !== undefined ? token.favorite_order : null
            }
          })
          .filter(Boolean)

        // Store raw list for computed favorites + "has tokens" checks
        this.allSlpTokensFromAPI = mappedTokens

        // Merge into store for rendering in token cards (respect removed/hidden tokens).
        const assets = this.$store.getters['assets/getAssets'] || []
        const assetsId = assets.map(a => a.id)
        const walletIndex = this.$store.getters['global/getWalletIndex']
        const removedAssetIdsGetter = this.$store.getters['assets/getRemovedAssetIds']
        const vaultRemovedAssetIds = removedAssetIdsGetter?.[walletIndex]?.removedAssetIds ?? []
        const bchWalletHash = this.wallet?.BCH?.walletHash || this.wallet?.bch?.walletHash || ''
        const hiddenIds = getHiddenAssetIds(bchWalletHash)

        mappedTokens.forEach(token => {
          const assetId = token?.id
          if (!assetId) return
          if (vaultRemovedAssetIds.includes(assetId)) return
          if (hiddenIds.includes(assetId)) return

          // Update balance/metadata if it already exists
          if (assetsId.includes(assetId)) {
            this.$store.commit('assets/updateAssetBalance', { id: assetId, balance: token.balance })
            // If server provides basic metadata, keep it fresh
            this.$store.commit('assets/updateAssetMetadata', {
              id: assetId,
              name: token?.name,
              symbol: token?.symbol,
              decimals: token?.decimals,
              logo: token?.logo || ''
            })
            if (token?.logo) {
              this.$store.commit('assets/updateAssetImageUrl', { assetId, imageUrl: token.logo })
            }
            return
          }

          // Add new asset for tokens not yet in store
          this.$store.commit('assets/addNewAsset', {
            id: assetId,
            name: token?.name,
            symbol: token?.symbol,
            decimals: token?.decimals,
            logo: token?.logo || '',
            balance: token?.balance,
            is_nft: false
          })
          if (token?.logo) this.$store.commit('assets/updateAssetImageUrl', { assetId, imageUrl: token.logo })
          this.$store.commit('assets/moveAssetToBeginning')
        })

        return mappedTokens
      } catch (error) {
        console.error('Error fetching SLP tokens:', error)
        this.allSlpTokensFromAPI = []
        return []
      }
    },
    requestAssetMetadata (asset) {
      const vm = this
      if (!asset || !asset.id) return
      const assetId = asset.id
      if (!vm._pendingTokenMetadataIds) vm._pendingTokenMetadataIds = new Set()
      if (vm._pendingTokenMetadataIds.has(assetId)) return
      vm._pendingTokenMetadataIds.add(assetId)

      const applyMetadata = (metadata) => {
        vm._pendingTokenMetadataIds.delete(assetId)
        if (!metadata) return
        const list = assetId.startsWith('slp/') ? vm.allSlpTokensFromAPI : vm.allTokensFromAPI
        const idx = list.findIndex(token => token && token.id === assetId)
        if (idx === -1) return
        const patch = {}
        if (metadata.name) patch.name = metadata.name
        if (metadata.symbol) patch.symbol = metadata.symbol
        if (metadata.decimals !== undefined && metadata.decimals !== null) patch.decimals = metadata.decimals
        if (metadata.logo) patch.logo = metadata.logo
        if (Object.keys(patch).length) list.splice(idx, 1, { ...list[idx], ...patch })
      }

      if (assetId.startsWith('ct/')) {
        vm.$store.dispatch('assets/getAssetMetadata', assetId)
          .then(metadata => applyMetadata(metadata))
          .catch(err => {
            console.warn(`[HomePage] Failed to fetch metadata for ${assetId}:`, err)
            applyMetadata(null)
          })
      } else if (assetId.startsWith('slp/')) {
        vm.$store.dispatch('assets/updateTokenIcon', { assetId })
          .then(logo => applyMetadata(logo ? { logo } : null))
          .catch(() => applyMetadata(null))
      } else {
        applyMetadata(null)
      }
    },
    async onRefresh (done, skipConnectivity) {
      this.loadCardWithdrawalNotices()
      try {
        // Only the above-the-fold balance/token data gates the pull-to-refresh
        // spinner, so it is dismissed as soon as the visible cards are fresh.
        // onConnectivityChange() already refreshes favorite token balances, so
        // only call the standalone refresh when connectivity handling is skipped
        // (this avoids a duplicate fetchAllTokensFromAPI request).
        const coreTasks = [
          skipConnectivity
            ? this.refreshFavoriteTokenBalances()
            : this.onConnectivityChange(true)
        ]

        // Prices and both transaction lists refresh in the background. They can
        // take several seconds (history + per-token metadata enrichment) and
        // each section keeps its current content visible until fresh data
        // arrives, so they must not keep the spinner on screen.
        this.refreshDisplayedTokenPrices().catch(() => {})
        this.$refs['transaction-list-component']?.getTransactions(1).catch(() => {})
        this.$refs['latest-transactions']?.refresh().catch(() => {})

        // Refresh pending transactions and WalletConnect session requests
        this.$refs['pending-transactions']?.refresh()
        this.$store.dispatch('walletconnect/loadSessionRequests')

        await Promise.allSettled(coreTasks)
      } catch (error) {
        console.error('Error refreshing:', error)
      } finally {
        done()
      }
    },
    executeTxSearch (value) {
      const valueStr = String(value || '')
      // Allow empty or 8-digit decimal
      if (valueStr.length === 0 || valueStr.length === 8) {
        // Convert decimal reference to hex before API call
        const hexRef = valueStr && valueStr.length === 8 ? refToHex(valueStr) : valueStr
        const opts = {txSearchReference: hexRef}
        this.$refs['tx-search'].blur()
        this.$refs['transaction-list-component'].getTransactions(1, opts)
      }
    },
    onFixedSectionResize: debounce(function (size) {
      this.adjustTransactionsDivHeight({ timeout: 50 })
      this.$refs['transaction-list-component']?.computeTransactionsListHeight?.()
    }, 500),
    handleRampNotif (notif) {
      // console.log('Handling Ramp Notification')
      this.$router.push({ name: 'ramp-fiat', query: notif })
    },
    openSupport () {
      this.$router.push({ name: 'app-support', query: { from: 'home' } })
    },
    goToAssetList () {
      this.$router.push({ name: 'asset-list' })
    },
    goToCauldronDex () {
      this.$router.push({ name: 'app-cauldron' })
    },
    openCashInMethods () {
      this.$refs['cash-in-methods']?.show()
    },
    onSelectCashInMethod (method) {
      if (method === 'swap') {
        this.$router.push({ name: 'app-crypto-swap' })
      } else {
        this.$router.push({ name: 'p2p-store', query: { from: 'home' } })
      }
    },
    onBchCardTouchHold (event) {
      if (event?.target?.closest?.('.bch-card-add-btn')) return
      this.showAssetInfo(this.bchAsset)
    },
    async updateTokenMenuPosition () {
      await this.$nextTick()
      this.$refs.tokenMenu.updatePosition()
    },
    adjustTransactionsDivHeight (opts={timeout: 500}) {
      const vm = this
      let timeout = opts?.timeout
      if (Number.isNaN(timeout)) timeout = 500
      setTimeout(() => {
        const fixedSection = vm.$refs?.fixedSection
        if (!fixedSection) return
        
        const sectionHeight = fixedSection.clientHeight
        const clientWidth = document.body.clientWidth
        const elem = vm.$refs.transactionSection
        if (!elem?.style) return

        elem.style.marginTop = `${sectionHeight - 24}px`;
        elem.style.transition = `margin-top 0.25s ease-in-out`;
        elem.style.width = `${clientWidth}px;`
      }, timeout)
    },
    changeNetwork (newNetwork = 'BCH', setAsset) {
      const vm = this
      const prevNetwork = vm.selectedNetwork
      vm.selectedNetwork = newNetwork
      if (prevNetwork !== vm.selectedNetwork) {
        vm.selectedAsset = vm.bchAsset
        if (setAsset?.id && vm.assets.find(asset => asset?.id == setAsset?.id)) {
          vm.selectedAsset = setAsset
        }
        // vm.$refs['transaction-list-component'].resetValues(null, newNetwork, setAsset)
        vm.assets.map(function (asset) {
          return vm.getBalance(asset.id)
        })
        // vm.$refs['transaction-list-component'].getTransactions()
      }
    },
    selectBch (event) {     
      const vm = this
      
      // Check if click is on the dropdown or its menu
      if (event && event.target) {
        const target = event.target
        const isDropdownClick = target.closest('.balance-mode-trigger') ||
                                target.closest('.balance-mode-control')
        
        if (isDropdownClick) {
          return // Don't handle click if it's on the dropdown
        }
      }
      
      // vm.selectedAsset = this.bchAsset
      // vm.getBalance(this.bchAsset.id)
      // vm.txSearchActive = false
      // vm.txSearchReference = ''
      
      // vm.$nextTick(() => {
        // vm.$refs['transaction-list-component'].resetValues(null, null, vm.selectedAsset)
        // vm.$refs['transaction-list-component'].getTransactions()
      // })
      vm.assetClickCounter += 1
      if (vm.assetClickCounter >= 2) {        
        vm.showAssetInfo(this.bchAsset)
        vm.assetClickTimer = setTimeout(() => {
          clearTimeout(vm.assetClickTimer)
          vm.assetClickTimer = null
          vm.assetClickCounter = 0
        }, 600)
      } else {        
        // vm.hideAssetInfo()
        vm.assetClickTimer = setTimeout(() => {          
          if (vm.assetClickCounter === 1) {
            this.$router.push({ name: 'transaction-list', query: { assetID: 'bch' }}) 
          }            
          clearTimeout(vm.assetClickTimer)
          vm.assetClickTimer = null
          vm.assetClickCounter = 0
        }, 600)       
      }

      // this.$router.push({ name: 'transaction-list'})
    },
    toggleManageAssets () {
      const vm = this
      vm.manageAssets = !vm.manageAssets
    },
    getAssetMarketBalance (asset) {
      if (!asset?.id) return ''

      // If BCH and mode includes favorites, return aggregated fiat value
      if (asset.id === 'bch' && this.bchBalanceMode !== 'bch-only') {
        return this.aggregatedFiatValue
      }

      const assetPrice = this.$store.getters['market/getAssetPrice'](asset.id, this.selectedMarketCurrency)
      if (!assetPrice) {
        // For the BCH card, prefer a placeholder while market data is refreshing.
        if (asset.id === 'bch' && (this.isMarketUpdating || (this.pendingCurrencySymbol && this.pendingCurrencySymbol === String(this.selectedMarketCurrency || '').toUpperCase()))) {
          return '—'
        }
        return ''
      }

      let balance = Number(asset.balance || 0)
      const computedBalance = balance * Number(assetPrice)
      this.computeWalletYield()

      return parseFiatCurrency(computedBalance.toFixed(2), this.selectedMarketCurrency)
    },
    showBchPriceChart () {
      this.hideAssetInfo()
      this.$refs['bch-price-chart']?.show()
    },
    showAssetInfo (asset) {
      const vm = this
      vm.assetInfoShown = true
      const assetCheck = setInterval(function () {
        if (asset) {
          vm.$refs['asset-info'].show(asset)
          clearInterval(assetCheck)
        }
      }, 100)
    },
    hideAssetInfo () {
      try {
        this.assetInfoShown = false
        this.$refs['asset-info'].hide()
      } catch {}
    },
    toggleHideBalances () {
      this.hideBalances = !this.hideBalances
    },
    showTransactionDetails (transaction) {
      const vm = this
      vm.hideAssetInfo()
      // const txCheck = setInterval(function () {
      //   if (transaction) {
      //     if (!transaction?.asset) transaction.asset = vm.selectedAsset
      //     vm.$refs.transaction.show(transaction)
      //     vm.hideBalances = true
      //     clearInterval(txCheck)
      //   }
      // }, 100)
    },
    setSelectedAsset(asset) {
      const assetExists = this.assets.find(a => a?.id == asset?.id)
      if (!assetExists) return
      this.$refs['asset-info'].hide()
      this.selectedAsset = asset
      this.getBalance(asset.id)
      // this.$nextTick(() => {
      //   this.$refs['transaction-list-component'].resetValues(null, null, asset)
      //   this.$refs['transaction-list-component'].getTransactions()
      // })
      this.$store.dispatch('assets/getAssetMetadata', asset.id)

      this.$router.push({name: 'transaction-list', query: { assetID: asset.id }})
    },
    getBalance (id) {
      const vm = this
      vm.balanceLoaded = false
      return vm.getBchBalance(id, vm)
    },
    async getBchBalance (id, vm) {
      if (!id) {
        id = vm.selectedAsset.id
      }
      vm.transactionsPageHasNext = false
      const recoveryWalletType = String(id).startsWith('slp/') ? 'slp' : 'bch'
      const recoveryWallet = getWalletByNetwork(vm.wallet, recoveryWalletType)
      const recoveryWalletHash = recoveryWallet?.walletHash || 'unknown'
      const recoveryNetwork = recoveryWallet?.isChipnet ? 'chipnet' : 'mainnet'
      const recoveryKey = recoveryWalletHash === 'unknown'
        ? null
        : `${recoveryWalletHash}:${recoveryNetwork}`
      const storedRecoveryWallet =
        vm.$store.getters['global/getWallet']?.(recoveryWalletType)
      const recoveryLastAddressIndex = Math.max(
        0,
        Number(storedRecoveryWallet?.lastAddressIndex) || 0
      )
      try {
        await updateAssetBalanceOnLoad(id, vm.wallet, vm.$store)
      } catch (error) {
        let subscriptionError = null
        if (error?.response?.status === 404) {
          try {
            const recovery = await withTimeout(recoverWalletOnce(recoveryKey, async () => {
              const subscription = await recoveryWallet?.scanAddresses?.({ startIndex: 0, count: 20 })
              const rawResponses = subscription?.subscriptionResponses
              const responses = Array.isArray(rawResponses)
                ? rawResponses
                : (Array.isArray(rawResponses?.results) ? rawResponses.results : [])
              const responseError =
                responses.find(response => response?.error === 'address_already_owned')?.error ||
                responses.find(response => response?.error)?.error
              const subscribedAny = Array.isArray(rawResponses)
                ? responses.some(response => response?.success === true)
                : subscription?.success === true

              let created = null
              let discovery = null
              if (subscription?.success === true && !subscribedAny) {
                // The v1 address-scan endpoint is a no-op when none of the
                // scanned addresses have history. Subscribe the wallet's
                // current address so it gets a Watchtower wallet row.
                created = await recoveryWallet?.getNewAddressSet?.(recoveryLastAddressIndex)
              }

              if (subscription?.success === true && (created || recoveryLastAddressIndex > 19)) {
                // The initial scan may have missed funded addresses beyond
                // its window; do not let the new wallet row mask them. Scan
                // through the last known index, capped to avoid an unbounded
                // home-screen delay.
                const recoveryGapLimit = Math.max(
                  20,
                  Math.min(recoveryLastAddressIndex + 1, 500)
                )
                try {
                  discovery = await recoveryWallet?.discoverAddresses?.({
                    gapLimit: recoveryGapLimit,
                    maxScans: Math.max(200, recoveryGapLimit + 20)
                  })
                } catch (discoveryError) {
                  console.warn('[Balance] Address discovery failed:', discoveryError)
                }
              }

              return {
                success: subscription?.success === true && (subscribedAny || Boolean(created)),
                error:
                  responseError ||
                  subscription?.error?.response?.data?.error ||
                  subscription?.error?.message ||
                  subscription?.error ||
                  null,
                incomplete:
                  recoveryLastAddressIndex > 500 ||
                  discovery?.hitScanLimit === true,
                scanned: discovery?.scanned || null,
                discovered: discovery
                  ? (discovery.discoveredReceiving?.length || 0) +
                    (discovery.discoveredChange?.length || 0)
                  : null
              }
            }), 30000, 'Wallet recovery timed out')

            if (recovery?.success === true) {
              try {
                await updateAssetBalanceOnLoad(id, vm.wallet, vm.$store)
                if (vm._balanceErrorNotified) {
                  vm._balanceErrorNotified.delete(
                    `${recoveryWalletHash}:${recoveryNetwork}:balance`
                  )
                  if (recovery?.error) {
                    vm._balanceErrorNotified.delete(
                      `${recoveryWalletHash}:${recoveryNetwork}:${recovery.error}`
                    )
                  }
                }
                if (recovery.incomplete && !vm._unmounted) {
                  vm.$q.notify({
                    type: 'warning',
                    message: vm.$t(
                      'ExhaustiveScanIncomplete',
                      {
                        scanned:
                          Number(recovery.scanned) ||
                          Math.min(recoveryLastAddressIndex + 1, 500),
                        total: Number(recovery.discovered) || 0
                      },
                      'Address discovery reached its scan limit. Some addresses may still be unscanned.'
                    ),
                    timeout: 10000
                  })
                }
                return
              } catch (retryError) {
                console.warn('[Balance] Retry after subscription failed:', retryError)
              }
            }
            subscriptionError = recovery?.error || null
          } catch (subscriptionFailure) {
            console.warn('[Balance] Re-subscribe/retry failed:', subscriptionFailure)
          }
        }

        console.warn('[Balance] Failed to load balance:', error)
        const message = subscriptionError === 'address_already_owned'
          ? vm.$t(
            'AddressAlreadyOwned',
            {},
            'This wallet\'s addresses are already registered to another Watchtower wallet. Balance and history cannot be indexed until those addresses are released.'
          )
          : vm.$t('UnableToGetBalance', {}, 'Unable to get balance from server. Please refresh later.')

        if (!vm._balanceErrorNotified) vm._balanceErrorNotified = new Set()
        const notifyKey = `${recoveryWalletHash}:${recoveryNetwork}:${subscriptionError || 'balance'}`
        if (!vm._balanceErrorNotified.has(notifyKey)) {
          vm._balanceErrorNotified.add(notifyKey)
          if (!vm._unmounted) {
            vm.$q.notify({
              type: 'error',
              message,
              timeout: 10000
            })
          }
        }
      } finally {
        vm.balanceLoaded = true
      }
    },
    resetAndRefetchData () {
      this.assets.map((asset) => {
        return this.getBalance(asset.id)
      })
      this.transactions = []
      this.$refs['pending-transactions']?.refresh()
        // this.$refs['transaction-list-component'].getTransactions()
    },
    setTransactionsFilter(value) {
      const transactionsFilters = this.transactionsFilterOpts.map(opt => opt?.value)
      if (transactionsFilters.indexOf(value) >= 0) this.transactionsFilter = value
      else this.transactionsFilter = 'all'

      this.$nextTick(() => {
        this.$refs['transaction-list-component'].resetValues(value)
        this.$refs['transaction-list-component'].getTransactions()
      })
    },
    getChangeAddress (walletType) {
      return this.$store.getters['global/getChangeAddress'](walletType)
    },

    verifyBiometric () {
      const vm = this
      // Authenticate using biometrics before logging the user in
      NativeBiometric.verifyIdentity({
        reason: 'For easy log in',
        title: 'Security Authentication',
        subtitle: 'Verify your account using fingerprint.',
        description: ''
      })
        .then(() => {
          // Authentication successful
          console.log('Successful fingerprint credential')
          setTimeout(() => {
            vm.securityOptionDialogStatus = 'dismiss'
          }, 1000)
        },
        (error) => {
          // Failed to authenticate
          console.log('Verification error: ', error)
          // eslint-disable-next-line no-empty
          if (error.message.includes('Cancel') || error.message.includes('Authentication cancelled')) {
          } else {
            this.verifyBiometric()
          }
        }
        )
    },

    setVerifyDialogAction () {
      const vm = this
      let pinVerificationCount
      pinVerificationCount = vm.$q.localStorage.getItem('pinVerificationCount')
      pinVerificationCount = isNaN(pinVerificationCount) ? 0 : parseInt(pinVerificationCount)
      if (pinVerificationCount % 10 === 0) {
        // Verify PIN every 10th load of this index page
        vm.$q.localStorage.set('pinVerificationCount', pinVerificationCount + 1)
        vm.pinDialogAction = 'VERIFY'
      } else {
        vm.pinDialogAction = 'SKIP'
        vm.$q.localStorage.set('pinVerificationCount', pinVerificationCount + 1)
      }
    },

    verifyOrSetupPIN () {
      const preferredSecurity = this.$store.getters['global/preferredSecurity']
      if (preferredSecurity === 'pin') {
        this.setVerifyDialogAction()
      } else {
        this.setPreferredSecurity('pin')
      }
    },

    checkFingerprintAuthEnabled () {
      NativeBiometric.isAvailable()
        .then(result => {
          if (result.isAvailable !== false) {
            this.securityOptionDialogStatus = 'show'
          } else {
            console.log('Not available: ', result.isAvailable)
            this.verifyOrSetupPIN()
          }
        },
        (error) => {
          console.log('Error: ', error)
          this.verifyOrSetupPIN()
        })
    },
    setPreferredSecurity (auth) {
      this.$store.commit('global/setPreferredSecurity', auth)
      if (auth === 'pin') {
        this.pinDialogAction = 'SET UP'
      } else {
        this.verifyBiometric()
      }
    },

    executeActionTaken (action) {
      if (action !== 'cancel') {
        this.pinDialogAction = ''
        this.securityOptionDialogStatus = 'dismiss'
      } else {
        this.pinDialogAction = ''
      }
    },

    getWallet (type) {
      const wallet = this.$store.getters['global/getWallet'](type)
      // Return wallet if it exists, otherwise return a safe default object
      if (!wallet) {
        // Return a minimal wallet object to prevent errors
        return {
          walletHash: '',
          derivationPath: '',
          xPubKey: '',
          lastAddress: '',
          lastChangeAddress: '',
          lastAddressIndex: 0,
          subscribed: false
        }
      }
      return wallet
    },

    async loadWallets () {
      const vm = this
      const wallet = await cachedLoadWallet('BCH', this.$store.getters['global/getWalletIndex'])
      vm.wallet = markRaw(wallet)

      const storedWalletHash = vm.$store.getters['global/getWallet']('bch').walletHash
      const derivedWalletHash = getWalletByNetwork(vm.wallet, 'bch').walletHash
      
      // console.log('Stored wallet hash:', storedWalletHash)
      // console.log('Derived wallet hash:', derivedWalletHash)
      
      if (storedWalletHash !== derivedWalletHash) {
        console.log('INCONSISTENCY DETECTED!')
        const walletIndex = vm.$store.getters['global/getWalletIndex']
        // console.log('Wallet index:', this.$store.getters['global/getWalletIndex'])
        console.log('Wallet index:', walletIndex)
        this.$store.commit('global/updateCurrentWallet', walletIndex)
        // Sync settings to darkmode and market modules
        this.$store.dispatch('global/syncSettingsToModules')
        // location.reload()
      }

      // COMMENTED OUT SINCE V1 WALLETS ARE ALREADY NOT IN USE
      //
      // if (vm.selectedNetwork === 'BCH') {
      //   // Create change addresses if nothing is set yet
      //   // This is to make sure that v1 wallets auto-upgrades to v2 wallets
      //   const bchChangeAddress = vm.getChangeAddress('bch')
      //   getWalletByNetwork(vm.wallet, 'bch').getNewAddressSet(0).then(function ({ addresses }) {
      //     if (bchChangeAddress.length === 0) {
      //       vm.$store.commit('global/updateWallet', {
      //         type: 'bch',
      //         walletHash: getWalletByNetwork(vm.wallet, 'bch').walletHash,
      //         derivationPath: getWalletByNetwork(vm.wallet, 'bch').derivationPath,
      //         lastAddress: addresses.receiving,
      //         lastChangeAddress: addresses.change,
      //         lastAddressIndex: 0,
      //       })
      //     }
      //   })
      //   const slpChangeAddress = vm.getChangeAddress('slp')
      //   if (slpChangeAddress.length === 0) {
      //     getWalletByNetwork(vm.wallet, 'slp').getNewAddressSet(0).then(function (addresses) {
      //       vm.$store.commit('global/updateWallet', {
      //         type: 'slp',
      //         walletHash: getWalletByNetwork(vm.wallet, 'slp').walletHash,
      //         derivationPath: getWalletByNetwork(vm.wallet, 'slp').derivationPath,
      //         lastAddress: addresses.receiving,
      //         lastChangeAddress: addresses.change,
      //         lastAddressIndex: 0
      //       })
      //     })
      //   }
      // Legacy network-specific wallet initialization removed; handled by BCH wallet
      // deprecated. All network handling for BCH-compatible chains is unified
      // under the BCH wallet implementation.
    },
    async onConnectivityChange (online) {
      const vm = this
      if (online === true) {
        if (!vm.wallet) await vm.loadWallets()

        if (Array.isArray(vm.assets) && vm.assets.length > 0) {
          const selectedAssetExists = vm.assets.find(asset => asset?.id == vm.selectedAsset?.id)
          if (!selectedAssetExists) vm.selectedAsset = vm.bchAsset
        }

        // Fetch favorite tokens from API (includes balances for CashTokens)
        const favoriteRefreshPromise = vm.refreshFavoriteTokenBalances()

        const balancePromise = vm.getBalance(vm.selectedAsset.id)
        // const txFetchPromise = vm.$refs['transaction-list-component'].getTransactions()

        const tokenIconUpdatePromise = vm.$store.dispatch('assets/updateTokenIcons', { all: false })

        return Promise.allSettled([
          balancePromise,
          favoriteRefreshPromise,
          // txFetchPromise,
          tokenIconUpdatePromise,
        ])
      } else {
        vm.balanceLoaded = true
        vm.transactionsLoaded = true
      }
      this.adjustTransactionsDivHeight()
    },
    async refreshFavoriteTokenBalances() {
      const vm = this
      try {
        // Always use API for favorite tokens - never use Vuex store
        // For CashTokens on BCH network, fetch from API (balances already included)
        if (vm.isCashToken) {
          // Add tokens to refreshing array to show skeleton loaders
          const currentFavoriteIds = vm.favoriteTokenIds
          const tokensToRefresh = [...new Set([...currentFavoriteIds, 'bch'])]
          
          tokensToRefresh.forEach(tokenId => {
            if (!vm.refreshingTokenIds.includes(tokenId)) {
              vm.refreshingTokenIds.push(tokenId)
            }
          })

          // Fetch all tokens from API (includes favorites and balances)
          // No need for separate favorites call - allTokensFromAPI includes favorite field
          await vm.fetchAllTokensFromAPI()
          
          // Remove tokens from refreshing array
          tokensToRefresh.forEach(tokenId => {
            const index = vm.refreshingTokenIds.indexOf(tokenId)
            if (index > -1) {
              vm.refreshingTokenIds.splice(index, 1)
            }
          })

          // BCH balance is already fetched by the caller (onConnectivityChange),
          // no need to call getBalance again here.
          return Promise.resolve()
        } else {
          // For SLP, refresh token list from Watchtower and refresh BCH balance.
          await vm.fetchSlpTokensFromServer()
          if (!vm.refreshingTokenIds.includes('bch')) {
            vm.refreshingTokenIds.push('bch')
          }

          // BCH balance is already fetched by the caller (onConnectivityChange),
          // no need to call getBalance again here.
          const index = vm.refreshingTokenIds.indexOf('bch')
          if (index > -1) {
            vm.refreshingTokenIds.splice(index, 1)
          }
          return Promise.resolve()
        }
      } catch (error) {
        console.error('Error refreshing favorite token balances:', error)
        vm.refreshingTokenIds = []
        return Promise.resolve()
      }
    },
    async refreshDisplayedTokenPrices() {
      const vm = this
      try {
        // Refresh prices only for tokens actually displayed in the cards
        // this.assets returns sortedTokens.slice(0, limit) — the visible subset
        const displayedTokenIds = (vm.assets || [])
          .map(token => token.id)
          .filter(id => id && id !== 'bch')

        // Always include BCH (id: 'bch')
        const tokensToRefresh = [...new Set([...displayedTokenIds, 'bch'])]

        // Batch all token IDs into a single API call instead of N individual requests
        await vm.$store.dispatch('market/updateAssetPrices', {
          assetId: tokensToRefresh,
          clearExisting: false
        }).catch(error => {
          console.error('Error refreshing token prices:', error)
        })
      } catch (error) {
        console.error('Error refreshing displayed token prices:', error)
        return Promise.resolve()
      }
    },
    async handleOpenedNotification() {
      const openedNotification = this.$store.getters['notification/openedNotification']

      if(openedNotification) {
        const notificationTypes = this.$store.getters['notification/types']
        if (openedNotification?.data?.type === notificationTypes.MAIN_TRANSACTION) {
          const txid = openedNotification?.data?.txid
          const tokenId = openedNotification?.data?.token_id
          this.findAndOpenTransaction({txid, tokenId, chain: 'BCH' })
        } else if (Object.prototype.hasOwnProperty.call(openedNotification?.data, 'order_id')) {
          this.handleRampNotif(openedNotification?.data)
        }
      }
    },
    async findAndOpenTransaction(data={txid: '', tokenId: '', logIndex: null, chain: 'BCH' }) {
      if (!data) return
      const { txid, tokenId, logIndex, chain } = data

      let transaction = null
      let assetId = ''
      let asset = null
      if (tokenId.split('/')[0] === 'ct') {
        assetId = tokenId
        asset = this.mainchainAssets.find(asset => asset?.id === assetId)
      } else {
        const isToken = tokenId && String(tokenId) !== 'bch'
        const tokenPrefix = 'slp'
        assetId = isToken ? `${tokenPrefix}/${tokenId}` : 'bch'
        const assets = this.mainchainAssets
        asset = isToken ? assets.find(asset => asset?.id === assetId) : this.bchAsset
      }

      transaction = await this.findTransaction({ txid, assetId, logIndex, chain })

      if (!transaction) {
        this.$q.dialog({
          message: 'Transaction not found',
          seamless: true,
          ok: true,
          class: `br-15 pt-card text-bow ${this.getDarkModeClass(this.darkMode)}`
        })
        return
      }

      if (!asset?.id && tokenId.startsWith('ct/')) {
        // Fetch token metadata from cashtokens/fungible API instead of BCMR
        // The API already provides all the metadata we need
        try {
          const tokenCategory = tokenId.split('/')[1]
          const isChipnet = this.$store.getters['global/isChipnet']
          const baseUrl = getWatchtowerApiUrl(isChipnet)
          const { data } = await axios.get(`${baseUrl}/cashtokens/fungible/${tokenCategory}/`)
          
          asset = {
            'id': data.id || tokenId,
            'name': data.name || 'Unknown Token',
            'symbol': data.symbol || '',
            'decimals': parseInt(data.decimals) || 0,
            'logo': data.image_url ? convertIpfsUrl(data.image_url) : '',
            'balance': 0,
            'is_nft': false
          }
          
          this.$store.commit(`assets/addNewAsset`, asset)
          this.$store.commit(`assets/moveAssetToBeginning`)
        } catch (error) {
          console.error('Error fetching token from API:', error)
          // Fallback: if API fails, try BCMR as last resort
          asset = await this.wallet.BCH.getTokenDetails(tokenId.split('/')[1])
          if (asset) {
            this.$store.commit(`assets/addNewAsset`, asset)
            this.$store.commit(`assets/moveAssetToBeginning`)
          }
        }
      }

      if (asset?.id) {
        if (this.selectedNetwork != chain) this.changeNetwork(chain, asset)
        const refetchTxList = this.selectedAsset?.id != asset?.id
        if (refetchTxList) {
          if (asset?.id === 'bch') this.selectBch()
          else this.setSelectedAsset(asset)
        }
      } else {
        transaction.asset = {
          id: assetId,
        }
      }

      // Navigate to transaction detail page instead of opening dialog
      const finalAssetId = String(asset?.id || assetId || 'bch')
      const query = (() => {
        // BCH: no category
        if (finalAssetId === 'bch' || (finalAssetId.startsWith('bch') && !finalAssetId.includes('/'))) {
          return {}
        }
        // Token: extract category from ct/{category} or slp/{category}
        const parts = finalAssetId.split('/')
        if (parts.length === 2 && (parts[0] === 'ct' || parts[0] === 'slp')) {
          return { category: parts[1] }
        }
        return {}
      })()

      if (!transaction.asset && asset) {
        transaction.asset = asset
      }

      // Serialize transaction object to avoid DataCloneError
      const serializedTx = this.serializeTransaction(transaction)

      this.$router.push({
        name: 'transaction-detail',
        params: { txid },
        query,
        state: { tx: serializedTx }
      })
    },
    async findTransaction(data = { chain: 'BCH' }) {
      if (!data) return
      const { txid, assetId } = data
      const transaction = this.transactions?.find?.(tx => (tx?.txid || tx?.tx_hash) === txid)
      if (transaction) return transaction

      const watchtower = new Watchtower()
      let tokenId = ''
      let walletHash = ''
      let apiPath = ''
      if (assetId.split('/')[0] === 'ct') {
        tokenId = assetId.split('/')[1]
        walletHash = this.getWallet('bch')?.walletHash
        apiPath = `history/wallet/${walletHash}/${tokenId}/`
      } else {
        const isToken = assetId !== 'bch'
        tokenId = isToken ? assetId.split('/')[1] : assetId
        walletHash = isToken ? this.getWallet('slp')?.walletHash : this.getWallet('bch')?.walletHash
        apiPath = isToken ? `history/wallet/${walletHash}/${tokenId}/` : `history/wallet/${walletHash}/`
      }

      return watchtower.BCH._api(apiPath, { params: { txids: txid, exclude: 'senders,recipients' } })
        .then(response => {
          return response?.data?.history?.find?.(tx => tx?.txid === txid)
        })
    },
    formatBCHCardBalance (currentDenomination, currentBalance = 0) {
      const balance = currentBalance || this.bchAsset?.balance || 0
      const parsedBCHBalance = parseAssetDenomination(currentDenomination, {
        id: '',
        balance,
        symbol: 'BCH',
        decimals: 0
      }, false, 10)

      if (currentDenomination === this.$t('DEEM')) {
        const commaBalance = parseFloat(parsedBCHBalance).toLocaleString('en-us', {
          minimumFractionDigits: 0,
          maximumFractionDigits: 0
        })
        this.parsedBCHBalance = `${commaBalance} ${currentDenomination}`
      } else {
        this.parsedBCHBalance = parsedBCHBalance
      }
    },
    onDenominationTabSelected (value) {
      this.denominationTabSelected = value
      this.formatBCHCardBalance(value)
    },
    computeWalletYield () {
      if (this.bchAsset.yield) {
        const payloadYield = this.bchAsset.yield[this.selectedMarketCurrency]
        if (payloadYield) {
          this.walletYield = Number(payloadYield.toFixed(2)) === 0.00 || Number(payloadYield.toFixed(2)) === 0
            ? Math.abs(payloadYield)
            : payloadYield
          return
        }
      }
      this.walletYield = null
    },
    async getMainchainTokens () {
      const tokenWalletHashes = [this.getWallet('bch').walletHash, this.getWallet('slp').walletHash]
      const mainchainTokens = []

      for (const tokenWalletHash of tokenWalletHashes) {
        const isCashToken = tokenWalletHashes.indexOf(tokenWalletHash) === 0

        const tokens = await this.$store.dispatch(
          'assets/getMissingAssets',
          {
            isCashToken,
            walletHash: tokenWalletHash,
            includeIgnoredTokens: false
          }
        )

        mainchainTokens.push(...tokens)
      }

      return mainchainTokens
    },
    /**
     * Returns boolean if app update prompt is shown
     */
    async checkVersionUpdate () {
      const vm = this
      const appVer = packageInfo.version

      /// get platform
      let platform = null

      if (vm.$q.platform.is.mobile) {
        platform = 'android'
      }
      if (vm.$q.platform.is.ios) {
        platform = 'ios'
      }
      if (vm.$q.platform.is.bex) {
        platform = 'web'
      }

      if (!platform) return false

      try {
        // fetching version check
        const response = await backend.get(`version/check/${platform}/`)
        if (!response?.data || ('error' in response.data)) return false

        const latestVer = response.data?.latest_version
        const minReqVer = response.data?.min_required_version
        if (!latestVer || !minReqVer) return false

        if (appVer === latestVer) return false

        const openVersionUpdate = this.checkOutdatedVersion(appVer, minReqVer)
        if (!openVersionUpdate) return false

        // open version update dialog
        try {
          sessionStorage.setItem('appUpdateDialogActive', '1')
          sessionStorage.setItem('appUpdateDialogActiveAt', Date.now().toString())
        } catch (_) {}
        // Hold off other home-load dialogs while the update prompt is up.
        blockHomeDialogs('version-update')
        const clearUpdateBlocker = () => {
          unblockHomeDialogs('version-update')
          try { sessionStorage.removeItem('appUpdateDialogActive'); sessionStorage.removeItem('appUpdateDialogActiveAt') } catch (_) {}
        }
        const dlg = this.$q.dialog({
          component: versionUpdate,
          componentProps: {
            data: response.data
          }
        })
        dlg?.onOk?.(clearUpdateBlocker)
        dlg?.onCancel?.(clearUpdateBlocker)
        dlg?.onDismiss?.(clearUpdateBlocker)
        return true
      } catch (error) {
        console.error('Error checking version update:', error)
        return false
      }
    },
    checkOutdatedVersion (appVer, minReqVer) {
      let isOutdated = false
      const appV = appVer.split('.').map(Number)
      const minV = minReqVer.split('.').map(Number)

      for (let i = 0; i < Math.max(appV.length, minV.length); i++) {
        const v1 = appV[i] || 0
        const v2 = minV[i] || 0

        if (v1 < v2) {
          isOutdated = true
          break
        } else if (v1 > v2) {
          isOutdated = false
          break
        } else {
          isOutdated = false
        }
      }
      return isOutdated
    },
    /**
     * Return boolean if security preference is set up
     */
    async checkSecurityPreferenceSetup() {
      const vm = this
      // Read-only (xpub) wallets have no mnemonic/PIN, so skip security setup
      if (this.isReadOnlyWallet) return true
      // Check if preferredSecurity and if it's set as PIN
      const preferredSecurity = this.$store.getters['global/preferredSecurity']
      let forceRecreate = false
      if (preferredSecurity === null) {
        forceRecreate = true
      } else if (preferredSecurity === 'pin') {
        // If using PIN, check if it's 6 digits
        const walletIndex = vm.$store.getters['global/getWalletIndex']
        const mnemonic = await getMnemonic(walletIndex).catch(() => null)
        // getPin also migrates the legacy `pin ${mnemonic}` key to the hashed key
        const pin = await getPin(mnemonic).catch(() => null)
        if (!pin || pin.length < 6) {
          forceRecreate = true
        }
      }
      if (forceRecreate) {
        // Block synchronously (don't wait for the watcher flush) so the backup
        // reminder can't slip in ahead of the security dialog.
        blockHomeDialogs('security-preference')
        this.securityOptionDialogStatus = 'show'
        // await vm.$store.dispatch('global/updateOnboardingStep', 0)
        // vm.$router.push('/accounts?recreate=true')
      }

      return !forceRecreate
    },
    addNewAsset () {
      const vm = this
      vm.$q.dialog({
        // need both in passing props for now for backwards compatibility
        componentProps: {
          network: vm.selectedNetwork,
          darkMode: vm.darkMode,
          isCashToken: vm.isCashToken,
          wallet: vm.wallet,
          currentCountry: vm.currentCountry
        },
        component: AddNewAsset
      }).onOk((asset) => {        
        // vm.assetList = this.assets
        this.$router.push({ name: 'asset-list' })
        // if (asset.data?.id) vm.selectAsset(null, asset.data)
      })
    },
    _releaseBackupDialog () {
      const release = this._backupDialogRelease
      this._backupDialogRelease = null
      if (typeof release === 'function') release()
    },
    dismissAlertForSession () {
      // Store dismissal timestamp in sessionStorage
      // This persists during app runtime but gets cleared when app is fully closed and reopened
      sessionStorage.setItem('backupReminderDismissedTimestamp', Date.now().toString())
      this.alertDismissedForSession = true
      this.showBackupAlert = false
      this._releaseBackupDialog()
    },
    goToBackupPage () {
      this.showBackupAlert = false
      this._releaseBackupDialog()
      this.$router.push('/apps/wallet-backup')
    },
    checkAndShowBackupAlert () {
      // If an app update dialog is active, don't show backup reminder (avoid competing dialogs).
      try {
        if (sessionStorage.getItem('appUpdateDialogActive') === '1') {
          const activeAt = Number(sessionStorage.getItem('appUpdateDialogActiveAt'))
          const maxAgeMs = 10 * 60 * 1000
          // If the flag is stale (e.g. crash / unexpected close), clear it and continue.
          if (!Number.isFinite(activeAt) || Date.now() - activeAt > maxAgeMs) {
            sessionStorage.removeItem('appUpdateDialogActive')
            sessionStorage.removeItem('appUpdateDialogActiveAt')
          } else {
            return
          }
        }
      } catch (_) {}

      // Don't show backup reminders for read-only (xpub) wallets - there is no
      // seed phrase to back up
      if (this.isReadOnlyWallet) {
        this.$store.commit('global/setBackupDialogActive', false)
        return
      }

      // Don't show if lastBackupTimestamp is already set for this wallet (user has confirmed backup)
      // Each wallet is tracked independently
      if (this.lastBackupTimestamp) return

      // Check if user dismissed for this session (app runtime)
      // The dismissal is cleared in App.vue on mount (fresh app start)
      const dismissedTimestamp = sessionStorage.getItem('backupReminderDismissedTimestamp')
      if (dismissedTimestamp) {
        this.alertDismissedForSession = true
        return
      }

      // Check if this is a newly created wallet
      const isNewWallet = this.$route.query.newWallet === 'true'

      if (isNewWallet) {
        // Queue after delay for newly created wallets (4 seconds)
        this.backupAlertTimeout = setTimeout(() => {
          this._queueBackupDialog()
        }, 4000)
      } else {
        // Queue immediately for existing wallets
        this._queueBackupDialog()
      }
    },
    _queueBackupDialog () {
      requestHomeDialog('backup-reminder', (done) => {
        // Re-check at show time in case the wallet was backed up while queued
        if (this.lastBackupTimestamp) return done()
        this._backupDialogRelease = done
        this.showBackupAlert = true
        // Clear the query parameter after showing
        if (this.$route.query.newWallet === 'true') {
          this.$router.replace({ query: {} }).catch(() => {})
        }
      }, 20)
    }
  },

  beforeRouteEnter (to, from, next) {
    next(vm => {
      vm.prevPath = from.path
    })
  },

  unmounted () {
    this._unmounted = true
    this.releaseCardWithdrawalNotice()
    this._unbindBchAddLabelMeasure()
    bus.off('handle-push-notification', this.handleOpenedNotification)
    if (this.backupAlertTimeout) {
      clearTimeout(this.backupAlertTimeout)
    }
    // Release the queue if the backup dialog was still active when leaving.
    this._releaseBackupDialog()
    // Remove the scoped WC2 session_request listener
    if (this._wcSessionRequestHandler) {
      try {
        const wallet = isWalletConnectInitialized() ? getWeb3Wallet() : null
        if (wallet) {
          wallet.off('session_request', this._wcSessionRequestHandler)
          wallet.off('session_request_expire', this._wcSessionRequestHandler)
        }
      } catch (_) {}
      this._wcSessionRequestHandler = null
    }
    // Stop WizardConnect's background buffer check when leaving the home page
    try {
      this.$store.dispatch('wizardconnect/stopPeriodicBufferCheck')
    } catch (_) {}
  },
  created () {
    bus.on('handle-push-notification', this.handleOpenedNotification)
  },
  beforeMount () {
    const vm = this

    // Removed PayHero theme icon customization
    vm.settingsButtonIcon = 'settings'
    vm.assetsCloseButtonColor = 'color: #3B7BF6;'

  },
  async mounted () {
    // Fresh home page load: allow one home-load dialog at a time again.
    resetHomeDialogQueue()
    try {
      const vm = this
      let walletLoadPromise
      if (navigator.onLine) {
        walletLoadPromise = vm.onConnectivityChange(true)
      } else {
        walletLoadPromise = vm.loadWallets()
      }
      // Wait for wallet loading to complete (with timeout to prevent hanging)
      // onConnectivityChange() already calls refreshFavoriteTokenBalances() which calls fetchAllTokensFromAPI()
      // so we don't need to call it again, avoiding duplicate API calls
      await Promise.race([ asyncSleep(500), walletLoadPromise ])

      // IMPORTANT: Check for version update BEFORE backup reminder.
      // If update dialog is shown, do not show backup reminder (avoid competing dialogs).
      const updatePromptShown = await this.checkVersionUpdate()
      if (!updatePromptShown) {
        await this.checkSecurityPreferenceSetup()
      }

      // Only handle notifications that were just received
      const openedNotification = this.$store.getters['notification/openedNotification']
      if (openedNotification?.id) {
        this.handleOpenedNotification()
      }


      // Note: No need to fetch metadata from BCMR indexer here because
      // the cashtokens/fungible endpoint already provides all the metadata
      // (name, symbol, decimals, image_url) which is used to update the store

      // Note: fetchAllTokensFromAPI() is already called by refreshFavoriteTokenBalances()
      // in onConnectivityChange() when online, so we don't need to call it again here
      // to avoid duplicate API calls. If offline, loadWallets() handles loading from cache.

      // check if newly-received token is already stored in vuex store,
      // if not, then add it to the very first of the list
      try {
        const assets = vm.$store.getters['assets/getAssets'] || []
        const walletIndex = vm.$store.getters['global/getWalletIndex']
        const removedAssetIdsGetter = vm.$store.getters['assets/getRemovedAssetIds']
        const vaultRemovedAssetIds = removedAssetIdsGetter?.[walletIndex]?.removedAssetIds ?? []
        const bchWalletHash = vm.wallet?.BCH?.walletHash || vm.wallet?.bch?.walletHash || ''
        const hiddenIds = getHiddenAssetIds(bchWalletHash)
        const assetsId = assets.map(a => a.id)

        if (vm.isCashToken) {
          // For CashTokens, only register the initially visible cards (the first
          // N, favorites first). The remaining tokens stay out of the store on
          // home load and are registered on demand by the screens that need them
          // (e.g. "View All", send/receive).
          const visibleTokens = (vm.assets || [])
            .slice(0, INITIAL_VISIBLE_TOKEN_COUNT)
            .filter(token =>
              token?.id &&
              !assetsId.includes(token.id) &&
              !vaultRemovedAssetIds.includes(token.id) &&
              !hiddenIds.includes(token.id)
            )

          visibleTokens.forEach(token => {
            // Convert API token format to asset format expected by addNewAsset
            vm.$store.commit('assets/addNewAsset', {
              id: token.id,
              name: token.name,
              symbol: token.symbol,
              decimals: token.decimals,
              logo: token.logo,
              balance: token.balance,
              is_nft: false
            })
            vm.$store.commit('assets/moveAssetToBeginning')
          })
        } else {
          // For SLP tokens, fetch directly from Watchtower.
          // `fetchSlpTokensFromServer()` already normalizes and merges tokens into the store.
          await vm.fetchSlpTokensFromServer()
        }
      } catch (error) {
        console.error('Error loading tokens:', error)
      }

      // Fetch prices for all favorite tokens + BCH using unified API
      // Only show loading if price is not already available
      try {
        const existingBchPrice = vm.$store.getters['market/getAssetPrice']('bch', vm.selectedMarketCurrency)
        if (!existingBchPrice) {
          vm.loadingBchPrice = true
        }
        vm.refreshDisplayedTokenPrices()
          .then(() => {
            vm.loadingBchPrice = false
          })
          .catch(() => {
            vm.loadingBchPrice = false
          })
      } catch (error) {
        console.error('Error refreshing token prices:', error)
        vm.loadingBchPrice = false
      }

      try {
        vm.computeWalletYield()
      } catch (error) {
        console.error('Error computing wallet yield:', error)
      }

      // Load WalletConnect session requests for pending transactions display
      try {
        vm.$store.dispatch('walletconnect/loadSessionRequests')
      } catch (error) {
        console.error('Error loading WalletConnect session requests:', error)
      }

      // Register a scoped `session_request` handler on the WC2 singleton so
      // inbound dApp requests refresh the Pending section while the home page
      // is active. This (and the WalletConnect page's own handler) are the
      // only places the handler runs — it is NOT global at boot, so other
      // pages don't pay the refresh cost.
      try {
        const wallet = isWalletConnectInitialized() ? getWeb3Wallet() : null
        if (wallet) {
          vm._wcSessionRequestHandler = () => {
            vm.$store.dispatch('walletconnect/loadSessionRequests').catch(() => {})
          }
          wallet.on('session_request', vm._wcSessionRequestHandler)
          wallet.on('session_request_expire', vm._wcSessionRequestHandler)
        }
      } catch (error) {
        console.error('Error registering WC session_request listener on home page:', error)
      }

      // Initialize WizardConnect so its manager listeners catch pending sign
      // requests and surface them in the Pending section. Scoped to the home
      // page (and the wizard-connect page) rather than running globally at boot.
      try {
        vm.$store.dispatch('wizardconnect/init')
      } catch (error) {
        console.error('Error initializing WizardConnect:', error)
      }

      // Set loading to false after initial mount operations complete
      // If assets exist, the watcher will handle it, otherwise set it after a delay
      this.$nextTick(() => {
        if (this.assets.length === 0) {
          // If no assets, still mark as loaded after a brief delay
          setTimeout(() => {
            this.isLoadingAssets = false
          }, 500)
        }
      })

      // Check and show backup reminder alert
      if (!updatePromptShown) {
        this.checkAndShowBackupAlert()
        // Auto-run home tour only after backup is confirmed.
        this._maybeAutoStartHomeTourAfterBackup()
      }
      this.$nextTick(() => this._bindBchAddLabelMeasure())
    } catch (error) {
      console.error('Error in mounted hook:', error)
      // Ensure loading state is reset even on error
      this.isLoadingAssets = false
      this.loadingBchPrice = false
    } finally {
      // Always refresh the latest transactions independently so a failure in the
      // mount flow above cannot leave the home section stale.
      try {
        if (this.$refs['latest-transactions']) {
          await this.$refs['latest-transactions'].refresh()
        }
        this.$refs['pending-transactions']?.refresh()
      } catch (error) {
        console.error('Error refreshing latest transactions on mount:', error)
      }
    }
  },
}
</script>

<style lang="scss" scoped>
  :global(.home-tour-overlay) {
    position: fixed;
    inset: 0;
    z-index: 99999;
  }

  :global(.home-tour-scrim) {
    position: fixed;
    background: rgba(0, 0, 0, 0.55);
    /* Blur underlying content to emphasize the highlighted element */
    backdrop-filter: blur(6px);
    -webkit-backdrop-filter: blur(6px);
    pointer-events: none;
  }

  :global(.home-tour-highlight) {
    position: fixed;
    border-radius: 14px;
    border: 2px solid rgba(255, 255, 255, 0.75);
    pointer-events: none;
  }

  /* Pulse/glow to emphasize the current highlighted target */
  :global(.home-tour-highlight)::after {
    content: '';
    position: absolute;
    inset: -6px;
    border-radius: 16px;
    pointer-events: none;
    /* Keep border always visible; animate glow intensity only */
    border: 2px solid rgba(59, 123, 246, 0.95);
    box-shadow: 0 0 10px 1px rgba(59, 123, 246, 0.25);
    animation: homeTourGlow 1.6s ease-in-out infinite;
  }

  @keyframes homeTourGlow {
    0% {
      box-shadow:
        0 0 10px 1px rgba(59, 123, 246, 0.22),
        0 0 0 0 rgba(59, 123, 246, 0);
    }
    50% {
      box-shadow:
        0 0 18px 3px rgba(59, 123, 246, 0.38),
        0 0 34px 10px rgba(59, 123, 246, 0.18);
    }
    100% {
      box-shadow:
        0 0 10px 1px rgba(59, 123, 246, 0.22),
        0 0 0 0 rgba(59, 123, 246, 0);
    }
  }

  :global(.home-tour-tooltip) {
    position: fixed;
    width: min(320px, calc(100vw - 24px));
    padding: 12px 14px;
    border-radius: 14px;
    z-index: 100000;
  }

  /* Hide scrollbar completely on all platforms */
  #app-container {
    padding-bottom: 30px; // Increased bottom padding to ensure clickable elements near the bottom are visible and clickable
    
    &::-webkit-scrollbar {
      display: none !important;
      width: 0 !important;
      height: 0 !important;
      -webkit-appearance: none !important;
    }
    -ms-overflow-style: none !important;
    scrollbar-width: none !important;
    -webkit-overflow-scrolling: touch !important;
  }

  /* Show the pull-to-refresh spinner in the middle of the viewport instead of
     at the top edge (where it is mostly hidden behind the header). The puller
     is translated down by 20px while refreshing, so offset by its own height to
     land its center at 50% of the viewport. */
  :deep(.q-pull-to-refresh__puller-container) {
    top: calc(50% - 40px) !important;
  }

  #bch-card {
    position: relative;
    margin: 0px 20px 10px 20px;
    border-radius: 15px;
    height: 108px;
    .bch-skeleton {
      height: 53px;
      width: 100%
    }

    // Prevent the BCH card from growing/overflowing when strings are long.
    // Keep layout stable: text truncates, controls stay on one line, logo remains centered.
    .bch-balance-text,
    .bch-fiat-text {
      display: block;
      max-width: 100%;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .bch-card-controls {
      width: 100%;
      gap: 6px;
      justify-content: space-between;
      min-width: 0;

      > div {
        min-width: 0;
      }

      .balance-mode-control {
        display: inline-flex;
        flex-direction: row;
        align-items: center;
        flex-wrap: nowrap;
      }

      .balance-mode-trigger {
        min-height: 24px;
        max-width: 180px;
        .text-caption {
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }
      }
    }

    .bch-card-add-btn {
      flex: 0 0 auto;
      width: 100%;
      max-width: 100%;
      height: auto;
      min-height: 21px;
      padding: 1px 5px;
      font-size: 10px;
      font-weight: 600;
      letter-spacing: 0;
      line-height: 1.15;
      color: #1c2833;
      background: #fff;
      border: none;
      border-radius: 11px;
      box-shadow: 0 2px 6px rgba(0, 0, 0, 0.18);
      transition: transform 0.15s ease, box-shadow 0.15s ease;

      &:hover,
      &:focus-visible {
        box-shadow: 0 4px 10px rgba(0, 0, 0, 0.24);
      }

      &:active {
        transform: scale(0.96);
      }

      :deep(.q-btn__content) {
        display: flex;
        flex-direction: row;
        flex-wrap: nowrap;
        align-items: center;
        justify-content: center;
        gap: 3px;
        width: 100%;
        min-width: 0;
      }

      .bch-card-add-btn-plus {
        display: inline-flex;
        flex: 0 0 auto;
        align-items: center;
        justify-content: center;
        width: 13px;
        height: 13px;
        border-radius: 50%;
        background: rgba(28, 40, 51, 0.1);

        svg {
          display: block;
          width: 8px;
          height: 8px;
          overflow: visible;
        }
      }

      .bch-card-add-btn-label {
        display: block;
        flex: 0 1 auto;
        width: auto;
        min-width: 0;
        overflow: hidden;
        text-align: left;
        font-size: 10.5px;
        line-height: 1.15;
        white-space: nowrap;

        &.is-overflowing .bch-card-add-btn-label-text {
          animation: bch-add-btn-marquee var(--marquee-duration, 4s) ease-in-out infinite alternate;
        }
      }

      @media (prefers-reduced-motion: reduce) {
        .bch-card-add-btn-label.is-overflowing {
          text-overflow: ellipsis;
        }

        .bch-card-add-btn-label.is-overflowing .bch-card-add-btn-label-text {
          animation: none;
        }
      }

      .bch-card-add-btn-label-text {
        display: inline-block;
        white-space: nowrap;
      }
    }

    @keyframes bch-add-btn-marquee {
      from {
        transform: translateX(0);
      }
      to {
        transform: translateX(var(--marquee-shift, 0px));
      }
    }

    // Ensure the horizontal section stretches to full card height so centering works reliably.
    .q-card__section--horiz {
      height: 100%;
      align-items: stretch;
    }

    .bch-card-icon {
      flex: 0 0 auto;
      flex-wrap: nowrap;
      width: clamp(84px, 24vw, 104px);
      min-width: 84px;
      height: 100%;
      gap: 10px;
      align-items: center !important;
      justify-content: center !important;
    }

    .bch-card-icon .asset-icon {
      // Override inline height="75px" with a responsive clamp; leaves room for the add button below.
      height: clamp(36px, 11vw, 48px) !important;
      width: auto;
      max-width: 100%;
      object-fit: contain;
      display: block; // avoid baseline alignment quirks
    }
  }
  .fixed-container {
    
    top: 0 !important;
    right: 0;
    left: 0;

  }
  .transaction-row {
    position: fixed;
    margin-top: 355px;
    width: 100%;
  }
  .transaction-container {
    overflow: hidden;
    border-top-left-radius: 36px;
    border-top-right-radius: 36px;
    margin-top: 24px;
  }
  .transaction-wallet {
    font-size: 20px;
  }
  .btn-all {
    margin-left: 0px;
  }
  .btn-custom {
    height: 40px;
    width: 32%;
    border-radius: 20px;
    border: none;
    background-color: transparent;
    outline:0;
    cursor: pointer;
    transition: .2s;
    font-weight: 500;
  }
  .btn-transaction {
    font-size: 16px;
    background-color: rgb(242, 243, 252);
    border-radius: 24px;
    padding: 4px;
    padding-left: 2px;
    padding-right: 2px;
  }
  .q-tab__content {
    display: flex;
    align-items: center;
  }
  .q-tab__icon {
    font-size: 14px !important;
  }
  .token-menu {
    position: fixed;
    left: 0;
    &.token-menu-list {
      min-width: 100px;
    }
  }
  .yield-container {
    margin-top: 5px;
    background-color: #ecf3f3;
    .yield {
      padding-right: 5px;
      &.positive {
        color: $green-5;
      }
      &.negative {
        color: $red-5;
      }
    }
  }
  .cash-in {
    background-color: #ECF3F3;
    color: #3b7bf6;
  }
  .readonly-banner {
    border-radius: 12px;

    &.dark {
      background: rgba(255, 255, 255, 0.06);
    }

    &.light {
      background: rgba(255, 255, 255, 0.35);
    }
  }
</style>

<style lang="scss">
.q-notifications__list--bottom {
  margin-bottom: 70px;
}
</style>
