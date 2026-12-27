/**
 * Debug-gated logger. Logs are emitted only when the CARD_DEBUG environment
 * variable is set (e.g. CARD_DEBUG=1 in .env.local) or when running in
 * development mode. In production builds without the flag, all calls are
 * no-ops with zero runtime overhead.
 */
const isDebug = process.env.CARD_DEBUG === '1' || process.env.NODE_ENV === 'development'

export const cardLogger = {
  log: isDebug ? console.log.bind(console) : () => {},
  warn: isDebug ? console.warn.bind(console) : () => {},
  error: console.error.bind(console), // errors always surfaced
}

const WALLET_DIAGNOSTICS_KEY = 'wallet-diagnostics'
const WALLET_DIAGNOSTICS_LIMIT = 50
const DIAGNOSTIC_DETAIL_KEYS = new Set([
  'platform',
  'status',
  'reason',
  'source',
  'issues',
  'migrations',
  'recovered',
  'failed',
  'migrated',
  'count',
  'hashedCount',
  'legacyCount',
  'errorCount',
  'schemaVersion',
  'backupSchemaVersion'
])
const DIAGNOSTIC_CODE_PATTERN = /^[a-z0-9_.:-]{1,64}$/i

function getDiagnosticsStorage () {
  try {
    if (typeof globalThis === 'undefined' || !globalThis.localStorage) return null
    return globalThis.localStorage
  } catch {
    return null
  }
}

function sanitizeDiagnosticDetail (key, value) {
  if (!DIAGNOSTIC_DETAIL_KEYS.has(key)) return undefined
  if (typeof value === 'boolean' || value === null) return value
  if (typeof value === 'number') return Number.isFinite(value) ? value : undefined
  if (typeof value === 'string') {
    return DIAGNOSTIC_CODE_PATTERN.test(value) ? value.slice(0, 64) : undefined
  }
  if (Array.isArray(value)) {
    const safe = value
      .filter(item => typeof item === 'string' && DIAGNOSTIC_CODE_PATTERN.test(item))
      .map(item => item.slice(0, 64))
      .slice(0, 10)
    return safe.length > 0 ? safe : undefined
  }
  return undefined
}

export function recordWalletDiagnostic (event, details = {}) {
  if (typeof event !== 'string' || !DIAGNOSTIC_CODE_PATTERN.test(event)) return null
  const entry = {
    event: event.slice(0, 64),
    at: new Date().toISOString()
  }
  if (details && typeof details === 'object') {
    for (const key of Object.keys(details)) {
      const value = sanitizeDiagnosticDetail(key, details[key])
      if (value !== undefined) entry[key] = value
    }
  }

  try {
    console.warn('[WalletDiagnostics]', entry)
  } catch {}

  const storage = getDiagnosticsStorage()
  if (!storage) return entry
  try {
    let events = []
    const raw = storage.getItem(WALLET_DIAGNOSTICS_KEY)
    if (raw) {
      const parsed = JSON.parse(raw)
      if (Array.isArray(parsed)) events = parsed
    }
    events.push(entry)
    if (events.length > WALLET_DIAGNOSTICS_LIMIT) {
      events = events.slice(events.length - WALLET_DIAGNOSTICS_LIMIT)
    }
    storage.setItem(WALLET_DIAGNOSTICS_KEY, JSON.stringify(events))
  } catch {
    // Diagnostics must never interfere with wallet startup or recovery.
  }
  return entry
}

export function getWalletDiagnostics (storage) {
  const target = storage || getDiagnosticsStorage()
  if (!target) return []
  try {
    const raw = target.getItem(WALLET_DIAGNOSTICS_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}
