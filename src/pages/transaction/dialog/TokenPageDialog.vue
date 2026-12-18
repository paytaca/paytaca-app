<template>
  <q-dialog
    ref="dialog"
    maximized
    persistent
    transition-show="slide-up"
    transition-hide="slide-down"
    @hide="onHide"
  >
    <q-card class="tpe-card" :class="getDarkModeClass(darkMode)">
      <div class="tpe-header">
        <q-btn
          flat
          round
          dense
          icon="arrow_back"
          color="primary"
          :aria-label="$t('Back', {}, 'Back')"
          @click="close"
        />
        <div class="tpe-title">{{ title }}</div>
        <q-btn
          flat
          round
          dense
          icon="refresh"
          color="primary"
          :aria-label="$t('Refresh', {}, 'Refresh')"
          :disable="loading || noExtension"
          @click="load"
        />
      </div>

      <div class="tpe-body">
        <div v-if="loading" class="tpe-state">
          <q-spinner color="primary" size="32px" />
          <div class="tpe-state-text">{{ $t('LoadingTokenPage', {}, 'Loading token page…') }}</div>
        </div>

        <div v-else-if="error" class="tpe-state">
          <q-icon name="error_outline" size="40px" color="grey-5" />
          <div class="tpe-state-text">{{ errorMessage }}</div>
          <q-btn
            outline
            no-caps
            color="primary"
            class="q-mt-md"
            :label="$t('TryAgain', {}, 'Try again')"
            @click="load"
          />
        </div>

        <div v-else-if="noExtension" class="tpe-state">
          <q-icon name="article" size="40px" color="grey-5" />
          <div class="tpe-state-text">
            {{ $t('NoTokenPageAvailable', {}, 'This token does not have a token page.') }}
          </div>
        </div>

        <template v-else>
          <div class="tpe-content" v-html="safeHtml" @click="onContentClick" />
          <div v-if="dataSourceHost" class="tpe-footer">
            {{ $t('TokenPageContentFrom', {}, 'Content provided by') }}
            <span class="tpe-source">{{ dataSourceHost }}</span>
          </div>
        </template>
      </div>
    </q-card>
  </q-dialog>
</template>

<script>
import { Browser } from '@capacitor/browser'
import { getDarkModeClass } from 'src/utils/theme-darkmode-utils'
import { sanitizeHtml } from 'src/boot/sanitize-html'
import { getBcmrBackend } from 'src/wallet/cashtokens'
import { renderTokenPage, TOKEN_PAGE_EXTENSION_ID, TOKEN_PAGE_SANITIZE_CONFIG } from 'src/wallet/token-page'

const ERROR_MESSAGES = {
  EXTENSION_INVALID: 'This token page definition is invalid.',
  VERSION_UNSUPPORTED: 'This token page uses an unsupported version.',
  DATA_SOURCE_INVALID: 'This token page has an invalid data source.',
  DATA_SOURCE_UNRESOLVED: 'This token page data source could not be resolved.',
  DESTINATION_BLOCKED: 'This token page uses a data source that is not allowed.',
  TRANSPORT_ERROR: 'The token page data could not be loaded.',
  RESPONSE_TOO_LARGE: 'The token page data is too large to display.',
  JSON_INVALID: 'The token page data is not valid JSON.',
  JSON_DUPLICATE_KEY: 'The token page data contains duplicate fields.',
  SCHEMA_INVALID: 'This token page has an invalid data schema.',
  SCHEMA_REMOTE_REF: 'This token page schema references remote data.',
  SCHEMA_VALIDATION: 'The token page data does not match its schema.',
  TEMPLATE_INVALID: 'This token page template is invalid.',
  TEMPLATE_RAW_HTML: 'This token page contains unsupported HTML.',
  INTERPOLATION_INVALID: 'This token page has an invalid data reference.',
  LIMIT_EXCEEDED: 'This token page exceeds the allowed size.',
}

export default {
  name: 'TokenPageDialog',
  emits: ['hide'],
  data () {
    return {
      asset: null,
      assetName: '',
      metadataName: '',
      html: '',
      loading: false,
      noExtension: false,
      error: null,
      dataSourceHost: '',
      loadId: 0,
    }
  },
  computed: {
    darkMode () {
      return this.$store.getters['darkmode/getStatus']
    },
    title () {
      return this.metadataName || this.assetName || this.$t('TokenPage', {}, 'Token Page')
    },
    safeHtml () {
      return this.html ? sanitizeHtml(this.html, TOKEN_PAGE_SANITIZE_CONFIG) : ''
    },
    errorMessage () {
      return ERROR_MESSAGES[this.error?.code] ||
        this.$t('TokenPageUnavailable', {}, 'This token page cannot be displayed.')
    },
  },
  methods: {
    getDarkModeClass,
    show (asset) {
      this.asset = asset
      this.assetName = typeof asset?.name === 'string' ? asset.name : ''
      this.reset()
      this.$refs.dialog.show()
      this.load()
    },
    close () {
      this.$refs.dialog.hide()
    },
    reset () {
      this.metadataName = ''
      this.html = ''
      this.noExtension = false
      this.error = null
      this.dataSourceHost = ''
    },
    async load () {
      const asset = this.asset
      if (!asset?.id?.startsWith?.('ct/')) {
        this.noExtension = true
        return
      }

      const loadId = ++this.loadId
      this.loading = true
      this.noExtension = false
      this.error = null
      this.html = ''
      this.dataSourceHost = ''

      try {
        const category = asset.id.slice(3)
        if (!/^[0-9a-f]{64}$/.test(category)) {
          this.noExtension = true
          return
        }
        const response = await getBcmrBackend().get(`tokens/${category}/`, { timeout: 10000 })
        if (loadId !== this.loadId) return

        const metadata = response?.data
        this.metadataName = typeof metadata?.name === 'string'
          ? metadata.name
          : typeof metadata?.token?.name === 'string' ? metadata.token.name : ''

        const extension = metadata?.extensions?.[TOKEN_PAGE_EXTENSION_ID]
        if (extension === undefined) {
          this.noExtension = true
          return
        }

        const result = await renderTokenPage(extension, { category }, { authorized: true })
        if (loadId !== this.loadId) return

        this.html = result.html
        this.dataSourceHost = new URL(result.dataSource).hostname
      } catch (error) {
        if (loadId !== this.loadId) return
        if (error?.response?.status === 404) {
          this.noExtension = true
          return
        }
        console.warn('[TokenPage] Unable to render token page', error)
        this.error = error
      } finally {
        if (loadId === this.loadId) this.loading = false
      }
    },
    async onContentClick (event) {
      const anchor = event.target?.closest?.('a')
      if (!anchor) return
      event.preventDefault()
      const href = anchor.getAttribute('href') || ''
      if (!/^https:\/\//i.test(href)) return
      try {
        await Browser.open({ url: href })
      } catch {
        window.open(href, '_blank', 'noopener,noreferrer')
      }
    },
    onHide () {
      this.loadId += 1
      this.loading = false
      this.$emit('hide')
    },
  },
}
</script>

<style lang="scss" scoped>
.tpe-card {
  height: 100%;
  max-height: 100vh;
  width: 100%;
  max-width: none;
  border-radius: 0;
  display: flex;
  flex-direction: column;
  background: #f7f8fa;
  color: #1f2937;

  &.dark {
    background: #121212;
    color: #f4f4f5;
  }
}

.tpe-header {
  flex: 0 0 auto;
  display: grid;
  grid-template-columns: 48px 1fr 48px;
  align-items: center;
  min-height: 56px;
  padding-top: max(env(safe-area-inset-top, 0px), var(--q-safe-area-top, 0px), var(--pt-android-statusbar, 0px));
  padding-left: 4px;
  padding-right: 4px;
  border-bottom: 1px solid rgba(128, 128, 128, 0.22);
  background: inherit;
}

.tpe-title {
  min-width: 0;
  padding: 0 8px;
  font-size: 18px;
  font-weight: 700;
  line-height: 1.2;
  text-align: center;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.tpe-body {
  flex: 1 1 auto;
  width: 100%;
  max-width: 760px;
  margin: 0 auto;
  padding: 16px 18px max(24px, env(safe-area-inset-bottom, 0px));
  overflow-y: auto;
  -webkit-overflow-scrolling: touch;
}

.tpe-state {
  min-height: 50vh;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  text-align: center;
  padding: 24px;
}

.tpe-state-text {
  font-size: 15px;
  line-height: 1.45;
  opacity: 0.8;
  max-width: 320px;
}

.tpe-content {
  overflow-wrap: anywhere;
  font-size: 15px;
  line-height: 1.65;

  :deep(h1),
  :deep(h2),
  :deep(h3),
  :deep(h4),
  :deep(h5),
  :deep(h6) {
    margin: 1.1em 0 0.45em;
    line-height: 1.25;
    font-weight: 700;
  }

  :deep(h1) { font-size: 26px; }
  :deep(h2) { font-size: 22px; }
  :deep(h3) { font-size: 19px; }
  :deep(h4) { font-size: 17px; }
  :deep(h5) { font-size: 15px; }
  :deep(h6) { font-size: 14px; }

  :deep(p) {
    margin: 0 0 0.85em;
  }

  :deep(ul),
  :deep(ol) {
    margin: 0 0 0.85em;
    padding-left: 1.4em;
  }

  :deep(li) {
    margin: 0.25em 0;
  }

  :deep(blockquote) {
    margin: 0 0 0.85em;
    padding: 0.1em 0 0.1em 1em;
    border-left: 3px solid var(--q-primary);
    opacity: 0.85;
  }

  :deep(hr) {
    margin: 1.2em 0;
    border: 0;
    border-top: 1px solid rgba(128, 128, 128, 0.3);
  }

  :deep(code) {
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: 0.9em;
    padding: 0.12em 0.3em;
    border-radius: 4px;
    background: rgba(128, 128, 128, 0.16);
  }

  :deep(pre) {
    margin: 0 0 0.85em;
    padding: 12px;
    overflow-x: auto;
    border-radius: 8px;
    background: rgba(128, 128, 128, 0.12);
  }

  :deep(pre code) {
    padding: 0;
    background: transparent;
    white-space: pre;
  }

  :deep(a) {
    color: var(--q-primary);
    text-decoration: underline;
    text-underline-offset: 2px;
  }
}

.tpe-footer {
  margin-top: 28px;
  padding-top: 14px;
  border-top: 1px solid rgba(128, 128, 128, 0.22);
  font-size: 11px;
  line-height: 1.4;
  text-align: center;
  opacity: 0.65;
}

.tpe-source {
  font-weight: 600;
}
</style>
