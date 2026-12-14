import html2canvas from 'html2canvas'
import { Capacitor } from '@capacitor/core'
import SaveToGallery from 'src/utils/save-to-gallery'

const MAX_IMAGE_BYTES = 300000

const canvasToBlob = async (canvas, mimeType, quality) => {
  try {
    return await new Promise(resolve => canvas.toBlob(resolve, mimeType, quality))
  } catch {
    return null
  }
}

const canvasToPngBlob = async (canvas) => {
  const blob = await canvasToBlob(canvas, 'image/png')
  if (blob) return blob
  try {
    const dataUrl = canvas.toDataURL('image/png')
    const byteString = atob(dataUrl.split(',')[1])
    const buffer = new Uint8Array(byteString.length)
    for (let i = 0; i < byteString.length; i++) buffer[i] = byteString.charCodeAt(i)
    return new Blob([buffer], { type: 'image/png' })
  } catch {
    return null
  }
}

const resizeCanvas = (canvas, maxDimension) => {
  const ratio = Math.min(maxDimension / canvas.width, maxDimension / canvas.height, 1)
  const resized = document.createElement('canvas')
  resized.width = Math.floor(canvas.width * ratio)
  resized.height = Math.floor(canvas.height * ratio)
  const ctx = resized.getContext('2d')
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(canvas, 0, 0, resized.width, resized.height)
  return resized
}

const compressCanvasImage = async (canvas, maxDimension = 1600) => {
  let blob = await canvasToPngBlob(canvas)
  if (blob && blob.size > MAX_IMAGE_BYTES) {
    blob = await canvasToBlob(canvas, 'image/jpeg', 0.92)
  }
  if (blob && blob.size > MAX_IMAGE_BYTES) {
    const resized = resizeCanvas(canvas, maxDimension)
    blob = await canvasToBlob(resized, 'image/jpeg', 0.90) || blob
    if (blob && blob.size > MAX_IMAGE_BYTES) blob = await canvasToBlob(resized, 'image/jpeg', 0.82) || blob
    if (blob && blob.size > MAX_IMAGE_BYTES) blob = await canvasToBlob(resized, 'image/jpeg', 0.74) || blob
  }
  if (blob && blob.size > MAX_IMAGE_BYTES) {
    blob = await canvasToBlob(resizeCanvas(canvas, 1600), 'image/jpeg', 0.90) || blob
  }
  if (blob && blob.size > MAX_IMAGE_BYTES) {
    blob = await canvasToBlob(resizeCanvas(canvas, 1400), 'image/jpeg', 0.88) || blob
  }
  return blob
}

const blobToBase64 = (blob) => new Promise((resolve, reject) => {
  const reader = new FileReader()
  reader.onload = () => {
    try {
      if (typeof reader.result !== 'string') return reject(new Error('FileReader result is not a string'))
      const data = reader.result.split(',')[1]
      if (!data) return reject(new Error('Failed to extract base64 data'))
      resolve(data)
    } catch (error) {
      reject(error)
    }
  }
  reader.onerror = event => reject(reader.error || event)
  reader.onabort = () => reject(new Error('FileReader aborted'))
  reader.readAsDataURL(blob)
})

const withImageExtension = (filename, blob) => {
  const extension = blob.type === 'image/png' ? 'png' : 'jpg'
  const base = String(filename || 'image').replace(/\.(png|jpe?g)$/i, '')
  return `${base}.${extension}`
}

// Quasar v2 dark-mode shadows compute to color-mix()/color(srgb ...), which
// html2canvas cannot parse. Box shadows are irrelevant in a flat export, so
// drop them wherever they use an unsupported color function.
const stripUnsupportedShadows = (cloneDocument) => {
  const getStyle = element => {
    const view = element.ownerDocument?.defaultView
    return view ? view.getComputedStyle(element) : null
  }
  cloneDocument.querySelectorAll('*').forEach(element => {
    const shadow = getStyle(element)?.boxShadow
    if (shadow && shadow !== 'none' && /color\(|color-mix\(/.test(shadow)) {
      element.style.boxShadow = 'none'
    }
  })
}

export async function captureElementAsImage (element, options = {}) {
  if (!element) throw new Error('Element not found')
  const width = element.offsetWidth
  const height = element.offsetHeight
  if (!width || !height) throw new Error('Element has zero dimensions')

  const { maxDimension = 1600, ...html2canvasOptions } = options
  const userOnclone = options.onclone
  const canvas = await html2canvas(element, {
    backgroundColor: '#ffffff',
    scale: 4,
    logging: false,
    useCORS: true,
    allowTaint: true,
    windowWidth: width,
    windowHeight: height,
    ...html2canvasOptions,
    onclone: (cloneDocument) => {
      stripUnsupportedShadows(cloneDocument)
      if (userOnclone) userOnclone(cloneDocument)
    }
  })

  return await compressCanvasImage(canvas, maxDimension)
}

export async function saveImageBlob (blob, filename) {
  const safeFilename = withImageExtension(filename, blob)

  if (Capacitor.getPlatform() !== 'web') {
    const base64Data = await blobToBase64(blob)
    await SaveToGallery.saveImage({ base64Data, filename: safeFilename })
    return 'gallery'
  }

  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = safeFilename
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)
  return 'download'
}

export async function exportElementAsImage (element, { filename, ...options } = {}) {
  const blob = await captureElementAsImage(element, options)
  if (!blob) throw new Error('Image export returned no data')
  return await saveImageBlob(blob, filename)
}
