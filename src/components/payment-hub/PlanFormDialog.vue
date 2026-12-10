<template>
  <q-dialog ref="dialogRef" @hide="onDialogHide" persistent>
    <q-card class="br-15 pt-card-2 text-bow plan-form-card" :class="getDarkModeClass(darkMode)" style="width: 400px; max-width: min(90vw, 100%);">
      <q-form ref="formRef" @submit="onOKClick" @validation-error="onFormError">
        <q-card-section>
          <div class="text-h6">{{ $t('CreatePlan', 'Create Plan') }}</div>
        </q-card-section>

        <q-tabs v-model="currentTab">
          <q-tab no-caps :label="$t('Details')" name="main"/>
          <q-tab no-caps :label="$t('Form')" name="json-form-builder"/>
        </q-tabs>

        <q-tab-panels v-model="currentTab" animated keep-alive style="background:none;">
          <q-tab-panel name="main" class="q-gutter-y-md">
            <q-input
              v-model="form.name"
              :label="($t('PlanName', 'Plan Name')) + ' *'"
              outlined
              dense
              autofocus
              lazy-rules
              :rules="[val => !!val || $t('Required')]"
              hide-bottom-space
            />
            
            <q-input
              v-model="form.description"
              :label="$t('DescriptionOptional', 'Description (Optional)')"
              outlined
              dense
              type="textarea"
              rows="3"
              hide-bottom-space
            />
    
            <div class="row q-col-gutter-sm">
              <div class="col">
                <q-input
                  v-model.number="form.amount"
                  :label="($t('Amount')) + ' *'"
                  outlined
                  dense
                  type="number"
                  inputmode="decimal"
                  step="any"
                  min="0.00000001"
                  lazy-rules
                  :rules="[
                    val => !!val || $t('Required'),
                    val => val > 0 || $t('AmountMustBePositive', 'Amount must be positive'),
                  ]"
                  hide-bottom-space
                />
              </div>
              <div class="col-4">
                <q-select
                  v-model="form.currency"
                  :options="currencyOptions"
                  :label="$t('Currency')"
                  outlined
                  dense
                  emit-value
                  map-options
                  hide-bottom-space
                />
              </div>
            </div>
    
            <div class="row q-col-gutter-sm">
              <div class="col">
                <q-input
                  v-model.number="form.period_value"
                  :label="($t('IntervalValue', 'Interval Value')) + ' *'"
                  outlined
                  dense
                  type="number"
                  inputmode="decimal"
                  step="1"
                  min="1"
                  lazy-rules
                  :rules="[
                    val => !!val || $t('Required'),
                    val => Number.isInteger(val) && val > 0 || $t('MustBePositiveInteger', 'Must be a positive integer'),
                  ]"
                  hide-bottom-space
                />
              </div>
              <div class="col-5">
                <q-select
                  v-model="form.period_type"
                  :options="periodTypeOptions"
                  :label="($t('IntervalUnit', 'Unit')) + ' *'"
                  outlined
                  dense
                  emit-value
                  map-options
                  hide-bottom-space
                />
              </div>
            </div>
            <div class="row q-col-gutter-sm">
              <div class="col">
                <q-input
                  v-model.number="form.min_period"
                  :label="$t('MinInterval') + '(' + (form.period_type === 'days' ? $t('Days') : $t('Blocks')) + ')'"
                  outlined
                  dense
                  type="number"
                  inputmode="decimal"
                  step="1"
                  min="0"
                  lazy-rules
                  :rules="[val => val >= 0 || $t('MustBeNonNegative', 'Must be non-negative')]"
                  hide-bottom-space
                />
              </div>
              <div class="col">
                <q-input
                  v-model.number="form.max_period"
                  :label="$t('MaxInterval') + ' (' + (form.period_type === 'days' ? $t('Days') : $t('Blocks')) + ')'"
                  outlined
                  dense
                  type="number"
                  inputmode="decimal"
                  step="1"
                  min="0"
                  lazy-rules
                  :rules="[val => val >= 0 || $t('MustBeNonNegative', 'Must be non-negative')]"
                  hide-bottom-space
                />
              </div>
            </div>
    
            <div class="row q-col-gutter-sm">
              <div class="col">
                <q-input
                  v-model.number="form.max_reclaim"
                  :label="$t('MaxReclaim', 'Max Reclaims')"
                  outlined
                  dense
                  type="number"
                  inputmode="decimal"
                  step="1"
                  min="0"
                  lazy-rules
                  :rules="[val => val >= 0 || $t('MustBeNonNegative', 'Must be non-negative')]"
                  hide-bottom-space
                  :hint="$t('MaxReclaimHintMsg', 'Set to 0 for unlimited')"
                />
              </div>
            </div>

            <q-card-actions align="right">
              <q-btn flat no-caps :label="$t('Cancel')" color="grey" @click="onCancelClick" />
              <q-btn unelevated rounded no-caps :label="$t('Create')" color="pt-primary1" type="submit" />
            </q-card-actions>
          </q-tab-panel>
          <q-tab-panel name="json-form-builder" style="max-height:80vh;overflow:auto;">
            <JSONFormBuilderDialog
              ref="jsonFormBuilderRef"
              v-model:unserialized-schema-data="form.unserialized_schema_data"
            />
          </q-tab-panel>
        </q-tab-panels>
      </q-form>
    </q-card>
  </q-dialog>
</template>

<script setup>
import { useI18n } from 'vue-i18n'
import { ref, computed, reactive, watch } from 'vue'
import { useDialogPluginComponent } from 'quasar'
import { useStore } from 'vuex'
import { getDarkModeClass } from 'src/utils/theme-darkmode-utils'
import JSONFormBuilderDialog from '../jsonforms/JSONFormBuilderDialog.vue'

defineEmits([
  ...useDialogPluginComponent.emits
])
const props = defineProps({
  supportedTokens: Array,
})
const { t: $t } = useI18n();
const { dialogRef, onDialogHide, onDialogOK, onDialogCancel } = useDialogPluginComponent()
const $store = useStore()
const darkMode = computed(() => $store.getters['darkmode/getStatus'])
const formRef = ref(null)
const jsonFormBuilderRef = ref(null);

const currentTab = ref('main');

const periodTypeOptions = [
  { label: $t('Days'), value: 'days' },
  { label: $t('Blocks'), value: 'blocks' }
]

const currencyOptions = computed(() => {
  const options = [
    { label: 'BCH', value: 'BCH' },
    { label: 'USD', value: 'USD' },
    { label: 'PHP', value: 'PHP' },
    { label: 'EUR', value: 'EUR' }
  ]

  if (props.supportedTokens?.length) {
    options.push(
      { label: `---- ${$t('CashTokens')} ----`, value: null, disable: true },
      ...props.supportedTokens?.map(token => {
        return { label: token.symbol, value: token.symbol }
      })
    )
  }

  return options
})

const form = reactive({
  name: '',
  description: '',
  amount: 0,
  currency: 'PHP',
  period_value: 30,
  period_type: 'days',
  min_period: 30,
  max_period: 30,
  max_reclaim: 0,
  unserialized_schema_data: null,
})

watch([() => form.period_value, () => form.period_type], ([newVal, newType]) => {
  if (newVal === null || newVal === undefined || newVal === '') return
  form.min_period = newVal
  form.max_period = newVal
})

async function onOKClick() {
  const isValid = await formRef.value.validate()
  if (!isValid) return

  const payload = {
    name: form.name,
    description: form.description,
    amount: form.amount,
    currency: form.currency,
    min_period: form.period_type === 'days' ? form.min_period * 144 : form.min_period,
    max_period: form.period_type === 'days' ? form.max_period * 144 : form.max_period,
    max_reclaim: form.max_reclaim,
    subscription_form_data: form.unserialized_schema_data
      ? { unserialized_schema_data: form.unserialized_schema_data }
      : undefined,
  }

  if (form.period_type === 'days') {
    payload.period_days = form.period_value
  } else {
    payload.period_blocks = form.period_value
  }

  // onDialogHide();
  onDialogOK(payload)
}

function onCancelClick() {
  onDialogCancel()
}

function onFormError(ref) {
  if (ref?.$el && jsonFormBuilderRef.value?.$el === ref?.$el) {
    currentTab.value = 'json-form-builder';
  } else {
    currentTab.value = 'main';
  }
}

// Need to expose to be accessible to ref
defineExpose({
  dialogRef,
  formRef,
  jsonFormBuilderRef,
})
</script>
