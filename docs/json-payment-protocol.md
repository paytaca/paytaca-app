# JSON Payment Protocol (JPP)

This document describes the Bitcoin Cash JSON Payment Protocol flow implemented
in `src/wallet/payment-uri.js` and `src/components/JppPaymentPanel.vue`.

## Entry points

A BIP21 payment URI can carry a JPP payment link. `parsePaymentUri()` marks the
URI as a JPP invoice when `JSONPaymentProtocol.getPaymentLink()` returns a URL.
The send page then fetches the invoice through `JSONPaymentProtocol.fetch()`
and renders `JppPaymentPanel`.

Only `https:` payment links are accepted:

- `getPaymentLink()` returns `null` for a non-HTTPS redirect target.
- `fetch()` rejects a non-HTTPS link before making a request.
- The constructor rejects a server-provided `paymentUrl` that is not HTTPS.

JPP is restricted to mainnet invoices. A non-empty `network` other than
`main` or `mainnet` is rejected before any change-address reservation or UTXO
lookup.

## Fee rate

The invoice's `requiredFeePerByte` is parsed as a finite, positive number.

- Missing, zero, negative, non-numeric, or non-finite values use
  `JPP_DEFAULT_FEE_PER_BYTE` (`1.1 sat/B`).
- A rate above `JPP_MAX_FEE_PER_BYTE` (`5 sat/B`) is rejected before any UTXO
  lookup or change-address reservation.
- Inputs are sized conservatively at 149 bytes each: 41 bytes of unsigned
  input plus 108 bytes for the largest ECDSA P2PKH unlocking bytecode.
- After balancing, the actual fee (`inputSats - outputSats`) is checked against
  the expected fee. The transaction is rejected if it underpays or overpays
  beyond the change/dust and size-rounding tolerance.

## Prepare, confirm, sign

`JppPaymentPanel` prepares the transaction when the panel opens so it can show
an exact fee instead of an estimate.

Preparation:

1. Validates the fee rate.
2. Reserves a fresh mainnet change address through
   `getChangeAddress('bch', { isChipnet: false })`.
3. Selects wallet UTXOs and builds an unsigned transaction.
4. Stores the prepared builder, selected UTXOs, fee rate, and actual network
   fee on the `JSONPaymentProtocol` instance.
5. Does **not** derive private keys or create signing templates.

Reserving the change address on panel open is intentional. It advances the
shared address cursor and subscribes the address to Watchtower even if the user
never confirms the invoice. The panel validates the fee rate and network before
reserving it, but if preparation fails after reservation, the cursor is not
rolled back and the address remains subscribed.

After preparation succeeds, the panel shows **Confirm**. Tapping it reveals the
swipe control. Swiping opens the PIN/security check. After that:

1. `verifyPayment()` sends the unsigned transaction to the server when the
   protocol supports verification.
2. `signPreparedTx()` derives P2PKH signing templates, builds the signed
   transaction, and removes the templates immediately afterwards.
3. `pay()` submits the signed transaction to the payment server.

Private keys are therefore only materialized after the payment is authorized
and verified. The payment object retains a wallet reference on `jpp.wallet`, but
it is no longer exposed globally as `window.jpp`. After a successful payment,
or when the panel unmounts, `clearSigningState()` releases the wallet, prepared
builder/UTXO plan, and signed transaction hex.

## CashTokens and NFTs

JPP outputs may carry a fungible amount together with an NFT. The preparation
flow handles that as follows:

- `tokenAmounts` includes fungible amounts on NFT outputs, so the invoice total
  and recipient card show `NFT + amount` when applicable.
- The NFT input is selected by category, capability, and commitment. Its
  fungible amount is counted in the category balance.
- Token balancing and change are computed for every token category, including
  categories that only appear on NFT outputs.
- Surplus fungible tokens from an NFT UTXO are returned to a token change
  output (`1000 sat` output). Categories with a deficit select additional
  fungible-only UTXOs.
- Fungible selection requests NFT-free UTXOs and skips any UTXO with a
  capability as a second guard.
- BCH fee funding never spends token-bearing UTXOs, so tokens and NFTs cannot
  be accidentally burned.
- Missing token amounts are normalized to `0`; empty NFT commitments are
  normalized to an empty string.

## Change and fee outputs

The BCH change output is paid to the fresh change address. The balancing loop
adjusts its value for the fee and drops it if it would be dust. Token change
outputs are separate `1000 sat` outputs sent to the token-aware form of the
change address.

If UTXOs are spent while the panel is open, the prepared transaction can become
stale. Verification or broadcast may then fail; the user should retry or reopen
the invoice.

## Relevant files

- `src/wallet/payment-uri.js` — invoice parsing, fee policy, UTXO selection,
  token change, unsigned verification, signing.
- `src/components/JppPaymentPanel.vue` — panel state, preparation, fee display,
  Confirm/swipe flow.
- `src/wallet/stablehedge/transaction-utils.js` — `TransactionBalancer`,
  including unsigned transaction encoding.
- `src/utils/send-page-utils.js` — fresh change-address selection and cursor
  advancement.
- `test/jpp-payment.spec.mjs` — fee, HTTPS, NFT/FT, and UTXO-selection tests.
