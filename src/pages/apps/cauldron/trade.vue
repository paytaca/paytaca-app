<template>
  <q-pull-to-refresh
    id="app-container"
    :class="getDarkModeClass(darkMode)"
    :style="{ paddingBottom: bottomPadding }"
    @refresh="refreshPage"
  >
    <HeaderNav
      title="DEX"
      :backnavpath="backNavPath"
      class="apps-header"
    />

    <div class="q-pa-md text-bow" :class="getDarkModeClass(darkMode)">
      <CauldronHeaderMenu class="q-mb-md" />
      <!-- Success Display -->
      <div v-if="completedTradeData.txid" class="q-mb-md">
        <q-card class="br-15 pt-card-2" :class="getDarkModeClass(darkMode)">
          <q-card-section class="text-center">
            <q-icon size="70px" name="check_circle" color="green-5" />
            <div class="text-h6 q-mt-md q-mb-sm">{{ $t('TradeSuccessful') }}</div>
            
            <!-- Swapped Amounts -->
            <div class="q-mt-md q-mb-md">
              <div v-if="completedTradeData.tradeType === 'token-buy'" class="text-body1">
                <div class="q-mb-xs">
                  <span class="text-weight-bold">{{ formatAmount(completedTradeData.unitsSold, 8) }}</span> BCH
                </div>
                <div class="text-grey">→</div>
                <div class="q-mt-xs">
                  <span class="text-weight-bold">{{ formatAmount(completedTradeData.unitsBought, completedTradeData.tokenData.decimals) }}</span> {{ completedTradeData.tokenData.symbol }}
                </div>
              </div>
              <div v-else class="text-body1">
                <div class="q-mb-xs">
                  <span class="text-weight-bold">{{ formatAmount(completedTradeData.unitsSold, completedTradeData.tokenData.decimals) }}</span> {{ completedTradeData.tokenData.symbol }}
                </div>
                <div class="text-grey">→</div>
                <div class="q-mt-xs">
                  <span class="text-weight-bold">{{ formatAmount(completedTradeData.unitsBought, 8) }}</span> BCH
                </div>
              </div>
            </div>

            <!-- Transaction ID -->
            <div class="q-mt-md">
              <div class="text-grey text-weight-medium text-caption q-mb-sm text-center">{{ $t('TransactionId') }}</div>
              <div 
                class="txid-container q-mx-auto"
                :class="getDarkModeClass(darkMode)"
                @click="copyTxid(completedTradeData?.txid)"
                style="cursor: pointer; max-width: 300px; padding: 8px 16px; border-radius: 8px; background: rgba(0,0,0,0.05); display: flex; align-items: center; justify-content: center; gap: 8px;"
              >
                <span class="txid-text">
                  {{ completedTradeData.txid.slice(0, 8) }}...{{ completedTradeData.txid.slice(-8) }}
                </span>
                <q-icon name="content_copy" size="18px" class="copy-icon" />
              </div>
              
              <!-- Explorer Link -->
              <div class="view-explorer-container q-mt-sm">
                <a
                  class="view-explorer-link"
                  :class="getDarkModeClass(darkMode)"
                  :href="explorerLink"
                  target="_blank"
                  style="display: inline-flex; align-items: center; text-decoration: none; font-size: 15px; font-weight: 500; padding: 8px 16px; border-radius: 8px; color: var(--q-primary);"
                >
                  <q-icon name="open_in_new" size="16px" class="q-mr-xs" />
                  {{ $t('ViewInExplorer') }}
                </a>
              </div>
            </div>

            <!-- New Swap Button -->
            <div class="q-mt-md text-center">
              <q-btn
                :label="$t('NewSwap')"
                no-caps
                unelevated
                class="button glassmorphic-button"
                :class="getDarkModeClass(darkMode)"
                @click="resetTrade"
              />
            </div>
          </q-card-section>
        </q-card>
      </div>

      <!-- Swap Interface -->
      <div v-else>
        <q-card class="br-15 pt-card-2" :class="getDarkModeClass(darkMode)">
          <q-card-section>
            <!-- Resolving default token: show swap-shaped skeleton so no intermediate UI flashes -->
            <div v-if="loadingSelectedToken" class="swap-stack" aria-busy="true">
              <div class="swap-panel" :class="getDarkModeClass(darkMode)" :style="{ order: 1 }">
                <div class="swap-panel-header">
                  <q-skeleton type="text" width="56px" />
                  <q-skeleton type="text" width="96px" />
                </div>
                <div class="swap-panel-body">
                  <q-skeleton type="rect" width="84px" height="26px" class="br-4" />
                  <q-skeleton type="text" width="130px" height="2em" />
                </div>
              </div>
              <div class="swap-arrow-wrapper" :style="{ order: 2 }">
                <q-btn icon="swap_vert" round unelevated color="primary" disable />
              </div>
              <div class="swap-panel" :class="getDarkModeClass(darkMode)" :style="{ order: 3 }">
                <div class="swap-panel-header">
                  <q-skeleton type="text" width="56px" />
                  <q-skeleton type="text" width="96px" />
                </div>
                <div class="swap-panel-body">
                  <q-skeleton type="rect" width="84px" height="26px" class="br-4" />
                  <q-skeleton type="rect" height="56px" class="br-4" />
                </div>
              </div>
            </div>

            <!-- No token selected (fallback) -->
            <div v-else-if="!selectedToken" class="q-mb-md">
              <div class="text-caption text-grey q-mb-xs">{{ $t('SelectToken') }}</div>
              <q-btn
                :label="$t('SelectToken')"
                no-caps
                outline
                class="full-width"
                color="primary"
                @click="showTokenDialog = true"
              />
            </div>

            <template v-if="selectedToken">
              <!-- Price Display -->
              <div v-if="!updatingPool" class="q-mb-md text-center text-caption text-grey">
                <template v-if="isBuyingToken">
                  1 {{ tokenSymbol }} ≈ {{ formattedPrice }} BCH
                </template>
                <template v-else>
                  1 BCH ≈ {{ formattedPrice }} {{ tokenSymbol }}
                </template>
                <template v-if="useFilteredPools" class="q-mt-xs">
                  <q-icon 
                    name="info" 
                    size="1.5em"
                    color="primary"
                    :class="getDarkModeClass(darkMode)"
                  />
                  <q-menu class="filtered-pools-tooltip pt-card-2 text-bow q-pa-sm" :class="getDarkModeClass(darkMode)">
                    <div class="q-mb-xs"><strong>{{ $t('UsingOptimizedLiquidity') }}</strong></div>
                    {{ $t('UsingOptimizedLiquidityTooltip') }}
                  </q-menu>
                </template>
              </div>
              <div v-else class="q-mb-md text-center text-caption text-grey">
                {{ $t('UpdatingLiquidity') }}
                <q-spinner size="1.5em" color="primary" /> 
              </div>
  
              <div v-if="guanacoReserves > 0n" class="q-mb-md text-center text-caption">
                {{ $t('GuanacoPoolReserves', { amount: formatAmount(guanacoReserves, 8) }) }}
              </div>

              <!-- Familiar swap layout: BCH ⇄ token panels with flip arrow -->
              <div class="swap-stack">
                <!-- BCH panel (fixed asset). You pay it when buying, receive it when selling -->
                <div class="swap-panel" :class="getDarkModeClass(darkMode)" :style="{ order: isBuyingToken ? 1 : 3 }">
                  <div class="swap-panel-header">
                    <span class="swap-panel-title">{{ isBuyingToken ? $t('YouPay') : $t('YouReceive') }}</span>
                    <span class="swap-panel-balance">{{ $t('Balance') }}: {{ formatAmount(bchBalanceSats, 8) }} BCH</span>
                  </div>
                  <div class="swap-panel-body">
                    <div class="asset-chip asset-chip-static">
                      <img src="/bch-logo.png" height="26" class="asset-chip-icon q-mr-sm" />
                      <span class="asset-chip-symbol">BCH</span>
                    </div>
                    <div class="swap-amount" @click="activateAmountField('bch')">
                      <q-skeleton
                        v-if="updatingPool || !isLiquidityAvailable"
                        type="rect"
                        height="56px"
                        class="br-4"
                      />
                      <CustomInput
                        v-else
                        ref="bchInputRef"
                        :no-keyboard="true"
                        :show-label="false"
                        :model-value="bchInputString"
                        @update:model-value="updateBchInput($event)"
                        @keyboard-state-change="onBchKeyboardStateChange"
                        input-symbol="BCH"
                        :decimal-obj="bchDecimalObj"
                        :asset="bchAsset"
                        :disable="isSwapping || updatingPool"
                      />
                    </div>
                  </div>
                </div>

                <!-- Flip direction -->
                <div class="swap-arrow-wrapper" :style="{ order: 2 }">
                  <q-btn
                    icon="swap_vert"
                    round
                    unelevated
                    color="primary"
                    :disable="updatingPool"
                    @click="toggleSupplyMode"
                  />
                </div>

                <!-- Token panel (dropdown). Receive it when buying, pay it when selling -->
                <div class="swap-panel" :class="getDarkModeClass(darkMode)" :style="{ order: isBuyingToken ? 3 : 1 }">
                  <div class="swap-panel-header">
                    <span class="swap-panel-title">{{ isBuyingToken ? $t('YouReceive') : $t('YouPay') }}</span>
                    <span class="swap-panel-balance">
                      {{ $t('Balance') }}:
                      {{ formatAmount(selectedTokenBalance, selectedToken?.bcmr?.token?.decimals || 0) }}
                      {{ isNaN(selectedToken?.bcmr?.token?.decimals) ? $t('Tokens') : tokenSymbol }}
                    </span>
                  </div>
                  <div class="swap-panel-body">
                    <q-btn flat dense no-caps class="asset-chip" @click="showTokenDialog = true">
                      <img
                        :key="tokenData?.token_id"
                v-if="tokenData?.token_id"
                        :src="getTokenImage(tokenData.bcmr?.uris?.icon, tokenData.token_id)"
                        height="26"
                        class="asset-chip-icon q-mr-sm"
                        @error="onImgError($event, tokenData.token_id)"
                @load="$event.currentTarget.style.display = ''"
                      />
                      <span class="asset-chip-symbol">{{ tokenSymbol || $t('Unknown') }}</span>
                      <q-icon name="expand_more" size="18px" class="q-ml-xs" />
                    </q-btn>
                    <div class="swap-amount" @click="activateAmountField('token')">
                      <q-skeleton
                        v-if="updatingPool || !isLiquidityAvailable"
                        type="rect"
                        height="56px"
                        class="br-4"
                      />
                      <CustomInput
                        v-else
                        ref="customInputRef"
                        :no-keyboard="true"
                        :show-label="false"
                        :model-value="amountInputString"
                        @update:model-value="updateAmountInput($event)"
                        @keyboard-state-change="onKeyboardStateChange"
                        :input-symbol="amountInputSymbol"
                        :decimal-obj="amountInputDecimalObj"
                        :asset="amountInputAsset"
                        :disable="isSwapping || updatingPool"
                      />
                    </div>
                  </div>
                  <div v-if="formattedMaxAmount" class="row items-center justify-end">
                    <q-btn
                      flat
                      dense
                      no-caps
                      class="max-button"
                      :class="getDarkModeClass(darkMode)"
                      @click="updateAmountInput(formattedMaxAmount)"
                    >
                      {{ $t('Max') }}: {{ formattedMaxAmount }} {{ amountInputSymbol }}
                    </q-btn>
                  </div>
                </div>
              </div>
  
              <div
                v-if="tradeResultError"
                class="insufficient-balance-alert q-mb-md"
                :class="getDarkModeClass(darkMode)"
              >
                <q-icon name="info" size="16px" class="q-mr-xs" />
                <span class="insufficient-balance-text">{{ tradeResultError }}</span>
              </div>
  
              <div v-if="split" class="q-mt-md text-caption">
                <div>{{ $t('SwapSplitByBch', {}, 'Swap split by BCH amount') }}</div>
                <div class="dex-share-track q-my-xs" aria-hidden="true">
                  <span :style="{ width: split.guanaco + '%' }" />
                </div>
                <div class="dex-share-legend">
                  <span>Guanaco <strong>{{ split.guanaco }}%</strong></span>
                  <span>Cauldron <strong>{{ split.cauldron }}%</strong></span>
                </div>
              </div>

              <!-- Fees -->
              <div v-if="activeAmountUnits > 0n && selectedToken" class="q-mt-md">
                <div class="row items-center justify-between text-caption text-grey">
                  <div>{{ $t('TradeFee') }}</div>
                  <q-skeleton
                    v-if="updatingPool || isRecomputingTrade || !tradeResult || !tradeResult.summary"
                    type="text"
                    width="80px"
                    style="height: 1.5em;"
                  />
                  <div v-else>{{ tradeFee }} BCH</div>
                </div>
                <div class="row items-center justify-between text-caption text-grey">
                  <div class="row items-center">
                    <span>{{ $t('PlatformFee') }}</span>
                    <q-icon
                      name="info"
                      size="16px"
                      class="q-ml-xs cursor-pointer"
                      @click="showPlatformFeeInfo"
                    />
                  </div>
                  <q-skeleton
                    v-if="updatingPool || isRecomputingTrade || !tradeResult || !tradeResult.summary"
                    type="text"
                    width="80px"
                    style="height: 1.5em;"
                  />
                  <div v-else>{{ platformFeeBch }} BCH</div>
                </div>
                <div class="row items-center justify-between text-caption text-grey">
                  <div>{{ $t('TransactionFee') }}</div>
                  <q-skeleton
                    v-if="updatingPool || isRecomputingTrade || !tradeResult || !tradeResult.summary"
                    type="text"
                    width="80px"
                    style="height: 1.5em;"
                  />
                  <div v-else>{{ estimateTransactionFee }} BCH</div>
                </div>
              </div>

              <!-- Insufficient Balance Message - Always show when applicable -->
              <div
                v-if="showInsufficientBalance && tradeResult && tradeResult.summary && activeAmountUnits > 0n && selectedToken"
                class="insufficient-balance-alert q-my-sm"
                :class="getDarkModeClass(darkMode)"
              >
                <q-icon name="info" size="16px" class="q-mr-xs" />
                <span class="insufficient-balance-text">{{ insufficientBalanceMessage }}</span>
              </div>

              <!-- Summary amount mismatch: short message + expandable detailed explanation -->
              <div
                v-if="summaryAmountMismatch"
                class="summary-mismatch-alert q-my-sm q-pa-sm"
                :class="getDarkModeClass(darkMode)"
              >
                <q-icon name="info" size="16px" class="q-mr-xs summary-mismatch-icon" />
                <div class="summary-mismatch-content">
                  <span class="summary-mismatch-text">{{ summaryAmountMismatch.shortMessage }}</span>
                  <q-expansion-item
                    :label="$t('CauldronRoundingLearnMore')"
                    expand-icon-class="summary-mismatch-expand-icon"
                    class="summary-mismatch-expansion q-pl-none"
                    dense
                    :content-class="getDarkModeClass(darkMode)"
                  >
                    <div class="summary-mismatch-detailed text-body2 q-pt-xs">{{ summaryAmountMismatch.detailedMessage }}</div>
                  </q-expansion-item>
                </div>
              </div>

              <!-- Swap Button (in keyboard-slide panel) -->
            </template>
          </q-card-section>
          <div class="row justify-center q-mb-md text-grey-6">
            <span>{{ $t('PoweredBy') }} {{ $store.getters['global/isChipnet'] ? 'Cauldron' : 'Guanaco · Cauldron' }}</span>
          </div>
        </q-card>

        <!-- Token Selection Dialog -->
        <TokenSelectDialog
          ref="tokenSelectDialog"
          swap-markets
          v-model="showTokenDialog"
          @select-token="selectToken"
        />
      </div>
    </div>

    <KeyboardSlidePanel
      :panel-visible="panelVisible"
      :keyboard-state="keyboardState"
      hide-check-key
      @addKey="onAddKey($event)"
      @makeKeyAction="onMakeKeyAction($event)"
      @backPressed="keyboardState = 'dismiss'"
    >
      <template #slide>
        <DragSlide
          disable-absolute-bottom
          :text="$t('Swap')"
          :disable="!slideReady || !hasSufficientBalance || isSwapping"
          @swiped="securityCheck"
        />
      </template>
    </KeyboardSlidePanel>
  </q-pull-to-refresh>
</template>
<script>
// import { getMockPoolTracker, mockFetchTokensList } from 'src/wallet/cauldron/mock';
import { broadcastDexTransaction } from 'src/utils/crypto'
import { MultiCauldronPoolTracker } from 'src/wallet/cauldron/pool-tracker';
import { fetchSwapMarkets, resolveSwapMarket } from 'src/wallet/cauldron/tokens';
import { decimalToSwapUnits, attemptTrade, createInputAndOutput, getEntriesSize, adjustSupply, adjustDemand, testTradeResult, buildSwapTransaction, protocolTotal, liquiditySplit } from 'src/wallet/cauldron/transact';
import { selectFundingUtxos, watchtowerUtxosToSpendableCoins } from 'src/wallet/cauldron/utils';

import { getDarkModeClass } from 'src/utils/theme-darkmode-utils'
import { getExplorerLink } from 'src/utils/send-page-utils'
import { hexToRef } from 'src/utils/reference-id-utils'
import { useCauldronValueFormatters } from 'src/composables/cauldron/ui-helpers';
import { ExchangeLab } from '@cashlab/cauldron';
import { binToHex } from '@bitauth/libauth';
import { debounce, useQuasar } from 'quasar';
import { useI18n } from 'vue-i18n';
import { useStore } from 'vuex'
import { reactive, ref, computed, defineComponent, watch, onMounted, onUnmounted, nextTick } from "vue";
import HeaderNav from 'src/components/header-nav'
import SecurityCheckDialog from 'src/components/SecurityCheckDialog.vue';
import DragSlide from 'src/components/drag-slide.vue';
import CustomInput from 'src/components/CustomInput.vue';
import KeyboardSlidePanel from 'src/components/KeyboardSlidePanel.vue';
import CauldronHeaderMenu from 'src/components/cauldron/CauldronHeaderMenu.vue';
import TokenSelectDialog from 'src/components/cauldron/TokenSelectDialog.vue';
import { LIFT_TOKEN_CATEGORY } from 'src/utils/subscription-utils'
import { processCauldronPoints } from 'src/utils/engagementhub-utils/rewards';
import { raiseNotifySuccess } from 'src/utils/notify-utils';

/**
 * Typedefs
 * 
 * @typedef {import("src/wallet/cauldron/tokens").CauldronTokenData} CauldronTokenData
 * @typedef {import("@cashlab/cauldron").TradeResult} TradeResult
 * */

export default defineComponent({
  name: 'cauldron',
  components: {
    HeaderNav,
    DragSlide,
    CustomInput,
    KeyboardSlidePanel,
    CauldronHeaderMenu,
    TokenSelectDialog,
  },
  props: {
    selectTokenId: String,
    buyAmount: [String, Number],
    amount: [String, Number],
    sellToken: [String, Boolean],
    backPath: String,
  },
  setup(props) {
    const { t: $t } = useI18n()
    const $q = useQuasar();
    const $store = useStore();
    const darkMode = computed(() => $store.getters['darkmode/getStatus']);
    const backNavPath = computed(() => {
      if (props.backPath) {
        const [path, queryString] = props.backPath.split('?')
        if (queryString) {
          const query = Object.fromEntries(new URLSearchParams(queryString))
          return { path, query }
        }
        return props.backPath
      }
      return '/apps'
    });
    const exlab = new ExchangeLab();
    exlab.setDefaultPreferredTokenOutputBCHAmount(1000n);
    
    // Wallet index for detecting wallet switches
    const walletIndex = computed(() => $store.getters['global/getWalletIndex']);

    // const poolTracker = reactive(getMockPoolTracker());
    const poolTracker = reactive(new MultiCauldronPoolTracker({ enableGuanaco: () => !$store.getters['global/isChipnet'] }));
    const useFilteredPools = ref(false);
    const updatingPool = ref(false);
    poolTracker.on('pool-updated', ({ tokenId }) => {
      if (tokenId === selectedToken.value?.token_id) {
        updateTradeResult()
      }
    })
    poolTracker.on('error', (error) => console.error('Error from pool tracker:', error))
    
    async function onSelectedTokenUpdate() {
      const id = selectedToken.value?.token_id
      if (!id || closed || $store.getters['global/isChipnet']) return
      updatingPool.value = true
      try {
        await poolTracker.subscribeToken(id)
      } catch {
        if (closed || selectedToken.value?.token_id !== id) return
        try {
          await poolTracker.updatePoolsViaAPI(id)
        } catch {
          if (selectedToken.value?.token_id === id && !poolTracker.getPoolsForToken(id).length) tradeResultError.value = $t('NetworkError')
        }
      } finally {
        if (selectedToken.value?.token_id === id) updatingPool.value = false
      }
    }
    const debouncedTokenUpdate = debounce(onSelectedTokenUpdate, 500);


    /** @type {import("vue").Ref<CauldronTokenData>} */
    const selectedToken = ref()
    const guanacoReserves = computed(() => poolTracker.getPoolsForToken(selectedToken.value?.token_id)
      .filter(pool => pool.version === 'guanaco-v1')
      .reduce((total, pool) => total + pool.output.amount, 0n))
    // True while the initial/default token is being resolved on mount.
    // Prevents the "Select token" prompt from flashing before the swap form appears.
    const loadingSelectedToken = ref(true)
    // onMounted(() => {
    //   mockFetchTokensList().then(response => {
    //     selectToken(response[0]);
    //   })
    // })
    watch(() => selectedToken.value?.token_id, (tokenId, previousId) => {
      tradeResult.value = null;
      if (previousId) poolTracker.stopWatchingGuanaco(previousId);
      if (tokenId) {
        debouncedTokenUpdate()
      }
    })
    
    // Watch for token selection to set buy amount if provided
    watch(() => selectedToken.value, (token) => {
      if (token && isBuyingToken.value) {
        // Check for amount prop first (from query parameter), then fallback to buyAmount
        const amountValue = props.amount || props.buyAmount;
        if (amountValue) {
          const parsedAmount = typeof amountValue === 'string' ? parseFloat(amountValue) : Number(amountValue);
          if (!isNaN(parsedAmount) && parsedAmount > 0 && amountInput.value === 0) {
            // Set the amount after a short delay to ensure token data is fully loaded
            setTimeout(() => {
              updateAmountInput(String(parsedAmount));
            }, 200);
          }
        }
      }
    })

    // true => converting BCH to tokens
    // false => converting tokens to BCH
    const isBuyingToken = ref(true);
    const isSupplyMode = ref(false);
    const amountInput = ref(0);
    const amountInputString = ref('');
    // Which asset amount the user is actively editing: 'token' | 'bch'
    const activeAmountField = ref('token');
    const bchInput = ref(0);
    const bchInputString = ref('');
    const isSwapping = ref(false);
    const showTokenDialog = ref(false);
    const isRecomputingTrade = ref(false);
    const tokenSelectDialog = ref();
    const keyboardState = ref('dismiss');
    const customInputRef = ref(null);
    const bchInputRef = ref(null);
    // True while we mirror the trade result into the inactive field, so the
    // resulting `update:model-value` from that field doesn't steal focus.
    const syncingAmounts = ref(false);

    function updateAmountInput(value) {
      if (!syncingAmounts.value) activeAmountField.value = 'token';
      amountInputString.value = value || '';
      // Convert to number for calculations, but preserve string for display
      const numValue = value === '' || value === null ? 0 : Number(value);
      if (!isNaN(numValue)) {
        amountInput.value = numValue;
      }
    }

    function updateBchInput(value) {
      if (!syncingAmounts.value) activeAmountField.value = 'bch';
      bchInputString.value = value || '';
      const numValue = value === '' || value === null ? 0 : Number(value);
      if (!isNaN(numValue)) {
        bchInput.value = numValue;
      }
    }

    function onAddKey(key) {
      activeInput()?.setAmount(key);
    }

    function onMakeKeyAction(key) {
      activeInput()?.makeKeyAction(key);
    }

    function activeInput() {
      return activeAmountField.value === 'bch' ? bchInputRef.value : customInputRef.value;
    }

    function onKeyboardStateChange(state) {
      if (state === 'show') activeAmountField.value = 'token';
      keyboardState.value = state;
    }

    function onBchKeyboardStateChange(state) {
      if (state === 'show') activeAmountField.value = 'bch';
      keyboardState.value = state;
    }

    // Tapping an amount input focuses it and (re)opens the on-screen keyboard,
    // even if it was auto-hidden while a warning is visible.
    function activateAmountField(field) {
      activeAmountField.value = field;
      keyboardState.value = 'show';
    }

    const activeAmountUnits = computed(() => {
      return activeAmountField.value === 'bch' ? bchAmountInUnits.value : amountInUnits.value;
    })
    // Whether the actively-edited amount is the supply side of the trade.
    // Editing tokens: token is supply only when selling. Editing BCH: BCH is supply only when buying.
    const activeAmountIsSupply = computed(() => {
      return activeAmountField.value === 'bch' ? isBuyingToken.value : isSupplyMode.value;
    })

    const slideReady = computed(() => !$store.getters['global/isChipnet'] && !isRecomputingTrade.value && tradeResult.value?.summary && activeAmountUnits.value > 0n && selectedToken.value);
    const panelVisible = computed(() => keyboardState.value === 'show' || slideReady.value);
    const bottomPadding = computed(() => panelVisible.value ? '320px' : '0px');

    /** 
     * Token input field always shows tokens (consistent UX)
     * - Buy mode: tokens to receive
     * - Sell mode: tokens to sell
     */
    const amountInputSymbol = computed(() => {
      return tokenSymbol.value || 'Token';
    });

    const amountInputDecimals = computed(() => {
      if (!selectedToken.value) return 0;
      // Input always uses token decimals
      return parseInt(selectedToken.value?.bcmr?.token?.decimals || 0);
    })

    const amountInputDecimalObj = computed(() => {
      const decimals = amountInputDecimals.value;
      return { min: 0, max: decimals };
    })

    const amountInputAsset = computed(() => {
      if (!selectedToken.value) return {};
      // Input always uses token asset
      return {
        id: selectedToken.value.token_id ? `ct/${selectedToken.value.token_id}` : '',
        decimals: parseInt(selectedToken.value?.bcmr?.token?.decimals || 0)
      };
    })

    const amountInUnits = computed(() => {
      if (!amountInput.value || !selectedToken.value) return 0n;
      const decimals = amountInputDecimals.value;
      return decimalToSwapUnits(amountInputString.value, decimals)
    })

    // BCH side is always denominated in satoshis (8 decimals)
    const bchDecimalObj = { min: 0, max: 8 }
    const bchAsset = { id: 'bch', decimals: 8 }
    const bchAmountInUnits = computed(() => {
      if (!bchInput.value || !selectedToken.value) return 0n;
      return decimalToSwapUnits(bchInputString.value, 8)
    })

    watch(activeAmountUnits, () => {
      if (activeAmountUnits.value > 0n && selectedToken.value) {
        isRecomputingTrade.value = true;
      }
      useFilteredPools.value = false;
      updateTradeResult()
    })
    watch([selectedToken, isBuyingToken, isSupplyMode, activeAmountField], () => {
      if (activeAmountUnits.value > 0n && selectedToken.value) {
        isRecomputingTrade.value = true;
        useFilteredPools.value = false;
        updateTradeResult()
      }
    }, { deep: true })
    
    function toggleSupplyMode() {
      // Toggle between buy and sell
      // Buy: isBuyingToken=true, isSupplyMode=false (BCH is supply, token is demand)
      // Sell: isBuyingToken=false, isSupplyMode=true (token is supply, BCH is demand)
      isBuyingToken.value = !isBuyingToken.value;
      isSupplyMode.value = !isBuyingToken.value; // false for buy, true for sell
      // Mark as recomputing when switching modes
      if (activeAmountUnits.value > 0n && selectedToken.value) {
        isRecomputingTrade.value = true;
      }
    }

    /** @type {import("vue").Ref<TradeResult | null>} */
    const tradeResult = ref()
    const tradeResultError = ref('');
    const updateTradeResult = debounce(() => {
      const tokenId = selectedToken.value?.token_id;
      const poolV0List = useFilteredPools.value 
        ? poolTracker.getFilteredPools(tokenId) 
        : poolTracker.getPoolsForToken(tokenId);
      const arePoolsCorrect = poolV0List.every(pool => pool.output.token.token_id === tokenId)
      if (!activeAmountUnits.value || !selectedToken.value || !arePoolsCorrect) {
        tradeResult.value = null;
        isRecomputingTrade.value = false;
        return;
      }
      
      try {
        if (!poolV0List || poolV0List.length === 0) {
          tradeResult.value = null;
          isRecomputingTrade.value = false;
          return;
        }
        const fixedAmount = activeAmountUnits.value;
        const fixedIsSupply = activeAmountIsSupply.value;
        let result = attemptTrade({
          exlab,
          pools: poolV0List,
          isBuyingToken: isBuyingToken.value,
          demand: fixedIsSupply ? 0n : fixedAmount,
          supply: fixedIsSupply ? fixedAmount : 0n,
        })

        if (!fixedIsSupply && fixedAmount != result.summary.demand) {
          const adjustAmount = fixedAmount - result.summary.demand;
          const adjustedTradeResult = adjustDemand({ exlab, tradeResult: result, amount: adjustAmount });
          if (adjustedTradeResult) result = adjustedTradeResult;
        } else if (fixedIsSupply && result.summary.supply != fixedAmount) {
          const adjustAmount = fixedAmount - result.summary.supply;
          const adjustedTradeResult = adjustSupply({ exlab, tradeResult: result, amount: adjustAmount });
          if (adjustedTradeResult) result = adjustedTradeResult;
        }

        if (!useFilteredPools.value) {
          try {
            testTradeResult({ tradeResult: result, verify: true }) 
          } catch(error) {
            // Catch error as string since error doesnt have a specific code
            if (error.message.indexOf('Program attempted an arithmetic operation which exceeds the range of VM Numbers') >= 0) {
              useFilteredPools.value = true;
              updateTradeResult();
              return;
            }
            if (result.entries.some(entry => entry.pool.version === 'guanaco-v1')) throw error;
          }
        }

        tradeResult.value = result;
        tradeResultError.value = '';
        isRecomputingTrade.value = false;
      } catch (error) {
        console.error('Error updating trade result:', error);
        tradeResultError.value = String(error);
        tradeResult.value = null;
        isRecomputingTrade.value = false;
      }
    }, 500)

    const completedTradeData = ref({
      txid: '',
      tradeType: '', // 'token-buy' | 'token-sell',
      unitsSold: 0n, // if buy, this is in satoshis, else token units
      unitsBought: 0n, // if buy, this is in token units, else satoshis
      tokenData: { category: '', name: '', decimals: 0, symbol: '', imageUrl: '' },
    })
    
    // Computed properties
    const tokenData = computed(() => selectedToken.value);
    const tokenSymbol = computed(() => selectedToken.value?.bcmr?.token?.symbol || selectedToken.value?.display_symbol || selectedToken.value?.token_id?.slice(0, 10) || '');
    
    const isLiquidityAvailable = computed(() => {
      if (!selectedToken.value) return false;
      const poolV0List = poolTracker.getPoolsForToken(selectedToken.value.token_id);
      if (!poolV0List || poolV0List.length === 0) return false;
      const arePoolsCorrect = poolV0List.every(pool => pool.output.token.token_id === selectedToken.value?.token_id);
      return arePoolsCorrect;
    });
    
    const formattedPrice = computed(() => {
      if (!selectedToken.value) return '0.00';
      if (tradeResult.value) {
        const demandTokenId = tradeResult.value.entries?.[0]?.demand_token_id;
        const supplyTokenId = tradeResult.value.entries?.[0]?.supply_token_id;
        if (isBuyingToken.value && demandTokenId !== selectedToken.value?.token_id) {
          return '0.00';
        } else if (!isBuyingToken.value && supplyTokenId !== selectedToken.value?.token_id) {
          return '0.00';
        }
      }

      try {
        const tokenDecimals = parseInt(selectedToken.value?.bcmr?.token?.decimals || 0);
        let price
        if (tradeResult.value) {
          price = poolTracker.parseRate(tradeResult.value.summary.rate, tokenDecimals, isBuyingToken.value);
        } else {
          price = poolTracker.getPriceFromPools({
            tokenId: selectedToken.value.token_id,
            isBuyingToken: isBuyingToken.value,
            tokenDecimals: tokenDecimals,
          });
        }
        if (price == null || isNaN(price)) return '0.00';
        return price;
      } catch (error){
        console.error('Error getting price:', error);
        return '0.00';
      }
    });

    const formattedOutputSymbol = computed(() => {
      // Output always shows BCH
      return 'BCH';
    })

    // Buying a token always means BCH is the supplied asset; selling means BCH is demanded.
    const isSupplyingBch = computed(() => isBuyingToken.value);

    // BCH side of the trade (raw pool amount), editable/displayed in the BCH panel.
    // Fees are shown separately and accounted for in the balance check.
    const formattedBchAmount = computed(() => {
      if (!tradeResult.value || !selectedToken.value || !tradeResult.value.summary) return '0';
      const output = isSupplyingBch.value
        ? tradeResult.value.summary.supply
        : tradeResult.value.summary.demand;
      if (!output) return '0';
      return (Number(output) / 10 ** 8).toFixed(8);
    });

    // Token side of the trade (raw pool amount), used to display the token panel
    // when the BCH amount is the one being edited.
    const formattedTokenAmount = computed(() => {
      if (!tradeResult.value?.summary) return '';
      const units = isSupplyingBch.value
        ? tradeResult.value.summary.demand
        : tradeResult.value.summary.supply;
      if (!units) return '';
      const decimals = amountInputDecimals.value;
      return (Number(units) / 10 ** decimals).toFixed(decimals);
    });

    // Keep the non-active amount field mirrored to the current trade result.
    function syncDerivedAmounts() {
      const hasSummary = !!tradeResult.value?.summary;
      syncingAmounts.value = true;
      if (activeAmountField.value !== 'token') {
        const str = hasSummary ? formattedTokenAmount.value : '';
        amountInputString.value = str;
        amountInput.value = Number(str) || 0;
      }
      if (activeAmountField.value !== 'bch') {
        const str = hasSummary ? formattedBchAmount.value : '';
        bchInputString.value = str;
        bchInput.value = Number(str) || 0;
      }
      nextTick(() => { syncingAmounts.value = false; });
    }
    watch([tradeResult, activeAmountField], syncDerivedAmounts);

    const tradeFee = computed(() => {
      if (!tradeResult.value || !selectedToken.value || !tradeResult.value.summary) return '0';
      const tradeFeeBch = Number(tradeResult.value.summary.trade_fee + protocolTotal(tradeResult.value.entries)) / 10 ** 8;
      return tradeFeeBch.toFixed(8);
    });

    const PLATFORM_FEE_MAX_USD = 1;
    const maxPlatformFeeSats = computed(() => {
      const bchUsdPrice = Number($store.getters['market/getAssetPrice']('bch', 'usd'));
      if (!bchUsdPrice || !isFinite(bchUsdPrice) || bchUsdPrice <= 0) return null;
      return BigInt(Math.round((PLATFORM_FEE_MAX_USD * 10 ** 8) / bchUsdPrice));
    });

    const platformFee = computed(() => {
      if (!tradeResult.value) return;
      const recipient = process.env.CAULDRON_PLATFORM_FEE_ADDRESS;
      if (!recipient) return;

      const platformFeeCapSats = maxPlatformFeeSats.value;
      if (platformFeeCapSats == null) return;

      const summary = tradeResult.value.summary
      const tradeSizeSats = (isBuyingToken.value ? summary.supply : summary.demand) - summary.trade_fee;
      let platformFeeSats = tradeSizeSats * 3n / 1000n;
      if (platformFeeSats > platformFeeCapSats) platformFeeSats = platformFeeCapSats;
      if (platformFeeSats < 546n) return;
      return { amount: platformFeeSats, to: recipient };
    })
    const platformFeeBch = computed(() => {
      if (!platformFee.value) return 0;
      return Number(platformFee.value.amount) / 10 ** 8;
    });

    function showPlatformFeeInfo() {
      $q.dialog({
        title: $t('PlatformFee'),
        message: $t('PlatformFeeInfo', {}, 'A 0.3% fee charged by the platform, capped at a maximum of 1 USD worth of BCH.'),
        color: 'primary',
        class: `text-bow ${getDarkModeClass(darkMode.value)}`,
      })
    }
    
    const estimateTransactionFee = computed(() => {
      if (!tradeResult.value || !selectedToken.value || !tradeResult.value.summary) return '0';
      let feeSats = 10; // base fee
      const entriesSize = getEntriesSize(tradeResult.value);
      feeSats += entriesSize.inputFees;
      feeSats += entriesSize.outputFees;

      // The inputs & outputs may vary depending on the utxos supplied by the wallet
      // So here it's just an estimate
      feeSats += 141; // input for supply
      if (!isBuyingToken.value) feeSats += 141; // input for BCH if selling token

      feeSats += 34; // output for bch change
      if (platformFee.value?.to) feeSats += 34; // output for platform fee
      if (isBuyingToken.value) {
        feeSats += 70; // output size for token output
      }

      return (feeSats / 10 ** 8).toFixed(8);
    })

    // unaccountedFees are actually the additional fees that is not included in TradeResult
    const unaccountedFees = computed(() => {
      if (!tradeResult.value || !selectedToken.value) return 0n;
      const platformFeeSats = platformFee.value ? platformFee.value.amount : 0n;
      const txFeeSats = BigInt(Math.floor(Number(estimateTransactionFee.value) * 10 ** 8));
      return platformFeeSats + txFeeSats + protocolTotal(tradeResult.value.entries);
    })

    // Calculate required supply amount in units
    const requiredSupplyAmount = computed(() => {
      if (!tradeResult.value || !selectedToken.value || !tradeResult.value.summary) return 0n;
      return tradeResult.value.summary.supply;
    })

    // Detect when trade result summary supply/demand does not match user input (activeAmountUnits)
    const summaryAmountMismatch = computed(() => {
      if (!tradeResult.value?.summary || !selectedToken.value || activeAmountUnits.value === 0n) return null;
      const actual = activeAmountIsSupply.value ? tradeResult.value.summary.supply : tradeResult.value.summary.demand;
      const expected = activeAmountUnits.value;
      if (actual === expected) return null;
      const diff = actual - expected;
      const decimals = activeAmountField.value === 'bch' ? 8 : amountInputDecimals.value;
      const symbol = activeAmountField.value === 'bch' ? 'BCH' : amountInputSymbol.value
      const diffSign = diff > 0n ? '+' : '';
      const diffFormatted = `${diffSign}${formatAmount(diff, decimals)}`;
      const shortMessage = isBuyingToken.value
        ? $t('CauldronRoundingShortBuy', { diff: diffFormatted, symbol: symbol })
        : $t('CauldronRoundingShortSell', { diff: diffFormatted, symbol: symbol });
      const detailedMessage = isBuyingToken.value
        ? $t('CauldronRoundingDetailedBuy')
        : $t('CauldronRoundingDetailedSell');
      return {
        shortMessage,
        detailedMessage
      };
    })

    // Check if there's sufficient balance
    const hasSufficientBalance = computed(() => {
      if (!tradeResult.value || !selectedToken.value || !tradeResult.value.summary || !requiredSupplyAmount.value) {
        return false;
      }

      try {
        if (isBuyingToken.value) {
          // Need BCH: supply amount + all fees
          const requiredBchSats = requiredSupplyAmount.value + unaccountedFees.value;
          return bchBalanceSats.value >= requiredBchSats + 1000n;
        } else {
          // Check token balance
          if (selectedTokenBalance.value < requiredSupplyAmount.value) {
            return false;
          }

          return tradeResult.value.summary.demand > unaccountedFees.value;
        }
      } catch (error) {
        console.error('Error checking balance:', error);
        return false;
      }
    })

    // Check if should show insufficient balance message
    const showInsufficientBalance = computed(() => {
      return tradeResult.value && 
             tradeResult.value.summary && 
             activeAmountUnits.value > 0n && 
             selectedToken.value && 
             requiredSupplyAmount.value > 0n &&
             !hasSufficientBalance.value;
    })

    // Get the insufficient balance message with the asset name
    const insufficientBalanceMessage = computed(() => {
      if (!showInsufficientBalance.value) return '';
      
      try {
        const assets = $store.getters['assets/getAssets'];
        
        if (isBuyingToken.value) {
          // Need BCH: supply amount + all fees
          return $t('InsufficientBCHBalance');
        } else {
          // Need Token: supply amount OR BCH for fees
          const tokenAssetId = `ct/${selectedToken.value.token_id}`;
          const tokenAsset = assets?.find(asset => asset?.id === tokenAssetId);
          const tokenBalance = BigInt(tokenAsset?.balance || 0);
          
          // Check which one is insufficient
          if (tokenBalance < requiredSupplyAmount.value) {
            return $t('InsufficientTokenBalance', { token: tokenSymbol.value || $t('Token') });
          } else {
            // Token balance is sufficient, but BCH for fees is not
            return $t('InsufficientBCHBalance');
          }
        }
      } catch (error) {
        return $t('InsufficientBalance');
      }
    })

    const bchBalanceSats = computed(() => {
      const assets = $store.getters['assets/getAssets'];
      const bchAsset = assets?.find(asset => asset?.id === 'bch');
      const bchBalanceSats = decimalToSwapUnits(Number(bchAsset?.spendable || 0).toFixed(8), 8);
      return bchBalanceSats;
    })

    const selectedTokenBalance = ref(0n);
    const walletIdentity = computed(() => $store.getters['global/getWalletHashByIndex'](walletIndex.value))
    async function updateBalance() {
      const identity = walletIdentity.value
      const index = walletIndex.value
      const currentWallet = () => !closed && identity === walletIdentity.value && index === walletIndex.value && !$store.getters['global/isChipnet']
      const { bchWallet } = await loadWalletForTrade();
      if (!currentWallet()) return
      const bchBalanceFetch = bchWallet.getBalance().then(response => {
        if (!currentWallet()) return
        $store.commit('assets/updateAssetBalance', { id: 'bch', balance: response.balance, spendable: response.spendable })
      })

      const tokenId = selectedToken.value?.token_id
      let tokenBalanceFetch
      if (tokenId) {
        const assets = $store.getters['assets/getAssets'];
        const tokenAssetId = `ct/${tokenId}`;
        const tokenAsset = assets?.find(asset => asset?.id === tokenAssetId);

        // Update local variable with balance from store first
        const tokenBalance = BigInt(tokenAsset?.balance || 0);
        selectedTokenBalance.value = tokenBalance;

        tokenBalanceFetch = bchWallet.getBalance(tokenId).then(response => {
          if (!currentWallet()) return
          $store.commit('assets/updateAssetBalance', { id: tokenAssetId, balance: response.balance })
          if (selectedToken.value?.token_id == tokenId) {
            selectedTokenBalance.value = BigInt(response.balance);
          }
        })
      }
      return Promise.all([bchBalanceFetch, tokenBalanceFetch])
    }

    // Watch for wallet switching - reset all local state when wallet changes
    watch([walletIndex, walletIdentity, () => $store.getters['global/isChipnet']], async () => {
      
      // Reset completed trade state
      completedTradeData.value = {
        txid: '',
        tradeType: '',
        unitsSold: 0n,
        unitsBought: 0n,
        tokenData: { category: '', name: '', decimals: 0, symbol: '', imageUrl: '' },
      };
      
      // Reset input state
      amountInput.value = 0;
      amountInputString.value = '';
      bchInput.value = 0;
      bchInputString.value = '';
      activeAmountField.value = 'token';
      tradeResult.value = null;
      tradeResultError.value = '';
      
      // Reset token balance (will be refreshed)
      selectedTokenBalance.value = 0n;
      
      // Reconnect pool tracker if a token is selected
      if (selectedToken.value?.token_id) {
        updatingPool.value = true;
        await poolTracker.unsubscribeToken();
        await nextTick();
        await onSelectedTokenUpdate()
      }
      
      // Refresh balances for new wallet
      updateBalance();
    });


    const maxAmount = ref(0n);
    const formattedMaxAmount = computed(() => {
      let decimals = 8;
      if ((isBuyingToken.value && !isSupplyMode.value) || (!isBuyingToken.value && isSupplyMode.value)) {
        decimals = parseInt(selectedToken.value?.bcmr?.token?.decimals || 0);
      }
      const _maxAmount = Number(maxAmount.value) / 10 ** decimals;
      if (!_maxAmount) return ''
      return _maxAmount.toFixed(decimals);
    })

    const updateMaxAmount = debounce(() => {
      const poolV0List = poolTracker.getPoolsForToken(selectedToken.value?.token_id)
      const arePoolsCorrect = poolV0List.every(pool => pool.output.token.token_id === selectedToken.value?.token_id)
      if (!arePoolsCorrect || !poolV0List.length) {
        maxAmount.value = 0n
        return
      }

      const supply = isBuyingToken.value ? bchBalanceSats.value : selectedTokenBalance.value;
      if (!supply) {
        maxAmount.value = 0n;
        return
      }

      const supplyingBch = isBuyingToken.value;

      if (!supplyingBch) {
        maxAmount.value = supply;
        return;
      }

      let estimatePlatformFee = supply * 3n / 1000n;
      const platformFeeCapSats = maxPlatformFeeSats.value;
      if (platformFeeCapSats != null && estimatePlatformFee > platformFeeCapSats) estimatePlatformFee = platformFeeCapSats;
      const estimateTxFee = 10_000n;
      const baseSupply = supply - estimatePlatformFee - estimateTxFee;
      if (!baseSupply || baseSupply <= 0n) {
        maxAmount.value = 0n;
        return;
      }

      let tradeResult
      try {
        tradeResult = attemptTrade({ exlab, pools: poolV0List, isBuyingToken: true, supply: baseSupply })
        const protocolFee = protocolTotal(tradeResult.entries)
        if (protocolFee > 0n) {
          tradeResult = attemptTrade({ exlab, pools: poolV0List, isBuyingToken: true, supply: baseSupply - protocolFee })
        }
      } catch {
        maxAmount.value = 0n
        return
      }

      if (isSupplyMode.value) {
        maxAmount.value = tradeResult.summary.supply;
      } else {
        maxAmount.value = tradeResult.summary.demand;
      }
    })
    poolTracker.on('pool-updated', ({ tokenId }) => {
      if (tokenId === selectedToken.value?.token_id) {
        updateMaxAmount()
      }
    })
    watch(() => [bchBalanceSats.value, selectedTokenBalance.value, isBuyingToken.value, isSupplyMode.value], () => {
      updateMaxAmount()
    })

    const explorerLink = computed(() => {
      if (!completedTradeData.value.txid) return '';
      return getExplorerLink(completedTradeData.value.txid, false);
    });

    // Methods
    function selectToken(token) {
      const newToken = selectedToken.value?.token_id != token?.token_id;
      selectedToken.value = token;
      showTokenDialog.value = false;
      amountInput.value = 0;
      amountInputString.value = '';
      bchInput.value = 0;
      bchInputString.value = '';
      activeAmountField.value = 'token';
      tradeResult.value = null;
      tradeResultError.value = '';
      if (newToken) {
        updateBalance();
      }
    }

    function resetTrade() {
      completedTradeData.value = {
        txid: '',
        tradeType: '',
        unitsSold: 0n,
        unitsBought: 0n,
        tokenData: { category: '', name: '', decimals: 0, symbol: '', imageUrl: '' },
      };
      amountInput.value = 0;
      amountInputString.value = '';
      bchInput.value = 0;
      bchInputString.value = '';
      activeAmountField.value = 'token';
      tradeResult.value = null;
    }

    let closed = false
    function securityCheck(resetSwipe=() => {}) {
      if (!slideReady.value || !hasSufficientBalance.value || isSwapping.value) return resetSwipe()
      const approved = {
        result: tradeResult.value, platformFee: platformFee.value, token: selectedToken.value,
        buying: isBuyingToken.value, units: activeAmountUnits.value, field: activeAmountField.value,
        index: walletIndex.value, wallet: walletIdentity.value
      }
      const stillAuthorized = () => !closed && !$store.getters['global/isChipnet'] &&
        approved.index === walletIndex.value && approved.wallet === walletIdentity.value &&
        approved.token === selectedToken.value && approved.buying === isBuyingToken.value &&
        approved.units === activeAmountUnits.value && approved.field === activeAmountField.value
      isSwapping.value = true
      keyboardState.value = 'dismiss'
      $q.dialog({ component: SecurityCheckDialog })
        .onOk(() => commitTrade(approved, stillAuthorized))
        .onCancel(() => { isSwapping.value = false; resetSwipe() })
    }

    async function commitTrade(approved, stillAuthorized) {
      let dialog
      try {
        const _tokenData = approved.token
        const _isBuyingToken = approved.buying
        const _tradeResult = approved.result
        const _platformFee = approved.platformFee
        if (!stillAuthorized()) throw new Error($t('InvalidTradeResult'))

        // Validate trade result
        if (!_tradeResult || !_tradeResult.summary || !_tradeResult.entries || _tradeResult.entries.length === 0) {
          throw new Error($t('InvalidTradeResult'));
        }
        
        dialog = $q.dialog({
          title: $t('PerformingTrade'),
          persistent: true,
          progress: true,
          ok: false,
          cancel: false,
          color: 'primary',
          class: `br-15 pt-card-2 text-bow ${getDarkModeClass(darkMode.value)}`,
        })
        dialog.update({ message: $t('LoadingWallet') })
        const {bchWallet, libuathWallet} = await loadWalletForTrade();
        if (!stillAuthorized() || (approved.wallet && bchWallet.walletHash !== approved.wallet)) throw new Error($t('InvalidTradeResult'))
        const addressSet = await bchWallet.getAddressSetAt(0);
        const bchAddress = addressSet.receiving;

        dialog.update({ message: $t('FetchingUtxos') })
        const bchUtxos = await bchWallet.getUtxos()
        const tokenUtxos = [];
        if (!_isBuyingToken && _tradeResult.entries && _tradeResult.entries.length > 0) {
          const _tokenUtxos = await bchWallet.getUtxos({
            category: _tradeResult.entries[0].supply_token_id
          })
          tokenUtxos.push(..._tokenUtxos)
        }

        dialog.update({ message: $t('BuildingTransaction' )})
        if (!stillAuthorized()) throw new Error($t('InvalidTradeResult'))
        const utxos = selectFundingUtxos(bchUtxos, tokenUtxos, _isBuyingToken ? undefined : _tokenData.token_id)
        const spendableCoins = watchtowerUtxosToSpendableCoins({ utxos, wallet: libuathWallet })

        const { inputCoins, payouts } = createInputAndOutput({
          tradeResult: _tradeResult, 
          spendableCoins,
          platformFee: _platformFee
        })

        const txFeePerByte = 1n;
        const tradeTxBuildResult = buildSwapTransaction(
          exlab, _tradeResult.entries,
          inputCoins,
          payouts,
          txFeePerByte,
        );

        dialog.update({ message: $t('VerifyingTransaction') })
        exlab.verifyTradeTx(tradeTxBuildResult);

        const txHex = binToHex(tradeTxBuildResult.txbin);

        dialog.update({ message: $t('BroadcastingTransaction') })

        if (!stillAuthorized()) throw new Error($t('InvalidTradeResult'))
        const broadcastResult = await broadcastDexTransaction(bchWallet, txHex)
        // const broadcastResult = {
        //   data: { txid: 'test' }
        // }

        const otherFees = (_platformFee?.amount || 0n) + protocolTotal(_tradeResult.entries) + tradeTxBuildResult.txfee;
        let unitsSold = _tradeResult?.summary?.supply || 0n
        let unitsBought = _tradeResult?.summary?.demand || 0n
        if (_isBuyingToken) unitsSold += otherFees
        else unitsBought -= otherFees

        completedTradeData.value = {
          txid: broadcastResult?.data?.txid,
          tradeType: _isBuyingToken ? 'token-buy' : 'token-sell',
          unitsSold: unitsSold,
          unitsBought: unitsBought,
          tokenData: {
            category: _tokenData?.bcmr?.token?.category || '',
            name: _tokenData?.bcmr?.name || '',
            symbol: _tokenData?.bcmr?.token?.symbol || '',
            decimals: _tokenData?.bcmr?.token?.decimals || 0,
            imageUrl: _tokenData?.bcmr?.uris?.icon || '',
          }
        }

        // Trade is done: clear the trade result so the slide-to-swap panel and its
        // reserved bottom padding are removed on the success screen.
        tradeResult.value = null;
        keyboardState.value = 'dismiss';

        const ref_id = hexToRef(broadcastResult?.data?.txid?.substring(0, 6));
        const cauldronEntries = _tradeResult.entries.filter(entry => entry.pool.version === '0');
        const bch_spent = cauldronEntries.length === _tradeResult.entries.length
          ? (_isBuyingToken ? unitsSold : unitsBought)
          : cauldronEntries.reduce((sum, entry) => sum + (_isBuyingToken ? entry.supply : entry.demand), 0n);

        // Placeholder Rewards API call
        const pointsResp = bch_spent > 0n && await processCauldronPoints({
          bch_address: bchAddress,
          tx_id: broadcastResult?.data?.txid,
          ref_id,
          bch_spent: Number.parseFloat(formatAmount(bch_spent, 8)),
        }).catch(() => null)

        if (pointsResp) {
          raiseNotifySuccess(
            `Congratulations! You have earned points for this Cauldron transaction! Check your points balance in the Rewards app.`,
						3000, 'bottom', 'mdi-party-popper'
          )
        } else if (bch_spent > 0n) {
          console.error('An error occured while processing Cauldron points.')
        }

        const attributeData = {
          tradeType: _isBuyingToken ? 'token-buy' : 'token-sell',
          unitsSold: String(_tradeResult?.summary?.supply),
          unitsBought: String(_tradeResult?.summary?.demand),
          tokenData: {
            category: _tokenData?.bcmr?.token?.category || '',
            name: _tokenData?.bcmr?.name || '',
            symbol: _tokenData?.bcmr?.token?.symbol || '',
            decimals: _tokenData?.bcmr?.token?.decimals || 0,
          }
        }
        const data = {
          txid: broadcastResult?.data?.txid,
          wallet_hash: bchWallet.walletHash,
          key: 'cauldron-swap',
          value: JSON.stringify(attributeData),
        }

        bchWallet.watchtower.BCH._api.post("transactions/attributes/", data).catch(console.error)
        dialog.hide()
        updateBalance()
      } catch(error) {
        console.error('Error committing trade:', error);
        if (dialog) dialog.update({ title: $t('Error'), message: String(error) })
        else $q.notify({ type: 'negative', message: String(error) })
      } finally {
        dialog?.update?.({ persistent: false, progress: false, ok: true })
        isSwapping.value = false;
      }
    }

    const {
      formatAmount,
      getTokenImage,
      onImgError,
      copyTxid,
      loadWalletForTrade,
    } = useCauldronValueFormatters()

    async function refreshPage(done=() => {}) {
      try {
        // Token fetching is now handled by TokenSelectDialog
        // Only refresh pool if a token is selected
        if (selectedToken.value?.token_id) {
          await onSelectedTokenUpdate()
        } else {
          await tokenSelectDialog.value?.fetchTokens?.()
        }
      } finally {
        done()
      }
    }

    async function marketById (id) {
      if ($store.getters['global/isChipnet']) return []
      const token = (await fetchSwapMarkets()).find(token => token.token_id === id)
      const resolved = token && await resolveSwapMarket(token)
      return resolved ? [resolved] : []
    }

    // Initialize on mount
    onMounted(async () => {
      if ($store.getters['market/getAssetPrice']('bch', 'usd') == null) {
        $store.dispatch('market/updateAssetPrices', { assetId: 'bch' })
      }
      if (props.selectTokenId) {
        try {
          const tokens = await marketById(props.selectTokenId);
          if (tokens.length > 0) {
            // Ensure we're in buying mode if buyAmount is provided (before setting token to trigger watcher)
            if (props.buyAmount) {
              isBuyingToken.value = true;
            }
            // Swap the selected token for BCH: token is supply (origin), BCH is demand (destination)
            if (props.sellToken === 'true' || props.sellToken === true) {
              isBuyingToken.value = false;
              isSupplyMode.value = true;
            }
            // Setting selectedToken will trigger the watcher which handles setting the buy amount
            selectedToken.value = tokens[0];
            updateBalance()
          } else {
            // Truncate category ID for display (first 8 + last 8 characters)
            const categoryId = props.selectTokenId || '';
            const truncatedId = categoryId.length > 16 
              ? `${categoryId.substring(0, 8)}...${categoryId.substring(categoryId.length - 8)}`
              : categoryId;

            $q.dialog({
              title: $t('NotFound'),
              message: $t('SwapMarketUnavailable', { categoryId: truncatedId }),
              color: 'primary',
              class: `text-bow ${getDarkModeClass(darkMode.value)}`,
            })
          }
        } catch (error) {
          console.error('Error fetching token:', error);
          $q.dialog({
            title: $t('EncounteredError'),
            message: $t('NetworkError'),
            color: 'negative',
          })
        }
      } else {
        // Default the destination token to LIFT when nothing else is selected
        try {
          const tokens = await marketById(LIFT_TOKEN_CATEGORY);
          if (tokens.length > 0) {
            selectedToken.value = tokens[0];
            updateBalance()
          }
        } catch (error) {
          console.error('Error fetching default token:', error);
        }
      }
      loadingSelectedToken.value = false
      refreshPage()
    })
    onUnmounted(() => {
      closed = true
      updateMaxAmount.cancel()
      debouncedTokenUpdate.cancel()
      updateTradeResult.cancel()
      poolTracker.cleanup()
    })

    return {
      darkMode,
      backNavPath,
      getDarkModeClass,

      poolTracker,
      guanacoReserves,
      updatingPool: computed(() => updatingPool.value && !isLiquidityAvailable.value),
      useFilteredPools,
      isRecomputingTrade,
      isLiquidityAvailable,
      tokenData,
      tokenSymbol,
      selectedToken,
      loadingSelectedToken,
      getTokenImage,
      isBuyingToken,
      isSupplyMode,
      amountInput,
      amountInputString,
      updateAmountInput,
      onKeyboardStateChange,
      bchInputString,
      bchInputRef,
      updateBchInput,
      onBchKeyboardStateChange,
      activateAmountField,
      bchDecimalObj,
      bchAsset,
      activeAmountUnits,
      onAddKey,
      onMakeKeyAction,
      keyboardState,
      customInputRef,
      slideReady,
      panelVisible,
      bottomPadding,
      amountInputSymbol,
      amountInputDecimalObj,
      amountInputAsset,
      toggleSupplyMode,
      tradeResult,
      tradeResultError,
      completedTradeData,
      isSwapping,
      showTokenDialog,
      tokenSelectDialog,
      formattedPrice,
      formattedOutputSymbol,
      formattedBchAmount,
      tradeFee,
      split: computed(() => liquiditySplit(tradeResult.value?.entries || [])),
      platformFeeBch,
      showPlatformFeeInfo,
      estimateTransactionFee,
      hasSufficientBalance,
      showInsufficientBalance,
      insufficientBalanceMessage,
      summaryAmountMismatch,
      bchBalanceSats,
      selectedTokenBalance,
      maxAmount,
      formattedMaxAmount,
      explorerLink,

      securityCheck,
    
      selectToken,
      formatAmount,
      copyTxid,
      resetTrade,
      onImgError,
      refreshPage,
    }
  }
})
</script>

<style lang="scss" scoped>
.max-button {
  min-height: unset;
  padding: 2px 8px;
  border: 1px solid;
  border-radius: 4px;
  font-size: 12px;
  font-weight: bold;
  color: #3b7bf6;

  &.dark {
    color: #6fa8ff;
  }
}

.insufficient-balance-alert {
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 10px 16px;
  border-radius: 8px;
  background: rgba(237, 94, 89, 0.08);
  border: 1px solid rgba(237, 94, 89, 0.2);
  transition: all 0.2s ease;

  .insufficient-balance-text {
    font-size: 13px;
    font-weight: 500;
    color: #ed5e59;
    text-align: center;
  }

  .q-icon {
    color: #ed5e59;
    opacity: 0.8;
  }

  &.dark {
    background: rgba(237, 94, 89, 0.12);
    border-color: rgba(237, 94, 89, 0.3);

    .insufficient-balance-text {
      color: #ff6b6b;
    }

    .q-icon {
      color: #ff6b6b;
    }
  }
}

.summary-mismatch-alert {
  display: flex;
  align-items: flex-start;
  padding: 10px 16px;
  border-radius: 8px;
  background: rgba(255, 152, 0, 0.1);
  border: 1px solid rgba(255, 152, 0, 0.3);

  .summary-mismatch-icon {
    flex-shrink: 0;
    margin-top: 2px;
  }

  .summary-mismatch-content {
    flex: 1;
    min-width: 0;
  }

  .summary-mismatch-text {
    font-size: 12px;
    font-weight: 500;
    color: #e65100;
    display: block;
  }

  .summary-mismatch-expansion {
    margin-top: 6px;
    font-size: 12px;
    color: #e65100;
  }

  .summary-mismatch-expansion .q-item {
    min-height: 28px;
    padding: 0;
  }

  .summary-mismatch-detailed {
    font-size: 12px;
    color: #e65100;
    opacity: 0.95;
    line-height: 1.4;
  }

  .q-icon {
    color: #e65100;
    opacity: 0.9;
  }

  &.dark {
    background: rgba(255, 152, 0, 0.12);
    border-color: rgba(255, 152, 0, 0.4);

    .summary-mismatch-text,
    .summary-mismatch-expansion,
    .summary-mismatch-detailed {
      color: #ffb74d;
    }

    .summary-mismatch-expansion .q-item {
      color: #ffb74d;
    }

    .q-icon {
      color: #ffb74d;
    }
  }
}

/* Glassmorphic Button Styles */
.glassmorphic-button {
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  border: 1px solid rgba(255, 255, 255, 0.2);
  transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
  font-weight: 600;
  
  &.dark {
    background: rgba(255, 255, 255, 0.1) !important;
    color: white !important;
    
    &:hover {
      background: rgba(255, 255, 255, 0.15) !important;
      transform: translateY(-2px);
      box-shadow: 0 4px 12px 0 rgba(0, 0, 0, 0.2);
    }
  }
  
  &.light {
    background: rgba(255, 255, 255, 0.7) !important;
    color: var(--q-primary) !important;
    
    &:hover {
      background: rgba(255, 255, 255, 0.85) !important;
      transform: translateY(-2px);
      box-shadow: 0 4px 12px 0 rgba(0, 0, 0, 0.15);
    }
  }
  
  &:active {
    transform: translateY(0);
  }
}

.filtered-pools-indicator {
  // color: #ff9800;
  cursor: help;
}

.filtered-pools-tooltip {
  max-width: min(250px, 80vw);
  // font-size: 12px;
  // line-height: 1.4;
}

.swap-stack {
  display: flex;
  flex-direction: column;
}

.swap-panel {
  border: 1px solid rgba(0, 0, 0, 0.08);
  border-radius: 16px;
  padding: 12px 14px;
  background: rgba(0, 0, 0, 0.02);
  transition: border-color 0.2s ease, background 0.2s ease;

  &.dark {
    border-color: rgba(255, 255, 255, 0.1);
    background: rgba(255, 255, 255, 0.04);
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
  flex: 0 0 auto;
  min-height: 40px;
  padding: 4px 10px;
  border-radius: 20px;
  background: rgba(0, 0, 0, 0.04);
  font-weight: 600;

  &.dark {
    background: rgba(255, 255, 255, 0.08);
  }

  &.asset-chip-static {
    display: inline-flex;
    align-items: center;
    cursor: default;
  }
}

.asset-chip-icon {
  border-radius: 50%;
}

.asset-chip-symbol {
  font-size: 15px;
  font-weight: 700;
}

.swap-amount {
  flex: 1 1 auto;
  min-width: 0;
  display: flex;
  align-items: center;
  justify-content: flex-end;
}

.swap-amount > div {
  width: 100%;
}

.swap-amount-value {
  font-size: 22px;
  font-weight: 700;
  line-height: 1.2;
  word-break: break-all;
  text-align: right;
}

.swap-amount-unit {
  font-size: 14px;
  font-weight: 600;
  color: #6b7280;
  margin-left: 4px;

  .dark & {
    color: rgba(255, 255, 255, 0.6);
  }
}

.swap-amount-skeleton {
  margin-left: auto;
}

.swap-arrow-wrapper {
  display: flex;
  justify-content: center;
  margin: -14px 0;
  position: relative;
  z-index: 1;
}
</style>
