import assert from 'node:assert/strict'
import {
  depositToSettleAmount,
  isSwapOrderPaid,
  isTerminalSwapStatus,
  markSwapOrderPaid,
  networkName,
  normalizeShiftStatus,
  parseShiftExpiry,
  settleToDepositAmount,
} from '../src/utils/crypto-swap-utils.js'

function makeStorage (initial = {}) {
  const data = new Map(Object.entries(initial))
  return {
    getItem: key => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => data.set(key, String(value)),
  }
}

describe('crypto swap status model', () => {
  describe('normalizeShiftStatus', () => {
    it('lowercases simple statuses', () => {
      assert.equal(normalizeShiftStatus({ status: 'WAITING' }), 'waiting')
      assert.equal(normalizeShiftStatus(null), '')
    })

    it('keeps multiple when any deposit is still in-flight', () => {
      assert.equal(
        normalizeShiftStatus({
          status: 'multiple',
          deposits: [{ status: 'settled' }, { status: 'pending' }],
        }),
        'multiple'
      )
    })

    it('collapses completed multiple deposits by precedence', () => {
      assert.equal(
        normalizeShiftStatus({
          status: 'multiple',
          deposits: [{ status: 'refunded' }, { status: 'settled' }, { status: 'expired' }],
        }),
        'settled'
      )
      assert.equal(
        normalizeShiftStatus({
          status: 'multiple',
          deposits: [{ status: 'expired' }, { status: 'refunded' }],
        }),
        'refunded'
      )
      assert.equal(
        normalizeShiftStatus({
          status: 'multiple',
          deposits: [{ status: 'expired' }, { status: 'expired' }],
        }),
        'expired'
      )
    })

    it('keeps multiple when deposits are missing or empty', () => {
      assert.equal(normalizeShiftStatus({ status: 'multiple' }), 'multiple')
      assert.equal(normalizeShiftStatus({ status: 'multiple', deposits: [] }), 'multiple')
    })
  })

  describe('isTerminalSwapStatus', () => {
    it('matches only settled, refunded and expired', () => {
      assert.equal(isTerminalSwapStatus('settled'), true)
      assert.equal(isTerminalSwapStatus('refunded'), true)
      assert.equal(isTerminalSwapStatus('expired'), true)
      assert.equal(isTerminalSwapStatus('refunding'), false)
      assert.equal(isTerminalSwapStatus('refund'), false)
      assert.equal(isTerminalSwapStatus('waiting'), false)
      assert.equal(isTerminalSwapStatus('review'), false)
      assert.equal(isTerminalSwapStatus(''), false)
    })
  })

  describe('parseShiftExpiry', () => {
    it('parses ISO timestamps', () => {
      assert.equal(parseShiftExpiry('2026-01-01T00:00:00.000Z'), Date.UTC(2026, 0, 1))
    })

    it('parses epoch seconds and milliseconds', () => {
      assert.equal(parseShiftExpiry(1767225600), 1767225600000)
      assert.equal(parseShiftExpiry('1767225600'), 1767225600000)
      assert.equal(parseShiftExpiry(1767225600000), 1767225600000)
    })

    it('returns null for empty or invalid values', () => {
      assert.equal(parseShiftExpiry(null), null)
      assert.equal(parseShiftExpiry(undefined), null)
      assert.equal(parseShiftExpiry(''), null)
      assert.equal(parseShiftExpiry('   '), null)
      assert.equal(parseShiftExpiry('not-a-date'), null)
      assert.equal(parseShiftExpiry(Number.NaN), null)
      assert.equal(parseShiftExpiry(Number.POSITIVE_INFINITY), null)
    })
  })

  describe('swap amount conversion', () => {
    it('converts deposit amounts to settle amounts and back', () => {
      assert.equal(depositToSettleAmount('0.01', 263.36574), '2.6336574')
      assert.equal(settleToDepositAmount('2.6336574', 263.36574), '0.01')
      assert.equal(depositToSettleAmount('1', 263.36), '263.36')
      assert.equal(settleToDepositAmount('100', 263.36), '0.37970838')
      assert.equal(depositToSettleAmount('2', 0.0036602), '0.0073204')
      assert.equal(settleToDepositAmount('0.0073204', 0.0036602), '2')
      assert.equal(settleToDepositAmount('0.01', 0.0036602), '2.73209114')
    })

    it('returns empty for invalid amounts or rates', () => {
      assert.equal(depositToSettleAmount('', 263.36), '')
      assert.equal(depositToSettleAmount('0', 263.36), '')
      assert.equal(depositToSettleAmount('1', 0), '')
      assert.equal(settleToDepositAmount('abc', 263.36), '')
      assert.equal(settleToDepositAmount('1', Number.NaN), '')
    })
  })

  describe('networkName', () => {
    it('maps known SideShift network ids and uppercases unknown ones', () => {
      assert.equal(networkName('bitcoincash'), 'Bitcoin Cash')
      assert.equal(networkName('AVAX'), 'Avalanche')
      assert.equal(networkName('unknown'), 'UNKNOWN')
      assert.equal(networkName(''), '')
    })
  })

  describe('paid order marker', () => {
    it('remembers paid orders per shift id', () => {
      const storage = makeStorage()
      assert.equal(isSwapOrderPaid('shift-a', storage), false)
      markSwapOrderPaid('shift-a', storage)
      assert.equal(isSwapOrderPaid('shift-a', storage), true)
      assert.equal(isSwapOrderPaid('shift-b', storage), false)
      markSwapOrderPaid('', storage)
      assert.equal(isSwapOrderPaid('', storage), false)
    })

    it('ignores corrupt or failing storage', () => {
      const corrupt = makeStorage({ 'paytaca:crypto-swap-paid': '{bad json' })
      assert.equal(isSwapOrderPaid('shift-a', corrupt), false)
      const failing = {
        getItem () { throw new Error('blocked') },
        setItem () { throw new Error('blocked') },
      }
      assert.doesNotThrow(() => markSwapOrderPaid('shift-a', failing))
      assert.equal(isSwapOrderPaid('shift-a', failing), false)
    })
  })
})
