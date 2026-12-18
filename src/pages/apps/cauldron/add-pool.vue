<template>
  <q-pull-to-refresh
    id="app-container"
    :class="getDarkModeClass(darkMode)"
    :style="{ paddingBottom: bottomPadding }"
    @refresh="refreshPage"
  >
    <HeaderNav
      title="Add Liquidity"
      backnavpath="/apps"
      class="apps-header"
    />

    <div class="q-pa-md text-bow" :class="getDarkModeClass(darkMode)">
      <CauldronHeaderMenu class="q-mb-md" />
      <!-- Success Display -->
      <q-banner v-if="chipnet">{{ $t('DexMainnetOnly', {}, 'DEX is available on mainnet.') }}</q-banner>
      <div v-else-if="completedPoolData.txid" class="q-mb-md">
        <q-card class="br-15 pt-card-2" :class="getDarkModeClass(darkMode)">
          <q-card-section class="text-center">
            <q-icon size="70px" name="check_circle" color="green-5" />
            <div class="text-h6 q-mt-md q-mb-sm">{{ $t('LiquidityAddedSuccessfully') }}</div>
            
            <div>{{ completedPoolData.market === 'guanaco' ? 'Guanaco · ' + feeTiers.find(t => t.value === completedPoolData.tier)?.label : 'Cauldron' }}</div>
            <!-- Deposited Amounts -->
            <div class="q-mt-md q-mb-md">
              <div class="text-body1">
                <div class="q-mb-xs">
                  <span class="text-weight-bold">{{ formatAmount(completedPoolData.tokenUnits, completedPoolData.tokenData.decimals) }}</span> {{ completedPoolData.tokenData.symbol }}
                </div>
                <div class="text-grey">+</div>
                <div class="q-mt-xs">
                  <span class="text-weight-bold">{{ formatAmount(completedPoolData.satoshis, 8) }}</span> BCH
                </div>
              </div>
            </div>

            <!-- Transaction ID -->
            <div class="q-mt-md">
              <div class="text-grey text-weight-medium text-caption q-mb-sm text-center">{{ $t('TransactionId') }}</div>
              <div 
                class="txid-container q-mx-auto"
                :class="getDarkModeClass(darkMode)"
                @click="copyTxid(completedPoolData?.txid)"
                style="cursor: pointer; max-width: 300px; padding: 8px 16px; border-radius: 8px; background: rgba(0,0,0,0.05); display: flex; align-items: center; justify-content: center; gap: 8px;"
              >
                <span class="txid-text">
                  {{ completedPoolData.txid.slice(0, 8) }}...{{ completedPoolData.txid.slice(-8) }}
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

            <!-- New Pool Button -->
            <div class="q-mt-md text-center">
              <q-btn
                :label="$t('AddMoreLiquidity')"
                no-caps
                unelevated
                class="button glassmorphic-button"
                :class="getDarkModeClass(darkMode)"
                @click="resetPool"
              />
            </div>
          </q-card-section>
        </q-card>
      </div>

      <!-- Add Liquidity Interface -->
      <div v-else>
        <q-card class="br-15 pt-card-2 q-mb-md" :class="getDarkModeClass(darkMode)">
          <q-card-section>
<div class="row items-start q-col-gutter-sm q-mb-md">
        <div class="col">
          <q-select v-model="dex" label="DEX" outlined dense emit-value map-options :disable="chipnet"
            :options="[{ label: 'Guanaco', value: 'guanaco' }, { label: 'Cauldron', value: 'cauldron' }]" />
        </div>
        <div v-if="dex === 'guanaco'" class="col">
          <q-select v-model="feeLevel" :label="$t('DexFeeTier')" outlined dense emit-value map-options
            :options="feeTiers" :display-value="feeTiers.find(t => t.value === feeLevel)?.label || $t('All')" />
        </div>
      </div>
            <!-- Token Selector -->
            <div class="q-mb-md">
              <div class="text-caption text-grey q-mb-xs">{{ $t('SelectToken') }}</div>
              <q-btn
                v-if="!selectedToken"
                :label="$t('SelectToken')"
                no-caps
                outline
                class="full-width"
                color="primary"
                @click="showTokenSelectDialog = true"
              />
              <div v-else class="row items-center q-pa-sm" style="border: 1px solid rgba(0,0,0,0.12); border-radius: 8px;">
                <img
                  v-if="selectedToken?.bcmr?.uris?.icon"
                  :src="getTokenImage(selectedToken.bcmr.uris.icon, selectedToken.token_id)"
                  height="30"
                  class="q-mr-sm"
                  @error="onImgError($event, selectedToken.token_id)"
                />
                <div class="col">
                  <div class="text-weight-bold">{{ tokenSymbol || $t('Unknown') }}</div>
                  <div class="text-caption text-grey">{{ selectedToken?.bcmr?.name || '' }}</div>
                </div>
                <div class="q-px-sm">
                  <q-btn flat dense no-caps :label="$t('Change')" size="md" @click="showTokenSelectDialog = true"/>
                </div>
                <q-btn
                  flat
                  dense
                  icon="close"
                  size="sm"
                  @click="selectedToken = null"
                />
              </div>
            </div>
            <div v-if="selectedToken">
              <div class="row items-center q-mb-sm">
                <div class="text-h6">{{ $t('PoolPricing') }}</div>
                <q-space/>
                <q-toggle
                  v-model="usePoolPricing"
                  :disable="!poolPricing"
                  :label="$t('UsePoolPricing')"
                  @update:model-value="syncBchAmountFromTokenAmount"
                />
              </div>
              <div class="text-h5" :class="usePoolPricing ? '' : 'text-grey'">
                <template v-if="poolPricing">{{ parsedPoolPricing }} BCH / {{ tokenSymbol }}</template>
                <span v-else>—</span>
              </div>
              <div v-if="referenceTierLabel" class="text-caption q-mt-xs">{{ $t('DexOtherTierPrice', { tier: referenceTierLabel }) }}</div>
              <q-slide-transition>
                <q-banner v-if="!usePoolPricing" class="q-mt-sm q-mb-md rounded-borders shadow-2">
                  <template v-slot:avatar>
                    <q-icon name="warning"/>
                  </template>
                  <div class="text-body1">{{ $t('Warning') }}:</div>
                  <div class="text-subtitle">
                    {{ $t('CauldronUsePoolPricingWarning') }}
                  </div>
                </q-banner>
              </q-slide-transition>
            </div>
          </q-card-section>
        </q-card>
    
        <q-card v-if="selectedToken" class="br-15 pt-card-2 q-mb-md" :class="getDarkModeClass(darkMode)">
          <q-card-section>
            <div class="text-h5 q-mb-md">{{ $t('DepositAmount') }}</div>

            <div>
              <div class="text-caption">{{ $t('Balance') }}:</div>
              <div class="row justify-between">
                <q-btn size="md" padding="none sm" outline color="pt-primary1" @click="setTokenAmountBalance">
                  {{ formatAmount(tokenBalance, tokenDecimals) }} {{ tokenSymbol }}
                </q-btn>
                <q-btn size="md" padding="none sm" outline color="pt-primary1" @click="setBchAmountBalance">
                  {{ formatAmount(satoshisBalance, 8) }} BCH
                </q-btn>
              </div>
            </div>
            <div class="value-bar-container q-mt-md q-mb-md">
              <div class="row items-center no-wrap q-gutter-x-sm justify-between q-mb-sm">
                <div class="text-body2">
                  <div class="text-grey text-caption">{{ tokenSymbol }}</div>
                  <div>{{ formatAmount(tokenValueInFiat, 2) }} {{ selectedMarketCurrency }}</div>
                </div>
                <div class="text-right text-body2">
                  <div class="text-grey text-caption">BCH</div>
                  <div>{{ formatAmount(bchValueInFiat, 2) }} {{ selectedMarketCurrency }}</div>
                </div>
              </div>
              <div class="value-bar shadow-2">
                <div
                  class="bar-segment token-segment"
                  :style="{
                    width: tokenValueInFiat > 0 ? `${(tokenValueInFiat / totalValueInFiat) * 100}%`: '0%'
                  }"
                />
                <div
                  class="bar-segment bch-segment"
                  :style="{
                    width: bchValueInFiat > 0 ? `${(bchValueInFiat / totalValueInFiat) * 100}%` : '0%'
                  }"
                />
              </div>
            </div>
            <CustomInput
              ref="tokenInputRef"
              :no-keyboard="true"
              :model-value="tokenAmount"
              @update:model-value="onTokenAmountInput"
              @keyboard-state-change="onTokenKeyboardStateChange"
              :input-symbol="tokenSymbol"
              :label="$t('Token') + ' ' + $t('Amount')"
              :asset="selectedTokenAsAsset"
              :decimal-obj="{ min: 0, max: tokenDecimals }"
            />

            <CustomInput
              ref="bchInputRef"
              :no-keyboard="true"
              :model-value="bchAmount"
              @update:model-value="onBchAmountInput"
              @keyboard-state-change="onBchKeyboardStateChange"
              input-symbol="BCH"
              :label="$t('BCHAmount')"
              :asset="bchAsset"
              :decimal-obj="{ min: 0, max: 8 }"
            />

            <div
              v-if="bchAmount && tokenAmount"
              class="q-mb-md"
            >
              <div
                v-if="insufficientBalanceMessage"
                class="insufficient-balance-alert q-mb-md"
                :class="getDarkModeClass(darkMode)"
              >
                <q-icon name="info" size="16px" class="q-mr-xs" />
                <span class="insufficient-balance-text">{{ insufficientBalanceMessage }}</span>
              </div>
            </div>
          </q-card-section>
        </q-card>
        <TokenSelectDialog :swap-markets="dex === 'guanaco'" v-model="showTokenSelectDialog" @select-token="onTokenSelect"/>
      </div>
    </div>

    <KeyboardSlidePanel
      :panel-visible="panelVisible"
      :keyboard-state="keyboardState"
      hide-check-key
      @addKey="routeKey($event)"
      @makeKeyAction="routeAction($event)"
      @backPressed="keyboardState = 'dismiss'"
    >
      <template #slide>
        <DragSlide
          disable-absolute-bottom
          :text="$t('AddLiquidity')"
          :disable="!slideReady || Boolean(insufficientBalanceMessage)"
          @swiped="securityCheck"
        />
      </template>
    </KeyboardSlidePanel>
  </q-pull-to-refresh>
</template>
<script>
import { broadcastDexTransaction } from 'src/utils/crypto'
// import { mockFetchTokensList } from 'src/wallet/cauldron/mock';
import { fetchGuanacoPools } from 'src/wallet/cauldron/api'
import { resolveSwapMarket, fetchSwapMarkets, fetchTokenLatestPrice, fetchTokensList } from "src/wallet/cauldron/tokens";
import { decimalToSwapUnits } from 'src/wallet/cauldron/transact'
import { selectFundingUtxos, watchtowerUtxosToSpendableCoins } from 'src/wallet/cauldron/utils';
import { createPoolTransaction, fetchWalletPools } from 'src/wallet/cauldron/wallet-pool';
import { usePoolMarket, useCauldronValueFormatters } from "src/composables/cauldron/ui-helpers";

import { getDarkModeClass } from "src/utils/theme-darkmode-utils";
import { getExplorerLink } from "src/utils/send-page-utils";
import { useQuasar } from 'quasar';
import { useI18n } from 'vue-i18n';
import { useStore } from "vuex";
import { ref, computed, defineComponent, onMounted, onBeforeUnmount, watch } from "vue";
import HeaderNav from 'src/components/header-nav';
import CauldronHeaderMenu from "src/components/cauldron/CauldronHeaderMenu.vue";
import TokenSelectDialog from "src/components/cauldron/TokenSelectDialog.vue";
import SecurityCheckDialog from 'src/components/SecurityCheckDialog.vue';
import CustomInput from 'src/components/CustomInput.vue';
import DragSlide from 'src/components/drag-slide.vue';
import KeyboardSlidePanel from 'src/components/KeyboardSlidePanel.vue';

export default defineComponent({
  name: 'cauldron-add-pool',
  components: {
    HeaderNav,
    CauldronHeaderMenu,
    TokenSelectDialog,
    CustomInput,
    DragSlide,
    KeyboardSlidePanel,
  },
  props: {
    tokenId: String,
  },
  setup(props) {
    const { t: $t } = useI18n();
    const { dex, feeLevel, feeTiers, chipnet } = usePoolMarket(true);
    const $q = useQuasar();
    const $store = useStore();
    const darkMode = computed(() => $store.getters['darkmode/getStatus']);
    
    // Wallet index for detecting wallet switches
    const walletIndex = computed(() => $store.getters['global/getWalletIndex']);
    const walletIdentity = computed(() => $store.getters['global/getWalletHashByIndex'](walletIndex.value))

    /** @type {import('vue').Ref<import('src/wallet/cauldron/tokens').CauldronTokenData>} */
    const selectedToken = ref()
    const tokenSymbol = computed(() => selectedToken.value?.bcmr?.token?.symbol || '');
    const tokenDecimals = computed(() => selectedToken.value?.bcmr?.token?.decimals || 0);
    const selectedTokenAsAsset = computed(() => {
      if (!selectedToken.value?.token_id) return
      const assetId = `ct/${selectedToken.value?.token_id}`;
      const asset = $store.getters['assets/getAsset'](assetId)
      if (asset?.[0]) return asset[0]
      return {
        id: assetId,
        symbol: selectedToken.value?.bcmr?.token?.symbol,
        name: selectedToken.value?.bcmr?.name,
        logo: selectedToken.value?.bcmr?.uris?.icon 
          ? getTokenImage(selectedToken.value?.bcmr?.uris?.icon, selectedToken.value.token_id)
          : '',
      }
    })

    const bchAsset = computed(() => {
      const asset = $store.getters['assets/getAsset']('bch')
      if (asset?.[0]) return asset[0]
      return {
        id: 'bch',
        symbol: 'BCH',
        name: 'Bitcoin Cash',
        logo: 'bch-logo.png',
      }
    })

    // remove later
    // onMounted(() => {
    //   mockFetchTokensList()
    //     .then(tokens => selectedToken.value = tokens[0])
    // })


    const poolPricing = ref(0)
    const referenceTierLabel = ref('')
    const reserveRatio = ref(null)
    const parsedPoolPricing = computed(() => {
      if (!poolPricing.value) return
      const decimals = 8 - tokenDecimals.value;
      return (poolPricing.value / 10 ** decimals).toFixed(8)
    })
    const usePoolPricing = ref(true)
    let priceRequest = 0
    async function fetchPoolPrice() {
      const request = ++priceRequest
      const token = selectedToken.value?.token_id
      const tier = feeLevel.value
      poolPricing.value = 0
      reserveRatio.value = null
      referenceTierLabel.value = ''
      usePoolPricing.value = false
      if (!token || chipnet.value) return
      let ratio
      let otherTier = ''
      try {
        if (dex.value === 'guanaco') {
          const available = await fetchGuanacoPools(token)
          let pools = available.filter(pool => pool.feeLevel === tier)
          if (!pools.length && available.length) {
            const deepest = available.reduce((best, pool) => pool.output.amount > best.output.amount ? pool : best)
            pools = available.filter(pool => pool.feeLevel === deepest.feeLevel)
            otherTier = feeTiers.find(option => option.value === deepest.feeLevel).label
          }
          const sats = pools.reduce((sum, pool) => sum + pool.output.amount, 0n)
          const units = pools.reduce((sum, pool) => sum + pool.output.token.amount, 0n)
          if (sats > 0n && units > 0n) ratio = { sats, units }
        }
        if (!ratio) {
          const price = Number(await fetchTokenLatestPrice(token))
          if (Number.isFinite(price) && price > 0) {
            const [digits, exponent] = price.toExponential(15).split('e')
            const shift = Number(exponent) - 15
            ratio = {
              sats: BigInt(digits.replace('.', '')) * 10n ** BigInt(Math.max(0, shift)),
              units: 10n ** BigInt(Math.max(0, -shift))
            }
          }
        }
      } finally {
        if (request === priceRequest) {
          reserveRatio.value = ratio || null
          poolPricing.value = ratio ? Number(ratio.sats) / Number(ratio.units) : 0
          referenceTierLabel.value = otherTier
          usePoolPricing.value = poolPricing.value > 0
        }
      }
    }
    watch([dex, feeLevel], () => {
      bchAmount.value = ''
      tokenAmount.value = ''
      fetchPoolPrice().catch(() => {})
    })

    const selectedMarketCurrency  = computed(() => $store.getters['market/selectedCurrency']?.symbol)
    const bchPriceInFiat = computed(() => $store.getters['market/getAssetPrice']('bch', selectedMarketCurrency.value))

    const keyboardState = ref('dismiss')
    const activeInput = ref(null)
    const tokenInputRef = ref(null)
    const bchInputRef = ref(null)

    function onTokenKeyboardStateChange(state) {
      activeInput.value = 'token'
      keyboardState.value = state
    }
    function onBchKeyboardStateChange(state) {
      activeInput.value = 'bch'
      keyboardState.value = state
    }

    const submitting = ref(false)
    let mounted = true
    onBeforeUnmount(() => { mounted = false })
    const slideReady = computed(() => !chipnet.value && !submitting.value && satoshis.value > 0n && tokenUnits.value > 0n)
    const panelVisible = computed(() => keyboardState.value === 'show' || slideReady.value)
    const bottomPadding = computed(() => panelVisible.value ? '320px' : '0px')

    function routeKey(key) {
      if (activeInput.value === 'token') tokenInputRef.value?.setAmount(key)
      else if (activeInput.value === 'bch') bchInputRef.value?.setAmount(key)
    }
    function routeAction(action) {
      if (activeInput.value === 'token') tokenInputRef.value?.makeKeyAction(action)
      else if (activeInput.value === 'bch') bchInputRef.value?.makeKeyAction(action)
    }

    const showTokenSelectDialog = ref(false)
    function onTokenSelect(tokenData) {
      const prevTokenId = selectedToken.value?.token_id
      selectedToken.value = tokenData
      if (selectedToken.value?.token_id !== prevTokenId) {
        tokenAmount.value = ''
        bchAmount.value = ''
        selectedTokenBalance.value = 0n;
        poolPricing.value = 0
        updateBalance().catch(() => {});
      }
      fetchPoolPrice().catch(() => {}).then(() => {
        if (tokenAmount.value) syncBchAmountFromTokenAmount()
        else if (bchAmount.value) syncTokenAmountFromBch()
      })
    }

    const tokenAmount = ref()
    const bchAmount = ref()
    const tokenUnits = computed(() => decimalToSwapUnits(tokenAmount.value, tokenDecimals.value))
    const satoshis = computed(() => decimalToSwapUnits(bchAmount.value, 8))

    function setTokenAmountBalance() {
      tokenAmount.value = displayUnits(tokenBalance.value, tokenDecimals.value);
      syncBchAmountFromTokenAmount();
    }

    function setBchAmountBalance() {
      bchAmount.value = displayUnits(satoshisBalance.value, 8);
      syncTokenAmountFromBch();
    }

    function displayUnits(units, decimals) {
      const digits = units.toString().padStart(decimals + 1, '0')
      if (!decimals) return digits
      return (digits.slice(0, -decimals) + '.' + digits.slice(-decimals)).replace(/0+$/, '').replace(/\.$/, '')
    }

    function onTokenAmountInput(value) {
      if (value === tokenAmount.value) return
      tokenAmount.value = value
      syncBchAmountFromTokenAmount()
    }

    function onBchAmountInput(value) {
      if (value === bchAmount.value) return
      bchAmount.value = value
      syncTokenAmountFromBch()
    }

    function syncTokenAmountFromBch() {
      const ratio = reserveRatio.value
      if (!ratio || !usePoolPricing.value) return
      tokenAmount.value = displayUnits(satoshis.value * ratio.units / ratio.sats, tokenDecimals.value)
    }

    function syncBchAmountFromTokenAmount() {
      const ratio = reserveRatio.value
      if (!ratio || !usePoolPricing.value) return
      bchAmount.value = displayUnits(tokenUnits.value * ratio.sats / ratio.units, 8)
    }

    const tokenValueInBch = computed(() => {
      const ratio = reserveRatio.value
      if (!ratio) return
      return Number(tokenUnits.value * ratio.sats / ratio.units) / 1e8
    })
    const tokenValueInFiat = computed(() => {
      if (!tokenValueInBch.value || !bchPriceInFiat.value) return
      const mult = 10 ** 2
      return tokenValueInBch.value * bchPriceInFiat.value * mult
    })
    const bchValueInFiat = computed(() => {
      if (!satoshis.value || !bchPriceInFiat.value) return
      const mult = 10 ** 2
      return (Number(satoshis.value) * bchPriceInFiat.value / 10 ** 8) * mult
    })
    const totalValueInFiat = computed(() => {
      return bchValueInFiat.value + tokenValueInFiat.value
    })

    let balanceRequest = 0
    async function updateBalance() {
      const request = ++balanceRequest
      const index = walletIndex.value
      if (chipnet.value || !mounted) return
      const identity = walletIdentity.value
      const current = () => mounted && !chipnet.value && index === walletIndex.value && identity === walletIdentity.value && request === balanceRequest
      const { bchWallet } = await loadWalletForTrade();
      if (!current()) return
      const bchBalanceFetch = bchWallet.getBalance().then(response => {
        if (current()) $store.commit('assets/updateAssetBalance', { id: 'bch', balance: response.balance, spendable: response.spendable })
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
          if (!current()) return
          $store.commit('assets/updateAssetBalance', { id: tokenAssetId, balance: response.balance })
          if (selectedToken.value?.token_id == tokenId) {
            selectedTokenBalance.value = BigInt(response.balance);
          }
        })
      }
      return Promise.all([bchBalanceFetch, tokenBalanceFetch])
    }

    const selectedTokenBalance = ref(0n);
    const tokenBalance = computed(() => {
      if (!selectedToken.value) return
      const assets = $store.getters['assets/getAssets'];
      const tokenAssetId = `ct/${selectedToken.value.token_id}`;
      const tokenAsset = assets?.find(asset => asset?.id === tokenAssetId);
      if (!tokenAsset) return selectedTokenBalance.value;
      const tokenBalance = BigInt(tokenAsset?.balance || 0);
      return tokenBalance
    })

    const satoshisBalance = computed(() => {
      const assets = $store.getters['assets/getAssets'];
      const bchAsset = assets?.find(asset => asset?.id === 'bch');
      const balance = bchAsset?.spendable ?? bchAsset?.balance
      const bchBalanceSats = BigInt(Math.floor(Number(balance || 0) * 10 ** 8));
      return bchBalanceSats;
    })

    const insufficientBalanceMessage = computed(() => {
      if (!tokenUnits.value || !satoshis.value) return ''
      // Check which one is insufficient
      if (tokenUnits.value > tokenBalance.value) {
        return $t('InsufficientTokenBalance', { token: tokenSymbol.value || $t('Token') });
      } else if(satoshis.value >= satoshisBalance.value) {
        // Token balance is sufficient, but BCH for fees is not
        return $t('InsufficientBCHBalance');
      }
      return ''
    })

    function securityCheck(resetSwipe=() => {}) {
      if (!slideReady.value || insufficientBalanceMessage.value) return resetSwipe()
      const index = walletIndex.value
      const identity = walletIdentity.value
      const token = selectedToken.value
      const units = tokenUnits.value
      const sats = satoshis.value
      const tier = feeLevel.value
      const market = dex.value
      const authorized = () => mounted && !chipnet.value && index === walletIndex.value && identity === walletIdentity.value &&
        selectedToken.value === token && units === tokenUnits.value && sats === satoshis.value &&
        tier === feeLevel.value && market === dex.value
      $q.dialog({ component: SecurityCheckDialog })
        .onOk(() => authorized() ? addLiquidityPool(authorized) : resetSwipe())
        .onCancel(() => resetSwipe?.())
    }

    const completedPoolData = ref({
      txid: '',
      tokenUnits: 0n,
      satoshis: 0n,
      tokenData: { category: '', name: '', decimals: 0, symbol: '', imageUrl: '' },
    })

    // Watch for wallet switching - reset all local state when wallet changes
    watch([walletIndex, walletIdentity, chipnet], () => {
      
      // Reset completed pool state
      completedPoolData.value = {
        txid: '',
        tokenUnits: 0n,
        satoshis: 0n,
        tokenData: { category: '', name: '', decimals: 0, symbol: '', imageUrl: '' },
      };
      
      // Reset input amounts
      tokenAmount.value = '';
      bchAmount.value = '';
      
      // Reset token balance (will be refreshed)
      selectedTokenBalance.value = 0n;
      
      // Refresh balances for new wallet
      updateBalance().catch(() => {});
    });

    async function addLiquidityPool(authorized) {
      if (submitting.value || !authorized()) return
      submitting.value = true
      let dialog
      try {
        const market = dex.value
        const tier = feeLevel.value
        const _tokenData = selectedToken.value
        const _tokenUnits = tokenUnits.value
        const _satoshis = satoshis.value

        dialog = $q.dialog({
          title: $t('AddingLiquidity'),
          persistent: true,
          progress: true,
          ok: false,
          cancel: false,
          color: 'primary',
          class: `br-15 pt-card-2 text-bow ${getDarkModeClass(darkMode.value)}`,
        })
        dialog.update({ message: $t('LoadingWallet') })
        const { bchWallet, libuathWallet } = await loadWalletForTrade()
        if (!authorized() || !walletIdentity.value || bchWallet.walletHash !== walletIdentity.value) throw new Error('Active wallet changed')

        dialog.update({ message: $t('FetchingUtxos') })
        const bchUtxos = await bchWallet.getUtxos()
        const tokenUtxos = await bchWallet.getUtxos({ category: _tokenData.token_id });

        const utxos = selectFundingUtxos(bchUtxos, tokenUtxos, _tokenData.token_id)
        const spendableCoins = watchtowerUtxosToSpendableCoins({ utxos, wallet: libuathWallet })

        dialog.update({ message: $t('CheckingForExistingPools', 'Checking for existing pools') })
        const registered = await bchWallet.getNewAddressSet(0)
        if (!registered?.addresses) throw new Error('Could not register the pool payout address with Watchtower.')
        const addressSet = registered.addresses
        const _ownerAddress = addressSet.receiving
        const walletPools = market === 'cauldron' ? await fetchWalletPools(_ownerAddress, _tokenData.token_id) : []
        let existingPool = undefined
        if (walletPools.length) existingPool = walletPools[0]

        dialog.update({ message: $t('BuildingTransaction' )})
        if (!authorized()) throw new Error('Deposit details changed. Review the deposit again.')
        const txHex = createPoolTransaction({
          dex: market, feeLevel: tier,
          tokenId: _tokenData.token_id,
          tokens: _tokenUnits,
          satoshis: _satoshis,
          ownerAddress: _ownerAddress,
          spendableCoins: spendableCoins,
          existingPool: existingPool,
        })

        dialog.update({ message: $t('BroadcastingTransaction') })
        const broadcastResult = await broadcastDexTransaction(bchWallet, txHex)
        if (broadcastResult.data?.error) throw new Error(broadcastResult?.data?.error)
        // const broadcastResult = { data: {txid: 'text' } }
        // console.log(txHex)

        completedPoolData.value = {
          txid: broadcastResult?.data?.txid,
          market, tier,
          tokenUnits: _tokenUnits,
          satoshis: _satoshis,
          tokenData: {
            category: _tokenData?.bcmr?.token?.category || '',
            name: _tokenData?.bcmr?.name || '',
            symbol: _tokenData?.bcmr?.token?.symbol || '',
            decimals: _tokenData?.bcmr?.token?.decimals || 0,
            imageUrl: _tokenData?.bcmr?.uris?.icon || '',
          }
        }

        const attributeData = {
          action: 'add-liquidity',
          tokenUnits: String(_tokenUnits),
          satoshis: String(_satoshis),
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
          key: market === 'guanaco' ? 'guanaco-pool' : 'cauldron-pool',
          value: JSON.stringify(attributeData),
        }

        bchWallet.watchtower.BCH._api.post("transactions/attributes/", data).catch(console.error)
        dialog.hide()
      } catch(error) {

        dialog?.update?.({ title: $t('Error'), message: String(error) })
      } finally {
        submitting.value = false
        dialog?.update?.({ persistent: false, progress: false, ok: true })
      }
    }

    const explorerLink = computed(() => {
      if (!completedPoolData.value.txid) return '';
      return getExplorerLink(completedPoolData.value.txid, false);
    });

    function resetPool() {
      completedPoolData.value = {
        txid: '',
        tokenUnits: 0n,
        satoshis: 0n,
        tokenData: { category: '', name: '', decimals: 0, symbol: '', imageUrl: '' },
      };
      tokenAmount.value = '';
      bchAmount.value = '';
    }

    async function refreshPage(done=() => {}) {
      try {
        // Add any refresh logic here if needed
      } finally {
        done?.()
      }
    }

    onMounted(async () => {
      if (chipnet.value || !props.tokenId) return
      const tokens = dex.value === 'guanaco' ? await fetchSwapMarkets() : await fetchTokensList({ token_id: props.tokenId })
      const initial = tokens.find(token => token.token_id === props.tokenId)
      const verified = initial && await resolveSwapMarket(initial)
      if (mounted && !chipnet.value && verified) onTokenSelect(verified)
    })

    const {
      formatAmount,
      getTokenImage,
      onImgError,
      copyTxid,
      loadWalletForTrade,
    } = useCauldronValueFormatters();

    return {
      darkMode,
      selectedToken,
      tokenSymbol,
      tokenDecimals,
      selectedTokenAsAsset,
      bchAsset,
      poolPricing, parsedPoolPricing, referenceTierLabel,
      usePoolPricing,
      selectedMarketCurrency,
      dex, feeLevel, feeTiers, chipnet, showTokenSelectDialog,
      onTokenSelect,
      getTokenImage,

      tokenAmount,
      bchAmount,
      setTokenAmountBalance,
      setBchAmountBalance,
      onTokenAmountInput,
      onBchAmountInput,
      syncBchAmountFromTokenAmount,
      syncTokenAmountFromBch,
      tokenValueInFiat,
      bchValueInFiat,
      totalValueInFiat,
      tokenBalance,
      satoshisBalance,
      insufficientBalanceMessage,
      keyboardState,
      activeInput,
      tokenInputRef,
      bchInputRef,
      onTokenKeyboardStateChange,
      onBchKeyboardStateChange,
      slideReady,
      panelVisible,
      bottomPadding,
      routeKey,
      routeAction,

      securityCheck,
      completedPoolData,
      explorerLink,
      formatAmount,
      copyTxid,
      resetPool,
      onImgError,

      refreshPage,
      getDarkModeClass,
    }
  }
})
</script>

<style lang="scss" scoped>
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

.value-bar {
  height: 12px;
  border-radius: 6px;
  overflow: hidden;
  display: flex;
  background: rgba(0,0,0,0.1);
  display: flex;
  justify-content: center;

  .bar-segment {
    height: 100%;
    transition: width 0.3s ease;
  }

  .bar-segment.token-segment {
    background-color: var(--q-primary);
  }

  .bar-segment.bch-segment {
    background-color: var(--q-secondary);
  }
}
</style>
