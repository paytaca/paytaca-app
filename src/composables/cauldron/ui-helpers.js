import { useQuasar } from "quasar";
import { useI18n } from "vue-i18n";
import { useStore } from "vuex";
import { useRoute, useRouter } from 'vue-router'
import { feeTiers } from 'src/wallet/cauldron/api'
import { computed } from "vue";
import { getTokenImage, retryMarketTokenIcon } from "src/wallet/cashtokens";
import { loadWallet } from "src/wallet";
import { LibauthHDWallet } from "src/wallet/bch-libauth";
import { getWalletByNetwork } from "src/wallet/chipnet";
import { getExplorerAddressLink } from "src/utils/send-page-utils";

export function useCauldronValueFormatters() {
  const { t: $t } = useI18n()
  const $q = useQuasar()
  const $store = useStore()

  function formatAmount(amount, decimals) {
    if (!Number.isInteger(decimals) || decimals < 0 || decimals > 18) return '—'
    if (amount == null || amount === '' || amount === 0 || amount === 0n) return '0'
    if (typeof amount === 'number' && !Number.isInteger(amount)) return Number.isFinite(amount) ? (amount / 10 ** decimals).toFixed(decimals) : '—'
    if (typeof amount === 'number' && !Number.isSafeInteger(amount)) return '—'
    const raw = String(amount)
    if (!/^-?\d+$/.test(raw)) return '—'
    if (!decimals) return raw
    const digits = raw.replace('-', '').padStart(decimals + 1, '0')
    return (raw.startsWith('-') ? '-' : '') + digits.slice(0, -decimals) + '.' + digits.slice(-decimals)

  }

  /**
   * @param {Number | String} amount 
   * @param {import("src/wallet/cauldron/tokens").CauldronTokenData} tokenData 
   * @returns 
   */
  function formatTokenAmount(amount, tokenData) {
    const decimals = tokenData?.bcmr?.token?.decimals;
    return formatAmount(amount, decimals);
  }

  function formatDate(timestamp) {
    if (!timestamp) return ''
    const dateObj = new Date(timestamp * 1000)
    return new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'short' }).format(dateObj)
  }

  function formatAPY(apy) {
    if (apy === null || apy === undefined || isNaN(apy)) {
      return 'N/A'
    }
    if (apy < 0.01) {
      return '< 0.01%'
    }
    if (apy > 10000) {
      return '> 10,000%'
    }
    return `${apy.toFixed(2)}%`
  }

  function formatAmountChange(change) {
    if (!change) return '0'
    const num = Number(change) / (10 ** 8)
    const sign = num >= 0 ? '+' : ''
    return `${sign}${num.toFixed(8)}`
  }

  /**
   * 
   * @param {Number | String} change 
   * @param {import("src/wallet/cauldron/tokens").CauldronTokenData} tokenData 
   * @returns 
   */
  function formatTokenAmountChange(change, tokenData) {
    if (!change || !tokenData) return '0'
    const value = formatAmount(change, tokenData?.bcmr?.token?.decimals)
    return value.startsWith('-') || value === '—' ? value : '+' + value
  }

  function onImgError(event, category) {
    retryMarketTokenIcon(event, category)
  }

  function copyTxid(txid) {
    if (!txid) return;
    navigator.clipboard.writeText(txid).then(() => {
      $q.notify({
        color: 'blue-9',
        message: $t('TransactionIdCopied'),
        icon: 'mdi-clipboard-check',
        timeout: 2000
      });
    });
  }

  function getAddressExplorerLink(address) {
    if (!address) return
    return getExplorerAddressLink(address)
  }


  async function loadWalletForTrade() {
    const walletIndex = $store.getters['global/getWalletIndex']
    const isChipnet = $store.getters['global/isChipnet']
    if (isChipnet) throw new Error('DEX liquidity is available on mainnet only')
    const wallet = await loadWallet('mainnet', walletIndex)
    if ($store.getters['global/isChipnet'] || $store.getters['global/getWalletIndex'] !== walletIndex) throw new Error('Active wallet changed')
    /** @type {import("src/wallet/bch").BchWallet} */
    const bchWallet = getWalletByNetwork(wallet, 'bch');

    const libuathWallet = new LibauthHDWallet(
      bchWallet.mnemonic,
      bchWallet.derivationPath,
      'mainnet',
    )
    return {bchWallet, libuathWallet}
  }


  return {
    // Value formatters
    formatAmount,
    formatTokenAmount,
    formatDate,
    formatAPY,
    formatAmountChange,
    formatTokenAmountChange,

    // Image handling
    getTokenImage,
    onImgError,

    // UI Utility
    copyTxid,
    getAddressExplorerLink,

    // Wallet loader
    loadWalletForTrade,
  }
}
export function usePoolMarket (creating = false) {
  const route = useRoute()
  const router = useRouter()
  const store = useStore()
  const chipnet = computed(() => store.getters['global/isChipnet'])
  const dex = computed({
    get: () => chipnet.value || route.query.dex === 'cauldron' ? 'cauldron' : 'guanaco',
    set: value => router.replace({ query: { ...route.query, dex: value, feeLevel: undefined } })
  })
  const feeLevel = computed({
    get: () => feeTiers.find(t => String(t.value) === route.query.feeLevel)?.value ?? (creating ? 2 : null),
    set: value => router.replace({ query: { ...route.query, feeLevel: value == null ? undefined : String(value) } })
  })
  return { dex, feeLevel, feeTiers, chipnet }
}
