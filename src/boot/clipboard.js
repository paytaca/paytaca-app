import { boot } from 'quasar/wrappers'
import { Capacitor } from '@capacitor/core'
import { Clipboard } from '@capacitor/clipboard'

function copyWithTextarea (text) {
  const dialogs = document.querySelectorAll('.q-dialog__inner')
  const container = document.activeElement?.closest('.q-dialog__inner') ??
    dialogs[dialogs.length - 1] ??
    document.body
  const textarea = document.createElement('textarea')
  textarea.value = text
  textarea.setAttribute('readonly', '')
  textarea.style.position = 'fixed'
  textarea.style.top = '0'
  textarea.style.left = '0'
  textarea.style.opacity = '0'
  container.appendChild(textarea)
  try {
    textarea.focus()
    textarea.select()
    textarea.setSelectionRange(0, text.length)
    if (!document.execCommand('copy')) throw new Error('Copy command was unsuccessful')
  } finally {
    textarea.remove()
  }
}

async function copyText (text) {
  if (text === null || text === undefined || text === '') {
    throw new Error('Nothing to copy')
  }
  const value = String(text)
  if (Capacitor.isNativePlatform()) {
    await Clipboard.write({ string: value })
    return
  }
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(value)
      return
    } catch {}
  }
  copyWithTextarea(value)
}

export default boot(({ app }) => {
  app.config.globalProperties.$copyText = copyText
  app.provide('$copyText', copyText)
})
