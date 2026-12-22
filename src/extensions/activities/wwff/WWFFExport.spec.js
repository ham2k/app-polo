// Copyright ©️ 2026 Sebastian Delmont <sd@ham2k.com>
// SPDX-License-Identifier: MPL-2.0
/* global Buffer */

// The activation export against https://wwff.co/rules-faq/confirming-and-sending-log/:
// its file name, and the fields its records hold.

const mockHooks = {}
jest.mock('../../registry', () => ({
  findBestHook: (category) => mockHooks[category]?.[0],
  findHooks: (category) => mockHooks[category] ?? []
}))
jest.mock('../../../store/settings', () => ({ selectExportSettings: ({ settings }, key, defaults) => settings?.exports?.[key] ?? defaults ?? {} }))
jest.mock('../../../store/operations', () => jest.requireActual('../../../store/operations/actions/dataExchangeActions/dataExportOptions'))
jest.mock('react-native-blob-util', () => ({}))
jest.mock('react-native-quick-base64', () => ({ encode: (text) => Buffer.from(text, 'utf8').toString('base64') }))
jest.mock('../../../store/dataFiles/actions/dataFileFS', () => ({ loadDataFile: () => () => {}, removeDataFile: () => () => {} }))
jest.mock('../../../ui/index.js', () => ({}))
jest.mock('../../../store/apis/apiWWFF', () => ({ apiWWFF: {} }))
jest.mock('./WWFFDataFile', () => ({ registerWWFFDataFile: () => {}, wwffFindAllByLocation: () => [], wwffFindOneByReference: () => null }))
jest.mock('./WWFFActivityOptions', () => ({}))
jest.mock('./WWFFLoggingControl', () => ({}))
jest.mock('./WWFFPostSelfSpot', () => ({}))
jest.mock('./WWFFPostOtherSpot', () => ({}))

import WWFFExtension from './WWFFExtension'
import { dataExportOptions } from '../../../store/operations/actions/dataExchangeActions/dataExportOptions'
import { generateExportsForOptions } from '../../../store/operations/actions/dataExchangeActions/generateExports'

beforeAll(async () => {
  await WWFFExtension.onActivationDispatch({
    registerHook: (category, { hook }) => { mockHooks[category] = [...(mockHooks[category] ?? []), { key: WWFFExtension.key, ...hook }] }
  })(() => {})
})

const FIRST_DAY = Date.UTC(2019, 11, 9, 10, 15)
const NEXT_DAY = Date.UTC(2019, 11, 10, 9, 0)

const operation = {
  uuid: 'op',
  stationCall: 'M0YMA/P',
  userTitle: 'Park day',
  notes: 'Rain again',
  startAtMillisMin: FIRST_DAY,
  startAtMillisMax: NEXT_DAY,
  refs: [{ type: 'wwffActivation', ref: 'GFF-0354' }]
}
const qsos = [
  { uuid: 'q1', key: 'q1', startAtMillis: FIRST_DAY, band: '40m', mode: 'SSB', freq: 7150, notes: 'nice signal', their: { call: 'G4ABC', sent: '57', name: 'Bob' }, our: { call: 'M0YMA/P', sent: '59' } },
  { uuid: 'q2', key: 'q2', startAtMillis: NEXT_DAY, band: '20m', mode: 'FT4', freq: 14080, their: { call: 'G0XYZ/P' }, our: { call: 'M0YMA/P' }, refs: [{ type: 'wwff', ref: 'GFF-0001' }] }
]

const privateData = { privateData: true }

function wwffOption (settings) {
  return dataExportOptions({ operation, qsos, settings, ourInfo: { call: 'M0YMA/P' } }).find(option => option.handler.key === 'wwff')
}

async function generate (option, settings) {
  const state = { operations: { info: { op: operation } }, qsos: { qsos: { op: qsos } }, settings }
  const [result] = await generateExportsForOptions('op', [option], { dataURI: true })(() => {}, () => state)
  return Buffer.from(result.uri.split(',')[1], 'base64').toString('utf8')
}

function records (adif) {
  return adif.split('<EOH>')[1].split('<EOR>').map(record => record.trim()).filter(Boolean).map(record => {
    const fields = {}
    for (const [, name, value] of record.matchAll(/<(\w+):\d+>([^<]*)/g)) fields[name] = value.trim()
    return fields
  })
}

describe('the WWFF file name', () => {
  it('is the one WWFF asks for, dated by the first day of the activation', () => {
    expect(wwffOption({ operatorCall: 'M0YMA', exports: {} }).fileName).toEqual('M0YMA-P @ GFF-0354 20191209.ADI')
  })

  it('holds whatever the operator set as compact names or name templates', () => {
    const settings = {
      operatorCall: 'M0YMA',
      useCompactFileNames: true,
      exports: {
        default: { nameTemplate: '{{op.date}} mine' },
        'wwff-adif-export': { customTemplates: true, nameTemplate: 'mine too' }
      }
    }
    expect(wwffOption(settings).fileName).toEqual('M0YMA-P @ GFF-0354 20191209.ADI')
  })
})

describe('the WWFF file', () => {
  it('holds only the fields WWFF reads, SUBMODE, and the operation title', async () => {
    const settings = { operatorCall: 'M0YMA', exports: { default: privateData, 'wwff-adif-export': privateData } }
    const adif = await generate(wwffOption(settings), settings)

    const header = adif.split('<EOH>')[0]
    expect(header).toMatch(/<APP_HAM2K_OP_TITLE:8>Park day/)
    expect(header).not.toMatch(/APP_HAM2K_OP_NOTES/)

    expect(records(adif)).toEqual([
      { CALL: 'G4ABC', MODE: 'SSB', BAND: '40m', QSO_DATE: '20191209', TIME_ON: '101500', STATION_CALLSIGN: 'M0YMA/P', OPERATOR: 'M0YMA', MY_SIG: 'WWFF', MY_SIG_INFO: 'GFF-0354' },
      { CALL: 'G0XYZ/P', MODE: 'MFSK', SUBMODE: 'FT4', BAND: '20m', QSO_DATE: '20191210', TIME_ON: '090000', STATION_CALLSIGN: 'M0YMA/P', OPERATOR: 'M0YMA', MY_SIG: 'WWFF', MY_SIG_INFO: 'GFF-0354', SIG: 'WWFF', SIG_INFO: 'GFF-0001' }
    ])
  })
})

describe('the WWFF file date', () => {
  const settings = { operatorCall: 'M0YMA', exports: {} }
  const optionsFor = (op, list) => dataExportOptions({ operation: op, qsos: list, settings, ourInfo: { call: 'M0YMA/P' } }).filter(option => option.handler.key === 'wwff')

  it('is the first contact, not a note logged the day before', () => {
    const DAY_BEFORE = Date.UTC(2019, 11, 8, 20, 0)
    const todo = { uuid: 'todo', key: 'todo', startAtMillis: DAY_BEFORE, band: 'event', event: { event: 'todo', note: 'pack the antenna' }, their: {}, our: {} }
    const [option] = optionsFor({ ...operation, startAtMillisMin: DAY_BEFORE }, [todo, ...qsos])
    expect(option.fileName).toEqual('M0YMA-P @ GFF-0354 20191209.ADI')
  })

  it("is each park's own first contact when the operation moved to another park", () => {
    const segment = (uuid, event, millis, ref) => ({ uuid, key: uuid, startAtMillis: millis, band: 'event', event: { event, operation: { refs: [{ type: 'wwffActivation', ref }] } }, their: {}, our: {} })
    const started = segment('start', 'start', FIRST_DAY - 60000, 'GFF-0354')
    const moved = segment('break', 'break', NEXT_DAY - 60000, 'GFF-0001')
    const names = optionsFor(operation, [started, qsos[0], moved, qsos[1]]).map(option => option.fileName).sort()
    expect(names).toEqual(['M0YMA-P @ GFF-0001 20191210.ADI', 'M0YMA-P @ GFF-0354 20191209.ADI'])
  })
})
