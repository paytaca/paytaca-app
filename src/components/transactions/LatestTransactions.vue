<template>
  <div class="latest-transactions-section" :class="getDarkModeClass(darkMode)">
    <div class="row items-center justify-between q-mb-sm q-mt-sm">
      <div class="q-ml-lg row items-center no-wrap" :class="getDarkModeClass(darkMode)" style="font-size: 20px;">
        <span class="button button-text-primary">{{ $t('Transactions', {}, 'Transactions') }}</span>
        <q-btn
          flat
          dense
          no-caps
          size="sm"
          class="filter-btn q-ml-sm"
          :color="txAssetFilter !== 'all' ? (darkMode ? 'blue-4' : 'blue-6') : (darkMode ? 'grey-5' : 'grey-7')"
          :aria-label="$t('TransactionAssetFilter', {}, 'Transaction asset filter')"
          @click.stop
        >
          <q-icon name="filter_alt" size="sm" class="q-mr-xs" />
          <span class="filter-label text-caption">{{ getCurrentFilterLabel() }}</span>
          <q-menu anchor="bottom left" self="top left" :offset="[0, 8]">
            <q-list style="min-width: 220px">
              <q-item
                v-for="opt in txAssetFilterOpts" :key="opt.value"
                clickable
                dense
                @click.stop="txAssetFilter = opt.value"
              >
                <q-item-section>
                  <q-item-label :style="darkMode ? 'color: white;' : 'color: black;'">{{ opt.label }}</q-item-label>
                </q-item-section>
                <q-item-section side v-if="txAssetFilter === opt.value">
                  <q-icon name="check" :color="darkMode ? 'blue-4' : 'blue-6'" size="sm" />
                </q-item-section>
              </q-item>
            </q-list>
          </q-menu>
        </q-btn>
      </div>
      <div class="q-mr-lg">
        <TransactionTimestampSettings />
      </div>
    </div>

    <div class="row q-px-lg q-pt-md q-pb-sm" :class="darkMode ? 'text-light' : 'text-dark'">
      <div class="col transaction-filters-container" :class="getDarkModeClass(darkMode)">
        <button
          v-for="(transactionFilterOpt, index) in transactionsFilterOpts" :key="index"
          class="btn-custom q-mt-none"
          :class="[
            darkMode ? 'dark' : '',
            tabButtonClass(transactionFilterOpt.value),
            `theme-${theme}`
          ]"
          :style="transactionsFilter === transactionFilterOpt?.value ? `background-color: ${getThemeColor()} !important; color: #fff !important;` : ''"
          @click="setTransactionsFilter(transactionFilterOpt.value)"
        >
          {{ transactionFilterOpt?.label }}
        </button>
      </div>		      
    </div>

    <template v-if="transactionsLoaded">
      <div v-if="displayTransactions.length > 0" class="transactions-list">
        <TransactionListItem
          v-for="(transaction, index) in displayTransactions"
          :key="'latest-tx-' + index"
          :transaction="transaction"
          :selected-asset="allAsset"
          :denominationTabSelected="denominationTabSelected"
          :hide-asset-info="true"
          :compact="true"
          @click="() => handleTransactionClick(transaction)"
        />
        
        <div v-if="displayHasMoreTransactions" class="see-more-container q-px-lg q-py-md">
          <q-btn
            flat
            no-caps
            :color="darkMode ? 'blue-4' : 'blue-6'"
            :label="$t('SeeMore', {}, 'See more')"
            icon-right="arrow_forward"
            @click="goToTransactionsPage"
            class="see-more-btn"
          />
        </div>
      </div>
      
      <div v-else class="empty-state q-px-lg q-py-lg">
        <q-img class="no-transaction-img" src="empty-wallet.svg" />
        <p class="empty-state-text" :class="getDarkModeClass(darkMode)">
          {{ $t('NoTransactionsToDisplay') }}
        </p>
      </div>
    </template>
    
    <div v-else class="loading-state">
      <TransactionListItemSkeleton v-for="i in 5" :key="i"/>
    </div>
  </div>
</template>

<script>
import TransactionListItem from 'src/components/transactions/TransactionListItem'
import TransactionListItemSkeleton from 'src/components/transactions/TransactionListItemSkeleton'
import TransactionTimestampSettings from 'src/components/transactions/TransactionTimestampSettings.vue'
import { getWalletByNetwork, getWatchtowerApiUrl } from 'src/wallet/chipnet'
import { getDarkModeClass } from 'src/utils/theme-darkmode-utils'
import { getCachedTransactions, setCachedTransactions } from 'src/utils/transaction-cache'
import axios from 'axios'

const recordTypeMap = {
  all: 'all',
  sent: 'outgoing',
  received: 'incoming'
}

export default {
  name: 'LatestTransactions',
  
  components: {
    TransactionListItem,
    TransactionListItemSkeleton,
    TransactionTimestampSettings
  },
  
  props: {
    wallet: Object,
    denominationTabSelected: String,
    favoriteTokenIds: {
      type: Array,
      default: () => []
    },
    tutorialMode: {
      type: Boolean,
      default: false
    },
    tutorialStepId: {
      type: String,
      default: ''
    }
  },
  
  data () {
    return {
      walletHash: null,
      transactions: [],
      transactionsLoaded: false,
      hasMoreTransactions: false,
      transactionsFilter: 'all',
      txAssetFilter: localStorage.getItem('txAssetFilter') || 'all',
      allAsset: {
        id: 'all',
        symbol: 'All',
        name: 'All Assets',
        logo: null
      }
    }
  },
  
  computed: {
    darkMode () {
      return this.$store.getters['darkmode/getStatus']
    },
    theme () {
      return this.$store.getters['global/theme']
    },
    selectedNetwork () {
      return this.$store.getters['global/network']
    },
    displayTransactions () {
      if (this.tutorialMode && this.tutorialStepId === 'transactions' && this.transactionsLoaded && this.transactions.length === 0) {
        return this.getTutorialDummyTransactions()
      }
      return this.transactions
    },
    txAssetFilterOpts () {
      return [
        { label: this.$t('All'), value: 'all' },
        { label: this.$t('BCHOnly', {}, 'BCH only'), value: 'bch-only' },
        { label: this.$t('BCHPlusFavorites', {}, 'BCH + favorite tokens'), value: 'bch+favorites' },
        { label: this.$t('FavoritesOnly', {}, 'Favorite tokens only'), value: 'favorites-only' }
      ]
    },
    displayHasMoreTransactions () {
      if (this.tutorialMode && this.tutorialStepId === 'transactions' && this.transactionsLoaded && this.transactions.length === 0) return false
      return this.hasMoreTransactions
    },
    transactionsFilterOpts() {
      return [
        { label: this.$t('All'), value: 'all' },
        { label: this.$t('Sent'), value: 'sent' },
        { label: this.$t('Received'), value: 'received' },
      ]
    }
  },

  watch: {
    txAssetFilter (value) {
      localStorage.setItem('txAssetFilter', value)
      this.loadTransactions(true)
    },
    favoriteTokenIds () {
      if (this.txAssetFilter === 'favorites-only' || this.txAssetFilter === 'bch+favorites') {
        this.loadTransactions()
      }
    }
  },

  created () {
    this._loadInFlight = null
    this._loadRequestId = 0
    this.walletHash = this.resolveWalletHash()
    if (this.walletHash) {
      const cached = getCachedTransactions(this.walletHash, this.transactionsFilter)
      if (cached && Array.isArray(cached.transactions) && cached.transactions.length) {
        this.transactions = this.prepareTransactionsForDisplay(cached.transactions).slice(0, 5)
        this.hasMoreTransactions = cached.hasMore
        this.transactionsLoaded = true
      }
    }
  },
  mounted () {
    this._didMount = true
    if (!this.transactionsLoaded && this.wallet) {
      this.loadTransactions()
    } else if (!this.wallet) {
      this.$watch(() => this.wallet, (wallet) => {
        if (wallet) {
          if (!this.walletHash) this.walletHash = this.resolveWalletHash()
          this.loadTransactions()
        }
      })
    } else {
      this.loadTransactions()
    }
  },
  activated () {
    // Refresh when the section becomes active again (e.g. returning from the
    // dedicated transactions page) instead of relying on a full remount.
    // Skip the initial activation that accompanies mounted().
    if (this._didMount) {
      this._didMount = false
      return
    }
    this.walletHash = this.resolveWalletHash()
    this.loadTransactions()
  },
  
  methods: {
    getDarkModeClass,
    tabButtonClass (tab) {
      return this.transactionsFilter === tab ? 'active-theme-btn' : ''
    },
    getCurrentFilterLabel () {
      const opt = this.txAssetFilterOpts.find(o => o.value === this.txAssetFilter)
      return opt ? opt.label : ''
    },
    getThemeColor () {
      const themeMap = {
        'glassmorphic-blue': '#42a5f5',
        'glassmorphic-green': '#4caf50',
        'glassmorphic-gold': '#ffa726',
        'glassmorphic-red': '#f54270'
      }
      return themeMap[this.theme] || '#42a5f5'
    },
    prepareTransactionsForDisplay (transactions) {
      const isTokenTransaction = (tx) => {
        const assetId = String(tx?.asset?.id || '')
        if (assetId.startsWith('ct/') || assetId.startsWith('slp/')) return true
        const rawAssetId = String(tx?.token?.asset_id || tx?.asset_id || tx?.token_id || '')
        return rawAssetId.startsWith('ct/') || rawAssetId.startsWith('slp/')
      }
      const isBchTransaction = (tx) => {
        const assetId = String(tx?.asset?.id || '')
        return assetId === 'bch' || (assetId.startsWith('bch') && !assetId.includes('/'))
      }
      const tokenTxids = new Set(
        transactions.filter(isTokenTransaction).map(tx => tx?.txid).filter(Boolean)
      )
      const filtered = transactions.filter(tx => {
        if (!isBchTransaction(tx) || !tokenTxids.has(tx?.txid)) return true
        const bchAmountSats = Math.round(Math.abs(Number(tx?.amount) || 0) * 10 ** 8)
        return bchAmountSats > 1000
      })
      return filtered.sort((a, b) => {
        const tA = Number(a.tx_timestamp || a.date_created || 0)
        const tB = Number(b.tx_timestamp || b.date_created || 0)
        if (tA !== tB) return tB - tA
        return Number(isTokenTransaction(b)) - Number(isTokenTransaction(a))
      })
    },
    getTutorialDummyTransactions () {
      const now = Date.now()
      const bchAsset = {
        id: 'bch',
        symbol: 'BCH',
        name: 'Bitcoin Cash',
        logo: 'bch-logo.png',
        decimals: 8
      }
      return [
        {
          record_type: 'incoming',
          amount: 50000000, // 0.5 BCH
          tx_timestamp: now - 1000 * 60 * 8,
          asset: bchAsset,
          attributes: []
        },
        {
          record_type: 'outgoing',
          amount: 4200000000, // 42 (decimals=8)
          tx_timestamp: now - 1000 * 60 * 60 * 6,
          asset: {
            id: 'ct/tutorial-lift',
            symbol: 'LIFT',
            name: 'LIFT',
            logo: null,
            decimals: 8
          },
          attributes: []
        },
        {
          record_type: 'incoming',
          amount: 125750000, // 125.75 (decimals=6)
          tx_timestamp: now - 1000 * 60 * 60 * 24 * 2,
          asset: {
            id: 'ct/tutorial-musd',
            symbol: 'MUSD',
            name: 'MUSD',
            logo: null,
            decimals: 6
          },
          attributes: []
        }
      ]
    },
    resolveWalletHash () {
      if (this.walletHash) return this.walletHash
      if (this.wallet) return getWalletByNetwork(this.wallet, 'bch').getWalletHash()
      const storeWallet = this.$store.getters['global/getWallet']('bch')
      if (storeWallet?.walletHash) return storeWallet.walletHash
      const byIndex = this.$store.getters['global/getWalletHashByIndex']?.(this.$store.getters['global/getWalletIndex'])
      if (byIndex) return byIndex
      try {
        const raw = localStorage.getItem('vuex')
        if (raw) {
          const parsed = JSON.parse(raw)
          const isChipnet = parsed?.global?.isChipnet
          const wallets = isChipnet ? parsed?.global?.chipnet__wallets : parsed?.global?.wallets
          const hash = wallets?.bch?.walletHash
          if (hash) return hash
        }
      } catch { /* ignore */ }
      return null
    },
    async loadTransactions (reset = false) {
      // Only dedupe background refreshes. A reset (e.g. filter change) must
      // always run so it isn't dropped in favour of an in-flight load.
      if (!reset && this._loadInFlight) return this._loadInFlight

      // Show the skeleton only on the first load. On refreshes keep the current
      // list visible until fresh data arrives, so the loader doesn't flash twice
      // (the component loads on mount and the home page also refreshes it).
      if (reset || !this.transactions.length) {
        this.transactions = []
        this.transactionsLoaded = false
      }

      const requestId = ++this._loadRequestId
      const request = this._fetchTransactions(requestId)
      this._loadInFlight = request
      try {
        return await request
      } finally {
        if (this._loadRequestId === requestId) this._loadInFlight = null
      }
    },
    async _fetchTransactions (requestId) {
      try {
        if (!this.walletHash) {
          this.walletHash = getWalletByNetwork(this.wallet, 'bch').getWalletHash()
        }
        const baseUrl = getWatchtowerApiUrl(this.$store.getters['global/isChipnet'])
        const url = `${baseUrl}/history/wallet/${this.walletHash}/`

        const recordType = recordTypeMap[this.transactionsFilter]
        const params = {
          all: true,
          page: 1,
          type: recordType,
          exclude: 'senders,recipients'
        }
        if (this.txAssetFilter === 'bch-only') {
          params.asset_filter = 'bch-only'
        } else if (this.txAssetFilter === 'favorites-only') {
          params.asset_filter = 'favorites'
          params.token_ids = (this.favoriteTokenIds || []).join(',')
        } else if (this.txAssetFilter === 'bch+favorites') {
          params.asset_filter = 'bch-and-favorites'
          params.token_ids = (this.favoriteTokenIds || []).join(',')
        }

        const response = await axios.get(url, { params })
        const transactions = response.data.history || response.data

        if (!Array.isArray(transactions)) {
          if (requestId !== this._loadRequestId) return
          this.transactions = []
          this.transactionsLoaded = true
          return
        }

        const enrichedTransactions = await this.enrichTransactionsWithAssetInfo(transactions)

        // The server response is authoritative: never let the cache shadow fresh
        // data. The cache is only used for the instant pre-fetch paint in created().
        const preparedTransactions = this.prepareTransactionsForDisplay(enrichedTransactions)

        const display = preparedTransactions.slice(0, 5)
        const hasMore = response.data?.has_next || enrichedTransactions.length > 5

        if (requestId !== this._loadRequestId) return

        this.transactions = display
        this.hasMoreTransactions = hasMore
        this.transactionsLoaded = true

        if (this.txAssetFilter === 'all') {
          setCachedTransactions(this.walletHash, this.transactionsFilter, preparedTransactions, hasMore)
        }
      } catch (error) {
        console.error('Error loading latest transactions:', error)
        if (requestId !== this._loadRequestId) return
        if (!this.transactionsLoaded) {
          this.transactions = []
          this.transactionsLoaded = true
        }
      }
    },
    async enrichTransactionsWithAssetInfo (transactions) {
      const vm = this
      const bchAsset = {
        id: 'bch',
        symbol: 'BCH',
        name: 'Bitcoin Cash',
        logo: 'bch-logo.png',
        decimals: 8
      }

      // Process transactions in parallel batches to avoid overwhelming the API
      const batchSize = 5
      const enrichedTransactions = []

      for (let i = 0; i < transactions.length; i += batchSize) {
        const batch = transactions.slice(i, i + batchSize)
        const batchPromises = batch.map(async (transaction) => {
          const enrichedTx = { ...transaction }
          
          // Check if transaction has token.id === "1" (BCH)
          // When token.id is "1", it's a BCH transaction
          const tokenId = transaction?.token?.id
          const isBchToken = tokenId === "1" || tokenId === 1
          
          // Check if transaction has token.asset_id
          // Try multiple possible paths for asset_id
          const assetId = transaction?.token?.asset_id || 
                         transaction?.asset_id || 
                         transaction?.token_id ||
                         null
          
          // If token.id is "1", assetId is null/undefined/empty, or 'bch', it's a BCH transaction
          if (isBchToken || !assetId || assetId === null || assetId === '' || assetId === 'bch') {
            // BCH transaction
            enrichedTx.asset = bchAsset
          } else if (typeof assetId === 'string' && assetId.startsWith('ct/')) {
            // CashToken transaction - fetch metadata
            const tokenId = assetId.split('/')[1]
            const commitment = transaction?.token?.commitment || transaction?.commitment
            
            // Check if this is an NFT transaction
            const isNft = transaction?.is_nft === true || transaction?.is_nft === 'true' ||
                         transaction?.asset?.is_nft === true || transaction?.asset?.is_nft === 'true' ||
                         (Array.isArray(transaction?.attributes) && transaction.attributes.some(attr => 
                           attr.key === 'is_nft' && (attr.value === true || attr.value === 'true')
                         ))
            
            // Check if asset already exists in store
            const existingAssets = vm.$store.getters['assets/getAssets']
            let asset = existingAssets.find(a => a?.id === assetId)
            
            if (asset && asset.logo && asset.symbol && asset.decimals !== undefined) {
              // Use existing asset from store
              enrichedTx.asset = asset
            } else if (isNft && commitment) {
              // For NFT transactions with commitment, fetch metadata directly from BCMR indexer
              try {
                const { getBcmrBackend } = await import('src/wallet/cashtokens')
                const response = await getBcmrBackend().get(`tokens/${tokenId}/${commitment}/`)
                const metadata = response?.data
                
                if (metadata) {
                  // Extract collection name from top-level name field
                  const collectionName = metadata.name || 'NFT'
                  // Extract type name from type_metadata.name
                  const typeName = metadata.type_metadata?.name || collectionName
                  // Extract icon from uris.icon
                  let logo = metadata.uris?.icon || null
                  
                  // Convert IPFS URL if needed
                  if (logo && logo.startsWith('ipfs://')) {
                    const { convertIpfsUrl } = await import('src/wallet/cashtokens')
                    logo = convertIpfsUrl(logo)
                  }
                  
                  enrichedTx.asset = {
                    id: assetId,
                    symbol: metadata.token?.symbol || 'NFT',
                    name: typeName, // Use type name for NFT display
                    logo: logo || null,
                    decimals: 0,
                    category: tokenId,
                    commitment: commitment,
                    collectionName: collectionName // Store collection name separately if needed
                  }
                } else {
                  // Fallback if metadata not found
                  enrichedTx.asset = {
                    id: assetId,
                    symbol: 'NFT',
                    name: 'NFT',
                    logo: null,
                    decimals: 0,
                    category: tokenId
                  }
                }
              } catch (error) {
                console.error('Error fetching NFT metadata from BCMR for', assetId, error)
                // Fallback asset
                enrichedTx.asset = {
                  id: assetId,
                  symbol: 'NFT',
                  name: 'NFT',
                  logo: null,
                  decimals: 0,
                  category: tokenId
                }
              }
            } else {
              // Fetch token details for non-NFT tokens
              try {
                const bchWallet = getWalletByNetwork(vm.wallet, 'bch')
                const tokenDetails = await bchWallet.getTokenDetails(tokenId)
                
                if (tokenDetails) {
                  enrichedTx.asset = {
                    id: assetId,
                    symbol: tokenDetails.symbol,
                    name: tokenDetails.name,
                    logo: tokenDetails.logo,
                    decimals: parseInt(tokenDetails.decimals) || 0
                  }
                  
                  // Update store with metadata for future use
                  await vm.$store.dispatch('assets/getAssetMetadata', assetId)
                } else {
                  // Fallback if token details not found
                  enrichedTx.asset = {
                    id: assetId,
                    symbol: 'CT',
                    name: 'CashToken',
                    logo: null,
                    decimals: 0
                  }
                }
              } catch (error) {
                console.error('Error fetching token details for', assetId, error)
                // Fallback asset
                enrichedTx.asset = {
                  id: assetId,
                  symbol: 'CT',
                  name: 'CashToken',
                  logo: null,
                  decimals: 0
                }
              }
            }
          } else {
            // SLP or other token type - for now, use basic info
            enrichedTx.asset = {
              id: assetId,
              symbol: 'TOKEN',
              name: 'Token',
              logo: null,
              decimals: 0
            }
          }
          
          return enrichedTx
        })
        
        const batchResults = await Promise.allSettled(batchPromises)
        batchResults.forEach((result, index) => {
          if (result.status === 'fulfilled') {
            enrichedTransactions.push(result.value)
          } else {
            console.error('Error enriching transaction:', result.reason)
            // Add transaction with fallback asset
            const tx = { ...batch[index] }
            tx.asset = bchAsset
            enrichedTransactions.push(tx)
          }
        })
      }
      
      return enrichedTransactions
    },
    handleTransactionClick (transaction) {
      const txid = transaction?.txid
      if (!txid) return
      
      if (!transaction?.asset) {
        transaction.asset = {
          id: 'bch',
          symbol: 'BCH',
          name: 'Bitcoin Cash',
          logo: 'bch-logo.png',
          decimals: 8
        }
      }
      
      const assetId = String(transaction?.asset?.id || 'bch')
      const query = (() => {
        // BCH: asset id is 'bch' or starts with 'bch' without a slash
        if (assetId === 'bch' || (assetId.startsWith('bch') && !assetId.includes('/'))) {
          return {}
        }
        // Token: extract category from ct/{category} or slp/{category}
        const parts = assetId.split('/')
        if (parts.length === 2 && (parts[0] === 'ct' || parts[0] === 'slp')) {
          return { category: parts[1] }
        }
        return {}
      })()
      
      // Serialize transaction object to avoid DataCloneError
      const serializedTx = this.serializeTransaction(transaction)
      
      this.$router.push({
        name: 'transaction-detail',
        params: { txid },
        query: { ...query, from: 'home' },
        state: { tx: serializedTx }
      })
    },
    serializeTransaction (tx) {
      if (!tx) return null
      
      // Create a serializable copy of the transaction
      // Remove functions, circular references, and non-serializable objects
      try {
        const serialized = JSON.parse(JSON.stringify(tx, (key, value) => {
          // Skip functions
          if (typeof value === 'function') {
            return undefined
          }
          // Skip symbols
          if (typeof value === 'symbol') {
            return undefined
          }
          // Convert BigNumber-like objects to strings if they have toString
          if (value && typeof value === 'object' && 'toString' in value && typeof value.toString === 'function') {
            try {
              return value.toString()
            } catch (e) {
              return undefined
            }
          }
          return value
        }))
        return serialized
      } catch (error) {
        console.error('Error serializing transaction:', error)
        // Fallback: return only essential properties
        return {
          txid: tx.txid || tx.tx_hash || tx.hash,
          asset: tx.asset,
          record_type: tx.record_type,
          amount: tx.amount,
          date_created: tx.date_created,
          block: tx.block,
          from: tx.from,
          to: tx.to,
          senders: tx.senders,
          recipients: tx.recipients
        }
      }
    },
    goToTransactionsPage () {
      // Pass the current filter to the transactions page
      const query = { assetID: 'all' }
      if (this.transactionsFilter !== 'all') {
        query.filter = this.transactionsFilter
      }
      this.$router.push({ 
        name: 'transaction-list',
        query
      })
    },
    refresh () {
      return this.loadTransactions()
    },
    setTransactionsFilter(value) {
      const transactionsFilters = this.transactionsFilterOpts.map(opt => opt?.value)
      if (transactionsFilters.indexOf(value) >= 0) {
        this.transactionsFilter = value
      } else {
        this.transactionsFilter = 'all'
      }
      const cached = getCachedTransactions(this.walletHash, this.transactionsFilter)
      const hasCached = !!(cached && Array.isArray(cached.transactions) && cached.transactions.length)
      if (hasCached) {
        this.transactions = this.prepareTransactionsForDisplay(cached.transactions).slice(0, 5)
        this.hasMoreTransactions = cached.hasMore
        this.transactionsLoaded = true
      }
      this.loadTransactions(!hasCached)
    }
  }
}
</script>

<style lang="scss" scoped>
.latest-transactions-section {
  width: 100%;
}

.transactions-list {
  display: flex;
  flex-direction: column;
}

.see-more-container {
  display: flex;
  justify-content: center;
  align-items: center;
  padding-top: 8px;
  padding-bottom: 16px;
}

.see-more-btn {
  font-weight: 500;
}

.filter-btn {
  border-radius: 16px;
  padding: 2px 8px;
  min-height: 0;
  height: auto;
  margin-top: 3px;
}

.filter-label {
  font-weight: 500;
  max-width: 100px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  min-height: 150px;
}

.no-transaction-img {
  width: 50px;
  height: 50px;
  margin-bottom: 12px;
  opacity: 0.6;
}

.empty-state-text {
  font-size: 16px;
  opacity: 0.7;
  margin: 0;
  
  &.dark {
    color: #a6acaf;
  }
  
  &.light {
    color: rgba(0, 0, 0, 0.6);
  }
}

.loading-state {
  display: flex;
  flex-direction: column;
  gap: 0;
}

.transaction-filters-container {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 4px;
  gap: clamp(4px, 1.5vw, 8px);
  border-radius: 24px;
  font-size: 16px;
  box-sizing: border-box;
  background-color: rgb(242, 243, 252);

  &.dark {
    background-color: rgba(255, 255, 255, 0.1);
  }
}

.btn-custom {
  height: 40px;
  flex: 1 1 0;
  min-width: 0;
  border-radius: 20px;
  border: none;
  background-color: transparent;
  outline: 0;
  cursor: pointer;
  transition: all 0.3s;
  font-weight: 500;
  white-space: nowrap;
  font-size: clamp(12px, 2.5vw, 16px);
  overflow: hidden;
  color: #4C4F4F;

  &:hover:not(.active-theme-btn) {
    background-color: rgba(0, 0, 0, 0.05);
  }

  &.dark {
    color: rgba(255, 255, 255, 0.7);

    &:hover:not(.active-theme-btn) {
      background-color: rgba(255, 255, 255, 0.08);
    }
  }
}

.latest-transactions-section .btn-custom.active-theme-btn {
  color: #fff !important;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.15);
}

.latest-transactions-section .btn-custom.active-theme-btn.dark {
  box-shadow: 0 2px 12px rgba(0, 0, 0, 0.3);
}

.latest-transactions-section .btn-custom.active-theme-btn.theme-glassmorphic-blue:hover {
  background-color: #1e88e5 !important;
}

.latest-transactions-section .btn-custom.active-theme-btn.theme-glassmorphic-gold:hover {
  background-color: #fb8c00 !important;
}

.latest-transactions-section .btn-custom.active-theme-btn.theme-glassmorphic-green:hover {
  background-color: #43a047 !important;
}

.latest-transactions-section .btn-custom.active-theme-btn.theme-glassmorphic-red:hover {
  background-color: #e91e63 !important;
}
</style>
