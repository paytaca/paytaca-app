/**
 * Build the vault/read-only cursor updates produced by a read-only address
 * rescan. This is kept pure so the cursor rules can be unit-tested without
 * mounting Wallet Info.
 *
 * @param {Object} opts
 * @param {Object} opts.entry - Vault entry being scanned
 * @param {'mainnet'|'chipnet'} opts.network
 * @param {Object} opts.discoveryResult - Result from discoverAddressRange()
 * @param {(index: number) => {receiving: string, change: string}} opts.getAddressSetAt
 * @param {Object} [opts.networkState] - In-memory ReadOnlyWallet network cursors updated by discovery
 * @returns {Object|null}
 */
export function buildReadOnlyCursorUpdate ({
  entry,
  network,
  discoveryResult,
  getAddressSetAt,
  networkState = null
}) {
  if (!entry?.readOnly || !discoveryResult) return null

  const existing = {
    ...(entry.readOnly?.networks?.[network] || {}),
    ...(networkState || {})
  }
  const indexValues = [
    {
      kind: 'lastUsedDepositAddressIndex',
      value: Math.max(
        existing.lastUsedDepositAddressIndex ?? -1,
        discoveryResult.highestReceivingIndex
      )
    },
    {
      kind: 'lastUsedChangeAddressIndex',
      value: Math.max(
        existing.lastUsedChangeAddressIndex ?? -1,
        discoveryResult.highestChangeIndex
      )
    },
    {
      kind: 'lastIssuedDepositAddressIndex',
      value: Math.max(
        existing.lastIssuedDepositAddressIndex ?? -1,
        discoveryResult.highestReceivingIndex
      )
    }
  ]

  const walletSnapshot = JSON.parse(JSON.stringify(entry.wallet || {}))
  const chipnetSnapshot = JSON.parse(JSON.stringify(entry.chipnet || {}))
  const targetSnapshot = network === 'chipnet' ? chipnetSnapshot : walletSnapshot
  const existingBch = targetSnapshot.bch || {}
  const nextReceivingIndex = Math.max(
    Number.isInteger(existingBch.lastAddressIndex)
      ? existingBch.lastAddressIndex
      : -1,
    discoveryResult.highestReceivingIndex + 1,
    0
  )
  const nextChangeIndex = Math.max(
    (existing.lastUsedChangeAddressIndex ?? -1) + 1,
    discoveryResult.highestChangeIndex + 1,
    0
  )
  const nextAddressSet = getAddressSetAt(nextReceivingIndex)
  const nextChangeSet = getAddressSetAt(nextChangeIndex)

  targetSnapshot.bch = {
    ...existingBch,
    lastAddress: nextAddressSet.receiving,
    lastChangeAddress: nextChangeSet.change,
    lastAddressIndex: nextReceivingIndex
  }

  return {
    indexValues,
    walletSnapshot,
    chipnetSnapshot,
    name: entry.name || '',
    deleted: Boolean(entry.deleted)
  }
}
