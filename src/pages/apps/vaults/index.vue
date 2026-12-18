<template>
  <div class="static-container">
    <div id="app-container" class="sticky-header-container text-bow vault-page" :class="getDarkModeClass(darkMode)">
      <HeaderNav :title="$t('Vaults', {}, 'Vaults')" backnavpath="/apps" class="header-nav apps-header">
        <template #top-right-menu>
          <div class="vault-new-header-slot">
            <q-btn
              v-if="viewMode === 'owned'"
              flat
              round
              dense
              icon="mdi-plus-circle"
              color="primary"
              :aria-label="$t('NewVault', {}, 'New vault')"
              :to="{ name: 'app-vault-create' }"
            />
          </div>
        </template>
      </HeaderNav>

      <div class="vault-shell">
        <q-card class="q-mt-sm vault-card">
          <q-card-section class="vault-card-body">
            <div class="vault-hero">
              <div class="vault-hero-icon">
                <q-icon name="mdi-safe-square-outline" size="28px" />
              </div>
              <div class="vault-hero-copy">
                <div class="text-h5 text-bold">{{ $t('Vaults', {}, 'Vaults') }}</div>
                <div class="vault-subtext text-grey q-mt-xs">
                  {{ vaultsDescription }}
                </div>
              </div>
              <q-btn
                v-if="viewMode === 'owned'"
                class="vault-new-btn"
                rounded
                glossy
                color="primary"
                icon="add"
                :label="$t('NewVault', {}, 'New vault')"
                :to="{ name: 'app-vault-create' }"
              />
            </div>
          </q-card-section>
        </q-card>

        <q-tabs
          v-model="viewMode"
          dense
          no-caps
          align="left"
          class="q-mt-md vault-tabs"
          active-color="primary"
          indicator-color="primary"
        >
          <q-tab name="owned" icon="mdi-safe-square-outline" :label="$t('MyVaults', {}, 'My vaults')" />
          <q-tab name="received" icon="mdi-gift-outline" :label="$t('ReceivedVaults', {}, 'Received')" />
        </q-tabs>

        <div class="row items-center q-mt-sm">
          <q-select
            v-model="templateFilter"
            :options="templateFilterOptions"
            :label="$t('FilterByTemplate', {}, 'Filter by contract template')"
            emit-value
            map-options
            outlined
            dense
            options-dense
            hide-bottom-space
            class="col-12 vault-text"
          />
        </div>

        <div class="row items-center q-mt-sm q-mb-sm">
          <q-toggle
            v-model="includeArchived"
            :label="$t('ShowArchived', {}, 'Show archived')"
            class="vault-text"
            @update:model-value="loadVaults"
          />
          <q-space />
          <q-btn flat round icon="refresh" :loading="loading" @click="loadVaults" />
        </div>

        <q-banner v-if="error" class="vault-banner vault-banner--error q-mb-sm" rounded>
          {{ error }}
          <template #action>
            <q-btn flat :label="$t('Retry', {}, 'Retry')" @click="loadVaults" />
          </template>
        </q-banner>

        <div v-if="!loading && !filteredVaults.length" class="vault-empty text-grey">
          <template v-if="vaults.length && templateFilter !== ALL_TEMPLATES">
            <div class="vault-empty-icon">
              <q-icon name="filter_list" size="36px" />
            </div>
            <div class="text-subtitle1 text-bold q-mt-md">
              {{ $t('NoVaultsForTemplate', {}, 'No vaults match this contract template.') }}
            </div>
            <q-btn
              flat
              color="primary"
              class="q-mt-md"
              :label="$t('ClearFilter', {}, 'Clear filter')"
              @click="clearTemplateFilter"
            />
          </template>
          <template v-else>
            <div class="vault-empty-icon">
              <q-icon name="mdi-safe-square-outline" size="36px" />
            </div>
            <div class="text-subtitle1 text-bold q-mt-md">
              {{ viewMode === 'received' ? $t('NoReceivedVaultsTitle', {}, 'No vaults received') : $t('NoVaultsYetTitle', {}, 'No vaults yet') }}
            </div>
            <div class="vault-subtext q-mt-xs" style="max-width: 320px">
              {{ viewMode === 'received'
                ? $t('NoReceivedVaults', {}, 'Vaults sent to your Paytaca addresses appear here.')
                : $t('NoVaultsYet', {}, 'Create a vault to lock BCH into a contract.') }}
            </div>
          </template>
        </div>

        <q-card v-for="vault in filteredVaults" :key="vault.address" class="q-mb-sm vault-card vault-row">
          <q-card-section class="vault-card-body">
            <div class="row items-start no-wrap">
              <div class="col" style="min-width: 0">
                <div class="row items-center q-gutter-x-xs">
                  <span class="vault-title">{{ vault.name || templateName(vault) }}</span>
                  <q-chip dense square size="sm" class="vault-chip">
                    v{{ vault.template_version }}
                  </q-chip>
                  <q-chip v-if="vault.is_archived" dense square size="sm" color="grey-3" text-color="grey-9">
                    {{ $t('Archived', {}, 'Archived') }}
                  </q-chip>
                </div>
                <div class="vault-subtext text-grey q-mt-xs" style="overflow-wrap: anywhere">
                  {{ templateName(vault) }} · {{ shorten(vault.address) }}
                </div>
              </div>
              <q-btn
                flat
                round
                icon="chevron_right"
                :to="vaultRoute(vault)"
              />
            </div>

            <div class="q-mt-md">
              <div class="vault-label">{{ $t('Balance', {}, 'Balance') }}</div>
              <div v-if="balanceState(vault).loading" class="vault-subtext text-grey q-mt-xs">
                {{ $t('LoadingBalance', {}, 'Loading balance...') }}
              </div>
              <div v-else-if="balanceState(vault).error" class="vault-subtext text-grey q-mt-xs">
                {{ $t('BalanceUnavailable', {}, 'Balance unavailable') }}
              </div>
              <template v-else>
                <div class="vault-list-balance q-mt-xs">{{ vaultBalanceText(vault) }}</div>
                <div v-if="vaultFiatBalanceText(vault)" class="vault-subtext text-grey">
                  {{ vaultFiatBalanceText(vault) }}
                </div>
              </template>
            </div>

            <div v-if="vaultMetaItems(vault).length" class="vault-meta-grid q-mt-md">
              <div v-for="item in vaultMetaItems(vault)" :key="item.key" class="vault-meta-item">
                <div class="vault-label">{{ item.label }}</div>
                <div class="vault-text q-mt-xs">{{ item.value }}</div>
              </div>
            </div>
          </q-card-section>
        </q-card>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useStore } from 'vuex'
import HeaderNav from 'src/components/header-nav'
import { getDarkModeClass } from 'src/utils/theme-darkmode-utils'
import { parseFiatCurrency } from 'src/utils/denomination-utils'
import { formatVaultError, vaultRequest, getActiveWallet } from 'src/wallet/vaults/api'
import {
  VAULT_TEMPLATES,
  formatTimestamp,
  getTemplateDisplay,
} from 'src/wallet/vaults/templates'
import {
  fetchVaultUtxos,
  formatSats,
  sumUtxos,
} from 'src/wallet/vaults/transactions'

const ALL_TEMPLATES = 'all'

const store = useStore()
const { t, locale } = useI18n()

const vaults = ref([])
const balances = ref({})
const loading = ref(false)
const error = ref('')
const includeArchived = ref(false)
const templateFilter = ref(ALL_TEMPLATES)
const viewMode = ref('owned')

let loadToken = 0

const darkMode = computed(() => store.getters['darkmode/getStatus'])
const isChipnet = computed(() => Boolean(store.getters['global/isChipnet']))
const selectedCurrency = computed(() => store.getters['market/selectedCurrency']?.symbol || 'USD')
const bchPrice = computed(() => store.getters['market/getAssetPrice']('bch', selectedCurrency.value))
const wallet = ref(null)
const vaultsDescription = computed(() =>
  viewMode.value === 'received'
    ? t('ReceivedVaultsDescription', {}, 'Vaults sent to your Paytaca addresses, ready to claim.')
    : t('VaultsDescription', {}, 'Smart contract vaults owned by this wallet.')
)
const templateFilterOptions = computed(() => {
  const options = [{ label: t('AllTemplates', {}, 'All templates'), value: ALL_TEMPLATES }]
  const seen = new Set()
  for (const template of VAULT_TEMPLATES) {
    if (seen.has(template.id)) continue
    seen.add(template.id)
    options.push({
      label: getTemplateDisplay(template.id, template.version, t).name,
      value: template.id,
    })
  }
  return options
})
const filteredVaults = computed(() => {
  if (templateFilter.value === ALL_TEMPLATES) return vaults.value
  return vaults.value.filter((vault) => vault.template_id === templateFilter.value)
})

function templateName (vault) {
  return getTemplateDisplay(vault.template_id, vault.template_version, t).name
}

function shorten (value) {
  const text = String(value || '')
  return text.length > 24 ? `${text.slice(0, 12)}…${text.slice(-8)}` : text
}

function vaultRoute (vault) {
  const name = viewMode.value === 'received' ? 'app-vault-received' : 'app-vault'
  return { name, params: { address: vault.address } }
}

function clearTemplateFilter () {
  templateFilter.value = ALL_TEMPLATES
}

function formatCreatedDate (value) {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleDateString(locale.value, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  })
}

function formatVaultTime (seconds) {
  const value = Number(seconds || 0)
  if (!Number.isFinite(value) || value <= 0) return ''
  return formatTimestamp(value, locale.value)
}

function vaultMetaItems (vault) {
  const items = []
  const created = formatCreatedDate(vault.date_created)
  if (created) {
    items.push({ key: 'created', label: t('DateCreated', {}, 'Date created'), value: created })
  }
  const params = vault.params || {}
  if (vault.template_id === 'time-deposit') {
    const maturity = formatVaultTime(params.unlock_time)
    if (maturity) {
      items.push({ key: 'maturity', label: t('MaturityDate', {}, 'Maturity date'), value: maturity })
    }
  } else if (vault.template_id === 'transfer-with-timeout') {
    const reclaim = formatVaultTime(params.timeout)
    if (reclaim) {
      items.push({ key: 'reclaim', label: t('ReclaimDate', {}, 'Reclaim date'), value: reclaim })
    }
  } else if (vault.template_id === 'hodl-vault') {
    const target = Number(params.price_target)
    if (Number.isFinite(target)) {
      items.push({
        key: 'target',
        label: t('PriceTargetUSD', {}, 'Price target (USD)'),
        value: `$${(target / 100).toFixed(2)}`,
      })
    }
  }
  return items
}

function balanceState (vault) {
  return balances.value[vault.address] || { loading: true, sats: null, error: false }
}

function vaultBalanceText (vault) {
  const state = balances.value[vault.address]
  if (!state || state.loading || state.error || state.sats === null) return ''
  return `${formatSats(state.sats)} BCH`
}

function vaultFiatBalanceText (vault) {
  const state = balances.value[vault.address]
  if (!state || state.loading || state.error || !state.sats) return ''
  const sats = BigInt(state.sats)
  if (sats <= 0n || !bchPrice.value) return ''
  return parseFiatCurrency((Number(sats) / 1e8) * bchPrice.value, selectedCurrency.value)
}

async function loadBalances (list, token) {
  if (!list.length) return
  const next = {}
  for (const vault of list) {
    next[vault.address] = { loading: true, sats: null, error: false }
  }
  balances.value = next
  await Promise.allSettled(list.map(async (vault) => {
    try {
      const utxos = await fetchVaultUtxos(vault.address, isChipnet.value)
      if (token !== loadToken) return
      balances.value[vault.address] = {
        loading: false,
        sats: String(sumUtxos(utxos)),
        error: false,
      }
    } catch {
      if (token !== loadToken) return
      balances.value[vault.address] = { loading: false, sats: null, error: true }
    }
  }))
}

async function loadVaults () {
  if (!wallet.value?.walletHash) {
    error.value = t('WalletNotReady', {}, 'Wallet is not ready')
    return
  }
  const token = ++loadToken
  loading.value = true
  error.value = ''
  balances.value = {}
  try {
    const baseParams = { include_archived: includeArchived.value ? 1 : 0 }
    let list
    if (viewMode.value === 'received') {
      const owned = await vaultRequest(wallet.value, 'get', '/vaults/', { params: baseParams })
      const ownedAddresses = new Set(owned.map((vault) => String(vault.address || '').toLowerCase()))
      const received = await vaultRequest(wallet.value, 'get', '/vaults/', {
        params: { ...baseParams, role: 'recipient' },
      })
      list = received.filter(
        (vault) => !ownedAddresses.has(String(vault.address || '').toLowerCase())
      )
    } else {
      list = await vaultRequest(wallet.value, 'get', '/vaults/', { params: baseParams })
    }
    if (token !== loadToken) return
    vaults.value = list
    void loadBalances(list, token)
  } catch (err) {
    if (token !== loadToken) return
    vaults.value = []
    balances.value = {}
    error.value = formatVaultError(err)
  } finally {
    if (token === loadToken) loading.value = false
  }
}

watch(viewMode, () => {
  vaults.value = []
  balances.value = {}
  loadVaults()
})

onMounted(async () => {
  try {
    wallet.value = await getActiveWallet()
  } catch (err) {
    error.value = formatVaultError(err)
    return
  }
  await loadVaults()
})
</script>
