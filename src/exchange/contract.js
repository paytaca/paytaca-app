import EscrowArtifact from 'src/cashscripts/escrow.json'
import { ElectrumNetworkProvider, Contract, SignatureTemplate } from 'cashscript'
import { utxoComparator } from 'cashscript/dist/utils'
import { createContractTransaction } from 'src/utils/cashscript-utils'
import { toNetworkAddress } from 'src/utils/crypto'
import { Store } from 'src/store'
import { hash160 } from 'bitauth-libauth-v3'
import { sha256 } from 'js-sha256'
import { backend } from 'src/exchange/backend'

import Watchtower from 'src/lib/watchtower'
const isChipnet = Store.getters['global/isChipnet']
const watchtower = new Watchtower(isChipnet)

/**
 * Represents a Ramp contract.
 */
export class RampContract {
  /**
   * Creates a new RampContract instance.
   * @param {Object} publicKeys - The public keys of the parties involved in the contract.
   * @param {Object} fees - The fees associated with the contract.
   * @param {Object} addresses - The addresses of the parties involved in the contract.
   * @param {boolean} [isChipnet=true] - A boolean indicating whether the contract is on the Chipnet network or not. Defaults to true.
   */
  constructor (publicKeys, fees, addresses, timestamp, isChipnet = true) {
    this.timestamp = timestamp
    this.publicKeys = publicKeys
    this.addresses = addresses
    this.fees = fees
    this.network = 'chipnet'
    if (!isChipnet) this.network = 'mainnet'
    this._getBalancePromise = null
    this._getBalanceKey = null
    this.initialize()
  }

  /**
   * Initializes the contract by compiling its source code,
   * generating the contract parameters, and creating a new Contract instance.
   */
  initialize () {
    let provider = new ElectrumNetworkProvider()
    if (this.network === 'chipnet') provider = new ElectrumNetworkProvider(this.network)

    const arbiterPkh = this.getPubKeyHash(this.publicKeys.arbiter)
    const buyerPkh = this.getPubKeyHash(this.publicKeys.buyer)
    const sellerPkh = this.getPubKeyHash(this.publicKeys.seller)
    const servicerPkh = this.getPubKeyHash(this.publicKeys.servicer)

    this.hash = this.sha256Hash(
      this.publicKeys.arbiter,
      this.publicKeys.buyer,
      this.publicKeys.seller,
      this.publicKeys.servicer,
      this.timestamp
    )

    const contractParams = [
      arbiterPkh,
      buyerPkh,
      sellerPkh,
      servicerPkh,
      BigInt(parseInt(this.fees.serviceFee)),
      BigInt(parseInt(this.fees.arbitrationFee)),
      this.hash
    ]
    this.contract = new Contract(EscrowArtifact, contractParams, { provider })
  }

  /**
   * Returns all UTXOs that can be spent by the contract.
   * Both confirmed and unconfirmed UTXOs are included.
   */
  async getUtxos () {
    const address = this.getAddress()
    const result = await watchtower.BCH.getBchUtxos(address)
    return result.utxos
  }

  /**
   * Retrieves the address of the contract.
   * @returns {String} The address of the contract.
   */
  getAddress () {
    return this.contract.address
  }

  /**
   * Retrieves the balance of the contract.
   * @returns {Promise<number>} A promise that resolves with the balance of the contract in Bitcoin Cash (BCH).
   */
  async getBalance (address = '', retry = false) {
    if (!address) address = this.contract?.address
    // Trim whitespace from address to prevent API errors
    address = address?.trim()
    
    // Validate address before making API call
    if (!address) {
      console.error('Contract address is empty or undefined')
      return 0
    }

    // Deduplicate concurrent getBalance calls for the same address
    const cacheKey = JSON.stringify([address, retry])
    if (this._getBalancePromise && this._getBalanceKey === cacheKey) {
      return this._getBalancePromise
    }
    this._getBalanceKey = cacheKey
    this._getBalancePromise = this._fetchBalance(address, retry)
    try {
      const result = await this._getBalancePromise
      return result
    } finally {
      if (this._getBalanceKey === cacheKey) {
        this._getBalancePromise = null
        this._getBalanceKey = null
      }
    }
  }

  async _fetchBalance (address, retry) {
    const response = await backend.get(`/utxo/bch/${address}/`, {
      authorize: false,
      cache: false,
      params: retry ? { _fresh: Date.now() } : undefined,
      timeout: 10000
    })
    const errorMessage = 'The contract balance could not be read from Watchtower.'
    if (response.status !== 200 || response.cached === true || response.data?.valid !== true ||
        !Array.isArray(response.data?.utxos)) {
      throw new Error(errorMessage)
    }
    let total = 0n
    for (const utxo of response.data.utxos) {
      const value = utxo?.value
      if ((typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) &&
          (typeof value !== 'string' || !/^\d+$/.test(value))) {
        throw new Error(errorMessage)
      }
      total += BigInt(value)
    }
    if (total > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error(errorMessage)
    return Number(total) / 100000000
  }

  /**
   * Generates a hash of the given public key using the hash160 algorithm.
   * @param {string} pubKey - The public key to be hashed, in hexadecimal format.
   * @returns {Uint8Array} The generated hash.
   */
  getPubKeyHash (pubKey) {
    return hash160(Buffer.from(pubKey, 'hex'))
  }

  /**
   * Generates a SHA-256 hash of the contents of the contract file and a timestamp.
   * @param {number} timestamp - The timestamp to be included in the hash.
   * @returns {Promise<string>} A promise that resolves with the generated hash as a string.
   */
  sha256Hash (arbiterPk, buyerPk, sellerPk, servicerPk, timestamp) {
    const message = arbiterPk + buyerPk + sellerPk + servicerPk + timestamp
    return sha256(message)
  }

  /**
   * Releases the funds to the buyer.
   * The contract will fail:
   *    - if the caller is not seller or the arbiter.
   *    - if the amount sent is incorrect.
   *    - if output[0] is not the buyer.
   *    - if output[1] is not the servicer.
   *    - if the output[2] is not the arbiter.
   * @param {string} callerWIF - The WIF of caller (arbiter/seller).
   * @param {string} callerPubkey - The public key of caller (arbiter/seller).
   * @param {number} amount - The transaction amount in BCH.
   * @returns {result} An object representing the result of the operation.
   */
  async release (callerWIF, callerPubkey, amount) {
    let result = {}
    let txInfo

    try {
      const callerSig = new SignatureTemplate(callerWIF)

      /**
       * output[0]: {to: `buyer address`, amount: `trade amount`}
       * output[1]: {to: `servicer address`, amount: `service fee`}
       * output[2]: {to: `arbiter address`, amount: `arbitration fee`}
       * */
      const outputs = [
        { to: this.addresses.buyer, amount: BigInt(amount) },
        { to: this.addresses.servicer, amount: BigInt(parseInt(this.fees.serviceFee)) },
        { to: this.addresses.arbiter, amount: BigInt(parseInt(this.fees.arbitrationFee)) }
      ]

      const txHex = await this.buildTransaction(
        this.contract.unlock.release(callerPubkey, callerSig, this.hash),
        outputs
      )

      txInfo = await this.broadcastTransaction(txHex)

      result = {
        success: true,
        txInfo
      }
    } catch (err) {
      console.error(err)
      result = {
        success: false,
        reason: String(err),
        txInfo
      }
    }
    return result
  }

  /**
   * Refund the funds back to the seller.
   * The contract will fail:
   *    - if caller is not the arbiter.
   *    - if the amount sent is incorrect.
   *    - if output[0] is not the seller.
   *    - if output[1] is not the servicer.
   *    - if output[2] is not the arbiter.
   * @param {string} callerWIF - The WIF of the arbiter.
   * @param {number} amount - The transaction amount in BCH.
   * @returns {result} An object representing the result of the operation.
   */
  async refund (callerWIF, amount) {
    let result = {}
    let txInfo

    try {
      const arbiterSig = new SignatureTemplate(callerWIF)
      /**
       * output[0]: {to: `seller address`, amount: `trade amount`}
       * output[1]: {to: `servicer address`, amount: `service fee`}
       * output[2]: {to: `arbiter address`, amount: `arbitration fee`}
       * */
      const outputs = [
        { to: this.addresses.seller, amount: BigInt(amount) },
        { to: this.addresses.servicer, amount: BigInt(parseInt(this.fees.serviceFee)) },
        { to: this.addresses.arbiter, amount: BigInt(parseInt(this.fees.arbitrationFee)) }
      ]

      const txHex = await this.buildTransaction(
        this.contract.unlock.refund(this.publicKeys.arbiter, arbiterSig, this.hash),
        outputs
      )
      
      txInfo = await this.broadcastTransaction(txHex)

      result = {
        success: true,
        txInfo: txInfo
      }
    } catch (err) {
      result = {
        success: false,
        reason: String(err),
        txInfo: txInfo
      }
    }
    return result
  }

  /**
   * Builds the transaction spending the contract's largest BCH UTXOs until they cover
   * the outputs and the contract fee, with any change above dust back to the contract.
   * @param {import('cashscript').ContractUnlocker} unlocker - The contract function to unlock the UTXOs with.
   * @param {import('cashscript').Output[]} outputs - The outputs of the transaction.
   * @returns {Promise<string>} The transaction hex.
   */
  async buildTransaction (unlocker, outputs) {
    outputs = outputs.map(output => ({ ...output, to: toNetworkAddress(output.to, this.network === 'chipnet') }))
    const fee = BigInt(parseInt(this.fees.contractFee))
    const amount = outputs.reduce((total, output) => total + output.amount, 0n)
    const utxos = (await this.contract.getUtxos())
      .filter(utxo => !utxo.token)
      .sort(utxoComparator)
      .reverse()

    const inputs = []
    let satsAvailable = 0n
    for (const utxo of utxos) {
      if (satsAvailable > amount + fee) break
      inputs.push(utxo)
      satsAvailable += utxo.satoshis
    }

    // The ramp escrow covenants require exactly one contract input and three
    // outputs, so a multi-input transaction would be consensus-invalid.
    if (inputs.length > 1) {
      throw new Error('Ramp contract UTXOs cannot fund the transaction in a single input')
    }

    const locktime = await this.contract.provider.getBlockHeight()
    return createContractTransaction({
      contract: this.contract, unlocker, inputs, outputs, locktime, hardcodedFee: fee
    }).build()
  }

  async broadcastTransaction (txHex, priceId) {
    try {
      const broadcastData = { transaction: txHex }
      if (priceId) {
        broadcastData.price_id = priceId
      }
      const response = await watchtower.BCH._api.post('broadcast/', broadcastData)
      return response.data
    } catch (error) {
      console.error(error.response || error)
      return error.response.data
    }
  }
}

export default RampContract
