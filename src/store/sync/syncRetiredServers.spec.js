// Copyright ©️ 2026 Sebastian Delmont <sd@ham2k.com>
// SPDX-License-Identifier: MPL-2.0

// Stub the module's heavier dependencies so this spec exercises only the move off retired servers.
jest.mock('react-native-config', () => ({}))
jest.mock('react-redux', () => ({ useSelector: () => undefined }))
jest.mock('just-diff', () => ({ diff: () => [] }))
jest.mock('../../extensions/registry', () => ({ findHooks: () => [] }))
jest.mock('../system', () => ({ addNotice: () => {}, clearMatchingNotices: () => {}, selectFeatureFlag: () => false }))
jest.mock('../operations', () => ({ clearAllOperationData: () => {}, getSyncCounts: async () => ({}), markOperationsAsSynced: () => {}, mergeSyncOperations: () => {}, queryOperations: async () => [], resetSyncedStatus: () => ({ type: 'resetSyncedStatus' }) }))
jest.mock('../qsos', () => ({ markQSOsAsSynced: () => {}, mergeSyncQSOs: () => {}, queryQSOs: async () => [] }))
jest.mock('../time', () => ({ selectFiveSecondsTick: () => 0, startTickTock: () => ({ type: 'start' }), stopTickTock: () => ({ type: 'stop' }) }))
jest.mock('../local', () => ({ selectLocalData: () => ({}), selectLocalExtensionData: () => ({}), setLocalData: () => ({}), setLocalExtensionData: (data) => ({ type: 'setLocalExtensionData', data }) }))
jest.mock('../settings', () => ({ selectSettings: () => ({}) }))
jest.mock('../../distro', () => ({ reportError: () => {}, syncMetaForDistribution: () => ({}) }))

const { _isRetiredLoFiServer, _moveOffRetiredLoFiServer } = require('./sync')

// A dispatch that records each action, and settles the reset thunk however the test says.
function recordingDispatch ({ reset }) {
  const actions = []
  const dispatch = (action) => {
    actions.push(action.type)
    return action.type === 'resetSyncedStatus' ? reset() : action
  }
  return { dispatch, actions }
}

describe('_moveOffRetiredLoFiServer', () => {
  // The bug this pins: the move used to call resetSyncedStatus() without dispatching it, so the
  // thunk never ran. QSOs marked synced against the retired server stayed that way and were
  // never sent to the official one.
  it('marks the log unsynced, then moves to the official server', async () => {
    const { dispatch, actions } = recordingDispatch({ reset: async () => {} })
    await _moveOffRetiredLoFiServer({ dispatch })
    expect(actions).toEqual(['resetSyncedStatus', 'setLocalExtensionData'])
  })

  // The stored server is what triggers the move. Switching it before a reset that then fails
  // would never try the reset again, leaving the log marked synced on a server that has none of it.
  it('stays on the retired server when the reset fails, so it is tried again', async () => {
    const { dispatch, actions } = recordingDispatch({ reset: async () => { throw new Error('database is locked') } })
    await expect(_moveOffRetiredLoFiServer({ dispatch })).rejects.toThrow('database is locked')
    expect(actions).toEqual(['resetSyncedStatus'])
  })
})

describe('_isRetiredLoFiServer', () => {
  // The bug this pins: a device left on test.lofi.ham2k.net (only selectable through dev mode)
  // fails every sync with "Network request failed" - Cloudflare refuses TLS for that name - and
  // never reaches any server, so its QSOs sit unsynced with nothing telling the operator why.
  it('moves devices off the dev and test servers', () => {
    expect(_isRetiredLoFiServer('https://dev.lofi.ham2k.net')).toBe(true)
    expect(_isRetiredLoFiServer('https://test.lofi.ham2k.net')).toBe(true)
  })

  // A custom server typed into the dialog keeps whatever trailing slash was typed with it.
  it('recognizes them with a trailing slash too', () => {
    expect(_isRetiredLoFiServer('https://test.lofi.ham2k.net/')).toBe(true)
  })

  // A match here re-uploads every QSO on the device, so anything that still works must not match.
  it('leaves the official server, local servers and unset ones alone', () => {
    expect(_isRetiredLoFiServer('https://lofi.ham2k.net')).toBe(false)
    expect(_isRetiredLoFiServer('http://localhost:3000')).toBe(false)
    expect(_isRetiredLoFiServer(undefined)).toBe(false)
  })
})
