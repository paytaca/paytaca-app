<template>
  <q-dialog
    ref="dialog"
    seamless
    position="top"
    transition-show="fade"
    transition-hide="fade"
  >
    <span
      class="cash-in-methods-backdrop"
      aria-hidden="true"
      @click="hide"
    />
    <q-card
      class="cash-in-methods-dialog br-15 pt-card text-bow"
      :class="getDarkModeClass(darkMode)"
    >
      <div class="row no-wrap items-center q-pl-lg q-pr-sm q-pt-md">
        <div class="col text-bold" :class="getDarkModeClass(darkMode)">
          {{ $t('GetBCH', {}, 'Get BCH') }}
        </div>
        <q-btn flat round dense icon="close" class="close-button q-ml-sm" v-close-popup />
      </div>

      <q-card-section class="q-pt-sm q-px-lg q-pb-md">
        <q-list separator class="cash-in-methods-list">
          <q-item
            v-if="cryptoSwapEnabled"
            class="cash-in-method-option q-py-md"
            clickable
            v-ripple
            @click="select('swap')"
          >
            <q-item-section avatar>
              <div class="icon-container bg-grad">
                <q-icon name="swap_horiz" size="22px" color="white" />
              </div>
            </q-item-section>
            <q-item-section>
              <q-item-label>{{ $t('SwapFromOtherCryptos', {}, 'Swap from other cryptos') }}</q-item-label>
            </q-item-section>
            <q-item-section side>
              <q-icon name="chevron_right" size="sm" :class="darkMode ? 'text-grey-5' : 'text-grey-6'" />
            </q-item-section>
          </q-item>

          <q-item
            class="cash-in-method-option q-py-md"
            clickable
            v-ripple
            @click="select('p2p')"
          >
            <q-item-section avatar>
              <div class="icon-container bg-grad">
                <q-icon name="img:ramp_icon_white.png" size="19px" />
              </div>
            </q-item-section>
            <q-item-section>
              <q-item-label>{{ $t('BuyFromP2PSellers', {}, 'Buy from P2P sellers') }}</q-item-label>
            </q-item-section>
            <q-item-section side>
              <q-icon name="chevron_right" size="sm" :class="darkMode ? 'text-grey-5' : 'text-grey-6'" />
            </q-item-section>
          </q-item>
        </q-list>
      </q-card-section>
    </q-card>
  </q-dialog>
</template>

<script>
import { getDarkModeClass } from 'src/utils/theme-darkmode-utils'

export default {
  name: 'CashInMethodsDialog',
  props: {
    cryptoSwapEnabled: {
      type: Boolean,
      default: true
    }
  },
  emits: ['select'],
  computed: {
    darkMode () {
      return this.$store.getters['darkmode/getStatus']
    }
  },
  methods: {
    getDarkModeClass,
    show () {
      this.$refs.dialog.show()
    },
    hide () {
      this.$refs.dialog.hide()
    },
    select (method) {
      this.hide()
      this.$emit('select', method)
    }
  }
}
</script>

<style lang="scss" scoped>
.cash-in-methods-backdrop {
  display: block;
  position: fixed;
  inset: 0;
  z-index: 0;
  width: 100vw;
  height: 100%;
  border-radius: 0;
  pointer-events: all;
  background: rgba(0, 0, 0, 0.4);
  backdrop-filter: blur(6px);
  -webkit-backdrop-filter: blur(6px);
}

body.q-ios-padding .q-dialog__inner--top > .cash-in-methods-dialog,
body.q-safe-area-padding .q-dialog__inner--top > .cash-in-methods-dialog {
  padding-top: 0 !important;
}

.cash-in-methods-dialog {
  position: relative;
  z-index: 1;
  width: 100%;
  max-width: 400px;
  margin-left: auto;
  margin-right: auto;
  margin-top: calc(max(env(safe-area-inset-top, 0px), var(--q-safe-area-top, 0px), var(--safe-area-inset-top, 0px), var(--pt-android-statusbar, 0px)) + 48px);
  margin-bottom: 24px;

  @media (max-width: 600px) {
    margin-left: 16px;
    margin-right: 16px;
  }
}

.cash-in-methods-list {
  border-radius: 12px;
}

.cash-in-method-option {
  border-radius: 12px;
  margin-bottom: 4px;

  .icon-container {
    width: 40px;
    height: 40px;
    border-radius: 50%;
    display: flex;
    align-items: center;
    justify-content: center;
  }

  .q-item__label {
    font-size: 15px;
    font-weight: 500;
  }
}
</style>
