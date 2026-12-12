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
                    <q-chip dense square size="sm" color="blue-1" text-color="blue-9">
                      v{{ template.version }}
                    </q-chip>
                  </div>
                  <div class="vault-text q-mt-xs">
                    {{ $t(template.descriptionKey, {}, template.descriptionFallback) }}
                  </div>
                </div>

                <q-input
                  v-model="name"
                  :label="$t('NameOptional', {}, 'Name (optional)')"
                  outlined
                  maxlength="100"
                />

                <template v-for="field in fields" :key="field.key">
                  <q-input
                    v-if="field.kind === 'datetime-local'"
                    v-model="values[field.key]"
                    type="datetime-local"
                    :label="$t(field.labelKey, {}, field.labelKey)"
                    :hint="$t('LocalTimezone', {}, 'Local timezone') + (localTimeZone ? ': ' + localTimeZone : '')"
                    outlined
                    :rules="[value => !!value || $t('Required', {}, 'Required')]"
                  />
                  <q-input
                    v-else-if="['number', 'fiat', 'bch'].includes(field.kind)"
                    v-model.number="values[field.key]"
                    type="number"
                    step="any"
                    :label="$t(field.labelKey, {}, field.labelKey)"
                    :suffix="field.key === 'priceUsd' ? 'USD' : field.key === 'pledgeBch' ? 'BCH' : ''"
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
                    v-if="field.key === 'recipient'"
                    class="vault-subtext q-mt-xs vault-recipient-status"
                  >
                    <div
                      v-if="recipientCheck"
                      :class="recipientCheck.state === 'valid'
                        ? 'text-positive'
                        : recipientCheck.state === 'checking' ? 'text-grey' : 'text-negative'"
                    >
                      {{ recipientCheck.message }}
                    </div>
                  </div>
                </template>

                <q-banner v-if="error" class="bg-red-1 text-red-9" rounded>{{ error }}</q-banner>

                <div class="vault-actions justify-end">
                  <q-btn flat :label="$t('Cancel', {}, 'Cancel')" :to="{ name: 'app-vaults' }" />
                  <q-btn type="submit" color="blue-6" :label="$t('ReviewVault', {}, 'Review vault')" :loading="preparing" />
                </div>
              </q-form>
          </q-card-section>
        </q-card>
      </div>

      <q-dialog v-model="reviewOpen" persistent>
        <q-card class="vault-dialog-card">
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
            <q-banner class="bg-orange-1 text-orange-9 q-mt-md vault-text" rounded>
              {{ $t('VaultReviewWarning', {}, 'Verify the address and parameters. Funds are controlled by the contract code, not by Paytaca.') }}
            </q-banner>
            <q-banner v-if="error" class="bg-red-1 text-red-9 q-mt-sm vault-text" rounded>{{ error }}</q-banner>
          </q-card-section>
          <q-card-actions class="vault-card-actions">
            <q-btn flat :label="$t('Back', {}, 'Back')" :disable="saving" @click="reviewOpen = false" />
            <q-btn color="blue-6" :label="$t('CreateVault', {}, 'Create vault')" :loading="saving" @click="saveVault" />
          </q-card-actions>
        </q-card>
      </q-dialog>
    </div>
  </div>
</template>

<script setup>
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { useStore } from 'vuex'
import HeaderNav from 'src/components/header-nav'
import { getDarkModeClass } from 'src/utils/theme-darkmode-utils'
import { formatVaultError, vaultRequest, getActiveWallet, validateVaultRecipient } from 'src/wallet/vaults/api'
import {
  VAULT_CONTRACT_TYPE,
  VAULT_TEMPLATES,
  buildTemplateParams,
  describeVaultParams,
  getLatestVaultTemplateVersion,
  getVaultTemplate,
  pubkeyToPkh,
} from 'src/wallet/vaults/templates'
import { deriveVaultAddress, getVaultArtifactHash } from 'src/wallet/vaults/contract'

const store = useStore()
const router = useRouter()
const { t } = useI18n()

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

const templateOptions = VAULT_TEMPLATES.map((template) => ({
  value: `${template.id}@${template.version}`,
  label: `${t(template.nameKey, {}, template.nameFallback)} · v${template.version}`,
}))

const templateKey = ref(
  VAULT_TEMPLATES.length
    ? `${VAULT_TEMPLATES[0].id}@${getLatestVaultTemplateVersion(VAULT_TEMPLATES[0].id)}`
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
let recipientValidation = null

const template = computed(() => {
  const [id, version] = String(templateKey.value).split('@')
  return getVaultTemplate(id, version)
})
const fields = computed(() => template.value?.fields || [])

function defaultValues (current) {
  for (const key of Object.keys(values)) delete values[key]
  for (const field of current?.fields || []) {
    if (field.kind === 'datetime-local') {
      const date = new Date(Date.now() + 7 * 86400000)
      values[field.key] = new Date(date.getTime() - date.getTimezoneOffset() * 60000)
        .toISOString()
        .slice(0, 16)
    } else {
      values[field.key] = ''
    }
  }
}

watch(template, (current) => {
  defaultValues(current)
  recipientCheck.value = null
}, { immediate: true })
watch(() => values.recipient, () => {
  recipientCheck.value = null
})

onMounted(async () => {
  try {
    wallet.value = await getActiveWallet()
  } catch (err) {
    error.value = formatVaultError(err)
  }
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
    } catch (err) {
      if (String(values.recipient || '').trim() !== address) return false
      recipientCheck.value = {
        state: 'invalid',
        message: formatVaultError(err),
      }
      return false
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
        isChipnet.value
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

async function saveVault () {
  if (!review.value) return
  error.value = ''
  saving.value = true
  try {
    const vault = await vaultRequest(wallet.value, 'post', '/vaults/', {
      data: review.value.data,
    })
    reviewOpen.value = false
    await router.replace({ name: 'app-vault', params: { address: vault.address } })
  } catch (err) {
    error.value = formatVaultError(err)
  } finally {
    saving.value = false
  }
}
</script>
