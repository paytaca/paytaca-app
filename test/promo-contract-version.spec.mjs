import assert from 'node:assert/strict'
import PromoContract from '../src/utils/rewards-utils/contracts/PromoContract.js'
import {
  LATEST_PROMO_CONTRACT_VERSION,
  SUPPORTED_PROMO_CONTRACT_VERSIONS,
  assertPromoContractVersion,
  isSupportedPromoContractVersion,
  resolvePromoContractVersion
} from '../src/utils/rewards-utils/contracts/version.js'

describe('promo contract version resolution', () => {
  it('pins v2 as the latest supported version', () => {
    assert.equal(LATEST_PROMO_CONTRACT_VERSION, 'v2')
    assert.deepEqual(SUPPORTED_PROMO_CONTRACT_VERSIONS, ['v1', 'v2'])
  })

  it('uses the version carried by the record', () => {
    assert.equal(resolvePromoContractVersion({ contract_version: 'v1' }), 'v1')
    assert.equal(resolvePromoContractVersion({ contract_version: 'v2' }), 'v2')
  })

  it('warns once when the record has no version', () => {
    const originalWarn = console.warn
    const warnings = []
    console.warn = (...args) => warnings.push(args.join(' '))
    try {
      assert.equal(resolvePromoContractVersion({ pk: 1 }), 'v2')
      assert.equal(resolvePromoContractVersion({ contract_version: '' }), 'v2')
      assert.equal(resolvePromoContractVersion({}), 'v2')
      assert.equal(warnings.length, 1)
      assert.match(warnings[0], /for promo 1/)
      assert.match(warnings[0], /falling back to v2/)
    } finally {
      console.warn = originalWarn
    }
  })

  it('falls back to latest when the record has no version', () => {
    assert.equal(resolvePromoContractVersion({}), 'v2')
    assert.equal(resolvePromoContractVersion({ contract_version: null }), 'v2')
    assert.equal(resolvePromoContractVersion({ contract_version: '' }), 'v2')
    assert.equal(resolvePromoContractVersion(undefined), 'v2')
    assert.equal(resolvePromoContractVersion(null), 'v2')
  })

  it('accepts the supported versions', () => {
    assert.equal(isSupportedPromoContractVersion('v1'), true)
    assert.equal(isSupportedPromoContractVersion('v2'), true)
    assert.equal(assertPromoContractVersion('v1'), 'v1')
    assert.equal(assertPromoContractVersion('v2'), 'v2')
  })

  it('rejects a missing or unknown version and names the value', () => {
    const cases = [
      ['', 'Unsupported PromoContract version: ""'],
      [undefined, 'Unsupported PromoContract version: undefined'],
      [null, 'Unsupported PromoContract version: null'],
      ['v3', 'Unsupported PromoContract version: "v3"']
    ]

    for (const [version, message] of cases) {
      assert.equal(isSupportedPromoContractVersion(version), false)
      assert.throws(() => assertPromoContractVersion(version), { message })
    }
  })

  it('rejects an unsupported version at construction', () => {
    assert.throws(
      () => new PromoContract('02', '1', 'v3'),
      { message: 'Unsupported PromoContract version: "v3"' }
    )
  })
})
