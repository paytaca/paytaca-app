export const LATEST_PROMO_CONTRACT_VERSION = 'v2'
export const SUPPORTED_PROMO_CONTRACT_VERSIONS = ['v1', 'v2']

export function isSupportedPromoContractVersion (version) {
  return SUPPORTED_PROMO_CONTRACT_VERSIONS.includes(version)
}

function describeVersion (version) {
  return typeof version === 'string' ? `"${version}"` : String(version)
}

export function assertPromoContractVersion (version) {
  if (!isSupportedPromoContractVersion(version)) {
    throw new Error(`Unsupported PromoContract version: ${describeVersion(version)}`)
  }
  return version
}

export function resolvePromoContractVersion (record) {
  const version = record?.contract_version
  return version || LATEST_PROMO_CONTRACT_VERSION
}
