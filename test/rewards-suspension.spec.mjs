import assert from 'node:assert/strict'

import {
  REWARDS_URL,
  resetEngagementHubApiMock
} from './mocks/engagementhub-api.mjs'
import { Store, resetStoreMock } from './mocks/store.mjs'
import { handleRewardsSuspendedResponse } from '../src/boot/rewards-suspension.js'
import {
  REWARDS_SUSPENSION_TIMEOUT_MS,
  createRewardsSuspensionStatusEnsurer,
  getRewardsSuspensionStatus,
  isRewardsSuspendedError
} from '../src/utils/engagementhub-utils/rewards.js'

const WALLET_HASH = 'a'.repeat(56)

const rejectWith = (status, data) => async () => {
  const error = new Error(`Request failed with status code ${status}`)
  error.response = { status, data }
  throw error
}

const createContext = (initial = {}) => {
  const cache = new Map(Object.entries(initial))
  const commits = []
  return {
    commits,
    getters: {
      getRewardsSuspended: walletHash => (
        cache.has(walletHash) ? cache.get(walletHash) : null
      )
    },
    commit (type, payload) {
      commits.push([type, payload])
      cache.set(payload.walletHash, payload.suspended)
    }
  }
}

describe('Rewards suspension status fetch', () => {
  beforeEach(() => {
    Store.getters['global/getWallet'] = () => ({ walletHash: WALLET_HASH })
  })

  afterEach(() => {
    resetEngagementHubApiMock()
    resetStoreMock()
  })

  it('returns true when the status endpoint reports suspension', async () => {
    const calls = []
    REWARDS_URL.get = async (url, config) => {
      calls.push({ url, config })
      return { status: 200, data: { rewards_suspended: true } }
    }

    const result = await getRewardsSuspensionStatus()

    assert.equal(result, true)
    assert.equal(calls.length, 1)
    assert.equal(
      calls[0].url,
      `userpromo/${WALLET_HASH}/suspension/`
    )
    assert.equal(calls[0].config.timeout, REWARDS_SUSPENSION_TIMEOUT_MS)
  })

  it('returns false when the status endpoint reports no suspension', async () => {
    REWARDS_URL.get = async () => ({
      status: 200,
      data: { rewards_suspended: false }
    })

    assert.equal(await getRewardsSuspensionStatus(), false)
  })

  it('returns null without a request when there is no wallet hash', async () => {
    Store.getters['global/getWallet'] = () => ({ walletHash: '' })
    let called = false
    REWARDS_URL.get = async () => {
      called = true
      return { status: 200, data: { rewards_suspended: true } }
    }

    assert.equal(await getRewardsSuspensionStatus(), null)
    assert.equal(called, false)
  })

  it('returns null on network failure', async () => {
    REWARDS_URL.get = async () => {
      throw new Error('Network Error')
    }

    assert.equal(await getRewardsSuspensionStatus(), null)
  })

  it('returns null on timeout', async () => {
    REWARDS_URL.get = async () => {
      const error = new Error('timeout of 1500ms exceeded')
      error.code = 'ECONNABORTED'
      throw error
    }

    assert.equal(await getRewardsSuspensionStatus(), null)
  })

  it('returns null on auth failure', async () => {
    for (const status of [401, 403]) {
      REWARDS_URL.get = rejectWith(status, { detail: 'Invalid wallet signature.' })
      assert.equal(await getRewardsSuspensionStatus(), null)
    }
  })

  it('returns null on a malformed or unexpected body', async () => {
    const bodies = [
      null,
      {},
      { rewards_suspended: 'true' },
      { rewards_suspended: 1 }
    ]
    for (const data of bodies) {
      REWARDS_URL.get = async () => ({ status: 200, data })
      assert.equal(await getRewardsSuspensionStatus(), null)
    }
  })

  it('returns null on a non-200 response', async () => {
    REWARDS_URL.get = async () => ({
      status: 204,
      data: { rewards_suspended: true }
    })

    assert.equal(await getRewardsSuspensionStatus(), null)
  })
})

describe('isRewardsSuspendedError', () => {
  it('is true only for a 403 with the REWARDS_SUSPENDED code', () => {
    const error = {
      response: {
        status: 403,
        data: { code: 'REWARDS_SUSPENDED', error: 'Rewards access is suspended.' }
      }
    }

    assert.equal(isRewardsSuspendedError(error), true)
  })

  it('is false for a generic 403', () => {
    const error = {
      response: {
        status: 403,
        data: { detail: 'Invalid wallet signature.' }
      }
    }

    assert.equal(isRewardsSuspendedError(error), false)
  })

  it('is false without a 403 status or the matching code', () => {
    assert.equal(isRewardsSuspendedError({
      response: { status: 401, data: { code: 'REWARDS_SUSPENDED' } }
    }), false)
    assert.equal(isRewardsSuspendedError({
      response: { status: 403, data: { code: 'SELF_REFERRAL' } }
    }), false)
    assert.equal(isRewardsSuspendedError(new Error('Network Error')), false)
    assert.equal(isRewardsSuspendedError(null), false)
  })
})

describe('Rewards suspension response interceptor', () => {
  const suspendedError = () => {
    const error = new Error('Request failed with status code 403')
    error.response = {
      status: 403,
      data: { code: 'REWARDS_SUSPENDED', error: 'Rewards access is suspended.' }
    }
    return error
  }

  const interceptorHarness = (routeName = 'app-rewards') => {
    const commits = []
    const pushes = []
    return {
      commits,
      pushes,
      store: {
        getters: {
          'global/getWallet': () => ({ walletHash: WALLET_HASH })
        },
        commit: (...args) => commits.push(args)
      },
      router: {
        currentRoute: { value: { name: routeName } },
        push: target => {
          pushes.push(target)
          return Promise.resolve()
        }
      }
    }
  }

  it('caches suspension, navigates, and re-rejects the error', async () => {
    const harness = interceptorHarness()
    const error = suspendedError()

    await assert.rejects(
      handleRewardsSuspendedResponse(error, harness),
      rejected => rejected === error
    )

    assert.deepEqual(harness.commits, [
      ['global/setRewardsSuspended', {
        walletHash: WALLET_HASH,
        suspended: true
      }]
    ])
    assert.deepEqual(harness.pushes, [
      { name: 'app-rewards-suspended' }
    ])
  })

  it('does not navigate again when already on the suspension screen', async () => {
    const harness = interceptorHarness('app-rewards-suspended')
    const error = suspendedError()

    await assert.rejects(
      handleRewardsSuspendedResponse(error, harness),
      rejected => rejected === error
    )

    assert.equal(harness.commits.length, 1)
    assert.deepEqual(harness.pushes, [])
  })

  it('leaves a generic 403 untouched and still re-rejects it', async () => {
    const harness = interceptorHarness()
    const error = {
      response: {
        status: 403,
        data: { detail: 'Invalid wallet signature.' }
      }
    }

    await assert.rejects(
      handleRewardsSuspendedResponse(error, harness),
      rejected => rejected === error
    )

    assert.deepEqual(harness.commits, [])
    assert.deepEqual(harness.pushes, [])
  })
})

describe('Rewards suspension session cache ensurer', () => {
  it('returns cached true and false values without fetching again', async () => {
    for (const cached of [true, false]) {
      let calls = 0
      const ensure = createRewardsSuspensionStatusEnsurer(async () => {
        calls++
        return !cached
      })
      const context = createContext({ [WALLET_HASH]: cached })

      assert.equal(
        await ensure(context, { walletHash: WALLET_HASH }),
        cached
      )
      assert.equal(calls, 0)
      assert.deepEqual(context.commits, [])
    }
  })

  it('commits a fetched value and caches it for later calls', async () => {
    let calls = 0
    const ensure = createRewardsSuspensionStatusEnsurer(async () => {
      calls++
      return false
    })
    const context = createContext()

    assert.equal(await ensure(context, { walletHash: WALLET_HASH }), false)
    assert.equal(await ensure(context, { walletHash: WALLET_HASH }), false)

    assert.equal(calls, 1)
    assert.deepEqual(context.commits, [
      ['setRewardsSuspended', { walletHash: WALLET_HASH, suspended: false }]
    ])
  })

  it('de-duplicates concurrent calls for the same wallet', async () => {
    let calls = 0
    let resolveFetch
    const ensure = createRewardsSuspensionStatusEnsurer(() => {
      calls++
      return new Promise(resolve => { resolveFetch = resolve })
    })
    const context = createContext()

    const first = ensure(context, { walletHash: WALLET_HASH })
    const second = ensure(context, { walletHash: WALLET_HASH })
    await Promise.resolve()

    assert.equal(calls, 1)
    resolveFetch(true)
    assert.deepEqual(await Promise.all([first, second]), [true, true])
    assert.deepEqual(context.commits, [
      ['setRewardsSuspended', { walletHash: WALLET_HASH, suspended: true }]
    ])
  })

  it('returns null without overwriting a known value when refresh fails', async () => {
    const ensure = createRewardsSuspensionStatusEnsurer(async () => null)
    const context = createContext({ [WALLET_HASH]: true })

    const result = await ensure(context, {
      walletHash: WALLET_HASH,
      force: true
    })

    assert.equal(result, null)
    assert.deepEqual(context.commits, [])
    assert.equal(
      context.getters.getRewardsSuspended(WALLET_HASH),
      true
    )
  })

  it('a forced refresh bypasses the cache and can clear a known value', async () => {
    const ensure = createRewardsSuspensionStatusEnsurer(async () => false)
    const context = createContext({ [WALLET_HASH]: true })

    assert.equal(
      await ensure(context, { walletHash: WALLET_HASH, force: true }),
      false
    )
    assert.deepEqual(context.commits, [
      ['setRewardsSuspended', { walletHash: WALLET_HASH, suspended: false }]
    ])
    assert.equal(
      context.getters.getRewardsSuspended(WALLET_HASH),
      false
    )
  })

  it('treats a thrown fetch as null and writes nothing', async () => {
    const ensure = createRewardsSuspensionStatusEnsurer(async () => {
      throw new Error('boom')
    })
    const context = createContext()

    assert.equal(
      await ensure(context, { walletHash: WALLET_HASH }),
      null
    )
    assert.deepEqual(context.commits, [])
  })

  it('returns null without a wallet hash', async () => {
    let calls = 0
    const ensure = createRewardsSuspensionStatusEnsurer(async () => {
      calls++
      return true
    })
    const context = createContext()

    assert.equal(await ensure(context, {}), null)
    assert.equal(calls, 0)
  })
})
