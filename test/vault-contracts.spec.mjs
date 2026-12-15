import assert from 'node:assert/strict'
import axios from 'axios'
import { OracleData } from '@generalprotocols/price-oracle'
import { binToHex, encodePrivateKeyWif, hexToBin, secp256k1 } from '@bitauth/libauth'
import {
  MECENAS_MINER_FEE,
  VAULT_ORACLE_PUBKEY,
  VAULT_TEMPLATES,
  addressToPkh,
  buildContractArgs,
  buildTemplateParams,
  describeVaultParams,
  getLatestVaultTemplateVersion,
  getVaultTemplate,
  getVaultTemplateVersions,
  isVaultDepositClosed,
  mecenasEligibleUtxos,
  mecenasOutputs,
  mecenasPledgeWaitBlocks,
  mecenasUtxoMatures,
  pubkeyToPkh,
  pkhToAddress,
  shouldArchiveExpiredVault,
} from '../src/wallet/vaults/templates.js'
import {
  buildVaultContract,
  deriveVaultAddress,
  getVaultArtifactHash,
} from '../src/wallet/vaults/contract.js'
import { parseOracleResponse, priceTargetFromPercentIncrease } from '../src/wallet/vaults/oracle.js'
import { resolveSignablePkhs, resolveWalletAddress } from '../src/wallet/vaults/transactions.js'
import MecenasArtifact from 'src/cashscripts/vaults/Mecenas.json'
import MecenasV2Artifact from 'src/cashscripts/vaults/MecenasV2.json'

const OTHER_ADDRESS = 'bitcoincash:qqrswpc8qurswpc8qurswpc8qurswpc8qutdt3aw7w'
const OWNER_PUBKEY = binToHex(secp256k1.derivePublicKeyCompressed(new Uint8Array(32).fill(1)))
const RECIPIENT_PUBKEY = binToHex(secp256k1.derivePublicKeyCompressed(new Uint8Array(32).fill(2)))
const FAKE_PUBKEY = '02' + '11'.repeat(32)
const OWNER_PKH = pubkeyToPkh(OWNER_PUBKEY)
const RECIPIENT_ADDRESS = pkhToAddress(pubkeyToPkh(RECIPIENT_PUBKEY), false)
const TRANSFER_PARAMS = {
  sender: OWNER_PKH,
  recipient: pubkeyToPkh(RECIPIENT_PUBKEY),
  timeout: 1780000000,
}
const HODL_PARAMS = {
  owner_pk: OWNER_PUBKEY,
  oracle_pk: VAULT_ORACLE_PUBKEY,
  min_timestamp: 1780000000,
  price_target: 123456,
}
const MECENAS_PARAMS = {
  recipient: pubkeyToPkh(RECIPIENT_PUBKEY),
  funder: '44'.repeat(20),
  pledge: 100000,
}
const MECENAS_V2_PARAMS = { ...MECENAS_PARAMS, period: 4320 }

describe('vault contract version registry', () => {
  it('resolves the registered version and refuses an unknown one', () => {
    assert.deepEqual(getVaultTemplateVersions('transfer-with-timeout'), ['1'])
    assert.equal(getLatestVaultTemplateVersion('transfer-with-timeout'), '1')
    assert.equal(getVaultTemplate('transfer-with-timeout', '1').id, 'transfer-with-timeout')
    assert.equal(getVaultTemplate('transfer-with-timeout', '2'), undefined)
    assert.equal(getVaultTemplate('unknown-template', '1'), undefined)
  })

  it('keeps older Mecenas instances on v1 while new ones use v2', () => {
    assert.deepEqual(getVaultTemplateVersions('mecenas'), ['2', '1'])
    assert.equal(getLatestVaultTemplateVersion('mecenas'), '2')
    assert.equal(getVaultTemplate('mecenas', '1').descriptionKey, 'MecenasDescription')
    assert.equal(getVaultTemplate('mecenas', '2').descriptionKey, 'MecenasV2Description')
  })

  it('builds constructor arguments only for a registered id and version', () => {
    const params = { sender: OWNER_PKH, recipient: '33'.repeat(20), timeout: 1780000000 }
    const args = buildContractArgs('transfer-with-timeout', '1', params)
    assert.deepEqual(args.map((arg) => typeof arg === 'bigint' ? arg : Buffer.from(arg).toString('hex')), [
      OWNER_PKH,
      '33'.repeat(20),
      1780000000n,
    ])
    assert.throws(
      () => buildContractArgs('transfer-with-timeout', '2', params),
      /Unsupported vault template: transfer-with-timeout@2/
    )

    const mecenasArgs = buildContractArgs('mecenas', '2', MECENAS_V2_PARAMS)
    assert.deepEqual(
      mecenasArgs.map((arg) => (typeof arg === 'bigint' ? arg : Buffer.from(arg).toString('hex'))),
      [MECENAS_V2_PARAMS.recipient, MECENAS_V2_PARAMS.funder, 100000n, 4320n]
    )
  })

  it('converts the pledge interval from days to blocks', () => {
    const params = buildTemplateParams(
      'mecenas',
      '2',
      { recipient: RECIPIENT_ADDRESS, pledgeBch: '0.001', periodDays: 30 },
      { pubkey: OWNER_PUBKEY, pkh: OWNER_PKH, isChipnet: false }
    )
    assert.equal(params.period, 4320)
    assert.match(describeVaultParams({ template_id: 'mecenas', template_version: '2', params })[3].value, /4320 blocks/)
    assert.throws(
      () =>
        buildTemplateParams(
          'mecenas',
          '2',
          { recipient: RECIPIENT_ADDRESS, pledgeBch: '0.001', periodDays: 456 },
          { pubkey: OWNER_PUBKEY, pkh: OWNER_PKH, isChipnet: false }
        ),
      /between 1 and 455 days/
    )
  })

  it('binds a new vault to the selected version and stores its parameters', () => {
    const params = buildTemplateParams(
      'transfer-with-timeout',
      '1',
      {
        recipient: RECIPIENT_ADDRESS,
        recipientPubkey: RECIPIENT_PUBKEY,
        timeoutAt: '2030-01-01T00:00:00Z',
      },
      { pubkey: OWNER_PUBKEY, pkh: OWNER_PKH, isChipnet: false }
    )
    assert.equal(params.sender, OWNER_PKH)
    assert.equal(params.recipient, pubkeyToPkh(RECIPIENT_PUBKEY))
    assert.equal(params.recipient_pubkey, RECIPIENT_PUBKEY)
    assert.equal(params.timeout, Math.floor(new Date('2030-01-01T00:00:00Z').getTime() / 1000))
  })

  it('rejects a recipient public key that does not match the address', () => {
    assert.throws(
      () =>
        buildTemplateParams(
          'transfer-with-timeout',
          '1',
          {
            recipient: OTHER_ADDRESS,
            recipientPubkey: RECIPIENT_PUBKEY,
            timeoutAt: '2030-01-01T00:00:00Z',
          },
          { pubkey: OWNER_PUBKEY, pkh: OWNER_PKH, isChipnet: false }
        ),
      /does not match/
    )
  })

  it('describes a versioned record with its stored parameters', () => {
    const labels = describeVaultParams(
      {
        template_id: 'transfer-with-timeout',
        template_version: '1',
        params: {
          sender: OWNER_PKH,
          recipient: pubkeyToPkh(RECIPIENT_PUBKEY),
          recipient_pubkey: RECIPIENT_PUBKEY,
          timeout: 1780000000,
        },
      },
      false
    )
    assert.deepEqual(
      labels.map((item) => item.labelKey),
      ['Sender', 'Recipient', 'RecipientPublicKey', 'ReclaimAfter']
    )
  })

  it('keeps the oracle key the HODL vault was created with', () => {
    const params = buildTemplateParams(
      'hodl-vault',
      '1',
      { priceUsd: 1234.56 },
      { pubkey: OWNER_PUBKEY, pkh: OWNER_PKH, isChipnet: false }
    )
    assert.equal(params.owner_pk, OWNER_PUBKEY)
    assert.equal(params.oracle_pk, VAULT_ORACLE_PUBKEY)
    assert.equal(params.price_target, 123456)
    assert.equal(getVaultTemplate('hodl-vault', '1').oracle.publicKey, VAULT_ORACLE_PUBKEY)
    assert.throws(
      () =>
        buildTemplateParams(
          'hodl-vault',
          '2',
          { priceUsd: 1234.56 },
          { pubkey: OWNER_PUBKEY, pkh: OWNER_PKH, isChipnet: false }
        ),
      /Unsupported vault template: hodl-vault@2/
    )
  })

  it('describes the HODL oracle by provider and feed', () => {
    const labels = describeVaultParams(
      {
        template_id: 'hodl-vault',
        template_version: '1',
        params: HODL_PARAMS,
      },
      false
    )
    assert.deepEqual(
      labels.map((item) => item.labelKey),
      ['OwnerAddress', 'PriceOracle', 'OraclePublicKey', 'PriceTargetUSD', 'OracleMessageAfter']
    )
    assert.equal(labels.find((item) => item.labelKey === 'PriceOracle').value, 'General Protocols (BCH/USD)')
  })

  it('does not mislabel a HODL vault with an unknown oracle key', () => {
    const labels = describeVaultParams(
      {
        template_id: 'hodl-vault',
        template_version: '1',
        params: { ...HODL_PARAMS, oracle_pk: '02' + '33'.repeat(32) },
      },
      false
    )
    assert.equal(labels.find((item) => item.labelKey === 'PriceOracle').value, 'Unrecognized oracle (Unknown feed)')
  })
})

describe('vault contract addresses', () => {
  it('derives deterministic addresses from the checked-in artifacts', () => {
    assert.equal(
      deriveVaultAddress('transfer-with-timeout', '1', TRANSFER_PARAMS, true),
      'bchtest:p0wdwx920vauhgp6kg05547t997tvjqampg2xhnc068f6556sczu600v2463a'
    )
    assert.equal(
      deriveVaultAddress('hodl-vault', '1', HODL_PARAMS, true),
      'bchtest:p0vj6vw4z5246nahx4eu3whmqse2gaj3fv44x9p5yxjqx95vnx2fg0dcllvtq'
    )
    assert.equal(
      deriveVaultAddress('mecenas', '1', MECENAS_PARAMS, true),
      'bchtest:pdjkr2ygrk9zz04f2gmc9r8vddvm6dl3xg5zqcjkjhetrpxvttvtzmfw2vj7c'
    )
    assert.equal(
      deriveVaultAddress('mecenas', '2', MECENAS_V2_PARAMS, true),
      'bchtest:p0df3ktwe6ws24ynw5dyfe5e63n6f70vv4muacz2sh7f930aqzjr784tjeff6'
    )
  })

  it('refuses a stored address that does not match the rebuilt contract', () => {
    const vault = {
      template_id: 'transfer-with-timeout',
      template_version: '1',
      contract_type: 'p2sh32',
      address: 'bchtest:p0wdwx920vauhgp6kg05547t997tvjqampg2xhnc068f6556sczu600v2463a',
      params: TRANSFER_PARAMS,
    }
    assert.equal(buildVaultContract(vault, true).address, vault.address)
    assert.throws(
      () => buildVaultContract({ ...vault, address: 'bchtest:qqrswpc8qurswpc8qurswpc8qurswpc8qutdt3aw7w' }, true),
      /does not match/
    )
  })

  it('hashes the artifact bytecode for display', () => {
    const hash = getVaultArtifactHash('transfer-with-timeout', '1')
    assert.match(hash, /^[0-9a-f]{64}$/)
    assert.notEqual(hash, getVaultArtifactHash('mecenas', '1'))
    assert.notEqual(
      getVaultArtifactHash('mecenas', '1'),
      getVaultArtifactHash('mecenas', '2')
    )
  })
})

describe('vault address helpers', () => {
  it('round-trips a P2PKH address to its public key hash', () => {
    assert.equal(addressToPkh(RECIPIENT_ADDRESS, false), pubkeyToPkh(RECIPIENT_PUBKEY))
  })

  it('rejects the wrong network and malformed public keys', () => {
    assert.throws(() => addressToPkh(RECIPIENT_ADDRESS, true), /bchtest/)
    assert.throws(() => pubkeyToPkh('02not-a-key'), /Invalid public key/)
    assert.throws(() => pubkeyToPkh(FAKE_PUBKEY), /not a valid curve point/)
  })

  it('normalizes case but rejects uncompressed public keys', () => {
    assert.equal(pubkeyToPkh(OWNER_PUBKEY.toUpperCase()), pubkeyToPkh(OWNER_PUBKEY))
    assert.throws(() => pubkeyToPkh('04' + '33'.repeat(64)), /Invalid public key/)
  })
})

describe('mecenas payout math', () => {
  it('keeps the JS miner fee in sync with the contract sources', () => {
    for (const artifact of [MecenasArtifact, MecenasV2Artifact]) {
      assert.match(
        artifact.source,
        /int minerFee = 1000;/,
        `${artifact.contractName} must declare minerFee = 1000 to match MECENAS_MINER_FEE`
      )
    }
  })

  it('splits the pledge and change while leaving the miner fee', () => {
    const outputs = mecenasOutputs(1000000n, 100000n)
    assert.equal(outputs.recipient, 100000n)
    assert.equal(outputs.vault, 899000n)
    assert.equal(
      outputs.recipient + outputs.vault + MECENAS_MINER_FEE,
      1000000n
    )
  })

  it('pays the remaining balance when the change is below the pledge', () => {
    const outputs = mecenasOutputs(201000n, 100000n)
    assert.equal(outputs.recipient, 200000n)
    assert.equal(outputs.vault, 0n)
  })

  it('refuses a balance that only covers the fee', () => {
    assert.throws(() => mecenasOutputs(100000n, 100000n), /does not cover/)
  })
})

describe('mecenas v2 pledge maturity', () => {
  const utxo = { value: '1000000', block: 100 }

  it('matures only after the configured number of blocks', () => {
    assert.equal(mecenasUtxoMatures(utxo, 4418, 4320), false)
    assert.equal(mecenasUtxoMatures(utxo, 4419, 4320), true)
    assert.equal(mecenasUtxoMatures(utxo, 4419, 0), true)
    assert.equal(mecenasUtxoMatures({ ...utxo, block: null }, 5000, 4320), false)
  })

  it('reports the wait for the next pledge and ignores underfunded UTXOs', () => {
    assert.equal(mecenasPledgeWaitBlocks([utxo], 4100, 4320, 100000), 319)
    assert.equal(mecenasPledgeWaitBlocks([utxo], 4419, 4320, 100000), 0)
    assert.equal(
      mecenasPledgeWaitBlocks([{ value: '100000', block: 100 }], 4419, 4320, 100000),
      4320
    )
    assert.equal(mecenasPledgeWaitBlocks([utxo], null, 4320, 100000), 4320)
  })

  it('counts only UTXOs that can fund a pledge as deposits', () => {
    const deposits = [
      { value: '1000000', block: 100 },
      { value: '100000', block: 100 },
      { value: '102001', block: 100 },
    ]
    assert.deepEqual(mecenasEligibleUtxos(deposits, 100000), [deposits[0], deposits[2]])
  })
})

describe('vault deposit lifecycle', () => {
  const vault = { template_id: 'transfer-with-timeout', params: { timeout: 1000 } }

  it('closes deposits for archived vaults', () => {
    assert.equal(isVaultDepositClosed({ ...vault, is_archived: true }, 0, 0), true)
  })

  it('closes deposits once the network median time passes the timeout', () => {
    assert.equal(isVaultDepositClosed(vault, 1001, 999000), true)
  })

  it('falls back to local time when network time is unavailable', () => {
    assert.equal(isVaultDepositClosed(vault, null, 1000000), true)
  })

  it('keeps deposits open before the timeout', () => {
    assert.equal(isVaultDepositClosed(vault, 999, 999000), false)
  })

  it('does not close templates without a timeout', () => {
    assert.equal(isVaultDepositClosed({ template_id: 'mecenas', params: {} }, 9999, 9999), false)
  })

  it('closes the only Mecenas deposit once it is recorded or indexed', () => {
    const mecenas = { template_id: 'mecenas', params: {} }
    assert.equal(isVaultDepositClosed({ ...mecenas, has_deposit: true }, null, 0), true)
    assert.equal(
      isVaultDepositClosed({ ...mecenas, deposit_txid: 'ab'.repeat(32) }, null, 0),
      true
    )
  })
})

describe('vault retirement', () => {
  const vault = { template_id: 'transfer-with-timeout', params: { timeout: 1000 } }

  it('archives only after the reclaim deadline with an empty balance', () => {
    assert.equal(
      shouldArchiveExpiredVault(vault, { deadlinePassed: true, balance: 0n }),
      true
    )
  })

  it('keeps the vault while it still has a balance', () => {
    assert.equal(
      shouldArchiveExpiredVault(vault, { deadlinePassed: true, balance: 1n }),
      false
    )
  })

  it('keeps the vault before the reclaim deadline', () => {
    assert.equal(
      shouldArchiveExpiredVault(vault, { deadlinePassed: false, balance: 0n }),
      false
    )
  })

  it('does not archive archived, unsubscribed, or non-timeout vaults', () => {
    assert.equal(
      shouldArchiveExpiredVault({ ...vault, is_archived: true }, {
        deadlinePassed: true,
        balance: 0n,
      }),
      false
    )
    assert.equal(
      shouldArchiveExpiredVault(vault, {
        deadlinePassed: true,
        balance: 0n,
        isSubscribed: false,
      }),
      false
    )
    assert.equal(
      shouldArchiveExpiredVault(
        { template_id: 'mecenas', params: {} },
        { deadlinePassed: true, balance: 0n }
      ),
      false
    )
  })
})

describe('vault template versioning', () => {
  it('keeps resolving an existing record to its stored version after a new one is registered', () => {
    const v1 = getVaultTemplate('transfer-with-timeout', '1')
    VAULT_TEMPLATES.push({ ...v1, version: '2' })
    try {
      assert.deepEqual(getVaultTemplateVersions('transfer-with-timeout'), ['2', '1'])
      assert.equal(getLatestVaultTemplateVersion('transfer-with-timeout'), '2')
      assert.equal(getVaultTemplate('transfer-with-timeout', '1').version, '1')
    } finally {
      VAULT_TEMPLATES.pop()
    }
  })
})

describe('oracle message verification', () => {
  const privateKey = new Uint8Array(32).fill(7)
  const publicKey = binToHex(secp256k1.derivePublicKeyCompressed(privateKey))
  const wif = encodePrivateKeyWif(privateKey, 'mainnet')

  it('computes a target from the current price and a percentage increase', () => {
    assert.equal(priceTargetFromPercentIncrease(18629, 0), 18629)
    assert.equal(priceTargetFromPercentIncrease(18629, 5), 19560)
    assert.equal(priceTargetFromPercentIncrease(18629, 10), 20492)
    assert.equal(priceTargetFromPercentIncrease(18629, 20), 22355)
    assert.throws(() => priceTargetFromPercentIncrease(0, 5), /current oracle price/)
    assert.throws(() => priceTargetFromPercentIncrease(18629, -1), /increase is invalid/)
  })

  it('accepts a signed price message and exposes timestamp and price', async () => {
    const message = await OracleData.createPriceMessage(1780000000, 12, 3, 18629)
    const signature = await OracleData.signMessage(message, wif)
    const parsed = await parseOracleResponse(
      {
        oracleMessages: [
          {
            message: binToHex(message),
            signature: binToHex(signature),
            publicKey,
          },
        ],
      },
      publicKey
    )
    assert.equal(parsed.timestamp, 1780000000)
    assert.equal(parsed.price, 18629)
    assert.equal(parsed.messageSequence, 12)
    assert.equal(parsed.priceSequence, 3)
  })

  it('rejects a tampered signature and an unexpected signer', async () => {
    const message = await OracleData.createPriceMessage(1780000000, 12, 3, 18629)
    const signature = await OracleData.signMessage(message, wif)
    const tampered = new Uint8Array(signature)
    tampered[tampered.length - 1] ^= 1
    await assert.rejects(
      parseOracleResponse(
        {
          oracleMessages: [
            {
              message: binToHex(message),
              signature: binToHex(tampered),
              publicKey,
            },
          ],
        },
        publicKey
      ),
      /invalid/
    )
    await assert.rejects(
      parseOracleResponse(
        {
          oracleMessages: [
            {
              message: binToHex(message),
              signature: binToHex(signature),
              publicKey: VAULT_ORACLE_PUBKEY,
            },
          ],
        },
        publicKey
      ),
      /unexpected key/
    )
  })
})

describe('vault transaction destinations', () => {
  it('derives the wallet address when the stored receive address is empty', async () => {
    const wallet = {
      getAddressSetAt: async (index) => ({
        receiving: `bitcoincash:qreceive${index}`,
        change: `bitcoincash:qchange${index}`,
      }),
    }

    assert.equal(await resolveWalletAddress(wallet, '', 3, 'receiving'), 'bitcoincash:qreceive3')
    assert.equal(await resolveWalletAddress(wallet, '  ', 4, 'change'), 'bitcoincash:qchange4')
    assert.equal(
      await resolveWalletAddress(wallet, 'bitcoincash:qprovided', 3, 'receiving'),
      'bitcoincash:qprovided'
    )
    await assert.rejects(
      resolveWalletAddress({}, '', 0, 'receiving'),
      /receive address is unavailable/
    )
  })
})

describe('vault wallet signability', () => {
  const addressKey = new Uint8Array(32).fill(9)
  const addressWif = encodePrivateKeyWif(addressKey, 'mainnet')
  const addressPkh = pubkeyToPkh(binToHex(secp256k1.derivePublicKeyCompressed(addressKey)))

  async function withAddressPath (addressPath, run) {
    const originalAdapter = axios.defaults.adapter
    axios.defaults.adapter = async () => ({
      status: 200,
      data: { address_path: addressPath },
    })
    try {
      return await run()
    } finally {
      axios.defaults.adapter = originalAdapter
    }
  }

  it('matches a vault address to a key at any wallet address index', async () => {
    const wallet = {
      getPrivateKey: async (path) => (path === '0/3' ? addressWif : null),
    }
    const signable = await resolveSignablePkhs(wallet, [addressPkh], 5, false)
    assert.equal(signable.has(addressPkh), true)
    assert.equal(signable.size, 1)
  })

  it('uses the stored address path when it is outside the local index range', async () => {
    await withAddressPath('0/7', async () => {
      const wallet = {
        getPrivateKey: async (path) => (path === '0/7' ? addressWif : null),
      }
      const signable = await resolveSignablePkhs(wallet, [addressPkh], 1, false)
      assert.equal(signable.has(addressPkh), true)
    })
  })

  it('reports no match when the wallet cannot sign for the vault address', async () => {
    await withAddressPath('', async () => {
      const wallet = {
        getPrivateKey: async () => {
          throw new Error('read only')
        },
      }
      const signable = await resolveSignablePkhs(wallet, [addressPkh], 1, false)
      assert.equal(signable.size, 0)
    })
  })
})
