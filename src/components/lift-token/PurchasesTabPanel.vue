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
        {{ $t('TotalPurchasedLift', {}, 'Total purchased') }}
      </div>
      <div class="text-h5 text-weight-bold" :style="`color: ${getThemeColor()}`">
        {{ totalPurchasedLift }}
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
          <div class="text-subtitle1 text-weight-bold">{{ $t('FilterPurchases') }}</div>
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
          <div class="filter-section q-mb-md">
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
          
          <div class="filter-section">
            <div class="section-label text-caption q-mb-sm">{{ $t('FilterByStatus') }}</div>
            <div class="filter-chips row q-gutter-sm">
              <sale-group-chip
                :saleGroup="'lock'"
                :outline="isChipOutline('lock')"
                @click="applyFilter('lock')"
              />
              <sale-group-chip
                :saleGroup="'vest'"
                :outline="isChipOutline('vest')"
                @click="applyFilter('vest')"
              />
              <sale-group-chip
                :saleGroup="'comp'"
                :outline="isChipOutline('comp')"
                @click="applyFilter('comp')"
              />
            </div>
          </div>
        </q-card-section>
      </q-card>
    </q-dialog>

    <template v-if="finalPurchasesList?.length === 0">
      <div class="row full-width flex-center text-center q-mt-lg q-px-md">
        <div class="empty-state-card q-pa-xl" :class="getDarkModeClass(darkMode)">
          <q-icon name="mdi-inbox-outline" size="64px" class="text-grey-5 q-mb-md" />
          <div class="text-h6 text-bold">{{ $t("EmptyPurchases") }}</div>
        </div>
      </div>
    </template>

    <template v-else>
      <div class="cards-container" style="flex: 1; overflow-y: auto; overflow-x: hidden; -webkit-overflow-scrolling: touch;">
        <div class="row q-gutter-y-md">
          <q-card
            v-ripple
            v-for="(purchase, index) in finalPurchasesList"
            :key="index"
            class="purchase-card q-pa-md full-width cursor-pointer"
            :class="[getDarkModeClass(darkMode), `theme-${theme}`]"
            @click="openPurchaseInfoDialog(purchase)"
          >
            <div class="row col-12 justify-between q-mb-sm items-start">
              <div class="row col-7 justify-start">
                <sale-group-badge
                  type="status"
                  :purchase="purchase"
                />
              </div>
              <div class="row col-5 justify-end">
                <sale-group-badge
                  type="round"
                  :saleGroup="purchase.purchase_more_details.sale_group"
                />
              </div>
            </div>

            <div class="row col-12 flex-center q-mb-xs">
              <div class="lift-amount text-h6 text-weight-bold">
                {{ parseLiftToken(purchase.purchase_partial_details.tkn_paid) }}
              </div>
            </div>

            <template v-if="getPurchaseDiscount(purchase) > 0">
              <div class="row col-12 justify-center q-mb-xs items-baseline">
                <span class="price-per-token text-caption">
                  @ ${{ getDiscountedPricePerToken(purchase) }}/LIFT
                </span>
                <span class="original-price text-caption text-strike q-ml-xs" :class="darkMode ? 'text-grey-6' : 'text-grey-5'">
                  @ ${{ getBasePricePerToken(purchase) }}/LIFT
                </span>
              </div>
            </template>
            <div v-else class="row col-12 justify-center q-mb-xs">
              <span class="price-per-token text-caption" :class="darkMode ? 'text-grey-4' : 'text-grey-7'">
                @ ${{ getPricePerToken(purchase) }}/LIFT
              </span>
            </div>

            <div v-if="getPurchaseDiscount(purchase) > 0" class="discount-banner q-mb-sm q-pa-xs text-center">
              <q-icon name="mdi-sale" size="xs" class="q-mr-xs" />
                <span class="text-caption text-weight-bold">
                  {{ formatWithLocale(getPurchaseDiscount(purchase), { max: 2 }) }}% {{ $t("DiscountApplied") }}
                </span>
            </div>

            <div class="row col-12 justify-between q-mb-sm items-start">
              <div>
                <span class="usd-amount text-subtitle1 text-weight-medium">
                  {{ parseFiatCurrency(getDiscountedPriceUsd(purchase), "USD") }}
                </span>
                <span v-if="getPurchaseDiscount(purchase) > 0" class="original-price text-caption text-strike q-ml-xs" :class="darkMode ? 'text-grey-6' : 'text-grey-5'">
                  {{ parseFiatCurrency(getOriginalPriceUsd(purchase), "USD") }}
                </span>
              </div>
              <span class="bch-amount text-subtitle1 text-weight-medium">
                <template v-if="purchase.purchase_more_details.payment_method === 'bch'">
                  {{ getBchAmountParts(purchase).main }}<span class="trailing-zeroes">{{ getBchAmountParts(purchase).trailing }}</span> {{ denomination }}
                </template>
                <template v-else>
                  {{ $t(
                    'PaidUsingMethod',
                    { method: purchase.purchase_more_details.payment_method?.toUpperCase() || 'FIAT' },
                    `Paid using ${purchase.purchase_more_details.payment_method?.toUpperCase() || 'FIAT'}`
                  ) }}
                </template>
              </span>
            </div>

            <q-separator class="q-my-sm" />

            <div class="row col-12 justify-between info-section">
              <template
                v-if="
                  purchase.purchase_more_details.sale_group === SaleGroup.PUBLIC
                "
              >
                <span class="col-12 text-center text-caption" :class="darkMode ? 'text-grey-4' : ' text-grey-7'">
                  {{
                    $t(
                      "PurchasedOnDate",
                      { date: parseLocaleDate(purchase.purchased_date) },
                      `Purchased on ${parseLocaleDate(purchase.purchased_date)}`
                    )
                  }}
                </span>
              </template>

              <template v-else-if="new Date() > new Date(purchase.lockup_date)">
                <template v-if="purchase.is_done_vesting">
                  <div class="col-12 vesting-complete q-pa-sm text-center" :class="getDarkModeClass(darkMode)">
                    <q-icon name="mdi-check-circle" size="18px" class="q-mr-xs" />
                    <span class="text-weight-bold text-caption">{{ $t("VestingPeriodOver") }}</span>
                  </div>
                </template>

                <template v-else>
                  <span class="col-6 text-caption" :class="darkMode ? 'text-grey-4' : 'text-grey-7'">
                    <template v-if="purchase.purchase_vesting_details.every(detail => !detail.vested_date)">
                      {{ $t("LockupPeriodOver") }}
                    </template>
                    <template v-else>
                      {{
                        $t(
                          "LastVestingDate",
                          {
                            date: parseLocaleDate(
                              purchase.purchase_vesting_details[0].vested_date
                            ),
                          },
                          `Last vesting period was ${parseLocaleDate(
                            purchase.purchase_vesting_details[0].vested_date
                          )}`
                        )
                      }}
                    </template>
                  </span>
                  <span class="col-6 text-right text-caption" :class="darkMode ? 'text-grey-4' : 'text-grey-7'">
                    {{
                      $t(
                        "NextVestingDate",
                        {
                          date: parseNextVestingDate(
                            purchase.purchase_vesting_details, purchase.lockup_date
                          ),
                        },
                        `Next vesting period is ${parseNextVestingDate(
                          purchase.purchase_vesting_details, purchase.lockup_date
                        )}`
                      )
                    }}
                  </span>
                </template>
              </template>

              <template v-else>
                <span class="col-6 text-caption " :class="darkMode ? 'text-grey-4' : 'text-grey-7'">
                  {{
                    $t(
                      "PurchasedOnDate",
                      { date: parseLocaleDate(purchase.purchased_date) },
                      `Purchased on ${parseLocaleDate(purchase.purchased_date)}`
                    )
                  }}
                </span>
                <span class="col-6 text-right text-caption text-orange-7">
                  {{
                    $t(
                      "LockedUntilDate",
                      { date: parseLocaleDate(purchase.lockup_date) },
                      `Locked until ${parseLocaleDate(purchase.lockup_date)}`
                    )
                  }}
                </span>
              </template>
            </div>
          </q-card>
        </div>
      </div>
    </template>
  </div>
</template>

<script>
import { getDarkModeClass } from "src/utils/theme-darkmode-utils";
import {
  parseLiftToken,
  parseLocaleDate,
} from "src/utils/engagementhub-utils/shared";
import {
  parseFiatCurrency,
  formatWithLocale,
} from "src/utils/denomination-utils";

import { SaleGroup, SaleGroupPrice, getDiscountedPriceUsd, getOriginalPriceUsd } from "src/utils/engagementhub-utils/lift-token";
import { LIFT_TOKEN_CATEGORY } from "src/utils/subscription-utils";
import { fetchTokensList } from "src/wallet/cauldron/tokens";
import SaleGroupChip from "src/components/lift-token/SaleGroupChip.vue";
import SaleGroupBadge from "src/components/lift-token/SaleGroupBadge.vue";
import PurchaseInfoDialog from "./dialogs/PurchaseInfoDialog.vue";

export default {
  name: "PurchasesTabPanel",

  props: {
    purchasesList: { type: Array, default: null },
    liftSwapContractAddress: { type: String, default: null },
  },

  components: {
    SaleGroupChip,
    SaleGroupBadge,
  },

  data() {
    return {
      SaleGroup,
      SaleGroupPrice,

      finalPurchasesList: [],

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
    denomination() {
      return this.$store.getters['global/denomination']
    },
    totalPurchasedLift() {
      const total = (this.purchasesList || []).reduce(
        (sum, purchase) => sum + Number(purchase.purchase_partial_details?.tkn_paid || 0),
        0
      );
      return this.parseLiftToken(total);
    },
    summaryTotalTknRaw() {
      return (this.purchasesList || []).reduce(
        (sum, purchase) => sum + Number(purchase.purchase_partial_details?.tkn_paid || 0),
        0
      );
    },
    summaryTotalUsd() {
      return (this.purchasesList || []).reduce(
        (sum, purchase) => sum + Number(purchase.purchase_partial_details?.usd_paid || 0),
        0
      );
    },
    summaryTotalSats() {
      return (this.purchasesList || []).reduce(
        (sum, purchase) => sum + Number(purchase.purchase_partial_details?.sats_paid || purchase.purchased_amount_sats || 0),
        0
      );
    },
    summaryTotalBch() {
      return (this.summaryTotalSats / 10 ** 8).toFixed(8);
    },
    summaryAvgPriceRaw() {
      return this.summaryTotalTknRaw
        ? (this.summaryTotalUsd * 100) / this.summaryTotalTknRaw
        : 0;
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
    }
  },

  methods: {
    getDarkModeClass,
    parseLiftToken,
    parseFiatCurrency,
    formatWithLocale,
    parseLocaleDate,

    getPurchaseDiscount(purchase) {
      return parseFloat(purchase.purchase_more_details?.discount || 0)
    },
    getDiscountedPriceUsd(purchase) {
      return getDiscountedPriceUsd(purchase)
    },
    getOriginalPriceUsd(purchase) {
      return getOriginalPriceUsd(purchase)
    },
    getPricePerToken(purchase) {
      const tknPaid = purchase.purchase_partial_details?.tkn_paid || 0
      const usdPaid = purchase.purchase_partial_details?.usd_paid || 0
      if (tknPaid === 0) return '0'
      const ppt = (usdPaid * 100) / tknPaid
      return this.formatWithLocale(ppt, { min: 2, max: 6 })
    },
    getBasePricePerToken(purchase) {
      const saleGroup = purchase.purchase_more_details?.sale_group
      return this.formatWithLocale(SaleGroupPrice[saleGroup] || 0, { min: 2, max: 6 })
    },
    getBchAmountParts (purchase) {
      const sats = purchase.purchase_partial_details?.sats_paid || purchase.purchased_amount_sats || 0
      const bch = sats / 10 ** 8
      const formatted = bch.toFixed(8)
      const decimals = formatted.split('.')[1] || ''
      let lastNonZero = -1
      for (let i = 0; i < decimals.length; i++) {
        if (decimals[i] !== '0') lastNonZero = i
      }
      if (lastNonZero === -1) return { main: formatted.split('.')[0] + '.', trailing: decimals }
      const cutIndex = formatted.indexOf('.') + lastNonZero + 2
      return {
        main: formatted.slice(0, cutIndex),
        trailing: formatted.slice(cutIndex)
      }
    },
    getDiscountedPricePerToken(purchase) {
      const tknPaid = purchase.purchase_partial_details?.tkn_paid || 0
      const usdPaid = this.getDiscountedPriceUsd(purchase)
      if (tknPaid === 0) return '0'
      const ppt = (usdPaid * 100) / tknPaid
      return this.formatWithLocale(ppt, { min: 2, max: 6 })
    },

    filterPurchasesList(saleGroup) {
      this.selectedFilter = saleGroup;
      if (saleGroup === "all") {
        this.finalPurchasesList = this.purchasesList;
      } else if (saleGroup === "lock") {
        this.finalPurchasesList = this.purchasesList.filter(
          (a) => a.purchase_vesting_details.every(detail => !detail.tx_id) &&
          !a.is_done_vesting
        );
      } else if (saleGroup === "vest") {
        this.finalPurchasesList = this.purchasesList.filter(
          (a) =>
            a.purchase_vesting_details.some(detail => detail.tx_id)
            && !a.is_done_vesting
        );
      } else if (saleGroup === "comp") {
        this.finalPurchasesList = this.purchasesList.filter(
          (a) => a.is_done_vesting
        );
      } else {
        this.finalPurchasesList = this.purchasesList.filter(
          (a) => a.purchase_more_details.sale_group === saleGroup
        );
      }
    },
    isChipOutline(saleGroup) {
      if (this.selectedFilter === "all") return false;
      return saleGroup !== this.selectedFilter;
    },
    applyFilter(saleGroup) {
      this.filterPurchasesList(saleGroup);
      this.showFilterDialog = false;
    },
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
      return themeColors[this.theme] || '#42a5f5'
    },
    parseNextVestingDate(txDetails, lockupDate) {
      let vestingDate = ''
      const txDetail = txDetails.find(d => d.vested_date)
      if (txDetail) vestingDate = new Date(txDetail.vested_date)
      else vestingDate = new Date(lockupDate)

      const nextDate = vestingDate.setMonth(vestingDate.getMonth() + 3);
      return parseLocaleDate(nextDate);
    },
    openPurchaseInfoDialog(purchase) {
      this.$q.dialog({
        component: PurchaseInfoDialog,
        componentProps: { purchase },
      });
    },
  },

  mounted() {
    this.finalPurchasesList = this.purchasesList;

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

.purchase-card {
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
  
  &:active {
    transform: translateY(-1px);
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

.price-per-token {
  font-size: 0.8rem;
}

.discount-banner {
  background: linear-gradient(90deg, rgba(76, 175, 80, 0.2), rgba(76, 175, 80, 0.1));
  border-radius: 8px;
}

.original-price {
  text-decoration: line-through;
}

.usd-amount {
  color: #4a5568;
  
  .dark & {
    color: #cbd5e0;
  }
}

.bch-amount {
  color: #10b981;
  
  .dark & {
    color: #6ee7b7;
  }
}

.trailing-zeroes {
  opacity: 0.4;
  font-weight: 400;
}

.info-section {
  font-size: 0.875rem;
  line-height: 1.3;
}

.vesting-complete {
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
</style>
