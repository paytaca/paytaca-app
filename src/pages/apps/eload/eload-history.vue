<template>
	<div class="">
		<div class="row justify-between q-px-lg">
			<div class="q-pt-md lg-font-size text-italic text-weight-bold q-py-sm" :class="darkMode ? '' : 'text-grey-8'">Orders</div>
			<FilterBtn v-if="!initialLoading" :filters="filters" :services="services" @submit-data="filterOrder"/>	
			<q-btn v-else flat round unelevated ripple dense size="md" icon="filter_list" class="button button-text-primary" padding="none" disable/>
		</div>
	<!-- 	<div v-else class="row justify-between q-px-lg q-pt-md">
			<q-skeleton type="text" width="50%" height="30px" class="q-mb-xs br-15" />  
			<q-skeleton type="text" width="10%" height="30px" class="q-mb-xs br-15" />  
		</div>
 -->

 		<q-separator class="q-mx-lg"/>

		<!-- Order List -->
		<div v-if="!initialLoading" class="scroll q-mt-sm q-px-lg" style="height: 70vh;" :class="darkMode ? 'text-white' : 'text-black'">
			<q-pull-to-refresh @refresh="refresh">
				<div v-if="orders.length == 0" class="relative text-center" style="margin-top: 50px;">
	        <div>
	          <q-img class="vertical-top q-my-md" src="empty-wallet.svg" style="width: 75px; fill: gray;" />
	          <p :class="{ 'text-black': !darkMode }">{{ $t('NoOrderstoDisplay') }}</p>
	        </div>
	      </div>
				<div v-for="order in orders" :key="order.id" class="pointer" @click="selectOrder(order)">
					<div class="row justify-between q-pa-sm">
						<div class="col-8">						
							<div class="text-weight-bold md-font-size">
								{{ getPromoSnapshotData(order.promo_snapshot, 'name') }}
							</div>
							<div class="md-font-size text-grad text-weight-bold">
								PHP {{ getPromoSnapshotData(order.promo_snapshot, 'amount') }}
							</div>
							<div class="sm-font-size" :class="darkMode ? '' : 'subtext'">{{ order.bch_amount }} BCH</div>

							<div class="sm-font-size" :class="darkMode ? '' : 'subtext'">{{ formatDate(order.created_at, true) }}</div>
						</div>					
					<div class="col-4 text-right">
						<div class="text-capitalize text-weight-bold subtext">{{ getStatusLabel(order) }}</div>
						<q-btn
							v-if="order?.status === 'success'"
							dense
							no-caps
							unelevated
							ripple
							class="reorder-btn q-mt-xs"
							:class="darkMode ? 'dark' : 'light'"
							:label="$t('OrderAgain', {}, 'Order again')"
							@click.stop="reorderOrder(order)"
						/>
					</div>
					</div>					

					<q-separator class="q-my-sm" :dark="darkMode"/>
				</div>

				<div class="text-center q-pt-md">
					<div
						v-if="loadingMore"
						class="row justify-center items-center q-gutter-sm"
						:class="darkMode ? 'text-grey-5' : 'text-grey-8'"
					>
						<q-spinner-dots size="24px" color="primary" />
						<div class="md-font-size text-weight-bold">Loading…</div>
					</div>
					<div
						v-else-if="!isLastPage"
						class="text-grad md-font-size text-bold pointer"
						@click="nextPage()"
					>
						See More
					</div>
				</div>
			</q-pull-to-refresh>
		</div>

		<div v-else class="q-mt-sm q-px-sm" style="height: 60vh;">
			<q-list>
      	<q-item v-for="n in 4" :key="n">
        	<q-item-section>
          	<div class="q-pb-sm">
            	<div class="row justify-between">
              	<div class="col">
                	<!-- Promo Name -->
                	<div class="row justify-between q-mb-xs">
                  	<q-skeleton type="text" width="50%" height="20px" class="q-mb-xs" />
                  	<q-skeleton type="text" width="20%" height="20px" class="q-mb-xs" />
                  </div>                  
                  <!-- Amount -->
                  <q-skeleton type="text" width="30%" height="20px" class="q-mb-xs" />
                  <!-- BCH -->
                  <q-skeleton type="text" width="35%" height="22px" class="q-mb-xs" />
                  <!-- Date -->
                  <q-skeleton type="text" width="15%" height="14px" class="q-mb-xs" />                                 
                </div>

                <!-- <div class="col text-right">
	              	<q-skeleton type="text" width="20%" height="20px" class="q-mb-xs" /> 
	              </div> -->                
              </div>              
            </div>

            <q-separator class="q-my-sm"/>
         	</q-item-section>         	
        </q-item>
      </q-list>
		</div>
	</div>
</template>
<script>
import * as eloadServiceAPI from 'src/utils/eload-service.js'
import { formatDate } from 'src/exchange'
import FilterBtn from 'src/components/eload/FilterBtn.vue'
import { getDarkModeClass } from 'src/utils/theme-darkmode-utils'

export default {
	data () {
		return {
			darkMode: this.$store.getters['darkmode/getStatus'],
			theme: this.$store.getters['global/theme'],
			initialLoading: true,
			loadingMore: false,
			orders: [],
			services: [],
			filters: {
				sort_type: 'DESCENDING', // newest first default
				service: [],
				status: ['success', 'pending', 'failed']
			},
			paginationSettings: {
				limit: 10,
				page: 1,
				total_pages: 0
			}			
		}
	},
	components: {
		FilterBtn
	},
	computed: {
		isLastPage () {
			const total_page = this.paginationSettings.total_pages
			const page = this.paginationSettings.page

			return page >= total_page
		},
	},
	async mounted () {	
		const vm = this			
		const result = await eloadServiceAPI.fetchService()

		if (result.success) {			
			vm.services = result.data
		}

		this.filters.service = this.services.map(e => e.name)

		await this.fetchOrders()
	},
	methods: {
		getStatusLabel(order) {
			if (order?.status === 'failed') {
				if (order?.settlement_txid) {
					return 'Refunded'
				} else {
					return 'Pending Refund'
				}
			}
			return order?.status
		},
		getDarkModeClass,
		formatDate,
	    async fetchOrders (overwrite=false) {
	    	const vm = this
	    	const isInitial = vm.initialLoading || (vm.orders.length === 0 && vm.paginationSettings.page === 1)
	    	if (isInitial) vm.initialLoading = true
	    	else vm.loadingMore = true

	    	const data = {
	    		limit: vm.paginationSettings.limit,
	    		page: vm.paginationSettings.page,
	    		filters: vm.filters
	    	}

	    	try {
	    		const result = await eloadServiceAPI.fetchOrders(data)

	    		if (result.success) {
	    			if (overwrite) {
	    				vm.orders = result.data.transactions
	    			} else {
	    				vm.orders.push(...result.data.transactions)
	    			}
	    			vm.paginationSettings.total_pages = result.data.total_pages
	    		}
	    	} finally {
	    		vm.initialLoading = false
	    		vm.loadingMore = false
	    	}
	    },
	    getPromoSnapshotData(snapshot, key) {
	    	// Defensive: a single bad order (null/undefined promo_snapshot) should not
	    	// crash the entire list rendering.
	    	if (!snapshot || typeof snapshot !== 'object') return '—'
	    	const value = snapshot[key]
	    	return (value === null || value === undefined) ? '—' : value
	    },	  
	    nextPage() {
	    	if (this.initialLoading || this.loadingMore) return
	    	if (this.isLastPage) return
	    	this.paginationSettings.page++

	    	this.fetchOrders()
	    },
	    selectOrder (order) {
	    	this.$router.push({ name: 'eload-service-order-details', params: { orderId: order?.id } })
	    },
	    reorderOrder (order) {
	    	// "Order again": reopen the purchase form pre-filled with the same
	    	// product and recipient number from the stored promo snapshot.
	    	const snapshot = order?.promo_snapshot
	    	if (!snapshot || typeof snapshot !== 'object') {
	    		this.$q.notify({ type: 'negative', message: this.$t('UnableToReorder', {}, 'Unable to reorder this order') })
	    		return
	    	}

	    	try {
	    		window.sessionStorage.setItem('eload-reorder-payload', JSON.stringify(snapshot))
	    	} catch (e) {
	    		console.error('[Eload] Failed to stash reorder payload:', e)
	    		this.$q.notify({ type: 'negative', message: this.$t('UnableToReorder', {}, 'Unable to reorder this order') })
	    		return
	    	}

	    	this.$router.push({
	    		name: 'eload-service-form',
	    		query: { reorder: order?.id != null ? String(order.id) : undefined }
	    	})
	    },
	    async filterOrder (filter) {
	    	this.filters = filter
	    	this.paginationSettings.page = 1
	    	await this.fetchOrders(true)
	    },
	    async refresh(done) {
	    	this.paginationSettings.page = 1
	    	await this.fetchOrders(true)
	    	done()
	    }
	}
}
</script>
<style lang="scss" scoped>
  /* ==================== FONT SIZES ==================== */
  .sm-font-size {
    font-size: small;
  }
  .md-font-size {
    font-size: medium;
  }
  .lg-font-size {
    font-size: large;
  }

/* ==================== CUSTOM STYLE ==================== */
  .subtext {
    font-size: 13px;
    opacity: .5;
  }
   .pointer {
 	cursor: pointer;
 }

 .reorder-btn {
   font-size: 13px;
   font-weight: 600;
   padding: 6px 10px;
   border-radius: 8px;
   color: var(--q-primary);
   background: transparent;
   backdrop-filter: none;
   -webkit-backdrop-filter: none;
   border: 1px solid color-mix(in srgb, var(--q-primary) 45%, transparent);
   box-shadow: none;

   &.dark {
     color: var(--q-primary);
     background: transparent;
     border-color: color-mix(in srgb, var(--q-primary) 45%, transparent);
     box-shadow: none;
   }
 }
</style>