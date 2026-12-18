<template>
  <q-pull-to-refresh
    id="app-container"
    :class="getDarkModeClass(darkMode)"
    @refresh="refreshPage"
  >
<HeaderNav
      title="DEX"
      backnavpath="/apps"
      class="apps-header"
    />
    
    <div class="q-pa-md text-bow" :class="getDarkModeClass(darkMode)">
      <CauldronHeaderMenu class="q-mb-md" />
<div class="row items-start q-col-gutter-sm q-mb-md">
        <div class="col">
          <q-select v-model="dex" label="DEX" outlined dense emit-value map-options :disable="chipnet"
            :options="[{ label: 'Guanaco', value: 'guanaco' }, { label: 'Cauldron', value: 'cauldron' }]" />
        </div>
        <div v-if="dex === 'guanaco'" class="col">
          <q-select v-model="feeLevel" :label="$t('DexFeeTier')" outlined dense emit-value map-options
            :options="[{ label: $t('All'), value: null }, ...feeTiers]" :display-value="feeTiers.find(t => t.value === feeLevel)?.label || $t('All')" />
        </div>
      </div>
      <q-banner v-if="chipnet">{{ $t('DexMainnetOnly', {}, 'DEX is available on mainnet.') }}</q-banner>
      <div v-else-if="poolError" class="text-center q-pa-md">
        {{ $t('NetworkError') }} <q-btn flat icon="refresh" @click="fetchMicroPools" />
      </div>
      <div v-else-if="fetchingPools && poolsWithTokenData.length === 0" class="text-center q-pa-lg">
        <q-spinner size="3em" color="primary" />
        <div class="q-mt-md text-grey">{{ $t('LoadingPools') }}</div>
      </div>

      <!-- Empty State -->
      <div v-else-if="poolsWithTokenData.length === 0" class="text-center q-pa-lg">
        <q-icon name="water_drop" size="80px" color="grey-5" />
        <div class="text-h6 q-mt-md q-mb-sm">{{ $t('NoPoolsFound') }}</div>
        <q-btn
          no-caps
          :label="$t('AddPool')"
          color="primary"
          rounded
          :to="{ name: 'app-cauldron-add-pool', query: { dex, feeLevel: feeLevel ?? undefined } }"
        />
      </div>

      <!-- Pools List -->
      <div v-else>
        <div class="row items-center q-mb-md">
          <div class="text-h6">{{ $t('YourLiquidityPools') }} ({{ poolsWithTokenData.length }})</div>
          <q-space/>
          <q-btn
            no-caps
            :label="$t('AddPool')"
            color="primary"
            rounded
            :to="{ name: 'app-cauldron-add-pool', query: { dex, feeLevel: feeLevel ?? undefined } }"
          />
        </div>
        <q-slide-transition>
          <div v-if="fetchingPools" class="q-my-md text-grey text-center">
            {{ $t('LoadingPools') }}
            <q-spinner color="primary" />
          </div>
        </q-slide-transition>
        <div class="row q-col-gutter-md">
          <div
            v-for="pool in poolsWithTokenData"
            :key="`${pool.new_utxo_txid}-${pool.new_utxo_n}`"
            class="col-12 col-md-6"
          >
            <q-card class="br-15 pt-card-2" :class="getDarkModeClass(darkMode)">
              <q-card-section>
                <div class="row items-center q-mb-md">
                  <img
                    v-if="pool.tokenData?.bcmr?.uris?.icon"
                    :src="getTokenImage(pool.tokenData.bcmr.uris.icon, pool.token_id)"
                    height="40"
                    width="40"
                    class="q-mr-sm br-4"
                    @error="onImgError($event, pool.token_id)"
                  />
                  <div class="col">
                    <div class="text-weight-bold text-h6">
                      {{ pool.tokenData?.bcmr?.token?.symbol || $t('Unknown') }}
                    </div>
                    <div class="text-caption text-grey">
                      {{ pool.tokenData?.bcmr?.name || pool.token_id.slice(0, 10) }}
                      <span v-if="pool.dex === 'guanaco'"> · Guanaco {{ feeTiers.find(t => t.value === pool.feeLevel)?.label }}</span>
                    </div>
                  </div>
                  <q-space/>
                  <q-btn
                    no-caps
                    :label="$t('Withdraw')"
                    rounded
                    color="primary"
                    class="q-mr-sm"
                    @click="securityCheckWithdrawPool(pool)"
                  />
                  <!-- To add later to view pool history -->
                  <q-btn
                    flat
                    round
                    dense
                    icon="more_vert"
                    :class="getDarkModeClass(darkMode)"
                  >
                    <q-menu class="pt-card-2 text-bow" :class="getDarkModeClass(darkMode)">
                      <q-list>
                        <q-item
                          clickable
                          v-close-popup
                          :href="getAddressExplorerLink(pool.poolAddress)"
                          target="_blank"
                        >
                          <q-item-section avatar>
                            <q-icon name="open_in_new" />
                          </q-item-section>
                          <q-item-section>
                            <q-item-label>{{ $t('ViewInExplorer') }}</q-item-label>
                          </q-item-section>
                        </q-item>
                        <q-item
                          v-if="dex === 'cauldron'"
                          clickable
                          v-close-popup
                          :to="{
                            name: 'app-cauldron-pool',
                            query: { poolId: pool.pool_id }
                          }"
                        >
                          <q-item-section avatar>
                            <q-icon name="history" />
                          </q-item-section>
                          <q-item-section>
                            <q-item-label>{{ $t('ViewHistory') }}</q-item-label>
                          </q-item-section>
                        </q-item>
                      </q-list>
                    </q-menu>
                  </q-btn>
                </div>

                <q-separator class="q-my-md" />

                <div class="row q-col-gutter-md">
                  <div class="col-6">
                    <div class="text-caption text-grey q-mb-xs">{{ $t('BCHAmount') }}</div>
                    <div class="text-h6 text-weight-bold">
                      {{ formatAmount(pool.sats, 8) }} BCH
                    </div>
                  </div>
                  <div class="col-6">
                    <div class="text-caption text-grey q-mb-xs">{{ $t('TokenAmount') }}</div>
                    <div class="text-h6 text-weight-bold">
                      {{ formatTokenAmount(pool.token_amount, pool.tokenData) }}
                      {{ pool.tokenData?.bcmr?.token?.symbol || '' }}
                    </div>
                  </div>
                </div>

                <q-separator class="q-my-md" />

                <div class="row items-center justify-between q-mb-sm">
                  <div class="text-caption text-grey">
                    {{ $t('Address') }}
                  </div>

                  <a
                    :href="getAddressExplorerLink(pool.poolAddress)"
                    target="_blank"
                    class="text-primary text-caption"
                    style="text-decoration: none;"
                  >
                    {{ pool.poolAddress?.slice(0, 12) }}...{{ pool.poolAddress?.slice(-10) }}
                    <q-icon name="open_in_new" size="14px" class="q-ml-xs" />
                  </a>
                </div>

                <div class="row items-center justify-between">
                  <div class="text-caption text-grey">
                    {{ $t('TransactionId') }}
                  </div>
                  <a
                    :href="getExplorerLink(pool.new_utxo_txid, false)"
                    target="_blank"
                    class="text-primary text-caption"
                    style="text-decoration: none;"
                  >
                    {{ pool.new_utxo_txid.slice(0, 8) }}...{{ pool.new_utxo_txid.slice(-8) }}
                    <q-icon name="open_in_new" size="14px" class="q-ml-xs" />
                  </a>
                </div>
              </q-card-section>
            </q-card>
          </div>
        </div>
      </div>
    </div>

  </q-pull-to-refresh>
</template>
<script>
import { broadcastDexTransaction } from 'src/utils/crypto'
import { fetchWalletPools, generateWithdrawPoolTx, PoolWithdrawalNeedsBch, pkhashToPoolAddress } from "src/wallet/cauldron/wallet-pool";
import { selectFundingUtxos, watchtowerUtxosToSpendableCoins } from 'src/wallet/cauldron/utils'
import { asyncSleep } from "src/wallet/transaction-listener";
import { fetchTokensList, fetchSwapMarkets } from "src/wallet/cauldron/tokens";
import { getDarkModeClass } from "src/utils/theme-darkmode-utils";
import { getExplorerLink } from 'src/utils/send-page-utils';
import { loadWallet } from "src/wallet";
import { getWalletByNetwork } from 'src/wallet/chipnet';
import { usePoolMarket, useCauldronValueFormatters } from "src/composables/cauldron/ui-helpers";
import { useQuasar } from 'quasar';
import { useI18n } from 'vue-i18n';
import { useStore } from "vuex";
import { defineComponent, computed, ref, onBeforeUnmount, watch } from "vue";
import HeaderNav from 'src/components/header-nav';
import CauldronHeaderMenu from "src/components/cauldron/CauldronHeaderMenu.vue";
import SecurityCheckDialog from 'src/components/SecurityCheckDialog.vue';


export default defineComponent({
  name: 'cauldron-pool',
  components: {
    HeaderNav,
    CauldronHeaderMenu,
  },
  setup() {
    const { t: $t } = useI18n();
    const $store = useStore();
    const $q = useQuasar();
    const darkMode = computed(() => $store.getters['darkmode/getStatus']);
    
    // Wallet index for detecting wallet switches
    const walletIndex = computed(() => $store.getters['global/getWalletIndex']);
    const walletIdentity = computed(() => $store.getters['global/getWalletHashByIndex'](walletIndex.value))

    /** @type {import('vue').Ref<import('src/wallet').Wallet>} */
    const wallet = ref();
    const { dex, feeLevel, feeTiers, chipnet } = usePoolMarket();
    const pools = ref([])
    const fetchingPools = ref(false)
    const poolError = ref(false)
    const tokenData = ref([])
    let request = 0
    let mounted = true
    let withdrawing = false
    onBeforeUnmount(() => { mounted = false; request++ })

    async function fetchMicroPools() {
      const id = ++request
      pools.value = []
      poolError.value = false
      if (chipnet.value) { fetchingPools.value = false; return }
      fetchingPools.value = true
      const market = dex.value
      try {
        const activeWallet = await loadWallet('BCH', walletIndex.value)
        const { receiving } = await activeWallet.BCH.getAddressSetAt(0)
        const positions = await fetchWalletPools(receiving, undefined, market)
        if (id !== request) return
        wallet.value = activeWallet
        pools.value = positions
        if (positions.length) {
          const ids = [...new Set(positions.map(p => p.token_id))]
          const tokens = market === 'guanaco' ? await fetchSwapMarkets() : await fetchTokensList({ token_id: ids })
          if (id === request) tokenData.value = tokens
        }
      } catch {
        if (id === request && !pools.value.length) poolError.value = true
      } finally {
        if (id === request) fetchingPools.value = false
      }
    }
    watch([walletIndex, walletIdentity, dex, chipnet], fetchMicroPools, { immediate: true })

    // Computed property to match pools with token data
    const poolsWithTokenData = computed(() => {
      return pools.value.filter(pool => dex.value !== 'guanaco' || feeLevel.value == null || pool.feeLevel === feeLevel.value).map(pool => {
        const tokenInfo = tokenData.value.find(token => token.token_id === pool.token_id)
        return {
          ...pool,
          poolAddress: pkhashToPoolAddress(pool.pkh, pool.feeLevel),
          tokenData: tokenInfo || null
        }
      })
    })

    function securityCheckWithdrawPool(pool) {
      if (chipnet.value || withdrawing) return
      const id = request
      const identity = walletIdentity.value
      const authorized = () => mounted && !chipnet.value && id === request && identity === walletIdentity.value &&
        poolsWithTokenData.value.some(p => p.new_utxo_txid === pool.new_utxo_txid && p.new_utxo_n === pool.new_utxo_n)
      $q.dialog({ component: SecurityCheckDialog }).onOk(() => withdrawPool(pool, authorized))
    }

    /**
     * 
     * @param {import('src/wallet/cauldron/pool').MicroPool} pool 
     */
    async function withdrawPool(pool, authorized) {
      if (withdrawing || !authorized()) return
      withdrawing = true
      let dialog
      try {
        dialog = $q.dialog({
          title: $t('WithdrawingPool'),
          persistent: true,
          progress: true,
          ok: false,
          cancel: false,
          color: 'primary',
          class: `br-15 pt-card-2 text-bow ${getDarkModeClass(darkMode.value)}`,
        })

        dialog.update({ message: $t('LoadingWallet') })
        if (!wallet.value || !pools.value.some(p => p.new_utxo_txid === pool.new_utxo_txid && p.new_utxo_n === pool.new_utxo_n)) throw new Error('Pool selection changed')

        const bchWallet = getWalletByNetwork(wallet.value, 'bch')
        if (!walletIdentity.value || bchWallet.walletHash !== walletIdentity.value) throw new Error('Active wallet changed')
        dialog.update({ message: $t('BuildingTransaction') })
        
        const registered = await bchWallet.getNewAddressSet(0)
        if (!registered?.addresses) throw new Error('Could not register the pool payout address with Watchtower.')
        const key = await bchWallet.getPrivateKey('0/0')
        let txHex
        try {
          txHex = generateWithdrawPoolTx(pool, key)
        } catch (error) {
          if (!(error instanceof PoolWithdrawalNeedsBch)) throw error
          const { libuathWallet } = await loadWalletForTrade()
          const funding = selectFundingUtxos(await bchWallet.getUtxos(), [], null)
          txHex = generateWithdrawPoolTx(pool, key, watchtowerUtxosToSpendableCoins({ utxos: funding, wallet: libuathWallet }))
        }
        if (!authorized()) throw new Error('Pool or wallet changed. Review the withdrawal again.')

        dialog.update({ message: $t('BroadcastingTransaction') })
        const broadcastResult = await broadcastDexTransaction(bchWallet, txHex)
        
        if (broadcastResult.data?.error) {
          throw new Error(broadcastResult.data.error)
        }

        const _tokenData = pool.tokenData
        const attributeData = {
          action: 'withdraw-liquidity',
          tokenUnits: String(pool.token_amount),
          satoshis: String(pool.sats),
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
          key: pool.dex === 'guanaco' ? 'guanaco-pool' : 'cauldron-pool',
          value: JSON.stringify(attributeData),
        }

        bchWallet.watchtower.BCH._api.post("transactions/attributes/", data).catch(console.error)

        dialog.update({ message: $t('PleaseWait') })
        // Added delay for cauldron to be updated
        await asyncSleep(5_000)

        dialog.update({ 
          title: $t('Success'),
          message: $t('PoolWithdrawnSuccessfully'),
          persistent: false,
          progress: false,
          ok: true
        })

        // Refresh pools after successful withdrawal
        await fetchMicroPools()
      } catch (error) {

        if (dialog) {
          dialog.update({ 
            title: $t('Error'),
            message: error.message || $t('ErrorWithdrawingPool'),
            persistent: false,
            progress: false,
            ok: true
          })
        } else {
          $q.dialog({
            title: $t('Error'),
            message: error.message || $t('ErrorWithdrawingPool'),
            class: `br-15 pt-card-2 text-bow ${getDarkModeClass(darkMode.value)}`
          })
        }
      } finally {
        withdrawing = false
      }
    }

    const {
      loadWalletForTrade, formatAmount,
      formatTokenAmount,
      getTokenImage,
      onImgError,
      getAddressExplorerLink,
    } = useCauldronValueFormatters()

    async function refreshPage(done=() => {}) {
      try {
        await Promise.all([
          fetchMicroPools()
        ])
      } finally {
        done()
      }
    }



    return {
      darkMode,
      getDarkModeClass,
      pools,
      dex, feeLevel, feeTiers, chipnet, poolError, fetchMicroPools, poolsWithTokenData,
      fetchingPools,
      getTokenImage,
      onImgError,
      formatAmount,
      formatTokenAmount,
      getExplorerLink,
      securityCheckWithdrawPool,
      refreshPage,
      getAddressExplorerLink,
    }
  },
})
</script>