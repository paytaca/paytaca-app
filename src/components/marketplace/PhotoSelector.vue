<template>
  <div>
    <q-file
      v-show="false"
      ref="fileAttachmentField"
      borderless
      :model-value="null"
      accept="image/*"
      :filter="files => files.filter(file => file.type?.match(/image\/.*/))"
      @update:model-value="attemptResize"
    />
    <slot v-bind="{ innerVal, selectPhoto }"></slot>
  </div>
</template>
<script>
import { nativeFileAPI } from 'src/utils/native-file'
import { base64ImageToFile, dataUrlToFile, resizeImage } from 'src/marketplace/chat/attachment'
import { Camera } from '@capacitor/camera'
import { Capacitor } from '@capacitor/core'
import { useQuasar } from 'quasar'
import { defineComponent, ref, watch, computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useStore } from 'vuex'
import { getDarkModeClass } from 'src/utils/theme-darkmode-utils'


export default defineComponent({
  name: 'PhotoSelector',
  emits: [
    'update:modelValue',
  ],
  props: {
    modelValue: [String, nativeFileAPI.File],
  },
  setup(props, { emit: $emit }) {
    const $q = useQuasar()
    const $store = useStore()
    // `useI18n()` can throw in some dialog/child-app contexts; keep the fallbacks usable.
    let $t = (key, params, fallback) => fallback ?? key
    try {
      const i18n = useI18n()
      if (i18n?.t) $t = i18n.t
    } catch {
      // ignore; keep fallback translator
    }
    const darkMode = computed(() => $store.getters['darkmode/getStatus'])

    const innerVal = ref(props?.modelValue)
    watch(() => props.modelValue, () => innerVal.value = props.modelValue)
    watch(innerVal, (newVal, oldVal) => {
      $emit('update:modelValue', innerVal.value)
      if (oldVal instanceof nativeFileAPI.File) URL.revokeObjectURL(oldVal)
      if (newVal instanceof nativeFileAPI.File) newVal.objectUrl = URL.createObjectURL(newVal)
    })

    const fileAttachmentField = ref()
    function openFileAttachementField(evt) {
      if (!fileAttachmentField.value?.pickFiles) {
        $q.dialog({
          title: $t('UnableToAccessPhotoSelector', {}, 'Unable to access photo selector'),
          color: 'brandblue',
        })
        return
      }
      fileAttachmentField.value.pickFiles(evt)
    }

    async function attemptResize(file) {
      if (!file) return
      const isFile = file instanceof File || file instanceof nativeFileAPI.File
      if (!isFile) return
      try {
        innerVal.value = await resizeImage({
          file: file,
          maxWidthHeight: 640, // based on recommended dimensions for mobile
        })
      } catch (error) {
        console.error('Failed to process selected photo:', error)
        $q.notify({
          type: 'error',
          message: $t('UnsupportedImageFormat', {}, "That image couldn't be processed. Please choose a JPEG or PNG photo."),
          timeout: 5000,
        })
      }
    }

    async function checkOrRequestCameraPermissions() {
      // Browsers prompt on demand, and the plugin's permission API is unreliable there.
      if (!Capacitor?.isNativePlatform?.()) return true
      try {
        let permission = await Camera.checkPermissions()
        if (permission?.camera === 'granted') return true
        if (permission?.camera === 'denied') return false
        // Only ask for the camera: the gallery is handled by the system file picker,
        // which needs no runtime permission (see `openFileAttachementField`).
        permission = await Camera.requestPermissions({ permissions: ['camera'] })
        return permission?.camera === 'granted'
      } catch (error) {
        console.error('Failed to check camera permissions:', error)
        return true
      }
    }

    async function getPhotoFromCamera() {
      const granted = await checkOrRequestCameraPermissions()
      if (!granted) {
        $q.dialog({
          title: $t('SelectPhoto', {}, 'Select photo'),
          message: $t('CameraPermissionErrMsg1', {}, 'Camera permission is required.'),
          color: 'brandblue',
          class: `br-15 pt-card text-bow ${getDarkModeClass(darkMode.value)}`
        })
        return
      }
      const photo = await Camera.getPhoto({
        presentationStyle: 'popover',
        resultType: 'dataUrl',
        source: 'CAMERA',
      })
      let file
      if (photo?.base64String) file = base64ImageToFile(photo?.base64String)
      else if (photo?.dataUrl) file = dataUrlToFile(photo?.dataUrl)
      if (!file) return
      innerVal.value = await resizeImage({ file, maxWidthHeight: 640 })
    }

    function onPhotoError(error) {
      console.error(error)
      const errorMsg = typeof error?.message === 'string' ? error.message : ''
      if (errorMsg.includes('cancel')) return
      $q.dialog({
        title: $t('SelectPhoto', {}, 'Select photo'),
        message: errorMsg || $t('UnknownErrorOccurred', {}, 'Unknown error occurred'),
        color: 'brandblue',
        class: `br-15 pt-card text-bow ${getDarkModeClass(darkMode.value)}`
      })
    }

    async function openGallery(evt) {
      // The system file chooser needs no runtime permission on Android/iOS and
      // returns a plain File, unlike the plugin's gallery intent which requires
      // READ_MEDIA_IMAGES (no longer declared, and rejected by Google Play).
      openFileAttachementField(evt)
    }

    function selectPhoto(evt) {
      $q.bottomSheet({
        title: $t('SelectPhoto', {}, 'Select photo'),
        actions: [
          {
            id: 'gallery',
            icon: 'photo_library',
            label: $t('Gallery', {}, 'Gallery'),
            color: 'primary',
          },
          {
            id: 'camera',
            icon: 'photo_camera',
            label: $t('TakePicture', {}, 'Take picture'),
            color: 'primary',
          },
        ],
        class: `${getDarkModeClass(darkMode.value)} pt-card text-bow`,
      }).onOk(action => {
        const selection = action?.id === 'camera'
          ? getPhotoFromCamera()
          : openGallery(evt)
        Promise.resolve(selection).catch(onPhotoError)
      })
    }

    return {
      innerVal,
      fileAttachmentField,
      openFileAttachementField,
      attemptResize,
      selectPhoto,
      darkMode,
      getDarkModeClass,
    } 
  },
})
</script>
<style>
pwa-camera-modal-instance {
  z-index: 10000
}
</style>
