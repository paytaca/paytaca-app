import axios, { type AxiosInstance } from "axios";
import { requestManager } from "src/utils/request-manager";

const baseURLs = {
  mainnet: 'https://watchtower.cash/api',
  chipnet: 'https://chipnet.watchtower.cash/api',

  // mainnet: 'http://localhost:8000/api',
  // chipnet: 'http://localhost:8000/api',
}

const backend: { mainnet: AxiosInstance | null, chipnet: AxiosInstance | null } = { mainnet: null, chipnet: null }

export function getStablehedgeBackend(chipnet=false): AxiosInstance {
  if (!chipnet && !backend.mainnet) {
    backend.mainnet = axios.create({ baseURL: baseURLs.mainnet })
    requestManager.attachTo(backend.mainnet)
  } else if (chipnet && !backend.chipnet) {
    backend.chipnet = axios.create({ baseURL: baseURLs.chipnet })
    requestManager.attachTo(backend.chipnet)
  }

  return (chipnet ? backend.chipnet : backend.mainnet) as AxiosInstance
}
