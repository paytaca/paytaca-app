<template>
  <div class="static-container">
    <div id="app-container" class="sticky-header-container text-bow vault-page" :class="getDarkModeClass(darkMode)">
      <HeaderNav :title="$t('VaultFundedTitle', {}, 'Vault funded')" backnavpath="/apps/vaults" class="header-nav apps-header" />

      <div class="vault-shell">
        <q-banner v-if="error" class="vault-banner vault-banner--error q-mt-sm vault-text" rounded>
          {{ error }}
        </q-banner>

        <q-card v-if="vault" class="q-mt-sm vault-card">
          <q-card-section class="text-center q-py-xl vault-card-body">
            <div class="vault-success-icon" :class="{ 'vault-success-icon--pending': !funded }">
              <q-icon
                :name="funded ? 'check_circle' : 'hourglass_top'"
                :color="funded ? 'green-6' : 'orange-6'"
                size="46px"
              />
            </div>
            <div class="vault-success-title q-mt-md">
              {{ funded ? $t('VaultFundedTitle', {}, 'Vault funded') : $t('VaultFundingPendingTitle', {}, 'Funding in progress') }}
            </div>
            <div class="vault-text text-grey q-mt-xs vault-success-copy">
              {{ funded
                ? $t('VaultFundedSubtitle', {}, 'Your BCH is now secured by the contract.')
                : $t('VaultFundingPendingSubtitle', {}, 'Waiting for the network to confirm and index the deposit.') }}
            </div>
            <div v-if="funded" class="vault-balance q-mt-lg">{{ balanceText }} BCH</div>
            <div v-if="funded && fiatBalanceText" class="vault-balance-fiat">{{ fiatBalanceText }}</div>
            <q-spinner v-if="!funded" color="primary" size="24px" class="q-mt-md" />
          </q-card-section>

          <q-separator />

          <q-card-section class="vault-card-body">
            <div class="vault-label">{{ $t('ContractAddress', {}, 'Contract address') }}</div>
            <div class="vault-address q-mt-xs">
              <div class="vault-mono">{{ vault.address }}</div>
              <q-btn flat round dense icon="content_copy" size="sm" @click="copyAddress" />
            </div>
            <div class="vault-subtext text-grey q-mt-xs">{{ templateName }}</div>

            <div class="vault-meta-grid q-mt-md">
              <div v-if="vault.name" class="vault-meta-item">
                <div class="vault-label">{{ $t('Name', {}, 'Name') }}</div>
                <div class="vault-text q-mt-xs">{{ vault.name }}</div>
              </div>
              <div class="vault-meta-item">
                <div class="vault-label">{{ $t('ContractVersion', {}, 'Contract version') }}</div>
                <div class="vault-text q-mt-xs">
                  {{ templateName }} <span class="text-grey">v{{ vault.template_version }}</span>
                </div>
              </div>
            </div>

            <div v-if="txid" class="q-mt-md">
              <div class="vault-label">{{ $t('VaultFundingTransaction', {}, 'Funding transaction') }}</div>
              <a :href="explorerLink" target="_blank" rel="noopener noreferrer" class="vault-mono vault-link">
                {{ txid }}
              </a>
            </div>

            <q-banner class="vault-banner vault-banner--info q-mt-lg" rounded>
              <div class="text-subtitle2 text-bold">{{ $t('VaultNextSteps', {}, 'What happens next') }}</div>
              <div class="vault-text q-mt-xs">{{ nextSteps }}</div>
            </q-banner>

            <q-banner class="vault-banner vault-banner--warning q-mt-sm" rounded>
              <div class="vault-text">
                {{ $t('VaultFundingWarning', {}, 'These funds are controlled by the contract, not by Paytaca. Keep your wallet backup safe.') }}
              </div>
            </q-banner>
          </q-card-section>

          <q-card-actions class="vault-card-actions">
            <q-btn flat :label="$t('BackToVaults', {}, 'Back to vaults')" :to="{ name: 'app-vaults' }" />
            <q-btn
              color="primary"
              :label="$t('ViewVault', {}, 'View vault')"
              :to="{ name: 'app-vault', params: { address: vault.address } }"
            />
          </q-card-actions>
        </q-card>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'
import { useQuasar } from 'quasar'
import { useStore } from 'vuex'
import HeaderNav from 'src/components/header-nav'
import { getDarkModeClass } from 'src/utils/theme-darkmode-utils'
import { getExplorerLinkForNetwork } from 'src/utils/send-page-utils'
import { parseFiatCurrency } from 'src/utils/denomination-utils'
import { formatVaultError, getActiveWallet, vaultRequest } from 'src/wallet/vaults/api'
import { getTemplateDisplay } from 'src/wallet/vaults/templates'
import { fetchVaultUtxos, formatSats, sumUtxos } from 'src/wallet/vaults/transactions'

const route = useRoute()
const store = useStore()
const $q = useQuasar()
const { t } = useI18n()

const vault = ref(null)
const utxos = ref([])
const error = ref('')
const refreshing = ref(false)
const wallet = ref(null)

let pollTimer = null

const darkMode = computed(() => store.getters['darkmode/getStatus'])
const isChipnet = computed(() => Boolean(store.getters['global/isChipnet']))
const balanceSats = computed(() => sumUtxos(utxos.value))
const funded = computed(() => balanceSats.value > 0n)
const balanceText = computed(() => formatSats(balanceSats.value))
const selectedCurrency = computed(() => store.getters['market/selectedCurrency']?.symbol || 'USD')
const fiatBalanceText = computed(() => {
  if (!funded.value) return ''
  const price = store.getters['market/getAssetPrice']('bch', selectedCurrency.value)
  if (!price) return ''
  return parseFiatCurrency((Number(balanceSats.value) / 1e8) * price, selectedCurrency.value)
})
const txid = computed(() => String(route.query.txid || ''))
const explorerLink = computed(() => (txid.value ? getExplorerLinkForNetwork(txid.value, isChipnet.value) : '#'))

const templateName = computed(() => {
  if (!vault.value) return ''
  return getTemplateDisplay(vault.value.template_id, vault.value.template_version, t)?.name || ''
})

const nextSteps = computed(() => {
  if (!vault.value) return ''
  if (vault.value.template_id === 'transfer-with-timeout') {
    return t('VaultTransferNextSteps', {}, 'The recipient will see this vault under the Received tab in their Vaults app. They can claim the funds at any time. If they do not, you can reclaim them after the deadline shown on the vault.')
  }
  if (vault.value.template_id === 'hodl-vault') {
    return t('VaultHodlNextSteps', {}, 'The funds stay locked until a trusted price oracle reports BCH at or above your target price. After that, you can withdraw the funds to your wallet.')
  }
  if (vault.value.template_id === 'mecenas') {
    if (vault.value.template_version === '2') {
      return t('VaultMecenasV2NextSteps', {}, 'Either you or the recipient can trigger one pledge per interval. The rest stays in the vault, and you can reclaim the remaining balance at any time.')
    }
    return t('VaultMecenasNextSteps', {}, 'Trigger a pledge whenever you want the recipient to receive the pledged amount. The rest stays in the vault, and you can reclaim the remaining balance at any time.')
  }
  return t('VaultGenericNextSteps', {}, 'Open the vault to deposit more funds or use the available contract actions.')
})

async function copyAddress () {
  if (!vault.value?.address) return
  try {
    await navigator.clipboard.writeText(vault.value.address)
    $q.notify({ type: 'positive', message: t('Copied', {}, 'Copied'), timeout: 2000 })
  } catch {
  }
}

async function refreshBalance () {
  if (!vault.value || refreshing.value) return
  refreshing.value = true
  try {
    utxos.value = await fetchVaultUtxos(vault.value.address, isChipnet.value)
    if (funded.value) stopPolling()
  } catch {
  } finally {
    refreshing.value = false
  }
}

function stopPolling () {
  if (pollTimer) {
    clearInterval(pollTimer)
    pollTimer = null
  }
}

function onVisibilityChange () {
  if (document.visibilityState === 'visible' && !funded.value) refreshBalance()
}

async function load () {
  error.value = ''
  try {
    if (!wallet.value?.walletHash) throw new Error(t('WalletNotReady', {}, 'Wallet is not ready'))
    const address = route.params.address
    vault.value = await vaultRequest(wallet.value, 'get', `/vaults/${encodeURIComponent(address)}/`)
    await refreshBalance()
    if (!funded.value) {
      stopPolling()
      pollTimer = setInterval(refreshBalance, 5000)
    }
  } catch (err) {
    error.value = formatVaultError(err)
  }
}

onMounted(async () => {
  document.addEventListener('visibilitychange', onVisibilityChange)
  try {
    wallet.value = await getActiveWallet()
  } catch (err) {
    error.value = formatVaultError(err)
    return
  }
  await load()
})

onBeforeUnmount(() => {
  stopPolling()
  document.removeEventListener('visibilitychange', onVisibilityChange)
})
</script>
