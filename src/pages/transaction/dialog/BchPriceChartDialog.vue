<template>
  <q-dialog
    ref="dialog"
    seamless
    class="bch-price-chart-shell"
    :maximized="fullscreen || landscape"
    transition-show="fade"
    transition-hide="fade"
    @hide="onDialogHide"
  >
    <span class="bch-price-chart-backdrop" aria-hidden="true" />
    <q-card
      ref="chartCard"
      class="bch-price-chart-dialog br-15 pt-card text-bow"
      :class="[
        getDarkModeClass(darkMode),
        {
          'bch-price-chart-dialog--landscape': landscape,
          'bch-price-chart-dialog--rotated': rotateCard,
          'bch-price-chart-dialog--expanded': fullscreen || landscape
        }
      ]"
      :style="(fullscreen || landscape) ? '' : 'width: 430px; max-width: 92vw;'"
    >
      <q-card-section class="dialog-header row items-center no-wrap q-pb-none">
        <img
          :src="'bch-logo.png'"
          height="32"
          class="q-mr-sm asset-icon"
          alt="Bitcoin Cash"
          @contextmenu.prevent
          @selectstart.prevent
        >
        <template v-if="landscape">
          <div class="landscape-summary row items-center no-wrap">
            <span class="text-weight-bold q-mr-sm">BCH</span>
            <span class="landscape-price text-weight-bold">
              {{ hasData ? parseFiatCurrency(currentPrice, currencySymbol) : '—' }}
            </span>
            <q-chip
              v-if="hasData"
              :color="priceIncreased ? 'green-1' : 'red-1'"
              :text-color="priceIncreased ? 'green-8' : 'red-8'"
              size="md"
              class="text-weight-bold chart-change-chip q-ml-sm"
            >
              <q-icon
                size="16px"
                :name="priceIncreased ? 'mdi-trending-up' : 'mdi-trending-down'"
                class="q-mr-xs"
              />
              {{ priceIncreased ? '+' : '' }}{{ changePercent }}%
            </q-chip>
          </div>
          <q-space />
          <q-btn-toggle
            :model-value="selectedRange"
            :options="rangeOptions"
            class="range-toggle range-toggle--landscape q-mr-sm"
            no-caps
            unelevated
            toggle-color="primary"
            @update:model-value="changeRange"
          />
        </template>
        <div v-else class="col">
          <div class="text-weight-bold" style="font-size: 17px;">Bitcoin Cash</div>
          <div class="text-caption" :class="darkMode ? 'text-grey-5' : 'text-grey-7'">
            {{ rangeDescription }}
          </div>
        </div>
        <q-btn
          flat
          round
          dense
          icon="download"
          class="q-mr-xs"
          :loading="savingImage"
          :disable="!hasData || savingImage"
          @click="saveImage"
        >
          <q-tooltip>{{ $t('SaveImage', {}, 'Save image') }}</q-tooltip>
        </q-btn>
        <q-btn
          flat
          round
          dense
          icon="screen_rotation"
          class="q-mr-xs"
          :color="landscape ? 'primary' : ''"
          @click="toggleLandscape"
        >
          <q-tooltip>
            {{ landscape ? $t('ExitLandscapeFullScreen', {}, 'Exit landscape full screen') : $t('LandscapeFullScreen', {}, 'Landscape full screen') }}
          </q-tooltip>
        </q-btn>
        <q-btn
          v-if="!landscape"
          flat
          round
          dense
          :icon="fullscreen ? 'fullscreen_exit' : 'fullscreen'"
          class="q-mr-xs"
          @click="toggleFullscreen"
        >
          <q-tooltip>
            {{ fullscreen ? $t('ExitFullScreen', {}, 'Exit full screen') : $t('FullScreen', {}, 'Full screen') }}
          </q-tooltip>
        </q-btn>
        <q-btn flat round dense icon="close" v-close-popup />
      </q-card-section>

      <div class="dialog-body">
        <div v-if="!landscape" class="dialog-info">
          <q-card-section class="q-pt-sm q-pb-none">
            <div class="text-center">
              <div v-if="loading && !hasData" class="q-py-md">
                <q-skeleton type="rect" width="160px" height="34px" class="q-mx-auto" />
                <q-skeleton type="rect" width="90px" height="16px" class="q-mt-sm q-mx-auto" />
              </div>
              <template v-else-if="hasData">
                <div class="current-price text-weight-bold">
                  {{ parseFiatCurrency(currentPrice, currencySymbol) }}
                </div>
                <div class="q-mt-xs">
                  <q-chip
                    :color="priceIncreased ? 'green-1' : 'red-1'"
                    :text-color="priceIncreased ? 'green-8' : 'red-8'"
                    size="md"
                    class="text-weight-bold chart-change-chip"
                  >
                    <q-icon
                      size="16px"
                      :name="priceIncreased ? 'mdi-trending-up' : 'mdi-trending-down'"
                      class="q-mr-xs"
                    />
                    {{ priceIncreased ? '+' : '' }}{{ changePercent }}%
                    <span class="text-weight-regular q-ml-xs" style="font-size: 11px;">{{ rangeShortLabel }}</span>
                  </q-chip>
                </div>
              </template>
            </div>

            <div v-if="hasData" class="row q-mt-md chart-stats">
              <div class="col text-center">
                <div class="stat-label">{{ $t('High', {}, 'High') }}</div>
                <div class="stat-value">{{ parseFiatCurrency(rangeHigh, currencySymbol) }}</div>
              </div>
              <div class="col text-center">
                <div class="stat-label">{{ $t('Low', {}, 'Low') }}</div>
                <div class="stat-value">{{ parseFiatCurrency(rangeLow, currencySymbol) }}</div>
              </div>
            </div>

            <q-btn-toggle
              :model-value="selectedRange"
              :options="rangeOptions"
              class="range-toggle q-mt-md"
              spread
              no-caps
              unelevated
              toggle-color="primary"
              @update:model-value="changeRange"
            />
          </q-card-section>
        </div>

        <q-card-section class="dialog-chart">
          <div v-if="error && !hasData" class="text-center q-py-lg">
            <q-icon name="cloud_off" size="2.4em" color="grey-5" class="q-mb-sm" />
            <div class="text-grey-6 q-mb-md" style="font-size: 12px;">
              {{ $t('ChartUnavailableOffline', {}, 'Chart unavailable offline') }}
            </div>
            <q-btn
              outline
              no-caps
              rounded
              color="primary"
              :label="$t('Retry', {}, 'Retry')"
              :loading="loading"
              @click="loadData()"
            />
          </div>
          <q-card v-else flat bordered class="chart-card q-pa-sm" :class="getDarkModeClass(darkMode)">
            <div class="chart-wrapper" :style="{ height: chartHeight }">
              <canvas ref="chartCanvas"></canvas>
            </div>
          </q-card>

          <div class="chart-meta row items-center justify-between q-mt-xs">
            <span class="text-caption" :class="darkMode ? 'text-grey-5' : 'text-grey-7'">
              {{ $t('PoweredByCoinGecko', {}, 'Powered by CoinGecko') }}
            </span>
            <q-btn
              flat
              round
              dense
              size="sm"
              icon="refresh"
              :loading="loading && hasData"
              :color="darkMode ? 'blue-4' : 'blue-6'"
              @click="loadData()"
            >
              <q-tooltip>{{ $t('Refresh', {}, 'Refresh') }}</q-tooltip>
            </q-btn>
          </div>
        </q-card-section>
      </div>
    </q-card>
  </q-dialog>
</template>

<script>
import { getDarkModeClass } from 'src/utils/theme-darkmode-utils'
import { getCssVar } from 'quasar'
import { parseFiatCurrency } from 'src/utils/denomination-utils'
import { fetchBchMarketChart } from 'src/utils/bch-market-chart'
import { exportElementAsImage } from 'src/utils/image-export'
import Chart from 'chart.js/auto'

const REFRESH_INTERVAL_MS = 60000

const RANGES = [
  { value: '1', label: '24H', short: '24h', description: 'Last 24 hours' },
  { value: '7', label: '7D', short: '7d', description: 'Last 7 days' },
  { value: '30', label: '30D', short: '30d', description: 'Last 30 days' },
  { value: '365', label: '1Y', short: '1y', description: 'Last 12 months' }
]

export default {
  name: 'BchPriceChartDialog',
  emits: ['hide'],
  data () {
    return {
      fullscreen: this.$q.screen.lt.sm,
      landscape: false,
      viewportPortrait: typeof window !== 'undefined'
        ? window.matchMedia('(orientation: portrait)').matches
        : true,
      selectedRange: '1',
      points: [],
      loading: false,
      error: false,
      chart: null,
      refreshTimer: null,
      requestId: 0,
      savingImage: false
    }
  },
  computed: {
    darkMode () {
      return this.$store.getters['darkmode/getStatus']
    },
    currencySymbol () {
      return this.$store.getters['market/selectedCurrency']?.symbol || 'USD'
    },
    rangeOptions () {
      return RANGES.map(range => ({ label: range.label, value: range.value }))
    },
    activeRange () {
      return RANGES.find(range => range.value === this.selectedRange) || RANGES[0]
    },
    rangeDescription () {
      const key = { '1': 'Last24Hours', '7': 'Last7Days', '30': 'Last30Days', '365': 'Last12Months' }[this.selectedRange] || 'Last24Hours'
      return `${this.$t('PriceChart', {}, 'Price Chart')} · ${this.$t(key, {}, this.activeRange.description)}`
    },
    rangeShortLabel () {
      return this.activeRange.short
    },
    hasData () {
      return this.points.length > 0
    },
    currentPrice () {
      return this.hasData ? this.points[this.points.length - 1].price : 0
    },
    firstPrice () {
      return this.hasData ? this.points[0].price : 0
    },
    priceIncreased () {
      return this.currentPrice >= this.firstPrice
    },
    changePercent () {
      if (!this.firstPrice) return '0.00'
      return (((this.currentPrice - this.firstPrice) / this.firstPrice) * 100).toFixed(2)
    },
    rangeHigh () {
      return this.hasData ? Math.max(...this.points.map(point => point.price)) : 0
    },
    rangeLow () {
      return this.hasData ? Math.min(...this.points.map(point => point.price)) : 0
    },
    chartHeight () {
      if (this.landscape || this.fullscreen) return '100%'
      return '240px'
    },
    rotateCard () {
      // Only when the device refuses the orientation change (iOS phones).
      return this.landscape && this.viewportPortrait
    }
  },
  watch: {
    darkMode () {
      this.renderChart()
    }
  },
  mounted () {
    this.orientationQuery = window.matchMedia('(orientation: portrait)')
    this.viewportPortrait = this.orientationQuery.matches
    this.orientationQuery.addEventListener?.('change', this.onOrientationChange)
  },
  beforeUnmount () {
    this.orientationQuery?.removeEventListener?.('change', this.onOrientationChange)
    this.releaseOrientation()
  },
  methods: {
    getDarkModeClass,
    parseFiatCurrency,
    async show () {
      this.$refs.dialog.show()
      await this.loadData()
      this.startAutoRefresh()
    },
    hide () {
      this.cancelAutoRefresh()
      this.destroyChart()
      this.exitLandscape()
      this.$refs.dialog.hide()
    },
    onDialogHide () {
      this.cancelAutoRefresh()
      this.destroyChart()
      this.exitLandscape()
      this.$emit('hide')
    },
    toggleFullscreen () {
      this.fullscreen = !this.fullscreen
      this.$nextTick(() => {
        if (this.chart) this.chart.resize()
      })
    },
    toggleLandscape () {
      this.landscape = !this.landscape
      if (this.landscape) {
        // Best effort: Android/Chrome rotates the real viewport when allowed.
        // iOS phones are portrait-only, so the card itself is rotated with
        // CSS (.bch-price-chart-dialog--rotated) and stays usable either way.
        this.lockOrientation()
      } else {
        this.releaseOrientation()
      }
      this.$nextTick(() => {
        if (this.chart) this.chart.resize()
      })
    },
    async saveImage () {
      if (this.savingImage || !this.hasData) return
      const card = this.$refs.chartCard?.$el
      if (!card) return

      this.savingImage = true
      const width = card.offsetWidth
      const height = card.offsetHeight

      try {
        // The card is a translucent glass surface; flatten it over the
        // theme's dark color instead of a hardcoded blue-black.
        const backgroundColor = this.darkMode
          ? (getCssVar('dark') || '#1c2833')
          : '#ffffff'

        const destination = await exportElementAsImage(card, {
          filename: `bch-price-chart-${Date.now()}`,
          backgroundColor,
          onclone: (clonedDoc) => {
            const cloned = clonedDoc.querySelector('.bch-price-chart-dialog')
            if (!cloned) return
            // Detach from the centered/rotated dialog shell so the capture
            // lands at the origin of the export frame, upright.
            cloned.classList.remove('bch-price-chart-dialog--rotated')
            // The export is a flat image: safe-area insets would only add
            // empty bands, and the glass blend has to become a solid surface.
            cloned.style.padding = '0'
            cloned.style.setProperty('--chart-inset-top', '0px')
            cloned.style.setProperty('--chart-inset-right', '0px')
            cloned.style.setProperty('--chart-inset-bottom', '0px')
            cloned.style.setProperty('--chart-inset-left', '0px')
            cloned.style.setProperty('background', backgroundColor, 'important')
            cloned.style.backdropFilter = 'none'
            cloned.style.setProperty('-webkit-backdrop-filter', 'none')
            cloned.style.position = 'absolute'
            cloned.style.top = '0'
            cloned.style.left = '0'
            cloned.style.margin = '0'
            cloned.style.transform = 'none'
            cloned.style.width = `${width}px`
            cloned.style.height = `${height}px`
            cloned.style.maxWidth = 'none'
            cloned.style.maxHeight = 'none'
          }
        })

        this.$q.notify({
          message: destination === 'gallery'
            ? this.$t('ImageSavedToPhotos', {}, 'Image saved to Photos')
            : this.$t('ImageSaved', {}, 'Image saved'),
          color: 'positive',
          icon: destination === 'gallery' ? 'check_circle' : 'download',
          position: 'top',
          timeout: 2000
        })
      } catch (error) {
        console.error('[SaveChartImage] Export failed:', error)
        this.$q.notify({
          message: this.$t('ErrorSavingImage', {}, 'Error saving image'),
          color: 'negative',
          icon: 'error',
          position: 'top',
          timeout: 3000
        })
      } finally {
        this.savingImage = false
      }
    },
    exitLandscape () {
      this.landscape = false
      this.releaseOrientation()
    },
    async lockOrientation () {
      try {
        await window.screen?.orientation?.lock?.('landscape')
      } catch (err) {
        console.debug('Screen orientation lock unavailable:', err?.message || err)
      }
    },
    releaseOrientation () {
      try {
        window.screen?.orientation?.unlock?.()
      } catch (err) {
        console.debug('Screen orientation unlock failed:', err?.message || err)
      }
    },
    onOrientationChange (event) {
      this.viewportPortrait = event.matches
      this.$nextTick(() => {
        if (this.chart) this.chart.resize()
      })
    },
    changeRange (value) {
      if (!value || value === this.selectedRange) return
      this.selectedRange = value
      this.loadData()
    },
    async loadData ({ silent = false } = {}) {
      const requestId = ++this.requestId
      if (!silent) {
        this.loading = true
        this.error = false
      }

      try {
        const { points } = await fetchBchMarketChart(this.$axios, {
          currency: this.currencySymbol,
          days: this.selectedRange
        })
        if (requestId !== this.requestId) return
        if (!points.length) throw new Error('Empty price series')
        this.points = points
        this.error = false
      } catch (err) {
        if (requestId !== this.requestId) return
        console.debug('BCH chart data unavailable:', err)
        if (!silent) {
          this.points = []
          this.error = true
        }
      } finally {
        if (requestId === this.requestId) {
          this.loading = false
          this.$nextTick(() => this.renderChart())
        }
      }
    },
    renderChart () {
      this.destroyChart()
      const canvas = this.$refs.chartCanvas
      if (!canvas || !this.hasData) return

      const ctx = canvas.getContext('2d')
      const up = this.priceIncreased
      const gradient = ctx.createLinearGradient(0, 0, 0, canvas.clientHeight || 240)
      gradient.addColorStop(0, up ? 'rgba(142, 195, 81, 0.35)' : 'rgba(237, 94, 89, 0.35)')
      gradient.addColorStop(1, up ? 'rgba(142, 195, 81, 0.03)' : 'rgba(237, 94, 89, 0.03)')
      const tickColor = this.darkMode ? 'rgba(255, 255, 255, 0.55)' : 'rgba(0, 0, 0, 0.55)'
      const gridColor = this.darkMode ? 'rgba(255, 255, 255, 0.08)' : 'rgba(0, 0, 0, 0.08)'
      const timestamps = this.points.map(point => point.timestamp)
      const minTimestamp = Math.min(...timestamps)
      const maxTimestamp = Math.max(...timestamps)

      this.chart = new Chart(ctx, {
        type: 'line',
        data: {
          datasets: [{
            data: this.points.map(point => ({ x: point.timestamp, y: point.price })),
            borderColor: up ? '#8ec351' : '#ed5e59',
            backgroundColor: gradient,
            borderWidth: 2,
            pointRadius: 0,
            pointHoverRadius: 4,
            tension: 0.25,
            fill: true
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          animation: false,
          interaction: { mode: 'index', intersect: false },
          plugins: {
            legend: { display: false },
            tooltip: {
              displayColors: false,
              callbacks: {
                title: items => items.length ? new Date(items[0].parsed.x).toLocaleString() : '',
                label: item => this.parseFiatCurrency(item.parsed.y, this.currencySymbol)
              }
            }
          },
          scales: {
            x: {
              type: 'linear',
              min: minTimestamp,
              max: maxTimestamp,
              grid: { display: false },
              border: { display: false },
              afterBuildTicks: axis => {
                const count = Math.max(2, Math.min(5, Math.floor(axis.width / 70)))
                const span = maxTimestamp - minTimestamp
                axis.ticks = Array.from({ length: count }, (_, index) => ({
                  value: minTimestamp + (span * index) / (count - 1)
                }))
              },
              ticks: {
                maxRotation: 0,
                align: 'inner',
                color: tickColor,
                callback: value => this.formatTimeTick(Number(value))
              }
            },
            y: {
              position: 'right',
              grid: { color: gridColor, drawTicks: false },
              border: { display: false },
              ticks: {
                maxTicksLimit: 5,
                color: tickColor,
                callback: value => this.formatPriceTick(Number(value))
              }
            }
          }
        }
      })
    },
    formatTimeTick (timestamp) {
      const date = new Date(timestamp)
      if (this.selectedRange === '1') {
        return date.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })
      }
      if (this.selectedRange === '365') {
        return date.toLocaleDateString(undefined, { month: 'short', year: '2-digit' })
      }
      return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
    },
    formatPriceTick (value) {
      const abs = Math.abs(value)
      let formatted
      if (abs >= 1e6) formatted = (value / 1e6).toFixed(1) + 'M'
      else if (abs >= 1e4) formatted = (value / 1e3).toFixed(1) + 'K'
      else formatted = value.toLocaleString(undefined, { maximumFractionDigits: abs < 10 ? 4 : 2 })
      return `${formatted} ${this.currencySymbol}`
    },
    startAutoRefresh () {
      this.cancelAutoRefresh()
      this.refreshTimer = setInterval(() => {
        if (this.$refs.dialog && document.visibilityState === 'visible') {
          this.loadData({ silent: true })
        }
      }, REFRESH_INTERVAL_MS)
    },
    cancelAutoRefresh () {
      if (this.refreshTimer) {
        clearInterval(this.refreshTimer)
        this.refreshTimer = null
      }
    },
    destroyChart () {
      if (this.chart) {
        this.chart.destroy()
        this.chart = null
      }
    }
  }
}
</script>

<style lang="scss" scoped>
.bch-price-chart-backdrop {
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

.bch-price-chart-dialog {
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  min-height: 0;

  /*
   * Maximized dialogs span the whole viewport, including the notch, status
   * bar and home-indicator areas. Resolve each inset the same way the rest
   * of the native shell does.
   */
  --chart-inset-top: max(
    env(safe-area-inset-top, 0px),
    var(--safe-area-inset-top, 0px),
    var(--q-safe-area-inset-top, 0px),
    var(--pt-android-statusbar, 0px)
  );
  --chart-inset-right: max(
    env(safe-area-inset-right, 0px),
    var(--safe-area-inset-right, 0px)
  );
  --chart-inset-bottom: max(
    env(safe-area-inset-bottom, 0px),
    var(--safe-area-inset-bottom, 0px),
    var(--q-safe-area-inset-bottom, 0px)
  );
  --chart-inset-left: max(
    env(safe-area-inset-left, 0px),
    var(--safe-area-inset-left, 0px)
  );

  .current-price {
    font-size: 30px;
    line-height: 1.2;
  }

  .chart-change-chip {
    font-size: 14px;

    :deep(.q-chip__content) {
      font-size: 14px;
    }
  }

  .chart-stats {
    .stat-label {
      font-size: 9px;
      text-transform: uppercase;
      letter-spacing: 0.8px;
      opacity: 0.7;
      margin-bottom: 2px;
    }

    .stat-value {
      font-size: 15px;
      font-weight: 600;
    }
  }

  .range-toggle {
    border-radius: 10px;

    :deep(.q-btn) {
      font-size: 12px;
      font-weight: 600;
    }
  }

  .dialog-body {
    display: flex;
    flex-direction: column;
    flex: 1 1 auto;
    min-height: 0;
  }

  .dialog-chart {
    display: flex;
    flex-direction: column;
    flex: 1 1 auto;
    min-height: 0;
    padding-bottom: 8px;
  }

  .chart-card {
    display: flex;
    flex-direction: column;
    flex: 1 1 auto;
    min-height: 0;
    background: rgba(0, 0, 0, 0.03);
    border: 1px solid rgba(0, 0, 0, 0.08);
    border-radius: 12px;

    .dark & {
      background: rgba(255, 255, 255, 0.02);
      border-color: rgba(255, 255, 255, 0.1);
    }
  }

  .chart-wrapper {
    width: 100%;
    min-height: 0;
    position: relative;
  }

  /*
   * Maximized dialogs ignore the device safe areas, and a hardcoded surface
   * would overrule the user's theme. Keep pt-card's glass look but raise its
   * opacity: the maximized card covers the page, so letting the page bleed
   * through would ghost the home screen behind the chart.
   */
  &.bch-price-chart-dialog--expanded {
    box-sizing: border-box;
    backdrop-filter: blur(24px);
    -webkit-backdrop-filter: blur(24px);

    &.pt-card.dark {
      /* Older iOS WebKit drops color-mix() and keeps the opaque theme tint. */
      background: var(--q-dark) !important;
      background: color-mix(in srgb, var(--q-dark) 93%, transparent) !important;
    }

    &.pt-card.light {
      background: #ffffff !important;
      background: rgba(255, 255, 255, 0.93) !important;
    }

    padding-top: var(--chart-inset-top);
    padding-right: var(--chart-inset-right);
    padding-bottom: var(--chart-inset-bottom);
    padding-left: var(--chart-inset-left);

    /* Keep the price block readable on wide fullscreen windows. */
    .dialog-info {
      width: 100%;
      max-width: 520px;
      margin-left: auto;
      margin-right: auto;
    }

    .chart-wrapper {
      flex: 1 1 auto;
      height: 100%;
      min-height: 0;
    }
  }

  /*
   * Landscape: one top bar (price, change, range) over a chart that fills
   * the remainder, like a trading view. The info column is dropped.
   */
  &.bch-price-chart-dialog--landscape {
    height: 100%;
    max-height: 100%;
    border-radius: 0;

    .dialog-header {
      flex: 0 0 auto;
      padding-top: 4px;
      padding-bottom: 4px;
      padding-left: 8px;
      padding-right: 8px;
    }

    .landscape-summary {
      min-width: 0;
    }

    .landscape-price {
      font-size: 18px;
      line-height: 1.2;
      white-space: nowrap;
    }

    .range-toggle--landscape {
      flex: 0 0 auto;

      :deep(.q-btn) {
        padding: 4px 8px;
        font-size: 11px;
        min-height: 28px;
      }
    }

    .dialog-body {
      flex-direction: column;
      min-height: 0;
    }

    .dialog-chart {
      flex: 1 1 auto;
      min-height: 0;
      padding-left: 4px;
      padding-right: 4px;
      padding-top: 4px;
    }

    .chart-card {
      flex: 1 1 auto;
      min-height: 0;
    }

    .chart-meta {
      flex: 0 0 auto;
    }
  }

  /*
   * iOS phones are locked to portrait and ignore orientation.lock(), so when
   * the viewport cannot rotate the card itself is rotated a quarter turn.
   * A clockwise quarter turn swaps the screen insets into the card's own
   * axes: screen top -> card left, screen right -> card bottom, screen
   * bottom -> card right, screen left -> card top.
   */
  &.bch-price-chart-dialog--rotated {
    position: fixed;
    top: 50% !important;
    left: 50% !important;
    width: 100vh !important;
    height: 100vw !important;
    max-width: none !important;
    max-height: none !important;
    /* Margins keep the box centered before the quarter turn. */
    margin-left: -50vh !important;
    margin-top: -50vw !important;
    padding: var(--chart-inset-left) var(--chart-inset-bottom)
      var(--chart-inset-right) var(--chart-inset-top);
    transform: rotate(90deg);
    transform-origin: center center;
    border-radius: 0;
  }
}
</style>

<style lang="scss">
/*
 * On native builds Quasar pads every maximized dialog portal by the top and
 * bottom safe area (body.q-ios-padding on iOS, body.q-safe-area-padding on
 * Android). The max-height it applies keeps the portal inside those insets.
 * This card already carries the insets itself through --chart-inset-*, so the
 * portal padding stacks on top of it and leaves a huge gap above the header.
 */
body.q-ios-padding .q-dialog.bch-price-chart-shell .q-dialog__inner--maximized,
body.q-safe-area-padding .q-dialog.bch-price-chart-shell .q-dialog__inner--maximized {
  padding-top: 0 !important;
  padding-bottom: 0 !important;
}

body.q-ios-padding .q-dialog.bch-price-chart-shell .q-dialog__inner--maximized > div,
body.q-safe-area-padding .q-dialog.bch-price-chart-shell .q-dialog__inner--maximized > div {
  max-height: var(--q-dialog-viewport-height, 100dvh) !important;
}
</style>
