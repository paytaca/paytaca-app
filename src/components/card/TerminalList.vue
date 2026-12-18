<template>
  <div>
    <q-dialog class="text-bow" v-model="showDialog" full-width @before-hide="onDialogHide">
      <q-card class="pt-card" :class="$q.dark.isActive ? 'dark' : 'light'" style="height: 80vh; border-radius: 24px;">
        <q-card-section class="q-pa-lg row items-center justify-between">
          <div class="text-h6 text-weight-bold" :class="textColor">Select Merchants</div>
          <q-btn flat round dense icon="close" :color="$q.dark.isActive ? 'grey-4' : 'grey-6'" v-close-popup />
        </q-card-section>
        <q-card-section class="q-px-md q-py-none">
          <q-input
            v-model="searchQuery"
            class="search-input"
            dense
            outlined
            debounce="300"
            placeholder="Search">
            <template v-slot:append>
              <q-icon name="search" class="cursor-pointer" />
            </template>
          </q-input>
        </q-card-section>
        <q-card-section>
          <div class="row justify-center" v-if="terminals.length === 0">
            <div class="text-subtitle2 text-bow" :class="textColorGrey" style="opacity: 0.5;">No terminals found.</div>
          </div>
          <div v-else>
            <q-list>
              <q-item clickable v-for="terminal in terminals" :key="terminal?.id" @click="onSelectTerminal(terminal)">
                <q-item-section>
                  <div class="row">
                    <span class="col" :class="textColor">{{ terminal?.merchant_name }} </span>
                    <q-checkbox
                      dense
                      class="col-auto q-px-sm q-ma-none"
                      :model-value="terminal.selected"
                      color="primary"
                      @click.stop="onSelectTerminal(terminal)"
                    />
                  </div>
                </q-item-section>
              </q-item>
            </q-list>
          </div>
        </q-card-section>
        <q-card-actions class="justify-center" style="position: absolute; bottom: 0; width: 90%;">
          <q-btn
            class="q-mb-md bg-grad text-white"
            color="primary"
            unelevated
            rounded
            :label="`Authorize (${selectedTerminals.length}/${issuanceBatchCount})`"
            :disabled="!terminals.some(t => t.selected)"
            :loading="loadingAuthorizeBtn"
            @click="onAuthorize"
          />
        </q-card-actions>
      </q-card>
    </q-dialog>
  </div>
</template>

<script>
// import { createNFTs, fetchTerminals, fetchUnissuedTerminals } from 'src/services/card/backend/api';
import AuthTokenManager, { decodeCommitment } from 'src/services/card/auth-nft';
import { binToHex } from 'bitauth-libauth-v3';
import { ElectrumNetworkProvider, SignatureTemplate } from 'cashscript';
import { pubkeyToAddress } from 'src/utils/crypto';
import { cardLogger } from 'src/utils/debug-logger.js';

export default {
  props: {
    cardInfo: {
      type: Object,
      required: true
    },
    walletInfo: {
      type: Object,
      required: true
    }
  },
  data () {
    return {
      darkMode: this.$store.getters['darkmode/getStatus'],
      terminals: [],
      selectedTerminals: [],
      issuanceBatchCount: 10,

      showDialog: false,
      loadingAuthorizeBtn: false
    }
  },
  emits: ['dialogHide'],
  computed: {
    textColor() {
      return this.$q.dark.isActive ? 'text-white' : 'text-black'
    },
    textColorGrey() {
      return this.$q.dark.isActive ? 'text-grey-4' : 'text-grey-7'
    }
  },
  async mounted () {
    await this.fetchTerminals()
    this.showDialog = true; // Show the dialog after fetching terminals
  },
  methods: {
    showLoading(message) {
      this.$q.loading.show({
        message: message,
        boxClass: this.darkMode ? 'bg-grey-9 text-grey-2' : 'bg-grey-2 text-grey-9'
      });
    },
    hideLoading() {
      this.$q.loading.hide();
    },
    onDialogHide() {
      this.showDialog = false;
      this.$emit('dialogHide');
    },
    onSelectTerminal(terminal) {
      if (this.selectedTerminals.includes(terminal)) {
        this.selectedTerminals = this.selectedTerminals.filter(t => t !== terminal);
        terminal.selected = false;
        return;
      }

      if (this.selectedTerminals.length === this.issuanceBatchCount) {
        return; // Limit to 10 terminals
      }
      this.selectedTerminals.push(terminal);
      terminal.selected = true;
    },
    async fetchTerminals () {
      try {
        const response = await fetchUnissuedTerminals(this.cardInfo.id);
        cardLogger.log('Fetched terminals:', response);
        this.terminals = response.results.map(terminal => ({
          id: terminal.id,
          merchant_name: terminal.merchant_name,
          public_key: terminal.public_key,
          selected: false
        })) || [];
      } catch (error) {
        cardLogger.error('Error fetching terminals:', error.message || error);
      }
    },
    async onAuthorize() {
      if (this.selectedTerminals.length === 0) {
        cardLogger.warn('No terminals selected for authorization');
        return;
      }
      
      try {
        this.showLoading('Minting authorization NFTs')
        const txid = await this.mintAuthNfts()

        this.showLoading('Saving authorization NFTs')
        const authNfts = await this.fetchAuthNftUtxos(txid)
        const createSaveNftPayload = await this.buildSaveNftPayload(authNfts)
        await createNFTs(createSaveNftPayload)

        this.showLoading('Issuing authorization NFTs')
        await this.issueAuthNfts(authNfts)

        await this.fetchTerminals()
      } catch (error) {
        cardLogger.error('Error issuing authorization NFTs:', error.message || error);
      }

      this.hideLoading();
    },
    async mintAuthNfts() {
      const tokenManager = new AuthTokenManager(this.walletInfo.wif)
      const nftPayloads = this.selectedTerminals.map(terminal => ({
          id: terminal.id,
          pubkey: terminal.public_key,
        }
      ));
      const response = await tokenManager.mint({ tokenId: this.cardInfo.category, terminals: nftPayloads })
      return response.txId
    },
    async fetchAuthNftUtxos(txid) {
      const publicKey = new SignatureTemplate(this.walletInfo.wif).getPublicKey()
      const utxos = await new ElectrumNetworkProvider('mainnet').getUtxos(pubkeyToAddress(binToHex(publicKey)))
      const authNfts = utxos.filter(utxo => utxo.token?.category === this.cardInfo.category
        && utxo.token.nft?.capability === 'mutable' && utxo.txid === txid)
      // in the shape mainnet-js's getTokenUtxos returned, which the payloads below read
      return authNfts.map(utxo => ({
        txid: utxo.txid,
        vout: utxo.vout,
        satoshis: Number(utxo.satoshis),
        token: {
          tokenId: utxo.token.category,
          amount: utxo.token.amount,
          capability: utxo.token.nft.capability,
          commitment: utxo.token.nft.commitment
        }
      }))
    },
    async buildSaveNftPayload (authNfts) {
      const terminalHashes = {}
      this.selectedTerminals.forEach(terminal => {
        const encodedTerminalHash = encodeTerminalHash({
          terminalId: terminal.id,
          terminalPk: terminal.public_key,
        });
        terminalHashes[encodedTerminalHash] = terminal.id;
      });

      const createNftpayload = authNfts.map(nft => {
        const { hash } = decodeCommitment(nft.token.commitment)
        return {
          txid: nft.txid,
          wallet_hash: this.walletInfo.walletHash,
          category: nft.token.tokenId,
          capability: nft.token.capability,
          commitment: nft.token.commitment,
          satoshis: nft.satoshis,
          amount: nft.token.amount,
          card_id: this.cardInfo.id,
          terminal_id: terminalHashes[hash]
        }
      })
      return createNftpayload
    },
    async issueAuthNfts(authNfts) {
      const tokenManager = new AuthTokenManager(this.walletInfo.wif)
      const recipients = []
      cardLogger.log('___authNfts:', authNfts)
      for (const nft of authNfts) {
        recipients.push({
          address: this.cardInfo?.tokenaddr,
          tokenId: nft.token.tokenId,
          capability: nft.token.capability,
          commitment: nft.token.commitment,
          amount: nft.token.amount,
          value: nft.satoshis
        })
      }
      cardLogger.log('recipients:', recipients)
      const response = await tokenManager.issue({ recipients })
      return response
    }
  }
}

</script>

<style lang="scss" scoped>
.search-input :deep(.q-field__control) {
  border-radius: 14px;
}
</style>