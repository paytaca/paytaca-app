<template>
  <div class="static-container">
    <div id="app-container" class="sticky-header-container text-bow vault-page" :class="getDarkModeClass(darkMode)">
      <HeaderNav :title="$t('ReceivedVault', {}, 'Vault received')" backnavpath="/apps/vaults" class="header-nav apps-header" />
      <div class="vault-shell">
        <q-banner v-if="error" class="bg-red-1 text-red-9 q-mt-sm vault-text" rounded>
          {{ error }}
          <template #action>
            <q-btn flat :label="$t('Retry', {}, 'Retry')" @click="load" />
          </template>
        </q-banner>

        <div v-if="loading && !vault" class="flex flex-center q-py-xl">
          <q-spinner color="primary" size="32px" />
        </div>

        <template v-else-if="vault">
          <q-card class="q-mt-sm vault-card">
            <q-card-section class="text-center vault-card-body">
              <div class="vault-success-icon">
                <q-icon name="mdi-gift-open-outline" color="blue-6" size="42px" />
              </div>
              <div class="vault-success-title q-mt-md">
                {{ $t('YouReceivedAVault', {}, 'You received a vault') }}
              </div>
              <div class="vault-subtext text-grey q-mt-xs vault-success-copy">
                {{ templateDisplay.description }}
              </div>
              <div class="vault-balance q-mt-lg">{{ balanceText }}</div>
              <div v-if="fiatBalanceText" class="vault-balance-fiat">
                {{ fiatBalanceText }}
              </div>
              <div class="row justify-center q-gutter-xs q-mt-md">
                <q-chip dense square size="sm" color="blue-1" text-color="blue-9">
                  v{{ vault.template_version }}
                </q-chip>
                <q-chip v-if="vault.is_archived" dense square size="sm" color="grey-3" text-color="grey-9">
                  {{ $t('Archived', {}, 'Archived') }}
                </q-chip>
                <q-chip v-else-if="balance <= 0n" dense square size="sm" color="green-1" text-color="green-9">
                  {{ $t('VaultClaimed', {}, 'Claimed') }}
                </q-chip>
              </div>
            </q-card-section>
          </q-card>

          <q-card class="q-mt-sm vault-card">
            <q-card-section class="vault-card-body">
              <div class="vault-section-title">{{ $t('ClaimVaultFunds', {}, 'Claim funds') }}</div>
              <template v-if="canClaim">
                <div class="vault-subtext text-grey q-mt-xs">
                  {{ $t('ClaimVaultFundsHint', {}, 'The contract releases its full balance to your wallet. The network fee is deducted from the vault balance.') }}
                </div>
                <div class="vault-actions q-mt-md">
                  <q-btn
                    color="blue-6"
                    rounded
                    :label="$t('ClaimFunds', {}, 'Claim funds')"
                    :loading="busy"
                    @click="claim"
                  />
                  <q-btn flat round icon="refresh" :loading="loading" @click="load" />
                </div>
              </template>
              <div v-else-if="isMecenas" class="vault-subtext text-grey q-mt-xs">
                {{ $t('MecenasRecipientHint', {}, 'The funder releases each pledge to your address. There is nothing to claim here.') }}
              </div>
              <div v-else-if="vault.is_archived" class="vault-subtext text-grey q-mt-xs">
                {{ $t('VaultArchivedRecipientHint', {}, 'This vault is archived and no longer accepts deposits.') }}
              </div>
              <div v-else-if="balance <= 0n" class="vault-subtext text-grey q-mt-xs">
                {{ $t('VaultNoBalanceRecipientHint', {}, 'This vault has no spendable balance right now. It may already have been claimed.') }}
              </div>
              <div v-else class="vault-subtext text-grey q-mt-xs">
                {{ $t('VaultNotClaimableHere', {}, 'This contract does not release funds to the recipient from this page.') }}
              </div>
            </q-card-section>
          </q-card>

          <q-card class="q-mt-sm vault-card">
            <q-card-section class="vault-card-body">
              <div class="vault-section-title">{{ $t('VaultDetails', {}, 'Vault details') }}</div>
              <div
                v-for="item in describedParams"
                :key="item.labelKey"
                class="vault-param"
              >
                <div class="vault-param-label">{{ $t(item.labelKey, {}, item.labelKey) }}</div>
                <div class="vault-param-value">{{ item.value }}</div>
              </div>
              <div v-if="reclaimDateText" class="vault-param">
                <div class="vault-param-label">{{ $t('ReclaimDate', {}, 'Reclaim date') }}</div>
                <div class="vault-param-value">{{ reclaimDateText }}</div>
              </div>
              <div class="vault-label q-mt-md">{{ $t('ContractAddress', {}, 'Contract address') }}</div>
              <div class="vault-address q-mt-xs">
                <div class="vault-mono">{{ vault.address }}</div>
                <q-btn flat round dense icon="content_copy" :aria-label="$t('Copy', {}, 'Copy')" @click="copyAddress" />
              </div>
            </q-card-section>
          </q-card>

          <q-banner class="bg-orange-1 text-orange-9 q-mt-sm vault-text" rounded>
            {{ $t('VaultFundingWarning', {}, 'These funds are controlled by the contract, not by Paytaca. Keep your wallet backup safe.') }}
          </q-banner>
        </template>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useQuasar } from 'quasar'
import { useRoute, useRouter } from 'vue-router'
import { useStore } from 'vuex'
import HeaderNav from 'src/components/header-nav'
import { getDarkModeClass } from 'src/utils/theme-darkmode-utils'
import { parseFiatCurrency } from 'src/utils/denomination-utils'
import { formatVaultError, getActiveWallet, vaultRequest } from 'src/wallet/vaults/api'
import { buildVaultContract } from 'src/wallet/vaults/contract'
import { describeVaultParams, getTemplateDisplay } from 'src/wallet/vaults/templates'
import {
  fetchVaultUtxos,
  formatSats,
  releaseTransferVault,
  sumUtxos,
} from 'src/wallet/vaults/transactions'

const $q = useQuasar()
const store = useStore()
const route = useRoute()
const router = useRouter()
const { t } = useI18n()

const wallet = ref(null)
const vault = ref(null)
const utxos = ref([])
const loading = ref(false)
const busy = ref(false)
const error = ref('')

const darkMode = computed(() => store.getters['darkmode/getStatus'])
const isChipnet = computed(() => Boolean(store.getters['global/isChipnet']))
const lastAddressIndex = computed(() => store.getters['global/getLastAddressIndex']('bch'))
const receiveAddress = computed(() => store.getters['global/getAddress']('bch'))
const selectedCurrency = computed(() => store.getters['market/selectedCurrency']?.symbol || 'USD')
const balance = computed(() => sumUtxos(utxos.value))
const balanceText = computed(() => `${formatSats(balance.value)} BCH`)
const fiatBalanceText = computed(() => {
  if (balance.value <= 0n) return ''
  const price = store.getters['market/getAssetPrice']('bch', selectedCurrency.value)
  if (!price) return ''
  return parseFiatCurrency((Number(balance.value) / 1e8) * price, selectedCurrency.value)
})
const templateDisplay = computed(() =>
  vault.value
    ? getTemplateDisplay(vault.value.template_id, vault.value.template_version, t)
    : { name: '', description: '' }
)
const describedParams = computed(() =>
  vault.value ? describeVaultParams(vault.value, isChipnet.value) : []
)
const isTransfer = computed(() => vault.value?.template_id === 'transfer-with-timeout')
const isMecenas = computed(() => vault.value?.template_id === 'mecenas')
const canClaim = computed(
  () => isTransfer.value && !vault.value?.is_archived && balance.value > 0n
)
const reclaimDateText = computed(() => {
  const timeout = Number(vault.value?.params?.timeout || 0)
  if (!timeout) return ''
  return new Date(timeout * 1000).toLocaleString()
})

async function load () {
  if (!wallet.value?.walletHash) {
    error.value = t('WalletNotReady', {}, 'Wallet is not ready')
    return
  }
  error.value = ''
  loading.value = true
  try {
    vault.value = await vaultRequest(
      wallet.value,
      'get',
      `/vaults/${encodeURIComponent(route.params.address)}/`
    )
    if (vault.value.viewer_role === 'owner') {
      await router.replace({ name: 'app-vault', params: { address: vault.value.address } })
      return
    }
    buildVaultContract(vault.value, isChipnet.value)
    utxos.value = await fetchVaultUtxos(vault.value.address, isChipnet.value)
  } catch (err) {
    error.value = formatVaultError(err)
  } finally {
    loading.value = false
  }
}

async function claim () {
  if (!vault.value || !canClaim.value) return

  try {
    await $q.dialog({
      title: t('Confirm', {}, 'Confirm'),
      message: t('ClaimVaultConfirm', {}, 'Claim the full vault balance to your wallet?'),
      cancel: true,
      persistent: true,
    })
  } catch {
    return
  }

  busy.value = true
  try {
    const tx = await releaseTransferVault({
      wallet: wallet.value,
      vault: vault.value,
      lastAddressIndex: lastAddressIndex.value,
      receiveAddress: receiveAddress.value,
      isChipnet: isChipnet.value,
    })
    $q.notify({
      type: 'positive',
      message: `${t('TransactionBroadcast', {}, 'Transaction broadcast')}: ${tx?.txid || ''}`,
      timeout: 5000,
    })
    await load()
  } catch (err) {
    $q.notify({ type: 'error', message: formatVaultError(err), timeout: 5000 })
  } finally {
    busy.value = false
  }
}

async function copyAddress () {
  if (!vault.value?.address) return
  try {
    await navigator.clipboard.writeText(vault.value.address)
    $q.notify({ type: 'positive', message: t('Copied', {}, 'Copied'), timeout: 2000 })
  } catch {
    $q.notify({ type: 'error', message: t('CopyFailed', {}, 'Could not copy'), timeout: 5000 })
  }
}

function onVisibilityChange () {
  if (document.visibilityState === 'visible' && !busy.value) {
    load()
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
  document.removeEventListener('visibilitychange', onVisibilityChange)
})
</script>
