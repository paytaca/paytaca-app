import {
  SigningSerializationFlag,
  binToHex,
  decodeAuthenticationInstructions,
  encodeLockingBytecodeP2pkh,
  encodeTransaction,
  generateSigningSerializationBCH,
  generateTransaction,
  hash160,
  hash256,
  hexToBin,
  lockingBytecodeToCashAddress,
  secp256k1,
  sha256,
  type Output,
  type TransactionBCH,
} from 'bitauth-libauth-v3'

interface SignContractInfo {
  artifact?: { contractName?: string }
  redeemScript?: Uint8Array | string
  abiFunction?: { inputs?: Array<{ type?: string } | null | undefined> }
}

export type SignSourceOutput = Output & {
  unlockingBytecode?: Uint8Array
  contract?: SignContractInfo
}

export interface SignBchTransactionParams {
  transaction: TransactionBCH
  sourceOutputs: SignSourceOutput[]
  resolveKey: (lockingBytecode: Uint8Array, inputIndex: number) => { privateKey: Uint8Array, publicKey: Uint8Array } | null | undefined
  prefix?: string
}

type InstructionData = { data?: Uint8Array | string } | undefined

export function parseExtendedJson(jsonString: string) {
  const uint8ArrayRegex = /^<Uint8Array: 0x(?<hex>[0-9a-f]*)>$/u;
  const bigIntRegex = /^<bigint: (?<bigint>[0-9]*)n>$/;

  return JSON.parse(jsonString, (_key, value: unknown) => {
    if (typeof value === "string") {
      const bigintMatch = value.match(bigIntRegex);
      if (bigintMatch) return BigInt(bigintMatch[1]!);
      const uint8ArrayMatch = value.match(uint8ArrayRegex);
      if (uint8ArrayMatch) return hexToBin(uint8ArrayMatch[1]!);
    }
    return value;
  });
}

/**
 * @param {Uint8Array} privateKey
 * @param {string} [prefix]
 */
export function privateKeyToCashAddress(privateKey: Uint8Array, prefix?: 'bitcoincash' | 'bchtest' | 'bchreg') {
  const pubkeyCompressed = secp256k1.derivePublicKeyCompressed(privateKey)
  if (typeof pubkeyCompressed === 'string') throw new Error(pubkeyCompressed)
  const pkhash = hash160(pubkeyCompressed)
  const lockingBytecode = encodeLockingBytecodeP2pkh(pkhash)
  const result = lockingBytecodeToCashAddress({ bytecode: lockingBytecode, prefix } as Parameters<typeof lockingBytecodeToCashAddress>[0])
  if (typeof result === 'string') throw new Error(result)
  return result.address
}

export function signBchTxError(...args: unknown[]) {
  const error = new Error(String(args))
  error.name = 'SignBCHTransactionError'
  return error
}

/**
 * Extract the contract (redeem) script from an unlocking bytecode by taking
 * the last authentication instruction, which is a push of the full redeem
 * script committed in the P2SH/P2SH32 locking bytecode.
 * @param {Uint8Array} unlockingBytecode
 * @returns {Uint8Array|undefined}
 */
export function extractContractBytecode(unlockingBytecode: Uint8Array | undefined): Uint8Array | undefined {
  if (!unlockingBytecode) return undefined
  const decoded = decodeAuthenticationInstructions(unlockingBytecode)
  if (typeof decoded === 'string') return undefined
  let script = (decoded.splice(-1)[0] as InstructionData)?.data
  if (typeof script === 'string') {
    try {
      script = hexToBin(script)
    } catch (error) {
      return undefined
    }
  }
  return script?.length ? script : undefined
}

function unlockingBytecodeHexHasSignature(unlockingBytecodeHex: string, publicKey: Uint8Array, sighash: Uint8Array) {
  let decoded
  try {
    decoded = decodeAuthenticationInstructions(hexToBin(unlockingBytecodeHex))
  } catch {
    return false
  }
  if (typeof decoded === 'string') return false
  return decoded.some((instruction) => {
    let data = (instruction as InstructionData)?.data
    if (!data?.length) return false
    if (typeof data === 'string') {
      try {
        data = hexToBin(data)
      } catch {
        return false
      }
    }
    if (data.length < 65 || data.length > 73) return false
    if (data[data.length - 1] !== 0x61) return false
    const body = data.subarray(0, data.length - 1)
    try {
      if (body.length === 64) return secp256k1.verifySignatureSchnorr(body, publicKey, sighash)
      return secp256k1.verifySignatureDER(body, publicKey, sighash)
    } catch {
      return false
    }
  })
}

/**
 * Sign a BCH transaction, handling both P2PKH and CashScript contract inputs.
 *
 * @param {Object} params
 * @param {Object} params.transaction - The decoded transaction template
 * @param {Array} params.sourceOutputs - Source outputs indexed by input position
 * @param {Function} params.resolveKey - (lockingBytecode, inputIndex) => { privateKey, publicKey } | null
 * @param {string} [params.prefix] - Address prefix ('bitcoincash' or 'bchtest')
 * @returns {{ signedTransaction: string, signedTransactionHash: string }}
 */
export function signBchTransaction({ transaction, sourceOutputs, resolveKey, prefix }: SignBchTransactionParams) {
  if (!transaction || typeof transaction !== 'object' || !Array.isArray(transaction.inputs)) {
    throw signBchTxError('Invalid transaction: expected a decoded transaction object')
  }

  const txTemplate = { ...transaction, inputs: transaction.inputs.map(i => ({ ...i })) }

  for (const [index, input] of txTemplate.inputs.entries()) {
    const sourceOutput = sourceOutputs[index]
    if (!sourceOutput) continue

    const resolved = resolveKey(sourceOutput.lockingBytecode, index)
    if (!resolved) continue

    const { privateKey, publicKey } = resolved

    if (sourceOutput?.contract?.artifact?.contractName) {
      // CashScript contract input — replace signature/pubkey placeholders
      let unlockingBytecodeHex = binToHex(sourceOutput.unlockingBytecode!)
      const sigPlaceholder = "41" + binToHex(Uint8Array.from(Array(65)))
      const pubkeyPlaceholder = "21" + binToHex(Uint8Array.from(Array(33)))

      // Verify the redeem script matches the locking bytecode's script hash
      // This prevents malicious dApps from substituting a different contract's redeem script
      let coveredBytecode: Uint8Array | string | undefined = extractContractBytecode(sourceOutput.unlockingBytecode)
      if (!coveredBytecode) {
        coveredBytecode = sourceOutputs[index]!.contract?.redeemScript
        if (typeof coveredBytecode === 'string') {
          try {
            coveredBytecode = hexToBin(coveredBytecode)
          } catch (error) {
            coveredBytecode = undefined
          }
        }
      }
      if (!coveredBytecode) {
        throw signBchTxError('Not enough information provided, please include contract redeemScript')
      }
      const lockBytecodeHex = binToHex(sourceOutput.lockingBytecode)
      const p2sh20Match = lockBytecodeHex.match(/^a914([0-9a-f]{40})87$/)
      const p2sh32Match = lockBytecodeHex.match(/^aa20([0-9a-f]{64})87$/)
      if (p2sh20Match) {
        const expectedHash = p2sh20Match[1]
        const actualHash = binToHex(hash160(coveredBytecode))
        if (actualHash !== expectedHash) {
          throw signBchTxError('Redeem script does not match P2SH locking bytecode')
        }
      } else if (p2sh32Match) {
        const expectedHash = p2sh32Match[1]
        const actualHash = binToHex(hash256(coveredBytecode))
        if (actualHash !== expectedHash) {
          console.error('P2SH32 locking bytecode mismatch', {
            lockingBytecode: lockBytecodeHex,
            expectedHash,
            actualHash,
            coveredBytecode: binToHex(coveredBytecode)
          })
          throw signBchTxError('Redeem script does not match P2SH32 locking bytecode')
        }
      } else {
        throw signBchTxError('Contract input locking bytecode is not valid P2SH/P2SH32')
      }

      const hashType = SigningSerializationFlag.allOutputs | SigningSerializationFlag.utxos | SigningSerializationFlag.forkId
      const context = { inputIndex: index, sourceOutputs, transaction }
      const signingSerializationType = new Uint8Array([hashType])

      const sighashPreimage = generateSigningSerializationBCH(context, { coveredBytecode, signingSerializationType })
      const sighash = hash256(sighashPreimage)

      if (unlockingBytecodeHex.indexOf(sigPlaceholder) !== -1) {
        const signature = secp256k1.signMessageHashSchnorr(privateKey, sighash)
        if (typeof signature === 'string') throw signBchTxError(signature)
        const sig = Uint8Array.from([...signature, hashType])

        unlockingBytecodeHex = unlockingBytecodeHex.replace(sigPlaceholder, "41" + binToHex(sig))
      } else if (!unlockingBytecodeHexHasSignature(unlockingBytecodeHex, publicKey, sighash)) {
        // The wallet only fills `sig` placeholders. A contract spend whose function takes
        // no `sig` argument — such as a Cauldron pool exchange (no arguments) or a covenant
        // function taking only data arguments like ParyonUSD's borrow(bytes2, bytes5) — has
        // nothing for the wallet to fill in. Pass it through untouched rather than rejecting
        // a template that was never meant to be signed here.
        const abiInputs = sourceOutput.contract?.abiFunction?.inputs
        const abiWantsSignature = Array.isArray(abiInputs) &&
          abiInputs.some(input => input?.type === 'sig')

        if (abiWantsSignature) {
          throw signBchTxError(
            `Contract input ${index}: no signature placeholder found in the unlocking bytecode, ` +
            'and no valid signature from this wallet is present. Refusing to return an unsigned ' +
            'contract input — the transaction template must include a 65-zero-byte signature ' +
            'placeholder (0x41 push) for this wallet.'
          )
        }

        console.warn(`[bch-sign] Contract input ${index}: contract function takes no sig argument; leaving unlocking bytecode unchanged`)
      }

      if (unlockingBytecodeHex.indexOf(pubkeyPlaceholder) !== -1) {
        unlockingBytecodeHex = unlockingBytecodeHex.replace(pubkeyPlaceholder, "21" + binToHex(publicKey))
      }

      input.unlockingBytecode = hexToBin(unlockingBytecodeHex)
    } else if (!sourceOutput?.unlockingBytecode?.length) {
      // P2PKH input — sign explicitly with SIGHASH_ALL | SIGHASH_FORKID | SIGHASH_UTXOS (0x61)
      const hashType = SigningSerializationFlag.allOutputs | SigningSerializationFlag.utxos | SigningSerializationFlag.forkId
      const context = { inputIndex: index, sourceOutputs, transaction }
      const signingSerializationType = new Uint8Array([hashType])

      const sighashPreimage = generateSigningSerializationBCH(context, { coveredBytecode: sourceOutput.lockingBytecode, signingSerializationType })
      const sighash = hash256(sighashPreimage)
      const signature = secp256k1.signMessageHashSchnorr(privateKey, sighash)
      if (typeof signature === 'string') throw signBchTxError(signature)
      const sig = Uint8Array.from([...signature, hashType])

      input.unlockingBytecode = hexToBin(`41${binToHex(sig)}21${binToHex(publicKey)}`)
    }
  }

  const generated = generateTransaction(txTemplate)
  if (!generated.success) {
    throw signBchTxError(JSON.stringify(generated.errors, null, 2))
  }
  const encoded = encodeTransaction(generated.transaction)
  const hash = binToHex(sha256.hash(sha256.hash(encoded)).reverse())
  return { signedTransaction: binToHex(encoded), signedTransactionHash: hash }
}
