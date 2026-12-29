/**
 * React Native's environment resolves Redux to builds Jest can't parse
 * @jest-environment node
 */
// Copyright ©️ 2026 Sebastian Delmont <sd@ham2k.com>
// SPDX-License-Identifier: MPL-2.0

import React from 'react'
import TestRenderer, { act } from 'react-test-renderer'
import { Provider } from 'react-redux'
import { configureStore, createSlice } from '@reduxjs/toolkit'

let mockHooks = []
let mockActivityHook
let mockScoring = []
const mockList = {}
jest.mock('react-native', () => ({ TouchableOpacity: ({ children }) => children, View: ({ children }) => children }))
jest.mock('react-native-paper', () => ({ Text: ({ children }) => children }))
jest.mock('react-native-gesture-handler', () => ({ InterceptingGestureDetector: ({ children }) => children }))
jest.mock('@react-navigation/native', () => ({ useIsFocused: () => true }))
jest.mock('react-i18next', () => {
  const t = (_key, text, args = {}) => text.replace(/{{(\w+)}}/g, (_match, name) => String(args[name]))
  return { useTranslation: () => ({ t }) }
})
jest.mock('../../../../GLOBAL', () => ({ __esModule: true, default: { t: (_key, text) => text } }))
jest.mock('../../../../distro', () => ({ reportError: jest.fn() }))
jest.mock('../../../../store/runtime', () => ({ selectRuntimeOnline: state => state.world.online }))
jest.mock('../../../../store/operations', () => ({ selectAllOperations: () => undefined, selectOperationCallInfo: state => state.world.ourInfo }))
jest.mock('../../../../store/settings', () => ({ selectSettings: state => state.world.settings, setSettings: jest.fn() }))
jest.mock('../../../../store/station', () => ({ selectVFO: state => state.world.vfo }))
jest.mock('../../../../extensions/registry', () => ({ findHooks: () => [...mockHooks], findBestHook: () => mockActivityHook }))
jest.mock('../../../../extensions/scoring', () => ({ scoringHandlersForOperation: () => mockScoring }))
jest.mock('../../../../styles/tools/useThemedStyles', () => ({ useThemedStyles: () => ({ oneSpace: 1, halfSpace: 1 }) }))
jest.mock('../../OpLoggingTab/components/LoggingPanel/useCallLookup', () => ({ annotateQSO: async ({ qso }) => qso }))
jest.mock('./SpotList', () => ({ __esModule: true, default: props => { Object.assign(mockList, props); return null } }))
jest.mock('./SpotFilterControls', () => ({ __esModule: true, default: () => null }))
jest.mock('./SpotFilterIndicators', () => ({ __esModule: true, default: () => null }))

import uiReducer from '../../../../store/ui'
import { SpotsUnavailableError } from '../../../../extensions/shared/spotSources'
import SpotsPanel from './SpotsPanel'

const world = createSlice({
  name: 'world',
  initialState: { online: true, ourInfo: { call: 'N0CALL' }, settings: { spots: { filters: { sortBy: 'time', ageInMinutes: 10 } } }, vfo: { band: '20m', mode: 'CW' } },
  reducers: { set: (state, action) => ({ ...state, ...action.payload }) }
})

// Each on its own frequency: the panel shows calls sharing one as a single row
const source = (key, sourceName, freq) => ({
  key,
  sourceName,
  calls: [],
  failing: false,
  fetchSpots: jest.fn(async function () {
    if (this.failing) throw new SpotsUnavailableError()
    return this.calls.map(call => ({ their: { call }, freq, band: '20m', mode: 'CW', refs: [], spot: { source: key, timeInMillis: Date.now() } }))
  })
})

describe('SpotsPanel', () => {
  const operation = { uuid: 'op' }
  const qsos = []
  let store, renderer, pota, sota

  const elapse = seconds => act(async () => { await jest.advanceTimersByTimeAsync(1000 * seconds) })
  const set = values => act(async () => { store.dispatch(world.actions.set(values)) })
  const pullToRefresh = async () => { await act(async () => { mockList.refresh() }); await elapse(1) }
  const listed = () => mockList.sections.flatMap(section => section.data.map(spot => spot.their.call)).sort()
  const header = () => [renderer.toJSON()].flat().join('|')
  const open = async () => {
    await act(async () => { renderer = TestRenderer.create(<Provider store={store}><SpotsPanel operation={operation} qsos={qsos} /></Provider>) })
    await elapse(1)
  }

  beforeEach(() => {
    jest.useFakeTimers()
    mockActivityHook = undefined
    mockScoring = []
    operation.refs = undefined
    pota = source('pota', 'POTA.app', 14030)
    sota = source('sota', 'SOTAWatch', 14040)
    pota.calls = ['P0OLD']
    sota.calls = ['S0OLD']
    mockHooks = [pota, sota]
    store = configureStore({
      reducer: { ui: uiReducer, world: world.reducer },
      middleware: defaults => defaults({ serializableCheck: false, immutableCheck: false })
    })
  })

  afterEach(async () => {
    await act(async () => renderer.unmount())
    jest.useRealTimers()
  })

  it('refreshes every minute even while it keeps re-rendering', async () => {
    // A timer that restarts on each render never fires under a VFO being tuned.
    await open()
    pota.calls = ['P0NEW']
    for (let i = 0; i < 13; i++) {
      await set({ vfo: { band: '20m', mode: 'CW', freq: 14000 + i } })
      await elapse(5)
    }
    expect(listed()).toEqual(['P0NEW', 'S0OLD'])
  })

  it('keeps the spots of a source that fails, names it, and recovers without a relaunch', async () => {
    await open()
    pota.failing = true
    sota.calls = ['S0NEW']
    await pullToRefresh()
    expect(listed()).toEqual(['P0OLD', 'S0NEW'])
    expect(header()).toContain('Could not refresh POTA.app')
    expect(header()).not.toContain('SOTAWatch')

    pota.failing = false
    pota.calls = ['P0NEW']
    await pullToRefresh()
    expect(listed()).toEqual(['P0NEW', 'S0NEW'])
    expect(header()).not.toContain('Could not refresh')
  })

  it('refreshes each of an activity\'s own sources, named after the party', async () => {
    const hub = { ...source('qp', 'QSO Parties', 14050), sourceNameForRef: () => 'NYQP', calls: ['H0OLD'] }
    const tracker = { ...source('qp/mobiletracker', 'Tracker', 14060), sourceNameForRef: () => 'NYQP Mobile Tracker', calls: ['T0OLD'] }
    mockActivityHook = { activitySpecificSpots: [hub, tracker] }
    operation.refs = [{ type: 'qp', ref: 'NY' }]
    await open()
    expect(listed()).toEqual(['H0OLD', 'P0OLD', 'S0OLD', 'T0OLD'])
  })

  it('shows a station the activity scores as the activity\'s spot, whichever of its sources has it', async () => {
    // A mobile in a park: its county is what counts for the party
    const tracker = { ...source('qp/mobiletracker', 'Tracker', 14030), sourceNameForRef: () => 'NYQP Mobile Tracker', calls: ['P0OLD'] }
    mockActivityHook = { activitySpecificSpots: [tracker] }
    mockScoring = [{ ref: { type: 'qp' }, handler: { scoringForQSO: () => ({ value: 1 }) } }]
    operation.refs = [{ type: 'qp', ref: 'NY' }]
    await open()
    const spot = mockList.sections.flatMap(section => section.data).find(x => x.their.call === 'P0OLD')
    expect(spot.spots.map(x => x.source)).toEqual(['pota', 'qp/mobiletracker'])
    expect(spot.spot).toMatchObject({ source: 'qp/mobiletracker', type: 'scoring' })
  })

  it('keeps its spots while offline, and refreshes as soon as it is back', async () => {
    await open()
    pota.calls = ['P0NEW']
    await set({ online: false })
    await pullToRefresh()
    expect(listed()).toEqual(['P0OLD', 'S0OLD'])
    expect(pota.fetchSpots).toHaveBeenCalledTimes(1)

    await set({ online: true })
    await elapse(1)
    expect(listed()).toEqual(['P0NEW', 'S0OLD'])
  })

  it('refreshes on opening when its spots are from a much earlier visit', async () => {
    await open()
    await act(async () => renderer.unmount())
    await elapse(5 * 60)
    pota.calls = ['P0NEW']
    await open()
    expect(listed()).toContain('P0NEW')
  })
})
