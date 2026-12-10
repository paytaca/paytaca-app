/**
 * BCH Bull stops accepting new contracts at 00:00 UTC on Tuesday, 15 December 2026.
 * Existing contracts stay operable, so only contract creation is gated.
 * @see https://www.bchbull.com/retirement-faq
 */
export const NEW_CONTRACT_CUTOFF_TIMESTAMP = Date.parse('2026-12-15T00:00:00Z')

export function isNewContractCreationDisabled (now = Date.now()) {
  return Number(now) >= NEW_CONTRACT_CUTOFF_TIMESTAMP
}
