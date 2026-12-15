import { Parser } from 'commonmark'
import { Ajv2020 } from 'ajv/dist/2020.js'
import { Capacitor, CapacitorHttp } from '@capacitor/core'

export const TOKEN_PAGE_EXTENSION_ID = 'token-page'
// Keep in lockstep with the CHIP revision: bumping this changes the accepted extension contract.
export const SUPPORTED_TOKEN_PAGE_VERSIONS = Object.freeze(['0.1.0'])

export const TOKEN_PAGE_SANITIZE_CONFIG = Object.freeze({
  ALLOWED_TAGS: [
    'p', 'br', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
    'strong', 'em', 'ul', 'ol', 'li', 'blockquote',
    'hr', 'code', 'pre', 'a'
  ],
  ALLOWED_ATTR: ['href', 'title', 'rel', 'target', 'start'],
  ALLOWED_URI_REGEXP: /^https:/i,
})

export const DEFAULT_TOKEN_PAGE_LIMITS = Object.freeze({
  dataSourceUri: 4 * 1024,
  jsonSchema: 64 * 1024,
  markUp: 64 * 1024,
  response: 256 * 1024,
  timeoutMs: 10000,
  jsonDepth: 32,
  variableReferences: 512,
  renderedText: 512 * 1024,
})

const JSON_SCHEMA_DIALECT = 'https://json-schema.org/draft/2020-12/schema'
const MAX_SCHEMA_PATTERN_LENGTH = 1024
const SEMVER = /^(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/
const CATEGORY = /^[0-9a-f]{64}$/
const COMMITMENT = /^(?:[0-9a-f]{2}){0,40}$/
const PLACEHOLDER = /\{([^{}]*)\}/g
const VARIABLE_REFERENCE = /\{\{([A-Za-z_][A-Za-z0-9_-]*(?:\.[A-Za-z_][A-Za-z0-9_-]*)*)\}\}/g
const NUMBER = /-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?/y

export class TokenPageError extends Error {
  constructor (code, message) {
    super(`${code}: ${message}`)
    this.name = 'TokenPageError'
    this.code = code
  }
}

function fail (code, message) {
  throw new TokenPageError(code, message)
}

const encoder = new TextEncoder()
function byteLength (text) {
  return encoder.encode(text).byteLength
}

function isRecord (value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function resolveLimits (overrides = {}) {
  const limits = { ...DEFAULT_TOKEN_PAGE_LIMITS }
  for (const key of Object.keys(DEFAULT_TOKEN_PAGE_LIMITS)) {
    const value = overrides[key]
    if (value === undefined) continue
    if (!Number.isFinite(value) || value <= 0) {
      throw new TypeError(`limit ${key} must be a positive finite number`)
    }
    limits[key] = value
  }
  return limits
}

/**
 * Validates the BCMR `token-page` extension object and enforces its declared
 * size limits before parsing or fetching anything.
 */
export function parseTokenPageExtension (input, limits, supportedVersions = SUPPORTED_TOKEN_PAGE_VERSIONS) {
  if (!isRecord(input)) fail('EXTENSION_INVALID', 'extension must be an object')

  const { version, dataSource, dataTypes, markUp } = input
  if (typeof version !== 'string') fail('EXTENSION_INVALID', 'version must be a string')
  if (typeof dataSource !== 'string') fail('EXTENSION_INVALID', 'dataSource must be a string')
  if (typeof dataTypes !== 'string') fail('EXTENSION_INVALID', 'dataTypes must be a string')
  if (typeof markUp !== 'string') fail('EXTENSION_INVALID', 'markUp must be a string')
  if (!SEMVER.test(version)) fail('EXTENSION_INVALID', `version ${JSON.stringify(version)} is not semantic`)
  if (!supportedVersions.includes(version)) {
    fail('VERSION_UNSUPPORTED', `version ${version} is not supported`)
  }
  if (byteLength(dataSource) > limits.dataSourceUri) fail('LIMIT_EXCEEDED', 'dataSource is too large')
  if (byteLength(dataTypes) > limits.jsonSchema) fail('LIMIT_EXCEEDED', 'dataTypes is too large')
  if (byteLength(markUp) > limits.markUp) fail('LIMIT_EXCEEDED', 'markUp is too large')

  return { ...input, version, dataSource, dataTypes, markUp }
}

/**
 * Runs the CHIP-2026-12-TPE rendering pipeline. Nothing is fetched until the
 * extension, schema, template, destination, and user authorization all pass.
 */
export async function renderTokenPage (extensionInput, context = {}, options = {}) {
  const limits = resolveLimits(options.limits)
  const supportedVersions = options.supportedVersions ?? SUPPORTED_TOKEN_PAGE_VERSIONS
  const extension = parseTokenPageExtension(extensionInput, limits, supportedVersions)

  const schema = compileDataSchema(extension.dataTypes, limits)
  const template = parseMarkup(extension.markUp, limits)
  const dataSource = resolveDataSource(extension.dataSource, context, limits)

  let url
  try {
    url = new URL(dataSource)
  } catch {
    fail('DATA_SOURCE_INVALID', 'dataSource is not a valid URI')
  }
  assertPublicHttpsUrl(url)

  if (options.authorized !== true) {
    fail('CONSENT_REQUIRED', 'token page retrieval requires explicit user authorization')
  }

  const response = await requestTokenPageData(url.href, limits)
  if (response.status !== 200) {
    fail('TRANSPORT_ERROR', `data source returned HTTP ${response.status}`)
  }
  if (!isJsonMediaType(response.contentType)) {
    fail('TRANSPORT_ERROR', 'data source did not return JSON')
  }
  if (byteLength(response.body) > limits.response) {
    fail('RESPONSE_TOO_LARGE', 'response is too large')
  }

  const data = parseJsonStrict(response.body, { maxDepth: limits.jsonDepth })
  if (!schema.validate(data)) {
    fail('SCHEMA_VALIDATION', schema.error() || 'response does not match the schema')
  }

  return {
    html: renderMarkup(template, data, limits),
    dataSource: url.href,
    data,
    fetchedAt: new Date().toISOString(),
  }
}

async function requestTokenPageData (url, limits) {
  if (Capacitor.isNativePlatform()) {
    await assertNativeResponseSize(url, limits)
    let response
    try {
      response = await withTimeout(CapacitorHttp.get({
        url,
        headers: { Accept: 'application/json' },
        responseType: 'text',
        disableRedirects: true,
        connectTimeout: limits.timeoutMs,
        readTimeout: limits.timeoutMs,
      }), limits.timeoutMs)
    } catch {
      fail('TRANSPORT_ERROR', 'request failed')
    }
    const headers = normalizeHeaders(response?.headers)
    const body = typeof response?.data === 'string' ? response.data : JSON.stringify(response?.data ?? '')
    return { status: Number(response?.status), contentType: headers['content-type'] || null, body }
  }

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), limits.timeoutMs)
  try {
    let response
    try {
      response = await fetch(url, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        redirect: 'manual',
        signal: controller.signal,
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
      })
    } catch {
      fail('TRANSPORT_ERROR', 'request failed')
    }
    return {
      status: response.status,
      contentType: response.headers.get('content-type'),
      body: await readBoundedBody(response, limits.response),
    }
  } finally {
    clearTimeout(timer)
  }
}

async function assertNativeResponseSize (url, limits) {
  let response
  try {
    response = await withTimeout(CapacitorHttp.request({
      url,
      method: 'HEAD',
      headers: { Accept: 'application/json' },
      responseType: 'text',
      disableRedirects: true,
      connectTimeout: limits.timeoutMs,
      readTimeout: limits.timeoutMs,
    }), limits.timeoutMs)
  } catch {
    return
  }
  const declared = Number(normalizeHeaders(response?.headers)['content-length'])
  if (Number.isFinite(declared) && declared > limits.response) {
    fail('RESPONSE_TOO_LARGE', 'response is too large')
  }
}

function normalizeHeaders (headers) {
  const normalized = {}
  for (const [key, value] of Object.entries(headers || {})) {
    normalized[String(key).toLowerCase()] = value
  }
  return normalized
}

function withTimeout (promise, timeoutMs) {
  let timer
  const timeout = new Promise((resolve, reject) => {
    timer = setTimeout(() => reject(new TokenPageError('TRANSPORT_ERROR', 'request timed out')), timeoutMs)
  })
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer))
}

async function readBoundedBody (response, maxBytes) {
  if (!response.body) return ''
  const reader = response.body.getReader()
  const decoder = new TextDecoder('utf-8', { fatal: true })
  const chunks = []
  let received = 0
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      received += value.byteLength
      if (received > maxBytes) {
        await reader.cancel()
        fail('RESPONSE_TOO_LARGE', 'response is too large')
      }
      chunks.push(decoder.decode(value, { stream: true }))
    }
    chunks.push(decoder.decode())
    return chunks.join('')
  } catch (error) {
    if (error instanceof TokenPageError) throw error
    fail('TRANSPORT_ERROR', 'response read failed')
  }
}

function isJsonMediaType (contentType) {
  if (!contentType) return false
  const mediaType = contentType.split(';')[0].trim().toLowerCase()
  return mediaType === 'application/json' || mediaType.endsWith('+json')
}

function compileDataSchema (dataTypes, limits) {
  if (byteLength(dataTypes) > limits.jsonSchema) fail('LIMIT_EXCEEDED', 'schema is too large')

  let schema
  try {
    schema = parseJsonStrict(dataTypes, { maxDepth: limits.jsonDepth })
  } catch (error) {
    if (error instanceof TokenPageError) throw error
    fail('SCHEMA_INVALID', 'dataTypes is not valid JSON')
  }

  if (!isRecord(schema)) fail('SCHEMA_INVALID', 'schema root must be an object')
  if (schema.type !== 'object') fail('SCHEMA_INVALID', 'schema root must specify type object')
  if (schema.$schema !== undefined && schema.$schema !== JSON_SCHEMA_DIALECT) {
    fail('SCHEMA_INVALID', 'unsupported $schema')
  }
  assertNoRemoteReferences(schema)
  assertSafeSchemaPatterns(schema)

  const ajv = new Ajv2020({
    strict: false,
    allErrors: false,
    validateFormats: false,
    allowUnionTypes: true,
    logger: false,
  })

  let validate
  try {
    validate = ajv.compile(schema)
  } catch {
    fail('SCHEMA_INVALID', 'schema does not compile')
  }

  return {
    validate: data => validate(data),
    error: () => {
      const first = validate.errors?.[0]
      if (!first) return null
      return `${first.instancePath || '/'} ${first.message || 'failed validation'}`.trim()
    },
  }
}

function assertNoRemoteReferences (schema) {
  const stack = [schema]
  while (stack.length) {
    const value = stack.pop()
    if (Array.isArray(value)) {
      stack.push(...value)
      continue
    }
    if (!isRecord(value)) continue
    for (const keyword of ['$ref', '$dynamicRef']) {
      const reference = value[keyword]
      if (reference === undefined) continue
      if (typeof reference !== 'string' || !reference.startsWith('#')) {
        fail('SCHEMA_REMOTE_REF', `${keyword} must be a local reference`)
      }
    }
    stack.push(...Object.values(value))
  }
}

function assertSafeSchemaPatterns (schema) {
  const stack = [schema]
  while (stack.length) {
    const value = stack.pop()
    if (Array.isArray(value)) {
      stack.push(...value)
      continue
    }
    if (!isRecord(value)) continue
    if (typeof value.pattern === 'string') assertSafePattern(value.pattern)
    if (isRecord(value.patternProperties)) {
      for (const pattern of Object.keys(value.patternProperties)) assertSafePattern(pattern)
    }
    stack.push(...Object.values(value))
  }
}

function assertSafePattern (pattern) {
  if (pattern.length > MAX_SCHEMA_PATTERN_LENGTH) {
    fail('SCHEMA_INVALID', 'schema pattern is too long')
  }
  if (/\\[1-9]|\\k</.test(pattern)) {
    fail('SCHEMA_INVALID', 'schema pattern uses a backreference')
  }
  if (hasUnsafeQuantifiedGroup(pattern)) {
    fail('SCHEMA_INVALID', 'schema pattern can backtrack excessively')
  }
}

function hasUnsafeQuantifiedGroup (pattern) {
  const groups = []
  let inCharacterClass = false
  for (let index = 0; index < pattern.length; index += 1) {
    const character = pattern[index]
    if (character === '\\') {
      index += 1
      continue
    }
    if (inCharacterClass) {
      if (character === ']') inCharacterClass = false
      continue
    }
    if (character === '[') {
      inCharacterClass = true
      continue
    }
    if (character === '(') {
      let prefixLength = 0
      if (pattern[index + 1] === '?') {
        if (pattern[index + 2] === '<' && pattern[index + 3] !== '=' && pattern[index + 3] !== '!') {
          const close = pattern.indexOf('>', index + 3)
          if (close !== -1) prefixLength = close - index
        } else if (pattern[index + 2] === '<') {
          prefixLength = 3
        } else {
          prefixLength = 2
        }
      }
      index += prefixLength
      groups.push({ unsafe: false })
      continue
    }
    if (character === ')') {
      const group = groups.pop()
      if (!group) continue
      const quantifier = readQuantifier(pattern, index + 1)
      if (quantifier?.unbounded && group.unsafe) return true
      if (quantifier || group.unsafe) {
        const parent = groups[groups.length - 1]
        if (parent) parent.unsafe = true
      }
      continue
    }
    const group = groups[groups.length - 1]
    if (!group) continue
    if (character === '|' || readQuantifier(pattern, index)) group.unsafe = true
  }
  return false
}

function readQuantifier (pattern, index) {
  const character = pattern[index]
  if (character === '*' || character === '+') return { unbounded: true }
  if (character === '?') return { unbounded: false }
  if (character !== '{') return null
  const match = /^\{([0-9]+)(?:,([0-9]*))?\}/.exec(pattern.slice(index))
  if (!match) return null
  return { unbounded: match[2] !== undefined && match[2] === '' }
}

/**
 * Strict RFC 8259 parser. `JSON.parse` silently keeps the last duplicate
 * member, which the extension requires consumers to reject, and it loses
 * `__proto__` keys; objects here are null-prototype.
 */
export function parseJsonStrict (text, options) {
  let index = 0
  let depth = 0

  const error = message => fail('JSON_INVALID', `${message} at offset ${index}`)

  const skipWhitespace = () => {
    while (index < text.length) {
      const ch = text.charCodeAt(index)
      if (ch === 0x20 || ch === 0x09 || ch === 0x0a || ch === 0x0d) index += 1
      else break
    }
  }

  const parseString = () => {
    index += 1
    let out = ''
    let chunkStart = index
    while (index < text.length) {
      const ch = text.charCodeAt(index)
      if (ch === 0x22) {
        out += text.slice(chunkStart, index)
        index += 1
        return out
      }
      if (ch < 0x20) error('unescaped control character in string')
      if (ch !== 0x5c) {
        index += 1
        continue
      }
      out += text.slice(chunkStart, index)
      index += 1
      const escape = text[index]
      if (escape === undefined) error('unterminated escape sequence')
      switch (escape) {
        case '"': out += '"'; break
        case '\\': out += '\\'; break
        case '/': out += '/'; break
        case 'b': out += '\b'; break
        case 'f': out += '\f'; break
        case 'n': out += '\n'; break
        case 'r': out += '\r'; break
        case 't': out += '\t'; break
        case 'u': {
          const hex = text.slice(index + 1, index + 5)
          if (!/^[0-9A-Fa-f]{4}$/.test(hex)) error('invalid unicode escape')
          out += String.fromCharCode(Number.parseInt(hex, 16))
          index += 4
          break
        }
        default: error(`invalid escape sequence \\${escape}`)
      }
      index += 1
      chunkStart = index
    }
    return error('unterminated string')
  }

  const parseNumber = () => {
    NUMBER.lastIndex = index
    const match = NUMBER.exec(text)
    if (!match) return error('invalid number')
    index = NUMBER.lastIndex
    return Number(match[0])
  }

  const enter = () => {
    depth += 1
    if (depth > options.maxDepth) fail('LIMIT_EXCEEDED', 'JSON nesting is too deep')
  }

  const parseObject = () => {
    enter()
    index += 1
    const object = Object.create(null)
    const seen = new Set()
    skipWhitespace()
    if (text[index] === '}') {
      index += 1
      depth -= 1
      return object
    }
    for (;;) {
      skipWhitespace()
      if (text[index] !== '"') error('expected object member name')
      const key = parseString()
      if (seen.has(key)) fail('JSON_DUPLICATE_KEY', `duplicate object member ${JSON.stringify(key)}`)
      seen.add(key)
      skipWhitespace()
      if (text[index] !== ':') error("expected ':'")
      index += 1
      object[key] = parseValue()
      skipWhitespace()
      const ch = text[index]
      if (ch === ',') {
        index += 1
        continue
      }
      if (ch === '}') {
        index += 1
        depth -= 1
        return object
      }
      error("expected ',' or '}'")
    }
  }

  const parseArray = () => {
    enter()
    index += 1
    const array = []
    skipWhitespace()
    if (text[index] === ']') {
      index += 1
      depth -= 1
      return array
    }
    for (;;) {
      array.push(parseValue())
      skipWhitespace()
      const ch = text[index]
      if (ch === ',') {
        index += 1
        continue
      }
      if (ch === ']') {
        index += 1
        depth -= 1
        return array
      }
      error("expected ',' or ']'")
    }
  }

  const parseValue = () => {
    skipWhitespace()
    const ch = text[index]
    if (ch === undefined) return error('unexpected end of input')
    switch (ch) {
      case '{': return parseObject()
      case '[': return parseArray()
      case '"': return parseString()
      case 't':
        if (text.startsWith('true', index)) {
          index += 4
          return true
        }
        return error('invalid literal')
      case 'f':
        if (text.startsWith('false', index)) {
          index += 5
          return false
        }
        return error('invalid literal')
      case 'n':
        if (text.startsWith('null', index)) {
          index += 4
          return null
        }
        return error('invalid literal')
      default:
        if (ch === '-' || (ch >= '0' && ch <= '9')) return parseNumber()
        return error(`unexpected character ${JSON.stringify(ch)}`)
    }
  }

  const value = parseValue()
  skipWhitespace()
  if (index !== text.length) error('trailing content')
  return value
}

function resolveDataSource (template, context, limits) {
  if (byteLength(template) > limits.dataSourceUri) fail('LIMIT_EXCEEDED', 'dataSource is too large')
  if (!CATEGORY.test(context.category)) fail('DATA_SOURCE_INVALID', 'invalid token category')
  if (context.commitment !== undefined && context.commitment !== null && !COMMITMENT.test(context.commitment)) {
    fail('DATA_SOURCE_INVALID', 'invalid NFT commitment')
  }

  const schemeEnd = template.indexOf('://')
  if (schemeEnd < 0) fail('DATA_SOURCE_INVALID', 'dataSource must be an absolute URI')
  const authorityStart = schemeEnd + 3
  let authorityEnd = template.length
  for (const delimiter of ['/', '?', '#']) {
    const position = template.indexOf(delimiter, authorityStart)
    if (position >= 0 && position < authorityEnd) authorityEnd = position
  }

  let resolved = ''
  let cursor = 0
  PLACEHOLDER.lastIndex = 0
  for (let match = PLACEHOLDER.exec(template); match; match = PLACEHOLDER.exec(template)) {
    const token = match[0]
    const position = match.index
    if (position < authorityEnd) {
      fail('DATA_SOURCE_INVALID', 'context variables may not appear in the URI authority')
    }
    const value = resolveVariable(match[1] || '', context)
    resolved += template.slice(cursor, position) + encodeURIComponent(value)
    cursor = position + token.length
  }
  resolved += template.slice(cursor)

  if (resolved.includes('{') || resolved.includes('}')) {
    fail('DATA_SOURCE_UNRESOLVED', 'dataSource has an unresolved variable')
  }
  return resolved
}

function resolveVariable (name, context) {
  switch (name) {
    case 'category': return context.category
    case 'commitment':
      if (context.commitment === undefined || context.commitment === null) {
        fail('DATA_SOURCE_UNRESOLVED', 'commitment is unavailable for this token')
      }
      return context.commitment
    default:
      fail('DATA_SOURCE_UNRESOLVED', `unknown context variable ${JSON.stringify(name)}`)
  }
}

function assertPublicHttpsUrl (url) {
  if (url.protocol !== 'https:') fail('DESTINATION_BLOCKED', 'only HTTPS data sources are permitted')
  if (url.username !== '' || url.password !== '') fail('DESTINATION_BLOCKED', 'credentials in data source are not permitted')
  let host = url.hostname.toLowerCase()
  while (host.endsWith('.')) host = host.slice(0, -1)
  if (host === '') fail('DESTINATION_BLOCKED', 'data source has no host')

  if (host.startsWith('[')) {
    const address = host.slice(1, -1)
    if (isBlockedIpv6(address)) fail('DESTINATION_BLOCKED', 'address is not public')
    return
  }
  if (isIpv4(host)) {
    if (isBlockedIpv4(host)) fail('DESTINATION_BLOCKED', 'address is not public')
    return
  }
  if (isBlockedHostname(host)) fail('DESTINATION_BLOCKED', 'host is not public')
}

function isBlockedHostname (host) {
  if (!host.includes('.')) return true
  return host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.home.arpa') ||
    host === 'metadata.google.internal'
}

function isIpv4 (host) {
  return /^[0-9]{1,3}(?:\.[0-9]{1,3}){3}$/.test(host)
}

function isBlockedIpv4 (host) {
  const octets = host.split('.').map(Number)
  const [a = 0, b = 0] = octets
  if (octets.some(octet => octet > 255)) return true
  return a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 0 && octets[2] === 0) ||
    (a === 192 && b === 0 && octets[2] === 2) ||
    (a === 192 && b === 168) ||
    (a === 198 && (b === 18 || b === 19)) ||
    (a === 198 && b === 51 && octets[2] === 100) ||
    (a === 203 && b === 0 && octets[2] === 113) ||
    a >= 224
}

function isBlockedIpv6 (address) {
  const value = address.toLowerCase()
  if (value === '::' || value === '::1') return true
  if (/^f[cd][0-9a-f]{2}:/.test(value)) return true
  if (/^fe[89ab][0-9a-f]:/.test(value)) return true
  if (/^ff[0-9a-f]{2}:/.test(value)) return true
  if (/^2001:db8:/.test(value)) return true
  if (value.startsWith('::ffff:')) return isBlockedMappedIpv4(value.slice(7))
  return false
}

function isBlockedMappedIpv4 (remainder) {
  if (remainder.includes('.')) return isBlockedIpv4(remainder)
  const hextets = remainder.split(':')
  if (hextets.length !== 2) return true
  const high = Number.parseInt(hextets[0] || '', 16)
  const low = Number.parseInt(hextets[1] || '', 16)
  if (!Number.isFinite(high) || !Number.isFinite(low)) return true
  return isBlockedIpv4([high >> 8, high & 0xff, low >> 8, low & 0xff].join('.'))
}

function parseMarkup (markUp, limits) {
  if (byteLength(markUp) > limits.markUp) fail('LIMIT_EXCEEDED', 'markUp is too large')

  const root = new Parser().parse(markUp)
  const references = []
  let count = 0

  for (let node = root; node; node = nextNode(node)) {
    switch (node.type) {
      case 'html_block':
      case 'html_inline':
        fail('TEMPLATE_RAW_HTML', 'raw HTML is not permitted in token page markup')
        break
      case 'custom_block':
      case 'custom_inline':
        fail('TEMPLATE_INVALID', `unsupported node type ${node.type}`)
        break
      case 'text': {
        const literal = node.literal || ''
        for (const match of literal.matchAll(VARIABLE_REFERENCE)) {
          count += 1
          if (count > limits.variableReferences) {
            fail('LIMIT_EXCEEDED', 'template has too many variable references')
          }
          if (match[1] !== undefined) references.push(match[1])
        }
        break
      }
      default:
        break
    }
  }

  return { root, references }
}

function nextNode (node) {
  if (node.firstChild) return node.firstChild
  for (let current = node; current; current = current.parent) {
    if (current.next) return current.next
    if (!current.parent) return null
  }
  return null
}

function renderMarkup (template, data, limits) {
  const renderer = new MarkupRenderer(data, limits)
  renderer.renderChildren(template.root)
  const html = renderer.output()
  if (byteLength(html) > limits.renderedText) fail('LIMIT_EXCEEDED', 'rendered page is too large')
  return html
}

class MarkupRenderer {
  constructor (data, limits) {
    this.data = data
    this.chunks = []
    this.remaining = limits.renderedText
  }

  output () {
    return this.chunks.join('')
  }

  push (chunk) {
    this.remaining -= chunk.length
    if (this.remaining < 0) fail('LIMIT_EXCEEDED', 'rendered page is too large')
    this.chunks.push(chunk)
  }

  renderChildren (node) {
    for (let child = node.firstChild; child; child = child.next) this.render(child)
  }

  render (node) {
    switch (node.type) {
      case 'document':
        this.renderChildren(node)
        return
      case 'paragraph':
        this.push('<p>')
        this.renderChildren(node)
        this.push('</p>')
        return
      case 'heading': {
        const level = Math.min(Math.max(node.level, 1), 6)
        this.push(`<h${level}>`)
        this.renderChildren(node)
        this.push(`</h${level}>`)
        return
      }
      case 'text':
        this.push(this.interpolate(node.literal || ''))
        return
      case 'softbreak':
        this.push('\n')
        return
      case 'linebreak':
        this.push('<br>')
        return
      case 'emph':
        this.push('<em>')
        this.renderChildren(node)
        this.push('</em>')
        return
      case 'strong':
        this.push('<strong>')
        this.renderChildren(node)
        this.push('</strong>')
        return
      case 'code':
        this.push(`<code>${escapeHtml(node.literal || '')}</code>`)
        return
      case 'code_block':
        this.push(`<pre><code>${escapeHtml(node.literal || '')}</code></pre>`)
        return
      case 'block_quote':
        this.push('<blockquote>')
        this.renderChildren(node)
        this.push('</blockquote>')
        return
      case 'list': {
        const ordered = node.listType === 'ordered'
        const start = Number(node.listStart)
        const startIsValid = Number.isSafeInteger(start) && start >= 0 && start <= 999999999
        const open = ordered && startIsValid && start !== 1 ? `<ol start="${start}">` : ordered ? '<ol>' : '<ul>'
        this.push(open)
        this.renderChildren(node)
        this.push(ordered ? '</ol>' : '</ul>')
        return
      }
      case 'item':
        this.push('<li>')
        this.renderChildren(node)
        this.push('</li>')
        return
      case 'thematic_break':
        this.push('<hr>')
        return
      case 'link': {
        const destination = node.destination || ''
        if (isHttpsUrl(destination)) {
          const title = typeof node.title === 'string' && node.title
            ? ` title="${escapeHtml(node.title)}"`
            : ''
          this.push(`<a href="${escapeHtml(destination)}"${title} target="_blank" rel="noopener noreferrer nofollow">`)
          this.renderChildren(node)
          this.push('</a>')
        } else {
          this.renderChildren(node)
        }
        return
      }
      case 'image':
        this.renderChildren(node)
        return
      case 'html_block':
      case 'html_inline':
        fail('TEMPLATE_RAW_HTML', 'raw HTML is not permitted in token page markup')
        return
      default:
        fail('TEMPLATE_INVALID', `unsupported node type ${node.type}`)
    }
  }

  interpolate (literal) {
    let result = ''
    let cursor = 0
    for (const match of literal.matchAll(VARIABLE_REFERENCE)) {
      const index = match.index ?? 0
      result += escapeHtml(literal.slice(cursor, index))
      result += this.renderReference(match[1] || '')
      cursor = index + match[0].length
    }
    result += escapeHtml(literal.slice(cursor))
    return result
  }

  renderReference (path) {
    const value = resolvePath(this.data, path)
    if (value === undefined || value === null) return '—'
    if (typeof value === 'object') fail('INTERPOLATION_INVALID', `${path} resolves to an object or array`)
    if (typeof value === 'string') return escapeHtml(value)
    if (typeof value === 'number') return String(value)
    return value ? 'true' : 'false'
  }
}

function resolvePath (data, path) {
  let current = data
  for (const segment of path.split('.')) {
    if (typeof current !== 'object' || current === null || Array.isArray(current)) return undefined
    if (!Object.prototype.hasOwnProperty.call(current, segment)) return undefined
    current = current[segment]
  }
  return current
}

function isHttpsUrl (destination) {
  try {
    const url = new URL(destination)
    return url.protocol === 'https:' && !url.username && !url.password
  } catch {
    return false
  }
}

function escapeHtml (text) {
  return String(text).replace(/[&<>"']/g, character => {
    switch (character) {
      case '&': return '&amp;'
      case '<': return '&lt;'
      case '>': return '&gt;'
      case '"': return '&quot;'
      default: return '&#39;'
    }
  })
}
