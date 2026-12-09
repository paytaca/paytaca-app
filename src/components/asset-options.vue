<template>
	<div v-bind="$attrs" class="asset-option text-center" :class="darkmode ? 'text-light' : 'text-dark'">
		<div v-if="stablehedgeView">
			<div class="row">
				<div class="col" v-for="opt in stablehedgeOpt" :key="opt.name">
		            <q-btn color="primary" class="button-default" :class="darkmode ? 'dark' : 'light'" round size="14px" :disable="!loaded || opt.name === 'freeze'" @click="handleButton(opt.name)">
		            	<q-icon class="default-text-color" size="24px" :name="opt.icon"/>
                    <q-tooltip v-if="opt.name === 'freeze'" anchor="top middle" self="bottom middle">
                        {{ $t('FreezeDisabledTooltip') }}
                    </q-tooltip>
		            </q-btn>
		            <div class="q-pt-xs text-center" style="font-size: 13px;">{{ opt.label }}</div>
		        </div>	         
			</div>			
		</div>
		<div v-else>
			<div class="row">	             
	              <div class="col" v-for="opt in bchOpt" :key="opt.name">	              	
	                <q-btn color="primary" class="button-default" :class="darkmode ? 'dark' : 'light'" round size="14px" :disable="disableButton(opt.name)" @click="handleButton(opt.name)">
	                  <div v-if="opt.name === 'cash in'" class="receive-bch-icon-wrapper-small">
	                    <div class="default-text-color quick-action-icon-wrap">
	                      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="6" width="20" height="14" rx="2"/><path d="M2 10h20"/><circle cx="16" cy="14" r="2"/></svg>
	                    </div>
	                    <img src="bitcoin-cash-circle.svg" class="bch-overlay-icon-small" alt="BCH" />
	                  </div>
	                  <div v-else-if="opt.name === 'get help'" class="default-text-color quick-action-icon-wrap">
	                    <q-icon name="support" size="22px" />	                  </div>
	                  <div v-else-if="opt.name === 'chart'" class="default-text-color quick-action-icon-wrap">
	                    <q-icon name="show_chart" size="22px" />
	                  </div>
	                  <div v-else class="default-text-color quick-action-icon-wrap">
	                    <svg v-if="opt.name === 'send'" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg>
	                    <svg v-else-if="opt.name === 'receive'" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="22 12 16 12 14 15 10 15 8 12 2 12"/><path d="M5.45 5.11L2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/></svg>
	                  </div>
	                </q-btn>
	                <div class="q-pt-xs text-center" :class="disableButton(opt.name) ? 'text-grey' : ''" style="font-size: 13px;">{{ opt.label }}</div>
	              </div>
	            </div>
		</div>
	</div>

	<DepositFormDialog
      v-model="depositFormDialog.show"
      :redemptionContract="depositFormDialog.redemptionContract"
      :selectedDenomination="selectedDenomination"
      @ok="deposit"
    />
    <RedeemFormDialog
      v-model="redeemFormDialog.show"
      :redemptionContracts="redeemFormDialog.redemptionContracts"
      :selectedDenomination="selectedDenomination"
      @ok="redeem"
    />

</template>
<script>
import { getStablehedgeBackend } from 'src/wallet/stablehedge/api'

import DepositFormDialog from 'src/components/stablehedge/DepositFormDialog.vue'
import RedeemFormDialog from 'src/components/stablehedge/RedeemFormDialog.vue'
import DepositDialog from 'src/components/stablehedge/DepositDialog.vue';
import RedeemDialog from 'src/components/stablehedge/RedeemDialog.vue';
import StablehedgeMarketsDialog from 'src/components/stablehedge/dashboard/StablehedgeMarketsDialog.vue'

export default {
  inheritAttrs: false,
	data () {
		return {
			depositFormDialog: {
				show: false,
				redemptionContracts: null
			},
			redeemFormDialog: {
				show: false,
				redemptionContracts: null
			},
		bchOpt: [				
	        { name: 'send', label: this.$t('Send'), icon: 'img:app-send.svg' },
	        { name: 'receive', label: this.$t('Receive'), icon: 'img:app-receive.svg' },
	        { name: 'cash in', label: this.$t('GetBCH', {}, 'Get BCH'), icon: 'img:cashin.svg' },
	        { name: 'chart', label: this.$t('Chart', {}, 'Chart'), icon: 'show_chart' },
	        { name: 'get help', label: this.$t('GetHelp', {}, 'Get Help'), icon: 'support' }
		],
			stablehedgeOpt: [		
		        { name: 'freeze', label: this.$t('Freeze'), icon: 'ac_unit' },
		        { name: 'unfreeze', label: this.$t('Unfreeze'), icon: 'img:unfreeze.svg' },		        
		        { name: 'stats', label: this.$t('Stats'), icon: 'query_stats' }
			],
		}
	},
	components: {
		DepositFormDialog,
		RedeemFormDialog
	},
	props: {
		stablehedgeView: {
			type: Boolean,
			default: false
		},
		loaded: {
			type: Boolean,
			default: false
		},
		selectedDenomination: {
			type: String,
			default: null
		},
		isReadOnlyWallet: {
			type: Boolean,
			default: false
		},
	},
	emits: [
		'cashin',
		'get-help',
		'chart',
		'stats',
    'deposit',
    'redeem'
  	],
	computed: {
		darkmode () {
			return this.$store.getters['darkmode/getStatus']
		},
		selectedMarketCurrency () {
			const currency = this.$store.getters['market/selectedCurrency']
			return currency?.symbol
		},
		preferredStablehedgeCurrency () {
			// Wallet currency --> Stablehedge token currency
			// PHP -> SPHP (currency: PHP)
			// USD and all other currencies -> SUSD (currency: USD)
			return this.selectedMarketCurrency === 'PHP' ? 'PHP' : 'USD'
		},
		isChipnet () {
			return this.$store.getters['global/isChipnet']
		},
		backend () { 
			return getStablehedgeBackend(this.isChipnet)
		},
		tokenBalancesWithSats () {
			return  this.$store.getters['stablehedge/tokenBalancesWithSats']
		}
	},
	mounted() {
		// console.log('here: ', this.selectedDenomination)
	},
	methods: {
	handleButton(name) {
		switch (name) {
	        case 'freeze': 
	          this.openFreezeDialog()
	          break
	        case 'unfreeze':
	          this.openUnfreezeDialog()
	          break
	        case 'send':
	          this.$router.push({ name: 'transaction-send-select-asset' })
	          break 
	        case 'receive':
	          this.$router.push({ name: 'transaction-receive-select-asset' })
	          break
	        case 'cash in':
	          this.$router.push({ name: 'app-get-bch' })
	          break
	        case 'get help':
	          this.$emit('get-help')
	          break
	        case 'chart':
	          this.$emit('chart')
	          break
	        case 'stats':
	        	this.$emit('stats')
	        	break
	      } 
	},
	disableButton (name) {
		if (this.isReadOnlyWallet && name === 'cash in') return true
		if (name === 'get help') return false
		return !this.loaded
	},
 		async openFreezeDialog() { 			
			const { contract } = (await this.findContractForFreeze())
		    this.depositFormDialog.show = true
		    this.depositFormDialog.redemptionContract = contract
		},
		async openUnfreezeDialog () { 			
			const { redemptionContracts } = (await this.getContractsForUnfreeze())
      		this.redeemFormDialog.show = true
      		this.redeemFormDialog.redemptionContracts = redemptionContracts
		},
		async findContractForFreeze () {
			const vm = this
      		const loadingKey = 'stablehedge-freeze-search'
		    try {
		        const updateLoading = vm.$q.loading.show({ group: loadingKey, delay: 500 })
		        const currencies = [
		          vm.preferredStablehedgeCurrency,
		          ...vm.tokenBalancesWithSats.map(tokenBalance => tokenBalance?.currency)
		        ].filter(Boolean)
		          .filter((element, index, list) => list.indexOf(element) === index)
		  
		        const params = {
		          has_treasury_contract: true,
		          currencies: currencies.join(','),
		          verified: true,
		        }

		        updateLoading({ message: vm.$t('SearchingForContracts') })
			    const response = await vm.backend.get('stablehedge/redemption-contracts/', { params })
			    const redemptionContracts = Array.isArray(response.data)
			        ? response.data
			        : response.data?.results

			    let contract = redemptionContracts.find(contract => {
			        return contract?.fiat_token?.currency === vm.preferredStablehedgeCurrency
			    })
			    if (!contract) {
			        contract = redemptionContracts?.[0]
			    }
			    if (!contract) {
			        delete params.currencies
			        const response = await vm.backend.get('stablehedge/redemption-contracts/', { params })
			        const redemptionContracts = Array.isArray(response.data)
			        	? response.data
			            : response.data?.results
			        contract = redemptionContracts?.[0]
			    }
			    if (!contract) throw vm.$t('NoContractFound')

			    updateLoading({ message: vm.$t('GettingPriceData') })
			    const category = contract?.fiat_token?.category
			    await vm.$store.dispatch('stablehedge/updateTokenPrices', { includeCategories: [category] })

			    const token = vm.$store.getters['stablehedge/token']?.(category)
			    const priceValue = token?.priceMessage?.priceValue
			    if (!Number.isFinite(priceValue)) throw vm.$t('NoPriceDataFound')

			    return { contract }
			} catch(error) {
			    console.error(error)
			    let message = vm.$t('UnableToGetContractDetails')
			    if (typeof error === 'string') message = error
			    if (typeof error?.message === 'string') message = error?.message
			    vm.$q.notify({
			       	type: 'negative',
			        message: message,
			    })
			} finally {
			    vm.$q.loading.hide(loadingKey)
			}
	    },
	    async getContractsForUnfreeze() {
	      const vm = this
	      const loadingKey = 'stablehedge-unfreeze-search'
	      try {
	        const updateLoading = vm.$q.loading.show({ group: loadingKey, delay: 500 })
	        const tokenBalances = vm.$store.getters['stablehedge/tokenBalances']
	        const categories = tokenBalances.map(balance => balance.category)
	          .filter((element, index, list) => list.indexOf(element) === index)

	        if (!categories.length) throw vm.$t('NoRedeemableTokens')

	        const params = {
			      verified: true,
	          categories: categories.join(','),
	        }

	        updateLoading({ message: vm.$t('FetchingContracts') })
	        const response = await vm.backend.get('stablehedge/redemption-contracts/', { params })
	        const redemptionContracts = Array.isArray(response.data)
	          ? response.data
	          : response.data?.results

	        updateLoading({ message: vm.$t('GettingPriceData') })
	        await vm.$store.dispatch('stablehedge/updateTokenPrices', { includeCategories: categories })

	        if (Array.isArray(categories) && categories.length) {
	          const hasPriceData = categories.some(category => {
	            const token = vm.$store.getters['stablehedge/token']?.(category)
	            return Number.isFinite(parseFloat(token?.priceMessage?.priceValue))
	          })

	          if (!hasPriceData) throw vm.$t('NoPriceDataFound')
	        }

	        return { redemptionContracts }
	      } catch(error) {
	        console.error(error)
	        let message = vm.$t('UnableToGetContractDetails')
	        if (typeof error === 'string') message = error
	        if (typeof error?.message === 'string') message = error?.message
	        vm.$q.notify({
	          type: 'negative',
	          message: message,
	        })
	      } finally {
	        vm.$q.loading.hide(loadingKey)
	      }
	    },

	    /**
	     * @typedef {Object} RedemptionContractTransactionParams
	     * @property {Number} tokenUnits
	     * @property {Object} redemptionContract
	     * @property {Object} priceMessage
	     */
	    /**
	     * @param {RedemptionContractTransactionParams} opts
	     */
	    deposit(opts) {
	      this.$q.dialog({
	        component: DepositDialog,
	        componentProps: {
	          tokenUnits: opts?.tokenUnits,
	          redemptionContract: opts?.redemptionContract,
	          priceMessage: opts?.priceMessage,
	          selectedDenomination: this.selectedDenomination,
	        },
	      }).onOk(result => {
	        /** @type {import('quasar').QNotifyCreateOptions} */
	        const notifyOpts = {
	          timeout: 20 * 1000,
	          actions: [
	            { icon: 'close', color: 'white', round: true, handler: () => {} }
	          ]
	        }

	        notifyOpts.message = result?.resultMessage
	        if (result?.status === 'success') {
	          notifyOpts.type = 'positive'
	          notifyOpts.icon = 'check_circle'
	          notifyOpts.message = notifyOpts.message || this.$t('Success')
	          this.$emit('deposit', [result])
	        } else if (result?.status === 'failed') {
	          notifyOpts.type = 'negative'
	          notifyOpts.icon = 'error'
	        } else {
	          notifyOpts.icon = 'pending'
	          this.$emit('deposit', [result])
	        }
	        this.$q.notify(notifyOpts)
	      })
	    },

	    /**
	     * @param {RedemptionContractTransactionParams[]} opts 
	     */
	    redeem(opts) {
	      this.$q.dialog({
	        component: RedeemDialog,
	        componentProps: {
	          selectedDenomination: this.selectedDenomination,
	          redeemOpts: [
	            ...opts,
	          ],
	        }
	      }).onOk(results => {
	        console.log(results)
	        const successResults = results
	          ?.filter(result => result?.success && result?.txData?.status !== 'failed')
	          .map(result => result?.txData)
	        const errors = results?.filter?.(result => !result?.success || result?.txData?.status === 'failed')
	        const errorMessage = errors.reduce((msg, error) => {
	          if (error?.txData?.resultMessage) return error?.txData?.resultMessage
	          if (error?.error) return error?.error
	          return msg
	        }, '')

	        /** @type {import('quasar').QNotifyCreateOptions} */
	        const notifyOpts = {
	          timeout: 20 * 1000,
	          actions: [
	            { icon: 'close', color: 'white', round: true, handler: () => {} }
	          ]
	        }

	        if (successResults?.length && errorMessage) {
	          notifyOpts.type = 'info'
	          notifyOpts.icon = 'rule'
	          notifyOpts.message = this.$t('PartiallyRedeemed')
	          notifyOpts.caption = errorMessage
	        } else if (successResults?.length && !errorMessage) {
	          notifyOpts.type = 'positive'
	          notifyOpts.icon = 'check_circle'
	          notifyOpts.message = this.$t('Success')
	          notifyOpts.caption = successResults.find(txData => txData?.resultMessage)?.resultMessage || ''
	        } else if (!successResults?.length && errorMessage) {
	          notifyOpts.type = 'negative'
	          notifyOpts.icon = 'error'
	          notifyOpts.message = errorMessage
	        }

	        if (notifyOpts.message) this.$q.notify(notifyOpts)

	        if (successResults?.length) this.$emit('redeem', successResults)
	      })
	    }
	}
}
</script>
<style lang="scss" scoped>
.asset-option {
	margin: 10px 0px 15px;
}

.receive-bch-icon-wrapper-small {
  position: relative;
  display: inline-block;
  
  .bch-overlay-icon-small {
    position: absolute;
    top: 30%;
    left: 67%;
    transform: translate(-50%, -50%);
    width: 0.5em;
    height: 0.5em;
    pointer-events: none;
  }
}

.quick-action-icon-wrap {
  display: flex;
  align-items: center;
  justify-content: center;

  svg {
    display: block;
  }
}
</style>