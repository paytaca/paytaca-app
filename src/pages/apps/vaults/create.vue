<template>
  <div class="static-container">
    <div id="app-container" class="sticky-header-container text-bow vault-page" :class="getDarkModeClass(darkMode)">
      <HeaderNav :title="$t('NewVault', {}, 'New vault')" backnavpath="/apps/vaults" class="header-nav apps-header" />

      <div class="vault-shell">
        <q-card class="q-mt-sm vault-card">
          <q-card-section class="vault-card-body">
            <div class="vault-section-title">{{ $t('ChooseVaultContract', {}, 'Choose a contract') }}</div>
            <div class="vault-subtext text-grey q-mt-xs q-mb-md">
              {{ $t('ChooseVaultContractHint', {}, 'Pick a template and enter its parameters. The contract address is derived locally before anything is saved.') }}
            </div>
            <q-form class="q-gutter-md" @submit.prevent="createVault">
                <q-select
                  v-model="templateKey"
                  :options="templateOptions"
                  option-label="label"
                  option-value="value"
                  emit-value
                  map-options
                  :label="$t('VaultTemplate', {}, 'Contract template')"
                  outlined
                  :rules="[value => !!value || $t('Required', {}, 'Required')]"
                />
                <div v-if="template" class="vault-template-summary">
                  <div class="row items-center q-gutter-x-xs">
                    <span class="text-subtitle1 text-bold">
                      {{ $t(template.nameKey, {}, template.nameFallback) }}
                    </span>
                    <q-chip dense square size="sm" class="vault-chip">
                      v{{ template.version }}
                    </q-chip>
                  </div>
                  <div class="vault-text q-mt-xs">
                    {{ $t(template.descriptionKey, {}, template.descriptionFallback) }}
                  </div>
                </div>

                <div v-if="template?.oracle" class="vault-oracle q-mt-sm">
                  <div class="row items-center q-gutter-x-xs">
                    <q-icon name="verified_user" size="18px" />
                    <span class="text-subtitle2 text-bold">
                      {{ $t('PriceOracle', {}, 'Price oracle') }}: {{ template.oracle.name }}
                    </span>
                  </div>
                  <div class="vault-text q-mt-sm">
                    {{ $t('VaultOracleDisclosure', {
                      oracle: template.oracle.name,
                      feed: template.oracle.feed
                    }, 'This vault relies on the selected oracle to publish a signed price. Funds can only be withdrawn when that oracle reports your target price or higher. You are trusting the oracle to report accurately and remain available.') }}
                  </div>
                  <div class="vault-subtext q-mt-sm">
                    {{ $t('OracleFeed', {}, 'Oracle feed') }}: {{ template.oracle.feed }}
                  </div>
                  <div class="vault-label q-mt-sm">{{ $t('OraclePublicKey', {}, 'Oracle public key') }}</div>
                  <div class="vault-mono">{{ template.oracle.publicKey }}</div>
                  <a
                    v-if="template.oracle.url"
                    :href="template.oracle.url"
                    target="_blank"
                    rel="noopener noreferrer"
                    class="vault-link q-mt-sm inline-block"
                  >
                    {{ $t('LearnAboutOracle', {}, 'View oracle details') }}
                  </a>
                </div>

                <q-input
                  v-model="name"
                  :label="$t('NameOptional', {}, 'Name (optional)')"
                  outlined
                  maxlength="100"
                />

                <template v-for="field in fields" :key="field.key">
                  <div
                    v-if="field.key === 'priceUsd' && template?.oracle"
                    class="vault-price-market q-mb-md"
                  >
                    <div class="row items-center justify-between">
                      <div class="vault-label">{{ $t('CurrentOraclePrice', {}, 'Current oracle price') }}</div>
                      <q-btn
                        flat
                        dense
                        round
                        size="sm"
                        icon="refresh"
                        color="primary"
                        :loading="oracleLoading"
                        :aria-label="$t('RefreshOraclePrice', {}, 'Refresh oracle price')"
                        @click="loadOraclePrice"
                      />
                    </div>
                    <div v-if="oracleLoading" class="vault-subtext text-grey q-mt-xs">
                      {{ $t('OraclePriceLoading', {}, 'Fetching the latest oracle price...') }}
                    </div>
                    <template v-else-if="oraclePrice">
                      <div class="vault-oracle-price q-mt-xs">
                        ${{ (oraclePrice.price / 100).toFixed(2) }}
                        <span>USD / BCH</span>
                      </div>
                      <div class="vault-subtext text-grey q-mt-xs">
                        {{ $t('OraclePriceMessageTime', { time: oraclePriceTime }, 'Oracle message: {time}') }}
                      </div>
                      <div class="vault-quick-targets q-mt-md">
                        <div class="vault-label">
                          {{ $t('SetTargetFromCurrentPrice', {}, 'Set target from current price') }}
                        </div>
                        <div class="row q-gutter-sm q-mt-sm">
                          <q-btn
                            v-for="percent in ORACLE_TARGET_PERCENTAGES"
                            :key="percent"
                            unelevated
                            no-caps
                            size="md"
                            color="primary"
                            class="vault-percent-btn"
                            :label="`+${percent}%`"
                            @click="applyPriceIncrease(percent)"
                          />
                        </div>
                      </div>
                    </template>
                    <div v-else class="vault-subtext text-negative q-mt-xs">
                      {{ oracleError || $t('OraclePriceUnavailable', {}, 'Current oracle price is unavailable.') }}
                      <q-btn
                        flat
                        dense
                        no-caps
                        size="sm"
                        color="primary"
                        :label="$t('Retry', {}, 'Retry')"
                        @click="loadOraclePrice"
                      />
                    </div>
                  </div>
                  <q-input
                    v-if="field.kind === 'datetime-local'"
                    v-model="values[field.key]"
                    type="datetime-local"
                    :label="$t(field.labelKey, {}, field.labelKey)"
                    :hint="field.key === 'maturityAt'
                      ? $t('TimeDepositDurationHint', {}, 'Between 10 minutes and 7 years from now') + (localTimeZone ? ' · ' + localTimeZone : '')
                      : $t('LocalTimezone', {}, 'Local timezone') + (localTimeZone ? ': ' + localTimeZone : '')"
                    outlined
                    :rules="[value => !!value || $t('Required', {}, 'Required')]"
                  />
                  <q-input
                    v-else-if="['number', 'fiat', 'bch'].includes(field.kind)"
                    v-model.number="values[field.key]"
                    type="number"
                    step="any"
                    :label="$t(field.labelKey, {}, field.labelKey)"
                    :suffix="field.key === 'priceUsd' ? 'USD' : ''"
                    outlined
                    :rules="[value => value !== '' && value !== null || $t('Required', {}, 'Required')]"
                  />
                  <q-input
                    v-else
                    v-model="values[field.key]"
                    :label="$t(field.labelKey, {}, field.labelKey)"
                    :hint="field.required ? '' : $t('Optional', {}, 'Optional')"
                    outlined
                    :rules="field.required ? [value => !!value || $t('Required', {}, 'Required')] : []"
                    @blur="field.key === 'recipient' && validateRecipient()"
                  />
                  <div
                    v-if="field.key === 'maturityAt' && maturityPreview"
                    class="vault-param q-mt-sm"
                  >
                    <div class="vault-param-label">{{ $t('MaturityDate', {}, 'Maturity date') }}</div>
                    <div class="vault-param-value">{{ maturityPreview.date }}</div>
                    <div class="vault-subtext text-grey q-mt-xs">
                      {{ $t('TimeFromNow', {}, 'Time from now') }}: {{ maturityPreview.timeFromNow }}
                    </div>
                  </div>
                  <div
                    v-if="field.key === 'recipient'"
                    class="vault-subtext q-mt-xs vault-recipient-status"
                  >
                    <div
                      v-if="recipientCheck"
                      :class="recipientCheck.state === 'valid'
                        ? 'text-positive'
                        : recipientCheck.state === 'checking' || recipientCheck.state === 'unknown'
                          ? 'text-grey' : 'text-negative'"
                    >
                      {{ recipientCheck.message }}
                    </div>
                  </div>
                </template>

                <q-banner v-if="error" class="vault-banner vault-banner--error" rounded>{{ error }}</q-banner>

                <div class="vault-actions justify-end">
                  <q-btn flat :label="$t('Cancel', {}, 'Cancel')" :to="{ name: 'app-vaults' }" />
                  <q-btn type="submit" color="primary" :label="$t('ReviewVault', {}, 'Review vault')" :loading="preparing" />
                </div>
              </q-form>
          </q-card-section>
        </q-card>
      </div>

      <q-dialog v-model="reviewOpen" persistent>
        <q-card class="vault-dialog-card" :class="getDarkModeClass(darkMode)">
          <q-card-section>
            <div class="text-h5 text-bold">{{ $t('ReviewVault', {}, 'Review vault') }}</div>
            <div class="vault-subtext text-grey q-mt-xs">
              {{ $t('ContractVersion', {}, 'Contract version') }}: v{{ review?.template?.version }}
            </div>
          </q-card-section>
          <q-card-section class="q-pt-none">
            <div class="vault-label">{{ $t('ContractAddress', {}, 'Contract address') }}</div>
            <div class="vault-mono q-mt-xs">{{ review?.address }}</div>
            <div class="vault-label q-mt-md">{{ $t('ContractHash', {}, 'Contract bytecode hash') }}</div>
            <div class="vault-mono q-mt-xs">{{ review?.contractHash }}</div>
            <q-separator class="q-my-md" />
            <div
              v-for="item in review?.describedParams || []"
              :key="item.labelKey"
              class="vault-param"
            >
              <div class="vault-param-label">{{ $t(item.labelKey, {}, item.labelKey) }}</div>
              <div class="vault-param-value">{{ item.value }}</div>
            </div>
            <q-banner class="vault-banner vault-banner--warning q-mt-md vault-text" rounded>
              {{ $t('VaultReviewWarning', {}, 'Verify the address and parameters. Funds are controlled by the contract code, not by Paytaca.') }}
            </q-banner>
            <q-banner v-if="error" class="vault-banner vault-banner--error q-mt-sm vault-text" rounded>{{ error }}</q-banner>
          </q-card-section>
          <q-card-actions class="vault-card-actions">
            <q-btn flat :label="$t('Back', {}, 'Back')" :disable="saving" @click="reviewOpen = false" />
            <q-btn color="primary" :label="$t('CreateVault', {}, 'Create vault')" :loading="saving" @click="saveVault" />
          </q-card-actions>
        </q-card>
      </q-dialog>
    </div>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { useQuasar } from 'quasar'
import { useStore } from 'vuex'
import HeaderNav from 'src/components/header-nav'
import { getDarkModeClass } from 'src/utils/theme-darkmode-utils'
import { formatVaultError, vaultRequest, getActiveWallet, validateVaultRecipient } from 'src/wallet/vaults/api'
import {
  VAULT_CONTRACT_TYPE,
  VAULT_TEMPLATES,
  buildTemplateParams,
  describeVaultParams,
  formatTimeFromNow,
  formatTimestamp,
  getLatestVaultTemplateVersion,
  getVaultTemplate,
  pubkeyToPkh,
  timeDepositRequiresConfirmation,
} from 'src/wallet/vaults/templates'
import { deriveVaultAddress, getVaultArtifactHash } from 'src/wallet/vaults/contract'
import { fetchOracleMessage, priceTargetFromPercentIncrease } from 'src/wallet/vaults/oracle'

const store = useStore()
const router = useRouter()
const $q = useQuasar()
const { t, locale } = useI18n()

const darkMode = computed(() => store.getters['darkmode/getStatus'])
const wallet = ref(null)
const isChipnet = computed(() => Boolean(store.getters['global/isChipnet']))
const localTimeZone = (() => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || ''
  } catch {
    return ''
  }
})()

const creatableTemplates = VAULT_TEMPLATES
const templateOptions = creatableTemplates
  .filter((template) => template.version === getLatestVaultTemplateVersion(template.id))
  .map((template) => ({
    value: `${template.id}@${template.version}`,
    label: `${t(template.nameKey, {}, template.nameFallback)} · v${template.version}`,
  }))

const templateKey = ref(
  creatableTemplates.length
    ? `${creatableTemplates[0].id}@${getLatestVaultTemplateVersion(creatableTemplates[0].id)}`
    : ''
)
const name = ref('')
const values = reactive({})
const saving = ref(false)
const preparing = ref(false)
const error = ref('')
const reviewOpen = ref(false)
const review = ref(null)
const recipientCheck = ref(null)
const oraclePrice = ref(null)
const oracleLoading = ref(false)
const oracleError = ref('')
const ORACLE_TARGET_PERCENTAGES = [5, 10, 15, 20]
let recipientValidation = null
let oracleRequest = 0

const template = computed(() => {
  const [id, version] = String(templateKey.value).split('@')
  return getVaultTemplate(id, version)
})
const fields = computed(() => template.value?.fields || [])
const now = ref(Date.now())
const maturityPreview = computed(() => {
  if (template.value?.id !== 'time-deposit') return null
  const unlockTime = Math.floor(new Date(values.maturityAt).getTime() / 1000)
  if (!Number.isFinite(unlockTime) || unlockTime <= 0) return null
  return {
    date: formatTimestamp(unlockTime, locale.value),
    timeFromNow: formatTimeFromNow(unlockTime, now.value, locale.value),
  }
})
const oraclePriceTime = computed(() => {
  if (!oraclePrice.value) return ''
  const date = new Date(oraclePrice.value.timestamp * 1000)
  if (Number.isNaN(date.getTime())) return ''
  const formatted = new Intl.DateTimeFormat(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(date)
  return localTimeZone ? `${formatted} (${localTimeZone})` : formatted
})

function defaultValues (current) {
  for (const key of Object.keys(values)) delete values[key]
  for (const field of current?.fields || []) {
    if (field.kind === 'datetime-local') {
      const date = new Date(Date.now() + 7 * 86400000)
      values[field.key] = new Date(date.getTime() - date.getTimezoneOffset() * 60000)
        .toISOString()
        .slice(0, 16)
    } else {
      values[field.key] = field.default ?? ''
    }
  }
}

async function loadOraclePrice () {
  const expectedKey = template.value?.oracle?.publicKey
  if (!expectedKey) return
  const request = ++oracleRequest
  oracleLoading.value = true
  oracleError.value = ''
  try {
    const message = await fetchOracleMessage(expectedKey)
    if (request !== oracleRequest) return
    oraclePrice.value = message
  } catch (err) {
    if (request !== oracleRequest) return
    oraclePrice.value = null
    oracleError.value = formatVaultError(err)
  } finally {
    if (request === oracleRequest) oracleLoading.value = false
  }
}

function applyPriceIncrease (percent) {
  if (!oraclePrice.value) return
  try {
    error.value = ''
    const targetCents = priceTargetFromPercentIncrease(oraclePrice.value.price, percent)
    values.priceUsd = targetCents / 100
  } catch (err) {
    error.value = formatVaultError(err)
  }
}

watch(template, (current) => {
  defaultValues(current)
  recipientCheck.value = null
  oracleRequest += 1
  oraclePrice.value = null
  oracleError.value = ''
  oracleLoading.value = false
  if (current?.oracle) loadOraclePrice()
}, { immediate: true })
watch(() => values.recipient, () => {
  recipientCheck.value = null
})

let nowTimer = null
onMounted(async () => {
  nowTimer = setInterval(() => {
    now.value = Date.now()
  }, 30000)
  try {
    wallet.value = await getActiveWallet()
  } catch (err) {
    error.value = formatVaultError(err)
  }
})
onBeforeUnmount(() => {
  if (nowTimer) clearInterval(nowTimer)
})

async function validateRecipient () {
  const address = String(values.recipient || '').trim()
  if (!address) {
    recipientCheck.value = null
    return false
  }
  if (!wallet.value?.walletHash) {
    recipientCheck.value = {
      state: 'invalid',
      message: t('WalletNotReady', {}, 'Wallet is not ready'),
    }
    return false
  }
  if (recipientCheck.value?.state === 'valid' && recipientCheck.value.address === address) {
    return true
  }

  if (recipientValidation?.address === address) return recipientValidation.promise

  recipientCheck.value = {
    state: 'checking',
    message: t('CheckingRecipient', {}, 'Checking recipient...'),
  }
  const promise = (async () => {
    try {
      const result = await validateVaultRecipient(address, isChipnet.value)
      if (String(values.recipient || '').trim() !== address) return false
      if (result.valid) {
        recipientCheck.value = {
          state: 'valid',
          address,
          message: t('RecipientIsPaytaca', {}, 'Subscribed Paytaca address'),
        }
        return true
      }
      const notSubscribed = result.reason === 'not_subscribed' || result.reason === 'not_paytaca'
      recipientCheck.value = {
        state: 'invalid',
        message: notSubscribed
          ? t('RecipientNotPaytaca', {}, 'This address is not subscribed to Paytaca. The recipient cannot claim the vault.')
          : t('RecipientMustBeP2pkh', {}, 'The recipient must be a Paytaca P2PKH address.'),
      }
      return false
    } catch {
      if (String(values.recipient || '').trim() !== address) return false
      recipientCheck.value = {
        state: 'unknown',
        message: t('RecipientCheckUnavailable', {}, 'Could not verify the recipient. The vault service will check it when you continue.'),
      }
      return true
    }
  })()
  recipientValidation = { address, promise }
  try {
    return await promise
  } finally {
    if (recipientValidation?.promise === promise) recipientValidation = null
  }
}

async function createVault () {
  error.value = ''
  if (!template.value) {
    error.value = t('UnsupportedVaultTemplate', {}, 'Unsupported contract template')
    return
  }
  if (!wallet.value?.walletHash) {
    error.value = t('WalletNotReady', {}, 'Wallet is not ready')
    return
  }

  preparing.value = true
  try {
    if (template.value.fields.some((field) => field.key === 'recipient')) {
      const validRecipient = await validateRecipient()
      if (!validRecipient) {
        error.value = recipientCheck.value?.message || t('RecipientNotPaytaca', {}, 'This address is not subscribed to Paytaca. The recipient cannot claim the vault.')
        return
      }
    }
    const publicKey = await wallet.value.getPublicKey('0/0')
    const params = buildTemplateParams(
      template.value.id,
      template.value.version,
      values,
      { pubkey: publicKey, pkh: pubkeyToPkh(publicKey), isChipnet: isChipnet.value }
    )
    const address = deriveVaultAddress(
      template.value.id,
      template.value.version,
      params,
      isChipnet.value
    )
    if (
      template.value.id === 'time-deposit' &&
      timeDepositRequiresConfirmation(params.unlock_time)
    ) {
      const accepted = await confirmLongTimeDeposit(params.unlock_time)
      if (!accepted) return
    }
    review.value = {
      address,
      params,
      template: template.value,
      contractHash: getVaultArtifactHash(template.value.id, template.value.version),
      describedParams: describeVaultParams(
        {
          template_id: template.value.id,
          template_version: template.value.version,
          params,
        },
        isChipnet.value,
        { now: now.value, locale: locale.value }
      ),
      data: {
        address,
        template_id: template.value.id,
        template_version: template.value.version,
        contract_type: VAULT_CONTRACT_TYPE,
        name: String(name.value || '').trim(),
        params,
      },
    }
    reviewOpen.value = true
  } catch (err) {
    error.value = formatVaultError(err)
  } finally {
    preparing.value = false
  }
}

async function confirmLongTimeDeposit (unlockTime) {
  const maturity = formatTimestamp(unlockTime, locale.value)
  const timeFromNow = formatTimeFromNow(unlockTime, now.value, locale.value)
  return new Promise((resolve) => {
    $q.dialog({
      title: t('TimeDepositLongConfirmationTitle', {}, 'Confirm long time lock vault'),
      message: t(
        'TimeDepositLongConfirmation',
        { date: maturity, time: timeFromNow },
        'This time lock vault matures on {date} ({time}), more than one month from now. Your funds cannot be withdrawn before then. Continue?'
      ),
      cancel: true,
      persistent: true,
    })
      .onOk(() => resolve(true))
      .onCancel(() => resolve(false))
  })
}

async function saveVault () {
  if (!review.value) return
  error.value = ''
  saving.value = true
  try {
    const vault = await vaultRequest(wallet.value, 'post', '/vaults/', {
      data: review.value.data,
    })
    if (vault?.address !== review.value.address) {
      throw new Error(t('VaultAddressMismatch', {}, 'The vault service returned a different contract address. Please try again.'))
    }
    reviewOpen.value = false
    await router.replace({ name: 'app-vault', params: { address: review.value.address } })
  } catch (err) {
    error.value = formatVaultError(err)
  } finally {
    saving.value = false
  }
}
</script>
