import { numberToBinInt32LE, bigIntToBinUint64LE, base64ToBin, bigIntToCompactUint, binsAreEqual, binToBase64, binToBigIntUint64LE, binToBigIntUintLE, binToHex, binToNumberInt32LE, binToNumberUint32LE, binToUtf8, compactUintToBigInt, decodeHdPublicKey, decodeTransaction, decodeTransactionBch, encodeHdPublicKey, encodeHdPublicKeyPayload, encodeTokenPrefix, hexToBin, isBase64 as libauthIsBase64, isHex as libauthIsHex, numberToBinUint32LE, readBytes, readCompactUint, readRemainingBytes, readTokenPrefix, sortObjectKeys, utf8ToBin, hashTransaction, decodeTransactionCommon, type CompilationContextBch, type Input, type Output, type ReadPosition } from "bitauth-libauth-v3"
import { bip32DecodeDerivationPath, bip32EncodeDerivationPath, decodeHdPublicKeyPayload, verifyTransactionInputSignature } from "./utils"
import { MultisigTransactionBuilder } from "./transaction-builder"
import type { TokenCapability } from "./utxo"
export const PSBT_MAGIC = '70736274ff'

type KeyPairList = KeyPair[] & { value?: never }
type KeyPairs = Record<string, KeyPair | KeyPairList>
type Token = NonNullable<Output['token']>

interface TokenInput {
  amount: bigint | number | string
  category: Uint8Array | string
  nft?: { capability: TokenCapability, commitment: Uint8Array | string } | undefined
}

interface Bip32DerivationEntry {
  path: string
  masterFingerprint: string
}

interface ProprietaryFieldData {
  identifier: Uint8Array
  subType?: bigint
  subKeyData?: Uint8Array
  value?: Uint8Array
}

export interface PsbtEncodeSigner {
  xpub: string
  masterFingerprint: string | Uint8Array
  path?: string | undefined
}

export interface PsbtEncodeInput {
  outpointTransaction: string | Uint8Array
  outpointTransactionHash: string | Uint8Array
  outpointIndex: number
  sequenceNumber: number
  signatures?: Record<string, string | Uint8Array> | undefined
  sigHash?: number | undefined
  redeemScript?: string | Uint8Array | undefined
  bip32Derivation?: Record<string, { masterFingerprint: string | Uint8Array, path: string }> | undefined
  scriptSig?: string | Uint8Array | undefined
}

export interface PsbtEncodeOutput {
  valueSatoshis: bigint
  redeemScript?: string | Uint8Array | undefined
  bip32Derivation?: Record<string, { masterFingerprint: string | Uint8Array, path: string }> | undefined
  token?: TokenInput | string | Uint8Array | undefined
  lockingBytecode?: string | Uint8Array | undefined
  purpose?: string | undefined
}

export interface PsbtEncodeData {
  unsignedTransactionHex: string
  locktime: number
  network: string
  origin?: string | undefined
  creator?: string | undefined
  purpose?: string | undefined
  wallet?: { signers?: Record<string, PsbtEncodeSigner> | undefined } | undefined
  inputs: PsbtEncodeInput[]
  outputs: PsbtEncodeOutput[]
}

export interface PsbtDecodedInput {
  outpointIndex: number | undefined
  outpointTransactionHash: Uint8Array | undefined
  outpointTransaction: Uint8Array | undefined
  sequenceNumber: number | undefined
  signatures: Record<string, Uint8Array>
  bip32Derivation: Record<string, Bip32DerivationEntry>
  redeemScript: Uint8Array | undefined
  sourceOutput: Output | undefined
  unlockingBytecode: Uint8Array | never[]
  scriptSig: Uint8Array | never[]
}

export interface PsbtDecodedOutput {
  valueSatoshis: bigint | undefined
  token?: Token
  bip32Derivation?: Record<string, Bip32DerivationEntry>
  lockingBytecode?: Uint8Array
  purpose?: string | undefined
}

export interface PsbtDecodeResult {
  [key: string]: unknown
  version?: number | undefined
  locktime?: number | undefined
  wallet?: unknown
  metadata?: Record<string, string | undefined>
  inputs?: PsbtDecodedInput[]
  outputs?: PsbtDecodedOutput[]
}

interface UnsignedTxDraft {
  version?: number | undefined
  locktime?: number | undefined
  inputs: { outpointIndex: number | undefined, outpointTransactionHash: Uint8Array | undefined, sequenceNumber: number | undefined, unlockingBytecode: never[] }[]
  outputs: { valueSatoshis: bigint | undefined, token?: Token, lockingBytecode?: Uint8Array }[]
}

export interface PsbtCombineResult {
  index: number
  psbt: string
  combined: unknown
}

function isHex (value: unknown): value is string { return libauthIsHex(value as string) }
function isBase64 (value: unknown): value is string { return libauthIsBase64(value as string) }

  // ---------- Global map ----------
const PSBT_GLOBAL_UNSIGNED_TX= '00'         // The unsigned transaction (no witnesses)                
const PSBT_GLOBAL_XPUB= '01'                // Extended public keys and their derivation paths
const PSBT_GLOBAL_TX_VERSION= '02'          // Transaction Version                                
const PSBT_GLOBAL_FALLBACK_LOCKTIME= '03'
const PSBT_GLOBAL_INPUT_COUNT= '04'         // Number of inputs (BIP 370)
const PSBT_GLOBAL_OUTPUT_COUNT= '05'        // Number of inputs (BIP 370)
const PSBT_GLOBAL_TX_MODIFIABLE= '06'       // Allowed modifications (BIP 370)
const PSBT_GLOBAL_SP_ECDH_SHARE= '07'
const PSBT_GLOBAL_SP_DLEQ= '08'
const PSBT_GLOBAL_VERSION= 'fb'             // PSBT version number (added in BIP 370)
const PSBT_GLOBAL_PROPRIETARY= 'fc'         // Custom (proprietary) key-value pair

  // ---------- Input map ----------
const PSBT_IN_NON_WITNESS_UTXO= '00'        // Full previous transaction
const PSBT_IN_PARTIAL_SIG= '02'             // Partial signature
const PSBT_IN_SIGHASH_TYPE= '03'            // Sighash type (uint32)
const PSBT_IN_REDEEM_SCRIPT= '04'           // Redeem script (for P2SH)

const PSBT_IN_BIP32_DERIVATION= '06'        // Derivation path data
const PSBT_IN_FINAL_SCRIPTSIG= '07'         // Final scriptSig
const PSBT_IN_PREVIOUS_TXID= '0e'
const PSBT_IN_OUTPUT_INDEX= '0f'
const PSBT_IN_SEQUENCE= '10'
const PSBT_IN_REQUIRED_TIME_LOCKTIME= '11'
const PSBT_IN_REQUIRED_HEIGHT_LOCKTIME= '12'
const PSBT_IN_SP_ECDH_SHARE= '1d'
const PSBT_IN_SP_DLEQ = '1e'
const PSBT_IN_PROPRIETARY= 'fc'             // Custom (proprietary) key-value pair

  // ---------- Output map ----------
const PSBT_OUT_REDEEM_SCRIPT= '00'          // Redeem script (for P2SH)
const PSBT_OUT_BIP32_DERIVATION= '02'       // Derivation path data
const PSBT_OUT_AMOUNT= '03'
const PSBT_OUT_SCRIPT= '04'
const PSBT_OUT_SP_V0_INFO= '09'
const PSBT_OUT_SP_V0_LABEL= '0a'
const PSBT_OUT_CASHTOKEN= '36'               // Version(145) token prefix encoded
const PSBT_OUT_PROPRIETARY= 'fc'


export const ProprietaryFields = Object.freeze({
  paytaca: {
    identifier: utf8ToBin('paytaca'),
    subKey: {
      walletHash: {
        subType: bigIntToCompactUint(0n),
        subKeyData: utf8ToBin('walletHash')
      },
      origin: {
        subType: bigIntToCompactUint(1n),
        subKeyData: utf8ToBin('origin')
      },
      purpose: {
        subType: bigIntToCompactUint(2n),
        subKeyData: utf8ToBin('purpose')
      },
      network: {
        subType: bigIntToCompactUint(3n),
        subKeyData: utf8ToBin('network')
      },
      creator: {
        subType: bigIntToCompactUint(4n),
        subKeyData: utf8ToBin('creator')
      },
    } 
  },
  metadata: {
    identifier: utf8ToBin('metadata'),
    subKey: {
      walletHash: {
        subType: bigIntToCompactUint(0n),
        subKeyData: utf8ToBin('walletHash')
      },
      origin: {
        subType: bigIntToCompactUint(1n),
        subKeyData: utf8ToBin('origin')
      },
      purpose: {
        subType: bigIntToCompactUint(2n),
        subKeyData: utf8ToBin('purpose')
      },
      network: {
        subType: bigIntToCompactUint(3n),
        subKeyData: utf8ToBin('network')
      },
      creator: {
        subType: bigIntToCompactUint(4n),
        subKeyData: utf8ToBin('creator')
      },
    } 
  }
})


export class Magic {
  
  serialize() {
    return hexToBin('70736274ff')
  }

  deserialize() {

  }
}

export class Key {
  declare keyType: Uint8Array
  declare keyData: Uint8Array
  declare keyLen: Uint8Array

  constructor()
  constructor(keyType: Uint8Array, keyData?: Uint8Array)
  constructor(keyType?: Uint8Array, keyData = new Uint8Array([])){
    this.keyType = keyType as Uint8Array // Should be compact uint, future proof this by converting to compact uint
    this.keyData = keyData
    this.keyLen = (keyType && keyData && bigIntToCompactUint(BigInt(keyType.length + keyData.length))) as Uint8Array
  }

  serialize(){
    return new Uint8Array([...this.keyLen, ...this.keyType, ...this.keyData])
  }
  
  deserialize(nextKeyReadPosition: ReadPosition): ReadPosition {
    const keyLenReadResult = readCompactUint(nextKeyReadPosition)
    if (typeof keyLenReadResult === 'string') throw new Error(keyLenReadResult)
    const keyLen = keyLenReadResult.result
    this.keyLen = bigIntToCompactUint(keyLen)
    if (keyLen === 0n) return keyLenReadResult.position
    const keyReader = readBytes(Number(keyLen))
    const keyReadResult = keyReader(keyLenReadResult.position)
    if (typeof keyReadResult === 'string') throw new Error(keyReadResult)
    const keyType = keyReadResult.result.slice(0, 1) // first byte is key type
    const keyData = keyReadResult.result.slice(1)
    this.keyType = keyType
    this.keyData = keyData
    return keyReadResult.position
  }

  toString(){
    return binToHex(this.serialize())
  }
}

export class Value {
  declare value: Uint8Array
  declare valueLen: Uint8Array
  
  constructor()
  constructor(value: Uint8Array)
  constructor(value?: Uint8Array) {
    this.value = value as Uint8Array
    this.valueLen = (value && bigIntToCompactUint(BigInt(this.value.length))) as Uint8Array
  }

  serialize(){
    return new Uint8Array([...this.valueLen, ...this.value])
  }

  /**
   * @param {import('@bitauth/libauth').ReadPosition} valueReadPosition The ReadPosition of the value to read
   * @returns {import('@bitauth/libauth').ReadPosition} Next Read Position after reading the value at this position
   */
  deserialize(valueReadPosition: ReadPosition): ReadPosition {
    const valueLenReadResult = readCompactUint(valueReadPosition)
    if (typeof valueLenReadResult === 'string') throw new Error(valueLenReadResult)
    const valueLen = valueLenReadResult.result 
    const valueDataReader = readBytes(Number(valueLen))
    const valueDataReadResult = valueDataReader(valueLenReadResult.position)
    if (typeof valueDataReadResult === 'string') throw new Error(valueDataReadResult)
    const valueData = valueDataReadResult.result
    this.valueLen = bigIntToCompactUint(valueLen)
    this.value = valueData
    return valueDataReadResult.position
  }

  toString() {
    return binToHex(this.serialize())
  }
}

export class KeyPair {
  declare key: Key
  declare value: Value
  declare s: Uint8Array
  
  constructor()
  constructor(key: Key, value: Value)
  constructor(key?: Key, value?: Value) {
    this.key = key as Key,
    this.value = value as Value
  }

  serialize(){
    this.s = new Uint8Array([...this.key.serialize(), ...this.value.serialize()]) 
    return this.s
  }

   /**
   * @param {import('@bitauth/libauth').ReadPosition} keyPairReadPosition The ReadPosition of the keypair to read
   * @returns {import('@bitauth/libauth').ReadPosition} Next Read Position after reading the keypair at this position
   */
  deserialize(keyPairReadPosition: ReadPosition): ReadPosition {
    const key = new Key()
    const value = new Value()
    const nextReadPosition = key.deserialize(keyPairReadPosition)
    this.key = key 
    if (compactUintToBigInt(key.keyLen) === 0n) return keyPairReadPosition 
    const nextKeyPairReadPosition = value.deserialize(nextReadPosition)
    this.value = value 
    return nextKeyPairReadPosition
  }

  toString(){
    return binToHex(this.serialize())
  }
}

export class Bip32DerivationKeyPair extends KeyPair {
  
  constructor(key: Key, value: Value) {
    super(key, value)
  }

  /**
   * @returns {Uint8Array}
   */
  getMasterFingerprint() {
    const masterFingerprintReader = readBytes(4)
    const masterFingerPrintReadResult = masterFingerprintReader({ bin: this.value.value, index: 0 })
    if (typeof masterFingerPrintReadResult === 'string') throw new Error(masterFingerPrintReadResult)
    return masterFingerPrintReadResult.result
  }

  getDerivationPath() {
    const derivationPathReadResult = readRemainingBytes({ bin: this.value.value, index: 4 })
    return derivationPathReadResult.result
  }

  static fromKeyPair(keypair: KeyPair) {
    return new Bip32DerivationKeyPair(keypair.key, keypair.value)
  }
}

export class ProprietaryField {
  declare identifier: Uint8Array
  declare subKeyData: Uint8Array | undefined
  declare subType: bigint | undefined
  declare value: Uint8Array | undefined

  constructor({identifier, subKeyData, subType, value}: ProprietaryFieldData){
    this.identifier = identifier
    this.subKeyData = subKeyData
    this.subType = subType
    this.value = value
  }


  /**
   * @param {Function} decoder Function that knows how to decode the value
   */
  getIdentifier(): Uint8Array
  getIdentifier<T>(decoder: (value: Uint8Array) => T): T
  getIdentifier<T>(decoder?: (value: Uint8Array) => T) {
    return decoder ? decoder(this.identifier): this.identifier 
  }

  /**
   * @param {Function} decoder Function that knows how to decode the value
   */
  getValue(): Uint8Array | undefined
  getValue<T>(decoder: (value: Uint8Array) => T): T | undefined
  getValue<T>(decoder?: (value: Uint8Array) => T) {
    if (!this.value) return 
    return decoder ? decoder(this.value): this.value 
  }
  
  /**
   * @param {Function} decoder Function that knows how to decode the value
   */
  getSubKeyData(): Uint8Array | undefined
  getSubKeyData<T>(decoder: (value: Uint8Array) => T): T
  getSubKeyData<T>(decoder?: (value: Uint8Array) => T) {
    return decoder ? decoder(this.subKeyData as Uint8Array): this.subKeyData
  }

  static extractProprietaryFields(keypairs: KeyPairs, identifier: Uint8Array): ProprietaryField[] | undefined {
    const KEY_TYPE = 'fc'
    if (!keypairs[KEY_TYPE]) return
    
    const proprietaryFields: ProprietaryField[] = []
    
    const _keypairs = keypairs[KEY_TYPE] instanceof KeyPair ? 
      [ keypairs[KEY_TYPE] ] : 
      keypairs[KEY_TYPE]

    for (const keypair of _keypairs) {
      const keyData = keypair.key?.keyData

      if (!keyData) return proprietaryFields

      const identifierLenReadResult = readCompactUint({ bin: keyData, index: 0})
      if (typeof identifierLenReadResult === 'string') throw new Error(identifierLenReadResult)
      const identifierReader = readBytes(Number(identifierLenReadResult.result))
      const identifierReadResult = identifierReader(identifierLenReadResult.position)
      if (typeof identifierReadResult === 'string') throw new Error(identifierReadResult)
      if (!binsAreEqual(identifier, identifierReadResult.result)) {
        // return 
        continue
      }
      
      const proprietaryField: ProprietaryFieldData = {
        identifier: identifierReadResult.result
      }

      const subTypeReadResult = readCompactUint(identifierReadResult.position)

      if (typeof subTypeReadResult !== 'string' && subTypeReadResult.result !== undefined) {
        const subKeyDataReadResult = readRemainingBytes(subTypeReadResult.position)
        proprietaryField.subType = subTypeReadResult.result 
        proprietaryField.subKeyData = subKeyDataReadResult.result  
      }
    
      proprietaryField.value = readRemainingBytes({
        bin: keypair?.value?.value || Uint8Array.from([]),
        index: 0
      })?.result
      proprietaryFields.push(new ProprietaryField(proprietaryField))
    }

    return proprietaryFields
  }
}


export class XPubField {
  declare xpub: Uint8Array | string
  declare path: Uint8Array | string
  declare masterFingerprint: Uint8Array | string

  constructor({ serializedXpub, derivationPath, masterFingerprint }: { serializedXpub: Uint8Array, derivationPath: Uint8Array, masterFingerprint: Uint8Array }){
      this.xpub = serializedXpub
      this.path = derivationPath
      this.masterFingerprint = masterFingerprint
  }

  /**
   * @returns {Uint8Array}
   */
  getXPub(): Uint8Array | string
  getXPub<T>(decoder: (value: Uint8Array | string) => T): T
  getXPub<T>(decoder?: (value: Uint8Array | string) => T){
      return decoder ? decoder(this.xpub) : this.xpub   
  }


  /**
   * @returns {Uint8Array}
   */
  getPath(): Uint8Array | string
  getPath<T>(decoder: (value: Uint8Array | string) => T): T
  getPath<T>(decoder?: (value: Uint8Array | string) => T) {
     return decoder ? decoder(this.path): this.path 
  }


  /**
   * @returns {Uint8Array} Uint8Array or the result of decoding with decoder 
   */
  getMasterFingerprint(): Uint8Array | string
  getMasterFingerprint<T>(decoder: (value: Uint8Array | string) => T): T
  getMasterFingerprint<T>(decoder?: (value: Uint8Array | string) => T){
     return decoder ? decoder(this.masterFingerprint): this.masterFingerprint
  }

  /**
   * Extract XPubFields from KeyPairs
   * @param {KeyPair[]} keypairs
   * @returns {XPubField[]}
   */
  static extractXPubFields(keypairs: KeyPairs): XPubField[] | undefined {

      if (!keypairs[PSBT_GLOBAL_XPUB]) return
      
      const xpubFields: XPubField[] = []
      
      const _keypairs = keypairs[PSBT_GLOBAL_XPUB] instanceof KeyPair ? 
        [ keypairs[PSBT_GLOBAL_XPUB] ] : 
        keypairs[PSBT_GLOBAL_XPUB]
  
      for (const keypair of _keypairs) {
        const keyData = keypair.key?.keyData
        if (!keyData) return xpubFields
      
        const serializedXpub = keypair.key.keyData
        const masterFingerprintReader = readBytes(4)
        const masterFingerprintReadResult = masterFingerprintReader({bin: keypair.value.value, index: 0})
        if (typeof masterFingerprintReadResult === 'string') throw new Error(masterFingerprintReadResult)
        const derivationPathReadResult = readRemainingBytes(masterFingerprintReadResult.position)

        xpubFields.push(
          new XPubField({ 
              serializedXpub: serializedXpub,
              masterFingerprint: masterFingerprintReadResult.result,
              derivationPath: derivationPathReadResult.result
          })
        )
      }
      return xpubFields
    }
}

export class GlobalMap {
  declare keypairs: KeyPairs

  constructor() {
    this.keypairs = {}
  }

  getInputCount(): bigint | number | undefined {
    
    if (this.keypairs[PSBT_GLOBAL_INPUT_COUNT]?.value?.value) {
      const count = compactUintToBigInt(this.keypairs[PSBT_GLOBAL_INPUT_COUNT].value.value)
      if (typeof count === 'string') throw new Error(count)
      return count
    }
    if (this.keypairs[PSBT_GLOBAL_UNSIGNED_TX]?.value?.value) {
      const decoded = decodeTransaction(this.keypairs[PSBT_GLOBAL_UNSIGNED_TX]?.value?.value)
      if (typeof decoded === 'string') return undefined
      return decoded?.inputs?.length
    }
  }

  getOutputCount(): bigint | number | undefined {
    
    if (this.keypairs[PSBT_GLOBAL_OUTPUT_COUNT]?.value?.value) {
      const count = compactUintToBigInt(this.keypairs[PSBT_GLOBAL_OUTPUT_COUNT].value.value)
      if (typeof count === 'string') throw new Error(count)
      return count
    }
    if (this.keypairs[PSBT_GLOBAL_UNSIGNED_TX]?.value?.value) {
      const decoded = decodeTransaction(this.keypairs[PSBT_GLOBAL_UNSIGNED_TX]?.value?.value)
      if (typeof decoded === 'string') return undefined
      return decoded?.outputs?.length
    }
  }

  // Should be removed, testing for psbt0 only
  setUnsignedTx(tx: string | Uint8Array) {
    const _tx = isHex(tx)? hexToBin(tx): tx
    const k = new Key(hexToBin(PSBT_GLOBAL_UNSIGNED_TX))
    const v = new Value(_tx)
    this.keypairs[PSBT_GLOBAL_UNSIGNED_TX] = new KeyPair(k, v)
  }

  /**
   * @returns {Uint8Array} The unsigned tx value
   */
  getUnsignedTx(): Uint8Array | undefined {
    if (this.keypairs[PSBT_GLOBAL_UNSIGNED_TX]?.value?.value) {
      return this.keypairs[PSBT_GLOBAL_UNSIGNED_TX]?.value?.value
    }
  }
  
  /**
   * Optional
   * 
   * @param {string} xpub 
   * @param {string|Uint8Array} masterFingerprint
   * @param {string} derivationPath
   */
  addXPub(xpub: string, masterFingerprint: string | Uint8Array, derivationPath: string) {
    const decodedHdPublicKey = decodeHdPublicKey(xpub)
    if (typeof decodedHdPublicKey === 'string') throw new Error(decodedHdPublicKey)
    const encodedHdPublicKey = encodeHdPublicKeyPayload(decodedHdPublicKey)
    const k = new Key(hexToBin(PSBT_GLOBAL_XPUB), encodedHdPublicKey)
    let mf = isHex(masterFingerprint) ? hexToBin(masterFingerprint): masterFingerprint 
    let dp = bip32EncodeDerivationPath(derivationPath)

    const v = new Value(new Uint8Array([...mf, ...dp]))

    if (!this.keypairs[PSBT_GLOBAL_XPUB]) {
      this.keypairs[PSBT_GLOBAL_XPUB] = []
    }
    (this.keypairs[PSBT_GLOBAL_XPUB] as KeyPair[]).push(new KeyPair(k, v))
    return this
  }

  getXPubs() {
    return XPubField.extractXPubFields(this.keypairs)
  }
  
  /**
   * 
   * @param {number} [version = 2] 
   */
  setTxVersion(version = 2){
    const k = new Key(hexToBin(PSBT_GLOBAL_TX_VERSION))
    const v = new Value(numberToBinInt32LE(version))
    this.keypairs[PSBT_GLOBAL_TX_VERSION] = new KeyPair(k, v)
    return this
  }

  getTxVersion() {
    const v = this.keypairs[PSBT_GLOBAL_TX_VERSION]?.value?.value 
    if (v) {
      return binToNumberInt32LE(v)
    }
    return v
  }


  /**
   * @param {number} locktime
   */
  setFallbackLocktime(locktime: number){

    const k = new Key(hexToBin(PSBT_GLOBAL_FALLBACK_LOCKTIME))
    const v = new Value(numberToBinInt32LE(locktime))

    this.keypairs[PSBT_GLOBAL_FALLBACK_LOCKTIME] = new KeyPair(k, v)

    return this
  }

  getFallbackLocktime() {
    const v = this.keypairs[PSBT_GLOBAL_FALLBACK_LOCKTIME]?.value?.value 
    if (v) {
      return binToNumberUint32LE(v)
    }
    return v
  }

  /**
   * Should only be called internally
   * @param {number} count
   */
  setInputCount(count: number){

    const k = new Key(hexToBin(PSBT_GLOBAL_INPUT_COUNT))
    const v = new Value(bigIntToCompactUint(BigInt(count)))

    this.keypairs[PSBT_GLOBAL_INPUT_COUNT] = new KeyPair(k, v)
    return this
  }
  /**
   * Should only be called internally
   * @param {number} count
   */
  setOutputCount(count: number){

    const k = new Key(hexToBin(PSBT_GLOBAL_OUTPUT_COUNT))
    const v = new Value(bigIntToCompactUint(BigInt(count)))

    this.keypairs[PSBT_GLOBAL_OUTPUT_COUNT] = new KeyPair(k, v)
    return this
  }

  setTxModifiable() {

  }

  /**
   * TODO: Create CHIP
   * 
   * @param {number} [version = 145] Using BCH's bip44 cointype as PSBT version
   */
  setPsbtVersion(version = 145){
    const k = new Key(hexToBin(PSBT_GLOBAL_VERSION))
    const v = new Value(numberToBinUint32LE(version))
    this.keypairs[PSBT_GLOBAL_VERSION] = new KeyPair(k, v)
    return this
  }

  /**
   * @param {Uint8Array} identifier Example: utf8ToBin('paytaca')
   * @param {Uint8Array} subtype compact size uint
   * @param {Uint8Array} subkeydata Example: utf8ToBin('origin')
   * @param {Uint8Array} value Example: utf8ToBin('https://paytaca.com')
   */
  addProprietaryField(identifier: Uint8Array, value: Uint8Array, subtype: Uint8Array = new Uint8Array([]), subkeydata: Uint8Array = new Uint8Array([])){
    const k = new Key(
      hexToBin(PSBT_GLOBAL_PROPRIETARY), 
      new Uint8Array([...bigIntToCompactUint(BigInt(identifier.length)), ...identifier, ...subtype, ...subkeydata])
    )

    const v = new Value(value)
    
    if (!this.keypairs[PSBT_GLOBAL_PROPRIETARY]) {
      this.keypairs[PSBT_GLOBAL_PROPRIETARY] = []
    }
    (this.keypairs[PSBT_GLOBAL_PROPRIETARY] as KeyPair[]).push(new KeyPair(k, v))
    return this
  }

  getProprietaryFields(identifier: Uint8Array) {
    return ProprietaryField.extractProprietaryFields(this.keypairs, identifier)
  }

  /**
   * @param {Uint8Array} identifier 
   * @param {Uint8Array|number} subType
   */
  getProprietaryFieldBySubType(identifier: Uint8Array, subType: Uint8Array | number) {
    const proprietaryFields = this.getProprietaryFields(identifier)
    return (proprietaryFields as ProprietaryField[]).find(pf => {
      const _subType = subType instanceof Uint8Array? compactUintToBigInt(subType): BigInt(subType)
      return pf.subType === _subType
    })
  }

  sanitizeForVersion(psbtVersion: number | undefined, keypairs: KeyPairs): KeyPairs {
    const sorted = { ...keypairs }
    for (const key of Object.keys(sorted)) {
      if (psbtVersion === 145) break
      if (psbtVersion === 0) {
        switch(key) {
          case PSBT_GLOBAL_TX_VERSION:
          case PSBT_GLOBAL_FALLBACK_LOCKTIME:
          case PSBT_GLOBAL_INPUT_COUNT:
          case PSBT_GLOBAL_OUTPUT_COUNT:
          case PSBT_GLOBAL_TX_MODIFIABLE:
          case PSBT_GLOBAL_SP_ECDH_SHARE:
          case PSBT_GLOBAL_SP_DLEQ:
            delete sorted[key]
        }
      }
      if (psbtVersion === 2) {
        switch(key) {
          case PSBT_GLOBAL_UNSIGNED_TX:
            delete sorted[key]
        }
      }
      // allow inclusion of all fields on version 145
    }
    return sorted
  }
  /**
   * @params {number} psbtVersion
   */
  serialize(psbtVersion: number) {
    const sorted: KeyPairs = sortObjectKeys(this.sanitizeForVersion(psbtVersion, this.keypairs))
    let s = new Uint8Array([])
    for (const keyType of Object.keys(sorted)) {
      if (sorted[keyType] instanceof Array) {
        sorted[keyType].forEach((keypair) => {
          s = new Uint8Array([...s, ...keypair.serialize()])
        })
        continue
      }
      if (sorted[keyType] instanceof KeyPair) {
        s = new Uint8Array([...s, ...sorted[keyType].serialize()])
      }
    }
    s = new Uint8Array([...s, ...hexToBin('00')]) // Add separator
    return s
  }

  /**
   * @param {import('@bitauth/libauth').ReadPosition} readPosition Psbt global map (starting at its first key length) and remaining bytes
   */
  deserialize(readPosition: ReadPosition): ReadPosition {
    let limit = readPosition.bin.length
    let index = readPosition.index
    let nextReadPosition = readPosition

    while (index < limit) {
      const keyPair = new KeyPair()
      nextReadPosition = keyPair.deserialize(nextReadPosition)
      if (compactUintToBigInt(keyPair.key.keyLen) === 0n) {
        break
      }
      const keyTypeHex = binToHex(keyPair.key.keyType)
      if (this.keypairs[keyTypeHex] === undefined) {
        this.keypairs[keyTypeHex] = keyPair
      } else if (this.keypairs[keyTypeHex] instanceof Array) {
        this.keypairs[keyTypeHex].push(keyPair)
      } else {
        // Convert existing single entry to array to accommodate keytype with multiple values
        this.keypairs[keyTypeHex] = [this.keypairs[keyTypeHex], keyPair]
      }
      index = nextReadPosition.index
    }

    return {...nextReadPosition, index: nextReadPosition.index + 1}
  }
}



export class PsbtInput {
  declare keypairs: KeyPairs

  constructor() {
    this.keypairs = {}
  }
  /**
   * @param {string|Uint8Array} tx
   */
  setOutpointTransaction(tx: string | Uint8Array){
    const _tx = isHex(tx) ? hexToBin(tx) : tx
    const k = new Key(hexToBin(PSBT_IN_NON_WITNESS_UTXO))
    const v = new Value(_tx)
    this.keypairs[PSBT_IN_NON_WITNESS_UTXO] = new KeyPair(k, v)
    return this
  }

  getOutpointTransaction() {
    return this.keypairs[PSBT_IN_NON_WITNESS_UTXO]?.value?.value
  }

  /**
   * @param {string|Uint8Array} publicKey 
   * @param {string|Uint8Array} sig
   */
  addPartialSig(publicKey: string | Uint8Array, sig: string | Uint8Array){
    const _publicKey = isHex(publicKey) ? hexToBin(publicKey) : publicKey
    const _sig = isHex(sig) ? hexToBin(sig) : sig
    const k = new Key(hexToBin(PSBT_IN_PARTIAL_SIG), _publicKey)
    const v = new Value(_sig)

    if (!this.keypairs[PSBT_IN_PARTIAL_SIG]) {
      this.keypairs[PSBT_IN_PARTIAL_SIG] = []
    }

    (this.keypairs[PSBT_IN_PARTIAL_SIG] as KeyPair[]).push(new KeyPair(k, v))
    return this
  }

  /**
   * @returns {Object<Object<string, Uint8Array>>} Array of objects where each key is a public key (hex string)
   * and each value is a signature (Uint8Array).
   */
  getPartialSigs(): Record<string, Uint8Array> {
    if (!this.keypairs[PSBT_IN_PARTIAL_SIG]) return {}
    const partialSigs: Record<string, Uint8Array> = {}
    if (this.keypairs[PSBT_IN_PARTIAL_SIG] instanceof Array) {
      for(const keypair of this.keypairs[PSBT_IN_PARTIAL_SIG]) {
        const publicKey = binToHex(keypair.key.keyData)
        const sig = keypair.value.value
        partialSigs[publicKey] = sig
      }
      return partialSigs
    }
    const keypair = this.keypairs[PSBT_IN_PARTIAL_SIG]
    const publicKey = binToHex(keypair.key.keyData)
    const sig = keypair.value.value
    partialSigs[publicKey] = sig
    return partialSigs
  }

  /**
   * Sighash
   */
  setSighashType(number?: number){
    if (number === undefined) return 
    const k = new Key(hexToBin(PSBT_IN_SIGHASH_TYPE))
    const v = new Value(numberToBinUint32LE(number))
    this.keypairs[PSBT_IN_SIGHASH_TYPE] = new KeyPair(k, v)
    return this
  }

  /**
   * @param {string|Uint8Array} redeemScript
   */
  setRedeemScript(redeemScript?: string | Uint8Array){
    if (!redeemScript) return
    const _redeemScript = isHex(redeemScript) ? hexToBin(redeemScript): redeemScript
    const k = new Key(hexToBin(PSBT_IN_REDEEM_SCRIPT))
    const v = new Value(_redeemScript)
    this.keypairs[PSBT_IN_REDEEM_SCRIPT] = new KeyPair(k, v)
    return this
  }

  /**
   * @param {Uint8Array|undefined} redeemScript
   */
  getRedeemScript() {
    return this.keypairs[PSBT_IN_REDEEM_SCRIPT]?.value?.value
  }

  /**
   * @param {string|Uint8Array} publicKey
   * @param {string|Uint8Array} masterFingerprint
   * @param {string} derivationPath
   */
  addBip32Derivation(publicKey: string | Uint8Array, masterFingerprint: string | Uint8Array, derivationPath: string){

    const pk = isHex(publicKey)? hexToBin(publicKey): publicKey
    const mf = isHex(masterFingerprint)? hexToBin(masterFingerprint): masterFingerprint
    const k = new Key(hexToBin(PSBT_IN_BIP32_DERIVATION), pk)
    let dp = bip32EncodeDerivationPath(derivationPath)
    const v = new Value(new Uint8Array([...mf, ...dp]))

    if (!this.keypairs[PSBT_IN_BIP32_DERIVATION]) {
      this.keypairs[PSBT_IN_BIP32_DERIVATION] = []
    }
    (this.keypairs[PSBT_IN_BIP32_DERIVATION] as KeyPair[]).push(new KeyPair(k, v))
    return this
  }

  /**
   * @returns {Object<string, Object<string,string>>} Example: { <publickey>: { path: m'..., masterFingerPrint: 0a121212 } }
   */
  getBip32Derivation(): Record<string, Bip32DerivationEntry> {
    if (!this.keypairs[PSBT_IN_BIP32_DERIVATION]) return {}
    const bip32Derivation: Record<string, Bip32DerivationEntry> = {}
    const derivationKeyPairs = this.keypairs[PSBT_IN_BIP32_DERIVATION] instanceof Array
      ? this.keypairs[PSBT_IN_BIP32_DERIVATION]
      : [this.keypairs[PSBT_IN_BIP32_DERIVATION]]
    for (const keypair of derivationKeyPairs) {
      const bip32DerKeyPair = Bip32DerivationKeyPair.fromKeyPair(keypair)
      const publicKey = bip32DerKeyPair.key.keyData
      const masterFingerprint = bip32DerKeyPair.getMasterFingerprint()
      const derivationPath = bip32DerKeyPair.getDerivationPath()
      bip32Derivation[binToHex(publicKey)] = {
        path: bip32DecodeDerivationPath(derivationPath),
        masterFingerprint: binToHex(masterFingerprint)
      }
    }
    return bip32Derivation
  }

  /**
   * @param {string|Uint8Array} scriptSig
   */
  setFinalScriptSig(scriptSig?: string | Uint8Array){
    if (!scriptSig) return

    const _scriptSig = isHex(scriptSig) ? hexToBin(scriptSig): scriptSig
    const k = new Key(hexToBin(PSBT_IN_FINAL_SCRIPTSIG))
    const v = new Value(_scriptSig)

    this.keypairs[PSBT_IN_FINAL_SCRIPTSIG] = new KeyPair(k, v)
    return this
  }

  getFinalScriptSig() {
    return this.keypairs[PSBT_IN_FINAL_SCRIPTSIG]?.value?.value 
  }

  /**
   * @param {string|Uint8Array} index The outpoint transaction hash
   */
  setOutpointTransactionHash(outpointTxHash?: string | Uint8Array){
    if (!outpointTxHash) return

    const _txid = isHex(outpointTxHash) ? hexToBin(outpointTxHash): outpointTxHash

    const k = new Key(hexToBin(PSBT_IN_PREVIOUS_TXID))

    const v = new Value(_txid)

    this.keypairs[PSBT_IN_PREVIOUS_TXID] = new KeyPair(k, v)
    return this
  }

  getOutpointTransactionHash() {
    return this.keypairs[PSBT_IN_PREVIOUS_TXID]?.value?.value
  }
  /**
   * @param {number} index The outpoint index
   */
  setOutpointIndex(index: number){
    const k = new Key(hexToBin(PSBT_IN_OUTPUT_INDEX))
    const v = new Value(numberToBinUint32LE(index))
    this.keypairs[PSBT_IN_OUTPUT_INDEX] = new KeyPair(k, v)
    return this
  }

  getOutpointIndex() {
    if(!this.keypairs[PSBT_IN_OUTPUT_INDEX]?.value?.value) return 
    return binToNumberUint32LE(this.keypairs[PSBT_IN_OUTPUT_INDEX]?.value?.value)
  }


  setSequenceNumber(sequenceNumber: number) {
    const k = new Key(hexToBin(PSBT_IN_SEQUENCE))
    const v = new Value(numberToBinUint32LE(sequenceNumber))
    this.keypairs[PSBT_IN_SEQUENCE] = new KeyPair(k, v)
    return this
  }

  getSequenceNumber() {
    const v = this.keypairs[PSBT_IN_SEQUENCE]?.value?.value 
    if (!v) return v
    return binToNumberUint32LE(v)
  }

  /**
   * Sets either PSBT_IN_REQUIRED_TIME_LOCKTIME or PSBT_IN_REQUIRED_HEIGHT_LOCKTIME
   */
  setRequiredLocktime(locktime: number) {
    const keyType = locktime >= 500000000 ? PSBT_IN_REQUIRED_TIME_LOCKTIME: PSBT_IN_REQUIRED_HEIGHT_LOCKTIME
    const k = new Key(hexToBin(keyType))
    const v = new Value(numberToBinUint32LE(locktime))
    this.keypairs[keyType] = new KeyPair(k, v)
  }

  /**
   * Helper method that retrieves source output from the PSBT_IN_NON_WITNESS_UTXO
   * @returns {import('@bitauth/libauth').Output}
   */
  getSourceUtxo(): Output | undefined {
    const prevTx = this.getOutpointTransaction() 
    if (!prevTx) return 
    const decodedPrevTx = decodeTransactionBch(prevTx)
    if (typeof decodedPrevTx === 'string') throw new Error(decodedPrevTx)
    const index = this.getOutpointIndex()
    return index === undefined ? undefined : decodedPrevTx.outputs[index]
  }

  /**
   * @param {Uint8Array} identifier Example: utf8ToBin('paytaca')
   * @param {Uint8Array} subtype compact size uint
   * @param {Uint8Array} subkeydata Example: utf8ToBin('origin')
   * @param {Uint8Array} value Example: utf8ToBin('https://paytaca.com')
   */
  addProprietaryField(identifier: Uint8Array, value: Uint8Array, subtype: Uint8Array = new Uint8Array([]), subkeydata: Uint8Array = new Uint8Array([])){
    const k = new Key(
      hexToBin(PSBT_IN_PROPRIETARY), 
      new Uint8Array([...bigIntToCompactUint(BigInt(identifier.length)), ...identifier, ...subtype, ...subkeydata])
    )

    const v = new Value(value)
    
    if (!this.keypairs[PSBT_IN_PROPRIETARY]) {
      this.keypairs[PSBT_IN_PROPRIETARY] = []
    }
    (this.keypairs[PSBT_IN_PROPRIETARY] as KeyPair[]).push(new KeyPair(k, v))
    return this
  }

  getProprietaryFields(identifier: Uint8Array) {
    return ProprietaryField.extractProprietaryFields(this.keypairs, identifier)
  }

  sanitizeForVersion(psbtVersion: number | undefined, keypairs: KeyPairs): KeyPairs {
    const sorted = sortObjectKeys({ ...keypairs })
    for (const key of Object.keys(sorted)) {
      if (psbtVersion === 0) {
        switch(key) {
          case PSBT_IN_PREVIOUS_TXID:
          case PSBT_IN_OUTPUT_INDEX:
          case PSBT_IN_SEQUENCE:
          case PSBT_IN_REQUIRED_TIME_LOCKTIME:
          case PSBT_IN_REQUIRED_HEIGHT_LOCKTIME:
          case PSBT_IN_SP_ECDH_SHARE:
          case PSBT_IN_SP_DLEQ:  
            delete sorted[key]
        }
      }
      if (psbtVersion !== undefined && psbtVersion > 0) {
        switch(key) {
          case PSBT_IN_PREVIOUS_TXID:
            if (!keypairs[key]) throw new Error(`PSBT_IN_PREVIOUS_TXID missing, required on version: ${psbtVersion}`)
            break
          case PSBT_IN_OUTPUT_INDEX:
            if (!keypairs[key]) throw new Error(`PSBT_IN_OUTPUT_INDEX missing, required on version: ${psbtVersion}`)
        }
      }
    }
    return sorted
  }

  /**
   * @params {number} [psbtVersion = 3]
   */
  serialize(psbtVersion?: number) {
    
    const sorted: KeyPairs = sortObjectKeys(this.sanitizeForVersion(psbtVersion, this.keypairs))
    let s = new Uint8Array([])
    for (const keyType of Object.keys(sorted)) {
      if (sorted[keyType] instanceof Array) {
        sorted[keyType].forEach((keypair) => {
          // @ts-expect-error sets an unused own property named prototype on the instance, kept as is
          keypair.prototype = KeyPair
          s = new Uint8Array([...s, ...keypair.serialize()])
        })
        continue
      }
      if (sorted[keyType] instanceof KeyPair) {
        s = new Uint8Array([...s, ...sorted[keyType].serialize()])
      }
    }
    return new Uint8Array([...s, ...hexToBin('00')])
  }

  /**
   * @param {Uint8Array} readPosition PsbtInput map (starting at its first key length) and remaining bytes
   */
  deserialize(readPosition: ReadPosition): ReadPosition {
    let limit = readPosition.bin.length
    let index = readPosition.index
    let nextReadPosition = readPosition

    while (index < limit) {
      const keyPair = new KeyPair()
      nextReadPosition = keyPair.deserialize(nextReadPosition)
      if (compactUintToBigInt(keyPair.key.keyLen) === 0n) {
        break
      }
      const keyTypeHex = binToHex(keyPair.key.keyType)

      if (this.keypairs[keyTypeHex] === undefined) {
        this.keypairs[keyTypeHex] = keyPair
      } else if (this.keypairs[keyTypeHex] instanceof Array) {
        this.keypairs[keyTypeHex].push(keyPair)
      } else {
        // Convert existing single entry to array to accommodate keytype with multiple values
        this.keypairs[keyTypeHex] = [this.keypairs[keyTypeHex], keyPair]
      }
      index = nextReadPosition.index
    }

    return { ...nextReadPosition, index: nextReadPosition.index + 1 } // next index after separator
  }

}

export class PsbtOutput {
  declare keypairs: KeyPairs

  constructor() {
    this.keypairs = {}
  }
  /**
   * @param {string|Uint8Array} redeemScript
   */
  setRedeemScript(redeemScript?: string | Uint8Array){
    if (!redeemScript) return

    const _redeemScript = isHex(redeemScript) ? hexToBin(redeemScript): redeemScript

    const k = new Key(hexToBin(PSBT_OUT_REDEEM_SCRIPT))

    const v = new Value(_redeemScript)

    this.keypairs[PSBT_OUT_REDEEM_SCRIPT] = new KeyPair(k, v)
    return this
  }


  /**
   * @param {string|Uint8Array} publicKey
   * @param {string|Uint8Array} masterFingerprint
   * @param {string} derivationPath
   */
  addBip32Derivation(publicKey: string | Uint8Array, masterFingerprint: string | Uint8Array, derivationPath: string){

    const pk = isHex(publicKey)? hexToBin(publicKey): publicKey
    const mf = isHex(masterFingerprint)? hexToBin(masterFingerprint): masterFingerprint
    const k = new Key(hexToBin(PSBT_OUT_BIP32_DERIVATION), pk)

    let dp = bip32EncodeDerivationPath(derivationPath)

    const v = new Value(new Uint8Array([...mf, ...dp]))

    if (!this.keypairs[PSBT_OUT_BIP32_DERIVATION]) {
      this.keypairs[PSBT_OUT_BIP32_DERIVATION] = []
    }

    (this.keypairs[PSBT_OUT_BIP32_DERIVATION] as KeyPair[]).push(new KeyPair(k, v))
    return this
  }


  /**
   * @returns {Object<string, Object<string,string>>} Example: { <publickey>: { path: m'..., masterFingerPrint: 0a121212 } }
   */
  getBip32Derivation(): Record<string, Bip32DerivationEntry> {
    if (!this.keypairs[PSBT_OUT_BIP32_DERIVATION]) return {}
    const bip32Derivation: Record<string, Bip32DerivationEntry> = {}
    const derivationKeyPairs = this.keypairs[PSBT_OUT_BIP32_DERIVATION] instanceof Array
      ? this.keypairs[PSBT_OUT_BIP32_DERIVATION]
      : [this.keypairs[PSBT_OUT_BIP32_DERIVATION]]
    for (const keypair of derivationKeyPairs) {
      const bip32DerKeyPair = Bip32DerivationKeyPair.fromKeyPair(keypair)
      const publicKey = bip32DerKeyPair.key.keyData
      const masterFingerprint = bip32DerKeyPair.getMasterFingerprint()
      const derivationPath = bip32DerKeyPair.getDerivationPath()
      bip32Derivation[binToHex(publicKey)] = {
        path: bip32DecodeDerivationPath(derivationPath),
        masterFingerprint: binToHex(masterFingerprint)
      }
    }
    return bip32Derivation
  }

  /**
   * @param {bigint} satoshis Satoshi value
   */
  setAmount(satoshis: bigint){
    const k = new Key(hexToBin(PSBT_OUT_AMOUNT))
    const v = new Value(bigIntToBinUint64LE(satoshis))
    this.keypairs[PSBT_OUT_AMOUNT] = new KeyPair(k, v)
    return this
  }

  getAmount() {
    return this.keypairs[PSBT_OUT_AMOUNT]?.value?.value && 
      binToBigIntUint64LE(this.keypairs[PSBT_OUT_AMOUNT]?.value?.value) 
  }

  /**
   * @param { {
   *     amount: bigint;
   *     category: Uint8Array;
   *     nft?: {
   *         capability: "none" | "mutable" | "minting";
   *         commitment: Uint8Array;
   *     };
   * } | string | Uint8Array} [token] Output.token or token prefix encoded Uint8Array or Hex value 
   *
   */
  setToken(token?: TokenInput | Token | string | Uint8Array) {

    if (!token) return

    let _token = token 
    
    if (typeof token === 'object' && !(token instanceof Uint8Array) && token.category) {
      token.amount = BigInt(token.amount)
      if (typeof token.category === 'string') {
        token.category = hexToBin(token.category)
        if (token.nft && typeof token.nft.commitment === 'string') {
          token.nft.commitment = hexToBin(token.nft.commitment || '')
        }
      } 
      _token = encodeTokenPrefix(token as Token)
    }

    if (isHex(token)) {
      _token = hexToBin(token)
    }

    const k = new Key(hexToBin(PSBT_OUT_CASHTOKEN))
    const v = new Value(_token as Uint8Array)

    this.keypairs[PSBT_OUT_CASHTOKEN] = new KeyPair(k, v)
    return this
  }

  getToken() {
    if (this.keypairs[PSBT_OUT_CASHTOKEN]?.value?.value) {
      const readTokenPrefixResult = readTokenPrefix({ bin: this.keypairs[PSBT_OUT_CASHTOKEN]?.value?.value, index: 0 })
      if (typeof readTokenPrefixResult === 'string') throw new Error(readTokenPrefixResult)
      return readTokenPrefixResult?.result?.token
    }
    return null
  }

  /**
   * The locking script or scriptPubKey
   * @param {string|Uint8Array} lockingScript
   * 
   */
  setOutScript(lockingScript?: string | Uint8Array){
    
    if (!lockingScript) return
    
    const _lockingScript = isHex(lockingScript) ? hexToBin(lockingScript): lockingScript

    const k = new Key(hexToBin(PSBT_OUT_SCRIPT))
    const v = new Value(_lockingScript)

    this.keypairs[PSBT_OUT_SCRIPT] = new KeyPair(k, v)
    return this
  }

  getOutScript() {
    return this.keypairs[PSBT_OUT_SCRIPT]?.value?.value
  }

  /**
   * @param {Uint8Array} identifier Example: utf8ToBin('paytaca')
   * @param {Uint8Array} subtype compact size uint
   * @param {Uint8Array} subkeydata Example: utf8ToBin('origin')
   * @param {Uint8Array} value Example: utf8ToBin('https://paytaca.com')
   */
  addProprietaryField(identifier: Uint8Array, value: Uint8Array, subtype: Uint8Array = new Uint8Array([]), subkeydata: Uint8Array = new Uint8Array([])){
    const k = new Key(
      hexToBin(PSBT_OUT_PROPRIETARY), 
      new Uint8Array([...bigIntToCompactUint(BigInt(identifier.length)), ...identifier, ...subtype, ...subkeydata])
    )

    const v = new Value(value)
    
    if (!this.keypairs[PSBT_OUT_PROPRIETARY]) {
      this.keypairs[PSBT_OUT_PROPRIETARY] = []
    }
    (this.keypairs[PSBT_OUT_PROPRIETARY] as KeyPair[]).push(new KeyPair(k, v))
    return this
  }

  getProprietaryFields(identifier: Uint8Array) {
    return ProprietaryField.extractProprietaryFields(this.keypairs, identifier)
  }

  sanitizeForVersion(psbtVersion: number | undefined, keypairs: KeyPairs): KeyPairs {
    const sorted = { ...keypairs }
    for (const key of Object.keys(sorted)) {
      if (psbtVersion === 0) {
        switch(key) {
          case PSBT_OUT_AMOUNT:
          case PSBT_OUT_SCRIPT:
          case PSBT_OUT_SP_V0_INFO:
          case PSBT_OUT_SP_V0_LABEL:
            delete sorted[key]
        }
      }
      if (psbtVersion !== undefined && psbtVersion > 0) {
        switch(key) {
          case PSBT_OUT_AMOUNT:
            if (!keypairs[key]) throw new Error(`PSBT_OUT_AMOUNT missing, required on version ${psbtVersion}`)
        }
      }
    }
    return sorted
  }

  /**
   * @param {number} psbtVersion
   */
  serialize(psbtVersion?: number) {
    const sorted: KeyPairs = sortObjectKeys(this.sanitizeForVersion(psbtVersion, this.keypairs))
    let s = new Uint8Array([])
    for (const keyType of Object.keys(sorted)) {
      if (sorted[keyType] instanceof Array) {
        sorted[keyType].forEach((keypair) => {
          
          s = new Uint8Array([...s, ...keypair.serialize()])
        })
        continue
      }
      if (sorted[keyType] instanceof KeyPair) {
        s = new Uint8Array([...s, ...sorted[keyType].serialize()])
      }
    }
    
    return new Uint8Array([...s, ...hexToBin('00')])
  }
  /**
   * @param {import('@bitauth/libauth').ReadPosition} readPosition PsbtOutput map (starting at its first key length) and remaining bytes
   */
   deserialize(readPosition: ReadPosition): ReadPosition {
    let limit = readPosition.bin.length
    let index = readPosition.index
    let nextReadPosition = readPosition

    while (index < limit) {
      const keyPair = new KeyPair()
      nextReadPosition = keyPair.deserialize(nextReadPosition)
      if (compactUintToBigInt(keyPair.key.keyLen) === 0n) {
        break
      }
      const keyTypeHex = binToHex(keyPair.key.keyType)

      if (this.keypairs[keyTypeHex] === undefined) {
        this.keypairs[keyTypeHex] = keyPair
      } else if (this.keypairs[keyTypeHex] instanceof Array) {
        this.keypairs[keyTypeHex].push(keyPair)
      } else {
        // Convert existing single entry to array to accommodate keytype with multiple values
        this.keypairs[keyTypeHex] = [this.keypairs[keyTypeHex], keyPair]
      }
      index = nextReadPosition.index
    }

    return { ...nextReadPosition, index: nextReadPosition.index + 1}
  }
}


export class InputMap {
  declare inputs: PsbtInput[]

  constructor() {
    this.inputs = []
  }

  /**
   * 
   * @param {PsbtInput} input
   */ 
  add(input: PsbtInput){
    this.inputs.push(input)
  }

  serialize() {
    let s = new Uint8Array([])
    this.inputs.forEach((input) => {
      s = new Uint8Array([...s, ...input.serialize()])
    })
    return new Uint8Array([...s, ...hexToBin('00')])
  }

  deserialize(readPosition: ReadPosition, inputCount: bigint | number): ReadPosition {
    let nextReadPosition = readPosition
    let i = 0
    while (i < inputCount) {
      const input = new PsbtInput()
      nextReadPosition = input.deserialize(nextReadPosition)
      this.inputs.push(input)
      i++
    }
    return {...nextReadPosition, index: nextReadPosition.index + 1} 
  }
}

export class OutputMap {
  declare outputs: PsbtOutput[]

  constructor() {
    this.outputs = []
  }
  /**
   * 
   * @param {PsbtOutput} output
   */
  add(output: PsbtOutput){
    this.outputs.push(output)
  } 

  serialize() {
    let s = new Uint8Array([])
    this.outputs.forEach((output) => {
      s = new Uint8Array([...s, ...output.serialize()])
    })
    return s
  }

  deserialize(readPosition: ReadPosition, outputCount: bigint | number): ReadPosition {
    let nextReadPosition = readPosition
    let i = 0
    while (i < outputCount) {
      const output = new PsbtOutput()
      nextReadPosition = output.deserialize(nextReadPosition)
      this.outputs.push(output)
      i++
    }
    // not really necessary increment index to next byte that's isn't separator, 
    // just to make it consistent
    return { ...nextReadPosition, index: nextReadPosition.index + 1 }  
  }
}

export class Psbt {
  declare magic: Magic
  declare globalMap: GlobalMap
  declare inputMap: InputMap
  declare outputMap: OutputMap
  declare serialized?: Uint8Array

  constructor() {
    this.magic = new Magic()
    this.globalMap = new GlobalMap()
    this.inputMap = new InputMap()
    this.outputMap = new OutputMap()
  }

  /**
   * Helper if unsigned tx isn't set on the global map
   * @returns {Uint8Array} The unsigned tx value
   */
  getUnsignedTx(): Uint8Array {
    if (this.globalMap.getUnsignedTx()) {
      return this.globalMap.getUnsignedTx()!
    }
    const tx: UnsignedTxDraft = { inputs: [], outputs: [] }
    tx.version = this.globalMap.getTxVersion()
    tx.locktime = this.globalMap.getFallbackLocktime()
    if (tx.version === undefined || tx.locktime === undefined) {
      throw new Error('PSBT_GLOBAL_TX_VERSION or PSBT_GLOBAL_FALLBACK_LOCKTIME missing, cannot reconstruct the unsigned transaction')
    }
    for(const psbtInput of this.inputMap?.inputs || []) {
      tx.inputs.push({
        outpointIndex: psbtInput.getOutpointIndex(),
        outpointTransactionHash: psbtInput.getOutpointTransactionHash(),
        sequenceNumber: psbtInput.getSequenceNumber(),
        unlockingBytecode: []
      })
    }

    for(const psbtOutput of this.outputMap?.outputs || []) {
      const o: UnsignedTxDraft['outputs'][number] = {
        valueSatoshis: psbtOutput.getAmount()
      }
      const token = psbtOutput.getToken()
      const lockingBytecode = psbtOutput.getOutScript()
      if (token) o.token = token 
      if (lockingBytecode) o.lockingBytecode = lockingBytecode
      tx.outputs.push(o)
    }
    const unsignedTx = new MultisigTransactionBuilder()

    unsignedTx.setVersion(tx.version)
    unsignedTx.setLocktime(tx.locktime)
    unsignedTx.addInputs(tx.inputs as unknown as Input[])
    unsignedTx.addOutputs(tx.outputs as Output[])
    return hexToBin(unsignedTx.build())
  }

  serialize() {
    const magic = (new Magic()).serialize()
    const psbtVersion = Number(
      // @ts-expect-error Uint8Array[0] is undefined, so a PSBT without PSBT_GLOBAL_VERSION throws a TypeError here
      binToBigIntUintLE(this.globalMap.keypairs[PSBT_GLOBAL_VERSION]?.value?.value ?? new Uint8Array[0])
    )
    const globalMap = this.globalMap.serialize(psbtVersion)
    // @ts-expect-error InputMap.serialize takes no psbtVersion, so input maps are never sanitized for the version
    const inputMap = this.inputMap.serialize(psbtVersion)
    // @ts-expect-error OutputMap.serialize takes no psbtVersion, so output maps are never sanitized for the version
    const outputMap = this.outputMap.serialize(psbtVersion)
    const size = new Uint8Array(magic.length +  globalMap.length + inputMap.length + outputMap.length)
    this.serialized = new Uint8Array(size.length)
    this.serialized.set(magic)
    this.serialized.set(globalMap, magic.length)
    this.serialized.set(inputMap, magic.length + globalMap.length)
    this.serialized.set(outputMap, magic.length + globalMap.length + inputMap.length)
    return this.serialized
  }
  
  /**
   * @param {Uint8Array|string} serialized Full PSBT binary or base64 encoded binary including magic bytes
   */
  deserialize(serialized: Uint8Array | string): ReadPosition {

    const bin = isBase64(serialized) ? base64ToBin(serialized) : serialized
    const readMagicBytes = readBytes(5)

    const readMagicBytesResult = readMagicBytes({ bin, index: 0 })
    if (typeof readMagicBytesResult === 'string') throw new Error(readMagicBytesResult)

    if (!binsAreEqual(readMagicBytesResult.result, hexToBin(PSBT_MAGIC))) throw new Error('Not Psbt')
    
    this.globalMap = new GlobalMap()
    
    let nextReadPosition = this.globalMap.deserialize(readMagicBytesResult.position)

    const inputCount = this.globalMap.getInputCount()
    
    const outputCount = this.globalMap.getOutputCount()
    
    if (!inputCount) {
      throw new Error('Unable to parse input count!')
    }

    if (!outputCount) {
      throw new Error('Unable to parse output count!')
    }
    this.inputMap = new InputMap()
    this.outputMap = new OutputMap()
    nextReadPosition = this.inputMap.deserialize(nextReadPosition, inputCount)
    nextReadPosition = this.outputMap.deserialize(nextReadPosition, outputCount) 
    return nextReadPosition
  }

  /**
   * Encodes decoded data to this PSBT instance
   * @param {Object} decode The decodeResult from decode()
   */
  encode(decoded: PsbtEncodeData, version = 145) {
    this.globalMap = new GlobalMap()
    this.inputMap = new InputMap()
    this.outputMap = new OutputMap()
    const txVersionReadResult = readCompactUint({ bin: hexToBin(decoded.unsignedTransactionHex), index: 0})
    if (typeof txVersionReadResult === 'string') throw new Error(txVersionReadResult)

    if (decoded.wallet?.signers) {
      for (const i in decoded.wallet.signers) {
        const s = decoded.wallet.signers[i]!
        this.globalMap.addXPub(s.xpub, s.masterFingerprint, s.path || `m/44'/145'/0'`)
      }
    }

    this.globalMap.setUnsignedTx(decoded.unsignedTransactionHex)
    this.globalMap.setTxVersion(Number(txVersionReadResult.result))
    this.globalMap.setInputCount(decoded.inputs.length)
    this.globalMap.setOutputCount(decoded.outputs.length)
    this.globalMap.setPsbtVersion(version)
    this.globalMap.setFallbackLocktime(decoded.locktime)
    
    // this.globalMap.addProprietaryField(
    //   ProprietaryFields.paytaca.identifier, 
    //   hexToBin(decoded.walletHash), 
    //   ProprietaryFields.paytaca.subKey.walletHash.subType, 
    //   ProprietaryFields.paytaca.subKey.walletHash.subKeyData
    // )

    decoded.origin && this.globalMap.addProprietaryField(
      ProprietaryFields.paytaca.identifier, 
      utf8ToBin(decoded.origin), 
      ProprietaryFields.paytaca.subKey.origin.subType, 
      ProprietaryFields.paytaca.subKey.origin.subKeyData
    )

    decoded.creator && this.globalMap.addProprietaryField(
      ProprietaryFields.paytaca.identifier, 
      utf8ToBin(decoded.creator), 
      ProprietaryFields.paytaca.subKey.creator.subType, 
      ProprietaryFields.paytaca.subKey.creator.subKeyData
    )

    decoded.purpose && this.globalMap.addProprietaryField(
      ProprietaryFields.paytaca.identifier, 
      utf8ToBin(decoded.purpose), 
      ProprietaryFields.paytaca.subKey.purpose.subType, 
      ProprietaryFields.paytaca.subKey.purpose.subKeyData
    )

    this.globalMap.addProprietaryField(
      ProprietaryFields.paytaca.identifier, 
        utf8ToBin(decoded.network),
        ProprietaryFields.paytaca.subKey.network.subType, 
        ProprietaryFields.paytaca.subKey.network.subKeyData
      )

    decoded.origin && this.globalMap.addProprietaryField(
      ProprietaryFields.metadata.identifier, 
      utf8ToBin(decoded.origin), 
      ProprietaryFields.metadata.subKey.origin.subType, 
      ProprietaryFields.metadata.subKey.origin.subKeyData
    )

    decoded.creator && this.globalMap.addProprietaryField(
      ProprietaryFields.metadata.identifier, 
      utf8ToBin(decoded.creator), 
      ProprietaryFields.metadata.subKey.creator.subType, 
      ProprietaryFields.metadata.subKey.creator.subKeyData
    )

    decoded.purpose && this.globalMap.addProprietaryField(
      ProprietaryFields.metadata.identifier, 
      utf8ToBin(decoded.purpose), 
      ProprietaryFields.metadata.subKey.purpose.subType, 
      ProprietaryFields.metadata.subKey.purpose.subKeyData
    )

    this.globalMap.addProprietaryField(
      ProprietaryFields.metadata.identifier, 
        utf8ToBin(decoded.network),
        ProprietaryFields.metadata.subKey.network.subType, 
        ProprietaryFields.metadata.subKey.network.subKeyData
      )

    for(const input of decoded.inputs) {
      const psbtInput = new PsbtInput()
      psbtInput.setOutpointTransaction(input.outpointTransaction)
      Object.keys(input.signatures || {}).forEach(publicKey => {
        psbtInput.addPartialSig(hexToBin(publicKey), input.signatures![publicKey]!)
      })
      psbtInput.setSighashType(input.sigHash)
      psbtInput.setRedeemScript(input.redeemScript)
      Object.keys(input.bip32Derivation || {}).forEach(publicKey => {
        psbtInput.addBip32Derivation(
          hexToBin(publicKey), 
          input.bip32Derivation![publicKey]!.masterFingerprint,
          input.bip32Derivation![publicKey]!.path
        )
      })
      psbtInput.setFinalScriptSig(input.scriptSig)
      psbtInput.setOutpointTransactionHash(input.outpointTransactionHash)
      psbtInput.setOutpointIndex(input.outpointIndex)
      psbtInput.setSequenceNumber(input.sequenceNumber)
      this.inputMap.add(psbtInput)
    }
    for (const output of decoded.outputs) {
      const psbtOutput = new PsbtOutput()
      psbtOutput.setRedeemScript(output.redeemScript)
      Object.keys(output.bip32Derivation || {}).forEach(publicKey => {
        psbtOutput.addBip32Derivation(
          hexToBin(publicKey), 
          output.bip32Derivation![publicKey]!.masterFingerprint,
          output.bip32Derivation![publicKey]!.path
        )
      })
      psbtOutput.setAmount(output.valueSatoshis)
      psbtOutput.setToken(output.token)
      psbtOutput.setOutScript(output.lockingBytecode)
      if (output.purpose) {
        psbtOutput.addProprietaryField(
          ProprietaryFields.paytaca.identifier, 
          utf8ToBin(output.purpose), 
          ProprietaryFields.paytaca.subKey.purpose.subType, 
          ProprietaryFields.paytaca.subKey.purpose.subKeyData)
      }
      
      this.outputMap.add(psbtOutput)
    }
    return this
  }

  /**
   * @param {string} base64 Encoded PSBT
   * @param {Object} decodeResult Mutable object, recipient of decoded values
   */
  decode (base64: string, decodeResult: PsbtDecodeResult) {
    this.deserialize(base64ToBin(base64))
    decodeResult.version = this.globalMap.getTxVersion()
    decodeResult.locktime = this.globalMap.getFallbackLocktime()
    const xpubs = this.globalMap.getXPubs()
    
    xpubs?.forEach(xpub => {
      xpub.masterFingerprint = binToHex(xpub.masterFingerprint as Uint8Array)
      xpub.path = bip32DecodeDerivationPath(xpub.path as Uint8Array)
      xpub.xpub = encodeHdPublicKey(decodeHdPublicKeyPayload(xpub.xpub as Uint8Array)).hdPublicKey
    })

    if (!decodeResult.wallet) {
      decodeResult.wallet = {
        signers: xpubs
      }
    }

    this.globalMap.getProprietaryFields(ProprietaryFields.paytaca.identifier)?.forEach(pf => {
      if (pf.subKeyData && pf.value) {
        let valueDecoder = binToUtf8
        if (binsAreEqual(pf.subKeyData,  ProprietaryFields.paytaca.subKey.walletHash.subKeyData)) {
          valueDecoder = binToHex
        }
        decodeResult[pf.getSubKeyData(binToUtf8)] = pf.getValue(valueDecoder)
      }
    })

    const metadata: Record<string, string | undefined> = {}

    this.globalMap.getProprietaryFields(ProprietaryFields.metadata.identifier)?.forEach(pf => {
      if (pf.subKeyData && pf.value) {
        let valueDecoder = binToUtf8
        if (binsAreEqual(pf.subKeyData,  ProprietaryFields.metadata.subKey.walletHash.subKeyData)) {
          valueDecoder = binToHex
        }
        metadata[pf.getSubKeyData(binToUtf8)] = pf.getValue(valueDecoder)
      }
    })

    if (Object.keys(metadata).length > 0) {
      decodeResult.metadata = metadata
    }

    decodeResult.inputs = []

    for(const psbtInput of this.inputMap?.inputs || []) {
      decodeResult.inputs.push({
        outpointIndex: psbtInput.getOutpointIndex(),
        outpointTransactionHash: psbtInput.getOutpointTransactionHash(),
        outpointTransaction: psbtInput.getOutpointTransaction(),
        sequenceNumber: psbtInput.getSequenceNumber(),
        signatures: psbtInput.getPartialSigs(),
        bip32Derivation: psbtInput.getBip32Derivation(),
        redeemScript: psbtInput.getRedeemScript(),
        sourceOutput: psbtInput.getSourceUtxo(),
        unlockingBytecode: psbtInput.getFinalScriptSig() || [],
        scriptSig: psbtInput.getFinalScriptSig() || []
      })
    }

    decodeResult.outputs = []

    for(const psbtOutput of this.outputMap?.outputs || []) {
      const o: PsbtDecodedOutput = {
        valueSatoshis: psbtOutput.getAmount()
      }
      const bip32Derivation = psbtOutput.getBip32Derivation()
      const token = psbtOutput.getToken()
      const lockingBytecode = psbtOutput.getOutScript()

      const purpose = psbtOutput.getProprietaryFields(ProprietaryFields.paytaca.identifier)?.find(pf => {
        return binsAreEqual(pf.getSubKeyData() as Uint8Array, ProprietaryFields.paytaca.subKey.purpose.subKeyData)
      })

      if (token) o.token = token 
      if (Object.keys(bip32Derivation).length > 0) o.bip32Derivation = bip32Derivation
      if (lockingBytecode) o.lockingBytecode = lockingBytecode
      if (purpose?.value) o.purpose = purpose.getValue(binToUtf8)
      decodeResult.outputs.push(o)
    }
    return this
  }

  /**
   * Combines this instance and the passed psbts.
   * This process mutates this psbt if there's a valid signature on
   * the provided psbts and returns any error of the problematic psbts.
   * 
   * @param {string[]} psbts Base64 encoded string
   */
  combine(psbts: string[]): PsbtCombineResult[] {
    const results: PsbtCombineResult[] = []
    const unsignedTransactionHash = hashTransaction(this.getUnsignedTx())
    for (const [i, base64] of psbts.entries()) {
      try {
        const psbtInstance = new Psbt()
        psbtInstance.deserialize(base64ToBin(base64))
        const h = hashTransaction(psbtInstance.getUnsignedTx())
        
        if (unsignedTransactionHash !== h) {
          throw Error(`Unsigned transaction hash mismatch with psbt at index ${i}. Expecting ${unsignedTransactionHash} but got ${h}`)
        }

        if (!psbtInstance.inputMap?.inputs) {
            throw new Error(`PSBT at index ${i} has no inputs`);
        }
        
        if (psbtInstance.inputMap.inputs.length !== this.inputMap.inputs.length) {
            throw new Error(
                `Input count mismatch at index ${i}. Expected ` +
                `${this.inputMap.inputs.length}, got ${psbtInstance.inputMap.inputs.length}`
            );
        }
        
        const sourceOutputs = psbtInstance.inputMap.inputs.map((input) => {
          return input.getSourceUtxo()
        })

        for (const [inputIndex, input] of psbtInstance.inputMap.inputs.entries()) {
          const correspondingBaseInput = this.inputMap.inputs[inputIndex]!
          if (correspondingBaseInput.getFinalScriptSig()) continue
          const partialSigs = input.getPartialSigs()
          const bip32Derivation = input.getBip32Derivation()
          if (!bip32Derivation) continue
          const transaction = decodeTransactionCommon(this.getUnsignedTx())
          if (typeof transaction === 'string') throw new Error(transaction)
          const context: Omit<CompilationContextBch, 'inputIndex'> & { inputIndex?: number } = {
            transaction,
            sourceOutputs: sourceOutputs as Output[]
          }
          const inputTransactionHash = input.getOutpointTransactionHash()
          if (!inputTransactionHash) throw new Error(`PSBT_IN_PREVIOUS_TXID missing on psbt at index ${i} input ${inputIndex}`)
          context.inputIndex = context.transaction.inputs.findIndex((i) => {
            return (
              binsAreEqual(i.outpointTransactionHash, inputTransactionHash) &&
              i.outpointIndex === input.getOutpointIndex()
            )
          })

          if (context.inputIndex === -1) {
            throw new Error(`Missing expected input with outpointTransactionHash ${inputTransactionHash}`)
          }

          if (!correspondingBaseInput.getRedeemScript() || !input.getRedeemScript()) {
            throw new Error(`Redeem script missing on base input or target input at index ${inputIndex}`)
          }

          if (!binsAreEqual(correspondingBaseInput.getRedeemScript()!, input.getRedeemScript()!)) {
            throw new Error(`Redeem script mismatch between base input and target input at index ${inputIndex}`)
          }

          Object.keys(partialSigs).forEach((publicKey) => {
            const signatureVerificationSuccess = verifyTransactionInputSignature({
              signature: partialSigs[publicKey]!,
              publicKey: hexToBin(publicKey),
              redeemScript: input.getRedeemScript()!,
              context: context as CompilationContextBch
            })
            if (!signatureVerificationSuccess) {
              throw new Error(`Failed signature vefication on psbt at index${i} input ${inputIndex}`)
            }
            correspondingBaseInput.addPartialSig(hexToBin(publicKey), partialSigs[publicKey]!)
          })
        }
        results.push({ index: i, psbt: base64, combined: true })
      } catch (error) {
        console.log(`@Psbt.combine: `, error)
        results.push({ index: i, psbt: base64, combined: error })
      }
    }
    
    return results
  }

  toString() {
    return binToBase64(this.serialize())
  }
}

