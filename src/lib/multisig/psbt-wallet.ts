import { base64ToBin, bigIntToCompactUint, binsAreEqual, binToBase64, binToHex, binToUtf8, compactUintToBigInt, decodeHdPublicKey, encodeHdPublicKey, encodeHdPublicKeyPayload, hexToBin, isBase64, isHex, readBytes, readCompactUint, readRemainingBytes, sortObjectKeys, utf8ToBin, type ReadPosition } from "bitauth-libauth-v3"
import { bip32DecodeDerivationPath, bip32EncodeDerivationPath, decodeHdPublicKeyPayload } from "./utils"

export interface PsbtWalletSigner {
  xpub: string
  masterFingerprint: string | Uint8Array
  path?: string | undefined
  name?: string | undefined
}

export interface PsbtWalletNetworkIndices {
  lastUsedDepositAddressIndex?: number
  lastUsedChangeAddressIndex?: number
}

export interface PsbtWalletNetworks {
  mainnet?: PsbtWalletNetworkIndices
  chipnet?: PsbtWalletNetworkIndices
}

export interface PsbtWalletEncodeInput {
  m: number
  name?: string | undefined
  signers?: PsbtWalletSigner[] | undefined
  networks?: PsbtWalletNetworks | undefined
}

export interface PsbtWalletDecodeResult {
  m?: number | undefined
  name?: string | undefined
  signers?: { xpub: string, masterFingerprint: string, path: string, name: string | undefined }[]
  networks?: PsbtWalletNetworks
}

interface ProprietaryFieldData {
  identifier: Uint8Array
  subKeyData?: Uint8Array | undefined
  subType?: bigint | undefined
  value?: Uint8Array | undefined
}

type KeyPairs = Record<string, KeyPair | KeyPair[]>
export const WALLET_MAGIC = '6d6f666eff'        // mofn

// export const WALLET_KEY_TYPES = {
  // ---------- Global map ----------
const WALLET_GLOBAL_M= '00'                   // Compact size uint, The required number of signers          
const WALLET_GLOBAL_XPUB= '01'                // Extended public keys and their derivation paths
const WALLET_GLOBAL_PROPRIETARY= 'fc'         // Custom (proprietary) key-value pair


export const ProprietaryFields = Object.freeze({
  wallet: {
    identifier: utf8ToBin('psbt-mofn-wallet'),
    subKey: {
      name: {
        subType: bigIntToCompactUint(0n),
        subKeyData: utf8ToBin('name')
      },
      signer: { // *
        subType: bigIntToCompactUint(1n),
        subKeyData: utf8ToBin('xpub')
      },
      mainnetLastUsedDepositAddressIndex: {
        subType: bigIntToCompactUint(2n),
        subKeyData: utf8ToBin('di')
      },
      mainnetLastUsedChangeAddressIndex: {
        subType: bigIntToCompactUint(3n),
        subKeyData: utf8ToBin('ci')
      },
      chipnetLastUsedDepositAddressIndex: {
        subType: bigIntToCompactUint(4n),
        subKeyData: utf8ToBin('cdi')
      },
      chipnetLastUsedChangeAddressIndex: {
        subType: bigIntToCompactUint(5n),
        subKeyData: utf8ToBin('cci')
      },
    }
  },
  walletName: {
    identifier: utf8ToBin('w-name'),
  },

  signers: {
    identifier: utf8ToBin('w-signers'),
    subKey: {
        // subType: bigIntToCompactUint(0), dynamic, index of signer's xpub
        // subKeyData: utf8ToBin('name')
        name: {
            // subType: <dynamic, based on index of the xpub> 
            subKeyData: utf8ToBin('name')
        }
    }
  },
  mainnet: {
    identifier: utf8ToBin('w-net-mainnet'),
    subKey: {
        lastUsedDepositAddressIndex: {
            subType: bigIntToCompactUint(0n),
            subKeyData: utf8ToBin('di') 
        },
        lastUsedChangeAddressIndex: {
            subType: bigIntToCompactUint(1n),
            subKeyData: utf8ToBin('ci')
        }
    }
  },
  chipnet: {
    identifier: utf8ToBin('w-net-chipnet'),
    subKey: {
        lastUsedDepositAddressIndex: {
            subType: bigIntToCompactUint(0n),
            subKeyData: utf8ToBin('di') 
        },
        lastUsedChangeAddressIndex: {
            subType: bigIntToCompactUint(1n),
            subKeyData: utf8ToBin('ci')
        }
    }
  }
})

export class Magic {
  
  serialize() {
    return hexToBin(WALLET_MAGIC)
  }

  deserialize(serialized: Uint8Array) {

  }
}

export class Key {
  declare keyType: Uint8Array
  declare keyData: Uint8Array
  declare keyLen: Uint8Array

  constructor(keyType: Uint8Array, keyData: Uint8Array = new Uint8Array([])){
    this.keyType = keyType // Should be compact uint, future proof this by converting to compact uint
    this.keyData = keyData
    this.keyLen = keyType && keyData && bigIntToCompactUint(BigInt(keyType.length + keyData.length))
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
  
  constructor(value: Uint8Array) {
    this.value = value
    this.valueLen = value && bigIntToCompactUint(BigInt(this.value.length))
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
  declare s?: Uint8Array
  
  constructor(key: Key, value: Value) {
    this.key = key,
    this.value = value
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
    // @ts-expect-error keyType is filled in by deserialize()
    const key = new Key()
    // @ts-expect-error value is filled in by deserialize()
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
  getIdentifier<T>(decoder: (bin: Uint8Array) => T): T
  getIdentifier<T>(decoder?: (bin: Uint8Array) => T) {
    return decoder ? decoder(this.identifier): this.identifier 
  }

  /**
   * @param {Function} decoder Function that knows how to decode the value
   */
  getValue(): Uint8Array | undefined
  getValue<T>(decoder: (bin: Uint8Array) => T): T | undefined
  getValue<T>(decoder?: (bin: Uint8Array) => T) {
    if (!this.value) return 
    return decoder ? decoder(this.value): this.value 
  }
  
  /**
   * @param {Function} decoder Function that knows how to decode the value
   */
  getSubKeyData(): Uint8Array | undefined
  getSubKeyData<T>(decoder: (bin: Uint8Array) => T): T
  getSubKeyData<T>(decoder?: (bin: Uint8Array) => T) {
    return decoder ? decoder(this.subKeyData as Uint8Array): this.subKeyData 
  }

  /**
   * @param {Uint8Array} identifier
   * @param {Object<string, KeyPair|KeyPair[]>} keypairs
   * @returns {ProprietaryField[]|undefined}
   */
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
      if (binToUtf8(identifier) === 'w-name') {
        console.log('identifier', binToUtf8(identifier))
        console.log('proprietaryField', proprietaryField)
      }
      proprietaryFields.push(new ProprietaryField(proprietaryField))
    }

    return proprietaryFields
  }
}

export class XPubField {

    declare xpub: Uint8Array
    declare path: Uint8Array
    declare masterFingerprint: Uint8Array

    constructor({ serializedXpub, derivationPath, masterFingerprint }: { serializedXpub: Uint8Array, derivationPath: Uint8Array, masterFingerprint: Uint8Array }){
        this.xpub = serializedXpub
        this.path = derivationPath
        this.masterFingerprint = masterFingerprint
    }

    /**
     * @returns {Uint8Array}
     */
    getXPub(): Uint8Array
    getXPub<T>(decoder: (bin: Uint8Array) => T): T
    getXPub<T>(decoder?: (bin: Uint8Array) => T){
        return decoder ? decoder(this.xpub) : this.xpub   
    }


    /**
     * @returns {Uint8Array}
     */
    getPath(): Uint8Array
    getPath<T>(decoder: (bin: Uint8Array) => T): T
    getPath<T>(decoder?: (bin: Uint8Array) => T) {
       return decoder ? decoder(this.path): this.path 
    }


    /**
     * @returns {Uint8Array} Uint8Array or the result of decoding with decoder 
     */
    getMasterFingerprint(): Uint8Array
    getMasterFingerprint<T>(decoder: (bin: Uint8Array) => T): T
    getMasterFingerprint<T>(decoder?: (bin: Uint8Array) => T){
       return decoder ? decoder(this.masterFingerprint): this.masterFingerprint
    }

    /**
     * Extract XPubFields from KeyPairs
     * @param {Object<string, KeyPair|KeyPair[]>} keypairs
     * @returns {XPubField[]|undefined}
     */
    static extractXPubFields(keypairs: KeyPairs): XPubField[] | undefined {

        if (!keypairs[WALLET_GLOBAL_XPUB]) return
        
        const xpubFields: XPubField[] = []
        
        const _keypairs = keypairs[WALLET_GLOBAL_XPUB] instanceof KeyPair ? 
          [ keypairs[WALLET_GLOBAL_XPUB] ] : 
          keypairs[WALLET_GLOBAL_XPUB]
    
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


  // Should be removed, testing for psbt0 only
  setM(m: number) {
    const k = new Key(hexToBin(WALLET_GLOBAL_M))
    const v = new Value(bigIntToCompactUint(m as unknown as bigint))
    this.keypairs[WALLET_GLOBAL_M] = new KeyPair(k, v)
  }

  getM() {
    return (this.keypairs[WALLET_GLOBAL_M] as KeyPair | undefined)?.value?.value && 
        Number(compactUintToBigInt((this.keypairs[WALLET_GLOBAL_M] as KeyPair | undefined)?.value?.value!))
  }
  
  /**
   * Optional
   * 
   * @param {string} xpub 
   * @param {string|Uint8Array} masterFingerprint
   * @param {string} derivationPath
   */
  addXPub(xpub: string, masterFingerprint: string | Uint8Array, derivationPath: string) {
    const decodedXpub = decodeHdPublicKey(xpub)
    if (typeof decodedXpub === 'string') throw new Error(decodedXpub)
    const k = new Key(hexToBin(WALLET_GLOBAL_XPUB), encodeHdPublicKeyPayload(decodedXpub))
    let mf = typeof masterFingerprint === 'string' && isHex(masterFingerprint) ? hexToBin(masterFingerprint): masterFingerprint 
    let dp = bip32EncodeDerivationPath(derivationPath)
    const v = new Value(new Uint8Array([...mf as Uint8Array, ...dp]))

    if (!this.keypairs[WALLET_GLOBAL_XPUB]) {
      this.keypairs[WALLET_GLOBAL_XPUB] = []
    }
    (this.keypairs[WALLET_GLOBAL_XPUB] as KeyPair[]).push(new KeyPair(k, v))
    return this
  }

  getXPubs() {
    return XPubField.extractXPubFields(this.keypairs)
  }

  
  /**
   * @param {Uint8Array} identifier Example: utf8ToBin('paytaca')
   * @param {Uint8Array} subtype compact size uint
   * @param {Uint8Array} subkeydata Example: utf8ToBin('origin')
   * @param {Uint8Array} value Example: utf8ToBin('https://paytaca.com')
   */
  addProprietaryField(identifier: Uint8Array, value: Uint8Array, subtype: Uint8Array = new Uint8Array([]), subkeydata: Uint8Array = new Uint8Array([])){
    const k = new Key(
      hexToBin(WALLET_GLOBAL_PROPRIETARY), 
      new Uint8Array([...bigIntToCompactUint(BigInt(identifier.length)), ...identifier, ...subtype, ...subkeydata])
    )

    const v = new Value(value)
    
    if (!this.keypairs[WALLET_GLOBAL_PROPRIETARY]) {
      this.keypairs[WALLET_GLOBAL_PROPRIETARY] = []
    }
    (this.keypairs[WALLET_GLOBAL_PROPRIETARY] as KeyPair[]).push(new KeyPair(k, v))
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
    return proprietaryFields!.find(pf => {
      const _subType = subType instanceof Uint8Array? compactUintToBigInt(subType): BigInt(subType)
      return pf.subType === _subType
    })
  }

  /**
   * @params {number} psbtVersion
   */
  serialize() {
    const sorted: KeyPairs = sortObjectKeys(this.keypairs)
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
      // @ts-expect-error key and value are filled in by deserialize()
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

export class PsbtWallet {
  declare magic: Magic
  declare globalMap: GlobalMap
  declare serialized?: Uint8Array

  constructor() {
    this.magic = new Magic()
    this.globalMap = new GlobalMap()
  }

  serialize() { 
    const magic = this.magic.serialize()
    const globalMap = this.globalMap.serialize()
    const size = new Uint8Array(magic.length +  globalMap.length)
    this.serialized = new Uint8Array(size.length)
    this.serialized.set(magic)
    this.serialized.set(globalMap, magic.length)
    return this.serialized
  }
  
  /**
   * @param {Uint8Array|string} serialized Full PSBT binary or base64 encoded binary including magic bytes
   */
  deserialize(serialized: Uint8Array | string){
    const bin = typeof serialized === 'string' && isBase64(serialized) ? base64ToBin(serialized) : serialized
    if (typeof bin === 'string') throw new Error('Not Psbt')

    const readMagicBytes = readBytes(5)

    const readMagicBytesResult = readMagicBytes({ bin, index: 0 })
    if (typeof readMagicBytesResult === 'string') throw new Error(readMagicBytesResult)

    if (!binsAreEqual(readMagicBytesResult.result, hexToBin(WALLET_MAGIC))) throw new Error('Not Psbt')
    this.globalMap = new GlobalMap()
    let nextReadPosition = this.globalMap.deserialize(readMagicBytesResult.position)
    return nextReadPosition
  }

  /**
   * Encodes decoded data to this PSBT instance
   * @param {Object} decoded The decodeResult from decode(). The decoded wallet
   */
  encode(decoded: PsbtWalletEncodeInput) {
    this.globalMap = new GlobalMap()   
    this.globalMap.setM(decoded.m)
    console.log('decoded', decoded)
    
    this.globalMap.addProprietaryField(
      ProprietaryFields.walletName.identifier, 
      utf8ToBin(decoded.name || '')
  )
    // return
    if (decoded.signers) {
        for (const i in decoded.signers) {
            const s = decoded.signers[Number(i)]!
            this.globalMap.addXPub(s.xpub, s.masterFingerprint, s.path || `m/44'/145'/0'`)
            this.globalMap.addProprietaryField(
                ProprietaryFields.signers.identifier, 
                utf8ToBin(s.name || ''), 
                bigIntToCompactUint(i as unknown as bigint), 
                ProprietaryFields.signers.subKey.name.subKeyData
            )
        }
    }
    
    if(decoded.networks?.mainnet?.lastUsedDepositAddressIndex !== undefined) {
        this.globalMap.addProprietaryField(
            ProprietaryFields.mainnet.identifier, 
            bigIntToCompactUint(decoded.networks.mainnet.lastUsedDepositAddressIndex as unknown as bigint),
            ProprietaryFields.mainnet.subKey.lastUsedDepositAddressIndex.subType, 
            ProprietaryFields.mainnet.subKey.lastUsedDepositAddressIndex.subKeyData
        )
    }

    if (decoded.networks?.mainnet?.lastUsedChangeAddressIndex !== undefined) {
        this.globalMap.addProprietaryField(
            ProprietaryFields.mainnet.identifier, 
            bigIntToCompactUint(decoded.networks.mainnet.lastUsedChangeAddressIndex as unknown as bigint),
            ProprietaryFields.mainnet.subKey.lastUsedChangeAddressIndex.subType, 
            ProprietaryFields.mainnet.subKey.lastUsedChangeAddressIndex.subKeyData
        )
    }
    
    if(decoded.networks?.chipnet?.lastUsedDepositAddressIndex !== undefined) {
        this.globalMap.addProprietaryField(
            ProprietaryFields.chipnet.identifier, 
            bigIntToCompactUint(decoded.networks.chipnet.lastUsedDepositAddressIndex as unknown as bigint),
            ProprietaryFields.chipnet.subKey.lastUsedDepositAddressIndex.subType, 
            ProprietaryFields.chipnet.subKey.lastUsedDepositAddressIndex.subKeyData
        )
    }
        
    if(decoded.networks?.chipnet?.lastUsedChangeAddressIndex !== undefined) {
        this.globalMap.addProprietaryField(
            ProprietaryFields.chipnet.identifier, 
            bigIntToCompactUint(decoded.networks.chipnet.lastUsedChangeAddressIndex as unknown as bigint),
            ProprietaryFields.chipnet.subKey.lastUsedChangeAddressIndex.subType, 
            ProprietaryFields.chipnet.subKey.lastUsedChangeAddressIndex.subKeyData
        )

    }
    return this
  }

  /**
   * @param {string} base64 Encoded PSBT
   * @param {Object} decodeResult Mutable object, recipient of decoded values
   */
  decode (base64: string, decodeResult: PsbtWalletDecodeResult) {

    this.deserialize(base64ToBin(base64))

    decodeResult.m = this.globalMap.getM()
    // console.log('DECODED', decodeResult.m)
    // return
    decodeResult.signers = []
    const walletName = this.globalMap.getProprietaryFields(ProprietaryFields.walletName.identifier)
    decodeResult.name = walletName![0]?.getValue(binToUtf8)
    const xPubFields = this.globalMap.getXPubs()
    const signersProprietaryFields = this.globalMap.getProprietaryFields(ProprietaryFields.signers.identifier)
    for (const i in xPubFields) {
        const xpub = encodeHdPublicKey(xPubFields[Number(i)]!.getXPub(decodeHdPublicKeyPayload)).hdPublicKey
        const masterFingerprint = xPubFields[Number(i)]!.getMasterFingerprint(binToHex)
        const path = xPubFields[Number(i)]!.getPath(bip32DecodeDerivationPath)
        const name = signersProprietaryFields![Number(i)]?.getValue(binToUtf8)
        decodeResult.signers.push({
            xpub,
            masterFingerprint,
            path,
            name
        })
    }
    
    const networks: PsbtWalletNetworks = {}
    this.globalMap.getProprietaryFields(ProprietaryFields.mainnet.identifier)?.forEach(pf => {
        if (!networks.mainnet) {
            networks.mainnet = {}
        }
        if(pf.getSubKeyData(binToUtf8) === 'di') {
            let lastUsedDepositAddressIndex = pf.getValue() && pf.getValue(compactUintToBigInt)
            if (lastUsedDepositAddressIndex !== undefined) {
                networks.mainnet.lastUsedDepositAddressIndex = Number(lastUsedDepositAddressIndex)
            }
        }
        if(pf.getSubKeyData(binToUtf8) === 'ci') {
            let lastUsedChangeAddressIndex = pf.getValue() && pf.getValue(compactUintToBigInt)
            if (lastUsedChangeAddressIndex !== undefined) {
                networks.mainnet.lastUsedChangeAddressIndex = Number(lastUsedChangeAddressIndex)
            }
        }
    })
    
    this.globalMap.getProprietaryFields(ProprietaryFields.chipnet.identifier)?.forEach(pf => {
        if (!networks.chipnet) {
            networks.chipnet = {}
        }
        if(pf.getSubKeyData(binToUtf8) === 'cdi') {
            let lastUsedDepositAddressIndex = pf.getValue() && pf.getValue(compactUintToBigInt)
            if (lastUsedDepositAddressIndex !== undefined) {
                // @ts-expect-error chipnet indices are written to networks.mainnet, which may be undefined
                networks.mainnet.lastUsedDepositAddressIndex = Number(lastUsedDepositAddressIndex)
            }
        }
        if(pf.getSubKeyData(binToUtf8) === 'cci') {
            let lastUsedChangeAddressIndex = pf.getValue() && pf.getValue(compactUintToBigInt)
            if (lastUsedChangeAddressIndex !== undefined) {
                // @ts-expect-error chipnet indices are written to networks.mainnet, which may be undefined
                networks.mainnet.lastUsedChangeAddressIndex = Number(lastUsedChangeAddressIndex)
            }
        }
    })

    if (Object.keys(networks)) {
        decodeResult.networks = networks
    } 

    return this
  }

  toString() {
    return binToBase64(this.serialize())
  }
}

