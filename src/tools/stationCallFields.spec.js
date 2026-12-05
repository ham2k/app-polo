// Copyright ©️ 2026 Sebastian Delmont <sd@ham2k.com>
// SPDX-License-Identifier: MPL-2.0

import { stationCallFields } from './stationCallFields'

describe('stationCallFields', () => {
  it('keeps the four keys when they describe the same list', () => {
    const operation = { stationCall: 'K8ERS', stationCallPlusArray: ['W8BKS'], allStationCalls: 'K8ERS, W8BKS', stationCallPlus: 'K8ERS+1' }
    expect(stationCallFields(operation)).toEqual(operation)
  })

  it('rebuilds the others from stationCall when allStationCalls names a call it replaced', () => {
    // The shape a template left behind: exports said G5OLD/P while Station Info showed GM5OLD/P.
    expect(stationCallFields({ stationCall: 'G5OLD/P', allStationCalls: 'GM5OLD/P' })).toEqual({
      stationCall: 'G5OLD/P', allStationCalls: 'G5OLD/P', stationCallPlus: 'G5OLD/P', stationCallPlusArray: undefined
    })
  })

  it('drops the other calls of a list that no longer starts with stationCall', () => {
    const fields = stationCallFields({ stationCall: 'N0DEW', stationCallPlusArray: ['W8BKS'], allStationCalls: 'K8ERS, W8BKS', stationCallPlus: 'K8ERS+1' })
    expect(fields).toEqual({ stationCall: 'N0DEW', allStationCalls: 'N0DEW', stationCallPlus: 'N0DEW', stationCallPlusArray: undefined })
  })

  it('takes the other calls from the list, not from an array a one-call template left behind', () => {
    // A one-call template written over a two-call operation replaced the list but not the array:
    // reading the array would keep exporting and spotting W8BKS under a list that no longer has it.
    const fields = stationCallFields({ stationCall: 'K8ERS', allStationCalls: 'K8ERS', stationCallPlus: 'K8ERS', stationCallPlusArray: ['W8BKS'] })
    expect(fields).toEqual({ stationCall: 'K8ERS', allStationCalls: 'K8ERS', stationCallPlus: 'K8ERS', stationCallPlusArray: undefined })
  })

  it('builds the label from the calls, never keeping one that names a replaced call', () => {
    expect(stationCallFields({ stationCall: 'G5OLD/P', allStationCalls: 'G5OLD/P', stationCallPlus: 'GM5OLD/P' }).stationCallPlus).toEqual('G5OLD/P')
    expect(stationCallFields({ stationCall: 'K8ERS', stationCallPlusArray: ['W8BKS'], allStationCalls: 'K8ERS W8BKS' }).stationCallPlus).toEqual('K8ERS+1')
    expect(stationCallFields({ stationCall: 'k8ers', allStationCalls: 'K8ERS' }).stationCallPlus).toEqual('k8ers')
  })

  it('reads a stationCall holding several calls as that list', () => {
    // Written that way, the whole string would be one station named "K8ERS, W8BKS" in exports and spots.
    expect(stationCallFields({ stationCall: 'K8ERS, W8BKS' })).toEqual({
      stationCall: 'K8ERS', allStationCalls: 'K8ERS, W8BKS', stationCallPlus: 'K8ERS+1', stationCallPlusArray: ['W8BKS']
    })
  })

  it('states the other keys as absent when there is no station call, keeping an empty one empty', () => {
    expect(stationCallFields({ allStationCalls: 'GM5OLD/P' })).toEqual({
      stationCall: undefined, allStationCalls: undefined, stationCallPlus: undefined, stationCallPlusArray: undefined
    })
    // Undefined would have Station Info fill in the operator's own call for one the user cleared.
    expect(stationCallFields({ stationCall: '' }).stationCall).toEqual('')
    expect(stationCallFields(undefined).stationCall).toBeUndefined()
  })
})
