import assert from 'node:assert/strict'
import { isNewContractCreationDisabled, NEW_CONTRACT_CUTOFF_TIMESTAMP } from '../src/wallet/anyhedge/retirement.js'

describe('anyhedge contract creation cutoff', () => {
  it('keeps creation enabled before 00:00 UTC on 15 December 2026', () => {
    assert.equal(NEW_CONTRACT_CUTOFF_TIMESTAMP, Date.parse('2026-12-15T00:00:00Z'))
    assert.equal(isNewContractCreationDisabled(NEW_CONTRACT_CUTOFF_TIMESTAMP - 1), false)
  })

  it('disables creation from the cutoff instant onward', () => {
    assert.equal(isNewContractCreationDisabled(NEW_CONTRACT_CUTOFF_TIMESTAMP), true)
    assert.equal(isNewContractCreationDisabled(NEW_CONTRACT_CUTOFF_TIMESTAMP + 1), true)
  })
})
