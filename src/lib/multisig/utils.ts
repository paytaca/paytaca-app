import Big from 'big.js'
import { 
  hexToBin,
  hash256,
  cashAddressToLockingBytecode,
  binToHex,
  binsAreEqual,
  binToBigIntUintBE,
  deriveHdPath,
  deriveHdPublicKey,
  encodeHdPrivateKey,
  deriveHdPrivateNodeFromBip39Mnemonic,
  secp256k1,
  generateSigningSerializationBch,
  decodeTransactionCommon,
  type CompilationContextBch,
  type DecodedHdKey,
  type HdPublicNodeValid,
  type Output
} from 'bitauth-libauth-v3'

type SerializedBytes = Uint8Array | Record<string, number>

interface AmountTransaction {
  inputs: { sourceOutput: { valueSatoshis: bigint | number | string } }[]
  outputs: { lockingBytecode: SerializedBytes, valueSatoshis: bigint | number | string }[]
}

export const shortenString = (str: string, maxLength: number): string => {
  // If the string is shorter than or equal to the maxLength, return it as is.
  if (str.length <= maxLength) {
    return str
  }
  // Calculate how much to keep before and after the '...'.
  const halfLength = Math.floor((maxLength - 3) / 2)
  const start = str.slice(0, halfLength)
  const end = str.slice(-halfLength)

  return `${start}...${end}`
}

export const getTotalBchInputAmount = (tx: Pick<AmountTransaction, 'inputs'>, unit = 'bch'): number => {
  const amount = tx.inputs.reduce((total, input) => {
    return total + Number(input.sourceOutput.valueSatoshis)
  }, 0)
  if (unit === 'bch') return amount / 1e8
  return amount
}

export const getTotalBchOutputAmount = (tx: Pick<AmountTransaction, 'outputs'>, unit = 'bch'): number => {
  const amount = tx.outputs.reduce((total, output) => {
    return total + Number(output.valueSatoshis)
  }, 0)
  if (unit === 'bch') return amount / 1e8
  return amount
}

export const getTotalBchDebitAmount = (tx: Pick<AmountTransaction, 'outputs'>, senderAddresses: string[], unit = 'bch'): number => {
  const senderLockingBytecodes = senderAddresses.map(address => {
    const lockingBytecode = cashAddressToLockingBytecode(address)
    if (typeof lockingBytecode === 'string') throw new Error(lockingBytecode)
    return binToHex(lockingBytecode.bytecode)
  })
  const amount = tx.outputs.reduce((total, output) => {
    if (senderLockingBytecodes.includes(binToHex(Uint8Array.from(Object.values(output.lockingBytecode))))) {
      return total
    }
    return total + Number(output.valueSatoshis)
  }, 0)
  if (unit === 'bch') return amount / 1e8
  return amount
}

export const getTotalBchFee = (tx: AmountTransaction, unit = 'bch'): number => {
  const amount = getTotalBchInputAmount(tx, 'satoshis') - getTotalBchOutputAmount(tx, 'satoshis')
  if (unit === 'bch') return amount / 1e8
  return amount
}

export const getTxRecipientsCount = (tx: Pick<AmountTransaction, 'outputs'>, senderAddresses: string[]): number => {
  const senderLockingBytecodes = senderAddresses.map(address => {
    const lockingBytecode = cashAddressToLockingBytecode(address)
    if (typeof lockingBytecode === 'string') throw new Error(lockingBytecode)
    return binToHex(lockingBytecode.bytecode)
  })
  const recipientCount = tx.outputs.reduce((count, output) => {
    if (!senderLockingBytecodes.includes(binToHex(Uint8Array.from(Object.values(output.lockingBytecode))))) {
      count = count + 1
    }
    return count
  }, 0)
  return recipientCount
}

/**
 * Compute the change amount in a BCH transaction.
 * @param {Object} tx - Transaction object with 'inputs' and 'outputs'.
 * @param {string} senderAddress - The address to identify as the change address.
 * @param {function} formatAddress - Function to format output's address
 * @returns {number} - Change amount in satoshis.
 */
export const getTotalBchChangeAmount = (tx: AmountTransaction, senderAddress: string, unit = 'bch'): number | bigint => { 
  const senderLockingBytecodeResult = cashAddressToLockingBytecode(senderAddress)
  if (typeof senderLockingBytecodeResult === 'string') throw new Error(senderLockingBytecodeResult)
  const senderLockingBytecode = binToHex(senderLockingBytecodeResult.bytecode)
  if (!tx || !Array.isArray(tx.inputs) || !Array.isArray(tx.outputs)) {
    throw new Error("Transaction must have 'inputs' and 'outputs' arrays.")
  }
  if (!senderAddress || typeof senderAddress !== 'string') {
    throw new Error('A valid sender address must be provided.')
  }
  // Find outputs going back to the sender (i.e., change)
  const changeOutputs = tx.outputs.filter(output => {
    if (senderLockingBytecode === binToHex(Uint8Array.from(Object.values(output.lockingBytecode)))) {
      return true
    }
    return false
    //return senderLockingBytecode == binToHex(Uint8Array.from(Object.values(output.lockingBytecode)))
  })
  // Sum the value of change outputs (some wallets may split change across multiple outputs)
  const amount = changeOutputs.reduce((total, output) => {
    total = total + BigInt(output.valueSatoshis)
    return total
  }, 0n)
  // @ts-expect-error relies on Big.valueOf() string coercion in arithmetic
  if (unit === 'bch') return Big(amount) / Big(1e8)
  return amount
}


/**
  * @typedef { Object } MultisigSpec
  * @property { Number } m
  * @property { Number } n
*/
export interface MultisigSpec {
  m: number
  n: number
}

/**
 * Estimates the serialized size (in bytes) of a P2SH multisig input,
 * taking into account whether the UTXO is a CashToken.
 *
 * @param { import('../../utils/utxo-utils').CommonUTXO } utxo
 * @param { MultisigSpec } multisigSpec
 * @param { 'ecdsa'|'schnorr' } [sigType='schnorr'] - Signature type to estimate size for.
 * @returns {number} Estimated byte size of the input.
 */
export const estimateP2SHMultisigInputSize = (utxo: { token?: unknown }, multisigSpec: MultisigSpec, sigType: 'ecdsa' | 'schnorr' = 'schnorr'): number => {
  const sigSize = sigType === 'ecdsa' ? 73 : 64 // ECDSA is DER-encoded
  const sigPushSize = 1

  const { m, n } = multisigSpec

  if (typeof m !== 'number' || typeof n !== 'number') {
    throw new Error('Multisig spec (m-of-n) is required')
  }

  const signatureBytes = m * (sigSize + sigPushSize)

  const redeemScriptSize =
    1 + // OP_m
    (n * 33) + // pubkeys
    1 + // OP_n
    1 // OP_CHECKMULTISIG

  const redeemScriptPushSize =
    redeemScriptSize < 76
      ? 1
      : redeemScriptSize < 256
        ? 2
        : 3

  const scriptSigSize =
    1 + // OP_0 dummy
    signatureBytes +
    redeemScriptPushSize +
    redeemScriptSize

  let inputSize =
    32 + // outpoint txid
    4 + // outpoint index
    1 + // scriptSig varint length
    scriptSigSize +
    4 // sequence

  if (utxo.token) {
    const TOKEN_INPUT_OVERHEAD = 10 // adjust as needed for BCH CashTokens
    inputSize += TOKEN_INPUT_OVERHEAD
  }

  return inputSize
}

/**
 * Estimate unlocking bytecode size (scriptSig) for a P2SH m-of-n multisig input.
 *
 * @param {number} m - Number of required signatures.
 * @param {number} n - Total number of public keys.
 * @param {'ecdsa' | 'schnorr'} [sigType='ecdsa'] - Signature type.
 * @returns {number} Estimated scriptSig size in bytes.
 */
export const estimateUnlockingBytecodeSize = (m: number, n: number, sigType: 'ecdsa' | 'schnorr' = 'ecdsa'): number => {
  const sigSize = sigType === 'schnorr' ? 64 : 72 // avg sizes
  const sigPushOverhead = 1 // push opcode per signature

  const totalSigSize = m * (sigSize + sigPushOverhead)

  const pubkeySize = 33 // compressed pubkeys

  const redeemScriptSize =
    1 + // OP_m
    (n * pubkeySize) + // n pubkeys
    1 + // OP_n
    1 // OP_CHECKMULTISIG

  const redeemScriptPushSize =
    // eslint-disable-next-line multiline-ternary
    redeemScriptSize < 0x4c ? 1 // direct push
      // eslint-disable-next-line multiline-ternary
      : redeemScriptSize <= 0xff ? 2 // OP_PUSHDATA1
        // eslint-disable-next-line multiline-ternary
        : redeemScriptSize <= 0xffff ? 3 // OP_PUSHDATA2
          : 5 // OP_PUSHDATA4

  const scriptSigSize =
    1 + // OP_0
    totalSigSize +
    redeemScriptPushSize +
    redeemScriptSize

  return scriptSigSize
}

/**
 * Return the non-hardened part of a BIP32 derivation path.
 * Example: "m/48'/145'/0'/0/5" → "0/5"
 */
export const bip32ExtractRelativePath = (fullPath: string): string => {
  if (!fullPath.startsWith("m/")) {
    throw new Error("Path must start with 'm/'");
  }

  const parts = fullPath
    .slice(2)
    .split('/')
    .filter(Boolean);

  const lastHardenedIndex = parts.reduce(
    (idx, el, i) => (el.endsWith("'") ? i : idx),
    -1
  );

  const nonHardened = parts.slice(lastHardenedIndex + 1).join('/');
  return nonHardened || '';
}

/**
 * Encode a BIP32 derivation path string (e.g. "m/44'/145'/0'/0/5")
 * into a Uint8Array of 32-bit little-endian integers. The derivation 
 * path is represented as 32 bit unsigned integer indexes concatenated 
 * with each other.
 */
export function bip32EncodeDerivationPath(path: string): Uint8Array {
  if (typeof path !== 'string') {
    throw new TypeError('Path must be a string');
  }

  const trimmed = path.trim();

  if (trimmed === 'm') {
    return new Uint8Array();
  }

  if (!trimmed.startsWith("m/")) {
    throw new Error("Path must start with 'm/'");
  }

  const elements = trimmed
    .slice(2)
    .split("/")
    .filter(Boolean);

  const bytes = new Uint8Array(elements.length * 4);
  const view = new DataView(bytes.buffer);

  elements.forEach((el, i) => {
    const hardened = el.endsWith("'");
    const indexStr = hardened ? el.slice(0, -1) : el;

    if (!/^[0-9]+$/.test(indexStr)) {
      throw new Error(`Invalid derivation index '${el}'`);
    }

    const index = Number.parseInt(indexStr, 10);

    if (!Number.isSafeInteger(index) || index < 0 || index > 0x7fffffff) {
      throw new Error(`Derivation index out of range '${el}'`);
    }

    if (!hardened && index >= 0x80000000) {
      throw new Error(`Unhardened index must be < 2^31 ('${el}')`);
    }

    const value = hardened ? index + 0x80000000 : index;
    view.setUint32(i * 4, value, true); // little-endian
  });

  return bytes;
}


/**
 * Decode a Uint8Array of 32-bit little-endian integers
 * back into a BIP32 path string (e.g. "m/44'/145'/0'/0/5").
 */
export function bip32DecodeDerivationPath(bytes: Uint8Array): string {
  if (!(bytes instanceof Uint8Array)) {
    throw new TypeError('Derivation path bytes must be a Uint8Array');
  }

  if (bytes.byteLength === 0) {
    return 'm';
  }

  if (bytes.byteLength % 4 !== 0) {
    throw new Error("Invalid derivation path bytes");
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const elements: string[] = [];

  for (let i = 0; i < bytes.byteLength; i += 4) {
    const value = view.getUint32(i, true); // little-endian
    const hardened = value >= 0x80000000;
    const index = hardened ? value - 0x80000000 : value;
    elements.push(hardened ? `${index}'` : `${index}`);
  }

  return elements.length ? `m/${elements.join('/')}` : 'm';
}

/**
 * Decode a binary HD public key payload back to its components
 * 
 * Reverse of import('@bitauth/libauth').encodeHdPublicKeyPayload
 * 
 * @param {Uint8Array} payload - 78 bytes
 * @returns {import('@bitauth/libauth').DecodedHdKey<HdPublicNodeValid>} 
 */
export function decodeHdPublicKeyPayload(payload: Uint8Array): DecodedHdKey<HdPublicNodeValid & { version: Uint8Array }> {
  if (payload.length !== 78) throw new Error("Invalid payload length");
  return {
    network: binsAreEqual(payload.slice(0, 4), hexToBin('0488B21E')) ? 'mainnet': 'testnet',
    node: {
      version: payload.slice(0, 4),                     // Uint8Array(4)
      depth: payload[4]!,                                // number
      parentFingerprint: payload.slice(5, 9),          // Uint8Array(4)
      childIndex: Number(binToBigIntUintBE(payload.slice(9, 13))), // Uint8Array(4)
      chainCode: payload.slice(13, 45),                // Uint8Array(32)
      publicKey: payload.slice(45, 78)
    }
  };
}


/**
 * Runs a promise with a timeout limit.
 * 
 * If the provided promise does not settle (resolve or reject)
 * within the specified time, the returned promise rejects
 * with an error. You can optionally provide a custom error message.
 *
 * @template T
 * @param {Promise<T>} promise - The asynchronous operation to execute.
 * @param {number} ms - The timeout duration in milliseconds.
 * @param {string} [error='Timeout exceeded'] - Optional custom error message for the timeout.
 * @returns {Promise<T>} A promise that resolves with the result of `promise`,
 *                       or rejects with an `Error` if the timeout is exceeded.
 *
 * @throws {Error} Throws an `Error` with either the provided custom message 
 *                 or `'Timeout exceeded'` if the operation takes too long.
 *
 * @example
 * // Example usage with default timeout message:
 * const data = await withTimeout(fetchData(), 5000);
 * 
 * @example
 * // Example usage with custom timeout message:
 * const data = await withTimeout(fetchData(), 5000, 'Server did not respond in time');
 */
export const withTimeout = async <T>(promise: Promise<T>, ms: number, error?: string): Promise<T> => {
  return Promise.race([
    promise,
    new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error(error || 'Timeout exceeded')), ms)
    ),
  ]);
};

/**
 * Retries an asynchronous function multiple times with optional exponential backoff.
 *
 * @template T
 * @param {() => Promise<T>} fn - The asynchronous function to execute.
 * @param {number} [retries=2] - The number of retry attempts (total tries = retries).
 * @param {number} [delay=500] - Initial delay between retries, in milliseconds.
 * @returns {Promise<T>} Resolves with the result of `fn()` if it eventually succeeds.
 * @throws Will throw the last error if all retry attempts fail.
 *
 * @example
 * // Example usage:
 * const data = await retryWithBackoff(() => axios.get('/api/data'), 3, 1000);
 * console.log(data);
 */
export async function retryWithBackoff<T>(fn: () => Promise<T>, retries = 2, delay = 500): Promise<T | undefined> {
  for (let i = 0; i < retries; i++) {
    try {
      return await fn();
    } catch (err) {
      if (i === retries - 1) throw err; 
      await new Promise(res => setTimeout(res, delay));
      delay *= 2; 
    }
  }
}


export const deriveHdKeysFromMnemonic = ({ mnemonic, network, hdPath }: { mnemonic: string, network?: 'mainnet' | 'testnet' | undefined, hdPath?: string | undefined }): { hdPrivateKey: string, hdPublicKey: string } => {
  const node = deriveHdPath(
    deriveHdPrivateNodeFromBip39Mnemonic(
      mnemonic
    ),
    hdPath || "m/44'/145'/0'"
  )
  const { hdPrivateKey } = encodeHdPrivateKey({ network: network || 'mainnet', node })
  const { hdPublicKey } = deriveHdPublicKey(hdPrivateKey)
  return {
    hdPrivateKey,
    hdPublicKey
  }
}

/**
 * Context object for signature verification and transaction processing.
 *
 * @typedef {Object} Context
 * @property {number} inputIndex - The index of the input being processed in the transaction.
 * @property {Array} sourceOutputs - Array of source outputs for the transaction inputs.
 * @property {Object} transaction - The transaction object (decoded).
 *
 * Verifies a Schnorr signature for a given transaction input context.
 *
 * @param {Object} params - The parameters for verification.
 * @param {Uint8Array} params.signature - The Schnorr signature to verify.
 * @param {Uint8Array} params.publicKey - The public key corresponding to the signature.
 * @param {Context} params.context - Context object containing transaction, input index, and source outputs.
 * @returns {boolean} True if signature is valid, otherwise false.
 */
export const verifyTransactionInputSignature = ({ signature, publicKey, redeemScript, context }: { signature: Uint8Array | string, publicKey: Uint8Array, redeemScript: Uint8Array, context: CompilationContextBch }): boolean => {
  let normalizedSig = signature
  if (typeof(normalizedSig) === 'string') {
    if (!/^[0-9a-fA-F]+$/.test(normalizedSig) || normalizedSig.length % 2 !== 0) {
      return false
    }
    normalizedSig = hexToBin(normalizedSig)
  }

  if (!(normalizedSig instanceof Uint8Array) || normalizedSig.byteLength === 0) {
    return false
  }

  const sigHashFlag = normalizedSig.slice(-1)[0]!
  const signingSerialization = generateSigningSerializationBch(context, { 
    coveredBytecode: redeemScript, 
    signingSerializationType: new Uint8Array([sigHashFlag]) // Uint8Array([65]) for allOutputs
  })
  const sigHash = hash256(signingSerialization)
  let signatureFormat = normalizedSig?.length > 65 ? 'ecdsa' : 'schnorr'
  if (signatureFormat === 'schnorr') {
    const signatureVerificationResult = secp256k1.verifySignatureSchnorr(normalizedSig.slice(0, 64), publicKey, sigHash)
    return signatureVerificationResult
  }
  return secp256k1.verifySignatureDERLowS(normalizedSig.slice(0, normalizedSig.length - 1), publicKey, sigHash)
}

/**
/**
 * Verifies the signatures on all inputs of a transaction.
 *
 * @param {Object} params - The verification parameters.
 * @param {string} params.transaction - Unsigned transaction hex string.
 * @param {Array<Object>} params.inputs - Array of input objects, each optionally containing:
 *   @param {Object.<string, Uint8Array|string>} [params.inputs.signatures] - Object mapping public key hex strings to their corresponding signatures.
 *   @param {Uint8Array} [params.inputs.redeemScript] - The redeem script associated with each input.
 *   @param {SourceOutput} params.inputs.sourceOutput
 *
 * @returns {boolean} True if every signature verified.
 */
export const verifyTransactionInputsSignature = ({ transaction, inputs }: { transaction: string, inputs: { redeemScript?: Uint8Array, bip32Derivation?: Record<string, unknown>, signatures?: Record<string, Uint8Array | string>, sourceOutput: Output }[] }): boolean => {
  const inputSignatureVerificationResults: boolean[] = []
  for (const inputIndex in inputs) {
    if (!inputs[Number(inputIndex)]!.redeemScript || Object.keys(inputs[Number(inputIndex)]!.bip32Derivation || {}).length === 0) continue 
    const publicKeys = Object.keys(inputs[Number(inputIndex)]!.signatures || {})
    if (publicKeys.length === 0) continue
    publicKeys.forEach((publicKey) => {
      const signature = inputs[Number(inputIndex)]!.signatures![publicKey]
      const redeemScript = inputs[Number(inputIndex)]!.redeemScript 
      if (!signature) return
      if (!redeemScript) {
        inputSignatureVerificationResults.push(false)
        return
      }
      const decodedTransaction = decodeTransactionCommon(hexToBin(transaction))
      if (typeof decodedTransaction === 'string') throw new Error(decodedTransaction)
      const sigVerifyResult = verifyTransactionInputSignature({ 
        signature,
        publicKey: hexToBin(publicKey),
        redeemScript,
        context: {
          inputIndex: Number(inputIndex),
          sourceOutputs: inputs.map((i) => i.sourceOutput),
          transaction: decodedTransaction
        }
      })
      inputSignatureVerificationResults.push(sigVerifyResult)
    }) 
  }
  return inputSignatureVerificationResults.every(rOk => Boolean(rOk))
}


export const formatFilename = (text: string): string => {
  return text
    .toLowerCase()
    .trim()
    // Replace spaces and underscores with hyphens
    .replace(/[\s_]+/g, '-')
    // Remove any character that isn't a letter, number, or hyphen
    .replace(/[^a-z0-9-]/g, '')
    // Replace multiple hyphens with a single one
    .replace(/-+/g, '-')
    // Remove hyphens from the start and end
    .replace(/^-+|-+$/g, '');
};
