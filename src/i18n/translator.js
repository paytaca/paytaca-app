const fs = require('fs')

const words = require('./__texts/words')
const phrases = require('./__texts/phrases')


function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

const JS_KEYWORDS = new Set([
  'break', 'case', 'catch', 'class', 'const', 'continue', 'debugger',
  'default', 'delete', 'do', 'else', 'enum', 'export', 'extends', 'false',
  'finally', 'for', 'function', 'if', 'import', 'in', 'instanceof', 'new',
  'null', 'return', 'super', 'switch', 'this', 'throw', 'true', 'try',
  'typeof', 'var', 'void', 'while', 'with', 'yield',
])

function shouldTranslate(value) {
  if (typeof value !== 'string' || value.trim() === '') return false
  if (/^\d+$/.test(value)) return false
  if (/^[a-z][a-z\d+.-]*:\/\/\S+$/i.test(value)) return false
  if (JS_KEYWORDS.has(value)) return false
  if (!/\s/.test(value) && /^[!-~]+$/.test(value) && !/^[A-Za-z]+$/.test(value)) return false
  return true
}

function parseTranslation(payload) {
  const segments = payload?.[0]
  if (!Array.isArray(segments)) throw new Error('Unexpected translation response')
  return segments.map(segment => segment?.[0] ?? '').join('')
}

async function googleTranslate(text, from, to) {
  const params = new URLSearchParams({
    client: 'gtx',
    sl: from,
    tl: to,
    dt: 't',
    q: text,
  })
  const request = {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded;charset=UTF-8' },
    body: params.toString(),
  }
  const maxAttempts = 5
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const res = await fetch('https://translate.googleapis.com/translate_a/single', request)
      if (!res.ok) throw new Error(`Translation request failed with status ${res.status}`)
      return parseTranslation(await res.json())
    } catch (error) {
      if (attempt === maxAttempts) throw error
      const delay = Math.min(30000, 2000 * (2 ** (attempt - 1)))
      console.warn(`Translation request failed (attempt ${attempt}/${maxAttempts}): ${error.message}. Retrying in ${delay / 1000}s...`)
      await sleep(delay)
    }
  }
}

async function translate(group, codes) {
  const translatable = []
  for (const [key, value] of Object.entries(group)) {
    if (shouldTranslate(value)) translatable.push([key, value])
  }
  if (translatable.length === 0) return { ...group }

  const result = await googleTranslate(
    translatable.map(([, value]) => value).join('\n'),
    codes.from,
    codes.to,
  )
  const lines = result.split('\n')
  if (lines.length !== translatable.length) {
    throw new Error(`Translation line count mismatch: expected ${translatable.length}, got ${lines.length}`)
  }

  const translated = { ...group }
  translatable.forEach(([key], index) => {
    translated[key] = lines[index]
  })
  return translated
}


/**
 * NOTE: YOU ONLY NEED TO UPDATE TEXTS on the words and phrases files and run this script.
 * This script automatically translates and writes the translated
 * objects to the language index files (i18n/{language}/index.js)
 * 
 */
class Translator {

  constructor () {
    this.indexFile = 'index.js'
    this.batchSize = 50 // how many keys to translate in one bulk
    this.texts = [
      ...words,
      ...phrases.static,
      ...phrases.dynamic,
    ]
    this.regex = {
      interpolatedStrRegex: /\{[^{}]+\}|<[^>]+>/gu,
      htmlClassRegex: /[“|"](\s|\w|\p{Script=Han}|\p{Script=Hiragana}|\p{Script=Katakana})+[”|"]/gu,
    }
  }

  async translate (opts = { ignoreExisting: false }) {
    const ignoreExisting = opts?.ignoreExisting
    const targetKeys = opts?.targetKeys
    /*
      check for supported language codes here
      https://github.com/shikar/NODE_GOOGLE_TRANSLATE/blob/master/languages.js
    */
    const defaultSupportedLangs = [
      'en-us',
      'es',
      'zh-tw',
      'zh-cn',
      'de',
      'ha',
      'pt',
      'af',
      'nl',
      'id',
      'it',
      'ja',
      'ko',
      'fr',
      'tl',
      'ru',
      'ar',
      /*
        LANGUAGE BRANCH (variations)

        place the unsupported languages here,
        these langs will just be copied from the main language (e.g. es will be copied to es-ar)
        and be translated by real people

        SYNTAX: {branch-language}:{main-language}
      */

      'es-ar:es',
      'pt-br:pt',
    ]
    const supportedLangsInput = opts?.supportedLangs ?? opts?.langs ?? opts?.lang
    const supportedLangs = Array.isArray(supportedLangsInput)
      ? supportedLangsInput
      : (typeof supportedLangsInput === 'string' && supportedLangsInput.length > 0)
          ? supportedLangsInput.split(',').map(s => s.trim()).filter(Boolean)
          : defaultSupportedLangs

    const sum = this.getTotalLines()
    console.log('Expected no. of translation keys on i18n files: ', sum)
    if (ignoreExisting) console.log('Will ignore keys with existing translation')
    if (targetKeys?.length) console.log('Targeting keys:', targetKeys.join(', '))

    // When targeting specific keys, first strip them from all language files
    // so old stale translations are removed before adding fresh ones
    if (targetKeys?.length) {
      for (const lang of supportedLangs) {
        if (lang.includes(":")) continue
        const existing = await this.getExistingTranslations(lang)
        if (!existing) continue
        let removed = false
        targetKeys.forEach(key => { if (key in existing) { delete existing[key]; removed = true } })
        if (!removed) continue
        const strData = this.serializeData(existing)
        await this.write(strData, lang)
        console.log(`  Removed target keys from ${lang}`)
      }
    }

    let jsonData = {}

    for (const lang of supportedLangs) {
      await this.sleep(1)

      if (lang.includes(":")) {
        const [ branchLang, mainLang ] = lang.split(":")
        await this.copy(mainLang, branchLang)
        continue
      }

      if (ignoreExisting || targetKeys?.length) {
        const importedModule = await this.getExistingTranslations(lang)
        jsonData = importedModule || {}
      }

      const manualTranslationsData = (await this.getManualTranslations(lang)) || {}
      // console.log(`Hardcoded translations for '${lang}': ${JSON.stringify(manualTranslations, undefined, 2)}`)

      const codes = { from: 'en', to: lang }
      if (lang === 'en-us') codes.to = 'en'

      console.log('==============================')
      console.log(`Processing ${codes.to}:`)
      console.log('==============================')

      let index = 0
      for (const _group of this.texts) {
        const group = Object.assign({}, _group)
        // console.log(`Group keys: ${JSON.stringify(Object.keys(group))}`)

        // If targetKeys specified, filter group to only include matching keys
        if (targetKeys?.length) {
          Object.keys(group).forEach(key => {
            if (!targetKeys.includes(key)) delete group[key]
          })
        }

        const { filteredGroup, manualTranslations, existingTranslations } = this.filterGroup(
          group, manualTranslationsData, jsonData,
        )
        const translateCountData = {
          total: this.objectCount(group),
          filtered: this.objectCount(filteredGroup),
          manual: this.objectCount(manualTranslations),
        }
        if (ignoreExisting) translateCountData.existing = this.objectCount(existingTranslations)
 
        const label = this.getTextGroupLabel(index)
        console.log(`Translating ${label}...`)

        let translatedObj = {}
        if (translateCountData.filtered === 0 && translateCountData.manual === 0) {
          console.log(`Skipping ${label}...`)
          index++
          continue
        }
        console.log(translateCountData)

        if (Object.keys(filteredGroup).length !== 0) {
          const batchedGroups = this.batchGroup(filteredGroup);
          console.log('Batched into', batchedGroups.length, 'group(s)')
          for(let i = 0; i < batchedGroups.length; i++) {
            const batch = batchedGroups[i];
            // Sleep for 1 second
            await sleep(100)
            console.log('Translating batch', (i + 1), 'of', batchedGroups.length, 'for', label)
            Object.assign(translatedObj, await this.translateGroup(batch, codes))
          }
        }

        // override hardcoded translations
        if (Object.keys(manualTranslations).length > 0) {
          translatedObj = {
            ...translatedObj,
            ...manualTranslations,
          }
        }

        // place code here to replace any word or capitalization on a phrase or word
        for (const [key, value] of Object.entries(translatedObj)) {
          translatedObj[key] = value
            .replaceAll('bch', 'BCH')
            .replaceAll('utxo', 'UTXO')
            .replaceAll(this.regex.htmlClassRegex, '"highlighted-word"')
            .replaceAll('<-span', '<span')
        }
        
        // merge the previous and current objects
        Object.assign(jsonData, translatedObj)
        jsonData = this.orderObj(jsonData)

        // add commented notes
        let strData = '// NOTE: DONT EDIT THIS FILE\n'
        strData += '// UPDATE ON i18n/translate.js and follow steps there to apply changes\n\n'
        strData += 'export default '
        strData += JSON.stringify(jsonData, null, 2)

        // to remove the quotes on keys after stringify
        strData = strData.replace(/"([a-zA-Z_$][a-zA-Z0-9_$]*)":/g, '$1:')

        // write to our i18n/{lang_code}/index.js
        await this.write(strData, lang)

        index++
      }

      // Pause between languages to avoid Google Translate rate limits.
      console.log(`Done with ${codes.to}. Sleeping 2s before the next language...`)
      await this.sleep(2)
    }
  }

  /**
   * @param {Object} group 
   * @param {{ from: String, to: String }} codes 
   */
  async translateGroup(group, codes) {
    if (Object.keys(group).length === 0) return {}
    if (codes.from === codes.to) return { ...group }

    // store all the interpolated substring in an object with its corresponding key
    const interpolatedWords = {}
    for (const [key, value] of Object.entries(group)) {
      const interpolatedMatches = value.match(this.regex.interpolatedStrRegex)
      if (interpolatedMatches !== null) {
        console.log('Interpolated', `[${key}] => '${value}'`, interpolatedMatches)
        interpolatedWords[key] = interpolatedMatches
      }
    }

    // translate in bulks
    const translatedObj = await translate(group, codes)
    if (codes.to == 'en') {
      let hasInconsistency = false
      for (const [key, value] of Object.entries(translatedObj)) {
        if (group[key] !== value) {
          hasInconsistency = true
          console.log('Found inconsistency!', key, `translated to '${value}' instead of '${group[key]}'`)
        }
      }
      if (hasInconsistency) {
        console.log('Codes', codes)
        console.log('TranslatedObj', translatedObj)
        console.log('Group', group)
        throw new Error('Has inconsistency')
      }
    }

    // replace the translated interpolation placeholder with the untranslated one
    if (Object.keys(interpolatedWords).length !== 0) {
      const placeholder = '{STRING}'
      for (const [key, value] of Object.entries(translatedObj)) {
        translatedObj[key] = value.replace(this.regex.interpolatedStrRegex, placeholder)
        if (Object.keys(interpolatedWords).includes(key)) {
          for (const interpolatedKey of interpolatedWords[key]) {
            translatedObj[key] = translatedObj[key].replace(placeholder, interpolatedKey)
          } 
        }
      }
    }

    return translatedObj
  }

  filterGroup(group, manualTranslations, existingData) {
    const existing = {}
    const manual = {}
    const filteredGroup = {}

    Object.keys(group).forEach(key => {
      if (manualTranslations?.[key]) manual[key] = manualTranslations[key]
      else if (existingData?.[key]) existing[key] = existingData[key]
      else filteredGroup[key] = group[key]
    })

    return { filteredGroup, manualTranslations: manual, existingTranslations: existing }
  }

  batchGroup(group) {
    const keys = Object.keys(group)
    const batchedKeys = [];
    for (let i = 0; i < keys.length; i += this.batchSize) {
      batchedKeys.push(keys.slice(i, i + this.batchSize));
    }
    return batchedKeys.map(keys => {
      const obj = {};
      keys.forEach(key => obj[key] = group[key]);
      return obj
    })
  }

  /**
   * @param {Object} obj
   */
  objectCount(obj) {
    return Object.keys(obj).length
  }

  // order by keys
  orderObj (unorderedObj) {
    return Object.keys(unorderedObj)
      .sort()
      .reduce((obj, key) => {
        obj[key] = unorderedObj[key]
        return obj
      }, {})
  }

  serializeData (data) {
    let strData = '// NOTE: DONT EDIT THIS FILE\n'
    strData += '// UPDATE ON i18n/translate.js and follow steps there to apply changes\n\n'
    strData += 'export default '
    strData += JSON.stringify(this.orderObj(data), null, 2)
    strData = strData.replace(/"([a-zA-Z_$][a-zA-Z0-9_$]*)":/g, '$1:')
    return strData
  }

  // writing to language index files
  write (data, to) {
    const toPath = `./${to}/${this.indexFile}`
  
    return new Promise((resolve, reject) => {
      fs.writeFile(
        toPath,
        data,
        (err) => {
          if (err) reject(err)
          else resolve()
        }
      )
    })
  }

  // used to copy branch languages from their main languages
  copy (from, to) {
    const fromPath = `./${from}/${this.indexFile}`
    const toPath = `./${to}/${this.indexFile}`
  
    return new Promise((resolve, reject) => {
      fs.copyFile(
        fromPath,
        toPath,
        (err) => {
          if (err) reject(err)
          else resolve()
        }
      )
    })
  }

  async getExistingTranslations(lang) {
    const fromPath = `./${lang}/${this.indexFile}`
    const toPath = `./${lang}/temp-${Date.now()}.mjs`
    if (!fs.existsSync(fromPath)) return {}
    fs.copyFileSync(fromPath, toPath)
    const data = await import(toPath)
    fs.unlinkSync(toPath)
    return data?.default
  }

  async getManualTranslations(lang) {
    const fromPath = `./__manual_translations/${lang}.js`
    const toPath = `./${lang}/temp-${Date.now()}.mjs`
    if (!fs.existsSync(fromPath)) return {}
    fs.copyFileSync(fromPath, toPath)
    const data = await import(toPath)
    fs.unlinkSync(toPath)
    return data?.default
  }
  
  async sleep (seconds) {
    await new Promise(r => setTimeout(r, seconds * 1000))
  }
  
  // get text group label for logging
  getTextGroupLabel (index) {
    const wordsLen = words.length
    const staticLen = phrases.static.length
    const wordsAndStaticLen = staticLen + wordsLen
    const wordsStaticAndDynamicLen = wordsAndStaticLen + phrases.dynamic.length
  
    if (index < wordsLen) {
      return `words group ${index + 1}`
    } else if (index < wordsAndStaticLen) {
      const groupNo = index - (wordsLen - 1)
      return `static phrases group ${groupNo}`
    } else if (index < wordsStaticAndDynamicLen) {
      const groupNo = index - (wordsAndStaticLen - 1)
      return `dynamic phrases group ${groupNo}`
    } else {
      const groupNo = index - (wordsStaticAndDynamicLen - 1)
      return `other group ${groupNo}`
    }
  }

  // print out length of texts for verification later after writing to file
  getTotalLines () {
    let sum = 0
    for (const group of this.texts) {
      sum += Object.keys(group).length
    }
    return sum
  }
  
}

module.exports = Translator
