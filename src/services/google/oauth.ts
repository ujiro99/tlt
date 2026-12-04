import { Storage, STORAGE_KEY, ACCOUNT_DATA, TOKEN_TYPE } from '@/services/storage'
import Log from '@/services/log'

function requestToken(interactive: boolean): Promise<string | undefined> {
  return new Promise((resolve) => {
    if (!chrome.identity?.getAuthToken) {
      resolve(undefined)
      return
    }
    chrome.identity.getAuthToken({ interactive }, (token) => {
      if (chrome.runtime.lastError || !token) {
        resolve(undefined)
        return
      }
      resolve(token)
    })
  })
}

async function clearLegacyCredentials(): Promise<void> {
  const type = await Storage.get(STORAGE_KEY.TOKEN_TYPE)
  const refresh = await Storage.get(STORAGE_KEY.REFRESH_TOKEN)
  const access = await Storage.get(STORAGE_KEY.ACCESS_TOKEN)
  if (type === TOKEN_TYPE.WEB || refresh || (access && type !== TOKEN_TYPE.CHROME)) {
    await Storage.set(STORAGE_KEY.LOGIN_STATE, false)
  }
  await Promise.all([
    Storage.remove(STORAGE_KEY.ACCESS_TOKEN),
    Storage.remove(STORAGE_KEY.REFRESH_TOKEN),
    Storage.remove(STORAGE_KEY.TOKEN_TYPE),
    Storage.remove(STORAGE_KEY.OAUTH_STATE),
  ])
}

let migration: Promise<void> | undefined
function migrate(): Promise<void> {
  if (!migration) {
    migration = clearLegacyCredentials().catch((error) => {
      migration = undefined
      throw error
    })
  }
  return migration
}

async function getToken(interactive = false): Promise<string | undefined> {
  try {
    await migrate()
    // Never silently reconnect an explicitly logged-out account.
    if (!interactive && !(await Storage.get(STORAGE_KEY.LOGIN_STATE))) {
      return undefined
    }
    const token = await requestToken(interactive)
    await Storage.set(STORAGE_KEY.LOGIN_STATE, Boolean(token))
    return token
  } catch {
    Log.w('Google authentication failed')
    return undefined
  }
}

export const OAuth = {
  async initialize(): Promise<void> {
    await migrate()
  },

  async login(): Promise<boolean> {
    return Boolean(await getToken(true))
  },

  async getToken(): Promise<string | undefined> {
    return getToken()
  },

  async updateToken(rejectedToken: string): Promise<string | undefined> {
    try {
      if (!chrome.identity?.removeCachedAuthToken) return undefined
      const removed = await new Promise<boolean>((resolve) => {
        chrome.identity.removeCachedAuthToken({ token: rejectedToken }, () => {
          resolve(!chrome.runtime.lastError)
        })
      })
      if (removed) return getToken()
    } catch {
      Log.w('Google token refresh failed')
    }
    await Storage.set(STORAGE_KEY.LOGIN_STATE, false)
    return undefined
  },

  async logout(): Promise<boolean> {
    try {
      await migrate()
      await Storage.set(STORAGE_KEY.LOGIN_STATE, false)
      if (chrome.identity?.clearAllCachedAuthTokens) {
        await new Promise<void>((resolve, reject) => {
          chrome.identity.clearAllCachedAuthTokens(() => {
            if (chrome.runtime.lastError) reject(new Error('Cache clear failed'))
            else resolve()
          })
        })
      }
      await Promise.all(ACCOUNT_DATA.map((key) => Storage.remove(key)))
      return true
    } catch {
      Log.w('Google logout failed')
      return false
    }
  },
}
