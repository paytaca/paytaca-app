import { bigIntToCompactUint } from '@cashlab/common/libauth.js'
import { SignatureTemplate, utils } from "cashscript"
import { cashScriptOutputToLibauthOutput, createSighashPreimage, getOutputSize, publicKeyToP2PKHLockingBytecode } from "cashscript/dist/utils";
import { binToHex, cashAddressToLockingBytecode, encodeTransactionBCH, hexToBin } from "bitauth-libauth-v3";
import type { Output as LibauthOutput, TransactionBCH } from "bitauth-libauth-v3";
import type { Output as CashscriptOutput, TokenDetails, Utxo as CashscriptUtxo } from "cashscript";
import { P2PKH_INPUT_SIZE } from "src/utils/cashscript-utils";

export type TemplateUtxo = CashscriptUtxo & { template?: SignatureTemplate }

interface UnlockP2PKHOptions {
  template: SignatureTemplate
  inputIndex: number
  transaction: TransactionBCH
  sourceOutputs: LibauthOutput[]
}

export interface P2PKHUnlockResult {
  signature: Uint8Array
  pubkey: Uint8Array
  hashtype: number
  inputScript: Uint8Array
}

/**
 * @param {Object} opts
 * @param {SignatureTemplate} opts.template
 * @param {Number} opts.inputIndex
 * @param {import("bitauth-libauth-v3").TransactionBCH} opts.transaction
 * @param {import("bitauth-libauth-v3").Output[]} opts.sourceOutputs
 * @param {Boolean} [opts.includeSignature]
 */
export function unlockP2PKH(opts: UnlockP2PKHOptions & { includeSignature: true }): P2PKHUnlockResult
export function unlockP2PKH(opts: UnlockP2PKHOptions & { includeSignature?: false | undefined }): Uint8Array
export function unlockP2PKH(opts: UnlockP2PKHOptions & { includeSignature?: boolean | undefined }): P2PKHUnlockResult | Uint8Array
export function unlockP2PKH(opts: UnlockP2PKHOptions & { includeSignature?: boolean | undefined }): P2PKHUnlockResult | Uint8Array {
  const template = opts?.template;
  const transaction = opts?.transaction
  const sourceOutputs = opts?.sourceOutputs
  const inputIndex = opts?.inputIndex

  const pubkey = template.getPublicKey();
  const prevOutScript = publicKeyToP2PKHLockingBytecode(pubkey);
  const hashtype = template.getHashType();
  const preimage = createSighashPreimage(transaction, sourceOutputs, inputIndex, prevOutScript, hashtype);
  const sighash = utils.hash256(preimage);
  const signature = template.generateSignature(sighash);
  
  const inputScript = utils.scriptToBytecode([signature, pubkey]);
  if (opts?.includeSignature) {
    return { signature, pubkey, hashtype, inputScript }
  }
  return inputScript
}

/**
 * @param {Object} opts
 * @param {Number} opts.hashType
 * @param {Uint8Array} opts.pubkey
 * @param {Uint8Array} opts.signature
 */
export function mockSignatureTemplate(opts: { hashType: number, pubkey: Uint8Array, signature: Uint8Array }) {
  // @ts-expect-error placeholder signer, as on master: getPublicKey and generateSignature are replaced below
  const template = new SignatureTemplate({}, opts?.hashType)
  template.getPublicKey = () => opts?.pubkey
  template.generateSignature = () => opts?.signature
  return template
}

/**
 * @param {String} contractAddress
 * @param {Object} tx 
 * @param {Number} [tx.version]
 * @param {Number} tx.locktime
 * @param {import("cashscript").Utxo[]} tx.inputs
 * @param {import("cashscript").Recipient[]} tx.outputs
 */
export function cashscriptTxToLibauth(
  contractAddress: string,
  tx: { version?: number, locktime: number, inputs: TemplateUtxo[], outputs: CashscriptOutput[] },
) {
  const transaction: TransactionBCH = {
    version: tx?.version || 2,
    locktime: tx?.locktime,
    inputs: tx?.inputs?.map(input => {
      return {  
        outpointIndex: input?.vout,
        outpointTransactionHash: hexToBin(input?.txid),
        sequenceNumber: 0xfffffffe,
        unlockingBytecode: new Uint8Array(),
      }
    }),
    outputs: tx?.outputs?.map(cashScriptOutputToLibauthOutput),
  }

  let contractBytecode: Uint8Array | undefined
  const sourceOutputs: LibauthOutput[] = tx?.inputs?.map(input => {
    const pubkey = input?.template?.getPublicKey?.();
    const sourceBytecode = pubkey ? publicKeyToP2PKHLockingBytecode(pubkey) : null;

    // lazy loading contractAddress' bytecode
    if (!sourceBytecode && !contractBytecode) {
      const decodedContractAddress = cashAddressToLockingBytecode(contractAddress)
      if (typeof decodedContractAddress === 'string') throw new Error(decodedContractAddress)
      contractBytecode = decodedContractAddress.bytecode
    }

    const sourceOutput = {
      to: sourceBytecode || contractBytecode,
      amount: BigInt(input?.satoshis),
      token: input?.token,
    } as CashscriptOutput

    return cashScriptOutputToLibauthOutput(sourceOutput);
  })

  return { transaction, sourceOutputs }
}

export class TransactionBalancer<U extends TemplateUtxo = TemplateUtxo> {
  declare inputs: U[]
  declare outputs: CashscriptOutput[]
  declare inputSizeCalculator: ((utxo: U) => number | undefined) | undefined
  declare feePerByte: number
  declare locktime: number

  /**
   * @callback InputSizeCalculator
   * @param {import("cashscript").UnlockableUtxo} utxo
   * @returns {Number | undefined}
   * 
   * @param {Object} opts
   * @param {InputSizeCalculator} opts.inputSizeCalculator
   */
  constructor(opts?: { inputSizeCalculator?: (utxo: U) => number | undefined }) {
    /** @type {import("cashscript").Utxo[]} */
    this.inputs = []

    /** @type {import("cashscript").Output[]} */
    this.outputs = []

    this.inputSizeCalculator = opts?.inputSizeCalculator

    this.feePerByte = 1
    this.locktime = NaN
  }

  get inputSats() {
    return this.inputs
      .map(input => input.satoshis)
      .reduce((subtotal, sats) => subtotal + sats, 0n)
  }

  get outputSats() {
    return this.outputs
      .map(output => output.amount)
      .reduce((subtotal, sats) => subtotal + sats, 0n)
  }

  get txSize() {
    const inputsSize = this.inputs
      .map(input => this.inputSizeCalculator?.(input) || P2PKH_INPUT_SIZE)
      .map(BigInt)
      .reduce((subtotal, size) => subtotal + size, 0n)

    const outputsSize = this.outputs
      .map(getOutputSize).map(BigInt)
      .reduce((subtotal, size) => subtotal + size, 0n)

    const counts = bigIntToCompactUint(BigInt(this.inputs.length)).length + bigIntToCompactUint(BigInt(this.outputs.length)).length
    return 8n + BigInt(counts) + inputsSize + outputsSize
  }

  get txFee() {
    // Use integer arithmetic to avoid floating-point precision issues
    // Convert feePerByte to fixed-point: multiply by 1000000, divide result by 1000000
    // Higher precision to handle multiple inputs better
    const feePerByteScaled = Math.round(this.feePerByte * 1000000)
    const feeScaled = this.txSize * BigInt(feePerByteScaled)
    // Always round up (ceiling) to ensure we never underpay
    // This matches what JPP servers expect
    const fee = (feeScaled + 999999n) / 1000000n
    return fee
  }

  get excessSats() {
    return this.inputSats - this.outputSats - this.txFee
  }

  inputTokens(category='') {
    return this.inputs.filter((input): input is U & { token: TokenDetails } => input?.token?.category === category)
      .map(input => input.token.amount)
      .reduce((subtotal, amount) => subtotal + amount, 0n)
  }

  outputTokens(category='') {
    return this.outputs.filter((output): output is CashscriptOutput & { token: TokenDetails } => output?.token?.category === category)
      .map(output => output.token.amount)
      .reduce((subtotal, amount) => subtotal + amount, 0n)
  }

  tokenChange(category='') {
    return this.inputTokens(category) - this.outputTokens(category)
  }

  build() {
    const { transaction, sourceOutputs } = cashscriptTxToLibauth('', {
      locktime: this.locktime,
      inputs: this.inputs,
      outputs: this.outputs,
    })

    transaction.inputs.forEach((input, index) => {
      const unlockingBytecode = unlockP2PKH({
        template: this.inputs[index]!.template!,
        transaction: transaction,
        sourceOutputs: sourceOutputs,
        inputIndex: index,
      })
      input.unlockingBytecode = unlockingBytecode;
    })

    return binToHex(encodeTransactionBCH(transaction))
  }

  buildUnsigned() {
    const transaction = {
      version: 2,
      locktime: this.locktime,
      inputs: this.inputs.map(input => ({
        outpointIndex: input.vout,
        outpointTransactionHash: hexToBin(input.txid),
        sequenceNumber: 0xfffffffe,
        unlockingBytecode: new Uint8Array(),
      })),
      outputs: this.outputs.map(cashScriptOutputToLibauthOutput),
    }

    return binToHex(encodeTransactionBCH(transaction))
  }
}
