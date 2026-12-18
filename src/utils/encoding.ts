const HTML_ESCAPE_MAP: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;'
}

/**
 * Escapes a value for interpolation into an HTML string that will be rendered
 * through `v-html`. Use for any backend or user supplied text.
 *
 * @param {*} value
 * @returns {String}
 */
export function escapeHtml(value: unknown): string {
  if (value == null) return ''
  return String(value).replace(/[&<>"']/g, char => HTML_ESCAPE_MAP[char]!)
}

function utf8ToBase64 (value: string): string {
  const bytes = new TextEncoder().encode(value)
  let binary = ''
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]!)
  }
  return btoa(binary)
}

/**
 * Converts a backend supplied icon into a URL that is safe to bind to `<img src>`.
 *
 * SVG delivered as markup must never be rendered as markup: it is re-encoded as a
 * base64 data URL, which the `<img>` context renders as an image and never executes,
 * so `<script>`, `onload=` and friends are inert instead of needing to be stripped.
 *
 * @param {*} icon - SVG markup, an http(s) URL or an image data URL
 * @returns {String} a URL for `src`, or '' for anything unrecognised
 */
export function iconSrc (icon: unknown): string {
  if (icon == null) return ''
  const value = String(icon).trim()
  if (!value) return ''
  if (value.startsWith('<svg') || value.startsWith('<?xml')) {
    return 'data:image/svg+xml;base64,' + utf8ToBase64(value)
  }
  if (/^data:image\//i.test(value)) return value
  if (/^https?:\/\//i.test(value)) return value
  return ''
}

const SAFE_HREF_PROTOCOLS = ['http:', 'https:', 'mailto:', 'tel:']

export function safeHref (value: unknown, allowedProtocols: string[] = SAFE_HREF_PROTOCOLS): string {
  if (value == null) return ''
  const raw = String(value).trim()
  if (!raw) return ''

  let parsed
  try {
    parsed = new URL(raw)
  } catch {
    return ''
  }

  if (!allowedProtocols.includes(parsed.protocol)) return ''
  const rest = raw.slice(parsed.protocol.length).replace(/^\/+/, '').trim()
  if (!rest) return ''

  return parsed.href
}

export function hexToBytes(hex: string): Uint8Array {
  const bytes = new Uint8Array(hex.length / 2)
  for (let i = 0; i < hex.length; i += 2) {
    bytes[i / 2] = parseInt(hex.substring(i, i + 2), 16)
  }
  return bytes
}

export function bytesToHex(bytes: ArrayLike<number> | null | undefined): string {
  if (bytes == null) return ''
  let hex = ''
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i]!.toString(16).padStart(2, '0')
  }
  return hex
}

// crypto.randomUUID is unavailable on some older WebViews; fall back to
// getRandomValues and format the bytes as a UUID v4-shaped string.
export function randomUUID(): string {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID()
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  bytes[6] = (bytes[6]! & 0x0f) | 0x40
  bytes[8] = (bytes[8]! & 0x3f) | 0x80
  const hex = bytesToHex(bytes)
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

export function uint8ArrayToBase64(uint8Array: Uint8Array): string {
  let binary = '';
  const len = uint8Array.byteLength;
  for (let i = 0; i < len; i++) {
    binary += String.fromCharCode(uint8Array[i]!);
  }
  return btoa(binary);
}

export function base64ToUint8Array(base64: string): Uint8Array {
  const binary = atob(base64);
  const len = binary.length;
  const uint8Array = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    uint8Array[i] = binary.charCodeAt(i);
  }
  return uint8Array;
}