import assert from 'node:assert/strict'
import {
  convertIpfsUrl,
  getTokenIconUrl,
  getTokenImage,
  marketTokenIcon,
  normalizeIpfsCid,
  retryMarketTokenIcon,
} from '../src/wallet/cashtokens.js'

const MUSD = '905c7a59452f4d2bad9a5d4938dd1c3e08aa77148b34d42ec5d5b7e419216e70'
const MUSD_CID = 'bafkreig5jh4psosaw5owsbvocams2jxd4rqx44fjyxuayzjf66wiur3pse'
const MUSD_BASE64URL = 'uAVUSIN1J-Pk6QLddaQauEBktJuPkYX5wqcXoDGUl96yKR2-R'

describe('IPFS token icon URLs', () => {
  const originalToken = process.env.PINATA_GATEWAY_TOKEN

  afterEach(() => {
    if (originalToken === undefined) delete process.env.PINATA_GATEWAY_TOKEN
    else process.env.PINATA_GATEWAY_TOKEN = originalToken
  })

  it('normalizes base64url CIDv1 to base32', () => {
    assert.equal(normalizeIpfsCid(MUSD_BASE64URL), MUSD_CID)
    assert.equal(
      normalizeIpfsCid('uAVUSIHNU0KpdDZWmpnalVP0Ce3ZZNAbrFqk_zKkoj3n9ynCW'),
      'bafkreidtktikuxinswtkm5vfkt6qe63wle2an2ywve74zkjir5473stqsy'
    )
  })

  it('leaves non-base64url and malformed CIDs unchanged', () => {
    assert.equal(normalizeIpfsCid(MUSD_CID), MUSD_CID)
    assert.equal(normalizeIpfsCid('QmYwAPJzv5CZsnAzt8auVZRnGiRAj7p7pJ6q6n9kP4bY7b'), 'QmYwAPJzv5CZsnAzt8auVZRnGiRAj7p7pJ6q6n9kP4bY7b')
    assert.equal(normalizeIpfsCid('u***'), 'u***')
    assert.equal(normalizeIpfsCid(''), '')
  })

  it('converts ipfs:// URLs with base64url CIDs and preserves suffixes', () => {
    assert.equal(
      convertIpfsUrl(`ipfs://${MUSD_BASE64URL}`),
      `https://ipfs.paytaca.com/ipfs/${MUSD_CID}`
    )
    assert.equal(
      convertIpfsUrl(`ipfs://${MUSD_BASE64URL}/meta.json?x=1`),
      `https://ipfs.paytaca.com/ipfs/${MUSD_CID}/meta.json?x=1`
    )
  })

  it('normalizes CIDs in already converted gateway URLs', () => {
    assert.equal(
      convertIpfsUrl(`https://ipfs.paytaca.com/ipfs/${MUSD_BASE64URL}?pinataGatewayToken=t`),
      `https://ipfs.paytaca.com/ipfs/${MUSD_CID}?pinataGatewayToken=t`
    )
    assert.equal(
      convertIpfsUrl('https://example.com/icon.png'),
      'https://example.com/icon.png'
    )
    assert.equal(
      convertIpfsUrl(`https://gateway.example.com/ipfs/${MUSD_BASE64URL}`),
      `https://gateway.example.com/ipfs/${MUSD_BASE64URL}`
    )
  })

  it('adds the gateway token once to normalized Paytaca IPFS URLs', () => {
    process.env.PINATA_GATEWAY_TOKEN = 'gateway-token'
    assert.equal(
      getTokenImage(`ipfs://${MUSD_BASE64URL}`, MUSD),
      `https://ipfs.paytaca.com/ipfs/${MUSD_CID}?pinataGatewayToken=gateway-token`
    )
    assert.equal(
      getTokenImage(`https://ipfs.paytaca.com/ipfs/${MUSD_BASE64URL}?pinataGatewayToken=existing`, MUSD),
      `https://ipfs.paytaca.com/ipfs/${MUSD_CID}?pinataGatewayToken=existing`
    )
  })

  it('resolves token icons with gateway, mirror and local fallbacks', () => {
    process.env.PINATA_GATEWAY_TOKEN = 'gateway-token'
    assert.equal(
      getTokenIconUrl({ id: `ct/${MUSD}`, logo: `ipfs://${MUSD_BASE64URL}` }, 'fallback.png'),
      `https://ipfs.paytaca.com/ipfs/${MUSD_CID}?pinataGatewayToken=gateway-token`
    )
    assert.equal(
      getTokenIconUrl({ id: `ct/${MUSD}` }, 'fallback.png'),
      `https://meta.riften.net/icon/${MUSD}`
    )
    assert.equal(
      getTokenIconUrl({ id: 'bch', logo: 'bch-logo.png' }, 'fallback.png'),
      'bch-logo.png'
    )
    assert.equal(
      getTokenIconUrl({ id: 'bch', logo: '' }, 'bch-logo.png'),
      'bch-logo.png'
    )
    assert.equal(
      getTokenIconUrl({ id: `ct/${MUSD}`, logo: 'data:image/svg+xml,<svg></svg>' }, 'fallback.png'),
      `https://meta.riften.net/icon/${MUSD}`
    )
    assert.equal(
      getTokenIconUrl({ id: `ct/${MUSD}`, logo: 'javascript:alert(1)' }, 'fallback.png'),
      `https://meta.riften.net/icon/${MUSD}`
    )
    assert.equal(
      getTokenIconUrl({ id: 'bch', logo: '//evil.example/icon.png' }, 'bch-logo.png'),
      'bch-logo.png'
    )
  })

  it('skips the market mirror on chipnet and for non-category ids', () => {
    assert.equal(marketTokenIcon(MUSD), `https://meta.riften.net/icon/${MUSD}`)
    assert.equal(marketTokenIcon(MUSD, 'chipnet'), '')
    assert.equal(marketTokenIcon('not-a-category'), '')
  })

  it('retries the market mirror once and hides the image on repeated failure', () => {
    const image = { src: 'https://broken.example/icon.png', style: { display: '' } }
    retryMarketTokenIcon({ currentTarget: image }, MUSD)
    assert.equal(image.src, `https://meta.riften.net/icon/${MUSD}`)
    assert.equal(image.style.display, '')
    retryMarketTokenIcon({ currentTarget: image }, MUSD)
    assert.equal(image.src, `https://meta.riften.net/icon/${MUSD}`)
    assert.equal(image.style.display, 'none')
  })
})
