import { boot } from 'quasar/wrappers'
import DOMPurify from 'dompurify'

/**
 * Sanitizes an HTML string so it is safe to render through `v-html`.
 *
 * @param {*} dirty - untrusted HTML (backend or user supplied)
 * @param {Object} [config] - optional DOMPurify config override
 * @returns {String}
 */
export function sanitizeHtml(dirty, config) {
  if (dirty == null) return ''
  return DOMPurify.sanitize(String(dirty), config)
}

export default boot(({ app }) => {
  app.config.globalProperties.$sanitizeHtml = sanitizeHtml
  app.provide('$sanitizeHtml', sanitizeHtml)
})
