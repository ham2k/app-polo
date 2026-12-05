// Copyright ©️ 2026 Sebastian Delmont <sd@ham2k.com>
// SPDX-License-Identifier: MPL-2.0

import { repairOperationStationCalls } from './repairStationCalls'

jest.mock('./operationsDB', () => ({ saveOperation: (operation) => ({ type: 'saveOperation', operation }) }))
jest.mock('../operationsSlice', () => ({
  actions: { setOperation: (operation) => ({ type: 'setOperation', operation }) },
  selectAllOperations: (state) => state.operations.info
}))

async function repair (operations) {
  const dispatched = []
  const state = { operations: { info: Object.fromEntries(operations.map(op => [op.uuid, op])) } }
  await repairOperationStationCalls()((action) => { dispatched.push(action); return action }, () => state)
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
})
