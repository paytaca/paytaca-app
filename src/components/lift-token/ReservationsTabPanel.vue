<template>
  <div style="display: flex; flex-direction: column; height: 100%; overflow: hidden;">
    <!-- Total Summary -->
    <div
      class="summary-card q-pa-md q-mx-sm q-mb-sm text-center"
      :class="getDarkModeClass(darkMode)"
      style="flex-shrink: 0;"
    >
      <q-btn
        flat
        dense
        round
        size="md"
        :icon="showSummaryDetails ? 'keyboard_arrow_down' : 'chevron_right'"
        class="summary-chevron"
        :color="showSummaryDetails ? getThemeColor() : (darkMode ? 'grey-5' : 'grey-6')"
        @click="showSummaryDetails = !showSummaryDetails"
      />
      <div class="text-caption" :class="darkMode ? 'text-grey-4' : 'text-grey-7'">
        {{ $t('TotalReservedLift', {}, 'Total reserved') }}
      </div>
      <div class="text-h5 text-weight-bold" :style="`color: ${getThemeColor()}`">
        {{ totalReservedLift }}
      </div>

      <q-slide-transition>
        <div v-show="showSummaryDetails">
          <q-separator class="q-mt-sm q-mb-sm" />
          <div class="row justify-between q-mb-xs">
            <span class="text-caption" :class="darkMode ? 'text-grey-4' : 'text-grey-7'">
              {{ $t('AverageTokenPrice', {}, 'Average token price') }}
            </span>
            <span class="text-caption text-weight-medium">
              ${{ summaryAvgPriceUsd }} USD
            </span>
          </div>
          <div v-if="liftCurrentPriceUsd != null" class="row justify-between q-mb-xs">
            <span class="text-caption" :class="darkMode ? 'text-grey-4' : 'text-grey-7'">
              {{ $t('CurrentTokenPrice', {}, 'Current token price') }}
            </span>
            <span class="text-caption text-weight-medium text-right">
              <div>${{ formatTokenUsdPrice(liftCurrentPriceUsd) }} USD</div>
              <div
                v-if="summaryPriceChangeLabel"
                :class="summaryPriceChangePct >= 0 ? 'text-positive' : 'text-negative'"
              >
                {{ summaryPriceChangeLabel }}
              </div>
            </span>
          </div>
          <div v-if="liftCurrentPriceUsd != null" class="row justify-between q-mb-xs">
            <span class="text-caption" :class="darkMode ? 'text-grey-4' : 'text-grey-7'">
              {{ $t('CurrentTotalTokenValue', {}, 'Current total token value') }}
            </span>
            <span class="text-caption text-weight-medium">
              {{ parseFiatCurrency(summaryCurrentValueUsd, 'USD') }}
            </span>
          </div>
          <q-separator class="q-mt-sm q-mb-sm" />
          <div class="row justify-between q-mb-xs">
            <span class="text-caption" :class="darkMode ? 'text-grey-4' : 'text-grey-7'">
              {{ $t('TotalUsdSpent', {}, 'Total USD spent') }}
            </span>
            <span class="text-caption text-weight-medium">
              {{ parseFiatCurrency(summaryTotalUsd, 'USD') }}
            </span>
          </div>
          <div class="row justify-between items-center">
            <span class="text-caption" :class="darkMode ? 'text-grey-4' : 'text-grey-7'">
              {{ $t('TotalBchSpent', {}, 'Total BCH spent') }}
            </span>
            <div class="text-caption text-weight-medium text-right">
              <div>{{ summaryTotalBch }} BCH</div>
              <div class="text-grey-6">≈ {{ parseFiatCurrency(summaryBchUsdValue, 'USD') }}</div>
            </div>
          </div>
        </div>
      </q-slide-transition>
    </div>

    <div class="q-px-sm q-mb-sm" style="flex-shrink: 0;">
      <div class="row justify-between items-center">
        <div class="text-caption text-grey-7" :class="{'text-grey-4': darkMode}">
          <template v-if="selectedFilter !== 'all'">
            <span class="text-weight-medium">{{ $t('FilteredBy') }}: </span>
            <sale-group-chip :saleGroup="selectedFilter" size="sm" />
          </template>
        </div>
        <q-btn
          flat
          dense
          round
          icon="mdi-filter-variant"
          :class="selectedFilter !== 'all' ? 'filter-active' : ''"
          :color="selectedFilter !== 'all' ? getThemeColor() : 'grey-7'"
          @click="showFilterDialog = true"
        >
          <q-badge v-if="selectedFilter !== 'all'" color="red" floating rounded />
        </q-btn>
      </div>
    </div>

    <q-dialog v-model="showFilterDialog" position="bottom">
      <q-card class="pt-card-2 text-bow filter-dialog-card bottom-card" :class="getDarkModeClass(darkMode)">
        <q-card-section class="row justify-between items-center q-pb-sm">
          <div class="text-subtitle1 text-weight-bold">{{ $t('FilterReservations') }}</div>
          <q-btn
            flat
            round
            padding="sm"
            icon="close"
            class="close-button"
            v-close-popup
          />
        </q-card-section>
        <q-card-section class="q-pt-sm">
          <div class="filter-section">
            <div class="section-label text-caption q-mb-sm">{{ $t('FilterByRound') }}</div>
            <div class="filter-chips row q-gutter-sm">
              <sale-group-chip
                :saleGroup="'all'"
                :outline="isChipOutline('all')"
                @click="applyFilter('all')"
              />
              <sale-group-chip
                :saleGroup="SaleGroup.SEED"
                :outline="isChipOutline(SaleGroup.SEED)"
                @click="applyFilter(SaleGroup.SEED)"
              />
              <sale-group-chip
                :saleGroup="SaleGroup.PRIVATE"
                :outline="isChipOutline(SaleGroup.PRIVATE)"
                @click="applyFilter(SaleGroup.PRIVATE)"
              />
            </div>
          </div>
        </q-card-section>
      </q-card>
    </q-dialog>

    <template v-if="finalRsvpList?.length === 0">
      <div class="row full-width flex-center text-center q-mt-lg q-px-md">
        <div class="empty-state-card q-pa-xl" :class="getDarkModeClass(darkMode)">
          <q-icon name="mdi-inbox-outline" size="64px" class="text-grey-5 q-mb-md" />
          <div class="text-h6 q-mb-sm text-bold">{{ $t("EmptyReservations1") }}</div>
        </div>
      </div>
    </template>

    <template v-else>
      <div class="cards-container" style="flex: 1; overflow-y: auto; overflow-x: hidden; -webkit-overflow-scrolling: touch;">
        <div class="row q-gutter-y-md">
          <q-card
            v-for="(rsvp, index) in finalRsvpList"
            :key="index"
            class="reservation-card q-pa-md full-width"
            :class="[getDarkModeClass(darkMode), `theme-${theme}`]"
          >
            <div class="row justify-center q-mb-sm">
              <sale-group-badge
                type="round"
                :saleGroup="rsvp.sale_group"
              />
            </div>

            <div class="row q-mb-sm justify-between items-center">
              <div class="lift-amount text-h6 text-weight-bold">
                {{ parseLiftToken(rsvp.reserved_amount_tkn) }}
              </div>
              <div class="row items-center">
                <span class="usd-amount text-subtitle1 text-weight-medium" :class="rsvp.discount > 0 ? 'discounted' : ''">
                  <span v-if="rsvp.discounted_amount > 0">
                    {{ parseFiatCurrency(rsvp.discounted_amount, "USD") }}
                  </span>
                  <span v-else>
                    {{ parseFiatCurrency(rsvp.reserved_amount_usd, "USD") }}
                  </span>
                </span>
                <template v-if="rsvp.discount > 0">
                  <q-icon name="info" size="18px" class="cursor-pointer text-blue-6">
                    <q-menu
                      touch-position
                      class="discount-menu q-py-sm q-px-md text-bow"
                      :class="getDarkModeClass(darkMode)"
                    >
                      <div class="discount-info">
                        <q-icon name="mdi-tag-outline" size="24px" class="q-mr-sm text-green-6" />
                        <span>
                          {{
                            $t(
                              "DiscountApplied1",
                              {
                                discount: rsvp.discount,
                                currency: parseFiatCurrency(
                                  rsvp.reserved_amount_usd *
                                    (rsvp.discount / 100),
                                  "USD"
                                ),
                              },
                              `A ${rsvp.discount}% discount is applied, saving you ` +
                                `${parseFiatCurrency(
                                  rsvp.reserved_amount_usd *
                                    (rsvp.discount / 100),
                                  "USD"
                                )}.`
                            )
                          }}
                        </span>
                      </div>
                    </q-menu>
                  </q-icon>
                </template>
              </div>
            </div>

            <q-separator class="q-my-sm" />

            <div class="row col-12 justify-between q-gutter-y-sm info-section">
              <div class="col-12 row justify-between">
                <span class="col-6 text-caption q-pr-xs" :class="darkMode ? 'text-grey-4' : ' text-grey-7'">
                  {{ parseBchAddress(rsvp.bch_address) }}
                </span>
                <span class="col-6 text-right text-caption q-pl-xs" :class="darkMode ? 'text-grey-4' : ' text-grey-7'">
                  {{
                    $t(
                      "ApprovedLastDate",
                      { date: parseLocaleDate(rsvp.approved_date) },
                      `Approved last ${parseLocaleDate(rsvp.approved_date)}`
                    )
                  }}
                </span>
              </div>

              <template
                v-if="Object.keys(rsvp.reservation_partial_purchase).length > 0 && !rsvp.is_paid"
              >
                <div class="col-12 partial-payment-info q-pa-sm q-mt-sm" :class="getDarkModeClass(darkMode)">
                  <div class="row justify-between">
                    <span class="col-6 text-caption">
                      {{
                        $t(
                          "PaidForLift",
                          {
                            lift: parseLiftToken(
                              rsvp.reservation_partial_purchase.tkn_paid
                            ),
                          },
                          `Paid for ${parseLiftToken(
                            rsvp.reservation_partial_purchase.tkn_paid
                          )}`
                        )
                      }}
                    </span>
                    <span class="col-6 text-right text-caption text-orange-7">
                      {{
                        $t(
                          "LiftLeftUnpaid",
                          {
                            lift: parseLiftToken(
                              rsvp.reservation_partial_purchase.tkn_unpaid
                            ),
                          },
                          `${parseLiftToken(
                            rsvp.reservation_partial_purchase.tkn_unpaid
                          )} left unpaid`
                        )
                      }}
                    </span>
                  </div>
                </div>
              </template>

              <template v-if="rsvp.is_paid">
                <div class="col-12 paid-badge q-pa-sm q-mt-sm text-center" :class="getDarkModeClass(darkMode)">
                  <q-icon name="mdi-check-circle" size="20px" class="q-mr-xs" />
                  <span class="text-weight-bold">{{ $t('ReservationPaid') }}</span>
                </div>
              </template>
            </div>

            <div class="row col-12 justify-center q-mt-md">
              <q-btn
                unelevated
                rounded
                no-caps
                :label="rsvp.is_paid ? $t('Finalize') : $t('FinalizeAndPay')"
                class="purchase-btn"
                :class="`theme-${theme}`"
                :style="`background: linear-gradient(135deg, ${getThemeColor()} 0%, ${getDarkerThemeColor()} 100%);`"
                @click="handleNavigateToBuy(rsvp)"
              />
            </div>
          </q-card>
        </div>
      </div>
    </template>
  </div>
</template>

<script>
import { markRaw } from "vue";
import { getDarkModeClass } from "src/utils/theme-darkmode-utils";
import { formatWithLocale, parseFiatCurrency } from "src/utils/denomination-utils";
import {
  parseLocaleDate,
  parseLiftToken,
} from "src/utils/engagementhub-utils/shared";
import { SaleGroup } from "src/utils/engagementhub-utils/lift-token";
import { LIFT_TOKEN_CATEGORY } from "src/utils/subscription-utils";
import { fetchTokensList } from "src/wallet/cauldron/tokens";
import { getMnemonic, Wallet } from "src/wallet";

import SaleGroupChip from "src/components/lift-token/SaleGroupChip.vue";
import SaleGroupBadge from "src/components/lift-token/SaleGroupBadge.vue";
import PayReservationDialog from "src/components/lift-token/dialogs/PayReservationDialog.vue";
import ConfirmReservationDialog from "src/components/lift-token/dialogs/ConfirmReservationDialog.vue";

export default {
  name: "ReservationsTabPanel",

  props: {
    reservationsList: { type: Array, default: null },
    liftSwapContractAddress: { type: String, default: null },
  },

  emits: ["on-successful-purchase"],

  components: {
    SaleGroupChip,
    SaleGroupBadge,
  },

  data() {
    return {
      SaleGroup,

      finalRsvpList: [],

      wallet: null,
      selectedFilter: "all",
showFilterDialog: false,
    showSummaryDetails: false,
    liftCurrentPriceUsd: null,
    liftPriceIntervalId: null,
  };
  },

  computed: {
    darkMode() {
      return this.$store.getters["darkmode/getStatus"];
    },
    theme() {
      return this.$store.getters["global/theme"];
    },
    totalReservedLift() {
      const total = (this.reservationsList || []).reduce(
        (sum, rsvp) => sum + Number(rsvp.reserved_amount_tkn || 0),
        0
      );
      return this.parseLiftToken(total);
    },
    summaryTotalTknRaw() {
      return (this.reservationsList || []).reduce(
        (sum, rsvp) => sum + Number(rsvp.reserved_amount_tkn || 0),
        0
      );
    },
    summaryTotalUsd() {
      return (this.reservationsList || []).reduce((sum, rsvp) => {
        const usd = rsvp.discounted_amount > 0
          ? rsvp.discounted_amount
          : rsvp.reserved_amount_usd;
        return sum + Number(usd || 0);
      }, 0);
    },
    summaryTotalSats() {
      return (this.reservationsList || []).reduce(
        (sum, rsvp) => sum + Number(rsvp.reservation_partial_purchase?.sats_paid || 0),
        0
      );
    },
    summaryTotalBch() {
      return (this.summaryTotalSats / 10 ** 8).toFixed(8);
    },
    summaryAvgPriceRaw() {
      const tokens = this.summaryTotalTknRaw / 10 ** 2;
      return tokens ? this.summaryTotalUsd / tokens : 0;
    },
    summaryAvgPriceUsd() {
      return this.formatTokenUsdPrice(this.summaryAvgPriceRaw);
    },
    summaryPriceChangePct() {
      if (!this.summaryAvgPriceRaw || !this.liftCurrentPriceUsd) return null;
      return ((this.liftCurrentPriceUsd - this.summaryAvgPriceRaw) / this.summaryAvgPriceRaw) * 100;
    },
    summaryPriceChangeLabel() {
      if (this.summaryPriceChangePct === null) return null;
      const sign = this.summaryPriceChangePct >= 0 ? '+' : '-';
      return `${sign}${formatWithLocale(Math.abs(this.summaryPriceChangePct), { min: 2, max: 2 })}%`;
    },
    summaryCurrentValueUsd() {
      if (!this.liftCurrentPriceUsd) return null;
      return (this.summaryTotalTknRaw / 10 ** 2) * this.liftCurrentPriceUsd;
    },
    summaryBchUsdValue() {
      const bchPrice = Number(this.$store.getters['market/getAssetPrice']('bch', 'usd')) || 0;
      return (this.summaryTotalSats / 10 ** 8) * bchPrice;
    },
  },

  methods: {
    getDarkModeClass,
    parseFiatCurrency,
    parseLocaleDate,
    parseLiftToken,

    formatTokenUsdPrice(price) {
      return formatWithLocale(price, { min: 2, max: 6 });
    },
    async fetchLiftCurrentPrice() {
      try {
        const tokens = await fetchTokensList({ token_id: LIFT_TOKEN_CATEGORY });
        const liftToken = tokens?.[0];
        this.liftCurrentPriceUsd = liftToken?.price_now_usd || null;
      } catch (error) {
        console.error("Error fetching LIFT price from Cauldron:", error);
        this.liftCurrentPriceUsd = null;
      }
    },
    getThemeColor() {
      const themeColors = {
        'glassmorphic-blue': '#42a5f5',
        'glassmorphic-gold': '#ffa726',
        'glassmorphic-green': '#4caf50',
        'glassmorphic-red': '#f54270'
      }
      return themeColors[this.theme] || themeColors['glassmorphic-blue']
    },
    getDarkerThemeColor() {
      const themeColors = {
        'glassmorphic-blue': '#1e88e5',
        'glassmorphic-gold': '#fb8c00',
        'glassmorphic-green': '#43a047',
        'glassmorphic-red': '#e91e63'
      }
      return themeColors[this.theme] || themeColors['glassmorphic-blue']
    },
    async initWallet() {
      const walletIndex = this.$store.getters["global/getWalletIndex"];
      const mnemonic = await getMnemonic(walletIndex).catch(() => null);
      if (!mnemonic) return;
      const wallet = new Wallet(mnemonic, "BCH");
      this.wallet = markRaw(wallet);
    },
    filterRsvpList(saleGroup) {
      this.selectedFilter = saleGroup;
      if (saleGroup === "all") {
        this.finalRsvpList = this.reservationsList;
      } else {
        this.finalRsvpList = this.reservationsList.filter(
          (a) => a.sale_group === saleGroup
        );
      }
    },
    applyFilter(saleGroup) {
      this.filterRsvpList(saleGroup);
      this.showFilterDialog = false;
    },
    parseBchAddress(address) {
      const addLen = address.length;
      return `${address.substring(0, 17)}...${address.substring(
        addLen - 7,
        addLen
      )}`;
    },
    isChipOutline(saleGroup) {
      if (this.selectedFilter === "all") return false;
      return saleGroup !== this.selectedFilter;
    },
    openPayReservationDialog(rsvp) {
      this.$q
        .dialog({
          component: PayReservationDialog,
          componentProps: {
            rsvp,
            wallet: this.wallet,
            liftSwapContractAddress: this.liftSwapContractAddress,
          },
        })
        .onOk(() => {
          this.$q.notify({
            type: "positive",
            timeout: 3000,
            message: this.$t("SuccessfulPurchaseMessage"),
          });
          this.$emit("on-successful-purchase");
        });
    },
    openConfirmReservationDialog(rsvp) {
      this.$q
        .dialog({
          component: ConfirmReservationDialog,
          componentProps: { rsvp }
        })
        .onOk(() => {
          this.$q.notify({
            type: "positive",
            timeout: 3000,
            message: this.$t("SuccessfulConfirmReservationMessage"),
          });
          this.$emit("on-successful-purchase");
        });
    },
    handleNavigateToBuy(rsvp) {
      if (rsvp.is_paid) {
        this.openConfirmReservationDialog(rsvp)
      } else if (this.liftSwapContractAddress) {
        this.openPayReservationDialog(rsvp)
      } else {
        this.$q.notify({
          message: this.$t('LIFTPurchaseUnavailable'),
          color: 'negative',
          icon: 'error',
          timeout: 4000
        })
      }
    }
  },

  async mounted() {
    this.finalRsvpList = this.reservationsList;

    await this.initWallet();

    this.fetchLiftCurrentPrice();
    this.liftPriceIntervalId = setInterval(this.fetchLiftCurrentPrice, 60 * 1000);
  },

  beforeUnmount() {
    if (this.liftPriceIntervalId) clearInterval(this.liftPriceIntervalId);
  },
};
</script>

<style lang="scss" scoped>
.summary-card {
  position: relative;
  border-radius: 16px;
  background: rgba(255, 255, 255, 0.8);
  backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px);
  border: 1px solid rgba(0, 0, 0, 0.08);
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.08);

  &.dark {
    background: rgba(255, 255, 255, 0.05);
    border: 1px solid rgba(255, 255, 255, 0.1);
    box-shadow: 0 4px 12px rgba(0, 0, 0, 0.3);
  }

  .summary-chevron {
    position: absolute;
    top: 4px;
    right: 4px;

    :deep(.q-icon) {
      font-size: 32px;
    }
  }
}

.filter-active {
  background-color: rgba(0, 0, 0, 0.05);
  
  &.dark {
    background-color: rgba(255, 255, 255, 0.1);
  }
}

.filter-dialog-card {
  border-radius: 20px 20px 0 0;
  background: rgba(255, 255, 255, 0.98);
  backdrop-filter: blur(20px);
  -webkit-backdrop-filter: blur(20px);
  
  &.dark {
    background: rgba(30, 30, 30, 0.98);
  }
}

.filter-section {
  .section-label {
    text-transform: uppercase;
    letter-spacing: 0.5px;
    font-weight: 600;
    color: #616161;
    
    .dark & {
      color: #9e9e9e;
    }
  }
}

.filter-chips {
  flex-wrap: wrap;
}

.empty-state-card {
  border-radius: 16px;
  background: rgba(255, 255, 255, 0.7);
  backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px);
  border: 1px solid rgba(0, 0, 0, 0.08);
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.08);
  max-width: 400px;
  
  &.dark {
    background: rgba(255, 255, 255, 0.05);
    border: 1px solid rgba(255, 255, 255, 0.1);
    box-shadow: 0 4px 12px rgba(0, 0, 0, 0.3);
  }
}

.cards-container {
  padding: 8px 12px 16px 12px;
}

.reservation-card {
  border-radius: 16px;
  background: rgba(255, 255, 255, 0.8);
  backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px);
  border: 1px solid rgba(0, 0, 0, 0.08);
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.08);
  transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
  
  &:hover {
    transform: translateY(-2px);
    box-shadow: 0 4px 16px rgba(0, 0, 0, 0.12);
  }
  
  &.dark {
    background: rgba(255, 255, 255, 0.08);
    border: 1px solid rgba(255, 255, 255, 0.12);
    box-shadow: 0 2px 8px rgba(0, 0, 0, 0.3);
    
    &:hover {
      box-shadow: 0 4px 16px rgba(0, 0, 0, 0.4);
    }
  }
}

.lift-amount {
  color: #1a1a1a;
  font-size: 1.25rem;
  line-height: 1.2;
  
  .dark & {
    color: #ffffff;
  }
}

.usd-amount {
  color: #4a5568;
  
  .dark & {
    color: #cbd5e0;
  }
  
  &.discounted {
    color: #10b981;
    
    .dark & {
      color: #6ee7b7;
    }
  }
}

.discount-menu {
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.95);
  backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px);
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15);
  border: 1px solid rgba(0, 0, 0, 0.08);
  
  &.dark {
    background: rgba(30, 30, 30, 0.95);
    border: 1px solid rgba(255, 255, 255, 0.12);
    box-shadow: 0 4px 12px rgba(0, 0, 0, 0.4);
  }
}

.discount-info {
  display: flex;
  align-items: center;
  max-width: 280px;
  line-height: 1.5;
}

.info-section {
  font-size: 0.875rem;
  line-height: 1.3;
}

.partial-payment-info {
  border-radius: 8px;
  background: rgba(251, 191, 36, 0.1);
  border: 1px solid rgba(251, 191, 36, 0.3);
  
  &.dark {
    background: rgba(251, 191, 36, 0.15);
    border: 1px solid rgba(251, 191, 36, 0.4);
  }
}

.paid-badge {
  border-radius: 8px;
  background: rgba(16, 185, 129, 0.15);
  border: 1px solid rgba(16, 185, 129, 0.3);
  color: #10b981;
  
  &.dark {
    background: rgba(16, 185, 129, 0.2);
    border: 1px solid rgba(16, 185, 129, 0.4);
    color: #6ee7b7;
  }
}

.purchase-btn {
  min-width: 140px;
  padding: 10px 24px;
  font-weight: 600;
  font-size: 15px;
  color: white;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15);
  transition: all 0.3s;
  
  &:hover {
    transform: translateY(-1px);
    box-shadow: 0 6px 20px rgba(0, 0, 0, 0.2);
  }
  
  &:active {
    transform: translateY(0);
  }
}
</style>
