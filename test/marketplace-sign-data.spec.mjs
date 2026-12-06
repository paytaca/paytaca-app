import assert from 'node:assert/strict'
import { constructSignData } from '../src/marketplace/sign-data.js'

const BACKEND_BASE = 'https://commercehub.paytaca.com/api'
const CONTEXT = 'connecta:customer-auth:v2'

function signedPayload (config) {
  const result = constructSignData(config, 'v2')
  return {
    ...result,
    text: Buffer.from(result.data, 'hex').toString('utf8'),
  }
}

function expectedPayload ({ timestamp, method, path, query, body }) {
  return [
    CONTEXT,
    method,
    path,
    query,
    String(timestamp),
    body,
  ].join('\n')
}

describe('constructSignData v2', () => {
  it('matches the backend canonical payload', () => {
    const signed = signedPayload({
      baseURL: BACKEND_BASE,
      url: 'connecta/carts/',
      method: 'post',
      params: { a: 1, b: 2 },
      data: { a: 1 },
    })

    assert.equal(signed.text, expectedPayload({
      timestamp: signed.timestamp,
      method: 'POST',
      path: '/api/connecta/carts/',
      query: 'a=1&b=2',
      body: '{"a":1}',
    }))
  })

  it('signs the raw wire query string instead of re-encoding it', () => {
    const signed = signedPayload({
      baseURL: BACKEND_BASE,
      url: 'connecta/carts/',
      method: 'get',
      params: { path: 'a/b', q: 'c&d=1', arr: [1, 2] },
    })

    assert.equal(signed.text, expectedPayload({
      timestamp: signed.timestamp,
      method: 'GET',
      path: '/api/connecta/carts/',
      query: 'path=a%2Fb&q=c%26d%3D1&arr%5B%5D=1&arr%5B%5D=2',
      body: '',
    }))
  })

  it('decodes the path exactly once like Django request.path', () => {
    const signed = signedPayload({
      baseURL: BACKEND_BASE,
      url: 'connecta/products/caf%C3%A9%2Fbar/',
      method: 'get',
    })

    assert.equal(signed.text, expectedPayload({
      timestamp: signed.timestamp,
      method: 'GET',
      path: '/api/connecta/products/café/bar/',
      query: '',
      body: '',
    }))
  })

  it('does not re-quote string bodies', () => {
    const signed = signedPayload({
      baseURL: BACKEND_BASE,
      url: 'connecta/carts/',
      method: 'post',
      data: '{"a":1}',
    })

    assert.equal(signed.text, expectedPayload({
      timestamp: signed.timestamp,
      method: 'POST',
      path: '/api/connecta/carts/',
      query: '',
      body: '{"a":1}',
    }))
  })

  it('uses X-Paytaca-Signdata in place of the body', () => {
    const signed = signedPayload({
      baseURL: BACKEND_BASE,
      url: 'connecta/carts/',
      method: 'post',
      data: { a: 1 },
      signData: 'signdata',
    })

    assert.equal(signed.customSignData, 'signdata')
    assert.equal(signed.text, expectedPayload({
      timestamp: signed.timestamp,
      method: 'POST',
      path: '/api/connecta/carts/',
      query: '',
      body: 'signdata',
    }))
  })

  it('keeps the v1 body plus timestamp payload', () => {
    const signed = constructSignData({ data: { a: 1 } }, 'v1')
    assert.equal(
      Buffer.from(signed.data, 'hex').toString('utf8'),
      `{"a":1}${signed.timestamp}`
    )
  })
})
