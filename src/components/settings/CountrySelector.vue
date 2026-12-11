<template>
  <q-btn 
    flat 
    align="left" 
    padding="0px"
    @click="openCountryDialog"
    class="full-width"
  >
    <span class="pt-label" :class="getDarkModeClass(darkMode)">{{ currentCountry }}</span>
    <q-icon name="arrow_drop_down"/>
  </q-btn>
</template>

<script>
import { getDarkModeClass } from 'src/utils/theme-darkmode-utils'
import CountryListDialog from './dialogs/CountryListDialog.vue'
import { supportedLangs } from '../../i18n'

export default {
  props: {
    darkMode: {
      type: Boolean,
      default: false
    },
    // Added changes that allows country selector to be used on other pages/components other than settings page.   
    // updateStore: Dictates if it will update store global country on country select 
    updateStore: {
      type: Boolean,
      default: true
    },        
    // country: displays as current country if not null
    country: {
      type: Object,
      default: null
    }
  },
  computed: {
    currentCountry () {
      return this.country?.name || this.$store.getters['global/country'].name
    },
    currencyOptions () {
      return this.$store.getters['market/currencyOptions']
    }
  },
  methods: {
    getDarkModeClass,
    openCountryDialog () {
      const vm = this
      this.$q.dialog({
        component: CountryListDialog
      })
      .onOk(selectedCountry => {
        this.$emit('country-selected', selectedCountry)
        
        if (!this.updateStore) return
        
        // Map language code to i18n locale
        // For denomination/number formatting, we use simple codes like 'en', 'ar'
        // For i18n translations, we need to map to available locales
        const languageCode = selectedCountry.language
        let i18nLocale = languageCode
        
        // Map simple language codes to available i18n locales
        if (languageCode === 'en') {
          i18nLocale = 'en-us'
        } else if (languageCode === 'zh') {
          // For Chinese, default to simplified if not specified
          i18nLocale = 'zh-cn'
        } else if (languageCode === 'es') {
          i18nLocale = 'es'
        } else if (languageCode === 'pt') {
          i18nLocale = 'pt'
        } else if (languageCode === 'ar') {
          i18nLocale = 'ar'
        } else if (languageCode === 'de') {
          i18nLocale = 'de'
        } else if (languageCode === 'fr') {
          i18nLocale = 'fr'
        }
        
        // Verify the locale exists in supportedLangs, otherwise default to en-us
        let language = Object.keys(supportedLangs).filter(langCode => langCode === i18nLocale)
        if (language.length === 0) {
          language = ['en-us']
        }
        this.$i18n.locale = language[0]
        vm.$store.commit('global/setLanguage', language[0])
        vm.$store.commit('global/setCountry', {
          country: selectedCountry,
          denomination: this.$store.getters['global/denomination']
        })

        let currency = vm.currencyOptions.filter(o => o.symbol === selectedCountry.currency)

        if (currency.length !== 0) {
          currency = currency[0]
          vm.$store.commit('market/updateSelectedCurrency', currency)
          vm.$store.commit('global/setCurrency', currency)
        } else if (selectedCountry.currency) {
          // Currency not in options list, but country has a currency defined
          // Use setSelectedCurrency to set it anyway (without validation)
          // The currency name will just be the currency code for now
          const fallbackCurrency = {
            symbol: selectedCountry.currency,
            name: selectedCountry.currency
          }
          vm.$store.commit('market/setSelectedCurrency', fallbackCurrency)
          vm.$store.commit('global/setCurrency', fallbackCurrency)
        }
        
        // Persist preferences to backend if wallet hash exists
        vm.$store.dispatch('global/saveWalletPreferences').catch(() => {
          // Silently fail if wallet hash doesn't exist yet (e.g., during registration)
        })
      })
    }
  }
}
</script>
