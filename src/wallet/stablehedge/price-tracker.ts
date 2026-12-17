import { Store, type RootState } from "src/store";
import type { Store as VuexStore } from "vuex";

/**
 * Used for tracking age of token prices of token balances being used;
 * placed in single file to minimize number of listeners
 */
class StablehedgeTokenPriceTracker {
  declare $store: VuexStore<RootState>
  declare subscribedKeys: Map<string, string[] | number>
  declare intervalId: ReturnType<typeof setInterval> | null
  declare minAge: number
  declare interval: number
  declare updatingPrices: boolean
  declare _updatePricePromise?: Promise<unknown>
  declare intervalFunc?: () => void

  /**
   * @param {import("vuex").Store} store 
   */
  constructor(store: VuexStore<RootState>) {
    this.$store = store

    // using Map over Object: https://www.zhenghao.io/posts/object-vs-map
    /** @type {Map<String, String[] | Number>} */
    this.subscribedKeys = new Map();

    this.intervalId = null;
    this.minAge = 45 * 1000;
    this.interval = 30 * 1000;

    this.updatingPrices = false
  }

  get subscribedCategories() {
    const categories = new Set([].map(String))
    this.subscribedKeys.forEach(value => {
      if (!Array.isArray(value)) return
      value.forEach(val => categories.add(val))
    })

    return Array.from(categories)
  }

  async updatePrices() {
    try {
      if (this.updatingPrices) return Promise.resolve()
      this.updatingPrices = true
      this._updatePricePromise = this.$store
        .dispatch(
          'stablehedge/updateTokenPrices',
          {
            minAge: this.minAge,
            includeCategories: this.subscribedCategories,
          })
      await this._updatePricePromise
    } finally {
      this.updatingPrices = false
      delete this._updatePricePromise;
    }
  }

  startInterval() {
    if (this.intervalId) return this.intervalId
    if (!this.intervalFunc) {
      this.intervalFunc = () => {
        const minTokenBalanceTimestamp = this.$store.getters['stablehedge/minTokenBalanceTimestamp']
        if (minTokenBalanceTimestamp == null && !this.subscribedCategories?.length) return
        const tokenAge = Date.now() - minTokenBalanceTimestamp;

        if (tokenAge > this.minAge) {
          this.updatePrices()
        }
      }
    }

    this.intervalId = setInterval(this.intervalFunc, this.interval);
    return this.intervalId;
  }

  stopInterval() {
    clearInterval(this.intervalId ?? undefined);
    this.intervalId = null
  }

  /**
   * @param {String} key 
   * @param {String[]} [categories]
   * @returns 
   */
  subscribe(key='', categories?: string[]) {
    if (!key) {
      key = String(Date.now())
    }

    let keyValue: string[] | number = 1
    if (Array.isArray(categories)) keyValue = categories;
    this.subscribedKeys.set(key, keyValue)
    if (this.shouldStartInterval()) this.startInterval()
    return () => this.unsubscribe(key)
  }

  unsubscribe(key='') {
    this.subscribedKeys.delete(key)
    if (this.shouldStopInterval()) this.stopInterval()
  }

  shouldStartInterval() {
    return this.subscribedKeys.size > 0
  }

  shouldStopInterval() {
    return !this.shouldStartInterval()
  }
}

export const stablehedgePriceTracker = new StablehedgeTokenPriceTracker(Store)
export default stablehedgePriceTracker
