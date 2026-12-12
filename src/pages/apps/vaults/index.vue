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
                color="blue-6"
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

        <div v-if="!loading && !vaults.length" class="vault-empty text-grey">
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
        </div>

        <q-card v-for="vault in vaults" :key="vault.address" class="q-mb-sm vault-card vault-row">
          <q-card-section class="vault-card-body">
            <div class="row items-center no-wrap">
              <div class="col" style="min-width: 0">
                <div class="row items-center q-gutter-x-xs">
                  <span class="vault-title">{{ vault.name || templateName(vault) }}</span>
                  <q-chip dense square size="sm" color="blue-1" text-color="blue-9">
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
import { formatVaultError, vaultRequest, getActiveWallet } from 'src/wallet/vaults/api'
import { getTemplateDisplay } from 'src/wallet/vaults/templates'

const store = useStore()
const { t } = useI18n()

const vaults = ref([])
const loading = ref(false)
const error = ref('')
const includeArchived = ref(false)
const viewMode = ref('owned')

const darkMode = computed(() => store.getters['darkmode/getStatus'])
const wallet = ref(null)
const vaultsDescription = computed(() =>
  viewMode.value === 'received'
    ? t('ReceivedVaultsDescription', {}, 'Vaults sent to your Paytaca addresses, ready to claim.')
    : t('VaultsDescription', {}, 'Smart contract vaults owned by this wallet.')
)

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

async function loadVaults () {
  if (!wallet.value?.walletHash) {
    error.value = t('WalletNotReady', {}, 'Wallet is not ready')
    return
  }
  loading.value = true
  error.value = ''
  try {
    const baseParams = { include_archived: includeArchived.value ? 1 : 0 }
    if (viewMode.value === 'received') {
      const owned = await vaultRequest(wallet.value, 'get', '/vaults/', { params: baseParams })
      const ownedAddresses = new Set(owned.map((vault) => String(vault.address || '').toLowerCase()))
      const received = await vaultRequest(wallet.value, 'get', '/vaults/', {
        params: { ...baseParams, role: 'recipient' },
      })
      vaults.value = received.filter(
        (vault) => !ownedAddresses.has(String(vault.address || '').toLowerCase())
      )
    } else {
      vaults.value = await vaultRequest(wallet.value, 'get', '/vaults/', { params: baseParams })
    }
  } catch (err) {
    error.value = formatVaultError(err)
  } finally {
    loading.value = false
  }
}

watch(viewMode, () => {
  vaults.value = []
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
