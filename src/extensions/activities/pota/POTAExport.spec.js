// Copyright ©️ 2026 Sebastian Delmont <sd@ham2k.com>
// SPDX-License-Identifier: MPL-2.0
/* global Buffer */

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
jest.mock('./POTAActivityOptions', () => ({}))
jest.mock('./POTALoggingControl', () => ({}))
jest.mock('./POTAPostOtherSpot', () => ({}))
jest.mock('./POTAPostSelfSpot', () => ({}))
jest.mock('../../contests/stateparks/StateParksActivityOptions', () => ({}))
jest.mock('../../../ui', () => ({}))
jest.mock('../../../store/apis/apiPOTA', () => ({ apiPOTA: {}, directLookupPark: () => null }))
jest.mock('./POTAAllParksData', () =>({ potaFindParkByReference: () => null, potaFindParksByLocation: () => [], registerPOTAAllParksData: () => {} }))

import POTAExtension from './POTAExtension'
import StateParksExtension from '../../contests/stateparks/StateParksExtension'
import { dataExportOptions } from '../../../store/operations/actions/dataExchangeActions/dataExportOptions'
import { generateExportsForOptions } from '../../../store/operations/actions/dataExchangeActions/generateExports'

for (const extension of [POTAExtension, StateParksExtension]) {
  extension.onActivationDispatch({
    registerHook: (category, { hook }) => { mockHooks[category] = [...(mockHooks[category] ?? []), { key: extension.key, ...hook }] }
  })(() => {})
}

const settings = { operatorCall: 'K1OP', useCompactFileNames: true, exports: {} }
const ourInfo = { call: 'K1OP' }
const START = Date.UTC(2026, 3, 18, 14, 0)

const park = (ref) => ({ type: 'potaActivation', ref })
const hunted = (...refs) => refs.map(ref => ({ type: 'pota', ref }))
const qso = (call, minute, refs = []) => ({ uuid: `${call}-${minute}`, key: `${call}-${minute}`, startAtMillis: START + minute * 60000, band: '20m', mode: 'SSB', freq: 14250, their: { call }, our: { call: 'K1OP' }, refs })
const segment = (minute, refs) => ({ uuid: `segment-${minute}`, startAtMillis: START + minute * 60000, event: { event: 'break', operation: { refs } }, their: {}, our: {} })

function exportsFor (operation, qsos) {
  return dataExportOptions({ operation, qsos, settings, ourInfo }).filter(option => option.format === 'adif' && option.exportType !== 'full-adif')
}

async function generate (operation, qsos, option) {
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

describe("POTA's one file", () => {
  it('is one option naming every park of an n-fer', () => {
    const operation = { stationCall: 'K1OP', startAtMillisMax: START, refs: [park('US-0001'), park('US-0002')] }
    const options = exportsFor(operation, [qso('W1AW', 1)])

    // With a file per park, an operator uploads each contact once per park,
    // and POTA counts it once per file.
    expect(options.map(option => option.fileName)).toEqual(['K1OP@US-0001,US-0002-20260418.adi'])
  })

  it('is one record per contact, every park on it', async () => {
    const operation = { stationCall: 'K1OP', startAtMillisMax: START, refs: [park('US-0001'), park('US-0002')] }
    const qsos = [qso('W1AW', 1, hunted('US-1111', 'US-2222'))]
    const [option] = exportsFor(operation, qsos)

    expect(records(await generate(operation, qsos, option))).toEqual([
      expect.objectContaining({ CALL: 'W1AW', MY_POTA_REF: 'US-0001,US-0002', POTA_REF: 'US-1111,US-2222', MY_SIG_INFO: 'US-0001', SIG_INFO: 'US-1111' })
    ])
  })

  it('names the first hunted park that is filled in', async () => {
    const operation = { stationCall: 'K1OP', startAtMillisMax: START, refs: [park('US-0001')] }
    const qsos = [qso('W1AW', 1, [{ type: 'pota' }, ...hunted('US-1111')]), qso('W2AW', 2, [{ type: 'pota' }])]
    const [option] = exportsFor(operation, qsos)

    // A blank hunted park names no park: as the first, it would leave
    // SIG_INFO empty, and a contact with only a blank one would claim a P2P.
    expect(records(await generate(operation, qsos, option)).map(r => [r.CALL, r.SIG, r.SIG_INFO, r.POTA_REF])).toEqual([
      ['W1AW', 'POTA', 'US-1111', 'US-1111'],
      ['W2AW', undefined, undefined, undefined]
    ])
  })

  it("names each segment's own parks, and leaves out a segment with none", async () => {
    // A rove: one stop, a second stop, then a stretch logging no park at all.
    const operation = { stationCall: 'K1OP', startAtMillisMax: START, refs: [park('US-0001')] }
    const qsos = [
      segment(0, [park('US-0001')]),
      qso('W1AW', 1),
      segment(30, [park('US-0002'), park('US-0003')]),
      qso('W2AW', 31),
      segment(60, [{ type: 'sotaActivation', ref: 'W1/HA-001' }]),
      qso('W3AW', 61)
    ]
    const options = exportsFor(operation, qsos)
    expect(options).toHaveLength(1)
    expect(options[0].fileName).toEqual('K1OP@US-0001,US-0002,US-0003-20260418.adi')

    expect(records(await generate(operation, qsos, options[0])).map(r => [r.CALL, r.MY_POTA_REF])).toEqual([
      ['W1AW', 'US-0001'],
      ['W2AW', 'US-0002,US-0003']
    ])
  })

  it('names the stops in the order they came, and not one with no contacts', () => {
    // The operation's own refs are those of its latest stop: listing them
    // first would name the rove from its end.
    const operation = { stationCall: 'K1OP', startAtMillisMax: START, refs: [park('US-0003')] }
    const qsos = [
      segment(0, [park('US-0001')]),
      qso('W1AW', 1),
      segment(30, [park('US-0002')]),
      segment(40, [park('US-0003')]),
      qso('W2AW', 41)
    ]

    expect(exportsFor(operation, qsos).map(option => option.fileName)).toEqual(['K1OP@US-0001,US-0003-20260418.adi'])
  })
})

describe("POTA's old-style references", () => {
  beforeEach(() => { settings.exports = { 'pota-adif-pota-activator': { oldStyleRefs: true } } })
  afterEach(() => { settings.exports = {} })

  it('is a file per park of an n-fer', () => {
    const operation = { stationCall: 'K1OP', startAtMillisMax: START, refs: [park('US-0001'), park('US-0002')] }

    // For logging software, and uploads, that take one park per file.
    expect(exportsFor(operation, [qso('W1AW', 1)]).map(option => option.fileName)).toEqual([
      'K1OP@US-0001-20260418.adi', 'K1OP@US-0002-20260418.adi'
    ])
  })

  it('names its own park alone, with a record per hunted park', async () => {
    const operation = { stationCall: 'K1OP', startAtMillisMax: START, refs: [park('US-0001'), park('US-0002')] }
    const qsos = [qso('W1AW', 1, hunted('US-1111', 'US-2222')), qso('W2AW', 2)]
    const options = exportsFor(operation, qsos)

    // A record listing two parks would be read as a contact with the first alone.
    expect(records(await generate(operation, qsos, options[1])).map(r => [r.CALL, r.MY_SIG_INFO, r.MY_POTA_REF, r.SIG_INFO, r.POTA_REF])).toEqual([
      ['W1AW', 'US-0002', 'US-0002', 'US-1111', 'US-1111'],
      ['W1AW', 'US-0002', 'US-0002', 'US-2222', 'US-2222'],
      ['W2AW', 'US-0002', 'US-0002', undefined, undefined]
    ])
  })

  it("holds only the contacts of each park's own segments", async () => {
    const operation = { stationCall: 'K1OP', startAtMillisMax: START, refs: [park('US-0002')] }
    const qsos = [
      segment(0, [park('US-0001')]),
      qso('W1AW', 1),
      segment(30, [park('US-0002')]),
      qso('W2AW', 31)
    ]
    const options = exportsFor(operation, qsos)
    expect(options.map(option => option.fileName)).toEqual(['K1OP@US-0001-20260418.adi', 'K1OP@US-0002-20260418.adi'])

    // A contact in another park's file would be uploaded as made from this one.
    expect(records(await generate(operation, qsos, options[0])).map(r => [r.CALL, r.MY_POTA_REF])).toEqual([['W1AW', 'US-0001']])
    expect(records(await generate(operation, qsos, options[1])).map(r => [r.CALL, r.MY_POTA_REF])).toEqual([['W2AW', 'US-0002']])
  })

  it('is no file for a park with no contacts', () => {
    const operation = { stationCall: 'K1OP', startAtMillisMax: START, refs: [park('US-0003')] }
    const qsos = [
      segment(0, [park('US-0001')]),
      qso('W1AW', 1),
      segment(30, [park('US-0002')]),
      segment(40, [park('US-0003')]),
      qso('W2AW', 41)
    ]

    // An empty log would be uploaded for a park that was never activated.
    expect(exportsFor(operation, qsos).map(option => option.fileName)).toEqual(['K1OP@US-0001-20260418.adi', 'K1OP@US-0003-20260418.adi'])
  })
})

describe("A state-park event's ADIF", () => {
  const gasp = { type: 'stateparks', ref: 'GASP' }
  // Georgia state parks; US-0001 is not one.
  const GA1 = 'US-0636'
  const GA2 = 'US-2165'

  const stateParkFiles = (operation, qsos) => exportsFor(operation, qsos).filter(option => option.exportType === 'state-parks-adif')

  it("is a file per park beside POTA's one, which takes the second name when they match", () => {
    const operation = { stationCall: 'K1OP', startAtMillisMax: START, refs: [gasp, park(GA1)] }
    const options = exportsFor(operation, [qso('W1AW', 1)])

    // The sponsor asks for CALL@PARK-DATE. Both files would otherwise be
    // written to the one path that name makes, leaving only the second.
    expect(options.map(option => [option.exportType, option.fileName])).toEqual([
      ['state-parks-adif', `K1OP@${GA1}-20260418.adi`],
      ['pota-activator', `K1OP@${GA1}-20260418-2.adi`]
    ])
  })

  it('claims its own park alone, with a record per hunted park', async () => {
    const operation = { stationCall: 'K1OP', startAtMillisMax: START, refs: [gasp, park(GA1), park(GA2)] }
    const qsos = [qso('W1AW', 1, hunted('US-1111', 'US-2222')), qso('W2AW', 2, hunted('US-3333'))]
    const options = stateParkFiles(operation, qsos)
    expect(options.map(option => option.fileName)).toEqual([`K1OP@${GA1}-20260418.adi`, `K1OP@${GA2}-20260418.adi`])

    // These sponsors read SIG_INFO and count a record per park: one record
    // naming two hunted parks would score as one.
    expect(records(await generate(operation, qsos, options[1])).map(r => [r.CALL, r.MY_POTA_REF, r.SIG_INFO, r.POTA_REF, r.CONTEST_ID])).toEqual([
      ['W1AW', GA2, 'US-1111', 'US-1111', 'GASP'],
      ['W1AW', GA2, 'US-2222', 'US-2222', 'GASP'],
      ['W2AW', GA2, 'US-3333', 'US-3333', 'GASP']
    ])
  })

  it('names the hunted park that is filled in, not a blank one before it', async () => {
    const operation = { stationCall: 'K1OP', startAtMillisMax: START, refs: [gasp, park(GA1)] }
    const qsos = [qso('W1AW', 1, [{ type: 'pota' }, ...hunted('US-1111')])]
    const [option] = stateParkFiles(operation, qsos)

    // These sponsors read SIG_INFO: left empty, the park-to-park contact
    // would not be scored.
    expect(records(await generate(operation, qsos, option)).map(r => [r.CALL, r.SIG_INFO, r.POTA_REF])).toEqual([['W1AW', 'US-1111', 'US-1111']])
  })

  it("is offered only for the event's own parks", () => {
    // A file for a park outside the event would go to the sponsor with
    // its CONTEST_ID on every record.
    const operation = { stationCall: 'K1OP', startAtMillisMax: START, refs: [gasp, park(GA1), park('US-0001')] }

    expect(stateParkFiles(operation, [qso('W1AW', 1)]).map(option => option.fileName)).toEqual([`K1OP@${GA1}-20260418.adi`])
  })

  it('is not offered before an event is chosen', () => {
    const operation = { stationCall: 'K1OP', startAtMillisMax: START, refs: [{ type: 'stateparks' }, park(GA1)] }

    expect(exportsFor(operation, [qso('W1AW', 1)]).map(option => [option.exportType, option.fileName])).toEqual([
      ['pota-activator', `K1OP@${GA1}-20260418.adi`]
    ])
  })

  it('has its records with the POTA extension off', async () => {
    const operation = { stationCall: 'K1OP', startAtMillisMax: START, refs: [gasp, park(GA1)] }
    const qsos = [qso('W1AW', 1)]
    const potaHooks = mockHooks['ref:potaActivation']
    delete mockHooks['ref:potaActivation']
    try {
      // The records come from POTA's: looked up as a hook, they would be
      // missing here, and every contact dropped from the file.
      const [option] = stateParkFiles(operation, qsos)
      expect(records(await generate(operation, qsos, option)).map(r => [r.CALL, r.MY_POTA_REF, r.CONTEST_ID])).toEqual([['W1AW', GA1, 'GASP']])
    } finally {
      mockHooks['ref:potaActivation'] = potaHooks
    }
  })

  it('holds only the contacts of segments in the event, and no file for a park without any', async () => {
    const operation = { stationCall: 'K1OP', startAtMillisMax: START, refs: [park(GA1)] }
    const qsos = [
      segment(0, [gasp, park(GA1)]),
      qso('W1AW', 1),
      segment(30, [park(GA1)]),
      qso('W2AW', 31),
      segment(60, [gasp, park(GA2)])
    ]
    const options = stateParkFiles(operation, qsos)
    expect(options.map(option => option.fileName)).toEqual([`K1OP@${GA1}-20260418.adi`])

    // W2AW is logged after the event was dropped: the sponsor would score it.
    expect(records(await generate(operation, qsos, options[0])).map(r => [r.CALL, r.CONTEST_ID])).toEqual([['W1AW', 'GASP']])
  })

  it('lists the exchange once in each record', async () => {
    const operation = { stationCall: 'K1OP', startAtMillisMax: START, refs: [gasp, park(GA1)] }
    // The exchange as logged: the event's ref on the contact, copied to their exchange.
    const qsos = [{ ...qso('W1AW', 1, [...hunted('US-1111', 'US-2222'), { type: 'stateparks', ref: 'GASP', location: 'FL' }]), their: { call: 'W1AW', exchange: 'FL' } }]
    const [option] = stateParkFiles(operation, qsos)
    const adif = await generate(operation, qsos, option)

    expect(adif.match(/<SRX_STRING:/g)).toHaveLength(2)
    expect(adif.match(/<CONTEST_ID:/g)).toHaveLength(2)
  })
})
