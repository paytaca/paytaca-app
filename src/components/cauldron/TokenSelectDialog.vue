<template>
  <q-dialog ref="dialogRef" v-model="innerVal" @hide="onDialogHide" full-width seamless>
    <q-card class="br-15 pt-card-2 text-bow" :class="getDarkModeClass(darkMode)">
      <div class="row no-wrap items-center justify-center q-pl-md q-pt-sm">
        <div class="text-subtitle1 q-space">{{ $t('SelectToken') }}</div>
        <q-btn
          flat
          padding="sm"
          icon="close"
          class="close-button"
          v-close-popup
        />
      </div>
      <q-card-section>
        <q-input
          dense
          outlined
          v-model="searchQuery"
          rounded
          :placeholder="$t('SearchTokens')"
          @update:model-value="debouncedFetchTokens"
        >
          <template v-slot:append>
            <q-icon name="search" color="grey-5" />
          </template>
        </q-input>
        <div class="row items-center">
          <span v-if="combined" class="col text-caption">{{ onlyDex ? $t('DexSingleLiquidity', { dex: onlyDex }) : $t('CombinedDexLiquidity') }}</span>
          <q-space/>
          <q-checkbox
            v-model="tokensFilterOpts.hasBalanceOnly"
            left-label
            :label="$t('HasBalance')"
            color="pt-primary1"
            :disable="fetchingTokens"
            @update:model-value="debouncedFetchTokens"
          />
        </div>
      </q-card-section>
      <q-card-section class="q-pt-none" style="max-height:50vh;overflow-y:auto;">
        <q-slide-transition>
          <div v-if="fetchingTokens" class="text-center q-mb-md">
            {{ $t('FetchingTokens') }}
            <q-spinner size="1.5em" color="primary"/>
          </div>
        </q-slide-transition>
        <div v-if="failed" class="text-center">{{ $t('NetworkError') }} <q-btn flat icon="refresh" @click="fetchTokens()" /></div>
        <q-list>
          <q-item
            v-for="token in filtered.slice(0, visibleCount)"
            :key="token.token_id"
            clickable
            @click="handleSelectToken(token)"
          >
            <q-item-section avatar>
              <img
                :key="token?.token_id"
                v-if="token?.token_id"
                :src="getTokenImage(token.bcmr?.uris?.icon, token.token_id)"
                loading="lazy" referrerpolicy="no-referrer"
                height="30"
                @error="onImgError($event, token.token_id)"
                @load="$event.currentTarget.style.display = ''"
              />
            </q-item-section>
            <q-item-section>
              <q-item-label>{{ token?.bcmr?.token?.symbol || token.display_symbol || token.token_id.slice(0, 10) }}</q-item-label>
              <q-item-label caption>{{ token?.bcmr?.name || token.display_name || '' }}</q-item-label>
            </q-item-section>
            <q-item-section v-if="combined" side>
              <q-item-label caption>{{ (token.liquiditySats / 1e8).toLocaleString(undefined, { maximumFractionDigits: 8 }) }} BCH</q-item-label>
            </q-item-section>
            <q-item-section v-else-if="getTokenBalance(token)" side top>
              <q-item-label caption>{{ getTokenBalance(token) }}</q-item-label>
            </q-item-section>
          </q-item>
          <q-btn v-if="filtered.length > visibleCount" flat class="full-width" :label="$t('ShowMore')" @click="visibleCount += 50" />
          <q-item-label v-if="!combined && !searchQuery && tokensList?.length" class="text-caption text-center text-grey">
            {{ $t('CauldronTokenSelectSearchSuggestion') }}
          </q-item-label>
        </q-list>
      </q-card-section>
    </q-card>
  </q-dialog>
</template>

<script>
import { fetchTokensList, fetchCauldronMarkets, fetchSwapCatalog, resolveSwapMarket } from 'src/wallet/cauldron/tokens';
import { getDarkModeClass } from 'src/utils/theme-darkmode-utils';
import { useCauldronValueFormatters } from 'src/composables/cauldron/ui-helpers';
import { debounce, useDialogPluginComponent, useQuasar } from 'quasar';
import { defineComponent, ref, computed, watch, onUnmounted } from 'vue';
import { useI18n } from 'vue-i18n';
import { useStore } from 'vuex';

export default defineComponent({
  name: 'TokenSelectDialog',
  props: {
    swapMarkets: Boolean,
    modelValue: {
      type: Boolean,
      required: true,
    },
  },
  emits: [
    'update:modelValue',
    'select-token',
    ...useDialogPluginComponent.emits,
  ],
  setup(props, { emit }) {
    const $store = useStore();
    const $q = useQuasar();
    const { t } = useI18n();
    const darkMode = computed(() => $store.getters['darkmode/getStatus']);

    const { dialogRef, onDialogHide, onDialogOK, onDialogCancel } = useDialogPluginComponent()
    const innerVal = ref(props.modelValue);
    watch(() => [props.modelValue], () => innerVal.value = props.modelValue)
    watch(innerVal, () => emit('update:modelValue', innerVal.value))

    /** @type {import("vue").Ref<import("src/wallet/cauldron/tokens").CauldronTokenData[]>} */
    const tokensList = ref([]);
    const fetchingTokens = ref(false);
    const onlyDex = ref(null);
    const failed = ref(false);
    const visibleCount = ref(30);
    const chipnet = computed(() => $store.getters['global/isChipnet']);
    const combined = computed(() => props.swapMarkets && !chipnet.value);
    const balances = computed(() => new Map($store.getters['assets/getAssets']
      .filter(asset => typeof asset?.id === 'string' && asset.id.startsWith('ct/'))
      .map(asset => [asset.id.slice(3), asset.balance])));
    const localFilter = computed(() => combined.value || tokensFilterOpts.value.hasBalanceOnly);
    const filtered = computed(() => {
      if (!localFilter.value) return tokensList.value
      const query = searchQuery.value.trim().toLowerCase()
      return tokensList.value.filter(token => (!tokensFilterOpts.value.hasBalanceOnly || balances.value.get(token.token_id) > 0) &&
        [token.token_id, token.bcmr?.name, token.bcmr?.token?.symbol, token.display_name, token.display_symbol]
          .some(value => value?.toLowerCase().includes(query)))
    });
    const searchQuery = ref('');
    const tokensFilterOpts = ref({
      hasBalanceOnly: false,
    });

    let generation = 0
    let selection = 0
    async function fetchTokens() {
      const request = ++generation
      failed.value = false
      onlyDex.value = null
      fetchingTokens.value = !chipnet.value
      if (chipnet.value) {
        tokensList.value = []
        return
      }
      try {
        const catalog = combined.value ? await fetchSwapCatalog() : null
        const tokens = catalog ? catalog.tokens : tokensFilterOpts.value.hasBalanceOnly
          ? await fetchCauldronMarkets() : await fetchTokensList({ q: searchQuery.value })
        if (request !== generation) return
        onlyDex.value = catalog?.onlyDex
        tokensList.value = tokens
        fetchingTokens.value = false
        const missing = tokens.filter(token => !token.bcmr)
        for (let i = 0; i < missing.length && request === generation && innerVal.value; i += 8) {
          const resolved = await Promise.all(missing.slice(i, i + 8).map(resolveSwapMarket))
          if (request !== generation) return
          const metadata = new Map(resolved.filter(Boolean).map(token => [token.token_id, token]))
          if (metadata.size) tokensList.value = tokensList.value.map(token => metadata.get(token.token_id) || token)
        }
      } catch {
        if (request === generation) {
          failed.value = true
          tokensList.value = []
        }
      } finally {
        if (request === generation) fetchingTokens.value = false
      }
    }

    const debouncedFetchTokens = debounce(() => {
      visibleCount.value = 30
      if (combined.value) return
      fetchTokens();
    }, 500);

    const {
      getTokenImage,
      onImgError,
      formatAmount,
    } = useCauldronValueFormatters();

    async function handleSelectToken(token) {
      const attempt = ++selection
      const request = generation
      const resolved = await resolveSwapMarket(token)
      if (attempt !== selection || request !== generation || !props.modelValue || chipnet.value) return
      if (!resolved) {
        $q.notify({ type: 'warning', message: t('DexTokenPrecisionUnavailable') })
        return
      }
      emit('select-token', resolved);
      emit('update:modelValue', false);
      // Reset search when token is selected
      searchQuery.value = '';
    }

    function getTokenBalance(token) {
      const balance = balances.value.get(token.token_id)
      if (!balance || !token.bcmr) return ''
      return formatAmount(balance, token.bcmr.token.decimals)
    }

    watch(() => [props.modelValue, combined.value, chipnet.value], ([open]) => {
      ++generation
      ++selection
      debouncedFetchTokens.cancel()
      tokensList.value = []
      if (open) {
        searchQuery.value = ''
        visibleCount.value = 30
        fetchTokens()
      }
    }, { immediate: true })
    onUnmounted(() => {
      ++generation
      ++selection
      debouncedFetchTokens.cancel()
    })

    return {
      darkMode,
      innerVal,
      dialogRef,
      onDialogHide,
      onDialogOK,
      onDialogCancel,
      getTokenImage,
      onImgError,
      handleSelectToken,
      filtered, visibleCount, combined, failed, onlyDex,
      tokensList,
      fetchingTokens,
      fetchTokens,
      searchQuery,
      tokensFilterOpts,
      debouncedFetchTokens,
      getTokenBalance,
      getDarkModeClass,
    };
  },
});
</script>

