import assert from 'node:assert/strict'
import { renderTokenPage, TokenPageError } from '../src/wallet/token-page.js'

const CATEGORY = 'a'.repeat(64)
const COMMITMENT = '00'
const SCHEMA = JSON.stringify({
  type: 'object',
  properties: {
    title: { type: 'string' }
  },
  required: ['title'],
  additionalProperties: false
})

function extension (overrides = {}) {
  return {
    version: '0.1.0',
    dataSource: 'https://example.com/token/{category}/{commitment}.json',
    dataTypes: SCHEMA,
    markUp: '# {{title}}',
    ...overrides
  }
}

function jsonResponse (body, { status = 200, contentType = 'application/json' } = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': contentType }
  })
}

let originalFetch

beforeEach(() => {
  originalFetch = globalThis.fetch
})

afterEach(() => {
  globalThis.fetch = originalFetch
})

describe('token page renderer', () => {
  it('substitutes category and commitment and renders markup', async () => {
    globalThis.fetch = async () => jsonResponse({ title: 'Hello' })

    const result = await renderTokenPage(
      extension(),
      { category: CATEGORY, commitment: COMMITMENT },
      { authorized: true }
    )

    assert.equal(result.html, '<h1>Hello</h1>')
    assert.equal(
      result.dataSource,
      `https://example.com/token/${CATEGORY}/${COMMITMENT}.json`
    )
  })

  it('rejects non-public or non-HTTPS data sources before fetching', async () => {
    globalThis.fetch = async () => {
      throw new Error('fetch must not run')
    }

    const blocked = [
      'http://example.com/token',
      'https://user:pass@example.com/token',
      'https://127.0.0.1/token',
      'https://localhost/token',
      'https://10.0.0.1/token',
      'https://[::1]/token',
      'https://localhost./token'
    ]

    for (const dataSource of blocked) {
      await assert.rejects(
        renderTokenPage(extension({ dataSource }), { category: CATEGORY }, { authorized: true }),
        error => error instanceof TokenPageError && error.code === 'DESTINATION_BLOCKED'
      )
    }
  })

  it('rejects regex patterns that can backtrack catastrophically', async () => {
    const dataTypes = JSON.stringify({
      type: 'object',
      properties: {
        title: { type: 'string', pattern: '^(a+)+$' }
      },
      required: ['title'],
      additionalProperties: false
    })

    await assert.rejects(
      renderTokenPage(
        extension({ dataTypes }),
        { category: CATEGORY, commitment: COMMITMENT },
        { authorized: true }
      ),
      error => error instanceof TokenPageError && error.code === 'SCHEMA_INVALID'
    )
  })

  it('rejects unsafe regexes in patternProperties and propertyNames', async () => {
    const schemas = [
      {
        type: 'object',
        patternProperties: { '^(a+)+$': { type: 'string' } },
        additionalProperties: false
      },
      {
        type: 'object',
        propertyNames: { pattern: '^(a+)+$' },
        additionalProperties: true
      }
    ]

    for (const dataTypes of schemas) {
      await assert.rejects(
        renderTokenPage(
          extension({ dataTypes: JSON.stringify(dataTypes) }),
          { category: CATEGORY, commitment: COMMITMENT },
          { authorized: true }
        ),
        error => error instanceof TokenPageError && error.code === 'SCHEMA_INVALID'
      )
    }
  })

  it('allows bounded nested quantifiers', async () => {
    globalThis.fetch = async () => jsonResponse({ title: '10.0.0.1' })

    const dataTypes = JSON.stringify({
      type: 'object',
      properties: {
        title: { type: 'string', pattern: '^(\\d{1,3}\\.){3}\\d{1,3}$' }
      },
      required: ['title'],
      additionalProperties: false
    })

    const result = await renderTokenPage(
      extension({ dataTypes }),
      { category: CATEGORY, commitment: COMMITMENT },
      { authorized: true }
    )

    assert.equal(result.html, '<h1>10.0.0.1</h1>')
  })

  it('rejects context variables in the data source authority', async () => {
    await assert.rejects(
      renderTokenPage(
        extension({ dataSource: 'https://{category}.example.com/token' }),
        { category: CATEGORY },
        { authorized: true }
      ),
      error => error instanceof TokenPageError && error.code === 'DATA_SOURCE_INVALID'
    )
  })

  it('rejects data that does not match the extension schema', async () => {
    globalThis.fetch = async () => jsonResponse({ title: 123 })

    await assert.rejects(
      renderTokenPage(
        extension(),
        { category: CATEGORY, commitment: COMMITMENT },
        { authorized: true }
      ),
      error => error instanceof TokenPageError && error.code === 'SCHEMA_VALIDATION'
    )
  })

  it('bounds the number of variable references in the markup', async () => {
    globalThis.fetch = async () => jsonResponse({ title: 'Hello' })

    await assert.rejects(
      renderTokenPage(
        extension({ markUp: '{{title}} '.repeat(513) }),
        { category: CATEGORY, commitment: COMMITMENT },
        { authorized: true }
      ),
      error => error instanceof TokenPageError && error.code === 'LIMIT_EXCEEDED'
    )
  })

  it('renders non-HTTPS markdown links as plain text', async () => {
    globalThis.fetch = async () => jsonResponse({ title: 'Hello' })

    const result = await renderTokenPage(
      extension({
        markUp: '[javascript](javascript:alert(1)) [http](http://example.com) [data](data:text/html,x)'
      }),
      { category: CATEGORY, commitment: COMMITMENT },
      { authorized: true }
    )

    assert.doesNotMatch(result.html, /<a\b/)
    assert.match(result.html, /javascript/)
    assert.match(result.html, /http/)
    assert.match(result.html, /data/)
  })

  it('escapes issuer strings before interpolating them into markup', async () => {
    globalThis.fetch = async () => jsonResponse({ title: '<img src=x onerror=alert(1)>' })

    const result = await renderTokenPage(
      extension({ markUp: '# {{title}}' }),
      { category: CATEGORY, commitment: COMMITMENT },
      { authorized: true }
    )

    assert.equal(result.html, '<h1>&lt;img src=x onerror=alert(1)&gt;</h1>')
  })

  it('rejects raw HTML in markup', async () => {
    globalThis.fetch = async () => {
      throw new Error('fetch must not run')
    }

    for (const markUp of ['# Hello\n\n<script>alert(1)</script>', 'Hello <b>world</b>']) {
      await assert.rejects(
        renderTokenPage(
          extension({ markUp }),
          { category: CATEGORY, commitment: COMMITMENT },
          { authorized: true }
        ),
        error => error instanceof TokenPageError && error.code === 'TEMPLATE_RAW_HTML'
      )
    }
  })

  it('rejects duplicate members in issuer JSON', async () => {
    globalThis.fetch = async () => new Response(
      '{"title":"a","title":"b"}',
      { status: 200, headers: { 'content-type': 'application/json' } }
    )

    await assert.rejects(
      renderTokenPage(
        extension(),
        { category: CATEGORY, commitment: COMMITMENT },
        { authorized: true }
      ),
      error => error instanceof TokenPageError && error.code === 'JSON_DUPLICATE_KEY'
    )
  })

  it('requires explicit authorization before fetching', async () => {
    globalThis.fetch = async () => {
      throw new Error('fetch must not run')
    }

    await assert.rejects(
      renderTokenPage(extension(), { category: CATEGORY, commitment: COMMITMENT }),
      error => error instanceof TokenPageError && error.code === 'CONSENT_REQUIRED'
    )
  })

  it('carries link titles and valid ordered-list start values', async () => {
    globalThis.fetch = async () => jsonResponse({ title: 'Hello' })

    const result = await renderTokenPage(
      extension({
        markUp: '[Example](https://example.com "Example title")\n\n0. zero\n1. one'
      }),
      { category: CATEGORY, commitment: COMMITMENT },
      { authorized: true }
    )

    assert.match(result.html, /title="Example title"/)
    assert.match(result.html, /<ol start="0">/)
  })
})
