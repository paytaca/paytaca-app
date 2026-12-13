import { Contract, ElectrumNetworkProvider } from 'cashscript'
import { binToHex, hexToBin } from '@bitauth/libauth'
import { sha256 } from '@bitauth/libauth'
import TransferWithTimeoutArtifact from 'src/cashscripts/vaults/TransferWithTimeout.json'
import HodlVaultArtifact from 'src/cashscripts/vaults/HodlVault.json'
import MecenasArtifact from 'src/cashscripts/vaults/Mecenas.json'
import MecenasV2Artifact from 'src/cashscripts/vaults/MecenasV2.json'
import {
  VAULT_CONTRACT_TYPE,
  buildContractArgs,
  getVaultTemplate,
} from 'src/wallet/vaults/templates'

const ARTIFACTS = {
  'transfer-with-timeout@1': TransferWithTimeoutArtifact,
  'hodl-vault@1': HodlVaultArtifact,
  'mecenas@1': MecenasArtifact,
  'mecenas@2': MecenasV2Artifact,
}

const providers = {}

function getVaultArtifact(templateId, templateVersion) {
  const artifact = ARTIFACTS[`${templateId}@${templateVersion}`]
  if (!artifact) throw new Error(`Missing vault contract artifact for ${templateId} v${templateVersion}`)
  return artifact
}

export function getVaultArtifactHash(templateId, templateVersion) {
  const artifact = getVaultArtifact(templateId, templateVersion)
  return binToHex(sha256.hash(hexToBin(artifact.bytecode)))
}

export function getVaultProvider(isChipnet) {
  const network = isChipnet ? 'chipnet' : 'mainnet'
  if (!providers[network]) {
    providers[network] = new ElectrumNetworkProvider(network)
  }
  return providers[network]
}

export function deriveVaultAddress(templateId, templateVersion, params, isChipnet) {
  const artifact = getVaultArtifact(templateId, templateVersion)
  const contract = new Contract(
    artifact,
    buildContractArgs(templateId, templateVersion, params),
    { provider: getVaultProvider(isChipnet), contractType: VAULT_CONTRACT_TYPE }
  )
  return contract.address
}

export function buildVaultContract(vault, isChipnet) {
  const template = getVaultTemplate(vault.template_id, vault.template_version)
  if (!template) throw new Error('Unsupported vault template')
  if (vault.contract_type && vault.contract_type !== VAULT_CONTRACT_TYPE) {
    throw new Error('Unsupported vault contract type')
  }
  const artifact = getVaultArtifact(template.id, template.version)

  const contract = new Contract(
    artifact,
    buildContractArgs(template.id, template.version, vault.params),
    { provider: getVaultProvider(isChipnet), contractType: VAULT_CONTRACT_TYPE }
  )

  if (contract.address !== vault.address) {
    throw new Error('Vault address does not match its stored parameters')
  }
  return contract
}
