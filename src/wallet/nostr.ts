/**
 * Nostr crypto utilities for Paytaca Chat.
 * Derives Nostr identity from BCH wallet mnemonic (NIP-06)
 * and provides NIP-17 gift-wrap/unwrap primitives.
 */

import { mnemonicToSeedSync } from 'bip39'
import {
  binToHex,
  deriveHdPath,
  deriveHdPrivateNodeFromSeed,
} from 'bitauth-libauth-v3'
import {
  getPublicKey,
  getEventHash,
  finalizeEvent,
  generateSecretKey,
  type NostrEvent,
  type UnsignedEvent,
} from 'nostr-tools'
import { nip44 } from 'nostr-tools'
import { nip59 } from 'nostr-tools'
import { nsecEncode, npubEncode } from 'nostr-tools/nip19'
import { sha256 } from 'js-sha256'
import { ROOM_PUSH_TOKEN_TAG, wrapManyEventsForRoom } from './nostr-room-wrap'

const NOSTR_DERIVATION_PATH = "m/44'/1237'/0'/0/0"

type Rumor = UnsignedEvent & { id: string }

interface CreateUnsignedKind14Options {
  content: string
  senderPubKey: string
  members: string[]
  subject?: string | null
  replyTo?: string
  editOf?: string
}

interface CreateReactionGiftWrapsOptions {
  messageId: string
  senderPubKey: string
  recipientPubKeys: string[]
  emoji: string
  reactorPubKey: string
  reactorPrivKey: string
  relayHint?: string
  roomPushToken?: string
}

interface CreateReadReceiptGiftWrapOptions {
  messageIds?: string[]
  messageId?: string
  senderPubKey: string
  receiverPubKey: string
  receiverPrivKey: string
  relayHint?: string
}

interface CreateKind5DeletionGiftWrapsOptions {
  messageId: string
  senderPubKey: string
  members: string[]
  senderPrivKey: string
  roomPushToken?: string
}

function hexToBytes(hex: string) {
  const bytes = new Uint8Array(hex.length / 2)
  for (let i = 0; i < hex.length; i += 2) {
    bytes[i / 2] = parseInt(hex.substring(i, i + 2), 16)
  }
  return bytes
}

/**
 * Derive the Nostr nsec/npub from a BIP39 mnemonic using NIP-06 path.
 * @param {string} mnemonic - 12-word BIP39 seed phrase
 * @returns {{ privKeyHex: string, pubKeyHex: string, nsec: string, npub: string }}
 */
export function deriveNostrKeys(mnemonic: string) {
  const seed = new Uint8Array(mnemonicToSeedSync(mnemonic))
  const masterNode = deriveHdPrivateNodeFromSeed(seed)
  const nostrNode = deriveHdPath(masterNode, NOSTR_DERIVATION_PATH)
  if (typeof nostrNode === 'string') throw new Error(nostrNode)

  const privKeyBytes = nostrNode.privateKey
  const privKeyHex = binToHex(privKeyBytes)
  const pubKeyHex = getPublicKey(privKeyBytes)
  const nsec = nsecEncode(privKeyBytes)
  const npub = npubEncode(pubKeyHex)

  return { privKeyHex, pubKeyHex, nsec, npub }
}

/**
 * Create an unsigned kind:14 chat message (rumor).
 * @param {Object} opts
 * @param {string} opts.content - Plain text message
 * @param {string} opts.senderPubKey - Hex pubkey of sender
 * @param {string[]} opts.members - All room member pubkeys (including sender)
 * @param {string} [opts.subject] - Optional conversation subject. Pass an empty string to clear an existing subject.
 * @param {string} [opts.replyTo] - Optional kind:14 id being replied to
 * @param {string} [opts.editOf] - Optional kind:14 id being edited
 * @returns {Rumor}
 */
export function createUnsignedKind14({ content, senderPubKey, members, subject, replyTo, editOf }: CreateUnsignedKind14Options) {
  const tags: string[][] = []
  for (const member of members) {
    if (member !== senderPubKey) {
      tags.push(['p', member])
    }
  }
  if (subject !== undefined && subject !== null) tags.push(['subject', subject])
  if (replyTo) tags.push(['e', replyTo])
  if (editOf) tags.push(['edit', editOf])

  const event: UnsignedEvent & { id?: string } = {
    kind: 14,
    pubkey: senderPubKey,
    created_at: Math.floor(Date.now() / 1000),
    content,
    tags,
  }
  event.id = getEventHash(event)
  return event as Rumor
}

/**
 * Create a self-signed gift-wrap (kind 1059) that can be queried via authors: [senderPubKey].
 * wrapManyEvents signs all wraps with random one-time keys, making them impossible
 * to find on re-fetch. This archive wrap is signed with our real key so it survives relay queries.
 */
function createSelfSignedArchiveWrap(unsignedEvent: Rumor, senderPrivKeyBytes: Uint8Array, senderPubKey: string, roomPushToken?: string) {
  const seal = nip59.createSeal(unsignedEvent, senderPrivKeyBytes, senderPubKey)
  const conversationKey = nip44.getConversationKey(senderPrivKeyBytes, senderPubKey)
  const content = nip44.encrypt(JSON.stringify(seal), conversationKey)
  const tags = [['p', senderPubKey], ['self']]
  if (roomPushToken) tags.push([ROOM_PUSH_TOKEN_TAG, roomPushToken])
  return finalizeEvent({
    kind: 1059,
    content,
    created_at: Math.floor(Date.now() / 1000),
    tags,
  }, senderPrivKeyBytes)
}

/**
 * Create NIP-17 gift-wraps for every room member.
 * @param {Rumor} unsignedKind14
 * @param {string} senderPrivKey - Hex private key of sender
 * @param {string[]} receiverPubKeys - All member pubkeys to send to
 * @param {string} [senderPubKey] - Sender's own pubkey (for self-tagging; omit to skip)
 * @param {string} [roomPushToken] - Opaque token for mute filtering on the relay
 * @returns {Promise<import('nostr-tools').NostrEvent[]>}
 */
export async function createNip17GiftWraps(unsignedKind14: Rumor, senderPrivKey: string, receiverPubKeys: string[], senderPubKey?: string, roomPushToken?: string) {
  const senderPrivKeyBytes = hexToBytes(senderPrivKey)
  const giftWraps = wrapManyEventsForRoom(
    unsignedKind14, senderPrivKey, receiverPubKeys, roomPushToken,
  )
  if (senderPubKey) {
    giftWraps.push(createSelfSignedArchiveWrap(
      unsignedKind14, senderPrivKeyBytes, senderPubKey, roomPushToken,
    ))
  }
  return giftWraps
}

/**
 * Unwrap a kind:1059 gift-wrap back to the unsigned kind:14 rumor.
 * Verifies that the seal pubkey matches the inner rumor pubkey.
 * @param {import('nostr-tools').NostrEvent} giftWrap
 * @param {string} receiverPrivKey - Hex private key of recipient
 * @returns {{ rumor: Rumor, sealPubkey: string }}
 */
export function unwrapGiftWrap(giftWrap: NostrEvent, receiverPrivKey: string) {
  const receiverPrivKeyBytes = hexToBytes(receiverPrivKey)
  const rumor = nip59.unwrapEvent(giftWrap, receiverPrivKeyBytes)

  // Verify seal pubkey matches rumor pubkey (NIP-17 requirement).
  // Decrypt the gift-wrap layer to extract the seal event and its signing pubkey.
  try {
    const conversationKey = nip44.getConversationKey(receiverPrivKeyBytes, giftWrap.pubkey)
    const sealJson = nip44.decrypt(giftWrap.content, conversationKey)
    const seal = JSON.parse(sealJson)
    if (seal.pubkey !== rumor.pubkey) {
      console.warn('[Nostr] NIP-17 verification failed: seal pubkey', seal.pubkey, '!== rumor pubkey', rumor.pubkey)
      throw new Error('Seal pubkey does not match rumor pubkey')
    }
  } catch (err) {
    // Re-throw verification failures; swallow decryption edge-case errors
    // (e.g. malformed gift-wrap) but still return the rumor for callers
    // that want best-effort processing.
    if ((err as { message?: unknown }).message === 'Seal pubkey does not match rumor pubkey') throw err
    console.warn('[Nostr] Could not independently verify seal pubkey:', (err as { message?: unknown }).message)
  }

  return { rumor, sealPubkey: rumor.pubkey }
}

/**
 * Create a Kind 7 "seen" reaction (read receipt) and gift-wrap it to the original sender.
 * Uses NIP-59 gift-wrap for privacy.
 * @param {Object} opts
 * @param {string} opts.messageId - Event ID of the message being read
 * @param {string} opts.senderPubKey - Hex pubkey of the original message sender
 * @param {string} opts.receiverPubKey - Hex pubkey of the reader (us)
 * @param {string} opts.receiverPrivKey - Hex private key of the reader (us)
 * @param {string} [opts.relayHint] - Optional relay hint
 * @returns {Promise<import('nostr-tools').NostrEvent>} - Gift-wrapped Kind 7 event
 */
export async function createReactionGiftWraps({ messageId, senderPubKey, recipientPubKeys, emoji, reactorPubKey, reactorPrivKey, relayHint = '', roomPushToken }: CreateReactionGiftWrapsOptions) {
  const kind7: UnsignedEvent & { id?: string } = {
    kind: 7,
    pubkey: reactorPubKey,
    created_at: Math.floor(Date.now() / 1000),
    content: emoji,
    tags: [
      ['e', messageId, relayHint, senderPubKey],
      ['p', senderPubKey, relayHint],
      ['k', '14'],
    ],
  }
  kind7.id = getEventHash(kind7)

  return wrapManyEventsForRoom(
    kind7, reactorPrivKey, recipientPubKeys, roomPushToken,
  )
}

export async function createReadReceiptGiftWrap({ messageIds, messageId, senderPubKey, receiverPubKey, receiverPrivKey, relayHint = '' }: CreateReadReceiptGiftWrapOptions) {
  const ids = messageIds || (messageId ? [messageId] : [])
  const eTags = ids.map(id => ['e', id, relayHint, senderPubKey])
  const kind7: UnsignedEvent & { id?: string } = {
    kind: 7,
    pubkey: receiverPubKey,
    created_at: Math.floor(Date.now() / 1000),
    content: '👀',
    tags: [
      ...eTags,
      ['p', senderPubKey, relayHint],
      ['k', '14'],
      ['nonotif', 'read-receipt'],
    ],
  }
  kind7.id = getEventHash(kind7)

  const privKeyBytes = hexToBytes(receiverPrivKey)
  const TWO_DAYS = 2 * 24 * 60 * 60
  const randomStamp = () => Math.round(Date.now() / 1000 - Math.random() * TWO_DAYS)

  const seal = nip59.createSeal(kind7 as Rumor, privKeyBytes, senderPubKey)

  const randomKey = generateSecretKey()
  const conversationKey = nip44.getConversationKey(randomKey, senderPubKey)
  const giftWrap = finalizeEvent({
    kind: 1059,
    content: nip44.encrypt(JSON.stringify(seal), conversationKey),
    created_at: randomStamp(),
    tags: [
      ['p', senderPubKey],
      ['nonotif', 'read-receipt'],
    ],
  }, randomKey)

  return giftWrap
}

/**
 * Create a kind:5 deletion event and gift-wrap it to all room members.
 * @param {Object} opts
 * @param {string} opts.messageId - Event ID of the message being deleted
 * @param {string} opts.senderPubKey - Hex pubkey of the original message sender
 * @param {string[]} opts.members - All room member pubkeys to send the deletion to
 * @param {string} opts.senderPrivKey - Hex private key of the deleter
 * @returns {Promise<import('nostr-tools').NostrEvent[]>} - Gift-wrapped kind:5 events
 */
export async function createKind5DeletionGiftWraps({ messageId, senderPubKey, members, senderPrivKey, roomPushToken }: CreateKind5DeletionGiftWrapsOptions) {
  const kind5: UnsignedEvent & { id?: string } = {
    kind: 5,
    pubkey: senderPubKey,
    created_at: Math.floor(Date.now() / 1000),
    content: '',
    tags: [
      ['e', messageId],
      ['k', '14'],
    ],
  }
  kind5.id = getEventHash(kind5)

  const giftWraps = wrapManyEventsForRoom(
    kind5, senderPrivKey, members, roomPushToken,
  )
  return giftWraps
}

/**
 * Create and sign a kind:10050 relay preference event.
 * @param {string[]} relays - Array of relay URLs
 * @param {string} privKey - Hex private key
 * @returns {import('nostr-tools').VerifiedEvent}
 */
export function createKind10050(relays: string[], privKey: string) {
  const tags = relays.map(url => ['relay', url])
  const event = {
    kind: 10050,
    created_at: Math.floor(Date.now() / 1000),
    tags,
    content: '',
  }
  const privKeyBytes = hexToBytes(privKey)
  return finalizeEvent(event, privKeyBytes)
}

/**
 * Compute a deterministic room ID from a set of pubkeys.
 * Sorts pubkeys before hashing for consistency.
 * @param {string[]} pubkeys - Array of hex pubkeys
 * @returns {string} - Hex sha256 hash
 */
export function computeRoomId(pubkeys: string[]) {
  const sorted = pubkeys.slice().sort()
  const hashInput = sorted.join(',')
  return sha256(hashInput)
}
