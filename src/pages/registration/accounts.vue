<template>
  <!-- <onboarding v-if="isOnboarding" @register="isOnboarding=false"/>  
  <div v-else :class="theme" id="registration-container"> --> 
  <div class="text-bow" :class="[theme, getDarkModeClass(darkMode)]" id="registration-container">
    <!-- Minimal Glassmorphic Layout -->
    <div 
      class="minimal-wallet-container"
      :class="{'ios-safe-area': $q.platform.is.ios, 'mobile-safe-area': isMobile}"
      v-if="mnemonic.length === 0 && importSeedPhrase === false && steps === -1"
    >
      <div v-if="serverOnline === true" v-cloak :inert="recoveringNative">
        <!-- Logo Section with Animation -->
        <transition appear @enter="onLogoEnter">
          <div class="logo-section">
            <div class="logo-glass-circle" :class="getDarkModeClass(darkMode)">
              <img src="~/assets/paytaca_logo.png" height="50" alt="" class="logo-image">
            </div>
          </div>
        </transition>

        <!-- Content Section -->
        <div class="content-section">
          <!-- Minimal Welcome Text with Animation -->
          <transition appear @enter="onWelcomeEnter">
            <div class="welcome-text text-bow" :class="getDarkModeClass(darkMode)">
              <h4 class="text-h6 q-mb-sm">{{ $t('GetStartedWithPaytaca') || 'Get Started' }}</h4>
              <p class="text-subtitle2 q-mt-xs">{{ $t('WalletCreationDescription') || 'Create or restore your wallet' }}</p>
            </div>
          </transition>

          <q-banner
            v-if="nativeWalletDetected && isVaultEmpty"
            rounded
            dense
            class="wallet-recovery-banner q-mb-md text-bow"
          >
            <div class="row items-center no-wrap q-gutter-sm">
              <q-icon name="mdi-shield-key-outline" size="20px" />
              <div class="text-body2">
                {{ $t('NativeWalletDetectedOnDevice', {}, 'A saved wallet was found on this device. Recover it below without creating a new wallet.') }}
              </div>
            </div>
          </q-banner>

          <!-- Action Buttons - Minimal Glassmorphic with Staggered Animation -->
          <div class="actions-container">
            <transition appear @enter="onButtonEnter" :style="{ '--delay': '0.4s' }">
              <div 
                id="create-new-wallet"
                class="action-glass-card pt-card bg-grad text-bow"
                :class="[
                  getDarkModeClass(darkMode),
                  canCreateOrImportWallet ? 'cursor-pointer' : 'cursor-not-allowed opacity-60'
                ]"
                @click="initCreateWallet"
              >
                <div class="action-icon-wrapper">
                  <div class="row justify-center">
                    <q-icon name="mdi-wallet-plus-outline" class="col-12" :color="darkMode ? 'primary' : 'black'" size="29px"></q-icon>
                  </div>
                </div>
                <div class="action-content">
                  <div class="text-subtitle1 q-mb-xs">{{ $t('CreateNewWallet') }}</div>
                  <div class="text-body2 q-mt-xs">{{ $t('CreateWalletDescription') || 'Start fresh' }}</div>
                </div>
              </div>
            </transition>

            <transition appear @enter="onButtonEnter" :style="{ '--delay': '0.5s' }">
              <div 
                class="action-glass-card pt-card bg-grad text-bow"
                :class="[
                  getDarkModeClass(darkMode),
                  canCreateOrImportWallet ? 'cursor-pointer' : 'cursor-not-allowed opacity-60'
                ]"
                @click="initRestoreWallet"
              >
                <div class="action-icon-wrapper">
                  <div class="row justify-center">
                    <q-icon name="mdi-key-variant" class="col-12" :color="darkMode ? 'primary' : 'black'" size="29px"></q-icon>
                  </div>
                </div>
                <div class="action-content">
                  <div class="text-subtitle1 q-mb-xs">{{ $t('RestoreExistingWallet') }}</div>
                  <div class="text-body2 q-mt-xs">{{ $t('RestoreWalletDescriptionShort') || 'Restore from backup' }}</div>
                </div>
              </div>
            </transition>

            <transition appear @enter="onButtonEnter" :style="{ '--delay': '0.6s' }">
              <div 
                id="add-readonly-wallet"
                class="action-glass-card pt-card bg-grad text-bow"
                :class="[
                  getDarkModeClass(darkMode),
                  canCreateOrImportWallet ? 'cursor-pointer' : 'cursor-not-allowed opacity-60'
                ]"
                @click="initReadOnlyWallet"
              >
                <div class="action-icon-wrapper">
                  <div class="row justify-center">
                    <q-icon name="mdi-eye-outline" class="col-12" :color="darkMode ? 'primary' : 'black'" size="29px"></q-icon>
                  </div>
                </div>
                <div class="action-content">
                  <div class="text-subtitle1 q-mb-xs">{{ $t('ImportReadOnlyWallet', {}, 'Read-only Wallet') }}</div>
                  <div class="text-body2 q-mt-xs">{{ $t('ImportReadOnlyWalletDescription', {}, 'Setup a read-only wallet from extended public key') }}</div>
                </div>
              </div>
            </transition>

            <transition appear @enter="onButtonEnter" :style="{ '--delay': '0.7s' }">
              <div
                v-if="nativeRecoveryAvailable"
                id="recover-from-device"
                class="action-glass-card pt-card bg-grad text-bow"
                :class="[
                  getDarkModeClass(darkMode),
                  recoveringNative ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'
                ]"
                @click="recoverFromDevice"
              >
                <div class="action-icon-wrapper">
                  <div class="row justify-center">
                    <q-icon name="mdi-shield-key-outline" class="col-12" :color="darkMode ? 'primary' : 'black'" size="29px"></q-icon>
                  </div>
                </div>
                <div class="action-content">
                  <div class="text-subtitle1 q-mb-xs">{{ $t('RecoverFromDevice', {}, 'Recover from device') }}</div>
                  <div class="text-body2 q-mt-xs">{{ $t('RecoverNativeWallets', {}, 'Recover wallets from this device') }}</div>
                </div>
              </div>
            </transition>
          </div>

          <!-- Back Button with Animation -->
          <transition appear @enter="onBackButtonEnter">
            <div class="back-button-container" v-if="!isVaultEmpty">
              <q-btn
                flat
                no-caps
                :label="$t('Back')"
                icon="arrow_back"
                class="back-button text-bow"
                :class="getDarkModeClass(darkMode)"
                @click="!$router.push('/')"
              />
            </div>
          </transition>
        </div>
      </div>
      <div v-else-if="serverOnline === false" class="error-section">
        <div class="error-glass-card" :class="getDarkModeClass(darkMode)">
          {{ $t('NoInternetConnectionNotice') }} &#128533;
        </div>
      </div>
    </div>
    <!-- Step 1: Seed Phrase Generation with Animation -->
    <!-- Also show during wallet restoration -->
    <div
      class="wallet-creation-view"
      :class="getDarkModeClass(darkMode)"
      v-if="currentStep === 1 || walletRestoreInProgress || walletRestoreError"
    >
      <transition name="fade" mode="out-in">
        <!-- Paytaca Logo with Circle Container Animation -->
        <div
          v-if="!walletCreationError && !walletRestoreError"
          key="creating"
          class="wallet-animation-container"
        >
          <div class="logo-glass-circle creating" :class="getDarkModeClass(darkMode)">
            <img src="~/assets/paytaca_logo.png" height="50" alt="" class="logo-image">
          </div>
        </div>
        
        <!-- Error State -->
        <div
          v-else
          key="error"
          class="wallet-animation-container"
        >
          <div class="logo-glass-circle" :class="getDarkModeClass(darkMode)">
            <img src="~/assets/paytaca_logo.png" height="50" alt="" class="logo-image">
          </div>
          <div class="q-mt-md text-center">
            <p class="text-bow" :class="getDarkModeClass(darkMode)">{{ walletCreationError || walletRestoreError }}</p>
            <q-btn 
              v-if="currentStep === 1"
              flat 
              no-caps 
              color="primary" 
              :label="$t('Retry') || 'Retry'" 
              @click="generateSeedPhrase" 
            />
            <q-btn 
              v-else-if="walletRestoreError"
              flat 
              no-caps 
              color="primary" 
              :label="$t('Retry', {}, 'Retry')" 
              @click="initCreateWallet" 
            />
            <q-btn 
              v-if="walletRestoreError"
              flat 
              no-caps 
              color="primary" 
              :label="$t('Back', {}, 'Back')" 
              @click="cancelWalletRestore" 
            />
          </div>
        </div>
      </transition>
    </div>

    <!-- Step 2: Rewards/Referral Code -->
    <div v-if="currentStep === 2 && !importSeedPhrase" class="content-section center-viewport step-2-container" :class="{'ios-safe-area': $q.platform.is.ios, 'mobile-safe-area': isMobile}">
      <RewardsStep 
        :walletHash="newWalletHash"
        :darkMode="darkMode"
        :referral-code="referralCode"
        @on-proceed-to-next-step="goToStep3"
      />
    </div>

    <!-- Step 3: Language and Currency Selection -->
    <div v-if="(currentStep === 3 && !importSeedPhrase) || restoreStep === 3" class="content-section center-viewport step-3-container" :class="{'ios-safe-area': $q.platform.is.ios, 'mobile-safe-area': isMobile}">
      <h5 class="q-ma-none text-center text-bow step-title" :class="getDarkModeClass(darkMode)">{{ $t('OnBoardSettingHeader') }}</h5>
      <p class="text-center text-bow step-subtitle" :class="getDarkModeClass(darkMode)">{{ $t('OnBoardSettingDescription') }}</p>
      <div v-if="recoverySettingsFlow" class="recovery-settings-notice q-my-sm" :class="getDarkModeClass(darkMode)">
        <q-icon name="info" size="18px" />
        <span>{{ $t('RecoveredSettingsApplyToAll', {}, 'These settings will apply to all recovered wallets.') }}</span>
      </div>
      <div class="glass-panel q-mt-md" :class="getDarkModeClass(darkMode)">
        <q-list class="flat-list">
          <q-item class="glass-item" :class="getDarkModeClass(darkMode)">
            <q-item-section>
              <q-item-label class="pt-setting-menu" :class="getDarkModeClass(darkMode)">{{ $t('Country') }}</q-item-label>
            </q-item-section>
            <q-item-section side id="country-selector">
              <q-skeleton v-if="step2Loading" type="text" width="120px" />
              <CountrySelector v-else :darkMode="darkMode" />
            </q-item-section>
          </q-item>
          <q-separator spaced class="thin-separator" />
          <q-item class="glass-item" :class="getDarkModeClass(darkMode)">
            <q-item-section>
              <q-item-label class="pt-setting-menu" :class="getDarkModeClass(darkMode)">{{ $t('Language') }}</q-item-label>
            </q-item-section>
            <q-item-section side>
              <q-skeleton v-if="step2Loading" type="text" width="120px" />
              <LanguageSelector v-else :darkMode="darkMode" />
            </q-item-section>
          </q-item>
          <q-separator spaced class="thin-separator" />
          <q-item class="glass-item" :class="getDarkModeClass(darkMode)">
            <q-item-section>
              <q-item-label class="pt-setting-menu" :class="getDarkModeClass(darkMode)">{{ $t('Currency') }}</q-item-label>
            </q-item-section>
            <q-item-section side id="currency">
              <q-skeleton v-if="step2Loading" type="text" width="120px" />
              <CurrencySelector v-else :darkMode="darkMode" :key="currencySelectorRerender" />
            </q-item-section>
          </q-item>
        </q-list>
      </div>
      <q-btn
        no-caps
        rounded
        :label="$t('Continue')"
        class="q-mt-lg full-width primary-cta bg-grad"
        :disable="step2Loading"
        @click="goToStep4"
        id="Continue"
      />
    </div>

    <!-- Step 4: Theme Selection -->
    <div v-if="(currentStep === 4 && !importSeedPhrase) || restoreStep === 4" class="content-section center-viewport step-4-container" :class="{'ios-safe-area': $q.platform.is.ios, 'mobile-safe-area': isMobile}">
      <div v-if="recoverySettingsFlow" class="recovery-settings-notice q-my-sm" :class="getDarkModeClass(darkMode)">
        <q-icon name="info" size="18px" />
        <span>{{ $t('RecoveredSettingsApplyToAll', {}, 'These settings will apply to all recovered wallets.') }}</span>
      </div>
      <ThemeSelectorPreview :choosePreferedSecurity="goToStep5" />
    </div>

    <!-- Step 5: Wallet Name (Creation only) -->
    <div v-if="currentStep === 5 && !importSeedPhrase" class="content-section center-viewport step-5-container" :class="{'ios-safe-area': $q.platform.is.ios, 'mobile-safe-area': isMobile}">
      <h5 class="q-ma-none text-center text-bow step-title" :class="getDarkModeClass(darkMode)">{{ $t('NameYourWallet') || 'Name Your Wallet' }}</h5>
      <p class="text-center text-bow step-subtitle" :class="getDarkModeClass(darkMode)">{{ $t('WalletNameDescription') || 'Give your wallet a custom name' }}</p>
      <div class="glass-panel q-mt-md" :class="getDarkModeClass(darkMode)">
        <div class="q-pa-md">
          <q-input
            :dark="darkMode"
            dense
            v-model="walletName"
            outlined
            class="glass-textarea bg-white"
            :class="getDarkModeClass(darkMode)"
            :placeholder="$t('PersonalWallet') || 'Personal Wallet'"
          />
        </div>
      </div>
      <q-btn
        no-caps
        rounded
        :label="$t('Continue')"
        class="q-mt-lg full-width primary-cta bg-grad"
        @click="goToStep5"
      />
    </div>

    <!-- Step 6: Security Authentication Setup -->
    <div v-if="(currentStep === 6 && !importSeedPhrase) || restoreStep === 5" class="content-section center-viewport step-6-container" :class="{'ios-safe-area': $q.platform.is.ios, 'mobile-safe-area': isMobile}">
      <h5 class="q-ma-none text-center text-bow step-title" :class="getDarkModeClass(darkMode)">{{ $t('SecurityAuthentication') }}</h5>
      <p class="text-center text-bow step-subtitle" :class="getDarkModeClass(darkMode)">{{ $t('ChoosePreferredSecAuth') }}</p>
      <div v-if="recoverySettingsFlow" class="recovery-settings-notice q-my-sm" :class="getDarkModeClass(darkMode)">
        <q-icon name="info" size="18px" />
        <span>{{ $t('RecoveredSettingsApplyToAll', {}, 'These settings will apply to all recovered wallets.') }}</span>
      </div>
      <div class="glass-panel q-mt-md" :class="getDarkModeClass(darkMode)">
        <q-list class="flat-list">
          <q-item class="glass-item" :class="getDarkModeClass(darkMode)" clickable @click="setupSecurity('pin')">
            <q-item-section>
              <q-item-label class="pt-setting-menu text-bow" :class="getDarkModeClass(darkMode)">{{ $t('SetupPin') || 'Setup PIN' }}</q-item-label>
            </q-item-section>
            <q-item-section side>
              <q-icon name="lock" size="24px" />
            </q-item-section>
          </q-item>
          <q-separator v-if="isMobile" spaced class="thin-separator" />
          <q-item v-if="isMobile" class="glass-item" :class="getDarkModeClass(darkMode)" clickable @click="setupSecurity('biometric')">
            <q-item-section>
              <q-item-label class="pt-setting-menu text-bow" :class="getDarkModeClass(darkMode)">{{ $t('SetupBiometric') || 'Setup Biometric' }}</q-item-label>
            </q-item-section>
            <q-item-section side>
              <q-icon name="fingerprint" size="24px" />
            </q-item-section>
          </q-item>
        </q-list>
      </div>
    </div>
    <!-- Restore Step 1: Authentication Method Selection -->
    <div v-if="restoreStep === 1 && authenticationPhase === 'options' && mnemonic.length === 0" class="minimal-wallet-container restore-step-1" :class="{'ios-safe-area': $q.platform.is.ios, 'mobile-safe-area': isMobile}">
      <div v-if="serverOnline === true" v-cloak>
        <!-- Content Section -->
        <div class="content-section">
          <!-- Welcome Text with Animation -->
          <transition appear @enter="onWelcomeEnter">
            <div class="welcome-text text-bow" :class="getDarkModeClass(darkMode)">
              <h4 class="text-h6 q-mb-sm">{{ $t('ChooseBackupPhase') || 'Choose Restore Method' }}</h4>
              <p class="text-subtitle2 q-mt-xs">{{ $t('ChooseBackupPhaseDescription') || 'Select how you want to restore your wallet' }}</p>
            </div>
          </transition>

          <!-- Action Buttons - Glassmorphic with Icons -->
          <div class="actions-container">
            <transition appear @enter="onButtonEnter" :style="{ '--delay': '0.4s' }">
              <div 
                class="action-glass-card pt-card bg-grad cursor-pointer text-bow"
                :class="getDarkModeClass(darkMode)"
                @click="onChangeAuthenticationPhase(false)"
              >
                <div class="action-icon-wrapper">
                  <div class="row justify-center">
                    <q-icon name="mdi-key-variant" class="col-12" :color="darkMode ? 'primary' : 'black'" size="29px"></q-icon>
                  </div>
                </div>
                <div class="action-content">
                  <div class="text-subtitle1 q-mb-xs">{{ $t('ProceedWithSeedPhrase') || 'Restore with Seed Phrase' }}</div>
                  <div class="text-body2 q-mt-xs">{{ $t('ImportSeedPhraseDescription') || 'Enter your 12-word backup phrase' }}</div>
                </div>
              </div>
            </transition>

            <transition appear @enter="onButtonEnter" :style="{ '--delay': '0.5s' }">
              <div 
                class="action-glass-card pt-card bg-grad cursor-pointer text-bow"
                :class="getDarkModeClass(darkMode)"
                @click="onChangeAuthenticationPhase(true)"
              >
                <div class="action-icon-wrapper">
                  <div class="row justify-center">
                    <q-icon name="mdi-qrcode-scan" class="col-12" :color="darkMode ? 'primary' : 'black'" size="29px"></q-icon>
                  </div>
                </div>
                <div class="action-content">
                  <div class="text-subtitle1 q-mb-xs">{{ $t('ProceedWithShards') || 'Restore with Shards' }}</div>
                  <div class="text-body2 q-mt-xs">{{ $t('ImportShardsDescription') || 'Use QR code images of shards' }}</div>
                </div>
              </div>
            </transition>
          </div>

          <!-- Back Button with Animation -->
          <transition appear @enter="onBackButtonEnter">
            <div class="back-button-container">
              <q-btn
                flat
                no-caps
                :label="$t('Back')"
                icon="arrow_back"
                class="back-button text-bow"
                :class="getDarkModeClass(darkMode)"
                @click="$router.push('/accounts')"
              />
            </div>
          </transition>
        </div>
      </div>
      <div v-else-if="serverOnline === false" class="error-section">
        <div class="error-glass-card" :class="getDarkModeClass(darkMode)">
          {{ $t('NoInternetConnectionNotice') }} &#128533;
        </div>
      </div>
    </div>

    <!-- Restore Step 2: Seed Phrase Entry -->
    <div v-if="restoreStep === 2 && mnemonic.length === 0" class="content-section center-viewport step-2-container restore-step-2" :class="{'ios-safe-area': $q.platform.is.ios, 'mobile-safe-area': isMobile}">
      <template v-if="authenticationPhase === 'shards'">
        <div class="row no-wrap items-center q-mb-sm full-width" style="margin-left: -16px; margin-right: -16px; padding: 0 16px;">
          <q-btn
            flat
            round
            dense
            icon="arrow_back"
            class="glass-button-text"
            style="margin-top: -6px;"
            :class="getDarkModeClass(darkMode)"
            @click="authenticationPhase = 'options', $router.push('/accounts/restore/step-1')"
          />
          <div class="text-subtitle1 text-center text-bow step-title col" :class="getDarkModeClass(darkMode)">{{ $t('RestoreFromShards') }}</div>
          <q-btn flat round dense class="invisible" style="margin-top: -6px;" />
        </div>
        <p class="text-center text-bow step-subtitle" :class="getDarkModeClass(darkMode)">{{ $t('RestoreShardsDescription') }}</p>
        <ShardsImport @set-seed-phrase="onValidatedQrs" @restore-wallet="initCreateWallet" />
      </template>
      <template v-else-if="authenticationPhase === 'backup-phrase'">
        <div class="row no-wrap items-center q-mb-sm full-width" style="margin-left: -16px; margin-right: -16px; padding: 0 16px;">
          <q-btn
            flat
            round
            dense
            icon="arrow_back"
            class="glass-button-text"
            style="margin-top: -6px;"
            :class="getDarkModeClass(darkMode)"
            @click="authenticationPhase = 'options', $router.push('/accounts/restore/step-1')"
          />
          <div class="text-subtitle1 text-center text-bow step-title col" :class="getDarkModeClass(darkMode)">{{ $t('RestoreFromSeedPhrase') }}</div>
          <q-btn flat round dense class="invisible" style="margin-top: -6px;" />
        </div>
        <p class="text-center text-bow step-subtitle" :class="getDarkModeClass(darkMode)">{{ $t('RestoreWalletDescription') }}</p>
        
        <div class="glass-panel q-mt-md" :class="getDarkModeClass(darkMode)">
              <template v-if="useTextArea">
            <div class="q-pa-md">
                <div class="row justify-start q-mb-sm">
                  <q-btn
                    flat
                    no-caps
                    padding="xs sm"
                    icon="arrow_back"
                  class="glass-button-text"
                    :class="getDarkModeClass(darkMode)"
                    :label="$t('EnterOneByOne')"
                    @click="useTextArea = false, seedPhraseBackup = ''"
                  />
                </div>
              <q-input 
                type="textarea" 
                v-model="seedPhraseBackup" 
                :placeholder="$t('PasteSeedPhrase')"
                class="q-mt-xs glass-textarea bg-white"
                :class="getDarkModeClass(darkMode)"
                outlined
                rows="4"
              />
            </div>
              </template>
              <template v-else>
            <div class="q-pa-md">
                <div class="row justify-end q-mb-xs">
                  <q-btn
                    flat
                    no-caps
                    padding="xs sm"
                    icon-right="arrow_forward"
                  class="glass-button-text"
                    :class="getDarkModeClass(darkMode)"
                    :label="$t('PasteSeedPhrase')"
                    @click="useTextArea = true, seedPhraseBackup = ''"
                  />
                </div>
                <SeedPhraseContainer :isImport="true" :invalidWords="invalidWordIndices" @on-input-enter="onInputEnter" />
            </div>
              </template>
        </div>
        
        <div v-if="showSeedPhraseError" class="q-px-md q-mt-sm">
          <p class="text-negative text-center text-body2">
            {{ $t('InvalidSeedPhraseError') || 'Invalid seed phrase. Please check the words for spelling mistakes.' }}
          </p>
        </div>
        
              <q-btn
                rounded
          :label="$t('RestoreWallet')"
          class="q-mt-lg full-width primary-cta bg-grad"
                @click="initCreateWallet()"
                :disable="!validateSeedPhrase()"
              />
      </template>
      <template v-else-if="authenticationPhase === 'xpub'">
        <div class="row no-wrap items-center q-mb-sm full-width" style="margin-left: -16px; margin-right: -16px; padding: 0 16px;">
          <q-btn
            flat
            round
            dense
            icon="arrow_back"
            class="glass-button-text"
            style="margin-top: -6px;"
            :class="getDarkModeClass(darkMode)"
            @click="backToWalletOptions()"
          />
          <div class="text-subtitle1 text-center text-bow step-title col" :class="getDarkModeClass(darkMode)">{{ $t('ImportReadOnlyWallet', {}, 'Read-only Wallet') }}</div>
          <q-btn flat round dense class="invisible" style="margin-top: -6px;" />
        </div>
        <div class="send-option-card pt-card" :class="getDarkModeClass(darkMode)">
          <div class="send-option-header">
            <q-icon name="mdi-qrcode-scan" size="28px" class="text-grad"/>
            <div class="send-option-title">
              <div class="text-subtitle1 text-weight-medium" :class="getDarkModeClass(darkMode)">
                {{ $t('ScanBsmsDescriptor', {}, 'Scan Wallet Descriptor') }}
              </div>
              <div class="text-caption" :class="getDarkModeClass(darkMode)" style="opacity: 0.7">
                {{ $t('ScanBsmsDescriptorHint', {}, 'Scan a BSMS wallet descriptor QR to fill in the xpub') }}
              </div>
            </div>
          </div>
          <q-btn
            unelevated
            no-caps
            class="full-width scan-option-btn q-mt-sm"
            :style="`border: 2px solid ${getThemeColor()}; color: ${getThemeColor()};`"
            @click="openReadOnlyScan"
          >
            <div class="column items-center">
              <q-icon name="mdi-qrcode-scan" size="28px"/>
              <div class="text-caption q-mt-xs">{{ $t('Scan', {}, 'Scan') }}</div>
            </div>
          </q-btn>
        </div>

        <div class="row items-center q-my-xs" :class="getDarkModeClass(darkMode)">
          <div class="col text-center text-subtitle1 text-weight-bold">{{ $t('Or', {}, 'OR') }}</div>
        </div>

        <div class="glass-panel send-option-card q-mt-sm pt-card" :class="getDarkModeClass(darkMode)">
          <div class="send-option-header q-px-md q-pt-md">
            <q-icon name="mdi-pencil" size="28px" class="text-grad"/>
            <div class="send-option-title">
              <div class="text-subtitle1 text-weight-medium" :class="getDarkModeClass(darkMode)">
                {{ $t('EnterWalletDescriptorDetails', {}, 'Enter Wallet Details') }}
              </div>
              <div class="text-caption" :class="getDarkModeClass(darkMode)" style="opacity: 0.7">
                {{ $t('EnterWalletDescriptorDetailsHint', {}, 'Fill out the form') }}
              </div>
            </div>
          </div>
          <div class="q-pa-md">
            <q-label class="q-block q-mb-sm">{{ $t('WalletName', {}, 'Wallet name') }}</q-label>
            <q-input
              v-model="walletName"
              outlined
              :error="walletNameTaken"
              :error-message="$t('WalletNameTaken', {}, 'Wallet name is already taken')"
              bg-color="white"
            />
            <q-label class="q-block q-mb-sm">{{ $t('ExtendedPublicKeyXpub', {}, 'Extended Public Key (xpub)') }}</q-label>
            <q-input
              type="textarea"
              v-model="xpub"
              rows="3"
              autogrow
              outlined
              :error="Boolean(xpubError)"
              hide-bottoms
              bg-color="white"
              @update:model-value="readOnlyScanIncomplete = false"
            />
            <q-label class="q-block q-mb-xs q-mt-md">{{ $t('MasterFingerprint', {}, 'Master Fingerprint') }}</q-label>
            <div class="text-caption q-mb-xs" :class="getDarkModeClass(darkMode)" style="opacity: 0.7">
              {{ $t('MasterFingerprintHint', {}, 'Required if you want to be able to generate unsigned transactions on this device.') }}
            </div>
            <q-input
              v-model="masterFingerprint"
              outlined
              :error="Boolean(masterFingerprintError)"
              :error-message="masterFingerprintError"
              bg-color="white"
            />
            <template v-if="readOnlyDerivationPath">
              <q-label class="q-block q-mb-xs q-mt-md">{{ $t('DerivationPath', {}, 'Derivation Path') }}</q-label>
              <q-input
                :model-value="readOnlyDerivationPath"
                disable
                outlined
              />
            </template>
          </div>
        </div>

        <q-btn
          rounded
          :label="$t('ImportReadOnlyWalletButton', {}, 'Import read-only wallet')"
          class="q-mt-lg full-width primary-cta bg-grad"
          @click="initCreateWallet()"
          :disable="!xpub || walletNameTaken || readOnlyScanIncomplete"
        />
      </template>
    </div>

    <div class="row" v-if="mnemonic.length > 0 && !$route.path.startsWith('/accounts/create/step-') && !$route.path.startsWith('/accounts/restore/step-')">
      <div
        class="pt-get-started q-mt-sm pt-card-2"
        :class="getDarkModeClass(darkMode, 'registration')"
        v-if="isFinalStep"
      >
        <div >
          <div class="q-pa-lg" style="padding-top: 28px;">
            <div class="row" v-if="openSettings">
              <div class="col">
                <div class="row justify-center text-center">
                  <h5 class="q-ma-none text-bow" :class="getDarkModeClass(darkMode)">{{ $t('OnBoardSettingHeader') }}</h5><br />
                </div>
                <div class="row justify-center text-center">
                  <p style="margin-top: 10px;">
                    {{ $t('OnBoardSettingDescription') }}
                  </p>
                </div>
                <div class="row justify-center q-mt-md">
                  <q-list
                    bordered
                    separator
                    style="border-radius: 14px;"
                    class="pt-card registration-card"
                    :class="getDarkModeClass(darkMode)"
                  >
                    <q-item :class="{'divider' : theme}">
                      <q-item-section>
                        <q-item-label class="pt-setting-menu" :class="getDarkModeClass(darkMode)">{{ $t('Country') }}</q-item-label>
                      </q-item-section>
                      <q-item-section side id="country-selector">
                        <q-skeleton v-if="step2Loading" type="text" width="120px" />
                        <CountrySelector v-else :darkMode="darkMode" />
                      </q-item-section>
                    </q-item>

                    <q-item :class="{'divider' : theme}">
                      <q-item-section>
                        <q-item-label class="pt-setting-menu" :class="getDarkModeClass(darkMode)">{{ $t('Language') }}</q-item-label>
                      </q-item-section>
                      <q-item-section side>
                        <q-skeleton v-if="step2Loading" type="text" width="120px" />
                        <LanguageSelector v-else :darkMode="darkMode" />
                      </q-item-section>
                    </q-item>

                    <q-item>
                      <q-item-section>
                        <q-item-label class="pt-setting-menu" :class="getDarkModeClass(darkMode)">{{ $t('Currency') }}</q-item-label>
                      </q-item-section>
                      <q-item-section side id="currency">
                        <q-skeleton v-if="step2Loading" type="text" width="120px" />
                        <CurrencySelector v-else :darkMode="darkMode" 
                        :key="currencySelectorRerender" />
                      </q-item-section>
                    </q-item>
                  </q-list>
                </div>
                <div class="row justify-center">
                  <q-btn rounded :label="$t('Continue')" class="q-mt-lg full-width button" :disable="step2Loading" @click="setOpenThemeSelector" id="Continue"/> 
                </div>
                <div class="row justify-center">
                  <transition appear enter-active-class="animated fadeIn">
                    <div v-if="theme === 'payhero'" class="q-mt-lg q-pt-sm text-center">
                      <p style="font-size: 16px;">in partnership with</p>
                      <img src="~/assets/themes/payhero/payhero_logo.png" width="130" alt="">
                    </div>
                  </transition>
                </div>
              </div>
            </div>

            <div v-else-if="openThemeSelector">
              <ThemeSelectorPreview
                :choosePreferedSecurity="choosePreferedSecurity"
              />
            </div>

            <div v-else>
              <template v-if="isFinalStep">
                <template v-if="authenticationPhase === 'shards'">
                  <template v-if="seedPhraseBackup">
                    <div class="text-bow" :class="getDarkModeClass(darkMode)">
                      <p style="margin-top: 10px;">
                        {{ $t('WalletRestoredDescription') }}
                      </p>
                    </div>
                    <q-btn id="Continue"
                      rounded
                      :label="$t('Continue')"
                      class="q-mt-lg full-width button"
                      @click="onProceedToNextStep"
                    />
                  </template>
                  <template v-else>
                    <ShardsProcess
                      :mnemonic="mnemonic"
                      :walletHash="newWalletHash"
                      @proceed-to-next-step="onProceedToNextStep()"
                    />
                  </template>
                </template>

                <template v-else-if="importSeedPhrase && authenticationPhase === 'backup-phrase'">
                  <div class="text-bow" :class="getDarkModeClass(darkMode)">
                    <p style="margin-top: 10px;">
                      {{ $t('WalletRestoredDescription') }}
                    </p>
                  </div>
                  <q-btn
                    rounded
                    :label="$t('Continue')"
                    class="q-mt-lg full-width button"
                    @click="onProceedToNextStep"
                  />
                </template>

                <template v-else-if="authenticationPhase === 'skip'">
                  <MnemonicProcessContainer
                    :importSeedPhrase="importSeedPhrase"
                    :isFinalStep="isFinalStep"
                    :mnemonic="mnemonic"
                    :mnemonicVerified="mnemonicVerified"
                    @mnemonic-verified="onMnemonicVerified"
                    @open-settings="onOpenSettings"
                    @confirm-skip-verification="confirmSkipVerification"
                    @change-authentication-phase="onChangeAuthenticationPhase"
                  />
                </template>
              </template>
            </div>
          </div>
        </div>
      </div>
    </div>

    <securityOptionDialog
      :security-option-dialog-status="securityOptionDialogStatus"
      v-on:preferredSecurity="setPreferredSecurity"
    />
    <pinDialog
      v-model:pin-dialog-action="pinDialogAction"
      v-on:nextAction="executeActionTaken"
      :new-wallet-mnemonic="mnemonic"
    />

  </div>
</template>

<script>
import { Wallet, storeMnemonic, generateMnemonic, computeWalletHash } from '../../wallet'
import { getMnemonic, getPin, setPin, removePin } from '../../wallet'
import { validateMnemonic, wordlists } from 'bip39'
const EN_WORDLIST = wordlists.EN
import { recoverNativeWallets, detectRecoverableNativeWallets } from 'src/wallet/mnemonic-migration'
import { isNativeMigrationPlatform } from 'src/wallet/secure-storage-migration'
import { isDeletedWalletHash, vaultHasUsableWallet } from 'src/utils/wallet-storage'
import { assertVaultRestoreCommitAllowed } from 'src/utils/indexed-db-rollback/rollback-vuex-storage'
import { recordWalletDiagnostic } from 'src/utils/debug-logger'
import { Device } from '@capacitor/device'
import { NativeBiometric } from 'capacitor-native-biometric'
import { getDarkModeClass, isHongKong } from 'src/utils/theme-darkmode-utils'
import { updateCssThemeColors } from 'src/utils/theme-utils'
import { supportedLangs as supportedLangsI18n } from '../../i18n'
import { getAllAssets } from 'src/store/assets/getters'
import initialAssetState from 'src/store/assets/state'
import { encryptWalletName } from 'src/marketplace/chat/encryption'

import ProgressLoader from '../../components/ProgressLoader'
import pinDialog from '../../components/pin'
import securityOptionDialog from '../../components/authOption'
import LanguageSelector from '../../components/settings/LanguageSelector'
import CountrySelector from '../../components/settings/CountrySelector'
import CurrencySelector from '../../components/settings/CurrencySelector'
import ThemeSelectorPreview from 'src/components/registration/ThemeSelectorPreview'
import ShardsProcess from 'src/components/registration/ShardsProcess'
import AuthenticationChooser from 'src/components/registration/AuthenticationChooser'
import ShardsImport from 'src/components/registration/ShardsImport'
import MnemonicProcessContainer from 'src/components/registration/MnemonicProcessContainer'
import SeedPhraseContainer from 'src/components/SeedPhraseContainer'
import Onboarding from 'src/components/registration/Onboarding.vue'
import Login from 'src/components/registration/Login.vue'
import { ensureCanPerformActionWithDeps } from 'src/composables/useTieredLimitGate'
import { isWalletNameTaken, nextReadOnlyWalletName } from 'src/lib/readonly-wallet'
import RewardsStep from 'src/components/registration/RewardsStep.vue'
import { withTimeout } from 'src/utils/async-utils'

// Upper bound for the whole restore step so a stalled call can never leave the
// loading overlay on screen indefinitely.
const RESTORE_TIMEOUT_MS = 60000

// Upper bound for country/language/currency auto-detection on the settings
// step. On timeout the user is free to continue with the current values.
const STEP2_DETECTION_TIMEOUT_MS = 60000

// Upper bound for the server-side last-used-index lookup during restore. The
// index is what keeps an imported wallet from handing out an already-used
// address, but an unreachable server must not block the restore either, so a
// timeout falls back to index 0 for that wallet.
const RESTORE_INDEX_LOOKUP_TIMEOUT_MS = 30000

const NATIVE_RECOVERY_INDEX_LOOKUP_TIMEOUT_MS = 3000

// Keep in sync with country selector data source (code, currency, language).
const COUNTRIES = require('../../countries-info.json')

function countWords(str) {
  if (str) {
    return str.trim().split(/\s+/).length
  } else {
    return 0
  }
}

export default {
  name: 'registration-accounts',
  props: {
    recreate: {
      type: Boolean,
      default: false
    },
    referralCode: {
      type: String,
      default: ''
    }
  },
  components: {
    ProgressLoader,
    pinDialog,
    securityOptionDialog,
    LanguageSelector,
    CountrySelector,
    CurrencySelector,
    ThemeSelectorPreview,
    ShardsProcess,
    AuthenticationChooser,
    ShardsImport,
    MnemonicProcessContainer,
    SeedPhraseContainer,
    Onboarding,
    Login,
    RewardsStep
  },
  data () {
    return {
      openSettings: false,
      serverOnline: null,
      importSeedPhrase: false,
      seedPhraseBackup: null,
      invalidWordIndices: [],
      mnemonic: '',
      newWalletHash: '',
      newWalletSnapshot: {
        walletInfo: [].map(() => {
          return {
            isChipnet: false,
            type: 'bch', // or slp
            walletHash: '',
            derivationPath: '',
            lastAddress: '',
            lastChangeAddress: '',
            lastAddressIndex: -1,
          }
        }),
        xpubKeysInfo: [].map(() => {
          return {
            isChipnet: false,
            type: 'bch', // or slp
            xPubKey: '',
          }
        }),
      },
      steps: -1,
      totalSteps: 6,
      walletName: 'Personal Wallet',
      readOnlyDerivationPath: '',
      walletCreationInProgress: false,
      walletCreationComplete: false,
      walletRestoreInProgress: false,
      walletRestoreError: '',
      recoveringNative: false,
      nativeRecoverableFound: false,
      nativeRecoveryCheckId: 0,
      recoverySettingsFlow: false,
      recoveredWalletIndices: [],
      recoveryPreviousActiveHash: '',
      restoreAttemptId: 0,
      mnemonicVerified: false,
      pinDialogAction: '',
      pin: '',
      securityOptionDialogStatus: 'dismiss',
      walletIndex: 0,
      currencySelectorRerender: false,
      openThemeSelector: false,
      useTextArea: false,
      authenticationPhase: 'options',
      xpub: '',
      xpubError: '',
      readOnlyScanIncomplete: false,
      masterFingerprint: '',
      masterFingerprintError: '',
      skipToBackupPhrase: false,
      isOnboarding: false, // this.isVaultEmpty
      pageLoaded: false,
      walletCreationError: '',
      isRedirecting: false,
      step2Initialized: false,
      step2Loading: false,
      // In-flight detection promise; kept off Vuex because it is not reactive UI state.
      step2DetectionPromise: null,
      subscriptionChecked: false
      // moveToReferral: false,
    }
  },
  watch: {
    // Watch subscription state to update button state reactively
    '$store.state.subscription.liftTokenBalance' () {
      this.$forceUpdate()
    },
    '$store.state.subscription.isPlus' () {
      this.$forceUpdate()
    },
    currentStep (val, oldVal) {
      // Reset step2Initialized when leaving step 3 (Language/Currency)
      if (oldVal === 3 && val !== 3) {
        this.step2Initialized = false
        this.step2Loading = false
      }
      
      // Handle step-specific initialization
      if (val === 1 && !this.mnemonic && !this.importSeedPhrase) {
        // Step 1: Generate seed phrase
        this.generateSeedPhrase()
      } else if (val === 3 && !this.importSeedPhrase) {
        // Step 3: Auto-detect language and currency (geoip call happens here)
        this.startStep2Detection().catch(error => {
          console.error('[Step 3] Unhandled error in initializeStep2:', error)
        })
      } else if (val === 6 && !this.importSeedPhrase) {
        // Step 6: Force theme update when entering step 6 to ensure theme changes from step 4 apply immediately
        this.$nextTick(() => {
          this.$forceUpdate()
        })
      }
    },
    seedPhraseBackup (val) {
      this.seedPhraseBackup = this.cleanUpSeedPhrase(val)
    },
    async $route (to) {
      // Reset restore flow state when navigating back to /accounts
      if (to.path === '/accounts' || to.path === '/accounts/') {
        if (this.recoverySettingsFlow && this.recoveredWalletIndices.length > 0) {
          this.$router.replace('/accounts/restore/step-3')
          return
        }
        this.importSeedPhrase = false
        this.authenticationPhase = 'options'
        this.seedPhraseBackup = null
        this.useTextArea = false
        this.walletRestoreError = ''
        this.walletRestoreInProgress = false
        this.recoverySettingsFlow = false
        this.recoveredWalletIndices = []
        this.recoveryPreviousActiveHash = ''
        this.checkNativeRecoveryCandidates()
        this.restoreAttemptId += 1

        // If user lands back on the main /accounts view and is already blocked by tier limits,
        // show the tier-aware prompt immediately (Free→Plus, Plus→Max coming soon).
        const isOnMainView = this.mnemonic.length === 0 && this.importSeedPhrase === false && this.steps === -1
        if (isOnMainView) {
          await ensureCanPerformActionWithDeps(
            { $q: this.$q, $store: this.$store },
            'wallets',
            { darkMode: this.darkMode, forceRefresh: true }
          )
        }
      }
      
      // Handle route changes for create flow
      if (to.path.startsWith('/accounts/create/step-')) {
        const stepMatch = to.path.match(/step-(\d+)/)
        if (stepMatch) {
          const routeStep = parseInt(stepMatch[1], 10)
          // Initialize step 1 if needed
          if (routeStep === 1 && !this.mnemonic && !this.importSeedPhrase) {
            // Will be handled by currentStep watcher
          }
          // Initialize step 3 when navigating to it (geoip call happens here)
          if (routeStep === 3 && !this.importSeedPhrase) {
            this.startStep2Detection().catch(error => {
              console.error('[Step 3] Unhandled error in initializeStep2:', error)
            })
          }
        }
      }
      // Handle route changes for restore flow
      if (to.path.startsWith('/accounts/restore/step-')) {
        const stepMatch = to.path.match(/step-(\d+)/)
        if (stepMatch) {
          const routeStep = parseInt(stepMatch[1], 10)
          // Initialize step 1: set importSeedPhrase and authenticationPhase
          if (routeStep === 1) {
            this.importSeedPhrase = true
            this.authenticationPhase = 'options'
          }
          // Initialize step 2: ensure importSeedPhrase is set
          if (routeStep === 2) {
            this.importSeedPhrase = true
            // Preserve authenticationPhase if already set, otherwise default to 'backup-phrase'
            // (the read-only flow navigates here with phase=xpub)
            const phase = to.query?.phase
            const returningFromScan = Boolean(sessionStorage.getItem('readonly-bsms-scan'))
            if (phase === 'xpub' || returningFromScan) {
              this.authenticationPhase = 'xpub'
            } else if (!this.authenticationPhase || this.authenticationPhase === 'options') {
              this.authenticationPhase = 'backup-phrase'
            }
            this.applyScannedReadonlyDescriptor()
          }
          // Initialize step 3 (settings) when navigating to it (geoip call happens here)
          if (routeStep === 3) {
            // Reset step2Initialized to allow initializeStep2 to run for restore flow
            this.step2Initialized = false
            this.startStep2Detection().catch(error => {
              console.error('[Step 3] Unhandled error in initializeStep2:', error)
            })
          }
        }
      }
    }
  },
  computed: {
    canCreateOrImportWallet () {
      // UI hint only. Actual gating happens on click via ensureCanPerformActionWithDeps.
      const canPerform = this.$store.getters['subscription/canPerformAction']?.('wallets')
      return canPerform !== false
    },
    darkMode () {
      return this.$store.getters['darkmode/getStatus']
    },
    theme () {
      return this.$store.getters['global/theme']
    },
    currentCountry () {
      return this.$store.getters['global/country'].code
    },
    isVaultEmpty() {
      return this.$store.getters['global/isVaultEmpty']
    },
    nativeWalletDetected () {
      return this.$store.getters['global/nativeWalletsDetected']
    },
    hasUsableVaultWallet () {
      return vaultHasUsableWallet(this.$store.getters['global/getVault'])
    },
    nativeRecoveryAvailable () {
      return isNativeMigrationPlatform() &&
        this.nativeRecoverableFound &&
        (
          this.isVaultEmpty ||
          this.nativeWalletDetected ||
          !this.$store.getters['global/lockApp'] ||
          this.$store.getters['global/isUnlocked']
        )
    },
    walletNameTaken () {
      return isWalletNameTaken(this.walletName)
    },
    currentStep () {
      // Extract step number from route path
      if (this.$route.path.startsWith('/accounts/create/step-')) {
        const match = this.$route.path.match(/step-(\d+)/)
        if (match) {
          return parseInt(match[1], 10)
        }
      }
      return 0
    },
    restoreStep () {
      // Extract step number from restore route path
      if (this.$route.path.startsWith('/accounts/restore/step-')) {
        const match = this.$route.path.match(/step-(\d+)/)
        if (match) {
          return parseInt(match[1], 10)
        }
      }
      return 0
    },
    isFinalStep () {
      return this.currentStep === 6
    },
    isReadOnlyWallet () {
      const index = this.$store.getters['global/getWalletIndex']
      const entry = this.$store.getters['global/getVault']?.[index]
      return Boolean(
        entry &&
        !entry.deleted &&
        (entry.settings?.isReadOnly === true || Boolean(entry.readOnly?.xpub))
      )
    },
    isMobile () {
      return this.$q.platform.is.mobile || this.$q.platform.is.android || this.$q.platform.is.ios
    },
    hasAllSeedPhraseWords () {
      return countWords(this.seedPhraseBackup) === 12
    },
    showSeedPhraseError () {
      return this.hasAllSeedPhraseWords && !this.validateSeedPhrase()
    },
    // isOnboarding () {
    //   return this.isVaultEmpty
    // }
  },
  methods: {
    getDarkModeClass,
    isHongKong,
    validateSeedPhrase () {
      if (countWords(this.seedPhraseBackup) === 12) {
        return validateMnemonic(this.seedPhraseBackup, EN_WORDLIST)
      } else {
        return false
      }
    },
    getInvalidWordIndices (inputArray) {
      const invalidIndices = []
      for (let i = 0; i < inputArray.length; i++) {
        const word = inputArray[i]?.toLowerCase().trim()
        if (word && !EN_WORDLIST.includes(word)) {
          invalidIndices.push(i)
        }
      }
      return invalidIndices
    },
    cleanUpSeedPhrase (seedPhrase) {
      const finalSeedPhrase = seedPhrase ?? ''
      return finalSeedPhrase.toLowerCase().trim()
        .replace(/\s{2,}/g, ' ') // Remove extra internal whitespaces
        .replace(/[^\x00-\x7F]/g, '') // Remove non-ascii characters
        .replace(/[.,\/#!$%\^&\*;:{}=\-_`~()]/g, '') // Remove punctuations
        .replace(/(\r\n|\n|\r)/gm, ' ') // Remove newlines
    },
    confirmSkipVerification () {
      const vm = this
      this.$q.dialog({
        title: this.$t('SkipVerification'),
        message: this.$t('SkipVerificationMessage'),
        ok: true,
        cancel: true,
        seamless: true,
        class: 'text-white br-15 pt-card dark'
      }).onOk(() => {
        vm.openSettings = true
        // vm.moveToReferral = true
      })
    },
    saveToVault () {
      // Get current wallet index (should already be set from initializeVaultEntry)
      const currentWalletIndex = this.$store.getters['global/getWalletIndex']
      
      // saving to wallet vault - update existing entry or create new one
      let wallet = this.$store.getters['global/getAllWalletTypes']
      wallet = JSON.stringify(wallet)
      wallet = JSON.parse(wallet)

      let chipnet = this.$store.getters['global/getAllChipnetTypes']
      chipnet = JSON.stringify(chipnet)
      chipnet = JSON.parse(chipnet)

      const info = { wallet, chipnet, name: '' }
      
      // Check if currentWalletIndex is valid and entry exists
      const vault = this.$store.getters['global/getVault']
      const walletHashToCheck = wallet?.bch?.walletHash
      
      // If we have a valid currentWalletIndex and the entry exists, update it directly
      // This is the normal case for new wallet creation - we already created the entry in initializeVaultEntry
      if (currentWalletIndex >= 0 && currentWalletIndex < vault.length && vault[currentWalletIndex]) {
        const currentEntry = vault[currentWalletIndex]
        const currentEntryHash = currentEntry?.wallet?.bch?.walletHash
        
        // If the walletHash matches (or current entry has no hash yet), update it directly
        // This handles the normal flow where initializeVaultEntry created the entry
        if (!currentEntryHash || (walletHashToCheck && String(currentEntryHash).trim() === String(walletHashToCheck).trim())) {
          // Update the entry at currentWalletIndex directly
          this.$store.commit('global/updateWalletSnapshot', {
            index: currentWalletIndex,
            walletSnapshot: wallet,
            chipnetSnapshot: chipnet,
            name: currentEntry?.name || '',
            deleted: false
          })
          
          const finalWalletIndex = currentWalletIndex
          
          // Update settings - preserve existing vault settings to maintain theme and other selections made during onboarding
          const existingVaultEntry = vault[currentWalletIndex]
          const existingSettings = existingVaultEntry?.settings || {}
          const currentSettings = {
            ...existingSettings, // Preserve existing vault settings (theme, etc.)
            language: existingSettings.language || this.$store.getters['global/language'],
            theme: existingSettings.theme || this.$store.getters['global/theme'], // Use vault theme if available
            country: existingSettings.country || this.$store.getters['global/country'],
            denomination: existingSettings.denomination || this.$store.getters['global/denomination'],
            preferredSecurity: existingSettings.preferredSecurity || this.$store.getters['global/preferredSecurity'],
            isChipnet: existingSettings.isChipnet !== undefined ? existingSettings.isChipnet : this.$store.getters['global/isChipnet'],
            autoGenerateAddress: existingSettings.autoGenerateAddress !== undefined ? existingSettings.autoGenerateAddress : this.$store.getters['global/autoGenerateAddress'],
            enableStablhedge: existingSettings.enableStablhedge !== undefined ? existingSettings.enableStablhedge : this.$store.getters['global/enableStablhedge'],
            enableSLP: existingSettings.enableSLP !== undefined ? existingSettings.enableSLP : this.$store.getters['global/enableSLP'],
            darkMode: this.$store.getters['darkmode/getStatus'],
            currency: this.$store.getters['market/selectedCurrency']
          }
          this.$store.commit('global/updateWalletSettings', {
            index: finalWalletIndex,
            settings: currentSettings
          })
          
          this.$store.commit('global/updateWalletIndex', finalWalletIndex)
          this.$store.commit('global/updateCurrentWallet', finalWalletIndex)
          
          // Update theme CSS colors after switching wallet
          const currentTheme = this.$store.getters['global/theme']
          updateCssThemeColors(currentTheme)
          
          this.$store.dispatch('global/syncSettingsToModules')
          
          // Handle asset vault update
          let asset = this.$store.getters['assets/getAllAssets']
          asset = JSON.stringify(asset)
          asset = JSON.parse(asset)
          const adjustedAssets = asset.asset.filter((a) => a?.id === 'bch')
          const adjustedChipnetAssets = asset.chipnet_assets.filter((a) => a?.id === 'bch')
          asset.asset = adjustedAssets
          asset.chipnet_assets = adjustedChipnetAssets
          this.$store.commit('assets/updateVault', { index: finalWalletIndex, asset: asset })
          this.$store.commit('assets/updatedCurrentAssets', finalWalletIndex)
          
          return
        }
      }
      
      // Fallback: Check for duplicate walletHash at a different index (restoring existing wallet)
      if (walletHashToCheck) {
        const duplicateIndex = vault.findIndex((v, idx) => {
          if (idx === currentWalletIndex) return false // Skip current index
          if (!v || v.deleted) return false
          const existingHash = v?.wallet?.bch?.walletHash
          if (!existingHash) return false
          return String(existingHash).trim() === String(walletHashToCheck).trim()
        })
        
        if (duplicateIndex !== -1) {
          // Found existing wallet - update that entry instead
          const existingEntry = vault[duplicateIndex]
          this.$store.commit('global/updateWalletSnapshot', {
            index: duplicateIndex,
            walletSnapshot: wallet,
            chipnetSnapshot: chipnet,
            name: existingEntry?.name || '',
            deleted: false
          })
          
          // Mark current entry as deleted if it's different
          if (currentWalletIndex >= 0 && currentWalletIndex < vault.length && currentWalletIndex !== duplicateIndex) {
            const currentEntry = vault[currentWalletIndex]
            this.$store.commit('global/updateWalletSnapshot', {
              index: currentWalletIndex,
              walletSnapshot: currentEntry.wallet,
              chipnetSnapshot: currentEntry.chipnet,
              name: currentEntry.name || '',
              deleted: true
            })
          }
          
          const finalWalletIndex = duplicateIndex
          
          // Update settings - preserve existing vault settings to maintain theme and other selections
          const existingVaultEntry = vault[duplicateIndex]
          const existingSettings = existingVaultEntry?.settings || {}
          const currentSettings = {
            ...existingSettings, // Preserve existing vault settings (theme, etc.)
            language: existingSettings.language || this.$store.getters['global/language'],
            theme: existingSettings.theme || this.$store.getters['global/theme'], // Use vault theme if available
            country: existingSettings.country || this.$store.getters['global/country'],
            denomination: existingSettings.denomination || this.$store.getters['global/denomination'],
            preferredSecurity: existingSettings.preferredSecurity || this.$store.getters['global/preferredSecurity'],
            isChipnet: existingSettings.isChipnet !== undefined ? existingSettings.isChipnet : this.$store.getters['global/isChipnet'],
            autoGenerateAddress: existingSettings.autoGenerateAddress !== undefined ? existingSettings.autoGenerateAddress : this.$store.getters['global/autoGenerateAddress'],
            enableStablhedge: existingSettings.enableStablhedge !== undefined ? existingSettings.enableStablhedge : this.$store.getters['global/enableStablhedge'],
            enableSLP: existingSettings.enableSLP !== undefined ? existingSettings.enableSLP : this.$store.getters['global/enableSLP'],
            darkMode: this.$store.getters['darkmode/getStatus'],
            currency: this.$store.getters['market/selectedCurrency']
          }
          this.$store.commit('global/updateWalletSettings', {
            index: finalWalletIndex,
            settings: currentSettings
          })
          
          this.$store.commit('global/updateWalletIndex', finalWalletIndex)
          this.$store.commit('global/updateCurrentWallet', finalWalletIndex)
          
          // Update theme CSS colors after switching wallet
          const currentTheme = this.$store.getters['global/theme']
          updateCssThemeColors(currentTheme)
          
          this.$store.dispatch('global/syncSettingsToModules')
          
          let asset = this.$store.getters['assets/getAllAssets']
          asset = JSON.stringify(asset)
          asset = JSON.parse(asset)
          const adjustedAssets = asset.asset.filter((a) => a?.id === 'bch')
          const adjustedChipnetAssets = asset.chipnet_assets.filter((a) => a?.id === 'bch')
          asset.asset = adjustedAssets
          asset.chipnet_assets = adjustedChipnetAssets
          this.$store.commit('assets/updateVault', { index: finalWalletIndex, asset: asset })
          this.$store.commit('assets/updatedCurrentAssets', finalWalletIndex)
          
          return
        }
      }
      
      // Last resort: Use updateVault (shouldn't happen for new wallets, but handle it)
      this.$store.commit('global/updateVault', info)
      
      // Get the actual index of the wallet
      const vaultAfterUpdate = this.$store.getters['global/getVault']
      const walletIndex = vaultAfterUpdate.findIndex(v => {
        if (!v || !v.wallet?.bch?.walletHash || !wallet?.bch?.walletHash) return false
        return String(v.wallet.bch.walletHash).trim() === String(wallet.bch.walletHash).trim()
      })
      const finalWalletIndex = walletIndex !== -1 ? walletIndex : vaultAfterUpdate.length - 1
      
      // Final check: If there are multiple entries with the same walletHash, mark extras as deleted
      const allMatchingIndices = vaultAfterUpdate
        .map((v, idx) => {
          if (!v.wallet?.bch?.walletHash || !wallet?.bch?.walletHash) return -1
          if (String(v.wallet.bch.walletHash).trim() === String(wallet.bch.walletHash).trim()) {
            return idx
          }
          return -1
        })
        .filter(idx => idx !== -1)
      
      if (allMatchingIndices.length > 1) {
        // Mark all duplicates except the finalWalletIndex as deleted
        allMatchingIndices.forEach(idx => {
          if (idx !== finalWalletIndex) {
            const entry = vaultAfterUpdate[idx]
            this.$store.commit('global/updateWalletSnapshot', {
              index: idx,
              walletSnapshot: entry.wallet,
              chipnetSnapshot: entry.chipnet,
              name: entry.name || '',
              deleted: true
            })
          }
        })
      }
      
      // Settings should already be saved during steps 2-4 since vault entry exists
      // Read existing settings from vault entry first to preserve theme and other selections made during onboarding
      const existingVaultEntry = vaultAfterUpdate && vaultAfterUpdate[finalWalletIndex] ? vaultAfterUpdate[finalWalletIndex] : null
      const existingSettings = existingVaultEntry?.settings || {}
      
      // Merge with current global state settings, but prioritize vault settings for critical fields like theme
      // This ensures that theme selected during onboarding is preserved
      const currentSettings = {
        ...existingSettings, // Preserve existing vault settings (theme, etc.)
        language: existingSettings.language || this.$store.getters['global/language'],
        theme: existingSettings.theme || this.$store.getters['global/theme'], // Use vault theme if available
        country: existingSettings.country || this.$store.getters['global/country'],
        denomination: existingSettings.denomination || this.$store.getters['global/denomination'],
        preferredSecurity: existingSettings.preferredSecurity || this.$store.getters['global/preferredSecurity'],
        isChipnet: existingSettings.isChipnet !== undefined ? existingSettings.isChipnet : this.$store.getters['global/isChipnet'],
        autoGenerateAddress: existingSettings.autoGenerateAddress !== undefined ? existingSettings.autoGenerateAddress : this.$store.getters['global/autoGenerateAddress'],
        enableStablhedge: existingSettings.enableStablhedge !== undefined ? existingSettings.enableStablhedge : this.$store.getters['global/enableStablhedge'],
        enableSLP: existingSettings.enableSLP !== undefined ? existingSettings.enableSLP : this.$store.getters['global/enableSLP'],
        // Get darkMode from darkmode module (always use current state)
        darkMode: this.$store.getters['darkmode/getStatus'],
        // Get currency from market module (always use current state)
        currency: this.$store.getters['market/selectedCurrency']
      }
      // Use mutation to update settings (prevents Vuex mutation error)
      this.$store.commit('global/updateWalletSettings', {
        index: finalWalletIndex,
        settings: currentSettings
      })
      
      // Update wallet index to the wallet to make it active
      this.$store.commit('global/updateWalletIndex', finalWalletIndex)
      
      // Update current wallet to switch to the wallet
      this.$store.commit('global/updateCurrentWallet', finalWalletIndex)
      
      // Update theme CSS colors after switching wallet
      const currentTheme = this.$store.getters['global/theme']
      updateCssThemeColors(currentTheme)
      
      // Sync settings to darkmode and market modules
      this.$store.dispatch('global/syncSettingsToModules')

      // If vault was not empty before creating this wallet, sync the previous wallet first
      // Check if vault existed before we created this new entry
      const vaultBeforeCreate = finalWalletIndex > 0
      if (vaultBeforeCreate) {
        const previousWalletIndex = finalWalletIndex - 1
        const vault = this.$store.getters['global/getVault']
        
        // Save wallet data from snapshot for new wallet first
        this.newWalletSnapshot.walletInfo.forEach(walletInfo => {
          this.$store.commit('global/updateWallet', walletInfo)
        })

        this.newWalletSnapshot.xpubKeysInfo.forEach(xPubInfo => {
          this.$store.commit('global/updateXPubKey', xPubInfo)
        })
        
        // Only sync if previous wallet entry exists and has a name property
        if (vault && Array.isArray(vault) && vault[previousWalletIndex] && 
            vault[previousWalletIndex] !== null && 
            typeof vault[previousWalletIndex] === 'object' &&
            'name' in vault[previousWalletIndex]) {
          // Temporarily set wallet index to previous wallet to sync it
          this.$store.commit('global/updateWalletIndex', previousWalletIndex)
          try {
            this.$store.dispatch('global/syncCurrentWalletToVault')
          } catch (error) {
            console.error('Error syncing previous wallet to vault:', error)
          }
          // Restore to new wallet index
          this.$store.commit('global/updateWalletIndex', finalWalletIndex)
          this.$store.commit('global/updateCurrentWallet', finalWalletIndex)
          // Sync settings to darkmode and market modules
          this.$store.dispatch('global/syncSettingsToModules')
        }
      }

      let asset = this.$store.getters['assets/getAllAssets']
      asset = JSON.stringify(asset)
      asset = JSON.parse(asset)

      // remove all assets in assets and chip assets except bch
      const adjustedAssets = asset.asset.filter((a) => a?.id === 'bch')
      const adjustedChipnetAssets = asset.chipnet_assets.filter((a) => a?.id === 'bch')

      asset.asset = adjustedAssets
      asset.chipnet_assets = adjustedChipnetAssets

      this.$store.commit('assets/updateVault', { index: finalWalletIndex, asset: asset })
      this.$store.commit('assets/updatedCurrentAssets', finalWalletIndex)

      // Cleanup: Remove any incomplete entries that were created but not used
      this.cleanupIncompleteEntries(finalWalletIndex)

      // ramp reset
      this.$store.commit('ramp/resetUser')
      this.$store.commit('ramp/resetData')
      this.$store.commit('ramp/resetChatIdentity')
      this.$store.commit('ramp/resetPagination')
      // this.$store.commit('ramp/resetStoreFilters')
    },
    cleanupIncompleteEntries (activeWalletIndex) {
      // Remove incomplete entries (empty walletHash) and duplicates that are not the active wallet
      // This prevents accumulation of orphaned entries from failed creation attempts
      const vault = this.$store.getters['global/getVault']
      const entriesToRemove = []
      const activeWalletHash = vault[activeWalletIndex]?.wallet?.bch?.walletHash
      const normalizedActiveHash = activeWalletHash ? String(activeWalletHash).trim() : null
      
      // Track walletHashes we've seen to detect duplicates
      const seenHashes = new Map()
      
      vault.forEach((entry, index) => {
        if (index === activeWalletIndex) {
          // Track the active wallet's hash
          if (normalizedActiveHash) {
            seenHashes.set(normalizedActiveHash, index)
          }
          return // Don't remove the active wallet
        }
        
        const walletHash = entry?.wallet?.bch?.walletHash
        const normalizedHash = walletHash ? String(walletHash).trim() : null
        const isEmptyHash = !normalizedHash || normalizedHash === ''
        const isDeleted = entry?.deleted === true
        const hasWallet = !!entry?.wallet
        const hasBch = !!entry?.wallet?.bch
        
        // Check for duplicates: if this walletHash matches the active wallet or another entry we've seen
        const isDuplicate = normalizedHash && (
          (normalizedActiveHash && normalizedHash === normalizedActiveHash) ||
          seenHashes.has(normalizedHash)
        )
        
        // Mark incomplete entries for deletion (but only recent ones to avoid deleting old valid entries)
        // Only remove entries that are in the last 20 entries and are incomplete
        if (index >= vault.length - 20 && hasWallet && hasBch && isEmptyHash && !isDeleted) {
          entriesToRemove.push({ index, reason: 'incomplete' })
        }
        
        // Mark duplicates for deletion (any duplicate, not just recent ones)
        if (isDuplicate && !isDeleted) {
          entriesToRemove.push({ index, reason: 'duplicate', walletHash: normalizedHash })
        }
        
        // Track this hash if it's valid
        if (normalizedHash && !isEmptyHash) {
          if (!seenHashes.has(normalizedHash)) {
            seenHashes.set(normalizedHash, index)
          }
        }
      })
      
      if (entriesToRemove.length > 0) {
        // Mark entries as deleted (don't actually remove to preserve indices)
        entriesToRemove.forEach(({ index }) => {
          const entry = vault[index]
          this.$store.commit('global/updateWalletSnapshot', {
            index: index,
            walletSnapshot: entry.wallet,
            chipnetSnapshot: entry.chipnet,
            name: entry.name || '',
            deleted: true
          })
        })
      }
    },
    continueToDashboard () {
      const vm = this
      // Ensure wallet creation is complete before saving
      if (!vm.walletCreationComplete && vm.walletCreationInProgress) {
        // Wait for wallet creation to complete
        const checkComplete = setInterval(() => {
          if (vm.walletCreationComplete) {
            clearInterval(checkComplete)
            vm.saveAndRedirect()
          }
        }, 500)
      } else {
        vm.saveAndRedirect()
      }
    },
    saveAndRedirect () {
      if (this.recoverySettingsFlow) {
        this.finishNativeRecoverySettings()
        return
      }
      const vm = this
      // Prevent multiple calls
      if (vm.isRedirecting) return
      vm.isRedirecting = true
      
      vm.$store.dispatch('global/saveWalletPreferences').catch(error => {
        console.warn('Failed to save wallet preferences:', error)
      })
      vm.$store.dispatch('global/updateOnboardingStep', vm.steps).then(function () {
        return vm.promptEnablePushNotification()?.catch?.(console.error)
      }).then(async function () {
        // Save wallet name before saving to vault (creation flow only,
        // and also for read-only wallets which are created directly)
        if (!vm.importSeedPhrase || vm.isReadOnlyWallet) {
          try {
            await vm.saveWalletName()
          } catch (error) {
            console.warn('Failed to save wallet name:', error)
          }
        }
        
        if (!vm.isReadOnlyWallet) {
          vm.saveToVault()
        }
        
        // Initialize nostr chat per-wallet state for the new wallet and reinitialize
        const newWalletHash = vm.$store.getters['global/getWallet']('bch')?.walletHash
        if (newWalletHash) {
          vm.$store.commit('nostrChat/initializeWalletState', newWalletHash)
        }
        vm.$store.dispatch('nostrChat/reinitialize').catch(err => {
          console.warn('Nostr chat reinit failed after wallet creation:', err)
        })
        
        // Sync wallet name after saving to vault (for imported wallets)
        const walletIndex = vm.$store.getters['global/getWalletIndex']
        if (walletIndex >= 0) {
          try {
            await vm.$store.dispatch('global/syncWalletName', { walletIndex })
          } catch (error) {
            // Non-critical - wallet name will sync later or use cached/default name
            console.warn('Failed to sync wallet name after import:', error)
          }
        }
        
        // Ensure mnemonic is readable before navigating to '/' (router guard depends on it)
        if (!vm.isReadOnlyWallet) {
          try {
            await vm.ensureMnemonicReady()
          } catch (e) { 
            console.warn('mnemonic readiness wait timeout', e)
            vm.isRedirecting = false
          }
        }
        vm.$router.push({
          path: '/',
          query: { newWallet: 'true' }
        }).catch(() => {
          vm.isRedirecting = false
        })
      }).catch((error) => {
        console.error('Error during saveAndRedirect:', error)
        vm.isRedirecting = false
      })
    },
    async ensureMnemonicReady () {
      const retries = 40
      const delayMs = 150
      for (let i = 0; i < retries; i++) {
        try {
          const currentIndex = this.$store.getters['global/getWalletIndex']
          const m = await getMnemonic(currentIndex)
          if (m && typeof m === 'string' && m.split(' ').length === 12) return true
        } catch (e) {}
        await new Promise(r => setTimeout(r, delayMs))
      }
      throw new Error('mnemonic not ready')
    },
    cancelWalletRestore () {
      // Reset the restore flow so the user can start over from the chooser.
      // `mnemonic` must be cleared or the step-2 view stays hidden by its v-if.
      // Bumping the attempt id orphans any in-flight restore.
      this.restoreAttemptId += 1
      this.walletRestoreError = ''
      this.walletRestoreInProgress = false
      this.mnemonic = ''
      this.mnemonicVerified = false
      this.seedPhraseBackup = null
      this.useTextArea = false
      this.authenticationPhase = 'options'
      this.steps = -1
      this.newWalletSnapshot.walletInfo = []
      this.newWalletSnapshot.xpubKeysInfo = []
      this.$router.push('/accounts/restore/step-1')
    },
    async initCreateWallet () {
      const allowed = await ensureCanPerformActionWithDeps(
        { $q: this.$q, $store: this.$store },
        'wallets',
        { darkMode: this.darkMode, forceRefresh: true }
      )
      if (!allowed) return
      
      // Handle restore flow
      if (this.importSeedPhrase && this.restoreStep === 2) {
        // Read-only (xpub) wallet import branch
        if (this.authenticationPhase === 'xpub') {
          const validation = await this.validateXpub()
          if (!validation.valid) {
            this.xpubError = validation.error
            return
          }
          this.xpubError = ''
          const fingerprintValidation = this.validateMasterFingerprint()
          if (!fingerprintValidation.valid) {
            this.masterFingerprintError = fingerprintValidation.error
            return
          }
          this.masterFingerprintError = ''
          this.walletRestoreInProgress = true
          this.walletRestoreError = ''
          try {
            await this.createReadOnlyWallets()
            // Navigate to settings step (step-3)
            await this.$router.push('/accounts/restore/step-3')
            this.walletRestoreInProgress = false
          } catch (error) {
            console.error('Error creating read-only wallet:', error)
            this.walletRestoreError = this.$t('ErrorCreatingReadOnlyWallet', {}, 'Failed to add read-only wallet. Please try again.')
            this.walletRestoreInProgress = false
          }
          return
        }

        // Validate seed phrase before proceeding
        if (!this.validateSeedPhrase() && this.authenticationPhase === 'backup-phrase') {
          return
        }
        // Ignore repeated taps while a restore is already running
        if (this.walletRestoreInProgress) return
        // Show loading animation during restore
        this.walletRestoreInProgress = true
        this.walletRestoreError = ''
        // A timed-out attempt keeps running in the background. Tag each attempt
        // so a stale one can never overwrite the state of a newer retry.
        const attemptId = ++this.restoreAttemptId
        try {
          // Create wallet from seed phrase. Bound the whole step so a stalled
          // network call can never leave the loading overlay on screen forever.
          const restoreData = await withTimeout(
            this.createWallets(),
            RESTORE_TIMEOUT_MS,
            'Wallet restore timed out'
          )
          if (attemptId !== this.restoreAttemptId) return
          this.newWalletSnapshot.walletInfo = restoreData.walletInfo
          this.newWalletSnapshot.xpubKeysInfo = restoreData.xpubKeysInfo
          this.newWalletHash = restoreData.walletHash
          this.$pushNotifications?.subscribe?.(restoreData.walletHashes, true)
          // Initialize vault entry so settings can be saved during step 3
          // This must be done before navigation to ensure vault entry exists
          this.initializeVaultEntryForRestore()
          // Mark wallet as backed up since it was imported from seed phrase or shards
          // The user already has the seed phrase, so no backup reminder is needed
          this.$store.commit('global/setLastBackupTimestamp', Date.now())
          // Navigate to settings step (step-3)
          await this.$router.push('/accounts/restore/step-3')
        } catch (error) {
          if (attemptId !== this.restoreAttemptId) return
          console.error('Error restoring wallet:', error)
          this.walletRestoreError = this.$t('ErrorRestoringWallet', {}, 'Failed to restore wallet. Please try again.')
        } finally {
          // Always clear the overlay; the error state renders instead when set.
          if (attemptId === this.restoreAttemptId) this.walletRestoreInProgress = false
        }
        return
      }
      
      // Handle create flow
      if (this.steps === -1) {
        this.recordNativeRecoveryDismissed('accounts-create')
        // Navigate to step-1 route and start wallet creation
        this.$router.push('/accounts/create/step-1').then(() => {
          this.steps = 0
        })
      }
      this.$forceUpdate()
    },
    async initRestoreWallet () {
      const allowed = await ensureCanPerformActionWithDeps(
        { $q: this.$q, $store: this.$store },
        'wallets',
        { darkMode: this.darkMode, forceRefresh: true }
      )
      if (!allowed) return
      
      this.recordNativeRecoveryDismissed('accounts-restore')
      // Set importSeedPhrase flag and navigate to restore step-1
      this.importSeedPhrase = true
      this.$router.push('/accounts/restore/step-1').then(() => {
        this.authenticationPhase = 'options'
      })
    },
    async initReadOnlyWallet () {
      const allowed = await ensureCanPerformActionWithDeps(
        { $q: this.$q, $store: this.$store },
        'wallets',
        { darkMode: this.darkMode, forceRefresh: true }
      )
      if (!allowed) return

      this.recordNativeRecoveryDismissed('accounts-readonly')
      // Flag importSeedPhrase so the restore steps render, but use the 'xpub'
      // authentication phase so the XPub entry UI is shown.
      this.importSeedPhrase = true
      this.authenticationPhase = 'xpub'
      this.walletName = nextReadOnlyWalletName()
      this.resetReadOnlyForm()
      this.$router.push({ path: '/accounts/restore/step-2', query: { phase: 'xpub' } })
    },
    recordNativeRecoveryDismissed (source) {
      if (this.nativeWalletDetected && !this.hasUsableVaultWallet) {
        recordWalletDiagnostic('native_wallet_recovery_dismissed', { source })
      }
    },
    backToWalletOptions () {
      this.walletName = 'Personal Wallet'
      this.authenticationPhase = 'options'
      this.resetReadOnlyForm()
      this.$router.push('/accounts')
    },
    resetReadOnlyForm () {
      this.xpub = ''
      this.xpubError = ''
      this.readOnlyScanIncomplete = false
      this.masterFingerprint = ''
      this.masterFingerprintError = ''
      this.readOnlyDerivationPath = ''
    },
    getThemeColor () {
      const theme = this.$store.getters['global/theme']
      const themeMap = {
        'glassmorphic-blue': '#42a5f5',
        'glassmorphic-green': '#4caf50',
        'glassmorphic-gold': '#ffa726',
        'glassmorphic-red': '#f54270'
      }
      return themeMap[theme] || '#42a5f5'
    },
    openReadOnlyScan () {
      this.$router.push({
        name: 'qr-reader',
        query: {
          scanType: 'bsms',
          backnavpath: '/accounts/restore/step-2?phase=xpub'
        }
      })
    },
    async applyScannedReadonlyDescriptor () {
      const raw = sessionStorage.getItem('readonly-bsms-scan')
      if (!raw) return
      sessionStorage.removeItem('readonly-bsms-scan')

      let parsed
      try {
        const { parseReadOnlyDescriptor } = await import('src/lib/readonly-wallet/bsms')
        try {
          parsed = parseReadOnlyDescriptor(raw)
        } catch {
          parsed = parseReadOnlyDescriptor(raw, { lenient: true })
        }
      } catch (error) {
        this.$q.notify({
          type: 'negative',
          message: error?.message || this.$t('InvalidDescriptor', {}, 'Could not parse wallet descriptor'),
          timeout: 5000
        })
        return
      }

      this.xpub = parsed.xpub
      this.masterFingerprint = parsed.masterFingerprint || ''
      this.readOnlyDerivationPath = parsed.derivationPath
      this.readOnlyScanIncomplete = !parsed.complete

      if (parsed.complete) {
        this.$q.notify({
          type: 'positive',
          message: this.$t('DescriptorValidImported', {}, 'Wallet descriptor valid — review the fields and add the wallet'),
          timeout: 4000
        })
      } else {
        this.$q.notify({
          type: 'warning',
          message: parsed.error || this.$t('DescriptorIncomplete', {}, 'Wallet descriptor is incomplete or invalid — review the fields'),
          timeout: 5000
        })
      }
    },
    async validateXpub () {
      if (!this._isValidXpub) {
        const { isValidXpub } = await import('src/lib/readonly-wallet')
        this._isValidXpub = isValidXpub
      }
      if (!this._getXpubNetwork) {
        const { getXpubNetwork } = await import('src/lib/readonly-wallet')
        this._getXpubNetwork = getXpubNetwork
      }
      const trimmed = (this.xpub || '').trim()
      if (!trimmed) return { valid: false, error: this.$t('PasteXpubPlaceholder', {}, 'Enter an xpub') }
      if (!this._isValidXpub(trimmed)) {
        return { valid: false, error: this.$t('InvalidXpubFormat') || 'Invalid xpub format' }
      }
      if (this._getXpubNetwork(trimmed) !== 'mainnet') {
        return { valid: false, error: this.$t('MainnetXpubRequired', {}, 'Please enter a mainnet xpub (starts with xpub…)') }
      }
      return { valid: true, error: '' }
    },
    validateMasterFingerprint () {
      const trimmed = (this.masterFingerprint || '').trim()
      if (trimmed === '') return { valid: true, error: '' }
      if (!/^[0-9a-fA-F]{8}$/.test(trimmed)) {
        return { valid: false, error: this.$t('InvalidMasterFingerprint', {}, 'Master fingerprint must be 8 hex characters (e.g. aabbccdd)') }
      }
      return { valid: true, error: '' }
    },
    getVaultWalletHash (entry) {
      return entry?.wallet?.bch?.walletHash ||
        entry?.wallet?.BCH?.walletHash ||
        entry?.BCH?.walletHash ||
        entry?.bch?.walletHash ||
        entry?.walletHash ||
        null
    },
    canRecoverNativeWalletHash (hash) {
      if (!hash || isDeletedWalletHash(hash)) return false
      const vault = this.$store.getters['global/getVault'] || []
      return !vault.some(entry => this.getVaultWalletHash(entry) === hash)
    },
    async checkNativeRecoveryCandidates () {
      const checkId = ++this.nativeRecoveryCheckId
      this.nativeRecoverableFound = false
      if (!isNativeMigrationPlatform()) return
      const route = this.$route
      const active = () =>
        !this._unmounted &&
        checkId === this.nativeRecoveryCheckId &&
        this.$route === route
      try {
        const result = await detectRecoverableNativeWallets({
          canRecover: hash => this.canRecoverNativeWalletHash(hash)
        })
        if (!active()) return
        this.nativeRecoverableFound = result.status === 'found'
      } catch {
        if (!active()) return
        this.nativeRecoverableFound = false
      }
    },
    async recoverFromDevice () {
      if (!this.nativeRecoveryAvailable || this.recoveringNative) return
      this.recoveringNative = true
      const route = this.$route
      const active = () => !this._unmounted && this.$route === route
      const getVault = () => this.$store.getters['global/getVault'] || []
      const entryHash = entry => this.getVaultWalletHash(entry)
      const previousActiveIndex = this.$store.getters['global/getWalletIndex']
      const previousActiveEntry = Number.isInteger(previousActiveIndex)
        ? getVault()[previousActiveIndex]
        : null
      const previousActiveHash = previousActiveEntry && !previousActiveEntry.deleted
        ? entryHash(previousActiveEntry)
        : null
      const canRecover = hash => active() && this.canRecoverNativeWalletHash(hash)
      let authenticated = false
      const recoveredIndices = []
      try {
        const { recovered, failed } = await recoverNativeWallets({
          authenticate: async () => {
            await NativeBiometric.verifyIdentity({
              title: this.$t('SecurityAuthentication'),
              reason: this.$t('RecoverNativeWalletsReason', {}, 'Recover wallets from this device'),
              useFallback: true
            })
            if (!active()) throw new Error('Recovery cancelled')
            authenticated = true
          },
          canRecover,
          restore: async (phrase, hash) => {
            const wallet = new Wallet(phrase)
            if (wallet.BCH.walletHash !== hash) throw new Error('Wallet mismatch')
            const snapshot = await this.prepareRestoreData(wallet, false, {
              indexLookupTimeoutMs: NATIVE_RECOVERY_INDEX_LOOKUP_TIMEOUT_MS
            })
            if (!canRecover(hash)) throw new Error('Recovery cancelled')
            const index = this.initializeVaultEntryForRestore(wallet, snapshot, {
              canCommit: () => active() && canRecover(hash)
            })
            if (!recoveredIndices.includes(index)) recoveredIndices.push(index)
          }
        })
        if (!active()) return
        if (recovered) {
          this.$store.commit('global/setNativeWalletsDetected', false)
          this.$q.notify({
            type: failed ? 'warning' : 'positive',
            message: failed
              ? this.$t('PartialNativeRecovery', {}, 'Some wallets were recovered. Other entries could not be verified. Keep your app data and try again.')
              : this.$t('NativeRecoveryComplete', { count: recovered }, 'Wallets recovered on this device: {count}')
          })
          const vault = getVault()
          const settingsIndex = recoveredIndices.find(index => vault[index] && !vault[index].deleted)
          if (settingsIndex !== undefined) {
            this.recoveredWalletIndices = recoveredIndices.slice()
            this.recoveryPreviousActiveHash = previousActiveHash || ''
            this.recoverySettingsFlow = true
            this.importSeedPhrase = true
            this.activateWalletIndex(settingsIndex)
            await this.$router.replace('/accounts/restore/step-3')
            return
          }
          let targetIndex = previousActiveHash
            ? vault.findIndex(entry => entry && !entry.deleted && entryHash(entry) === previousActiveHash)
            : -1
          if (targetIndex < 0) targetIndex = recoveredIndices[0]
          if (Number.isInteger(targetIndex) && targetIndex >= 0 && vault[targetIndex]) {
            this.activateWalletIndex(targetIndex)
          }
          await this.$router.replace('/')
        } else {
          this.checkNativeRecoveryCandidates()
          this.$q.notify({
            type: 'warning',
            message: failed
              ? this.$t('NativeRecoveryUnreadable', {}, 'Saved wallets could not be verified. Keep your app data and try again.')
              : this.$t('NoNativeWallets', {}, 'No additional wallets found on this device. You can still restore from a backup.')
          })
        }
      } catch {
        if (active()) {
          recordWalletDiagnostic('native_wallet_recovery_failed', {
            source: 'native-storage',
            reason: authenticated ? 'recovery-failed' : 'auth-required'
          })
          this.$q.notify({
            type: 'error',
            message: authenticated
              ? this.$t('NativeRecoveryFailed', {}, 'Could not recover wallets. Keep your app data and try again.')
              : this.$t('NativeRecoveryAuthRequired', {}, 'Device authentication is required for recovery.'),
            timeout: 5000
          })
        }
      } finally {
        this.recoveringNative = false
      }
    },
    activateWalletIndex (index) {
      const vault = this.$store.getters['global/getVault'] || []
      if (!Number.isInteger(index) || index < 0 || !vault[index]) return false
      this.walletIndex = index
      this.$store.commit('global/updateWalletIndex', index)
      this.$store.commit('global/updateCurrentWallet', index)
      this.$store.commit('assets/updatedCurrentAssets', index)
      this.$store.dispatch('global/syncSettingsToModules').catch(() => {})
      return true
    },
    buildCurrentWalletSettings () {
      return {
        language: this.$store.getters['global/language'],
        theme: this.$store.getters['global/theme'],
        country: this.$store.getters['global/country'],
        denomination: this.$store.getters['global/denomination'],
        preferredSecurity: this.$store.getters['global/preferredSecurity'],
        isChipnet: this.$store.getters['global/isChipnet'],
        autoGenerateAddress: this.$store.getters['global/autoGenerateAddress'],
        enableStablhedge: this.$store.getters['global/enableStablhedge'],
        enableSLP: this.$store.getters['global/enableSLP'],
        darkMode: this.$store.getters['darkmode/getStatus'],
        currency: this.$store.getters['market/selectedCurrency']
      }
    },
    async propagateRecoveryPin () {
      const activeIndex = this.$store.getters['global/getWalletIndex']
      const activeMnemonic = await getMnemonic(activeIndex)
      if (!activeMnemonic) throw new Error('Active mnemonic unavailable')
      const pin = await getPin(activeMnemonic)
      if (!pin) throw new Error('Recovered wallet PIN unavailable')

      const targets = []
      for (const index of this.recoveredWalletIndices) {
        const mnemonic = await getMnemonic(index)
        if (!mnemonic) throw new Error(`Mnemonic unavailable for recovered wallet at index ${index}`)
        const previousPin = await getPin(mnemonic).catch(() => null)
        targets.push({ index, mnemonic, previousPin })
      }

      const updated = []
      let failure = null
      for (const target of targets) {
        try {
          await setPin(target.mnemonic, pin)
          updated.push(target)
        } catch (error) {
          failure = error
          break
        }
      }

      if (!failure) return

      let rollbackFailures = 0
      for (const target of updated) {
        try {
          if (target.previousPin) {
            await setPin(target.mnemonic, target.previousPin)
          } else {
            await removePin(target.mnemonic)
          }
        } catch {
          rollbackFailures++
        }
      }

      const appliedCount = updated.length
      const totalCount = targets.length
      console.error('[native-recovery] PIN propagation failed', {
        appliedCount,
        totalCount,
        rollbackFailures,
        error: failure
      })
      if (rollbackFailures > 0) {
        throw new Error(`PIN propagation failed after updating ${appliedCount} of ${totalCount} wallets with ${rollbackFailures} rollback failures`)
      }
      throw failure
    },
    async finishNativeRecoverySettings () {
      if (this.isRedirecting) return
      this.isRedirecting = true
      try {
        if (this.$store.getters['global/preferredSecurity'] === 'pin') {
          await this.propagateRecoveryPin()
        }
        const currentSettings = this.buildCurrentWalletSettings()
        for (const index of this.recoveredWalletIndices) {
          this.$store.commit('global/updateWalletSettings', {
            index,
            settings: currentSettings
          })
        }
        const vault = this.$store.getters['global/getVault'] || []
        let targetIndex = this.recoveryPreviousActiveHash
          ? vault.findIndex(entry => entry && !entry.deleted && this.getVaultWalletHash(entry) === this.recoveryPreviousActiveHash)
          : -1
        if (targetIndex < 0) {
          targetIndex = this.recoveredWalletIndices.find(index => vault[index] && !vault[index].deleted)
        }
        if (targetIndex === undefined) targetIndex = -1
        if (this.activateWalletIndex(targetIndex)) {
          this.$store.dispatch('global/saveWalletPreferences').catch(error => {
            console.warn('Failed to save wallet preferences:', error)
          })
        }
        this.recoverySettingsFlow = false
        this.recoveredWalletIndices = []
        this.recoveryPreviousActiveHash = ''
        await this.$router.replace('/')
      } catch (error) {
        console.error('Error applying recovered wallet settings:', error)
        this.isRedirecting = false
        this.$q.notify({
          type: 'error',
          message: this.$t('NativeRecoveryFailed', {}, 'Could not recover wallets. Keep your app data and try again.'),
          timeout: 5000
        })
      }
    },
    async createWallets () {
      const vm = this

      // Create mnemonic seed, encrypt, and store
      if (!vm.mnemonic) {
        if (vm.importSeedPhrase) {
          vm.mnemonicVerified = true
          const cleanedMnemonic = this.cleanUpSeedPhrase(this.seedPhraseBackup)
          // Compute wallet hash from mnemonic for new storage scheme
          const walletHash = computeWalletHash(cleanedMnemonic)
          vm.mnemonic = await storeMnemonic(cleanedMnemonic, walletHash)
        } else {
          // generateMnemonic now stores using both old and new schemes
          vm.mnemonic = await generateMnemonic(vm.walletIndex)
        }
      }
      vm.steps += 1

      return this.prepareRestoreData(new Wallet(vm.mnemonic), true)
    },
    async prepareRestoreData (wallet, trackProgress, options = {}) {
      const walletTypes = [
        { wallet: wallet.BCH, type: 'bch', isChipnet: false },
        { wallet: wallet.BCH_CHIP, type: 'bch', isChipnet: true },
        { wallet: wallet.SLP, type: 'slp', isChipnet: false },
        { wallet: wallet.SLP_TEST, type: 'slp', isChipnet: true },
      ]

      // Build the snapshot locally so a stale (timed-out) attempt can never
      // clobber the state of a newer retry. The caller commits it on success.
      const walletInfo = []
      const xpubKeysInfo = []

      // Resume each imported wallet from the last address index the server has
      // seen, so newly generated addresses are always past anything already
      // used. Without this an imported wallet starts at index 0 and can hand
      // out an already-used address (e.g. when auto-generate is disabled).
      // Lookups run concurrently and are bounded: an unreachable server must
      // never block the restore, it only falls back to index 0.
      const lastAddressIndices = await this.getRestoreLastAddressIndices(
        walletTypes,
        options.indexLookupTimeoutMs
      )

      for (let i = 0; i < walletTypes.length; i++) {
        const { wallet: networkWallet, type, isChipnet } = walletTypes[i]
        const lastAddressIndex = lastAddressIndices[i]
        // Derive the address pair locally for the resolved index. Restoring a
        // wallet must not depend on watchtower answering: the keys are all that
        // is needed to own the funds.
        const addresses = await networkWallet.getAddressSetAt(lastAddressIndex)
        walletInfo.push({
          isChipnet,
          type,
          walletHash: networkWallet.walletHash,
          derivationPath: networkWallet.derivationPath,
          lastAddress: addresses.receiving,
          lastChangeAddress: addresses.change,
          lastAddressIndex,
        })
        if (trackProgress) this.steps += 1

        xpubKeysInfo.push({
          isChipnet,
          type,
          xPubKey: await networkWallet.getXPubKey(),
        })
        if (trackProgress) this.steps += 1
      }

      // Register the resolved addresses with watchtower so the restored wallet
      // receives updates. Deliberately not awaited: this is best-effort and a
      // slow server must never hold up the restore. Each batch is bounded and
      // swallows its own errors, so nothing rejects in the background.
      for (let i = 0; i < walletInfo.length; i++) {
        this.subscribeRestoreAddressRange(
          walletTypes[i].wallet,
          walletInfo[i].lastAddressIndex,
          walletTypes[i].type
        )
      }

      return {
        walletInfo,
        xpubKeysInfo,
        walletHash: wallet.BCH.walletHash,
        // Chipnet wallets share the hash of their mainnet counterpart.
        walletHashes: [
          wallet.BCH.walletHash,
          wallet.SLP.walletHash,
        ],
      }
    },
    /**
     * Resolves the highest address index the server has seen for each imported
     * wallet. Used so a restored wallet never generates an address that was
     * already used (address reuse leaks spending history between payments).
     *
     * The lookup is bounded and best-effort: a timeout or network error falls
     * back to 0 for that wallet rather than blocking the restore. The index only
     * covers addresses this server has already seen; a seed used in another app
     * still needs an exhaustive scan before its history is complete.
     *
     * @param {Array<{wallet: Object, type: string, isChipnet: boolean}>} walletTypes
     * @returns {Promise<number[]>} last address index per entry of walletTypes
     */
    async getRestoreLastAddressIndices (walletTypes, timeoutMs = RESTORE_INDEX_LOOKUP_TIMEOUT_MS) {
      if (this.serverOnline === false) return walletTypes.map(() => 1)
      const results = await Promise.all(walletTypes.map(async ({ wallet: networkWallet, type, isChipnet }) => {
        try {
          const index = await withTimeout(
            networkWallet.getLastAddressIndex({ exclude_pos: true }),
            timeoutMs,
            'Last address index lookup timed out'
          )
          if (Number.isInteger(index) && index >= 0) return index
          return 0
        } catch (error) {
          console.warn(`[Restore] Could not resolve last address index for ${type} (chipnet: ${isChipnet}):`, error)
          return 0
        }
      }))

      // Receiving index 0/0 is reserved for message encryption, so a wallet with
      // no server-side history still starts at 1.
      return results.map(index => Math.max(1, index))
    },
    /**
     * Subscribes indices 0..lastAddressIndex of a restored wallet so watchtower
     * starts indexing them. Chunked because a large range in a single request
     * can exceed the API timeout. Failures are logged only: notifications and
     * history catch up on the next resubscribe pass.
     *
     * @param {Object} networkWallet
     * @param {number} lastAddressIndex
     * @param {'bch'|'slp'} [walletType]
     */
    async subscribeRestoreAddressRange (networkWallet, lastAddressIndex, walletType) {
      if (this.serverOnline === false) return
      const batchSize = 50
      const walletHash = networkWallet?.walletHash || 'unknown'
      let subscribedAny = false
      let scanFailed = false
      for (let start = 0; start <= lastAddressIndex; start += batchSize) {
        const count = Math.min(batchSize, lastAddressIndex - start + 1)
        try {
          const result = await networkWallet.scanAddresses({ startIndex: start, count })
          const rawResponses = result?.subscriptionResponses
          const responses = Array.isArray(rawResponses)
            ? rawResponses
            : (Array.isArray(rawResponses?.results) ? rawResponses.results : [])
          const responseError =
            responses.find(response => response?.error === 'address_already_owned')?.error ||
            responses.find(response => response?.error)?.error
          const subscriptionError =
            responseError ||
            result?.error?.response?.data?.error ||
            result?.error?.message ||
            result?.error ||
            null

          if (subscriptionError === 'address_already_owned') {
            if (!this._addressAlreadyOwnedWarned) this._addressAlreadyOwnedWarned = new Set()
            if (!this._addressAlreadyOwnedWarned.has(walletHash)) {
              this._addressAlreadyOwnedWarned.add(walletHash)
              if (!this._unmounted) {
                this.$q.notify({
                  type: 'warning',
                  message: this.$t(
                    'AddressAlreadyOwned',
                    {},
                    'This wallet\'s addresses are already registered to another Watchtower wallet. Balance and history may be incomplete until those addresses are released.'
                  ),
                  timeout: 10000
                })
              }
            }
          }

          if (!result?.success) {
            console.warn('[Restore] Address subscription failed:', subscriptionError)
            scanFailed = true
            break
          }

          if (responses.some(response => response?.success === true)) subscribedAny = true
        } catch (error) {
          console.warn('[Restore] Address subscription failed:', error)
          scanFailed = true
          break
        }
      }

      // v1 address-scan only subscribes address sets up to the highest one with
      // history. A brand-new wallet has none, so explicitly subscribe its
      // current address to create the Watchtower wallet row. A partially failed
      // scan also needs the fallback so higher addresses are not skipped.
      if (!subscribedAny || scanFailed) {
        try {
          const created = await networkWallet.getNewAddressSet?.(lastAddressIndex)
          if (!created) {
            console.warn('[Restore] Address subscription failed: no wallet row created')
            return
          }

          // The initial scan can miss history beyond its window. Discover and
          // subscribe it so creating the wallet row does not mask used addresses.
          let discovery = null
          try {
            discovery = await networkWallet.discoverAddresses?.({ gapLimit: 20, maxScans: 500 })
          } catch (discoveryError) {
            console.warn('[Restore] Address discovery failed:', discoveryError)
          }

          if (discovery?.hitScanLimit === true && !this._unmounted) {
            this.$q.notify({
              type: 'warning',
              message: this.$t(
                'ExhaustiveScanIncomplete',
                {
                  scanned: discovery.scanned,
                  total:
                    (discovery.discoveredReceiving?.length || 0) +
                    (discovery.discoveredChange?.length || 0)
                },
                'Address discovery reached its scan limit. Some addresses may still be unscanned.'
              ),
              timeout: 10000
            })
          }

          const isActiveNetwork =
            Boolean(networkWallet.isChipnet) ===
            Boolean(this.$store.getters['global/isChipnet'])
          const currentWalletHash = this.$store.getters['global/getWallet']('bch')?.walletHash
          if (
            walletType === 'bch' &&
            isActiveNetwork &&
            currentWalletHash === walletHash &&
            discovery?.success === true &&
            discovery.highestReceivingIndex >= 0
          ) {
            try {
              await this.$store.dispatch('global/loadWalletLastAddressIndex')
            } catch (indexError) {
              console.warn('[Restore] Failed to refresh last address index:', indexError)
            }
          }
        } catch (error) {
          console.warn('[Restore] Address subscription failed:', error)
        }
      }
    },
    async createReadOnlyWallets () {
      const { ReadOnlyWallet } = await import('src/lib/readonly-wallet')

      const cleanedXpub = (this.xpub || '').trim()
      const walletName = this.walletName && !isWalletNameTaken(this.walletName)
        ? this.walletName
        : nextReadOnlyWalletName()
      const walletConfig = {
        name: walletName,
        xpub: cleanedXpub,
        masterFingerprint: (this.masterFingerprint || '').trim(),
        derivationPath: this.readOnlyDerivationPath || undefined,
        networks: {
          mainnet: {},
          chipnet: {}
        }
      }

      const mainnetWallet = new ReadOnlyWallet(walletConfig, { network: 'mainnet' })
      const chipnetWallet = new ReadOnlyWallet(walletConfig, { network: 'chipnet' })

      // Discover and subscribe the initial range on the active network only.
      // The inactive network is initialized lazily when the user switches to
      // it, avoiding a cross-network request while the user is on mainnet.
      const activeNetwork = this.$store.getters['global/isChipnet']
        ? 'chipnet'
        : 'mainnet'
      const subscriptions = await Promise.allSettled([
        activeNetwork === 'mainnet' ? mainnetWallet.bootstrapWallet('mainnet') : null,
        activeNetwork === 'chipnet' ? chipnetWallet.bootstrapWallet('chipnet') : null
      ])
      const subscriptionNetworks = ['mainnet', 'chipnet']
      subscriptions.forEach((result, index) => {
        if (result.status === 'rejected') {
          const network = subscriptionNetworks[index]
          console.error('[ReadOnlyWallet] Failed to subscribe addresses:', result.reason)
          this.$q.notify({
            type: 'warning',
            message: this.$t(
              'ReadOnlyAddressSubscriptionFailed',
              { network },
              'Failed to subscribe {network} addresses. Some balances or history may be missing.'
            ),
            timeout: 8000
          })
        }
      })

      const mainnetResult = subscriptions[0].status === 'fulfilled'
        ? subscriptions[0].value
        : null
      const chipnetResult = subscriptions[1].status === 'fulfilled'
        ? subscriptions[1].value
        : null

      const incompleteResult = [mainnetResult, chipnetResult].find(result =>
        result && result.success === true && (result.complete === false || result.hitScanLimit === true)
      )
      if (incompleteResult) {
        this.$q.notify({
          type: 'warning',
          message: this.$t(
            'ReadOnlyAddressScanIncomplete',
            {},
            'Address discovery was incomplete; some addresses may be missing. Run a full rescan from Wallet Info.'
          ),
          timeout: 8000
        })
      }

      const mainnetReceivingIndex = Number.isInteger(mainnetResult?.highestReceivingIndex)
        ? mainnetResult.highestReceivingIndex
        : (mainnetWallet.networks?.mainnet?.lastUsedDepositAddressIndex ?? -1)
      const mainnetChangeIndex = Number.isInteger(mainnetResult?.highestChangeIndex)
        ? mainnetResult.highestChangeIndex
        : (mainnetWallet.networks?.mainnet?.lastUsedChangeAddressIndex ?? -1)
      const chipnetReceivingIndex = Number.isInteger(chipnetResult?.highestReceivingIndex)
        ? chipnetResult.highestReceivingIndex
        : (chipnetWallet.networks?.chipnet?.lastUsedDepositAddressIndex ?? -1)
      const chipnetChangeIndex = Number.isInteger(chipnetResult?.highestChangeIndex)
        ? chipnetResult.highestChangeIndex
        : (chipnetWallet.networks?.chipnet?.lastUsedChangeAddressIndex ?? -1)

      const lastAddressIndexMainnet = Math.max(mainnetReceivingIndex + 1, 0)
      const lastChangeIndexMainnet = Math.max(mainnetChangeIndex + 1, 0)
      const lastAddressIndexChipnet = Math.max(chipnetReceivingIndex + 1, 0)
      const lastChangeIndexChipnet = Math.max(chipnetChangeIndex + 1, 0)
      const addressSetMainnet = mainnetWallet.getAddressSet(lastAddressIndexMainnet, 'mainnet')
      const changeAddressSetMainnet = mainnetWallet.getAddressSet(lastChangeIndexMainnet, 'mainnet')
      const addressSetChipnet = chipnetWallet.getAddressSet(lastAddressIndexChipnet, 'chipnet')
      const changeAddressSetChipnet = chipnetWallet.getAddressSet(lastChangeIndexChipnet, 'chipnet')

      const bchWalletHash = mainnetWallet.walletHashFor('mainnet')
      const chipnetWalletHash = chipnetWallet.walletHashFor('chipnet')
      const derivationPath = mainnetWallet.derivationPath

      const walletStructure = {
        bch: {
          walletHash: bchWalletHash,
          derivationPath: derivationPath,
          xPubKey: cleanedXpub,
          lastAddress: addressSetMainnet.receiving,
          lastChangeAddress: changeAddressSetMainnet.change,
          lastAddressIndex: lastAddressIndexMainnet
        },
        slp: {
          walletHash: '',
          derivationPath: '',
          xPubKey: '',
          lastAddress: '',
          lastChangeAddress: '',
          lastAddressIndex: -1
        }
      }

      const chipnetStructure = {
        bch: {
          walletHash: chipnetWalletHash,
          derivationPath: derivationPath,
          xPubKey: cleanedXpub,
          lastAddress: addressSetChipnet.receiving,
          lastChangeAddress: changeAddressSetChipnet.change,
          lastAddressIndex: lastAddressIndexChipnet
        },
        slp: {
          walletHash: '',
          derivationPath: '',
          xPubKey: '',
          lastAddress: '',
          lastChangeAddress: '',
          lastAddressIndex: -1
        }
      }

      const vaultEntry = {
        wallet: walletStructure,
        chipnet: chipnetStructure,
        name: walletName,
        readOnly: mainnetWallet.toJSON(),
        settings: {
          isReadOnly: true
        }
      }

      // Reuse an existing entry with the same walletHash if present
      const existingVault = this.$store.getters['global/getVault']
      const existingIndex = existingVault.findIndex(v => {
        if (!v || v.deleted) return false
        const existingHash = v?.wallet?.bch?.walletHash
        const normalizedExisting = existingHash ? String(existingHash).trim() : null
        return normalizedExisting && normalizedExisting === String(bchWalletHash).trim()
      })

      if (existingIndex !== -1) {
        this.walletIndex = existingIndex
        this.$store.commit('global/updateWalletSnapshot', {
          index: existingIndex,
          walletSnapshot: walletStructure,
          chipnetSnapshot: chipnetStructure,
          name: existingVault[existingIndex]?.name || this.walletName || 'Read-Only Wallet',
          deleted: false
        })
        this.$store.commit('global/updateWalletSettings', {
          index: existingIndex,
          settings: vaultEntry.settings
        })
        this.$store.commit('global/updateReadOnlyWalletConfig', {
          index: existingIndex,
          config: vaultEntry.readOnly
        })
        this.$store.commit('global/updateWalletIndex', existingIndex)
        this.$store.commit('global/updateCurrentWallet', existingIndex)
        this.$store.commit('assets/updatedCurrentAssets', existingIndex)
        this.newWalletHash = bchWalletHash
        return
      }

      // Create a new vault entry
      this.$store.commit('global/updateVault', vaultEntry)
      const vaultLengthAfter = this.$store.getters['global/getVault'].length
      const newWalletIndex = vaultLengthAfter - 1
      this.walletIndex = newWalletIndex
      this.$store.commit('global/updateWalletSettings', {
        index: newWalletIndex,
        settings: vaultEntry.settings
      })
      this.$store.commit('global/updateWalletIndex', newWalletIndex)
      this.$store.commit('global/updateCurrentWallet', newWalletIndex)

      // Initialize assets vault entry to prevent errors
      const assetsVault = this.$store.getters['assets/getRemovedAssetIds']
      if (!assetsVault[newWalletIndex]) {
        const emptyAssets = getAllAssets(initialAssetState())
        emptyAssets.removedAssetIds = []
        this.$store.commit('assets/updateVault', {
          index: newWalletIndex,
          asset: emptyAssets
        })
      }
      this.$store.commit('assets/updatedCurrentAssets', newWalletIndex)

      this.newWalletHash = bchWalletHash
    },
    initializeVaultEntryForRestore (wallet = new Wallet(this.mnemonic), snapshot = this.newWalletSnapshot, options = {}) {
      assertVaultRestoreCommitAllowed(options)
      // Create vault entry for restore flow using wallet data from createWallets()
      // This allows settings to be saved during step 3
      const walletHash = wallet.BCH.walletHash
      
      // Build wallet structure from newWalletSnapshot
      const walletStructure = {
        bch: null,
        slp: null
      }
      
      const chipnetStructure = {
        bch: null,
        slp: null
      }
      
      // Populate wallet structure from newWalletSnapshot
      snapshot.walletInfo.forEach(walletInfo => {
        if (walletInfo.type === 'bch') {
          if (walletInfo.isChipnet) {
            chipnetStructure.bch = {
              walletHash: walletInfo.walletHash,
              derivationPath: walletInfo.derivationPath,
              xPubKey: '',
              lastAddress: walletInfo.lastAddress,
              lastChangeAddress: walletInfo.lastChangeAddress,
              lastAddressIndex: walletInfo.lastAddressIndex
            }
          } else {
            walletStructure.bch = {
              walletHash: walletInfo.walletHash,
              derivationPath: walletInfo.derivationPath,
              xPubKey: '',
              lastAddress: walletInfo.lastAddress,
              lastChangeAddress: walletInfo.lastChangeAddress,
              lastAddressIndex: walletInfo.lastAddressIndex
            }
          }
        } else if (walletInfo.type === 'slp') {
          if (walletInfo.isChipnet) {
            chipnetStructure.slp = {
              walletHash: walletInfo.walletHash,
              derivationPath: walletInfo.derivationPath,
              xPubKey: '',
              lastAddress: walletInfo.lastAddress,
              lastChangeAddress: walletInfo.lastChangeAddress,
              lastAddressIndex: walletInfo.lastAddressIndex
            }
          } else {
            walletStructure.slp = {
              walletHash: walletInfo.walletHash,
              derivationPath: walletInfo.derivationPath,
              xPubKey: '',
              lastAddress: walletInfo.lastAddress,
              lastChangeAddress: walletInfo.lastChangeAddress,
              lastAddressIndex: walletInfo.lastAddressIndex
            }
          }
        }
        // Legacy network-specific wallet type removed
      })
      
      // Populate xPubKeys from newWalletSnapshot
      snapshot.xpubKeysInfo.forEach(xPubInfo => {
        if (xPubInfo.type === 'bch') {
          if (xPubInfo.isChipnet && chipnetStructure.bch) {
            chipnetStructure.bch.xPubKey = xPubInfo.xPubKey
          } else if (walletStructure.bch) {
            walletStructure.bch.xPubKey = xPubInfo.xPubKey
          }
        } else if (xPubInfo.type === 'slp') {
          if (xPubInfo.isChipnet && chipnetStructure.slp) {
            chipnetStructure.slp.xPubKey = xPubInfo.xPubKey
          } else if (walletStructure.slp) {
            walletStructure.slp.xPubKey = xPubInfo.xPubKey
          }
        }
      })
      
      // Ensure all required structures exist (fallback to minimal if missing)
      if (!walletStructure.bch) {
        walletStructure.bch = {
          walletHash: wallet.BCH.walletHash,
          derivationPath: wallet.BCH.derivationPath,
          xPubKey: '',
          lastAddress: '',
          lastChangeAddress: '',
          lastAddressIndex: -1
        }
      }
      if (!walletStructure.slp) {
        walletStructure.slp = {
          walletHash: wallet.SLP.walletHash,
          derivationPath: wallet.SLP.derivationPath,
          xPubKey: '',
          lastAddress: '',
          lastChangeAddress: '',
          lastAddressIndex: -1
        }
      }
      // Legacy network-specific wallet structure removed
      if (!chipnetStructure.bch) {
        chipnetStructure.bch = {
          walletHash: wallet.BCH_CHIP.walletHash,
          derivationPath: wallet.BCH_CHIP.derivationPath,
          xPubKey: '',
          lastAddress: '',
          lastChangeAddress: '',
          lastAddressIndex: -1
        }
      }
      if (!chipnetStructure.slp) {
        chipnetStructure.slp = {
          walletHash: wallet.SLP_TEST.walletHash,
          derivationPath: wallet.SLP_TEST.derivationPath,
          xPubKey: '',
          lastAddress: '',
          lastChangeAddress: '',
          lastAddressIndex: -1
        }
      }
      
      const vaultEntry = {
        wallet: walletStructure,
        chipnet: chipnetStructure,
        name: ''
      }
      
      // Check if this walletHash already exists in the vault (exact match only)
      // Only reuse entry if it's the exact same wallet, never reuse incomplete entries
      const existingVault = this.$store.getters['global/getVault']
      const newWalletHash = walletStructure.bch.walletHash
      
      // Check for exact walletHash match across the ENTIRE vault
      const existingIndex = existingVault.findIndex((v, idx) => {
        if (!v || v.deleted) return false
        const existingHash = v?.wallet?.bch?.walletHash
        const normalizedExisting = existingHash ? String(existingHash).trim() : null
        const normalizedNew = newWalletHash ? String(newWalletHash).trim() : null
        return normalizedExisting && normalizedNew && normalizedExisting === normalizedNew
      })
      
      const mergeSlot = (incoming, existing) => {
        if (!existing) return incoming
        const existingIdx = Number.isInteger(existing.lastAddressIndex) ? existing.lastAddressIndex : -1
        const incomingIdx = Number.isInteger(incoming.lastAddressIndex) ? incoming.lastAddressIndex : -1
        if (existingIdx > incomingIdx) {
          return {
            ...incoming,
            lastAddress: existing.lastAddress || incoming.lastAddress,
            lastChangeAddress: existing.lastChangeAddress || incoming.lastChangeAddress,
            lastAddressIndex: existingIdx
          }
        }
        return incoming
      }
      
      if (existingIndex !== -1) {
        // Found exact match - this is the same wallet, reuse the entry
        const existingEntry = existingVault[existingIndex]
        vaultEntry.wallet.bch = mergeSlot(vaultEntry.wallet.bch, existingEntry?.wallet?.bch)
        vaultEntry.wallet.slp = mergeSlot(vaultEntry.wallet.slp, existingEntry?.wallet?.slp)
        vaultEntry.chipnet.bch = mergeSlot(vaultEntry.chipnet.bch, existingEntry?.chipnet?.bch)
        vaultEntry.chipnet.slp = mergeSlot(vaultEntry.chipnet.slp, existingEntry?.chipnet?.slp)
        this.walletIndex = existingIndex
        this.$store.commit('global/updateWalletIndex', existingIndex)
        this.$store.commit('global/updateWalletSnapshot', {
          index: existingIndex,
          walletSnapshot: vaultEntry.wallet,
          chipnetSnapshot: vaultEntry.chipnet,
          name: existingEntry?.name || '',
          deleted: false // Ensure it's not deleted
        })
        this.$store.commit('global/updateCurrentWallet', existingIndex)
        
        // Initialize assets vault entry if needed
        const assetsVault = this.$store.getters['assets/getRemovedAssetIds']
        if (!assetsVault[existingIndex]) {
          const emptyAssets = getAllAssets(initialAssetState())
          emptyAssets.removedAssetIds = []
          this.$store.commit('assets/updateVault', {
            index: existingIndex,
            asset: emptyAssets
          })
        }
        // Always point the active asset state at this wallet, even when the
        // assets vault entry already existed.
        this.$store.commit('assets/updatedCurrentAssets', existingIndex)
        return existingIndex
      }
      
      // No existing match found - create new entry
      this.$store.commit('global/updateVault', vaultEntry)
      const vaultLengthAfter = this.$store.getters['global/getVault'].length
      const newWalletIndex = vaultLengthAfter - 1
      this.walletIndex = newWalletIndex
      this.$store.commit('global/updateWalletIndex', newWalletIndex)
      this.$store.commit('global/updateCurrentWallet', newWalletIndex)
      
      // Initialize assets vault entry
      const emptyAssets = getAllAssets(initialAssetState())
      emptyAssets.removedAssetIds = []
      this.$store.commit('assets/updateVault', {
        index: newWalletIndex,
        asset: emptyAssets
      })
      this.$store.commit('assets/updatedCurrentAssets', newWalletIndex)
      return newWalletIndex
    },
    choosePreferedSecurity () {
      this.checkFingerprintAuthEnabled()
    },
    checkFingerprintAuthEnabled () {
      NativeBiometric.isAvailable()
        .then(result => {
          if (result.isAvailable !== false) {
            this.securityOptionDialogStatus = 'show'
          } else {
            this.pinDialogAction = 'SET UP'
            this.$store.commit('global/setPreferredSecurity', 'pin')
          }
        },
        (error) => {
          this.pinDialogAction = 'SET UP'
          this.$store.commit('global/setPreferredSecurity', 'pin')
          console.log('Implementation error: ', error)
        })
    },
    verifyBiometric () {
      // Prevent multiple calls
      if (this.isRedirecting) return
      
      // Authenticate using biometrics before logging the user in
      NativeBiometric.verifyIdentity({
        reason: this.$t('NativeBiometricReason1'),
        title: this.$t('SecurityAuthentication'),
        subtitle: this.$t('NativeBiometricSubtitle'),
        description: ''
      })
        .then(() => {
          // Authentication successful
          console.log('Successful fingerprint credential')
          // Redirect immediately; wallet creation continues in background
          this.saveAndRedirect()
        },
        (error) => {
          // Failed to authenticate
          console.log('Verification error: ', error)
          if (error.message.includes('Cancel') || error.message.includes('Authentication cancelled')) {
            console.error(error)
            // Reset flag on cancellation to allow retry
            this.isRedirecting = false
          } else {
            // Only retry if not already redirecting
            if (!this.isRedirecting) {
              this.verifyBiometric()
            }
          }
        }
        )
    },
    setPreferredSecurity (auth) {
        this.$store.commit('global/setPreferredSecurity', auth)
      if (auth === 'pin') {
        this.pinDialogAction = 'SET UP'
      } else {
        this.verifyBiometric()
      }
    },
    executeActionTaken (action) {
      const vm = this
      // Prevent multiple calls
      if (vm.isRedirecting) return
      
      if (action === 'proceed') {
        // Redirect immediately after PIN setup; wallet creation continues in background
        vm.saveAndRedirect()
      } else {
        vm.pinDialogAction = ''
      }
    },
    setOpenThemeSelector () {
      if (this.isHongKong(this.currentCountry)) {
        this.choosePreferedSecurity()
      } else {
        this.openSettings = false
        this.openThemeSelector = true
      }
    },
    async goToStep3 () {
      // Save preferences before navigating to step 3
      // This ensures country, language, and currency settings from step 2 are persisted
      await this.$store.dispatch('global/saveWalletPreferences').catch(() => {
        // Silently fail if wallet hash doesn't exist yet
      })
      
      // Also save settings to vault for restore flow
      if (this.importSeedPhrase && this.restoreStep === 3) {
        const walletIndex = this.$store.getters['global/getWalletIndex']
        if (walletIndex >= 0) {
          this.$store.commit('global/updateWalletSettings', {
            index: walletIndex,
            settings: this.buildCurrentWalletSettings()
          })
        }
      }
      
      // Handle restore flow navigation
      if (this.importSeedPhrase && this.restoreStep === 3) {
        this.$router.push('/accounts/restore/step-4')
      } else {
        this.$router.push('/accounts/create/step-3')
      }
    },
    goToStep4 () {
      // Continue stays disabled while detection runs; ignore stray triggers too.
      if (this.step2Loading) return
      if (this.importSeedPhrase) {
        this.$router.push('/accounts/restore/step-4')
      } else {
        this.$router.push('/accounts/create/step-5')
      }
    },
    goToStep5 () {
      // Read-only wallets have no mnemonic, so PIN/biometric (keyed to the
      // mnemonic) is skipped entirely - finish registration right away.
      if (this.isReadOnlyWallet) {
        this.saveAndRedirect()
        return
      }
      if (this.importSeedPhrase) {
        this.$router.push('/accounts/restore/step-5')
      } else {
        this.$router.push('/accounts/create/step-6')
      }
    },

    setupSecurity (authType) {
      // Prevent multiple calls
      if (this.isRedirecting) return
      
      if (authType === 'pin') {
        this.pinDialogAction = 'SET UP'
        this.$store.commit('global/setPreferredSecurity', 'pin')
      } else if (authType === 'biometric' && this.isMobile) {
        this.$store.commit('global/setPreferredSecurity', 'biometric')
        this.verifyBiometric()
      }
    },
    async saveWalletName () {
      const walletIndex = this.$store.getters['global/getWalletIndex']
      const vault = this.$store.getters['global/getVault']
      
      if (walletIndex < 0 || !vault[walletIndex]) return
      
      const name = this.walletName?.trim() || 'Personal Wallet'
      
      try {
        const encryptedName = encryptWalletName(name, walletIndex)
        await this.$store.dispatch('global/updateWalletNameInPreferences', {
          walletName: encryptedName,
          walletIndex: walletIndex
        })
      } catch (error) {
        console.warn('Failed to save wallet name to server, saving locally only:', error)
      }
      
      this.$store.commit('global/updateWalletName', { name: name, index: walletIndex })
    },
    startStep2Detection () {
      // Disable Continue synchronously, before the next tick, so the user cannot
      // skip past the settings while detection is still pending.
      if (!this.step2Initialized) this.step2Loading = true
      return this.initializeStep2()
    },
    initializeStep2 () {
      // A second caller must not restart or clear step2Loading while detection is
      // running, otherwise it re-enables Continue mid-detection.
      if (this.step2DetectionPromise) return this.step2DetectionPromise
      // Prevent duplicate calls once detection has completed.
      if (this.step2Initialized) {
        this.step2Loading = false
        return Promise.resolve()
      }

      this.step2Initialized = true
      this.step2Loading = true

      const detection = this.detectStep2Preferences()
      // Continue stays disabled until detection settles. Bound the wait so a
      // stalled network call cannot block the user indefinitely.
      const bounded = withTimeout(
        detection,
        STEP2_DETECTION_TIMEOUT_MS,
        'Preference auto-detection timed out'
      )
        .catch(error => {
          console.error('[Step 2] Error initializing step 2:', error)
          // Reset flag so detection can be retried
          this.step2Initialized = false
        })
        .finally(() => {
          // Always re-enable Continue, even when detection failed or timed out
          this.step2Loading = false
        })

      this.step2DetectionPromise = bounded
      // Hold the guard until the underlying detection actually settles so a
      // timed-out run cannot overlap with a retry and clobber its results.
      detection
        .catch(() => {})
        .finally(() => {
          if (this.step2DetectionPromise === bounded) this.step2DetectionPromise = null
        })

      return bounded
    },
    async detectStep2Preferences () {
      // Auto-detect language and currency for step 2
      await this.$store.dispatch('market/updateSupportedCurrencies', {})
      const devicePrefs = await this.getDeviceLocalePreferences()
      const deviceRegion = devicePrefs?.regionCode
      const deviceLangs = Array.isArray(devicePrefs?.langs) ? devicePrefs.langs : []

      // Device-first: use region from device locale (when available) to pick default country/currency.
      let detectedCountry = null
      if (deviceRegion && Array.isArray(COUNTRIES)) {
        detectedCountry = COUNTRIES.find(c => String(c?.code || '').toUpperCase() === String(deviceRegion).toUpperCase()) || null
      }

      // IP fallback only when device locale doesn't provide enough data
      const ipGeoPreferences = (!detectedCountry || !detectedCountry?.currency)
        ? await this.getIPGeolocationPreferences()
        : { country: detectedCountry, currency: { symbol: detectedCountry.currency }, langs: deviceLangs }

      // set currency immediately (no timeout) and persist
      // Currency options have 'symbol' which is the currency code (e.g., "PHP", "USD")
      const currencyOptions = this.$store.getters['market/currencyOptions']
      // Match by symbol (which is the currency code like "PHP")
      const desiredCurrencySymbol = ipGeoPreferences?.currency?.symbol
      let currency = currencyOptions.find(o => o.symbol === desiredCurrencySymbol)
    
      // If currency not found in options, create it from geoip data
      if (!currency && desiredCurrencySymbol) {
        const desiredCurrencyName = ipGeoPreferences?.currency?.name || desiredCurrencySymbol
        const newCurrency = {
          symbol: desiredCurrencySymbol,
          name: desiredCurrencyName
        }
        // Add to currency options if not already there
        const updatedOptions = [...currencyOptions]
        if (!updatedOptions.some(c => c.symbol === newCurrency.symbol)) {
          updatedOptions.push(newCurrency)
          this.$store.commit('market/updateCurrencyOptions', updatedOptions)
        }
        // Get the currency reference from the store after updating (must be same reference for indexOf to work)
        const updatedCurrencyOptions = this.$store.getters['market/currencyOptions']
        currency = updatedCurrencyOptions.find(c => c.symbol === newCurrency.symbol)
      }
    
      if (currency?.symbol) {
        // Get the exact reference from state.currencyOptions (required for indexOf to work)
        // The mutation uses indexOf which compares by reference, not value
        const stateCurrencyOptions = this.$store.state.market.currencyOptions
        const currencyFromState = stateCurrencyOptions.find(c => c.symbol === currency.symbol)
      
        if (currencyFromState) {
          // Update currency in market store (must be exact reference from state array)
          this.$store.commit('market/updateSelectedCurrency', currencyFromState)
          // Also save to vault settings for wallet-specific storage
          this.$store.commit('global/saveWalletSetting', { key: 'currency', value: currencyFromState })
        } else {
          // Fallback: use mutation to set currency if not found in state options array
          console.warn('[Step 2] Currency not in state options array, using fallback mutation')
          this.$store.commit('market/setSelectedCurrency', currency)
          this.$store.commit('global/saveWalletSetting', { key: 'currency', value: currency })
        }
      } else {
        console.warn('[Step 2] Currency not found and could not be created for:', ipGeoPreferences.currency.symbol)
        console.warn('[Step 2] Available symbols:', currencyOptions.map(c => c.symbol))
      }
      this.currencySelectorRerender = true
    
      // Device-first language: use device locale languages; fall back to GeoIP languages
      const languageCodes = (deviceLangs?.length ? deviceLangs : (ipGeoPreferences.langs || ['en-us']))
    
      // Sort language codes (prefer codes with dashes, e.g., 'en-us' over 'en')
      languageCodes.sort((a, b) => {
        const aHasDash = a.includes('-') ? 0 : 1
        const bHasDash = b.includes('-') ? 0 : 1
        return aHasDash - bHasDash
      })
    
      // Find first matching supported language
      let selectedLangCode = 'en-us' // default fallback
      const supportedLanguageCodes = Object.keys(supportedLangsI18n)
      for (let languageCode of languageCodes) {
        // Try exact match first
        if (supportedLanguageCodes.includes(languageCode)) {
          selectedLangCode = languageCode
          break
        }
        // Try matching general language code (e.g., 'en' from 'en-ph')
        const generalLanguageCode = languageCode.replace(/-.*$/, '')
        const languageMatched = supportedLanguageCodes.find(langOption => {
          // Check if supported language starts with the general code (e.g., 'en-us' starts with 'en')
          return langOption.startsWith(generalLanguageCode + '-') || langOption === generalLanguageCode
        })
        if (languageMatched) {
          selectedLangCode = languageMatched
          break
        }
      }
    
      // Always set language during registration (step 2), regardless of vault state
      // The vault entry exists but settings should be updated
      if (selectedLangCode && supportedLangsI18n[selectedLangCode]) {
        this.setLanguage(selectedLangCode)
        // Also save to vault settings explicitly
        this.$store.commit('global/saveWalletSetting', { key: 'language', value: selectedLangCode })
      } else {
        console.warn('[Step 2] Invalid language code or not supported:', selectedLangCode)
      }
    
      // set country
      const countryToUse = detectedCountry || ipGeoPreferences.country
      this.$store.commit('global/setCountry', {
        country: countryToUse,
        denomination: 'BCH' // Default denomination, can be changed by user later
      })

      // persist preferences to avoid later overrides (e.g., refetchWalletPreferences)
      await this.$store.dispatch('global/saveWalletPreferences').catch(() => {})
    },
    async generateSeedPhrase () {
      if (this.mnemonic || this.walletCreationInProgress) return
      
      this.walletCreationInProgress = true
      this.walletCreationComplete = false
      this.walletCreationError = ''
      
      try {
        // Generate mnemonic
        const timeoutMs = 15000
        const result = await Promise.race([
          generateMnemonic(this.walletIndex),
          new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), timeoutMs))
        ])
        this.mnemonic = result
        
        // Create minimal vault entry immediately so settings can be saved during steps 2-4
        this.initializeVaultEntry()
        
        // Show shine effect briefly
        this.walletCreationComplete = true
        // Wait 3 seconds after mnemonic creation before proceeding
        setTimeout(() => {
          // Start wallet creation in background
          this.createWalletsInBackground()
          // Navigate to step 2
          this.$router.push('/accounts/create/step-2')
        }, 3000)
      } catch (error) {
        console.error('Error generating seed phrase:', error)
    this.walletCreationInProgress = false
    this.walletCreationError = this.$t('ErrorGeneratingSeedPhrase') || 'Failed to generate seed phrase. Please retry.'
      }
    },
    initializeVaultEntry () {
      // Create a minimal vault entry right after mnemonic generation
      // This allows settings to be saved during steps 2-4
      const wallet = new Wallet(this.mnemonic)
      const walletHash = wallet.BCH.walletHash
      this.newWalletHash = walletHash

      // Create minimal wallet structure with all wallet types (BCH, SLP)
      const minimalWallet = {
        bch: {
          walletHash: wallet.BCH.walletHash,
          derivationPath: wallet.BCH.derivationPath,
          xPubKey: '',
          lastAddress: '',
          lastChangeAddress: '',
          lastAddressIndex: -1
        },
        slp: {
          walletHash: wallet.SLP.walletHash,
          derivationPath: wallet.SLP.derivationPath,
          xPubKey: '',
          lastAddress: '',
          lastChangeAddress: '',
          lastAddressIndex: -1
        }
      }
      
      const minimalChipnet = {
        bch: {
          walletHash: wallet.BCH_CHIP.walletHash,
          derivationPath: wallet.BCH_CHIP.derivationPath,
          xPubKey: '',
          lastAddress: '',
          lastChangeAddress: '',
          lastAddressIndex: -1
        },
        slp: {
          walletHash: wallet.SLP_TEST.walletHash,
          derivationPath: wallet.SLP_TEST.derivationPath,
          xPubKey: '',
          lastAddress: '',
          lastChangeAddress: '',
          lastAddressIndex: -1
        }
      }
      
      // Create vault entry with minimal wallet data
      // Settings will be initialized by updateVault mutation
      const vaultEntry = {
        wallet: minimalWallet,
        chipnet: minimalChipnet,
        name: ''
        // Don't set settings here - let updateVault initialize it with defaults
      }
      
      // Check if this walletHash already exists in the vault (exact match only)
      // Only reuse entry if it's the exact same wallet, never reuse incomplete entries
      const existingVault = this.$store.getters['global/getVault']
      const newWalletHash = minimalWallet.bch.walletHash
      
      // Check for exact walletHash match across the ENTIRE vault
      const existingIndex = existingVault.findIndex((v, idx) => {
        if (!v || v.deleted) return false
        const existingHash = v?.wallet?.bch?.walletHash
        const normalizedExisting = existingHash ? String(existingHash).trim() : null
        const normalizedNew = newWalletHash ? String(newWalletHash).trim() : null
        return normalizedExisting && normalizedNew && normalizedExisting === normalizedNew
      })
      
      if (existingIndex !== -1) {
        // Found exact match - this is the same wallet, reuse the entry
        this.walletIndex = existingIndex
        this.$store.commit('global/updateWalletIndex', existingIndex)
        
        // Update the existing entry with the new wallet data using updateWalletSnapshot
        const existingEntry = existingVault[existingIndex]
        this.$store.commit('global/updateWalletSnapshot', {
          index: existingIndex,
          walletSnapshot: vaultEntry.wallet,
          chipnetSnapshot: vaultEntry.chipnet,
          name: existingEntry?.name || '',
          deleted: false // Ensure it's not deleted
        })
        
        // Update current wallet to load the updated data
        this.$store.commit('global/updateCurrentWallet', existingIndex)

        const existingAssetsVault = this.$store.getters['assets/getRemovedAssetIds']
        if (!existingAssetsVault[existingIndex]) {
          const emptyAssets = getAllAssets(initialAssetState())
          emptyAssets.removedAssetIds = []
          this.$store.commit('assets/updateVault', {
            index: existingIndex,
            asset: emptyAssets
          })
        }
        this.$store.commit('assets/updatedCurrentAssets', existingIndex)
        return
      }
      
      // Add to vault (this will initialize settings with defaults)
      this.$store.commit('global/updateVault', vaultEntry)
      
      // Get the index of the newly created wallet
      const vaultLengthAfter = this.$store.getters['global/getVault'].length
      const newWalletIndex = vaultLengthAfter - 1
      
      // Initialize assets vault entry for this wallet index to prevent errors
      // This ensures getRemovedAssetIds getter doesn't fail
      const assetsVault = this.$store.getters['assets/getRemovedAssetIds']
      if (!assetsVault[newWalletIndex]) {
        // Initialize with empty assets list
        const emptyAssets = getAllAssets(initialAssetState())
        // Add removedAssetIds property to match expected structure
        emptyAssets.removedAssetIds = []
        this.$store.commit('assets/updateVault', {
          index: newWalletIndex,
          asset: emptyAssets
        })
      }
      
      // Update wallet index to the newly created wallet
      this.$store.commit('global/updateWalletIndex', newWalletIndex)
      
      // Update current wallet to load settings structure
      this.$store.commit('global/updateCurrentWallet', newWalletIndex)
      
      // Update walletIndex in component
      this.walletIndex = newWalletIndex
      this.$store.commit('assets/updatedCurrentAssets', newWalletIndex)
    },
    async createWalletsInBackground () {
      // This runs in background - no UI updates needed
      const vm = this
      const wallet = new Wallet(vm.mnemonic)
      const walletTypes = [
        { wallet: wallet.BCH, type: 'bch', isChipnet: false },
        { wallet: wallet.BCH_CHIP, type: 'bch', isChipnet: true },
        { wallet: wallet.SLP, type: 'slp', isChipnet: false },
        { wallet: wallet.SLP_TEST, type: 'slp', isChipnet: true },
      ]

      vm.newWalletSnapshot.walletInfo = []
      vm.newWalletSnapshot.xpubKeysInfo = []

      for (const { wallet: networkWallet, type, isChipnet } of walletTypes) {
        // Derive locally; never block wallet creation on a watchtower response.
        const addresses = await networkWallet.getAddressSetAt(0)
        const walletTypeInfo = {
          isChipnet,
          type,
          walletHash: networkWallet.walletHash,
          derivationPath: networkWallet.derivationPath,
          lastAddress: addresses.receiving,
          lastChangeAddress: addresses.change,
          lastAddressIndex: 0,
        }

        if (vm.isVaultEmpty) vm.$store.commit('global/updateWallet', walletTypeInfo)
        else vm.newWalletSnapshot.walletInfo.push(walletTypeInfo)

        const xPubInfo = {
          isChipnet,
          type,
          xPubKey: await networkWallet.getXPubKey()
        }

        if (vm.isVaultEmpty) vm.$store.commit('global/updateXPubKey', xPubInfo)
        else vm.newWalletSnapshot.xpubKeysInfo.push(xPubInfo)
      }

      // Best-effort address registration; failures only cost notifications.
      await Promise.all(walletTypes.map(({ wallet: networkWallet }) =>
        networkWallet.getNewAddressSet(0).catch(error => {
          console.warn('[Create] Address subscription failed:', error)
        })
      ))


      // BCH_CHIP/SLP_TEST report the same hash as their mainnet counterparts
      // (the hash has no network component), so list each wallet once.
      const walletHashes = [
        wallet.BCH.walletHash,
        wallet.SLP.walletHash,
      ]
      // Additive on purpose: the new wallet is not in the vault yet, so this
      // list is not the device's complete set and must not prune anything.
      this.$pushNotifications?.subscribe?.(walletHashes, true)
      this.newWalletHash = wallet.BCH.walletHash
      
      // Mark wallet creation as complete
      this.walletCreationComplete = true
    },
    onInputEnter (inputArray) {
      if (inputArray.indexOf('') === -1) {
        this.seedPhraseBackup = inputArray.join(' ')
      }
      this.invalidWordIndices = this.getInvalidWordIndices(inputArray)
    },
    async promptEnablePushNotification() {
      await this.$pushNotifications.isPushNotificationEnabled().catch(console.log)
      if (!this.$pushNotifications.isEnabled) {
        await this.$pushNotifications.openPushNotificationsSettingsPrompt({
          message: 'Enable push notifications to receive updates from the app',
        }).catch(console.log)
      }
    },
    onChangeAuthenticationPhase (isShard) {
      this.authenticationPhase = isShard ? 'shards' : 'backup-phrase'
      // Navigate to step-2 for seed phrase entry
      if (this.restoreStep === 1) {
        this.$router.push('/accounts/restore/step-2')
      }
    },
    onProceedToNextStep () {
      // Handle restore flow navigation
      if (this.importSeedPhrase && this.restoreStep > 0) {
        // Navigate to settings step (step-3)
        this.$router.push('/accounts/restore/step-3')
        return
      }
      
      this.steps = this.totalSteps
      this.authenticationPhase = 'options'

      // if (!this.importSeedPhrase) {
      //   if (!this.moveToReferral) this.moveToReferral = true
      //   else {
      //     this.moveToReferral = false
      //     this.openSettings = true
      //   }
      // } else this.openSettings = true
      this.openSettings = true
    },
    onValidatedQrs (seedPhrase) {
      this.seedPhraseBackup = seedPhrase
    },
    async getIPGeolocationPreferences() {
      const result = {
        country: {
          name: 'United States',
          code: 'US'
        },
        currency: {
          symbol: 'USD',
          name: 'United States Dollar'
        },
        langs: ['en-us'],
      }

      const apiKey = process.env.IPGEO_API_KEY
      const url = `https://api.ipgeolocation.io/ipgeo?apiKey=${apiKey}`
      let response
      try {
        response = await this.$axios.get(url)
      } catch (error) {
        console.error('[GeoIP] Error fetching geoip data:', error)
        // Return default values if API call fails
        return result
      }

      if (response?.data?.country_name) {
        result.country = {
          name: response.data.country_name,
          code: response.data.country_code2
        }
      } else {
        console.warn('[GeoIP] No country_name in response')
      }

      if (response?.data?.currency?.code) {
        result.currency = {
          symbol: response.data.currency.code, // Store code as symbol (e.g., "PHP")
          name: response.data.currency.name
        }
      } else {
        console.warn('[GeoIP] No currency.code in response:', response?.data?.currency)
      }

      if (typeof response?.data?.languages === 'string' && response?.data?.languages) {
        // Split languages and normalize
        let langs = response.data.languages.toLowerCase().split(',').map(lang => lang.trim())
        
        // Map language codes to supported codes
        // "fil" (Filipino) maps to "tl" (Tagalog) in the app
        langs = langs.map(lang => {
          if (lang === 'fil') return 'tl'
          return lang
        })
        
        result.langs = langs
      } else {
        console.warn('[GeoIP] No languages in response:', response?.data?.languages)
      }
      
      return result
    },
    async getDeviceLocalePreferences () {
      // Best-effort device locale extraction for language + region.
      // This does NOT require network and respects user device settings.
      let tag = null
      let code = null

      try {
        const res = await Device.getLanguageTag?.()
        tag = res?.value
      } catch (_) {}

      // getLanguageCode is known to be flaky on some iOS versions; keep it best-effort.
      try {
        const res = await Device.getLanguageCode?.()
        code = res?.value
      } catch (_) {}

      const langs = []
      const pushLang = (v) => {
        if (!v) return
        const normalized = String(v).toLowerCase().replace('_', '-').trim()
        if (!normalized) return
        // Map language codes to supported codes
        if (normalized === 'fil') {
          langs.push('tl')
          return
        }
        if (normalized === 'zh') {
          langs.push('zh-cn')
          return
        }
        langs.push(normalized)
      }

      // Prefer browser-provided list when available (web + Capacitor webview)
      try {
        const navLangs = Array.isArray(navigator?.languages) ? navigator.languages : []
        navLangs.forEach(pushLang)
        pushLang(navigator?.language)
      } catch (_) {}

      pushLang(tag)
      pushLang(code)

      // De-duplicate while preserving order
      const deduped = []
      for (const l of langs) {
        if (!deduped.includes(l)) deduped.push(l)
      }

      // Extract region from language tag (e.g., "es-ES", "ar-OM", "zh-Hant-HK")
      const regionCode = (() => {
        const raw = String(tag || navigator?.language || '').replace('_', '-')
        const parts = raw.split('-').filter(Boolean)
        // Look for a 2-letter region subtag
        const region = parts.find(p => /^[a-zA-Z]{2}$/.test(p))
        return region ? region.toUpperCase() : null
      })()

      return { langs: deduped, regionCode }
    },
    resolveDeviceLangCode() {
      // Getting language code from device seems to be crashing in iOS 17.x
      // we just default to english for iOS for now
      if (this.$q.platform.is.ios) return 'en-us'
      return Device.getLanguageCode()
        .then(result => {
          const code = result.value.toLowerCase()

          /**
          *  https://capacitorjs.com/docs/apis/device#getlanguagecoderesult
          *  Since Device.getLanguageCode() returns a two-char language code,
          *  we set chinese default to "zh-cn" (Chinese - Simplified)
          */
          if (code === 'zh') return `zh-cn`
 
          return code
        })
        .catch(error => {
          console.error(error)
          return 'en-us'
        })
    },
    setLanguage(languageCode) {
      if (!supportedLangsI18n[languageCode]) return
      this.$i18n.locale = languageCode
      this.$store.commit('global/setLanguage', languageCode)
    },
    onMnemonicVerified (value) {
      this.mnemonicVerified = value
    },
    onOpenSettings (value) {
      this.openSettings = value
      // this.moveToReferral = value
    },
    // Animation methods
    onLogoEnter (el, done) {
      // Start with empty page - logo appears first with bounce effect
      el.style.opacity = '0'
      el.style.transform = 'scale(0.8) translateY(-20px)'
      
      setTimeout(() => {
        el.style.transition = 'all 0.6s cubic-bezier(0.34, 1.56, 0.64, 1)'
        
        requestAnimationFrame(() => {
          el.style.opacity = '1'
          el.style.transform = 'scale(1) translateY(0)'
        })
        
        setTimeout(done, 600)
      }, 100)
    },
    onWelcomeEnter (el, done) {
      const delay = 300
      setTimeout(() => {
        el.style.opacity = '0'
        el.style.transform = 'translateY(20px)'
        el.style.transition = 'all 0.5s cubic-bezier(0.25, 0.46, 0.45, 0.94)'
        
        requestAnimationFrame(() => {
          el.style.opacity = '1'
          el.style.transform = 'translateY(0)'
        })
        
        setTimeout(done, 500)
      }, delay)
    },
    onButtonEnter (el, done) {
      const delayValue = el.style.getPropertyValue('--delay') || '0.4s'
      const delay = parseFloat(delayValue.replace('s', '')) * 1000
      setTimeout(() => {
        el.style.opacity = '0'
        el.style.transform = 'translateY(30px) scale(0.95)'
        el.style.transition = 'all 0.5s cubic-bezier(0.25, 0.46, 0.45, 0.94)'
        
        // Ensure icons inside are visible
        const icons = el.querySelectorAll('.q-icon')
        icons.forEach(icon => {
          icon.style.opacity = '1'
          icon.style.visibility = 'visible'
          icon.style.display = 'block'
        })
        
        requestAnimationFrame(() => {
          el.style.opacity = '1'
          el.style.transform = 'translateY(0) scale(1)'
        })
        
        setTimeout(done, 500)
      }, delay)
    },
    onBackButtonEnter (el, done) {
      const delay = 700
      setTimeout(() => {
        el.style.opacity = '0'
        el.style.transition = 'opacity 0.4s ease'
        
        requestAnimationFrame(() => {
          el.style.opacity = '1'
        })
        
        setTimeout(done, 400)
      }, delay)
    }
  },
  async mounted () {
    this.checkNativeRecoveryCandidates()
    this.isOnboarding = this.isVaultEmpty
    
    // Check subscription status on mount to enable/disable buttons
    // Force refresh to ensure we fetch fresh LIFT token balance from the server
    // This ensures the computed property has the correct values
    try {
      await this.$store.dispatch('subscription/checkSubscriptionStatus', true)
      this.subscriptionChecked = true
      // Force reactivity update to refresh computed property
      this.$nextTick(() => {
        this.$forceUpdate()
      })

      // If user loads the base /accounts view and wallet creation is blocked by tier limits,
      // show the tier-aware prompt immediately (Free→Plus, Plus→Max coming soon).
      const isOnBaseAccountsPage = this.$route.path === '/accounts' || this.$route.path === '/accounts/'
      const isOnMainView = this.mnemonic.length === 0 && this.importSeedPhrase === false && this.steps === -1
      if (isOnBaseAccountsPage && isOnMainView) {
        await ensureCanPerformActionWithDeps(
          { $q: this.$q, $store: this.$store },
          'wallets',
          { darkMode: this.darkMode, forceRefresh: false }
        )
      }
    } catch (error) {
      console.error('Error checking subscription status:', error)
      this.subscriptionChecked = true // Set to true even on error to prevent blocking
    }

    // Check if we're on a step route and initialize wallet creation if needed
    if (this.$route.path.startsWith('/accounts/create/step-') && this.steps === -1 && !this.importSeedPhrase) {
      this.steps = 0
    }
    
    // Check if we're on a restore route and initialize restore flow if needed
    if (this.$route.path.startsWith('/accounts/restore/step-')) {
      this.importSeedPhrase = true
      if (this.restoreStep === 1) {
        this.authenticationPhase = 'options'
      } else if (this.restoreStep === 2) {
        // Preserve authenticationPhase if already set, otherwise default to 'backup-phrase'
        const phase = this.$route.query?.phase
        const returningFromScan = Boolean(sessionStorage.getItem('readonly-bsms-scan'))
        if (phase === 'xpub' || returningFromScan) {
          this.authenticationPhase = 'xpub'
        } else if (!this.authenticationPhase || this.authenticationPhase === 'options') {
          this.authenticationPhase = 'backup-phrase'
        }
        this.applyScannedReadonlyDescriptor()
      }
    }

    if (this.recreate) {
      this.mnemonic = await getMnemonic(0).catch(() => null) || ''
      if (this.mnemonic.split(" ").length === 12) {
        this.steps = 0
      }
      this.$store.state.global.vault = []
    }

    // get walletIndex
    this.walletIndex = this.isVaultEmpty ? 0 : this.$store.getters['global/getVault'].length

    // Note: Auto-detection moved to step 2 initialization (initializeStep2 method)
    
    // Server status is checked globally in App.vue
    // Use global connectivity status as proxy for server availability
    this.serverOnline = this.$store.getters['global/getConnectivityStatus']

    // If user lands directly on step-1, ensure generation starts
    if (this.currentStep === 1 && !this.mnemonic && !this.importSeedPhrase) {
      this.$nextTick(() => this.generateSeedPhrase())
    }
    
    // If user lands directly on step-3, ensure geoip call happens
    if (this.currentStep === 3 && !this.importSeedPhrase) {
      this.startStep2Detection().catch(error => {
        console.error('[Step 3] Unhandled error in initializeStep2:', error)
      })
    }
    
    // If user lands directly on restore step-3, ensure geoip call happens
    if (this.restoreStep === 3) {
      this.startStep2Detection().catch(error => {
        console.error('[Step 2] Unhandled error in initializeStep2:', error)
      })
    }
  },
  beforeUnmount () {
    this._unmounted = true
    this.nativeRecoveryCheckId += 1
    // Drop the seed phrase and backup phrase references so they can be garbage collected
    this.mnemonic = ''
    this.seedPhraseBackup = null
  }
}
</script>

<style lang="scss">
[v-cloak] {
  display: none;
}

.send-option-card {
  width: 100%;
  padding: 16px;
  border-radius: 16px;
  transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);

  &:hover {
    transform: translateY(-2px);
    box-shadow: 0 8px 16px rgba(0, 0, 0, 0.12);
  }
}

.send-option-header {
  display: flex;
  align-items: flex-start;
  gap: 12px;
}

.send-option-title {
  flex: 1;
}

.scan-option-btn {
  border-radius: 12px;
  min-height: 100px;
  transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);

  &:hover {
    transform: translateY(-2px);
    box-shadow: 0 4px 12px rgba(0, 0, 0, 0.12);
  }

  &:active {
    transform: translateY(0);
  }
}
/* Use the same main background as wallet home page */
.pt-wallet {
  width: 100%;
  min-height: calc(100vh - 152px);
  border-top-left-radius: 22px;
  border-top-right-radius: 22px;
  background-color: #F9F8FF;
  padding-top: 28px !important;
}
.font-lg {
  font-size: 20px;
}
.pt-internet-required {
  text-align: center;
  width: 100%;
  font-size: 24px;
  padding: 30px;
  color: gray;
}
// Minimal Glassmorphic Styles
.minimal-wallet-container {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  min-height: calc(100vh - 120px);
  padding: 40px 20px;
  max-width: 480px;
  margin: 0 auto;
  position: relative;
  
  @media (max-width: 768px) {
    padding-top: 40px;
  }
}

.logo-section {
  margin-bottom: 48px;
  text-align: center;
  opacity: 0;
  transform: scale(0.8) translateY(-20px);
}

.logo-glass-circle {
  width: 90px;
  height: 90px;
  margin: 0 auto;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  backdrop-filter: blur(20px);
  -webkit-backdrop-filter: blur(20px);
  padding: 20px;
  transition: all 0.3s ease;
  
  &.dark {
    background: rgba(255, 255, 255, 0.08);
    border: 1px solid rgba(255, 255, 255, 0.12);
    box-shadow: 0 8px 32px rgba(0, 0, 0, 0.2);
  }
  
  &.light {
    background: rgba(255, 255, 255, 0.4);
    border: 1px solid rgba(255, 255, 255, 0.5);
    box-shadow: 0 8px 32px rgba(0, 0, 0, 0.08);
  }
}

.logo-image {
  width: 100%;
  height: auto;
  object-fit: contain;
}

.content-section {
  width: 100%;
  max-width: 400px;
  margin: 0 auto;
  padding: 0 16px;
}

.wallet-recovery-banner {
  border: 1px solid rgba(128, 128, 128, 0.35);
  background: rgba(128, 128, 128, 0.12);
}

.recovery-settings-notice {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 10px 12px;
  border-radius: 12px;
  border: 1px solid rgba(33, 150, 243, 0.35);
  background: rgba(33, 150, 243, 0.12);
  font-size: 13px;
  line-height: 1.4;
}

.center-viewport {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: flex-start;
  padding: 24px 16px 32px;
  box-sizing: border-box;
  gap: 12px;
}

.step-title {
  font-weight: 500;
  letter-spacing: -0.02em;
  margin-bottom: 8px;
}

.step-subtitle {
  opacity: 0.8;
  margin-top: 6px;
  margin-bottom: 14px;
  font-size: 14px;
  line-height: 1.4;
}

/* Step 2, 3, 4, 5, and 6 containers with mobile-safe padding */
.step-2-container,
.step-3-container,
.step-4-container,
.step-5-container,
.step-6-container {
  padding-top: 24px;
  
  @media (max-width: 768px) {
    padding-top: 60px;
  }
  
  &.ios-safe-area {
    padding-top: max(env(safe-area-inset-top, 44px), 80px) !important;
  }
  
  &.mobile-safe-area {
    @media (max-width: 768px) {
      padding-top: max(60px, calc(env(safe-area-inset-top, 0px) + 40px)) !important;
    }
  }
}

/* Restore step 1 container with mobile-safe padding */
.restore-step-1 {
  @media (max-width: 768px) {
    padding-top: max(60px, calc(env(safe-area-inset-top, 0px) + 40px)) !important;
  }
  
  &.ios-safe-area {
    padding-top: max(env(safe-area-inset-top, 44px), 80px) !important;
  }
  
  &.mobile-safe-area {
    @media (max-width: 768px) {
      padding-top: max(60px, calc(env(safe-area-inset-top, 0px) + 40px)) !important;
    }
  }
}

/* Restore step 2 container with additional mobile-safe padding */
.restore-step-2 {
  /* clear the fixed chipnet banner (height set via App.vue CSS variable) plus safe-area */
  padding-bottom: calc(32px + env(safe-area-inset-bottom, 0px) + var(--chipnet-banner-height, 0px));

  @media (max-width: 768px) {
    padding-top: max(60px, calc(env(safe-area-inset-top, 0px) + 40px)) !important;
  }
  
  &.ios-safe-area {
    padding-top: max(env(safe-area-inset-top, 44px), 80px) !important;
  }
}

/* Glassmorphic panel for step-2 */
.glass-panel {
  border-radius: 16px;
  padding: 0; /* align with button width */
  margin-bottom: 16px;
  width: 100%;
  backdrop-filter: blur(16px);
  -webkit-backdrop-filter: blur(16px);
  border: 1px solid rgba(255, 255, 255, 0.2);

  &.dark {
    background: rgba(39, 55, 70, 0.55);
    border-color: rgba(255, 255, 255, 0.12);
  }
  &.light {
    background: rgba(255, 255, 255, 0.55);
    border-color: rgba(0, 0, 0, 0.06);
  }
}

/* Glassmorphic textarea styling - white background like inputs */
.glass-textarea {
  &.q-field--outlined :deep(.q-field__control) {
    border-radius: 12px;
    background: #ffffff !important;
  }
  
  &.q-field--outlined :deep(.q-field__control-container) {
    background: #ffffff !important;
  }
  
  &.q-field--outlined :deep(.q-field__native) {
    background: #ffffff !important;
    color: inherit;
  }
  
  &.q-field--outlined :deep(textarea) {
    background: #ffffff !important;
  }
  
  &.q-field--outlined :deep(.q-field__inner) {
    background: #ffffff !important;
  }
  
  &.q-field--dark.q-field--outlined :deep(.q-field__control),
  &.q-field--dark.q-field--outlined :deep(.q-field__control-container),
  &.q-field--dark.q-field--outlined :deep(.q-field__native),
  &.q-field--dark.q-field--outlined :deep(textarea),
  &.q-field--dark.q-field--outlined :deep(.q-field__inner) {
    background: #ffffff !important;
  }
  
  &.dark.q-field--outlined :deep(.q-field__control),
  &.dark.q-field--outlined :deep(.q-field__control-container),
  &.dark.q-field--outlined :deep(.q-field__native),
  &.dark.q-field--outlined :deep(textarea),
  &.dark.q-field--outlined :deep(.q-field__inner) {
    background: #ffffff !important;
  }
  
  &.light.q-field--outlined :deep(.q-field__control),
  &.light.q-field--outlined :deep(.q-field__control-container),
  &.light.q-field--outlined :deep(.q-field__native),
  &.light.q-field--outlined :deep(textarea),
  &.light.q-field--outlined :deep(.q-field__inner) {
    background: #ffffff !important;
  }
}

/* Glassmorphic text button styling */
.glass-button-text {
  border-radius: 8px;
  transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
  font-weight: 500;
  
  :deep(.q-btn__content) {
    padding: 4px 8px;
  }
  
  &.dark {
    color: rgba(255, 255, 255, 0.9) !important;
    background: rgba(255, 255, 255, 0.05);
    
    &:hover {
      background: rgba(255, 255, 255, 0.1);
      color: rgba(255, 255, 255, 1) !important;
    }
    
    &:active {
      background: rgba(255, 255, 255, 0.15);
    }
  }
  
  &.light {
    color: rgba(0, 0, 0, 0.8) !important;
    background: rgba(255, 255, 255, 0.3);
    
    &:hover {
      background: rgba(255, 255, 255, 0.5);
      color: rgba(0, 0, 0, 1) !important;
    }
    
    &:active {
      background: rgba(255, 255, 255, 0.6);
    }
  }
}

.flat-list {
  padding: 0; /* align content width to container */
}

.glass-item {
  min-height: 56px;
}

.thin-separator {
  opacity: 0.2;
}

/* Primary CTA button aligned with theme */
.primary-cta {
  height: 46px;
  border-radius: 16px;
  font-weight: 600;
  letter-spacing: 0.3px;
  color: #fff !important;
}

.welcome-text {
  text-align: center;
  margin-bottom: 40px;
  opacity: 0;
  transform: translateY(20px);
  
  h4 {
    font-weight: 500;
    letter-spacing: -0.02em;
  }
  
  p {
    opacity: 0.75;
    font-weight: 400;
  }
}

.actions-container {
  display: flex;
  flex-direction: column;
  gap: 16px;
  margin-bottom: 32px;
}

.action-glass-card {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 20px 24px;
  border-radius: 16px;
  backdrop-filter: blur(20px);
  -webkit-backdrop-filter: blur(20px);
  transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
  border: 1px solid transparent;
  box-shadow: 0 6px 24px rgba(0,0,0,0.12);
  opacity: 0;
  transform: translateY(30px) scale(0.95);
  
  &.dark {
    background: rgba(255, 255, 255, 0.06);
    border-color: rgba(255, 255, 255, 0.1);
    
    &:hover {
      background: rgba(255, 255, 255, 0.1);
      border-color: rgba(255, 255, 255, 0.15);
      transform: translateY(-2px);
      box-shadow: 0 12px 40px rgba(0, 0, 0, 0.25);
    }
  }
  
  &.light {
    background: rgba(255, 255, 255, 0.35);
    border-color: rgba(255, 255, 255, 0.4);
    
    &:hover {
      background: rgba(255, 255, 255, 0.5);
      border-color: rgba(255, 255, 255, 0.6);
      transform: translateY(-2px);
      box-shadow: 0 12px 40px rgba(0, 0, 0, 0.12);
    }
  }
  
  &:active {
    transform: translateY(0);
  }
}

.action-icon-wrapper {
  flex-shrink: 0;
  width: 48px;
  height: 48px;
  min-width: 48px;
  min-height: 48px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 12px;
  backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px);
  transition: all 0.3s ease;
}

.action-glass-card.dark .action-icon-wrapper {
  background: rgba(255, 255, 255, 0.05);
  border: 1px solid rgba(255, 255, 255, 0.08);
}

.action-glass-card.light .action-icon-wrapper {
  background: rgba(255, 255, 255, 0.3);
  border: 1px solid rgba(255, 255, 255, 0.4);
}

.action-glass-card:hover .action-icon-wrapper {
  transform: scale(1.05);
}

.action-content {
  flex: 1;
  min-width: 0;
  
  .text-subtitle1 {
    font-weight: 500;
    letter-spacing: -0.01em;
  }
  
  .text-body2 {
    opacity: 0.85;
    line-height: 1.4;
    font-weight: 400;
  }
}

/* Make action cards adopt themed gradient while keeping text legible */
.action-glass-card.bg-grad .text-subtitle1,
.action-glass-card.bg-grad .text-body2 {
  opacity: 0.95;
}

.back-button-container {
  text-align: center;
  margin-top: 24px;
  opacity: 0;
}

.back-button {
  opacity: 0.7;
  transition: opacity 0.2s ease;
  
  &:hover {
    opacity: 1;
  }
}

.error-section {
  width: 100%;
  max-width: 400px;
  margin: 0 auto;
  padding: 40px 20px;
}

.error-glass-card {
  padding: 24px;
  border-radius: 16px;
  text-align: center;
  backdrop-filter: blur(20px);
  -webkit-backdrop-filter: blur(20px);
  
  &.dark {
    background: rgba(255, 255, 255, 0.06);
    border: 1px solid rgba(255, 255, 255, 0.1);
    color: rgba(255, 255, 255, 0.9);
  }
  
  &.light {
    background: rgba(255, 255, 255, 0.35);
    border: 1px solid rgba(255, 255, 255, 0.4);
    color: rgba(0, 0, 0, 0.8);
  }
}

// Responsive adjustments
@media (max-width: 600px) {
  .minimal-wallet-container {
    padding: 32px 16px;
    min-height: calc(100vh - 100px);
  }
  
  .logo-glass-circle {
    width: 80px;
    height: 80px;
    padding: 16px;
  }
  
  .action-glass-card {
    padding: 16px 20px;
    gap: 12px;
  }
  
  .action-icon-wrapper {
    width: 44px;
    height: 44px;
  }
}

// Wallet Creation Animation View
.wallet-creation-view {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 1000;
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  background: transparent !important; /* inherit theme background from container */
}

.wallet-animation-container {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  min-height: 100vh;
  width: 100%;
  padding: 40px;
}

.wallet-icon-wrapper {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: visible;
}

// Larger circle container for step 1 wallet creation
.wallet-animation-container .logo-glass-circle {
  width: 150px;
  height: 150px;
  padding: 35px;
  
  .logo-image {
    height: 80px;
  }
}

// Slow pulsing animation for circle container during wallet creation
.logo-glass-circle.creating {
  animation: circlePulse 3s ease-in-out infinite;
}

@keyframes circlePulse {
  0%, 100% {
    transform: scale(1);
    opacity: 1;
  }
  50% {
    transform: scale(1.05);
    opacity: 0.9;
  }
}

.creation-text {
  font-size: 18px;
  font-weight: 500;
  margin-top: 24px;
  opacity: 0.9;
}

// Fade transition
.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.5s ease;
}

.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}

.pt-get-started {
  width: 100%;
  min-height: calc(100vh - 152px);
  border-top-left-radius: 22px;
  border-top-right-radius: 22px;
  background-color: #f9f8ff;
}
.pt-setting-menu {
  font-weight: 400;
}

</style>
