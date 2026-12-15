<template>
  <div class="static-container">
    <div id="app-container" class="sticky-header-container text-bow vault-page" :class="getDarkModeClass(darkMode)">
      <HeaderNav :title="$t('ReceivedVault', {}, 'Funds received')" backnavpath="/apps/vaults" class="header-nav apps-header" />
      <div class="vault-shell">
        <q-banner v-if="error" class="vault-banner vault-banner--error q-mt-sm vault-text" rounded>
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
              <div class="vault-success-icon vault-success-icon--theme">
                <q-icon name="mdi-gift-open-outline" color="primary" size="42px" />
              </div>
              <div class="vault-success-title q-mt-md">
                {{ $t('ReceivedFundsTitle', {}, 'You received BCH') }}
              </div>
              <div class="vault-subtext text-grey q-mt-xs vault-success-copy">
                {{ recipientDescription }}
              </div>
              <div
                v-if="isTransfer && reclaimDateText && balance > 0n"
                class="vault-subtext text-grey q-mt-xs"
              >
                {{ $t('ReceivedReclaimDeadline', { date: reclaimDateText }, 'If you do not claim them, the sender can reclaim these funds after {date}.') }}
              </div>
              <div class="vault-balance q-mt-lg">{{ balanceText }}</div>
              <div v-if="fiatBalanceText" class="vault-balance-fiat">
                {{ fiatBalanceText }}
              </div>
            </q-card-section>
          </q-card>

          <q-card class="q-mt-sm vault-card">
            <q-card-section class="vault-card-body">
              <div class="vault-section-title">{{ claimSectionTitle }}</div>
              <template v-if="canClaim">
                <div class="vault-subtext text-grey q-mt-xs">
                  {{ $t('ClaimVaultFundsHint', {}, 'Claiming sends the full balance to your wallet. The network fee is paid from this balance.') }}
                </div>
                <div class="vault-actions q-mt-md">
                  <q-btn
                    color="primary"
                    rounded
                    :label="$t('ClaimFunds', {}, 'Claim funds')"
                    :loading="busy"
                    @click="claim"
                  />
                  <q-btn flat round icon="refresh" :loading="loading" @click="load" />
                </div>
              </template>
              <template v-else-if="isMecenas">
                <div class="vault-subtext text-grey q-mt-xs">{{ mecenasRecipientHint }}</div>
                <div v-if="vault.is_archived" class="vault-subtext text-grey q-mt-xs">
                  {{ $t('VaultArchivedRecipientHint', {}, 'These funds are no longer available.') }}
                </div>
                <div v-else-if="balance <= 0n" class="vault-subtext text-grey q-mt-xs">
                  {{ $t('VaultNoBalanceRecipientHint', {}, 'There is no balance available right now. It may already have been claimed.') }}
                </div>
                <template v-else-if="isMecenasV2">
                  <div class="vault-actions q-mt-md">
                    <q-btn
                      color="green-8"
                      rounded
                      icon="payments"
                      :label="$t('PledgeToRecipient', {}, 'Pledge')"
                      :loading="busy"
                      :disable="busy || !canPledgeMecenas"
                      @click="pledge"
                    />
                    <q-btn flat round icon="refresh" :loading="loading" @click="load" />
                  </div>
                  <div v-if="mecenasWaitBlocks > 0 && !mecenasMultipleDeposits" class="vault-subtext text-grey q-mt-xs">
                    {{ $t('MecenasPledgeWait', { blocks: mecenasWaitBlocks, days: mecenasWaitDays }, 'Next pledge available in {blocks} blocks (~{days} days)') }}
                  </div>
                  <div v-if="mecenasMultipleDeposits" class="vault-subtext text-negative q-mt-xs">
                    {{ $t('MecenasMultipleDepositsRecipient', {}, 'This vault has multiple deposits. Pledges are paused; ask the sender to reclaim the extra deposits.') }}
                  </div>
                </template>
              </template>
              <div v-else-if="vault.is_archived" class="vault-subtext text-grey q-mt-xs">
                {{ $t('VaultArchivedRecipientHint', {}, 'These funds are no longer available.') }}
              </div>
              <div v-else-if="balance <= 0n" class="vault-subtext text-grey q-mt-xs">
                {{ $t('VaultNoBalanceRecipientHint', {}, 'There is no balance available right now. It may already have been claimed.') }}
              </div>
              <div v-else class="vault-subtext text-grey q-mt-xs">
                {{ $t('VaultNotClaimableHere', {}, 'These funds are not available to claim from this page.') }}
              </div>
            </q-card-section>
          </q-card>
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
import { MECENAS_BLOCKS_PER_DAY, mecenasEligibleUtxos, mecenasPledgeWaitBlocks, pubkeyToPkh } from 'src/wallet/vaults/templates'
import {
  fetchVaultTipHeight,
  fetchVaultUtxos,
  formatSats,
  pledgeMecenasVault,
  releaseTransferVault,
  resolveSignablePkhs,
  sumUtxos,
} from 'src/wallet/vaults/transactions'

const $q = useQuasar()
const store = useStore()
const route = useRoute()
const router = useRouter()
const { t } = useI18n()

const wallet = ref(null)
const vault = ref(null)
const signablePkhs = ref(new Set())
const utxos = ref([])
const loading = ref(false)
const busy = ref(false)
const error = ref('')
const networkHeight = ref(null)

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
const isTransfer = computed(() => vault.value?.template_id === 'transfer-with-timeout')
const isMecenas = computed(() => vault.value?.template_id === 'mecenas')
const isMecenasV2 = computed(() => isMecenas.value && vault.value?.template_version === '2')
const mecenasPeriod = computed(() => Number(vault.value?.params?.period || 0))
const mecenasPeriodDays = computed(() =>
  Math.round((mecenasPeriod.value / MECENAS_BLOCKS_PER_DAY) * 10) / 10
)
const mecenasEligible = computed(() =>
  isMecenas.value
    ? mecenasEligibleUtxos(utxos.value, vault.value?.params?.pledge || 0)
    : []
)
const mecenasMultipleDeposits = computed(() => mecenasEligible.value.length > 1)
const mecenasWaitBlocks = computed(() =>
  isMecenasV2.value
    ? mecenasPledgeWaitBlocks(
      utxos.value,
      networkHeight.value,
      mecenasPeriod.value,
      vault.value?.params?.pledge || 0
    )
    : 0
)
const mecenasWaitDays = computed(() =>
  Math.round((mecenasWaitBlocks.value / MECENAS_BLOCKS_PER_DAY) * 10) / 10
)
const canPledgeMecenas = computed(
  () =>
    isMecenasV2.value &&
    !vault.value?.is_archived &&
    balance.value > 0n &&
    !mecenasMultipleDeposits.value &&
    mecenasWaitBlocks.value === 0
)
const mecenasRecipientHint = computed(() => {
  if (!isMecenas.value) return ''
  if (isMecenasV2.value) {
    return t(
      'MecenasV2RecipientHint',
      { blocks: mecenasPeriod.value, days: mecenasPeriodDays.value },
      'This vault accepts a single deposit. It can be pledged once every {blocks} blocks (about {days} days). Either you or the sender can trigger it; no signature is needed.'
    )
  }
  return t(
    'MecenasV1RecipientHint',
    {},
    'This vault accepts a single deposit. The sender triggers pledges on this older contract version; it has no recipient-triggered pledge and no minimum interval between pledges.'
  )
})
const recipientDescription = computed(() => {
  if (!vault.value) return ''
  if (isMecenas.value) {
    return t('ReceivedMecenasFundsDescription', {}, 'These BCH are being sent to you in pledges.')
  }
  return t('ReceivedFundsDescription', {}, 'These BCH were sent to you.')
})
function canWalletSign (pkh) {
  return Boolean(pkh) && signablePkhs.value.has(String(pkh).trim().toLowerCase())
}

function pkhOfPublicKey (publicKey) {
  try {
    return publicKey ? pubkeyToPkh(publicKey) : ''
  } catch {
    return ''
  }
}

const canClaim = computed(
  () =>
    isTransfer.value &&
    !vault.value?.is_archived &&
    balance.value > 0n &&
    canWalletSign(vault.value?.params?.recipient)
)
const isLocalOwner = computed(() => {
  if (isTransfer.value) return canWalletSign(vault.value?.params?.sender)
  if (isMecenas.value) return canWalletSign(vault.value?.params?.funder)
  if (vault.value?.template_id === 'hodl-vault') {
    return canWalletSign(pkhOfPublicKey(vault.value?.params?.owner_pk))
  }
  return false
})
const claimSectionTitle = computed(() => {
  if (canClaim.value) return t('ClaimVaultFunds', {}, 'Claim funds')
  if (isMecenasV2.value) return t('PledgeToRecipient', {}, 'Pledge')
  return t('VaultStatus', {}, 'Status')
})
const reclaimDateText = computed(() => {
  const timeout = Number(vault.value?.params?.timeout || 0)
  if (!timeout) return ''
  return new Date(timeout * 1000).toLocaleString(undefined, { timeZoneName: 'short' })
})

function vaultErrorMessage (err) {
  const message = formatVaultError(err)
  if (/multiple deposits/i.test(message)) {
    return t(
      'MecenasMultipleDepositsRecipient',
      {},
      'This vault has multiple deposits. Pledges are paused; ask the sender to reclaim the extra deposits.'
    )
  }
  return message
}

async function archiveClaimedVault () {
  if (!vault.value || vault.value.is_archived) return false
  if (!isTransfer.value || !canWalletSign(vault.value?.params?.recipient)) return false
  if (balance.value !== 0n) return false
  try {
    vault.value = await vaultRequest(
      wallet.value,
      'post',
      `/vaults/${encodeURIComponent(vault.value.address)}/archive/`
    )
    return true
  } catch {
    return false
  }
}

async function refreshUntilClaimSettled () {
  for (let attempt = 0; attempt < 8; attempt++) {
    await load()
    if (!vault.value || vault.value.is_archived) return
    if (balance.value === 0n && await archiveClaimedVault()) return
    await new Promise(resolve => setTimeout(resolve, 2000))
  }
}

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
    if (vault.value?.address !== route.params.address) {
      error.value = t('VaultAddressMismatch', {}, 'The vault service returned a different contract address. Please try again.')
      return
    }
    const pkhs = []
    if (isTransfer.value) {
      pkhs.push(vault.value?.params?.sender, vault.value?.params?.recipient)
    } else if (isMecenas.value) {
      pkhs.push(vault.value?.params?.funder)
    } else if (vault.value?.template_id === 'hodl-vault') {
      pkhs.push(pkhOfPublicKey(vault.value?.params?.owner_pk))
    }
    signablePkhs.value = await resolveSignablePkhs(
      wallet.value,
      pkhs,
      lastAddressIndex.value,
      isChipnet.value
    )
    if (isLocalOwner.value) {
      await router.replace({ name: 'app-vault', params: { address: vault.value.address } })
      return
    }
    buildVaultContract(vault.value, isChipnet.value)
    utxos.value = await fetchVaultUtxos(vault.value.address, isChipnet.value)
    if (isMecenasV2.value) {
      try {
        networkHeight.value = await fetchVaultTipHeight(isChipnet.value)
      } catch {
        networkHeight.value = null
      }
    }
    await archiveClaimedVault()
  } catch (err) {
    error.value = formatVaultError(err)
  } finally {
    loading.value = false
  }
}

async function claim () {
  if (!vault.value || !canClaim.value) return

  const accepted = await new Promise((resolve) => {
    $q.dialog({
      title: t('Confirm', {}, 'Confirm'),
      message: t('ClaimVaultConfirm', {}, 'Send the full balance to your wallet?'),
      cancel: true,
      persistent: true,
    })
      .onOk(() => resolve(true))
      .onCancel(() => resolve(false))
  })
  if (!accepted) return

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
    await refreshUntilClaimSettled()
  } catch (err) {
    $q.notify({ type: 'error', message: formatVaultError(err), timeout: 5000 })
  } finally {
    busy.value = false
  }
}

async function refreshUntilPledgeSettled () {
  for (let attempt = 0; attempt < 4; attempt++) {
    await new Promise(resolve => setTimeout(resolve, 2500))
    await load()
  }
}

async function pledge () {
  if (!vault.value || !canPledgeMecenas.value) return

  const accepted = await new Promise((resolve) => {
    $q.dialog({
      title: t('Confirm', {}, 'Confirm'),
      message: t('MecenasPledgeConfirm', {}, 'Send the next pledge from this vault to your wallet?'),
      cancel: true,
      persistent: true,
    })
      .onOk(() => resolve(true))
      .onCancel(() => resolve(false))
  })
  if (!accepted) return

  busy.value = true
  try {
    const tx = await pledgeMecenasVault({
      vault: vault.value,
      isChipnet: isChipnet.value,
    })
    $q.notify({
      type: 'positive',
      message: `${t('TransactionBroadcast', {}, 'Transaction broadcast')}: ${tx?.txid || ''}`,
      timeout: 5000,
    })
    await refreshUntilPledgeSettled()
  } catch (err) {
    $q.notify({ type: 'error', message: vaultErrorMessage(err), timeout: 5000 })
  } finally {
    busy.value = false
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
