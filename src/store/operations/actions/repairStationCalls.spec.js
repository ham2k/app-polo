// Copyright ©️ 2026 Sebastian Delmont <sd@ham2k.com>
// SPDX-License-Identifier: MPL-2.0

import { repairOperationStationCalls } from './repairStationCalls'

jest.mock('./operationsDB', () => ({ saveOperation: (operation) => ({ type: 'saveOperation', operation }) }))
jest.mock('../../../distro', () => ({ reportError: jest.fn() }))
jest.mock('../operationsSlice', () => ({
  actions: { setOperation: (operation) => ({ type: 'setOperation', operation }) },
  selectAllOperations: (state) => state.operations.info
}))

async function repair (operations, { onDispatch } = {}) {
  const dispatched = []
  const state = { operations: { info: Object.fromEntries(operations.map(op => [op.uuid, op])) } }
  const dispatch = (action) => { dispatched.push(action); onDispatch?.(action, state); return action }
  await repairOperationStationCalls()(dispatch, () => state)
  return dispatched.filter(action => action.type === 'saveOperation').map(action => action.operation)
}

describe('repairOperationStationCalls', () => {
  it('rewrites an operation whose list names a call its QSOs do not carry', async () => {
    const saved = await repair([{ uuid: 'g5old', stationCall: 'G5OLD/P', allStationCalls: 'GM5OLD/P', stationCallPlus: 'GM5OLD/P', refs: [{ type: 'sota' }] }])

    expect(saved).toHaveLength(1)
    expect(saved[0]).toMatchObject({ uuid: 'g5old', stationCall: 'G5OLD/P', allStationCalls: 'G5OLD/P', stationCallPlus: 'G5OLD/P', refs: [{ type: 'sota' }] })
  })

  it('drops another call a one-call template left in the array', async () => {
    // Left alone, exports keep a file set for W8BKS and self-spots keep saying "(2 ops)".
    const saved = await repair([{ uuid: 'op', stationCall: 'K8ERS', allStationCalls: 'K8ERS', stationCallPlus: 'K8ERS', stationCallPlusArray: ['W8BKS'] }])
    expect(saved[0].stationCallPlusArray).toBeUndefined()
  })

  it('splits a stationCall holding several calls', async () => {
    const saved = await repair([{ uuid: 'op', stationCall: 'K8ERS, W8BKS' }])
    expect(saved[0]).toMatchObject({ stationCall: 'K8ERS', stationCallPlusArray: ['W8BKS'], allStationCalls: 'K8ERS, W8BKS', stationCallPlus: 'K8ERS+1' })
  })

  it('leaves whole operations unwritten, so a start costs no sync traffic', async () => {
    // Writing these would restamp and upload every operation on every start.
    const saved = await repair([
      { uuid: 'one', stationCall: 'K8ERS' },
      { uuid: 'polo', stationCall: 'K8ERS', allStationCalls: 'K8ERS', stationCallPlus: 'K8ERS' },
      { uuid: 'several', stationCall: 'K8ERS', allStationCalls: 'K8ERS, W8BKS', stationCallPlus: 'K8ERS+1', stationCallPlusArray: ['W8BKS'] },
      { uuid: 'none', stationCall: '' },
      { uuid: 'deleted', deleted: true, stationCall: 'G5OLD/P', allStationCalls: 'GM5OLD/P' }
    ])
    expect(saved).toEqual([])
  })

  it('keeps the other calls of an operation that stores them only in the array', async () => {
    // Saved one-call, W8BKS would vanish from spots and exports, and sync would carry that everywhere.
    const saved = await repair([{ uuid: 'op', stationCall: 'K8ERS', stationCallPlusArray: ['W8BKS'] }])
    expect(saved).toEqual([])
  })

  it('writes the operation as it is when its turn comes, not as it was when the loop began', async () => {
    // Startup sync runs alongside: an edit merged from another device meanwhile must survive.
    const saved = await repair([
      { uuid: 'first', stationCall: 'K8ERS, W8BKS' },
      { uuid: 'second', stationCall: 'G5OLD/P', allStationCalls: 'GM5OLD/P', title: 'old title' }
    ], {
      onDispatch: (action, state) => {
        if (action.operation?.uuid === 'first') state.operations.info.second = { ...state.operations.info.second, title: 'synced title' }
      }
    })
    expect(saved.find(op => op.uuid === 'second').title).toBe('synced title')
  })

  it('reports an operation it cannot repair and carries on, so the app still leaves its start screen', async () => {
    const { reportError } = require('../../../distro')
    const exploding = { uuid: 'bad', stationCall: 'K8ERS, W8BKS' }
    const saved = await repair([exploding, { uuid: 'good', stationCall: 'G5OLD/P', allStationCalls: 'GM5OLD/P' }], {
      onDispatch: (action) => { if (action.operation?.uuid === 'bad') throw new Error('disk full') }
    })
    expect(reportError).toHaveBeenCalled()
    expect(saved.map(op => op.uuid)).toEqual(['bad', 'good'])
  })
})
