// Copyright ©️ 2026 Sebastian Delmont <sd@ham2k.com>
// SPDX-License-Identifier: MPL-2.0

let mockListed = []
let mockError
jest.mock('react-native', () => ({ Alert: { alert: jest.fn() } }))
jest.mock('../../../distro', () => ({ reportError: jest.fn() }))
jest.mock('../../registry', () => ({ findBestHook: () => undefined, findHooks: () => [] }))
jest.mock('react-native-blob-util', () => ({}))
jest.mock('../../../store/dataFiles/actions/dataFileFS', () => ({ loadDataFile: () => () => {}, removeDataFile: () => () => {} }))
jest.mock('./POTAActivityOptions', () => ({}))
jest.mock('./POTALoggingControl', () => ({}))
jest.mock('../../../ui', () => ({}))
jest.mock('../../../store/apis/apiPOTA', () => ({
  apiPOTA: {
    endpoints: { spots: { initiate: () => ({}), select: () => () => ({ data: mockListed, error: mockError }) } },
    util: { getRunningQueriesThunk: () => [] }
  },
  directLookupPark: () => null
}))
jest.mock('./POTAAllParksData', () => ({ potaFindParkByReference: () => null, potaFindParksByLocation: () => [], registerPOTAAllParksData: () => {} }))

import POTAExtension from './POTAExtension'
import { POTAPostSpotAPI } from './POTAPostSpotAPI'
import { POTAPostSelfSpot } from './POTAPostSelfSpot'

const hooks = {}
POTAExtension.onActivationDispatch({ registerHook: (category, { hook }) => { hooks[category] = hook } })(() => {})

// Runs a thunk the way the store does: functions get (dispatch, getState), anything else passes through.
const dispatch = (action) => (typeof action === 'function' ? action(dispatch, () => ({})) : action)

const listedSpot = {
  spotId: 1,
  activator: 'N0CALL',
  frequency: 14285,
  mode: 'SSB',
  reference: 'US-1234',
  name: 'Okefenokee',
  locationDesc: 'US-GA',
  spotTime: '2026-12-12T15:00:00',
  spotter: 'N0CALL',
  comments: '',
  source: 'Web',
  count: 1,
  otherReferences: null
}

describe('POTA spots from the list', () => {
  it('turns a listed n-fer into one spot carrying every park', async () => {
    // A spot carrying only `reference` logs the hunter one park of the three they worked.
    mockListed = [{ ...listedSpot, otherReferences: 'US-3752,US-2195' }, listedSpot]
    const [nfer, single] = await hooks.spots.fetchSpots({ online: true, settings: {}, dispatch })
    expect(nfer.refs).toEqual(['US-1234', 'US-3752', 'US-2195'].map(ref => ({ ref, type: 'pota', location: 'US-GA' })))
    expect(nfer.spot.label).toEqual('US-1234 US-3752 US-2195: GA • Okefenokee')
    expect(single.refs).toEqual([{ ref: 'US-1234', type: 'pota', location: 'US-GA' }])
    expect(single.spot.label).toEqual('US-1234: GA • Okefenokee')
  })

  it('lists each park once, past a repeated lead park or a malformed entry', async () => {
    // A throw on one malformed entry empties the whole spot list, every other activator's with it.
    mockListed = [
      { ...listedSpot, otherReferences: ' US-3752 , US-1234,,' },
      { ...listedSpot, spotId: 2, activator: 'N1CALL', otherReferences: ['US-3752', null, 7] }
    ]
    const spots = await hooks.spots.fetchSpots({ online: true, settings: {}, dispatch })
    expect(spots.map(spot => spot.refs.map(r => r.ref))).toEqual([['US-1234', 'US-3752'], ['US-1234', 'US-3752']])
  })

  it('fails when the refresh did, instead of passing off the spots it already had', async () => {
    // Returned as new, they age past the operator's filter until the list reads "Showing 0 out of N".
    mockListed = [listedSpot]
    mockError = { status: 'TIMEOUT_ERROR' }
    await expect(hooks.spots.fetchSpots({ online: true, settings: {}, dispatch })).rejects.toThrow('TIMEOUT_ERROR')
    mockError = undefined
  })
})

describe('POTAPostSpotAPI', () => {
  let bodies
  beforeEach(() => {
    bodies = []
    global.fetch = jest.fn(async (_url, { body }) => { bodies.push(JSON.parse(body)); return { status: 200, text: async () => '' } })
  })

  const post = async (refs) => {
    const ok = await POTAPostSpotAPI({ t: (_key, text) => text, calls: ['KI2D'], comments: '', freq: 14285, mode: 'SSB', refs, spotterCall: 'KI2D' })
    expect(ok).toBe(true)
    expect(bodies.length).toBe(1)
    return bodies[0]
  }

  it('posts a one-park spot in the shape every POTA server takes', async () => {
    // An unknown key in a one-park spot risks a server that predates n-fers refusing every spot.
    const body = await post([{ type: 'potaActivation', ref: 'US-1234', location: 'US-GA' }])
    expect(body.reference).toEqual('US-1234')
    expect('otherReferences' in body).toBe(false)
    expect('locationDesc' in body).toBe(false)
  })

  it('names an n-fer\'s other parks and their area, not a comment', async () => {
    const body = await post([
      { type: 'potaActivation', ref: 'US-1234', location: 'US-GA' },
      { type: 'potaActivation', ref: 'US-3752', location: 'US-GA' }
    ])
    expect(body.reference).toEqual('US-1234')
    expect(body.otherReferences).toEqual(['US-3752'])
    expect(body.locationDesc).toEqual('US-GA')
    expect(body.comments).toEqual('')
  })

  it('narrows a park across several states to the one it shares with the rest', async () => {
    // Sending the trail's whole `US-GA,US-FL` as the area has POTA refuse a spot whose parks all sit in Georgia.
    const trail = { type: 'potaActivation', ref: 'US-4556', location: 'US-GA,US-FL', possibleStates: ['GA', 'FL'] }
    const shared = await post([trail, { type: 'potaActivation', ref: 'US-1234', location: 'US-GA' }])
    expect(shared.otherReferences).toEqual(['US-1234'])
    expect(shared.locationDesc).toEqual('US-GA')
  })

  it('keeps parks in another area out of the n-fer and names them in the comment', async () => {
    // POTA refuses an n-fer across areas outright; dropping the odd park silently hides it from every hunter.
    const body = await post([
      { type: 'potaActivation', ref: 'US-1234', location: 'US-GA' },
      { type: 'potaActivation', ref: 'US-0500', location: 'US-FL' },
      { type: 'potaActivation', ref: 'US-3752', location: 'US-GA' }
    ])
    expect(body.reference).toEqual('US-1234')
    expect(body.otherReferences).toEqual(['US-3752'])
    expect(body.locationDesc).toEqual('US-GA')
    expect(body.comments).toEqual('3-fer: US-1234 US-0500 US-3752')
  })

  it('posts only the first park, listing the rest in the comment, when no single shared area is confirmed', async () => {
    // An n-fer without a single `locationDesc` risks POTA refusing it, and a refused spot posts not even the first park.
    const trail = (ref) => ({ type: 'potaActivation', ref, location: 'US-GA,US-FL', possibleStates: ['GA', 'FL'] })
    for (const refs of [
      [trail('US-4556'), trail('US-4557')],
      [{ type: 'potaActivation', ref: 'US-1234', location: 'US-GA' }, { type: 'potaActivation', ref: 'US-9999' }],
      [{ type: 'potaActivation', ref: 'US-9999' }, { type: 'potaActivation', ref: 'US-1234', location: 'US-GA' }]
    ]) {
      bodies = []
      const body = await post(refs)
      expect(body.reference).toEqual(refs[0].ref)
      expect('otherReferences' in body).toBe(false)
      expect('locationDesc' in body).toBe(false)
      expect(body.comments).toEqual(`2-fer: ${refs.map(r => r.ref).join(' ')}`)
    }
  })
})

describe('POTAPostSelfSpot', () => {
  it('reports a self-spot refused for any of its calls as not posted', async () => {
    // The spotter control reads any array, `[false]` included, as posted: the refused spot is
    // recorded as sent and auto-respot keeps re-posting it.
    global.fetch = jest.fn(async (_url, { body }) => (JSON.parse(body).activator === 'NK2Y' ? { status: 400, text: async () => 'Invalid activator' } : { status: 200, text: async () => '' }))
    const operation = { stationCall: 'KI2D', stationCallPlusArray: ['NK2Y'], refs: [{ type: 'potaActivation', ref: 'US-1234', location: 'US-GA' }] }
    const spot = (op) => POTAPostSelfSpot({ t: (_key, text) => text, operation: op, vfo: { freq: 14285, mode: 'SSB' }, comments: '' })(dispatch, () => ({ settings: {} }))
    await expect(spot(operation)).resolves.toBe(false)
    await expect(spot({ ...operation, stationCallPlusArray: [] })).resolves.toBe(true)
  })
})
