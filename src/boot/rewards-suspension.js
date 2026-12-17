import { boot } from 'quasar/wrappers'
import { Store } from 'src/store'
import { ELITEPROGRAM_URL, REWARDS_URL } from 'src/utils/engagementhub-utils/api'
import { isRewardsSuspendedError } from 'src/utils/engagementhub-utils/rewards'

export function handleRewardsSuspendedResponse (error, { store = Store, router } = {}) {
  if (isRewardsSuspendedError(error)) {
    const walletHash = store.getters['global/getWallet']('bch')?.walletHash
    if (walletHash) {
      store.commit('global/setRewardsSuspended', {
        walletHash,
        suspended: true
      })
    }
    const currentRoute = router?.currentRoute?.value
    if (currentRoute?.name !== 'app-rewards-suspended') {
      const navigation = router?.push({ name: 'app-rewards-suspended' })
      if (navigation && typeof navigation.catch === 'function') {
        navigation.catch(() => {})
      }
    }
  }
  return Promise.reject(error)
}

export default boot(({ router }) => {
  const rejectSuspended = error => (
    handleRewardsSuspendedResponse(error, { router })
  )
  for (const instance of [REWARDS_URL, ELITEPROGRAM_URL]) {
    instance.interceptors.response.use(undefined, rejectSuspended)
  }
})
