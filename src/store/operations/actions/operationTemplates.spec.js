// Copyright ©️ 2026 Sebastian Delmont <sd@ham2k.com>
// SPDX-License-Identifier: MPL-2.0

import { fillOperationFromTemplate, getAllOperationTemplates, getOperationTemplate } from './operationTemplates'

jest.mock('@react-native-community/geolocation', () => ({ getCurrentPosition: jest.fn() }))
jest.mock('@ham2k/lib-geo-tools', () => ({ locationToGrid6: jest.fn(), locationToGrid8: jest.fn() }))
jest.mock('../../settings', () => ({ selectSettings: (state) => state.settings }))
jest.mock('../../../extensions/registry', () => ({ findBestHook: () => undefined }))
jest.mock('../../../GLOBAL', () => ({}))
let mockStored
jest.mock('./setOperationData', () => ({
  // As the real one does: reads the operation when dispatched, and stores it merged with the data later.
  setOperationData: (data) => async () => {
    const read = { ...mockStored }
    await new Promise(resolve => setTimeout(resolve, 0))
    mockStored = { ...mockStored, ...read, ...data }
  }
}))

const SETTINGS = { operatorCall: 'G5OLD' }

async function apply (operation, template) {
  mockStored = { ...operation }
  const getState = () => ({ settings: SETTINGS })
  const dispatch = (action) => typeof action === 'function' ? action(dispatch, getState) : action
  await fillOperationFromTemplate(operation, template)(dispatch, getState)
  await new Promise(resolve => setTimeout(resolve, 10))
  return mockStored
}

describe('fillOperationFromTemplate', () => {
  it("replaces every call key, so a call typed before the template does not survive beside the template's", async () => {
    // Without the absent keys stated, allStationCalls kept GM5OLD/P: Station Info showed it while
    // exports and new QSOs used the template's G5OLD/P.
    // Nor the array: W8BKS would go on being exported and spotted.
    const operation = { uuid: 'op', stationCall: 'GM5OLD/P', allStationCalls: 'GM5OLD/P W8BKS', stationCallPlus: 'GM5OLD/P+1', stationCallPlusArray: ['W8BKS'] }
    const template = getOperationTemplate({ operation: { stationCall: 'G5OLD/P', refs: [] }, settings: SETTINGS })

    const result = await apply(operation, template)

    expect(result).toMatchObject({ stationCall: 'G5OLD/P', allStationCalls: 'G5OLD/P', stationCallPlus: 'G5OLD/P' })
    expect(result.stationCallPlusArray).toBeUndefined()
  })

  it("keeps the template's call through the writes that follow it", async () => {
    // A refs write that read the operation before the call write landed would store the old
    // stationCall back, beside the template's allStationCalls.
    const template = getOperationTemplate({ operation: { stationCall: 'G5OLD/P', refs: [{ type: 'sota' }] }, settings: SETTINGS })

    const result = await apply({ uuid: 'op', stationCall: 'G5OLD' }, template)

    expect(result).toMatchObject({ stationCall: 'G5OLD/P', allStationCalls: 'G5OLD/P', refs: [{ type: 'sota' }] })
  })

  it("carries a template's several calls whole", async () => {
    const source = { stationCall: 'K8ERS', stationCallPlusArray: ['W8BKS'], allStationCalls: 'K8ERS, W8BKS', stationCallPlus: 'K8ERS+1', refs: [] }
    const template = getOperationTemplate({ operation: source, settings: SETTINGS })

    const result = await apply({ uuid: 'op', stationCall: 'G5OLD' }, template)

    expect(result).toMatchObject({ stationCall: 'K8ERS', stationCallPlusArray: ['W8BKS'], allStationCalls: 'K8ERS, W8BKS', stationCallPlus: 'K8ERS+1' })
  })
})

describe('getOperationTemplate', () => {
  it('offers the call exports use, not a stale list beside it', () => {
    const template = getOperationTemplate({ operation: { stationCall: 'G5OLD/P', allStationCalls: 'GM5OLD/P', refs: [] }, settings: SETTINGS })
    expect(template.allStationCalls).toEqual('G5OLD/P')
  })
})

describe('getAllOperationTemplates', () => {
  it('describes a template from an operation whose call was cleared as having none', () => {
    const operations = [{ uuid: 'new' }, { uuid: 'old', stationCall: '', refs: [] }]
    expect(getAllOperationTemplates({ operations, settings: SETTINGS })[0].callsDescription).toEqual('')
  })
})
