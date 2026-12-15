<template>
  <div class="static-container">
    <div id="app-container" class="sticky-header-container text-bow vault-page" :class="getDarkModeClass(darkMode)">
      <HeaderNav :title="title" backnavpath="/apps/vaults" class="header-nav apps-header" />

      <div class="vault-shell">
        <q-banner v-if="error" class="vault-banner vault-banner--error q-mt-sm vault-text" rounded>
          {{ error }}
          <template #action>
            <q-btn flat color="white" :label="$t('Retry', {}, 'Retry')" @click="load" />
          </template>
        </q-banner>

        <q-banner v-if="contractError" class="vault-banner vault-banner--warning q-mt-sm vault-text" rounded>
          {{ contractError }}
        </q-banner>

        <q-card v-if="vault" class="q-mt-sm vault-card">
          <q-card-section class="vault-card-body">
            <div class="row items-start no-wrap">
              <div class="col" style="min-width: 0">
                <div class="row items-center q-gutter-x-xs">
                  <span class="vault-title">{{ vault.name || templateName }}</span>
                  <q-chip dense square size="sm" color="blue-1" text-color="blue-9">
                    v{{ vault.template_version }}
                  </q-chip>
                  <q-chip v-if="vault.is_archived" dense square size="sm" color="grey-3" text-color="grey-9">
                    {{ $t('Archived', {}, 'Archived') }}
                  </q-chip>
                  <q-chip
                    v-else-if="vaultExpired"
                    dense
                    square
                    size="sm"
                    color="orange-1"
                    text-color="orange-9"
                  >
                    {{ $t('VaultExpired', {}, 'Expired') }}
                  </q-chip>
                </div>
                <div class="vault-subtext text-grey q-mt-xs">{{ templateName }}</div>
              </div>
              <q-btn flat round icon="more_vert">
                <q-menu>
                  <q-list dense style="min-width: 180px">
                    <q-item clickable @click="toggleArchive">
                      <q-item-section avatar><q-icon :name="vault.is_archived ? 'unarchive' : 'archive'" /></q-item-section>
                      <q-item-section>{{ vault.is_archived ? $t('Restore', {}, 'Restore') : $t('Archive', {}, 'Archive') }}</q-item-section>
                    </q-item>
                    <q-item clickable :disable="vault.is_subscribed" @click="resubscribe">
                      <q-item-section avatar><q-icon name="sync" /></q-item-section>
                      <q-item-section>{{ $t('Resubscribe', {}, 'Re-index address') }}</q-item-section>
                    </q-item>
                  </q-list>
                </q-menu>
              </q-btn>
            </div>

            <div class="vault-address q-mt-md">
              <div class="vault-mono">{{ vault.address }}</div>
              <q-btn flat round dense icon="content_copy" size="sm" @click="copyAddress" />
            </div>

            <q-separator class="q-my-lg" />

            <div class="vault-label">{{ $t('Balance', {}, 'Balance') }}</div>
            <div class="vault-balance q-mt-xs">{{ balanceText }}</div>
            <div v-if="fiatBalanceText" class="vault-balance-fiat">{{ fiatBalanceText }}</div>
            <div
              class="vault-status q-mt-sm"
              :class="vault.is_subscribed ? 'text-green-7' : 'text-orange-7'"
            >
              <q-icon :name="vault.is_subscribed ? 'check_circle' : 'schedule'" size="14px" />
              <span>
                {{ vault.is_subscribed ? $t('Indexed', {}, 'Address indexed') : $t('NotIndexed', {}, 'Address not indexed yet') }}
              </span>
            </div>
            <q-banner v-if="depositClosedMessage" class="vault-banner vault-banner--warning q-mt-md" rounded>
              <div class="vault-text">{{ depositClosedMessage }}</div>
            </q-banner>
          </q-card-section>
        </q-card>

        <q-card v-if="vault" class="q-mt-sm vault-card">
          <q-card-section class="vault-card-body">
            <div class="vault-section-title q-mb-sm">{{ $t('ContractParameters', {}, 'Contract parameters') }}</div>
            <div v-for="item in describedParams" :key="item.labelKey" class="vault-param">
              <div class="vault-param-label">{{ $t(item.labelKey, {}, item.labelKey) }}</div>
              <div class="vault-param-value">{{ item.value }}</div>
            </div>
            <div class="vault-param">
              <div class="vault-param-label">{{ $t('ContractType', {}, 'Contract type') }}</div>
              <div class="vault-param-value">{{ vault.contract_type }}</div>
            </div>
          </q-card-section>
        </q-card>

        <q-card v-if="vault" class="q-mt-sm q-mb-lg vault-card">
          <q-card-section class="vault-card-body">
            <div class="vault-section-title q-mb-md">{{ $t('VaultActions', {}, 'Actions') }}</div>
            <div class="vault-actions">
              <q-btn color="blue-6" icon="download" :label="$t('Deposit', {}, 'Deposit')" :disable="busy || depositsClosed" @click="openDeposit" />
              <q-btn
                v-if="isTransferSender"
                color="orange-8"
                icon="undo"
                :label="$t('Reclaim', {}, 'Reclaim')"
                :disable="busy || !reclaimDeadlinePassed"
                @click="run('reclaim', reclaimTransferVault)"
              >
                <q-tooltip v-if="!reclaimDeadlinePassed || reclaimNetworkPending">{{ reclaimWaitLabel }}</q-tooltip>
              </q-btn>
              <q-btn
                v-if="canClaim"
                color="green-8"
                icon="call_received"
                :label="$t('Claim', {}, 'Claim as recipient')"
                :disable="busy"
                @click="run('claim', claimTransferVault)"
              />
              <q-btn
                v-if="canSpendHodl"
                color="green-8"
                icon="trending_up"
                :label="$t('SpendWhenTargetReached', {}, 'Spend')"
                :disable="busy"
                @click="run('spend', spendHodl)"
              />
              <q-btn
                v-if="vault.template_id === 'mecenas'"
                color="green-8"
                icon="payments"
                :label="$t('PledgeToRecipient', {}, 'Pledge')"
                :disable="busy || !vault.is_subscribed || !mecenasPledgeReady"
                @click="run('pledge', pledgeMecenas)"
              >
                <q-tooltip v-if="!mecenasPledgeReady">
                  {{ mecenasMultipleDeposits
                    ? $t('MecenasMultipleDeposits', {}, 'This vault has multiple deposits. Pledges are paused until the extra deposits are reclaimed; only one deposit keeps a single schedule.')
                    : $t('MecenasPledgeWait', { blocks: mecenasWaitBlocks, days: mecenasWaitDays }, 'Next pledge available in {blocks} blocks (~{days} days)') }}
                </q-tooltip>
              </q-btn>
              <q-btn
                v-if="canReclaimMecenas"
                color="orange-8"
                icon="undo"
                :label="$t('Reclaim', {}, 'Reclaim')"
                :disable="busy"
                @click="run('mecenas-reclaim', reclaimMecenas)"
              />
            </div>
            <div class="vault-subtext text-grey q-mt-md">{{ actionHint }}</div>
          </q-card-section>
        </q-card>

        <q-dialog v-model="depositOpen" persistent>
          <q-card class="vault-dialog-card" :class="getDarkModeClass(darkMode)">
            <q-card-section>
              <div class="text-h5 text-bold">{{ $t('DepositToVault', {}, 'Deposit to vault') }}</div>
            </q-card-section>
            <q-card-section class="q-pt-none">
              <q-input
                v-model.number="depositAmount"
                type="number"
                :label="$t('AmountBCH', {}, 'Amount (BCH)')"
                outlined
                autofocus
                :rules="[value => Number(value) > 0 || $t('Required', {}, 'Required')]"
              />
              <div class="row justify-center q-mt-md">
                <qr-code v-if="depositUri" :text="depositUri" :size="200" icon="bch-logo.png" />
              </div>
              <div class="vault-subtext text-grey text-center q-mt-md">
                {{ $t('OrSendFromAnotherWallet', {}, 'Or send BCH from another wallet to') }}
              </div>
              <div class="vault-address justify-center q-mt-xs">
                <div class="vault-mono">{{ vault?.address }}</div>
                <q-btn flat round dense icon="content_copy" size="sm" @click="copyAddress" />
              </div>
            </q-card-section>
            <q-card-actions class="vault-card-actions">
              <q-btn flat :label="$t('Cancel', {}, 'Cancel')" :disable="busy" v-close-popup />
              <q-btn color="blue-6" :label="$t('Deposit', {}, 'Deposit')" :loading="busy" @click="deposit" />
            </q-card-actions>
          </q-card>
        </q-dialog>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { useQuasar } from 'quasar'
import { useStore } from 'vuex'
import HeaderNav from 'src/components/header-nav'
import { getDarkModeClass } from 'src/utils/theme-darkmode-utils'
import { parseFiatCurrency } from 'src/utils/denomination-utils'
import { formatVaultError, vaultRequest, getActiveWallet, recordVaultDeposit } from 'src/wallet/vaults/api'
import {
  MECENAS_BLOCKS_PER_DAY,
  describeVaultParams,
  getTemplateDisplay,
  isVaultDepositClosed,
  mecenasEligibleUtxos,
  mecenasPledgeWaitBlocks,
  pubkeyToPkh,
  shouldArchiveExpiredVault,
} from 'src/wallet/vaults/templates'
import { buildVaultContract } from 'src/wallet/vaults/contract'
import {
  depositToVault,
  fetchVaultMedianTime,
  fetchVaultTipHeight,
  fetchVaultUtxos,
  formatSats,
  pledgeMecenasVault,
  reclaimMecenasVault,
  reclaimTransferVault,
  releaseTransferVault,
  resolveSignablePkhs,
  spendHodlVault,
  sumUtxos,
} from 'src/wallet/vaults/transactions'

const $q = useQuasar()
const store = useStore()
const route = useRoute()
const router = useRouter()
const { t } = useI18n()

const vault = ref(null)
const utxos = ref([])
const balanceKnown = ref(false)
const error = ref('')
const contractError = ref('')
const busy = ref(false)
const depositOpen = ref(false)
const depositAmount = ref('')
const signablePkhs = ref(new Set())
const networkMedianTime = ref(null)
const networkHeight = ref(null)
const now = ref(Date.now())

let balancePoll = null
let networkTimePoll = null
let previousBalance = null
let checkingBalance = false
let checkingNetworkTime = false
const archiving = ref(false)
const pendingDepositRecords = new Set()

const darkMode = computed(() => store.getters['darkmode/getStatus'])
const isChipnet = computed(() => Boolean(store.getters['global/isChipnet']))
const wallet = ref(null)
const lastAddressIndex = computed(() => store.getters['global/getLastAddressIndex']('bch'))
const receiveAddress = computed(() => store.getters['global/getAddress']('bch'))
const changeAddress = computed(() => store.getters['global/getChangeAddress']('bch'))

const templateDisplay = computed(() =>
  vault.value ? getTemplateDisplay(vault.value.template_id, vault.value.template_version, t) : null
)
const templateName = computed(() => templateDisplay.value?.name || '')
const title = computed(() => vault.value?.name || templateName.value || t('Vaults', {}, 'Vaults'))
const describedParams = computed(() =>
  vault.value ? describeVaultParams(vault.value, isChipnet.value) : []
)
const balanceText = computed(() => `${formatSats(sumUtxos(utxos.value))} BCH`)
const selectedCurrency = computed(() => store.getters['market/selectedCurrency']?.symbol || 'USD')
const fiatBalanceText = computed(() => {
  const sats = sumUtxos(utxos.value)
  if (sats <= 0n) return ''
  const price = store.getters['market/getAssetPrice']('bch', selectedCurrency.value)
  if (!price) return ''
  return parseFiatCurrency((Number(sats) / 1e8) * price, selectedCurrency.value)
})
const localReclaimDeadlinePassed = computed(() => {
  const timeout = Number(vault.value?.params?.timeout || 0)
  return Boolean(timeout) && timeout * 1000 < now.value
})
const networkTimeKnown = computed(() => Number.isFinite(networkMedianTime.value))
const reclaimDeadlinePassed = computed(() => {
  const timeout = Number(vault.value?.params?.timeout || 0)
  if (!timeout || !networkTimeKnown.value) return false
  return networkMedianTime.value > timeout
})
const reclaimNetworkPending = computed(() => {
  if (!localReclaimDeadlinePassed.value) return false
  const timeout = Number(vault.value?.params?.timeout || 0)
  return !networkTimeKnown.value || networkMedianTime.value <= timeout
})
const reclaimWaitLabel = computed(() =>
  reclaimNetworkPending.value
    ? t('ReclaimWaitingNetwork', {}, 'Waiting for the network to reach the reclaim date')
    : t('ReclaimAfterDeadline', {}, 'Available after the reclaim date')
)
const actionHint = computed(() => {
  if (!vault.value) return ''
  if (vault.value.template_id === 'transfer-with-timeout') {
    if (reclaimNetworkPending.value) {
      return t(
        'TransferVaultWaitingNetwork',
        {},
        'The reclaim date has passed locally, but the network confirms deadlines from block timestamps. Waiting for the network to reach it.'
      )
    }
    return reclaimDeadlinePassed.value
      ? t('TransferVaultReady', {}, 'The network has reached the reclaim deadline.')
      : t('TransferVaultWaiting', {}, 'The sender can reclaim after the deadline; the recipient can claim at any time.')
  }
  if (vault.value.template_id === 'hodl-vault') {
    return t('HodlVaultHint', {}, 'Spending requires an oracle price at or above the target.')
  }
  if (isMecenas.value && mecenasMultipleDeposits.value) {
    return t(
      'MecenasMultipleDeposits',
      {},
      'This vault has multiple deposits. Pledges are paused until the extra deposits are reclaimed; only one deposit keeps a single schedule.'
    )
  }
  if (isMecenasV2.value) {
    return t(
      'MecenasV2VaultHint',
      { blocks: mecenasPeriod.value, days: mecenasPeriodDays.value },
      'This vault accepts a single deposit. It can be pledged once every {blocks} blocks (about {days} days) by either you or the recipient. Reclaim returns the remaining balance to the funder.'
    )
  }
  return t('MecenasVaultHint', {}, 'Pledge pays the recipient from the single vault deposit; reclaim returns the balance to the funder.')
})

function pkhOfPublicKey(publicKey) {
  try {
    return publicKey ? pubkeyToPkh(publicKey) : ''
  } catch {
    return ''
  }
}

const isTransfer = computed(() => vault.value?.template_id === 'transfer-with-timeout')
const isMecenas = computed(() => vault.value?.template_id === 'mecenas')
const isMecenasV2 = computed(
  () => isMecenas.value && vault.value?.template_version === '2'
)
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
const mecenasPledgeReady = computed(() =>
  !isMecenas.value ||
  (!mecenasMultipleDeposits.value && (!isMecenasV2.value || mecenasWaitBlocks.value === 0))
)
function canWalletSign (pkh) {
  return Boolean(pkh) && signablePkhs.value.has(String(pkh).trim().toLowerCase())
}

const isTransferSender = computed(
  () => isTransfer.value && canWalletSign(vault.value?.params?.sender)
)
const canClaim = computed(
  () => isTransfer.value && canWalletSign(vault.value?.params?.recipient)
)
const canSpendHodl = computed(
  () =>
    vault.value?.template_id === 'hodl-vault' &&
    canWalletSign(pkhOfPublicKey(vault.value?.params?.owner_pk))
)
const canReclaimMecenas = computed(
  () =>
    vault.value?.template_id === 'mecenas' &&
    canWalletSign(vault.value?.params?.funder)
)
const isVaultOwner = computed(
  () => isTransferSender.value || canReclaimMecenas.value || canSpendHodl.value
)
const vaultExpired = computed(() => isTransfer.value && reclaimDeadlinePassed.value)
const depositsClosed = computed(() => {
  if (!vault.value) return true
  if (isMecenas.value) {
    return (
      Boolean(vault.value.is_archived) ||
      !balanceKnown.value ||
      Boolean(vault.value.has_deposit || vault.value.deposit_txid) ||
      sumUtxos(utxos.value) > 0n
    )
  }
  return isVaultDepositClosed(vault.value, networkMedianTime.value, now.value)
})
const depositClosedMessage = computed(() => {
  if (!vault.value) return ''
  if (vault.value.is_archived) {
    return t('VaultArchivedDepositsClosed', {}, 'This vault is archived. Deposits are disabled.')
  }
  if (depositsClosed.value) {
    if (isMecenas.value) {
      if (!balanceKnown.value) {
        return t('VaultBalanceChecking', {}, 'The vault balance is still being checked.')
      }
      return t(
        'MecenasSingleDepositClosed',
        {},
        'This Mecenas vault accepts one deposit. Create a new vault to start another pledge schedule.'
      )
    }
    if (reclaimDeadlinePassed.value) {
      return t(
        'VaultExpiredDepositsClosed',
        {},
        'The reclaim deadline has passed. Deposits are disabled; use the available actions to withdraw any remaining balance.'
      )
    }
    return t(
      'VaultDepositDeadlinePending',
      {},
      'The reclaim deadline has been reached locally. Deposits are disabled while the network catches up.'
    )
  }
  return ''
})
const depositUri = computed(() => {
  if (!vault.value?.address) return ''
  const scheme = isChipnet.value ? 'bchtest' : 'bitcoincash'
  const address = String(vault.value.address).replace(/^[a-z]+:/i, '')
  const amount = Number(depositAmount.value)
  const query = Number.isFinite(amount) && amount > 0 ? `?amount=${amount}` : ''
  return `${scheme}:${address}${query}`
})

async function setArchived (archived) {
  if (!vault.value || !wallet.value?.walletHash) return null
  vault.value = await vaultRequest(
    wallet.value,
    'patch',
    `/vaults/${encodeURIComponent(vault.value.address)}/`,
    { data: { is_archived: archived } }
  )
  return vault.value
}

async function autoArchiveRetiredVault () {
  if (archiving.value || !balanceKnown.value) return false
  if (!shouldArchiveExpiredVault(vault.value, {
    deadlinePassed: reclaimDeadlinePassed.value,
    balance: sumUtxos(utxos.value),
    isSubscribed: Boolean(vault.value?.is_subscribed),
  })) return false

  archiving.value = true
  try {
    await setArchived(true)
    return true
  } catch {
    return false
  } finally {
    archiving.value = false
  }
}

async function load () {
  if (!wallet.value?.walletHash) {
    error.value = t('WalletNotReady', {}, 'Wallet is not ready')
    return
  }
  error.value = ''
  contractError.value = ''
  try {
    vault.value = await vaultRequest(
      wallet.value,
      'get',
      `/vaults/${encodeURIComponent(route.params.address)}/`
    )
  } catch (err) {
    error.value = formatVaultError(err)
    return
  }
  if (vault.value?.address !== route.params.address) {
    error.value = t('VaultAddressMismatch', {}, 'The vault service returned a different contract address. Please try again.')
    return
  }
  await loadWalletSigningPkhs()
  // Redirect recipients before the contract rebuild: they never act on this
  // page and the build initializes the Electrum provider they don't need.
  if (isTransfer.value && !isTransferSender.value && canClaim.value) {
    await router.replace({
      name: 'app-vault-received',
      params: { address: vault.value.address },
    })
    return
  }
  try {
    buildVaultContract(vault.value, isChipnet.value)
  } catch (err) {
    contractError.value = formatVaultError(err)
    return
  }
  try {
    await refreshNetworkTime()
    await refreshVaultBalance()
    if (
      !vault.value.is_archived &&
      previousBalance === null &&
      isTransfer.value &&
      reclaimDeadlinePassed.value
    ) {
      startBalancePoll()
    }
    startNetworkTimePoll()
  } catch (err) {
    error.value = formatVaultError(err)
  }
}

async function loadWalletSigningPkhs () {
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
}

async function refreshNetworkTime () {
  if ((!isTransfer.value && !isMecenasV2.value) || checkingNetworkTime) return
  checkingNetworkTime = true
  try {
    if (isTransfer.value) {
      networkMedianTime.value = await fetchVaultMedianTime(isChipnet.value)
    }
    if (isMecenasV2.value) {
      networkHeight.value = await fetchVaultTipHeight(isChipnet.value)
    }
  } catch {
  } finally {
    checkingNetworkTime = false
  }
}

function stopNetworkTimePoll () {
  if (networkTimePoll) {
    clearInterval(networkTimePoll)
    networkTimePoll = null
  }
}

function startNetworkTimePoll () {
  stopNetworkTimePoll()
  if (!isTransfer.value && !isMecenasV2.value) return
  if (isTransfer.value && reclaimDeadlinePassed.value && !reclaimNetworkPending.value) return
  networkTimePoll = setInterval(() => {
    now.value = Date.now()
    if (isTransfer.value && reclaimDeadlinePassed.value && !reclaimNetworkPending.value) {
      stopNetworkTimePoll()
      if (!vault.value?.is_archived) startBalancePoll()
      return
    }
    refreshNetworkTime()
  }, 60000)
}

function recordDepositWithRetry (address, txid) {
  const key = `${address}:${txid}`
  pendingDepositRecords.add(key)
  recordVaultDeposit(wallet.value, address, txid)
    .then(() => pendingDepositRecords.delete(key))
    .catch(() => {
      $q.notify({
        type: 'warning',
        message: t(
          'VaultDepositRecordFailed',
          {},
          'The deposit was sent but could not be recorded with the watchtower. It may not appear in the vault list until it syncs.'
        ),
        timeout: 5000,
      })
    })
}

function retryPendingDepositRecords () {
  if (!pendingDepositRecords.size || !wallet.value) return
  for (const key of [...pendingDepositRecords]) {
    const [address, txid] = key.split(':')
    recordDepositWithRetry(address, txid)
  }
}

async function refreshVaultBalance () {
  if (!vault.value || checkingBalance) return
  checkingBalance = true
  balanceKnown.value = false
  try {
    retryPendingDepositRecords()
    const next = await fetchVaultUtxos(vault.value.address, isChipnet.value)
    const current = sumUtxos(next)
    utxos.value = next
    balanceKnown.value = true
    if (previousBalance !== null && previousBalance === 0n && current > 0n) {
      goToFunded(next[0]?.txid)
    }
    previousBalance = current
    if (current > 0n) {
      if (!isTransfer.value || !reclaimDeadlinePassed.value || vault.value?.is_archived) {
        stopBalancePoll()
      }
    } else if (await autoArchiveRetiredVault()) {
      stopBalancePoll()
      $q.notify({
        type: 'info',
        message: t('VaultRetired', {}, 'Expired vault archived.'),
        timeout: 5000,
      })
    }
  } catch {
  } finally {
    checkingBalance = false
  }
}

function startBalancePoll () {
  stopBalancePoll()
  balancePoll = setInterval(refreshVaultBalance, 10000)
}

function stopBalancePoll () {
  if (balancePoll) {
    clearInterval(balancePoll)
    balancePoll = null
  }
}

function onVisibilityChange () {
  if (document.visibilityState === 'visible') {
    now.value = Date.now()
    refreshVaultBalance()
    refreshNetworkTime()
  }
}

function goToFunded (txid) {
  if (!vault.value) return
  router.replace({
    name: 'app-vault-funded',
    params: { address: vault.value.address },
    query: txid ? { txid } : {},
  })
}

function actionParams () {
  return {
    wallet: wallet.value,
    vault: vault.value,
    lastAddressIndex: lastAddressIndex.value,
    receiveAddress: receiveAddress.value,
    changeAddress: changeAddress.value,
    isChipnet: isChipnet.value,
  }
}

function vaultErrorMessage (err) {
  const message = formatVaultError(err)
  if (/multiple deposits/i.test(message)) {
    return t(
      'MecenasMultipleDepositsRecipient',
      {},
      'This vault has multiple deposits. Pledges are paused; ask the sender to reclaim the extra deposits.'
    )
  }
  if (/next pledge is not available/i.test(message)) {
    return t(
      'MecenasPledgeNotReady',
      {},
      'The next pledge is not available yet. Wait for the vault to reach the required age.'
    )
  }
  if (/not yet final|nLockTime not satisfied|bad-txns-nonfinal/i.test(message)) {
    return networkTimeKnown.value && reclaimDeadlinePassed.value
      ? t(
        'VaultTimeLockUnconfirmed',
        {},
        'The network has reached the reclaim date but has not accepted the transaction yet. Try again later.'
      )
      : t(
        'VaultTimeLockPending',
        {},
        'The network has not reached the reclaim date yet. Try again later.'
      )
  }
  return message
}

function confirmAction (message) {
  return new Promise((resolve) => {
    $q.dialog({
      title: t('Confirm', {}, 'Confirm'),
      message,
      cancel: true,
      persistent: true,
    })
      .onOk(() => resolve(true))
      .onCancel(() => resolve(false))
  })
}

async function run (kind, action) {
  if (!vault.value) return
  const accepted = await confirmAction(
    `${t('VaultActionConfirm', {}, 'Broadcast this vault transaction?')} (v${vault.value.template_version})`
  )
  if (!accepted) return
  busy.value = true
  try {
    const tx = await action(actionParams())
    $q.notify({
      type: 'positive',
      message: `${t('TransactionBroadcast', {}, 'Transaction broadcast')}: ${tx?.txid || kind}`,
      timeout: 5000,
    })
    await load()
  } catch (err) {
    $q.notify({ type: 'error', message: vaultErrorMessage(err), timeout: 5000 })
  } finally {
    busy.value = false
  }
}

function claimTransferVault (params) {
  return releaseTransferVault(params)
}

function reclaimMecenas (params) {
  return reclaimMecenasVault(params)
}

function pledgeMecenas (params) {
  return pledgeMecenasVault({ vault: params.vault, isChipnet: params.isChipnet })
}

function spendHodl (params) {
  return spendHodlVault(params)
}

function openDeposit () {
  if (depositsClosed.value) {
    $q.notify({ type: 'warning', message: depositClosedMessage.value, timeout: 5000 })
    return
  }
  depositAmount.value = ''
  depositOpen.value = true
}

async function deposit () {
  if (!vault.value) return
  if (!isVaultOwner.value) return
  if (depositsClosed.value) {
    depositOpen.value = false
    $q.notify({ type: 'warning', message: depositClosedMessage.value, timeout: 5000 })
    return
  }
  const amount = Number(depositAmount.value)
  if (!Number.isFinite(amount) || amount <= 0) return
  busy.value = true
  try {
    const tx = await depositToVault({
      ...actionParams(),
      sats: Math.round(amount * 1e8),
    })
    if (isMecenas.value && tx?.txid) {
      recordDepositWithRetry(vault.value.address, tx.txid)
    }
    depositOpen.value = false
    $q.notify({
      type: 'positive',
      message: `${t('TransactionBroadcast', {}, 'Transaction broadcast')}: ${tx?.txid || ''}`,
      timeout: 5000,
    })
    goToFunded(tx?.txid)
  } catch (err) {
    $q.notify({ type: 'error', message: vaultErrorMessage(err), timeout: 5000 })
  } finally {
    busy.value = false
  }
}

async function toggleArchive () {
  if (!vault.value) return
  try {
    await setArchived(!vault.value.is_archived)
  } catch (err) {
    $q.notify({ type: 'error', message: formatVaultError(err), timeout: 5000 })
  }
}

async function resubscribe () {
  if (!vault.value) return
  try {
    const result = await vaultRequest(
      wallet.value,
      'post',
      `/vaults/${encodeURIComponent(vault.value.address)}/resubscribe/`
    )
    vault.value.is_subscribed = Boolean(result.is_subscribed)
    $q.notify({
      type: result.is_subscribed ? 'positive' : 'warning',
      message: result.is_subscribed
        ? t('AddressSubscribed', {}, 'Address queued for indexing')
        : t('AddressSubscribeFailed', {}, 'Could not subscribe the address'),
      timeout: 5000,
    })
  } catch (err) {
    $q.notify({ type: 'error', message: formatVaultError(err), timeout: 5000 })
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

onMounted(async () => {
  document.addEventListener('visibilitychange', onVisibilityChange)
  try {
    wallet.value = await getActiveWallet()
  } catch (err) {
    error.value = formatVaultError(err)
    return
  }
  await load()
  if (isTransfer.value && !isTransferSender.value && canClaim.value) return
  if (
    !vault.value?.is_archived &&
    previousBalance === null &&
    sumUtxos(utxos.value) === 0n
  ) {
    startBalancePoll()
  }
})

onBeforeUnmount(() => {
  stopBalancePoll()
  stopNetworkTimePoll()
  document.removeEventListener('visibilitychange', onVisibilityChange)
})
</script>
