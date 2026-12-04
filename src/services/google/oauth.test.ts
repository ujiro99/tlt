import { OAuth } from './oauth'
import { Storage, STORAGE_KEY, TOKEN_TYPE } from '@/services/storage'

jest.mock('@/services/storage', () => {
  const actual = jest.requireActual('@/services/storage')
  return { ...actual, Storage: { get: jest.fn(), set: jest.fn(), remove: jest.fn() } }
})

const values = new Map<string, unknown>()
const getAuthToken = jest.fn()
const removeCachedAuthToken = jest.fn()
const clearAllCachedAuthTokens = jest.fn()

beforeAll(() => {
  Object.defineProperty(global, 'chrome', {
    configurable: true,
    value: {
      runtime: {},
      identity: { getAuthToken, removeCachedAuthToken, clearAllCachedAuthTokens },
    },
  })
  ;(Storage.get as jest.Mock).mockImplementation(async (key) => values.get(key))
  ;(Storage.set as jest.Mock).mockImplementation(async (key, value) => {
    values.set(key, value)
    return true
  })
  ;(Storage.remove as jest.Mock).mockImplementation(async (key) => {
    values.delete(key)
    return true
  })
})

beforeEach(() => {
  getAuthToken.mockReset()
  removeCachedAuthToken.mockReset()
  clearAllCachedAuthTokens.mockReset()
})

test('migrates legacy credentials without deleting task or calendar data', async () => {
  values.set(STORAGE_KEY.TOKEN_TYPE, TOKEN_TYPE.WEB)
  values.set(STORAGE_KEY.REFRESH_TOKEN, 'old-refresh')
  values.set(STORAGE_KEY.ACCESS_TOKEN, 'old-access')
  values.set(STORAGE_KEY.LOGIN_STATE, true)
  values.set(STORAGE_KEY.TASK_LIST_TEXT, ['task'])
  values.set(STORAGE_KEY.CALENDAR_UPLOAD, 'calendar')
  await OAuth.initialize()
  expect(values.get(STORAGE_KEY.LOGIN_STATE)).toBe(false)
  expect(values.has(STORAGE_KEY.REFRESH_TOKEN)).toBe(false)
  expect(values.has(STORAGE_KEY.ACCESS_TOKEN)).toBe(false)
  expect(values.get(STORAGE_KEY.TASK_LIST_TEXT)).toEqual(['task'])
  expect(values.get(STORAGE_KEY.CALENDAR_UPLOAD)).toBe('calendar')
})

test('only explicit login requests interactive authentication', async () => {
  getAuthToken.mockImplementation((_, cb) => cb('new-token'))
  expect(await OAuth.getToken()).toBeUndefined()
  expect(getAuthToken).not.toHaveBeenCalled()
  expect(await OAuth.login()).toBe(true)
  expect(getAuthToken).toHaveBeenCalledWith({ interactive: true }, expect.any(Function))
  expect(await OAuth.getToken()).toBe('new-token')
  expect(getAuthToken).toHaveBeenLastCalledWith({ interactive: false }, expect.any(Function))
  expect(values.has(STORAGE_KEY.ACCESS_TOKEN)).toBe(false)
})

test('refresh removes the rejected token and never opens an interactive prompt', async () => {
  values.set(STORAGE_KEY.LOGIN_STATE, true)
  removeCachedAuthToken.mockImplementation((_, cb) => cb())
  getAuthToken.mockImplementation((_, cb) => cb('replacement'))
  expect(await OAuth.updateToken('rejected')).toBe('replacement')
  expect(removeCachedAuthToken).toHaveBeenCalledWith({ token: 'rejected' }, expect.any(Function))
  expect(getAuthToken).toHaveBeenCalledWith({ interactive: false }, expect.any(Function))
})

test('cancelled login leaves the user logged out', async () => {
  getAuthToken.mockImplementation((_, cb) => cb(undefined))
  expect(await OAuth.login()).toBe(false)
  expect(values.get(STORAGE_KEY.LOGIN_STATE)).toBe(false)
})

test('logout clears Chrome cache without removing tasks', async () => {
  clearAllCachedAuthTokens.mockImplementation((cb) => cb())
  expect(await OAuth.logout()).toBe(true)
  expect(clearAllCachedAuthTokens).toHaveBeenCalled()
  expect(values.get(STORAGE_KEY.LOGIN_STATE)).toBe(false)
  expect(values.get(STORAGE_KEY.TASK_LIST_TEXT)).toEqual(['task'])
})
