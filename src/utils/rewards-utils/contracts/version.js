export const LATEST_PROMO_CONTRACT_VERSION = 'v2'
export const SUPPORTED_PROMO_CONTRACT_VERSIONS = ['v1', 'v2']

let missingVersionWarned = false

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
  if (version) return version

  if (!missingVersionWarned) {
    missingVersionWarned = true
    const promoId = record?.pk ?? record?.id
    const suffix = promoId != null ? ` for promo ${promoId}` : ''
    console.warn(
      `[rewards] promo contract version missing${suffix}; falling back to ${LATEST_PROMO_CONTRACT_VERSION}`
    )
  }

  return LATEST_PROMO_CONTRACT_VERSION
}
