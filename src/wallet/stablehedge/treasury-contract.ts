import { Contract, ElectrumNetworkProvider } from "cashscript"
import type { Artifact } from "cashscript"
import { hexToBin } from "bitauth-libauth-v3"
import { getStablehedgeBackend } from "./api"
import type { TreasuryContractApiData } from "./interfaces"

/**
 * 
 * @param {Object} opts 
 * @param {import("src/wallet/stablehedge/interfaces").TreasuryContractApiData} opts.treasuryContract
 */
export async function getTreasuryContractInstance(opts: { treasuryContract: TreasuryContractApiData }) {
  const treasuryContract = opts?.treasuryContract
  const isChipnet = treasuryContract?.address?.startsWith?.('bchtest:')
  const backend = getStablehedgeBackend(isChipnet)
  
  const params = { version: opts?.treasuryContract?.version }
  const { data } = await backend.get<{ artifact: Artifact }>(`stablehedge/treasury-contracts/artifact/`, { params })

  const p2sh20Length = isChipnet ? 50 : 54
  const contractType = treasuryContract?.address?.length <= p2sh20Length ? 'p2sh20' : 'p2sh32'
  const provider = new ElectrumNetworkProvider(isChipnet ? 'chipnet' : 'mainnet')

  const contractParams = [
    hexToBin(treasuryContract?.auth_token_id).reverse(),
    hexToBin(treasuryContract?.pubkey1),
    hexToBin(treasuryContract?.pubkey2),
    hexToBin(treasuryContract?.pubkey3),
    hexToBin(treasuryContract?.pubkey4),
    hexToBin(treasuryContract?.pubkey5),
  ]

  if (treasuryContract.version === 'v2') {
    contractParams.push(hexToBin(treasuryContract?.anyhedge_bytecode_fingerprint));
    contractParams.push(hexToBin(treasuryContract?.fiat_token?.category).reverse());
    contractParams.push(hexToBin(treasuryContract?.price_oracle_pubkey));
    contractParams.push(hexToBin(treasuryContract?.redemption_contract_bytecode_fingerprint));
  }

  const contract = new Contract(data?.artifact, contractParams, { contractType, provider })

  if (treasuryContract?.address && contract.address != treasuryContract?.address) {
    console.warn(`Treasury contract mismatch, expected '${treasuryContract?.address}', got '${contract.address}'`, {
      artifact: data?.artifact,
      contract,
      treasuryContract,
    })
    throw new Error('Compiled contract mismatch')
  }

  return contract
}
