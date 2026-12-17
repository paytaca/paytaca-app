<template>
  <div id="app-container" class="debug-page in-app-browser-page sticky-header-container" :class="getDarkModeClass(darkMode)">
    <template v-if="!currentUrl">
      <header-nav
        :title="$t('InAppBrowser', {}, 'In-App Browser')"
        backnavpath="/apps/debug"
        class="header-nav q-px-sm apps-header"
      />

      <div class="browser-toolbar q-pa-md">
      <q-card class="debug-card" :class="getDarkModeClass(darkMode)">
        <q-card-section>
          <div class="text-caption q-mb-md" :class="darkMode ? 'text-grey-6' : 'text-grey-7'">
            {{ $t('InAppBrowserDescription', {}, 'Load a URL in an in-app browser') }}
          </div>
          <div class="row q-col-gutter-sm">
            <div class="col">
              <q-input
                v-model="urlInput"
                :label="$t('EnterUrl', {}, 'Enter URL')"
                filled
                dense
                :class="getDarkModeClass(darkMode)"
                @keyup.enter="loadUrl"
              />
            </div>
            <div class="col-auto">
              <q-btn
                color="primary"
                :label="$t('Load', {}, 'Load')"
                :disable="!urlInput || !urlInput.trim()"
                @click="loadUrl"
                class="full-height"
              />
            </div>
          </div>
        </q-card-section>
      </q-card>
      </div>
    </template>

    <div v-else class="browser-container">
      <div class="browser-header bg-grad" :style="browserHeaderStyle">
        <div class="row items-center no-wrap q-px-md q-py-sm">
          <q-btn
            flat
            round
            dense
            icon="arrow_back"
            color="white"
            @click="closeBrowser"
          >
            <q-tooltip>{{ $t('Back') }}</q-tooltip>
          </q-btn>
          <div class="col text-center text-white text-caption ellipsis q-mx-sm">{{ currentUrl }}</div>
          <q-btn
            flat
            round
            dense
            icon="close"
            color="white"
            @click="exitBrowser"
          >
            <q-tooltip>{{ $t('Close') }}</q-tooltip>
          </q-btn>
        </div>
      </div>

      <div class="browser-content-container">
        <iframe
          :key="loadCount"
          :src="currentUrl"
          class="browser-iframe"
          frameborder="0"
          allow="geolocation"
          sandbox="allow-scripts allow-popups allow-forms allow-modals allow-downloads"
          referrerpolicy="no-referrer"
          allowtransparency="true"
          scrolling="auto"
          @load="onIframeLoad"
        ></iframe>

        <div v-if="loading" class="loading-overlay">
          <q-spinner-dots color="primary" size="50px" />
          <div class="text-caption q-mt-md" :class="darkMode ? 'text-grey-5' : 'text-grey-7'">
            {{ $t('Loading content...') }}
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script>
import headerNav from 'src/components/header-nav'
import { getDarkModeClass } from 'src/utils/theme-darkmode-utils'

export default {
  name: 'InAppBrowserLoader',
  components: {
    headerNav
  },
  data () {
    return {
      urlInput: '',
      currentUrl: '',
      loading: false,
      loadCount: 0
    }
  },
  computed: {
    darkMode () {
      return this.$store.getters['darkmode/getStatus']
    },
    browserHeaderStyle () {
      const isNativeMobile = this.$q.platform.is.ios || this.$q.platform.is.android
      if (!isNativeMobile) return {}

      const safeTop = 'max(env(safe-area-inset-top, 0px), var(--q-safe-area-top, 0px), var(--safe-area-inset-top, 0px), var(--pt-android-statusbar, 0px))'
      return {
        paddingTop: safeTop,
        boxSizing: 'border-box'
      }
    }
  },
  methods: {
    getDarkModeClass,
    normalizeUrl (value) {
      const trimmed = (value || '').trim()
      if (!trimmed) return null
      if (/[\u0000-\u001F\u007F]/.test(trimmed)) return null

      const hasScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)
      const path = hasScheme ? trimmed : trimmed.replace(/^\/\//, '')
      const candidate = hasScheme ? trimmed : `https://${path}`

      try {
        const parsed = new URL(candidate)
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null
        if (!parsed.hostname) return null
        if (parsed.username || parsed.password) return null
        if (parsed.origin === window.location.origin) return null
        return parsed.href
      } catch {
        return null
      }
    },
    loadUrl () {
      const url = this.normalizeUrl(this.urlInput)
      if (!url) {
        this.$q.notify({
          type: 'error',
          message: this.$t('InvalidUrl', {}, 'Invalid URL'),
          timeout: 5000
        })
        return
      }

      this.currentUrl = url
      this.loading = true
      this.loadCount++
    },
    onIframeLoad () {
      this.loading = false
    },
    closeBrowser () {
      this.currentUrl = ''
      this.loading = false
    },
    exitBrowser () {
      this.closeBrowser()
      this.$router.push('/apps/debug')
    }
  }
}
</script>

<style scoped lang="scss">
.in-app-browser-page {
  min-height: 100vh;
}

.browser-toolbar {
  flex-shrink: 0;
}

.browser-container {
  position: fixed;
  inset: 0;
  z-index: 1000;
  width: 100vw;
  height: 100vh;
  height: 100dvh;
  display: flex;
  flex-direction: column;
  background-color: #f5f5f5;

  .dark & {
    background-color: #121212;
  }
}

.browser-header {
  flex-shrink: 0;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.15);

  .dark & {
    box-shadow: 0 2px 12px rgba(0, 0, 0, 0.3);
  }
}

.browser-content-container {
  flex: 1;
  min-height: 0;
  position: relative;
  overflow: hidden;
  background-color: #ffffff;

  .dark & {
    background-color: #121212;
  }
}

.browser-iframe {
  width: 100%;
  height: 100%;
  border: none;
  display: block;
}

.loading-overlay {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  background-color: rgba(255, 255, 255, 0.9);
  z-index: 50;

  .dark & {
    background-color: rgba(18, 18, 18, 0.9);
  }
}

.debug-card {
  border-radius: 8px;
}

.debug-card.dark {
  background: rgba(255, 255, 255, 0.05);
  border: 1px solid rgba(255, 255, 255, 0.1);
}

.debug-card.light {
  background: #ffffff;
  border: 1px solid rgba(0, 0, 0, 0.1);
}
</style>
