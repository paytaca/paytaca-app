import axios from 'axios'

export function constructSignData(config, version) {
  let baseData = config.data
  const timestamp = Date.now()
  if (typeof baseData !== 'string') {
    try {
      baseData = JSON.stringify(baseData)
    } catch {
      baseData = ''
    }
  }

  let customSignData
  if (config.signData) {
    baseData = config.signData
    customSignData = config.signData
  }

  if (baseData === null || baseData === undefined) baseData = ''

  let data = Buffer.from(`${baseData}${timestamp}`, 'utf-8').toString('hex')
  if (version === 'v2') {
    const uri = axios.getUri(config)
    const queryIndex = uri.indexOf('?')
    const query = queryIndex === -1 ? '' : uri.slice(queryIndex + 1)
    const path = decodeURIComponent(new URL(uri).pathname)

    const payload = [
      'connecta:customer-auth:v2',
      config.method?.toUpperCase?.() ?? 'GET',
      path,
      query,
      String(timestamp),
      baseData,
    ].join('\n')
    data = Buffer.from(payload, 'utf-8').toString('hex')
  }

  return { data, customSignData, timestamp, version }
}
